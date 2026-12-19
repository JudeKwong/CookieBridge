import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

test('local relay speaks the WebDAV subset used by the extension', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cookiebridge-relay-'));
  const child = spawn(process.execPath, ['relay/server.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      CB_RELAY_USER: 'relay-user',
      CB_RELAY_PASS: 'relay-pass',
      CB_RELAY_PORT: '0',
      CB_RELAY_DATA: dataDir
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  try {
    let port = 0;
    for (let i = 0; i < 80; i++) {
      const match = output.match(/:(\d+)\/dav\//);
      if (match) { port = Number(match[1]); break; }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(port > 0, 'relay did not start: ' + output);
    const base = 'http://127.0.0.1:' + port;
    const auth = 'Basic ' + Buffer.from('relay-user:relay-pass').toString('base64');

    const health = await fetch(base + '/healthz');
    assert.equal(health.status, 200);

    const denied = await fetch(base + '/dav/', { method: 'PROPFIND' });
    assert.equal(denied.status, 401);

    const propfind = await fetch(base + '/dav/', {
      method: 'PROPFIND',
      headers: { Authorization: auth, Depth: '0' }
    });
    assert.equal(propfind.status, 207);

    const payload = JSON.stringify({ format: 'cookiebridge', version: 1, cookies: [] });
    const put = await fetch(base + '/dav/cookiebridge-sync.json', {
      method: 'PUT',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: payload
    });
    assert.equal(put.status, 201);

    const get = await fetch(base + '/dav/cookiebridge-sync.json', {
      headers: { Authorization: auth }
    });
    assert.equal(get.status, 200);
    assert.equal(await get.text(), payload);
    assert.ok(get.headers.get('etag'));

    const writeTest = await fetch(base + '/dav/.cookiebridge-write-test-abc123', {
      method: 'PUT',
      headers: { Authorization: auth, 'Content-Type': 'text/plain' },
      body: 'ok'
    });
    assert.equal(writeTest.status, 201);
    const removeTest = await fetch(base + '/dav/.cookiebridge-write-test-abc123', {
      method: 'DELETE',
      headers: { Authorization: auth }
    });
    assert.equal(removeTest.status, 204);

    const del = await fetch(base + '/dav/cookiebridge-sync.json', {
      method: 'DELETE',
      headers: { Authorization: auth }
    });
    assert.equal(del.status, 204);
  } finally {
    child.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
