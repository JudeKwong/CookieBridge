/*!
 * CookieBridge core - pure logic shared by the extension pages and tests.
 * No browser API access lives here; everything is deterministic and testable.
 */
(function (global) {
  'use strict';

  const FORMAT = 'cookiebridge';
  const ENVELOPE_FORMAT = 'cookiebridge-encrypted';
  const PAYLOAD_VERSION = 1;
  const SETTINGS_SCHEMA = 1;
  const MAX_PAYLOAD_CHARS = 24 * 1024 * 1024;
  const MAX_COOKIES = 50000;
  const PBKDF2_ITERATIONS = 310000;

  const REFLECTIONS = ['soft', 'subtle', 'crystal'];
  const THEMES = ['auto', 'dark', 'light'];
  const FILTER_MODES = ['all', 'allow', 'block'];
  const SYNC_MODES = ['merge', 'upload', 'download'];
  const CONFLICT_POLICIES = ['remote', 'local', 'expiry'];

  const ERROR_MESSAGES = {
    no_transport: '还没有配置同步通道',
    transport_not_configured: 'WebDAV 地址还没有填写完整',
    passphrase_required: '需要先设置同步口令',
    passphrase_too_short: '同步口令至少需要 8 个字符',
    auth_failed: 'WebDAV 账号或密码不正确',
    not_found: '远端文件不存在',
    network_error: '无法连接远端服务器，请检查网络和地址',
    http_error: '远端服务器返回了错误',
    invalid_json: '文件不是有效的 JSON',
    invalid_payload: '文件不是 CookieBridge 同步数据',
    payload_too_large: '文件过大，已拒绝处理',
    decrypt_failed: '解密失败，口令可能不正确或文件已损坏',
    crypto_unavailable: '当前环境不支持加密接口',
    busy: '正在同步，请稍候',
    no_remote_data: '远端还没有同步数据，请先上传',
    no_cookies: '当前过滤条件下没有可同步的 Cookie',
    import_failed: '导入失败',
    save_failed: '保存设置失败',
    unknown: '发生未知错误'
  };

  function err(code, detail) {
    const e = new Error(ERROR_MESSAGES[code] || ERROR_MESSAGES.unknown);
    e.code = code || 'unknown';
    if (detail != null && detail !== '') e.detail = String(detail).slice(0, 400);
    return e;
  }

  function errorInfo(e) {
    if (!e) return { code: 'unknown', message: ERROR_MESSAGES.unknown };
    const code = typeof e === 'string' ? e : (e.code || 'unknown');
    const message = (typeof e === 'object' && e.message) || ERROR_MESSAGES[code] || ERROR_MESSAGES.unknown;
    const out = { code, message };
    if (e && e.detail) out.detail = String(e.detail).slice(0, 400);
    return out;
  }

  function clampText(value, max) {
    return String(value == null ? '' : value).slice(0, max);
  }

  function makeDeviceName(ua) {
    const s = String(ua || '');
    let browser = '浏览器';
    if (/Edg\//.test(s)) browser = 'Edge';
    else if (/Firefox\//.test(s)) browser = 'Firefox';
    else if (/OPR\//.test(s)) browser = 'Opera';
    else if (/Chrome\//.test(s)) browser = 'Chrome';
    else if (/Safari\//.test(s)) browser = 'Safari';
    let os = '';
    if (/Windows NT/.test(s)) os = 'Windows';
    else if (/Mac OS X|Macintosh/.test(s)) os = 'macOS';
    else if (/Android/.test(s)) os = 'Android';
    else if (/iPhone|iPad|iPod/.test(s)) os = 'iOS';
    else if (/Linux/.test(s)) os = 'Linux';
    return os ? browser + ' · ' + os : browser;
  }

  function defaultSettings(ua) {
    return {
      schema: SETTINGS_SCHEMA,
      deviceId: '',
      deviceName: makeDeviceName(ua),
      transport: {
        type: 'webdav',
        webdav: {
          lanUrl: '',
          url: '',
          username: '',
          password: '',
          remoteFile: 'cookiebridge-sync.json',
          endpointMode: 'auto'
        }
      },
      encryption: {
        enabled: true,
        passphrase: ''
      },
      filter: {
        mode: 'all',
        allow: [],
        block: []
      },
      sync: {
        mode: 'merge',
        conflict: 'remote',
        autoMinutes: 0,
        includeSession: true
      },
      ui: {
        theme: 'auto',
        reflection: 'soft',
        reduceMotion: false
      }
    };
  }

  function normalizeDomain(input) {
    let s = String(input == null ? '' : input).replace(/^\uFEFF/, '').trim().toLowerCase();
    if (!s) return '';
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
    s = s.split(/[/?#]/)[0];
    s = s.replace(/^\.+/, '');
    s = s.replace(/^\*\./, '');
    if (!s) return '';
    try {
      s = new URL('http://' + s).hostname;
    } catch (e) {
      return '';
    }
    s = s.replace(/^\[|\]$/g, '');
    if (!/^\[?[a-z0-9._:%-]+\]?$/.test(s)) return '';
    if (s.endsWith('.')) s = s.slice(0, -1);
    if (!s || s === 'localhost.') return '';
    return s;
  }

  function normalizeDomainList(list) {
    const source = Array.isArray(list) ? list : String(list || '').split(/[\s,;]+/);
    const out = [];
    const seen = new Set();
    for (const item of source) {
      const domain = normalizeDomain(item);
      if (!domain || seen.has(domain)) continue;
      seen.add(domain);
      out.push(domain);
      if (out.length >= 2000) break;
    }
    return out;
  }

  function normalizeSettings(raw, ua) {
    const base = defaultSettings(ua);
    if (!raw || typeof raw !== 'object') return base;
    const s = {
      schema: SETTINGS_SCHEMA,
      deviceId: clampText(raw.deviceId, 80),
      deviceName: clampText(raw.deviceName, 64).trim() || base.deviceName,
      transport: {
        type: raw.transport && raw.transport.type === 'webdav' ? 'webdav' : 'webdav',
        webdav: {
          lanUrl: clampText(raw.transport && raw.transport.webdav && raw.transport.webdav.lanUrl, 2048).trim(),
          url: clampText(raw.transport && raw.transport.webdav && raw.transport.webdav.url, 2048).trim(),
          username: clampText(raw.transport && raw.transport.webdav && raw.transport.webdav.username, 256).trim(),
          password: clampText(raw.transport && raw.transport.webdav && raw.transport.webdav.password, 1024),
          remoteFile: 'cookiebridge-sync.json',
          endpointMode: ['auto', 'lan', 'public'].includes(raw.transport && raw.transport.webdav && raw.transport.webdav.endpointMode)
            ? raw.transport.webdav.endpointMode
            : 'auto'
        }
      },
      encryption: {
        enabled: !(raw.encryption && raw.encryption.enabled === false),
        passphrase: clampText(raw.encryption && raw.encryption.passphrase, 256)
      },
      filter: {
        mode: FILTER_MODES.includes(raw.filter && raw.filter.mode) ? raw.filter.mode : 'all',
        allow: normalizeDomainList(raw.filter && raw.filter.allow),
        block: normalizeDomainList(raw.filter && raw.filter.block)
      },
      sync: {
        mode: SYNC_MODES.includes(raw.sync && raw.sync.mode) ? raw.sync.mode : 'merge',
        conflict: CONFLICT_POLICIES.includes(raw.sync && raw.sync.conflict) ? raw.sync.conflict : 'remote',
        autoMinutes: [0, 15, 60, 360, 1440].includes(Number(raw.sync && raw.sync.autoMinutes))
          ? Number(raw.sync.autoMinutes)
          : 0,
        includeSession: !(raw.sync && raw.sync.includeSession === false)
      },
      ui: {
        theme: THEMES.includes(raw.ui && raw.ui.theme) ? raw.ui.theme : 'auto',
        reflection: REFLECTIONS.includes(raw.ui && raw.ui.reflection) ? raw.ui.reflection : 'soft',
        reduceMotion: !!(raw.ui && raw.ui.reduceMotion)
      }
    };
    return s;
  }

  function resolveTheme(theme) {
    if (theme === 'dark' || theme === 'light') return theme;
    try {
      return global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch (e) {
      return 'dark';
    }
  }

  function domainHost(domain) {
    return String(domain || '').trim().toLowerCase().replace(/^\.+/, '').replace(/^\[|\]$/g, '');
  }

  function listMatches(host, list) {
    const h = domainHost(host);
    if (!h) return false;
    return list.some(function (item) {
      return h === item || h.endsWith('.' + item);
    });
  }

  function isDomainAllowed(domain, filter) {
    if (!filter) return true;
    if (filter.mode === 'allow') return listMatches(domain, filter.allow || []);
    if (filter.mode === 'block') return !listMatches(domain, filter.block || []);
    return true;
  }

  function normalizeSameSite(value) {
    const s = String(value || '').toLowerCase();
    if (s === 'lax' || s === 'strict' || s === 'no_restriction') return s;
    return 'unspecified';
  }

  function normalizeCookie(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name == null ? '' : raw.name);
    const domain = String(raw.domain == null ? '' : raw.domain).trim().toLowerCase();
    if (!name || !domain) return null;
    const value = String(raw.value == null ? '' : raw.value);
    if (name.length > 512 || value.length > 8192) return null;
    const path = String(raw.path || '/').slice(0, 1024) || '/';
    const expiration = Number(raw.expirationDate);
    const hasExpiration = Number.isFinite(expiration) && expiration > 0;
    const session = raw.session === true || !hasExpiration;
    const partitionKey = raw.partitionKey && typeof raw.partitionKey === 'object' ? raw.partitionKey : null;
    return {
      name,
      value,
      domain,
      path,
      secure: !!raw.secure,
      httpOnly: !!raw.httpOnly,
      hostOnly: raw.hostOnly === true || (raw.hostOnly == null && !domain.startsWith('.')),
      sameSite: normalizeSameSite(raw.sameSite),
      session,
      expirationDate: session ? undefined : expiration,
      firstPartyDomain: raw.firstPartyDomain ? String(raw.firstPartyDomain).slice(0, 255) : undefined,
      partitioned: !!partitionKey || raw.partitioned === true,
      partitionKey
    };
  }

  function serializeCookie(cookie) {
    const out = {
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      path: cookie.path,
      secure: !!cookie.secure,
      httpOnly: !!cookie.httpOnly,
      hostOnly: !!cookie.hostOnly,
      sameSite: cookie.sameSite || 'unspecified',
      session: cookie.session !== false
    };
    if (!out.session && Number.isFinite(cookie.expirationDate)) out.expirationDate = cookie.expirationDate;
    if (cookie.firstPartyDomain) out.firstPartyDomain = cookie.firstPartyDomain;
    return out;
  }

  function cookieKey(cookie) {
    return [cookie.domain, cookie.path, cookie.name, cookie.firstPartyDomain || ''].join('\u0000');
  }

  function cookieSignature(cookie) {
    return [
      cookie.value,
      cookie.secure ? '1' : '0',
      cookie.httpOnly ? '1' : '0',
      cookie.sameSite || 'unspecified',
      cookie.session ? 's' : String(cookie.expirationDate || '')
    ].join('\u0000');
  }

  function filterCookies(cookies, filter, options) {
    const opts = options || {};
    const out = [];
    const stats = { total: 0, invalid: 0, partitioned: 0, blocked: 0, sessionSkipped: 0, expired: 0 };
    const now = Date.now() / 1000;
    for (const raw of Array.isArray(cookies) ? cookies : []) {
      stats.total++;
      const cookie = normalizeCookie(raw);
      if (!cookie) {
        stats.invalid++;
        continue;
      }
      if (cookie.partitioned) {
        stats.partitioned++;
        continue;
      }
      if (!cookie.session && cookie.expirationDate <= now) {
        stats.expired++;
        continue;
      }
      if (opts.includeSession === false && cookie.session) {
        stats.sessionSkipped++;
        continue;
      }
      if (!isDomainAllowed(cookie.domain, filter)) {
        stats.blocked++;
        continue;
      }
      out.push(cookie);
    }
    return { cookies: out, stats };
  }

  function compareCookiesForMerge(local, remote, policy) {
    if (policy === 'local') return false;
    if (policy === 'remote') return true;
    const l = local.expirationDate || 0;
    const r = remote.expirationDate || 0;
    return r > l;
  }

  function mergeCookies(localCookies, remoteCookies, policy) {
    const local = new Map();
    const remote = new Map();
    for (const cookie of localCookies) local.set(cookieKey(cookie), cookie);
    for (const cookie of remoteCookies) remote.set(cookieKey(cookie), cookie);
    const map = new Map(local);
    const result = {
      cookies: [],
      added: 0,
      updated: 0,
      unchanged: 0,
      keptLocal: 0,
      localOnly: 0,
      remoteOnly: 0
    };
    for (const [key, remoteCookie] of remote) {
      const localCookie = map.get(key);
      if (!localCookie) {
        map.set(key, remoteCookie);
        result.added++;
        result.remoteOnly++;
        continue;
      }
      if (!compareCookiesForMerge(localCookie, remoteCookie, policy)) {
        result.keptLocal++;
        continue;
      }
      if (cookieSignature(localCookie) === cookieSignature(remoteCookie)) {
        result.unchanged++;
        continue;
      }
      map.set(key, remoteCookie);
      result.updated++;
    }
    for (const key of local.keys()) {
      if (!remote.has(key)) {
        result.localOnly++;
        result.keptLocal++;
      }
    }
    result.cookies = sortCookies(Array.from(map.values()));
    return result;
  }

  function sortCookies(cookies) {
    return cookies.slice().sort(function (a, b) {
      const da = domainHost(a.domain);
      const db = domainHost(b.domain);
      if (da !== db) return da < db ? -1 : 1;
      if (a.path !== b.path) return a.path < b.path ? -1 : 1;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
  }

  // Remote cookies excluded by the local site rules must survive a merge upload.
  function combineForUpload(mergedCookies, preservedCookies) {
    const map = new Map();
    for (const cookie of mergedCookies) map.set(cookieKey(cookie), cookie);
    for (const cookie of preservedCookies || []) {
      const key = cookieKey(cookie);
      if (!map.has(key)) map.set(key, cookie);
    }
    return sortCookies(Array.from(map.values()));
  }

  function buildCookieUrl(cookie) {
    let host = domainHost(cookie.domain);
    if (host.includes(':') && !host.startsWith('[')) host = '[' + host + ']';
    const path = String(cookie.path || '/').startsWith('/') ? cookie.path : '/' + cookie.path;
    return (cookie.secure ? 'https' : 'http') + '://' + host + path;
  }

  function cookieToSetDetails(cookie, options) {
    const opts = options || {};
    if (!cookie || cookie.partitioned) return null;
    const now = Date.now() / 1000;
    if (!cookie.session && (!Number.isFinite(cookie.expirationDate) || cookie.expirationDate <= now)) return null;
    const details = {
      url: buildCookieUrl(cookie),
      name: cookie.name,
      value: cookie.value,
      path: cookie.path || '/',
      secure: !!cookie.secure,
      httpOnly: !!cookie.httpOnly
    };
    if (!cookie.hostOnly && cookie.domain) details.domain = cookie.domain.replace(/^\.+/, '');
    if (!cookie.session) details.expirationDate = cookie.expirationDate;
    if (cookie.sameSite && cookie.sameSite !== 'unspecified') details.sameSite = cookie.sameSite;
    if (opts.includeFirstPartyDomain && cookie.firstPartyDomain) details.firstPartyDomain = cookie.firstPartyDomain;
    return details;
  }

  function summarizeCookies(cookies) {
    const domains = new Set();
    let secure = 0;
    let session = 0;
    for (const cookie of cookies) {
      domains.add(domainHost(cookie.domain));
      if (cookie.secure) secure++;
      if (cookie.session) session++;
    }
    return { total: cookies.length, domains: domains.size, secure, session };
  }

  function summarizeDomains(cookies) {
    const map = new Map();
    for (const cookie of cookies) {
      const host = domainHost(cookie.domain);
      map.set(host, (map.get(host) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(function (entry) { return { domain: entry[0], count: entry[1] }; })
      .sort(function (a, b) { return b.count - a.count || (a.domain < b.domain ? -1 : 1); });
  }

  function createPayload(cookies, settings, meta) {
    const m = meta || {};
    return {
      format: FORMAT,
      version: PAYLOAD_VERSION,
      createdAt: new Date().toISOString(),
      capturedAt: Date.now(),
      device: {
        id: clampText(settings.deviceId, 80),
        name: clampText(settings.deviceName, 64),
        browser: makeDeviceName(global.navigator && global.navigator.userAgent)
      },
      source: m.source || 'extension',
      cookies: cookies.map(serializeCookie)
    };
  }

  function validatePayload(raw) {
    if (!raw || typeof raw !== 'object' || raw.format !== FORMAT) throw err('invalid_payload');
    if (Number(raw.version) > PAYLOAD_VERSION) throw err('invalid_payload', '请升级扩展后再导入此文件');
    if (!Array.isArray(raw.cookies)) throw err('invalid_payload');
    if (raw.cookies.length > MAX_COOKIES) throw err('payload_too_large');
    const cookies = [];
    let invalid = 0;
    let partitioned = 0;
    for (const item of raw.cookies) {
      const cookie = normalizeCookie(item);
      if (!cookie) {
        invalid++;
        continue;
      }
      if (cookie.partitioned) {
        partitioned++;
        continue;
      }
      cookies.push(cookie);
    }
    if (!cookies.length && raw.cookies.length) throw err('invalid_payload');
    return {
      format: FORMAT,
      version: Number(raw.version) || 1,
      createdAt: raw.createdAt ? String(raw.createdAt).slice(0, 64) : '',
      capturedAt: Number(raw.capturedAt) || 0,
      device: raw.device && typeof raw.device === 'object'
        ? { id: clampText(raw.device.id, 80), name: clampText(raw.device.name, 64), browser: clampText(raw.device.browser, 64) }
        : { id: '', name: '', browser: '' },
      cookies,
      invalid,
      partitioned
    };
  }

  function randomBytes(length) {
    const bytes = new Uint8Array(length);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(bytes);
    else throw err('crypto_unavailable');
    return bytes;
  }

  function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return global.btoa(binary);
  }

  function base64ToBytes(text) {
    const binary = global.atob(String(text || ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function utf8ToBase64(text) {
    return bytesToBase64(new TextEncoder().encode(String(text)));
  }

  function getSubtle() {
    if (!global.crypto || !global.crypto.subtle) throw err('crypto_unavailable');
    return global.crypto.subtle;
  }

  async function deriveKey(passphrase, salt, iterations) {
    const subtle = getSubtle();
    const material = await subtle.importKey(
      'raw',
      new TextEncoder().encode(String(passphrase)),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptJson(value, passphrase) {
    if (!passphrase || String(passphrase).length < 8) throw err('passphrase_too_short');
    const subtle = getSubtle();
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
    const plaintext = new TextEncoder().encode(JSON.stringify(value));
    const ciphertext = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, plaintext));
    return {
      format: ENVELOPE_FORMAT,
      version: 1,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS },
      cipher: { name: 'AES-GCM', tagLength: 128 },
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      data: bytesToBase64(ciphertext),
      createdAt: new Date().toISOString()
    };
  }

  function isEncryptedEnvelope(value) {
    return !!(value && typeof value === 'object' && value.format === ENVELOPE_FORMAT);
  }

  async function decryptEnvelope(envelope, passphrase) {
    if (!passphrase) throw err('passphrase_required');
    if (!isEncryptedEnvelope(envelope) || !envelope.salt || !envelope.iv || !envelope.data) throw err('invalid_payload');
    try {
      const subtle = getSubtle();
      const iterations = Number(envelope.kdf && envelope.kdf.iterations);
      if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 1000000) {
        throw err('invalid_payload', '不支持的密钥派生参数');
      }
      const salt = base64ToBytes(envelope.salt);
      const iv = base64ToBytes(envelope.iv);
      const data = base64ToBytes(envelope.data);
      if (salt.length < 8 || salt.length > 64 || iv.length < 12 || iv.length > 16 || data.length < 16) {
        throw err('invalid_payload', '加密数据格式不正确');
      }
      const key = await deriveKey(passphrase, salt, iterations);
      const plaintext = await subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, data);
      return JSON.parse(new TextDecoder().decode(plaintext));
    } catch (e) {
      if (e && e.code) throw e;
      throw err('decrypt_failed');
    }
  }

  async function parsePayloadText(text, passphrase) {
    const source = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    if (source.length > MAX_PAYLOAD_CHARS) throw err('payload_too_large');
    let parsed;
    try {
      parsed = JSON.parse(source);
    } catch (e) {
      throw err('invalid_json');
    }
    if (isEncryptedEnvelope(parsed)) {
      if (!passphrase) throw err('passphrase_required');
      parsed = await decryptEnvelope(parsed, passphrase);
    }
    return validatePayload(parsed);
  }

  async function serializePayloadText(payload, settings) {
    const value = settings && settings.encryption && settings.encryption.enabled
      ? await encryptJson(payload, settings.encryption.passphrase)
      : payload;
    return JSON.stringify(value);
  }

  function transportDirUrlFor(rawUrl) {
    const raw = String(rawUrl || '').trim();
    if (!raw) return '';
    let base;
    try {
      base = new URL(raw);
    } catch (e) {
      return '';
    }
    if (base.protocol !== 'http:' && base.protocol !== 'https:') return '';
    if (!/\/$/.test(base.pathname)) base.pathname += '/';
    base.search = '';
    base.hash = '';
    return base.toString();
  }

  function transportFileUrlFor(rawUrl, remoteFile) {
    const dir = transportDirUrlFor(rawUrl);
    if (!dir) return '';
    const base = new URL(dir);
    base.pathname += String(remoteFile || 'cookiebridge-sync.json');
    return base.toString();
  }

  function transportFileUrl(settings) {
    const w = settings && settings.transport && settings.transport.webdav;
    return transportFileUrlFor(w && w.url, w && w.remoteFile);
  }

  function transportDirUrl(settings) {
    const w = settings && settings.transport && settings.transport.webdav;
    return transportDirUrlFor(w && w.url);
  }

  function webdavEndpoints(settings) {
    const w = settings && settings.transport && settings.transport.webdav;
    if (!w) return [];
    const mode = ['auto', 'lan', 'public'].includes(w.endpointMode) ? w.endpointMode : 'auto';
    const candidates = [];
    if (mode === 'auto' || mode === 'lan') candidates.push({ kind: 'lan', label: '局域网', baseUrl: w.lanUrl });
    if (mode === 'auto' || mode === 'public') candidates.push({ kind: 'public', label: '公网 / 隧道', baseUrl: w.url });
    const seen = new Set();
    const out = [];
    for (const candidate of candidates) {
      const dirUrl = transportDirUrlFor(candidate.baseUrl);
      if (!dirUrl || seen.has(dirUrl)) continue;
      seen.add(dirUrl);
      out.push({
        kind: candidate.kind,
        label: candidate.label,
        baseUrl: candidate.baseUrl,
        dirUrl,
        fileUrl: transportFileUrlFor(candidate.baseUrl, w.remoteFile)
      });
    }
    return out;
  }

  function isTransportReady(settings) {
    return webdavEndpoints(settings).length > 0;
  }

  function isEncryptionReady(settings) {
    if (!settings || !settings.encryption || !settings.encryption.enabled) return true;
    return String(settings.encryption.passphrase || '').length >= 8;
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }

  function formatDateTime(timestamp) {
    const t = Number(timestamp);
    if (!t) return '从未';
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
      }).format(new Date(t));
    } catch (e) {
      return new Date(t).toLocaleString();
    }
  }

  function formatRelativeTime(timestamp, now) {
    const t = Number(timestamp);
    if (!t) return '从未';
    const diff = Math.max(0, Number(now || Date.now()) - t);
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < 30 * 24 * 60 * 60 * 1000) return Math.floor(diff / 86400000) + ' 天前';
    return formatDateTime(t);
  }

  function syncResultSummary(result) {
    if (!result) return '还没有同步记录';
    if (!result.ok) return result.message || '同步失败';
    const parts = [];
    if (result.added) parts.push('新增 ' + result.added);
    if (result.updated) parts.push('更新 ' + result.updated);
    if (!parts.length) parts.push('已是最新');
    return parts.join(' · ');
  }

  const CB = {
    FORMAT,
    ENVELOPE_FORMAT,
    PAYLOAD_VERSION,
    SETTINGS_SCHEMA,
    MAX_PAYLOAD_CHARS,
    MAX_COOKIES,
    PBKDF2_ITERATIONS,
    REFLECTIONS,
    THEMES,
    FILTER_MODES,
    SYNC_MODES,
    CONFLICT_POLICIES,
    ERROR_MESSAGES,
    err,
    errorInfo,
    makeDeviceName,
    defaultSettings,
    normalizeSettings,
    resolveTheme,
    normalizeDomain,
    normalizeDomainList,
    domainHost,
    listMatches,
    isDomainAllowed,
    normalizeCookie,
    serializeCookie,
    cookieKey,
    cookieSignature,
    filterCookies,
    compareCookiesForMerge,
    mergeCookies,
    sortCookies,
    combineForUpload,
    buildCookieUrl,
    cookieToSetDetails,
    summarizeCookies,
    summarizeDomains,
    createPayload,
    validatePayload,
    encryptJson,
    decryptEnvelope,
    isEncryptedEnvelope,
    parsePayloadText,
    serializePayloadText,
    transportFileUrl,
    transportDirUrl,
    transportFileUrlFor,
    transportDirUrlFor,
    webdavEndpoints,
    isTransportReady,
    isEncryptionReady,
    utf8ToBase64,
    bytesToBase64,
    base64ToBytes,
    formatBytes,
    formatDateTime,
    formatRelativeTime,
    syncResultSummary
  };

  global.CB = CB;
})(globalThis);
