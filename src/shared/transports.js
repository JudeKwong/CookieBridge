/*!
 * CookieBridge WebDAV transport.
 * Uses the extension's host permission; no proxy or third-party service.
 */
(function (global) {
  'use strict';

  const CB = global.CB;
  const TIMEOUT_MS = 25000;

  function authHeader(webdav) {
    if (!webdav || !webdav.username) return {};
    const raw = webdav.username + ':' + (webdav.password || '');
    return { Authorization: 'Basic ' + CB.utf8ToBase64(raw) };
  }

  async function request(settings, method, url, options) {
    const opts = options || {};
    const webdav = settings.transport.webdav;
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, opts.timeout || TIMEOUT_MS);
    const headers = Object.assign(
      { 'Accept': 'application/json, text/plain, */*' },
      authHeader(webdav),
      opts.headers || {}
    );
    try {
      return await fetch(url, {
        method,
        headers,
        body: opts.body,
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'follow'
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw CB.err('network_error', '请求超时');
      throw CB.err('network_error', e && e.message ? e.message : '');
    } finally {
      clearTimeout(timer);
    }
  }

  function statusError(response) {
    if (response.status === 401 || response.status === 403) return CB.err('auth_failed');
    return CB.err('http_error', 'HTTP ' + response.status + (response.statusText ? ' ' + response.statusText : ''));
  }

  async function describeResponse(response) {
    if (response.status === 401 || response.status === 403) return CB.err('auth_failed');
    return CB.err('http_error', 'HTTP ' + response.status);
  }

  async function pull(settings) {
    const url = CB.transportFileUrl(settings);
    if (!url) throw CB.err('transport_not_configured');
    const response = await request(settings, 'GET', url, { timeout: 30000 });
    if (response.status === 404) return { text: null, etag: '' };
    if (!response.ok) throw statusError(response);
    const text = await response.text();
    if (text.length > CB.MAX_PAYLOAD_CHARS) throw CB.err('payload_too_large');
    return { text, etag: response.headers.get('etag') || '' };
  }

  async function ensureDirectory(settings) {
    const dir = CB.transportDirUrl(settings);
    if (!dir) throw CB.err('transport_not_configured');
    let response = await request(settings, 'PROPFIND', dir, {
      headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      body: '<?xml version="1.0" encoding="utf-8"?><propfind xmlns="DAV:"><prop><resourcetype/></prop></propfind>'
    });
    if (response.status === 401 || response.status === 403) throw CB.err('auth_failed');
    if (response.ok) return dir;
    if (response.status === 404) {
      response = await request(settings, 'MKCOL', dir, { headers: { 'Content-Type': 'text/plain' }, body: '' });
      if (response.status === 201 || response.status === 200 || response.status === 405) return dir;
      if (response.status === 409) throw CB.err('http_error', '父目录不存在，请先在 WebDAV 中创建上级目录');
      if (!response.ok) throw statusError(response);
      return dir;
    }
    if (response.status === 405 || response.status === 501) return dir;
    throw statusError(response);
  }

  async function push(settings, text) {
    if (String(text).length > CB.MAX_PAYLOAD_CHARS) throw CB.err('payload_too_large');
    await ensureDirectory(settings);
    const url = CB.transportFileUrl(settings);
    if (!url) throw CB.err('transport_not_configured');
    const response = await request(settings, 'PUT', url, {
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: text,
      timeout: 45000
    });
    if (!response.ok) throw statusError(response);
    return { status: response.status, etag: response.headers.get('etag') || '' };
  }

  async function test(settings) {
    const dir = await ensureDirectory(settings);
    const testUrl = dir + '.cookiebridge-write-test-' + Date.now().toString(36);
    const put = await request(settings, 'PUT', testUrl, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body: 'CookieBridge write test',
      timeout: 20000
    });
    if (!put.ok) throw statusError(put);
    try {
      await request(settings, 'DELETE', testUrl, { timeout: 10000 });
    } catch (e) {
      /* a leftover test file is harmless; write access is already proven */
    }
    return { ok: true, dir };
  }

  global.CBTransport = {
    pull,
    push,
    test,
    ensureDirectory,
    describeResponse
  };
})(globalThis);
