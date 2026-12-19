import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/shared/core.js';

const CB = globalThis.CB;

function cookie(overrides = {}) {
  return CB.normalizeCookie({
    name: 'session',
    value: 'token',
    domain: '.example.com',
    path: '/',
    secure: true,
    httpOnly: true,
    sameSite: 'lax',
    expirationDate: Math.floor(Date.now() / 1000) + 3600,
    ...overrides
  });
}

test('normalizeDomain accepts urls, wildcards, ports and rejects garbage', () => {
  assert.equal(CB.normalizeDomain('https://www.Example.com/path?q=1'), 'www.example.com');
  assert.equal(CB.normalizeDomain('*.example.com'), 'example.com');
  assert.equal(CB.normalizeDomain('.example.com'), 'example.com');
  assert.equal(CB.normalizeDomain('example.com:8443'), 'example.com');
  assert.equal(CB.normalizeDomain('localhost'), 'localhost');
  assert.equal(CB.normalizeDomain('[::1]'), '::1');
  assert.equal(CB.normalizeDomain('例子.中国'), 'xn--fsqu00a.xn--fiqs8s');
  assert.equal(CB.normalizeDomain('not a domain!'), '');
  assert.equal(CB.normalizeDomain(''), '');
});

test('domain lists are normalized, deduplicated and bounded', () => {
  const list = CB.normalizeDomainList(['Example.com', '.example.com', '*.foo.dev', 'https://bar.io/x']);
  assert.deepEqual(list, ['example.com', 'foo.dev', 'bar.io']);
});

test('allow and block filters include subdomains', () => {
  const allow = { mode: 'allow', allow: ['example.com'], block: [] };
  assert.equal(CB.isDomainAllowed('example.com', allow), true);
  assert.equal(CB.isDomainAllowed('mail.example.com', allow), true);
  assert.equal(CB.isDomainAllowed('notexample.com', allow), false);
  assert.equal(CB.isDomainAllowed('example.org', allow), false);

  const block = { mode: 'block', allow: [], block: ['example.com'] };
  assert.equal(CB.isDomainAllowed('example.com', block), false);
  assert.equal(CB.isDomainAllowed('cdn.example.com', block), false);
  assert.equal(CB.isDomainAllowed('example.org', block), true);
  assert.equal(CB.isDomainAllowed('anything.dev', { mode: 'all', allow: [], block: ['example.com'] }), true);
});

test('filterCookies skips partitioned, expired and blocked cookies', () => {
  const now = Math.floor(Date.now() / 1000);
  const result = CB.filterCookies([
    cookie(),
    cookie({ name: 'partitioned', partitionKey: { topLevelSite: 'https://other.dev' } }),
    cookie({ name: 'expired', expirationDate: now - 10 }),
    cookie({ name: 'blocked', domain: '.blocked.dev' })
  ], { mode: 'block', allow: [], block: ['blocked.dev'] }, { includeSession: true });
  assert.equal(result.cookies.length, 1);
  assert.equal(result.cookies[0].name, 'session');
  assert.equal(result.stats.partitioned, 1);
  assert.equal(result.stats.expired, 1);
  assert.equal(result.stats.blocked, 1);
});

test('merge: remote policy adds and overwrites, local-only survives', () => {
  const local = [
    cookie({ name: 'a', value: 'local-a' }),
    cookie({ name: 'b', value: 'local-b' }),
    cookie({ name: 'only-local', value: 'keep' })
  ];
  const remote = [
    cookie({ name: 'a', value: 'remote-a' }),
    cookie({ name: 'b', value: 'local-b' }),
    cookie({ name: 'only-remote', value: 'new' })
  ];
  const merged = CB.mergeCookies(local, remote, 'remote');
  assert.equal(merged.cookies.length, 4);
  assert.equal(merged.added, 1);
  assert.equal(merged.updated, 1);
  assert.equal(merged.unchanged, 1);
  assert.equal(merged.localOnly, 1);
  const map = new Map(merged.cookies.map((c) => [c.name, c.value]));
  assert.equal(map.get('a'), 'remote-a');
  assert.equal(map.get('only-local'), 'keep');
  assert.equal(map.get('only-remote'), 'new');
});

test('merge: local policy never overwrites; expiry policy picks the longer life', () => {
  const now = Math.floor(Date.now() / 1000);
  const local = [cookie({ name: 'x', value: 'local', expirationDate: now + 100 })];
  const remote = [cookie({ name: 'x', value: 'remote', expirationDate: now + 5000 })];
  const localWins = CB.mergeCookies(local, remote, 'local');
  assert.equal(localWins.updated, 0);
  assert.equal(localWins.cookies[0].value, 'local');
  const expiry = CB.mergeCookies(local, remote, 'expiry');
  assert.equal(expiry.updated, 1);
  assert.equal(expiry.cookies[0].value, 'remote');
  const equal = CB.mergeCookies(
    [cookie({ name: 'x', value: 'local', expirationDate: now + 100 })],
    [cookie({ name: 'x', value: 'remote', expirationDate: now + 100 })],
    'expiry'
  );
  assert.equal(equal.cookies[0].value, 'local');
});

test('merge upload keeps remote cookies excluded by local site rules', () => {
  const merged = [cookie({ name: 'a', value: 'local-a' })];
  const preserved = [cookie({ name: 'remote-only', domain: '.other.dev', value: 'keep-me' })];
  const upload = CB.combineForUpload(merged, preserved);
  assert.equal(upload.length, 2);
  assert.equal(upload.find((c) => c.name === 'remote-only').value, 'keep-me');
  const duplicate = CB.combineForUpload(merged, [cookie({ name: 'a', value: 'should-not-win' })]);
  assert.equal(duplicate.length, 1);
  assert.equal(duplicate[0].value, 'local-a');
});

test('cookie write details: host-only, domain, session and sameSite mapping', () => {
  const now = Math.floor(Date.now() / 1000);
  const hostOnly = CB.cookieToSetDetails(cookie({
    domain: 'app.example.com',
    hostOnly: true,
    secure: false,
    sameSite: 'no_restriction'
  }));
  assert.equal(hostOnly.url, 'http://app.example.com/');
  assert.equal('domain' in hostOnly, false);
  assert.equal(hostOnly.sameSite, 'no_restriction');
  assert.ok(hostOnly.expirationDate > now);

  const domainCookie = CB.cookieToSetDetails(cookie({ domain: '.example.com', hostOnly: false }));
  assert.equal(domainCookie.domain, 'example.com');
  assert.equal(domainCookie.url, 'https://example.com/');

  const session = CB.cookieToSetDetails(cookie({ name: 's', session: true, expirationDate: undefined }));
  assert.equal('expirationDate' in session, false);

  const unspecified = CB.cookieToSetDetails(cookie({ sameSite: 'unspecified' }));
  assert.equal('sameSite' in unspecified, false);

  assert.equal(CB.cookieToSetDetails(cookie({ partitionKey: { topLevelSite: 'https://a.dev' } })), null);
  assert.equal(CB.cookieToSetDetails(cookie({ expirationDate: now - 5 })), null);
});

test('firstPartyDomain is only emitted when the caller asks for it', () => {
  const c = cookie({ firstPartyDomain: 'example.com' });
  assert.equal('firstPartyDomain' in CB.cookieToSetDetails(c), false);
  assert.equal(CB.cookieToSetDetails(c, { includeFirstPartyDomain: true }).firstPartyDomain, 'example.com');
});

test('payload creation is serializable and validates', () => {
  const settings = CB.normalizeSettings({ deviceId: 'dev-1', deviceName: 'Test Profile' });
  const payload = CB.createPayload([cookie(), cookie({ name: 'theme', value: 'dark' })], settings);
  assert.equal(payload.format, 'cookiebridge');
  assert.equal(payload.version, 1);
  assert.equal(payload.cookies.length, 2);
  assert.equal(payload.device.id, 'dev-1');
  assert.equal(payload.device.name, 'Test Profile');
  const parsed = CB.validatePayload(JSON.parse(JSON.stringify(payload)));
  assert.equal(parsed.cookies.length, 2);
  assert.equal(parsed.invalid, 0);
  assert.throws(() => CB.validatePayload({ format: 'nope' }), (error) => error.code === 'invalid_payload');
});

test('encrypted envelope round trip, wrong passphrase and plaintext parsing', async () => {
  const passphrase = 'correct horse battery staple';
  const raw = { format: 'cookiebridge', version: 1, cookies: [{ name: 'a', value: 'secret-token', domain: 'example.com' }] };
  const envelope = await CB.encryptJson(raw, passphrase);
  assert.equal(envelope.format, 'cookiebridge-encrypted');
  assert.equal(envelope.kdf.iterations, 310000);
  const text = JSON.stringify(envelope);
  assert.equal(text.includes('secret-token'), false);

  const parsed = await CB.parsePayloadText(text, passphrase);
  assert.equal(parsed.cookies[0].value, 'secret-token');

  await assert.rejects(
    () => CB.parsePayloadText(text, 'wrong password'),
    (error) => error.code === 'decrypt_failed'
  );
  await assert.rejects(
    () => CB.parsePayloadText(text, ''),
    (error) => error.code === 'passphrase_required'
  );

  const plain = await CB.serializePayloadText(
    CB.createPayload([cookie()], CB.normalizeSettings({ encryption: { enabled: false } })),
    CB.normalizeSettings({ encryption: { enabled: false } })
  );
  const parsedPlain = await CB.parsePayloadText(plain, '');
  assert.equal(parsedPlain.cookies.length, 1);
  const parsedWithBom = await CB.parsePayloadText('\uFEFF' + plain, '');
  assert.equal(parsedWithBom.cookies.length, 1);
});

test('settings normalize unknown values to safe defaults', () => {
  const s = CB.normalizeSettings({
    deviceName: '  My Browser  ',
    encryption: { enabled: false, passphrase: 'x'.repeat(999) },
    filter: { mode: 'wild', allow: 'Example.com', block: ['A.dev', 'a.dev'] },
    sync: { mode: 'bad', conflict: 'bad', autoMinutes: 7, includeSession: false },
    ui: { theme: 'neon', reflection: 'loud', reduceMotion: true }
  });
  assert.equal(s.deviceName, 'My Browser');
  assert.equal(s.encryption.enabled, false);
  assert.equal(s.encryption.passphrase.length, 256);
  assert.equal(s.filter.mode, 'all');
  assert.deepEqual(s.filter.allow, ['example.com']);
  assert.deepEqual(s.filter.block, ['a.dev']);
  assert.equal(s.sync.mode, 'merge');
  assert.equal(s.sync.conflict, 'remote');
  assert.equal(s.sync.autoMinutes, 0);
  assert.equal(s.sync.includeSession, false);
  assert.equal(s.ui.theme, 'auto');
  assert.equal(s.ui.reflection, 'soft');
  assert.equal(s.ui.reduceMotion, true);
});

test('WebDAV file URL is built from a directory URL', () => {
  const make = (url) => CB.normalizeSettings({ transport: { webdav: { url } } });
  assert.equal(
    CB.transportFileUrl(make('https://dav.example.com/dav/CookieBridge/')),
    'https://dav.example.com/dav/CookieBridge/cookiebridge-sync.json'
  );
  assert.equal(
    CB.transportFileUrl(make('https://dav.example.com/dav/CookieBridge')),
    'https://dav.example.com/dav/CookieBridge/cookiebridge-sync.json'
  );
  assert.equal(CB.transportFileUrl(make('ftp://dav.example.com/x')), '');
  assert.equal(CB.transportFileUrl(make('')), '');
  assert.equal(CB.isTransportReady(make('https://dav.example.com/x/')), true);
  assert.equal(CB.isTransportReady(make('')), false);
});

test('dual WebDAV endpoints honor mode, ordering and legacy migration', () => {
  const base = CB.normalizeSettings({
    transport: {
      webdav: {
        lanUrl: 'http://192.168.1.10:8787/dav/',
        url: 'https://sync.example.com/dav/',
        endpointMode: 'auto'
      }
    }
  });
  const auto = CB.webdavEndpoints(base);
  assert.equal(auto.length, 2);
  assert.deepEqual(auto.map((item) => item.kind), ['lan', 'public']);
  assert.equal(auto[0].fileUrl, 'http://192.168.1.10:8787/dav/cookiebridge-sync.json');
  assert.equal(auto[1].fileUrl, 'https://sync.example.com/dav/cookiebridge-sync.json');

  const lanOnly = CB.webdavEndpoints(CB.normalizeSettings({
    transport: { webdav: { lanUrl: 'http://10.0.0.2:8787/dav/', url: 'https://sync.example.com/dav/', endpointMode: 'lan' } }
  }));
  assert.equal(lanOnly.length, 1);
  assert.equal(lanOnly[0].kind, 'lan');
  assert.equal(CB.isTransportReady(CB.normalizeSettings({
    transport: { webdav: { url: 'https://sync.example.com/dav/', endpointMode: 'lan' } }
  })), false);

  const legacy = CB.normalizeSettings({ transport: { webdav: { url: 'https://sync.example.com/dav/' } } });
  assert.equal(legacy.transport.webdav.lanUrl, '');
  assert.equal(legacy.transport.webdav.endpointMode, 'auto');
  assert.deepEqual(CB.webdavEndpoints(legacy).map((item) => item.kind), ['public']);

  const duplicate = CB.webdavEndpoints(CB.normalizeSettings({
    transport: { webdav: { lanUrl: 'https://sync.example.com/dav/', url: 'https://sync.example.com/dav/', endpointMode: 'auto' } }
  }));
  assert.equal(duplicate.length, 1);
});

test('encryption readiness follows the enabled switch', () => {
  const on = CB.normalizeSettings({ encryption: { enabled: true, passphrase: 'short' } });
  const off = CB.normalizeSettings({ encryption: { enabled: false, passphrase: '' } });
  const good = CB.normalizeSettings({ encryption: { enabled: true, passphrase: '12345678' } });
  assert.equal(CB.isEncryptionReady(on), false);
  assert.equal(CB.isEncryptionReady(off), true);
  assert.equal(CB.isEncryptionReady(good), true);
});

test('summaries count unique domains and security flags', () => {
  const list = [
    cookie({ name: 'a', domain: '.example.com' }),
    cookie({ name: 'b', domain: 'mail.example.com' }),
    cookie({ name: 'c', domain: 'other.dev', secure: false, session: true, expirationDate: undefined })
  ];
  const summary = CB.summarizeCookies(list);
  assert.equal(summary.total, 3);
  assert.equal(summary.domains, 3);
  assert.equal(summary.secure, 2);
  assert.equal(summary.session, 1);
  const domains = CB.summarizeDomains(list);
  assert.equal(domains.length, 3);
});
