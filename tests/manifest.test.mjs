import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').split('__VERSION__').join(pkg.version));
}

function exists(rel) {
  return fs.existsSync(path.join(SRC, rel));
}

const base = readJson(path.join(SRC, 'manifest.base.json'));
const chromium = { ...base, ...readJson(path.join(SRC, 'manifest.chromium.json')) };
const firefox = { ...base, ...readJson(path.join(SRC, 'manifest.firefox.json')) };

test('manifest version follows package.json and description stays within Chrome limits', () => {
  assert.equal(base.version, pkg.version);
  assert.match(base.version, /^\d+\.\d+\.\d+(?:[a-z]+\d+)?$/);
  assert.ok(base.name.length <= 75);
  assert.ok(base.description.length <= 132);
});

test('both targets ship the same icons, popup and options page', () => {
  for (const manifest of [chromium, firefox]) {
    for (const rel of Object.values(manifest.icons)) assert.ok(exists(rel), rel);
    for (const rel of Object.values(manifest.action.default_icon)) assert.ok(exists(rel), rel);
    assert.ok(exists(manifest.action.default_popup));
    assert.ok(exists(manifest.options_ui.page));
  }
});

test('Chromium loads a classic service worker and lists the right permissions', () => {
  assert.equal(chromium.background.service_worker, 'background/service-worker.js');
  assert.ok(exists(chromium.background.service_worker));
  assert.equal(chromium.background.type, undefined);
  assert.ok(chromium.minimum_chrome_version >= 111);
  assert.deepEqual(new Set(chromium.permissions), new Set(['cookies', 'storage', 'alarms']));
  assert.deepEqual(chromium.host_permissions, ['<all_urls>']);
});

test('Firefox loads background scripts in dependency order and has a stable id', () => {
  const scripts = firefox.background.scripts;
  assert.deepEqual(scripts, [
    'shared/core.js',
    'shared/api.js',
    'shared/storage.js',
    'shared/transports.js',
    'shared/sync.js',
    'background/service-worker.js'
  ]);
  for (const rel of scripts) assert.ok(exists(rel), rel);
  assert.equal(firefox.background.service_worker, undefined);
  assert.match(firefox.browser_specific_settings.gecko.id, /^\{[0-9a-f-]{36}\}$/i);
  assert.ok(Number(firefox.browser_specific_settings.gecko.strict_min_version.replace('.0', '')) >= 140);
  assert.deepEqual(
    firefox.browser_specific_settings.gecko.data_collection_permissions.required,
    ['authenticationInfo', 'browsingActivity', 'websiteContent']
  );
});

test('extension pages use external scripts only (MV3 CSP safe)', () => {
  for (const page of ['pages/popup.html', 'pages/options.html']) {
    const html = fs.readFileSync(path.join(SRC, page), 'utf8');
    assert.equal(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(html), false, page);
    const scripts = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(scripts.length > 0);
    for (const src of scripts) {
      const rel = path.normalize(path.join(path.dirname(page), src));
      assert.ok(exists(rel), page + ' -> ' + rel);
    }
  }
});

test('no source file relies on eval or new Function', () => {
  const files = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) files.push(full);
    }
  })(SRC);
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(/\beval\s*\(|\bnew\s+Function\s*\(/.test(text), false, path.relative(ROOT, file));
  }
});
