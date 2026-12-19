import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const EXT = path.join(ROOT, '.build', 'chromium');
const PROFILE = path.join(ROOT, '.artifacts', 'e2e-profile');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const EDGE = [
  process.env.CB_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean).find((candidate) => fs.existsSync(candidate));

if (!fs.existsSync(EXT)) {
  console.error('Missing .build/chromium. Run `npm run build` first.');
  process.exit(1);
}
if (!EDGE) {
  console.error('Microsoft Edge not found. Set CB_EDGE to msedge.exe or install Edge.');
  process.exit(1);
}

fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(PROFILE, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });

const serverState = {
  syncText: null,
  files: new Map(),
  requests: []
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 30 * 1024 * 1024) {
        reject(new Error('request too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, PROPFIND, MKCOL, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Depth');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Expose-Headers', 'ETag');
}

const server = http.createServer(async (req, res) => {
  cors(res);
  serverState.requests.push(req.method + ' ' + req.url);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/site') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>CookieBridge test site</title></head><body><h1>CookieBridge test site</h1></body></html>');
    return;
  }

  if (!url.pathname.startsWith('/dav/')) {
    res.writeHead(404);
    res.end('not found');
    return;
  }

  const auth = req.headers.authorization || '';
  if (auth !== 'Basic ' + Buffer.from('test:pass').toString('base64')) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="CookieBridge test"' });
    res.end('auth required');
    return;
  }

  const body = await readBody(req);
  if (url.pathname === '/dav/CookieBridge/' && req.method === 'PROPFIND') {
    res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
    res.end('<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/CookieBridge/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>');
    return;
  }
  if (url.pathname === '/dav/CookieBridge/' && req.method === 'MKCOL') {
    res.writeHead(405);
    res.end('already exists');
    return;
  }
  if (url.pathname === '/dav/CookieBridge/cookiebridge-sync.json' && req.method === 'PUT') {
    serverState.syncText = body;
    res.writeHead(201, { ETag: '"test-etag"' });
    res.end();
    return;
  }
  if (url.pathname === '/dav/CookieBridge/cookiebridge-sync.json' && req.method === 'GET') {
    if (!serverState.syncText) {
      res.writeHead(404);
      res.end('missing');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ETag: '"test-etag"' });
    res.end(serverState.syncText);
    return;
  }
  if (url.pathname.startsWith('/dav/CookieBridge/.cookiebridge-write-test')) {
    if (req.method === 'PUT') {
      serverState.files.set(url.pathname, body);
      res.writeHead(201);
      res.end();
      return;
    }
    if (req.method === 'DELETE') {
      serverState.files.delete(url.pathname);
      res.writeHead(204);
      res.end();
      return;
    }
  }
  res.writeHead(404);
  res.end('not found');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const siteUrl = `http://127.0.0.1:${port}/site`;
const davUrl = `http://127.0.0.1:${port}/dav/CookieBridge/`;

const context = await chromium.launchPersistentContext(PROFILE, {
  executablePath: EDGE,
  headless: true,
  viewport: { width: 1440, height: 1000 },
  args: [
    `--disable-extensions-except=${EXT}`,
    `--load-extension=${EXT}`,
    '--no-first-run',
    '--no-default-browser-check'
  ]
});

const errors = [];
const pageErrors = [];

try {

function watch(page, label) {
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(label + ': ' + message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(label + ': ' + error.message));
  return page;
}

let worker = context.serviceWorkers()[0];
if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 20000 });
const extensionId = new URL(worker.url()).host;
const extUrl = (relative) => `chrome-extension://${extensionId}/${relative}`;
console.log('extension id:', extensionId);

const page = watch(await context.newPage(), 'options');
await page.goto(extUrl('pages/options.html'));
await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
await page.waitForFunction(() => {
  const node = document.querySelector('#statTotal');
  return node && node.textContent !== '—';
});

async function send(message) {
  return page.evaluate(async (payload) => await CBApi.runtime.sendMessage(payload), message);
}

async function expectOk(message) {
  const response = await send(message);
  assert.equal(response && response.ok, true, JSON.stringify(response));
  return response;
}

const ping = await expectOk({ type: 'PING' });
assert.equal(ping.pong, true);

const base = await expectOk({ type: 'GET_STATE' });
const settings = structuredClone(base.settings);
settings.transport.webdav.url = davUrl;
settings.transport.webdav.username = 'test';
settings.transport.webdav.password = 'pass';
settings.encryption.enabled = true;
settings.encryption.passphrase = 'correct-horse-battery';
settings.filter.mode = 'allow';
settings.filter.allow = ['127.0.0.1'];
settings.filter.block = [];
settings.sync.mode = 'merge';
settings.sync.conflict = 'remote';
settings.sync.autoMinutes = 0;
settings.sync.includeSession = true;
settings.ui.theme = 'dark';
settings.ui.reflection = 'soft';
const saved = await expectOk({ type: 'SAVE_SETTINGS', settings });
assert.equal(saved.settings.transport.webdav.url, davUrl);
console.log('settings saved');

const site = watch(await context.newPage(), 'site');
await site.goto(siteUrl);
await site.evaluate(() => { document.cookie = 'cb_session=alpha; path=/; SameSite=Lax'; });

await page.evaluate(async ({ url }) => {
  await CBApi.cookies.set({
    url,
    name: 'cb_http_only',
    value: 'beta',
    path: '/',
    httpOnly: true,
    sameSite: 'lax'
  });
}, { url: siteUrl });

let cookies = await page.evaluate(async (url) => await CBApi.cookies.getAll({ url }), siteUrl);
const before = new Map(cookies.map((c) => [c.name, c.value]));
assert.equal(before.get('cb_session'), 'alpha');
assert.equal(before.get('cb_http_only'), 'beta');
console.log('cookies prepared:', cookies.length);

const domainCookie = await page.evaluate(async () => {
  const details = CB.cookieToSetDetails(CB.normalizeCookie({
    name: 'cb_domain_test',
    value: 'gamma',
    domain: '.example.com',
    path: '/',
    secure: true,
    httpOnly: false,
    hostOnly: false,
    sameSite: 'lax',
    session: true
  }));
  await CBApi.cookies.set(details);
  return await CBApi.cookies.getAll({ domain: 'example.com' });
});
const domainResult = domainCookie.find((cookie) => cookie.name === 'cb_domain_test');
assert.ok(domainResult, 'domain cookie should be writable');
assert.equal(domainResult.hostOnly, false);
assert.equal(domainResult.domain, '.example.com');
console.log('domain cookie write ok');

const first = await expectOk({ type: 'SYNC_NOW', trigger: 'manual' });
assert.equal(first.result.ok, true, JSON.stringify(first.result));
assert.ok(serverState.syncText, 'remote file should exist');
assert.ok(serverState.syncText.includes('cookiebridge-encrypted'));
assert.equal(serverState.syncText.includes('alpha'), false);
assert.equal(serverState.syncText.includes('beta'), false);
console.log('upload ok:', first.result.message);

for (const name of ['cb_session', 'cb_http_only']) {
  await page.evaluate(async ({ url, name }) => {
    await CBApi.cookies.remove({ url, name });
  }, { url: siteUrl, name });
}
cookies = await page.evaluate(async (url) => await CBApi.cookies.getAll({ url }), siteUrl);
assert.equal(cookies.length, 0);

const second = await expectOk({ type: 'SYNC_NOW', trigger: 'manual' });
assert.equal(second.result.ok, true, JSON.stringify(second.result));
assert.ok(second.result.added >= 2);
cookies = await page.evaluate(async (url) => await CBApi.cookies.getAll({ url }), siteUrl);
const after = new Map(cookies.map((c) => [c.name, c.value]));
assert.equal(after.get('cb_session'), 'alpha');
assert.equal(after.get('cb_http_only'), 'beta');
console.log('download ok:', second.result.message);

const wrong = structuredClone(saved.settings);
wrong.encryption.passphrase = 'wrong-passphrase';
await expectOk({ type: 'SAVE_SETTINGS', settings: wrong });
const wrongResult = await send({ type: 'SYNC_NOW', trigger: 'manual' });
assert.equal(wrongResult.ok, false);
assert.equal(wrongResult.error.code, 'decrypt_failed');
console.log('wrong passphrase rejected:', wrongResult.error.code);
await expectOk({ type: 'SAVE_SETTINGS', settings: saved.settings });

const exported = await expectOk({ type: 'EXPORT_PAYLOAD' });
assert.equal(exported.encrypted, true);
assert.equal(exported.text.includes('alpha'), false);
assert.equal(exported.count >= 2, true);
console.log('export ok:', exported.count, 'cookies');

await page.evaluate(async ({ url }) => {
  await CBApi.cookies.remove({ url, name: 'cb_session' });
}, { url: siteUrl });
const preview = await expectOk({ type: 'IMPORT_PREVIEW', text: exported.text });
assert.equal(preview.encrypted, true);
assert.ok(preview.allowed >= 2);
const imported = await expectOk({ type: 'IMPORT_APPLY', text: exported.text });
assert.equal(imported.ok, true);
cookies = await page.evaluate(async (url) => await CBApi.cookies.getAll({ url }), siteUrl);
assert.equal(cookies.find((c) => c.name === 'cb_session')?.value, 'alpha');
console.log('import ok:', imported.message);

const auto = structuredClone(saved.settings);
auto.sync.autoMinutes = 15;
await expectOk({ type: 'SAVE_SETTINGS', settings: auto });
const alarms = await page.evaluate(async () => await CBApi.alarms.getAll());
assert.ok(alarms.some((alarm) => alarm.name === 'cookiebridge-auto'));
const clearedAuto = structuredClone(auto);
clearedAuto.sync.autoMinutes = 0;
await expectOk({ type: 'SAVE_SETTINGS', settings: clearedAuto });
const alarmsAfter = await page.evaluate(async () => await CBApi.alarms.getAll());
assert.equal(alarmsAfter.some((alarm) => alarm.name === 'cookiebridge-auto'), false);
console.log('auto alarm create/clear ok');

const overview = await expectOk({ type: 'GET_OVERVIEW', url: siteUrl });
assert.equal(overview.site.domain, '127.0.0.1');
assert.equal(overview.site.enabled, true);
assert.ok(overview.site.total >= 2);
console.log('overview:', overview.stats);

const dualLan = structuredClone(saved.settings);
dualLan.transport.webdav.lanUrl = davUrl;
dualLan.transport.webdav.url = 'http://127.0.0.1:59999/dav/';
dualLan.transport.webdav.endpointMode = 'auto';
await expectOk({ type: 'SAVE_SETTINGS', settings: dualLan });
const lanResult = await expectOk({ type: 'SYNC_NOW', trigger: 'manual' });
assert.equal(lanResult.result.endpoint, 'lan');
assert.equal(lanResult.result.endpointLabel, '局域网');

const dualPublic = structuredClone(saved.settings);
dualPublic.transport.webdav.lanUrl = 'http://127.0.0.1:59999/dav/';
dualPublic.transport.webdav.url = davUrl;
dualPublic.transport.webdav.endpointMode = 'auto';
await expectOk({ type: 'SAVE_SETTINGS', settings: dualPublic });
const publicResult = await expectOk({ type: 'SYNC_NOW', trigger: 'manual' });
assert.equal(publicResult.result.endpoint, 'public');
assert.equal(publicResult.result.endpointLabel, '公网 / 隧道');
await expectOk({ type: 'SAVE_SETTINGS', settings: saved.settings });
console.log('dual endpoint fallback ok:', lanResult.result.endpoint, '->', publicResult.result.endpoint);

// Remote cookies outside the local allow-list must survive a merge upload.
const injectedRemote = await page.evaluate(async (passphrase) => {
  const payload = CB.createPayload([
    CB.normalizeCookie({
      name: 'excluded_remote',
      value: 'keep-me',
      domain: '.excluded.test',
      path: '/',
      secure: true,
      hostOnly: false,
      sameSite: 'lax',
      session: true
    }),
    CB.normalizeCookie({
      name: 'remote_allowed',
      value: 'from-remote',
      domain: '127.0.0.1',
      path: '/',
      secure: false,
      hostOnly: true,
      sameSite: 'lax',
      session: true
    })
  ], CB.normalizeSettings({ deviceId: 'remote-device', deviceName: 'Remote Browser' }), { source: 'sync' });
  return await CB.serializePayloadText(payload, { encryption: { enabled: true, passphrase } });
}, saved.settings.encryption.passphrase);
serverState.syncText = injectedRemote;

const preserveResult = await expectOk({ type: 'SYNC_NOW', trigger: 'manual' });
assert.equal(preserveResult.result.ok, true);
assert.equal(preserveResult.result.preserved, 1);
const remoteDecoded = await page.evaluate(async (payload) => await CB.parsePayloadText(payload.text, payload.passphrase), {
  text: serverState.syncText,
  passphrase: saved.settings.encryption.passphrase
});
assert.ok(remoteDecoded.cookies.find((cookie) => cookie.name === 'excluded_remote'));
assert.ok(remoteDecoded.cookies.find((cookie) => cookie.name === 'remote_allowed'));
const localAfterPreserve = await page.evaluate(async (url) => await CBApi.cookies.getAll({ url }), siteUrl);
assert.equal(localAfterPreserve.find((cookie) => cookie.name === 'excluded_remote'), undefined);
assert.equal(localAfterPreserve.find((cookie) => cookie.name === 'remote_allowed')?.value, 'from-remote');
console.log('merge preserved remote-only cookie:', preserveResult.result.preserved);

const toggleOff = await expectOk({ type: 'TOGGLE_SITE', domain: '127.0.0.1' });
assert.equal(toggleOff.enabled, false);
const toggleOn = await expectOk({ type: 'TOGGLE_SITE', domain: '127.0.0.1' });
assert.equal(toggleOn.enabled, true);
console.log('site switch toggled off/on');

const webTabs = await page.evaluate(async () => await CBApi.tabs.query({}));
assert.ok(webTabs.some((tab) => /^http:\/\/127\.0\.0\.1/.test(tab.url || '')), 'tab URLs should be visible');

// Restore the display settings used for screenshots.
const display = structuredClone(saved.settings);
display.sync.autoMinutes = 0;
display.ui.theme = 'dark';
display.ui.reflection = 'soft';
display.transport.webdav.url = 'https://cloud.example.com/remote.php/dav/files/me/CookieBridge/';
display.transport.webdav.lanUrl = 'http://192.168.1.10:8787/dav/';
display.transport.webdav.endpointMode = 'auto';
display.transport.webdav.username = 'me@example.com';
display.transport.webdav.password = 'app-password';
display.encryption.passphrase = saved.settings.encryption.passphrase;
display.filter = { mode: 'block', allow: [], block: ['doubleclick.net', 'ads.example.com'] };
await expectOk({ type: 'SAVE_SETTINGS', settings: display });
await page.reload();
await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
await page.waitForFunction(() => {
  const node = document.querySelector('#statTotal');
  return node && node.textContent !== '—';
});
await page.setViewportSize({ width: 1440, height: 1160 });
await page.waitForTimeout(500);
await page.waitForTimeout(700);

assert.equal((await page.evaluate(() => document.body.innerText)).includes('127.0.0.1'), false);
await page.screenshot({ path: path.join(SHOTS, 'options-dark.png') });
await page.click('[data-tab="sites"]');
await page.waitForFunction(() => !document.querySelector('#panel-sites').hidden);
await page.screenshot({ path: path.join(SHOTS, 'options-sites.png') });
await page.click('[data-tab="sync"]');
await page.waitForFunction(() => !document.querySelector('#panel-sync').hidden);

const popup = watch(await context.newPage(), 'popup');
await popup.setViewportSize({ width: 400, height: 580 });
await popup.goto(extUrl('pages/popup.html'));
await popup.waitForFunction(() => document.documentElement.dataset.ready === 'true');
await popup.waitForFunction(() => {
  const node = document.querySelector('#cookieCount');
  return node && node.textContent !== '—';
});
await popup.waitForTimeout(500);
assert.equal((await popup.evaluate(() => document.body.innerText)).includes('127.0.0.1'), false);
await popup.screenshot({ path: path.join(SHOTS, 'popup-dark.png') });

const importFile = path.join(ROOT, '.artifacts', 'CookieBridge-2026-12-19.cookies.json');
fs.writeFileSync(importFile, exported.text);
await popup.setInputFiles('#fileInput', importFile);
await popup.waitForFunction(() => document.querySelector('#importDialog').open === true);
await popup.waitForTimeout(500);
const dialogLenses = await popup.evaluate(() => document.querySelectorAll('#importDialog .qg-lens.qg-rendered').length);
assert.ok(dialogLenses >= 2, 'dialog glass should render after opening, got ' + dialogLenses);
await popup.screenshot({ path: path.join(SHOTS, 'popup-import.png') });
await popup.click('#cancelImport');
await popup.waitForFunction(() => document.querySelector('#importDialog').open === false);

const glassInfo = await popup.evaluate(() => ({
  hosts: document.querySelectorAll('.qg-host').length,
  lenses: document.querySelectorAll('.qg-lens').length,
  rendered: document.querySelectorAll('.qg-lens.qg-rendered').length,
  count: document.querySelector('#cookieCount').textContent,
  label: document.querySelector('#syncLabel').textContent,
  theme: document.documentElement.dataset.theme,
  canvas: (() => {
    const canvas = document.querySelector('#aurora');
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, Math.min(20, canvas.width), 20).data;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4) colors.add(data[i] + ',' + data[i + 1] + ',' + data[i + 2]);
    return { width: canvas.width, height: canvas.height, colors: colors.size };
  })()
}));
assert.ok(glassInfo.lenses >= 5, 'glass lenses should be mounted');
assert.ok(glassInfo.canvas.colors > 1, 'aurora canvas should not be flat');
const popupFit = await popup.evaluate(() => ({
  scrollHeight: document.documentElement.scrollHeight,
  footBottom: document.querySelector('.foot').getBoundingClientRect().bottom,
  trustBottom: document.querySelector('.trust-line').getBoundingClientRect().bottom
}));
assert.ok(popupFit.scrollHeight <= 580, 'popup should not overflow vertically');
assert.ok(popupFit.footBottom <= 580, 'popup footer should remain visible');
assert.ok(popupFit.trustBottom <= 580, 'trust line should remain visible');
console.log('glass:', glassInfo.hosts, 'hosts,', glassInfo.lenses, 'lenses,', glassInfo.rendered, 'rendered');

const lightSettings = structuredClone(display);
lightSettings.ui.theme = 'light';
await expectOk({ type: 'SAVE_SETTINGS', settings: lightSettings });
await popup.waitForFunction(() => document.documentElement.dataset.theme === 'light');
await popup.waitForTimeout(500);
await popup.screenshot({ path: path.join(SHOTS, 'popup-light.png') });
assert.equal(await popup.evaluate(() => document.documentElement.dataset.theme), 'light');

await page.reload();
await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(SHOTS, 'options-light.png') });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
assert.ok(overflow <= 2, 'options page should not overflow horizontally, got ' + overflow);

const restore = structuredClone(lightSettings);
restore.ui.theme = 'dark';
await expectOk({ type: 'SAVE_SETTINGS', settings: restore });

await popup.waitForTimeout(300);
const popupErrors = errors.filter((line) => line.startsWith('popup:'));
assert.deepEqual(pageErrors, []);
assert.deepEqual(popupErrors, []);
const optionErrors = errors.filter((line) => line.startsWith('options:'));
assert.deepEqual(optionErrors, []);

const summary = {
  extensionId,
  cookies: after.size,
  remoteBytes: serverState.syncText ? serverState.syncText.length : 0,
  glass: glassInfo,
  screenshots: fs.readdirSync(SHOTS),
  requests: serverState.requests.slice(0, 12)
};
console.log(JSON.stringify(summary, null, 2));
} finally {
  await context.close().catch(() => {});
  server.close();
}
