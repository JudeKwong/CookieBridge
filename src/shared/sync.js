/*!
 * CookieBridge sync engine.
 * Direction: merge (default), upload, download. Conflicts never delete cookies.
 */
(function (global) {
  'use strict';

  const CB = global.CB;
  const api = global.CBApi;
  const Store = global.CBStore;
  const Transport = global.CBTransport;

  let inFlight = false;

  function requireReady(settings) {
    if (!CB.isTransportReady(settings)) throw CB.err('transport_not_configured');
    if (settings.encryption.enabled) {
      const length = String(settings.encryption.passphrase || '').length;
      if (!length) throw CB.err('passphrase_required');
      if (length < 8) throw CB.err('passphrase_too_short');
    }
  }

  async function readLocal(settings) {
    const all = await api.cookies.getAll({});
    return CB.filterCookies(all, settings.filter, { includeSession: settings.sync.includeSession });
  }

  async function readRemote(settings) {
    const endpoints = CB.webdavEndpoints(settings);
    if (!endpoints.length) throw CB.err('transport_not_configured');
    let reachable = null;
    let pulled = null;
    const errors = [];
    for (const endpoint of endpoints) {
      try {
        const candidate = await Transport.pull(settings, endpoint);
        if (!reachable) reachable = endpoint;
        if (candidate.text != null) {
          pulled = candidate;
          break;
        }
      } catch (error) {
        errors.push({ endpoint, error });
      }
    }
    if (!reachable) {
      const first = errors[0] && errors[0].error;
      if (first) {
        first.detail = errors.map(function (item) {
          return item.endpoint.label + ': ' + CB.errorInfo(item.error).message;
        }).join('；').slice(0, 380);
      }
      throw first || CB.err('network_error');
    }
    if (!pulled || pulled.text == null) {
      return { payload: null, cookies: [], preserved: [], stats: {}, endpoint: reachable };
    }
    const payload = await CB.parsePayloadText(pulled.text, settings.encryption.passphrase);
    const all = CB.filterCookies(payload.cookies, { mode: 'all', allow: [], block: [] }, {
      includeSession: true
    });
    const filtered = CB.filterCookies(all.cookies, settings.filter, {
      includeSession: settings.sync.includeSession
    });
    const allowedKeys = new Set(filtered.cookies.map(CB.cookieKey));
    const preserved = all.cookies.filter(function (cookie) {
      return !allowedKeys.has(CB.cookieKey(cookie));
    });
    return {
      payload,
      cookies: filtered.cookies,
      preserved,
      stats: filtered.stats,
      endpoint: pulled.endpoint || reachable
    };
  }

  async function pushWithFallback(settings, text, preferred) {
    const endpoints = CB.webdavEndpoints(settings);
    if (!endpoints.length) throw CB.err('transport_not_configured');
    const ordered = preferred
      ? [preferred].concat(endpoints.filter(function (item) { return item.dirUrl !== preferred.dirUrl; }))
      : endpoints;
    const errors = [];
    for (const endpoint of ordered) {
      try {
        const result = await Transport.push(settings, text, endpoint);
        return { result, endpoint };
      } catch (error) {
        errors.push({ endpoint, error });
      }
    }
    const first = errors[0] && errors[0].error;
    if (first) {
      first.detail = errors.map(function (item) {
        return item.endpoint.label + ': ' + CB.errorInfo(item.error).message;
      }).join('；').slice(0, 380);
    }
    throw first || CB.err('network_error');
  }

  async function applyCookies(cookies) {
    let applied = 0;
    let failed = 0;
    const errors = [];
    for (const cookie of cookies) {
      const details = CB.cookieToSetDetails(cookie, { includeFirstPartyDomain: api.isFirefox });
      if (!details) {
        failed++;
        continue;
      }
      try {
        await api.cookies.set(details);
        applied++;
      } catch (e) {
        failed++;
        if (errors.length < 3) errors.push(String(e && e.message ? e.message : e).slice(0, 160));
      }
    }
    return { applied, failed, errors };
  }

  function planRemote(localCookies, remoteCookies, policy) {
    const local = new Map();
    for (const cookie of localCookies) local.set(CB.cookieKey(cookie), cookie);
    const plan = [];
    let added = 0;
    let updated = 0;
    let unchanged = 0;
    let kept = 0;
    const seen = new Set();
    for (const cookie of remoteCookies) {
      const key = CB.cookieKey(cookie);
      if (seen.has(key)) continue;
      seen.add(key);
      const current = local.get(key);
      if (!current) {
        plan.push(cookie);
        added++;
        continue;
      }
      if (!CB.compareCookiesForMerge(current, cookie, policy)) {
        kept++;
        continue;
      }
      if (CB.cookieSignature(current) === CB.cookieSignature(cookie)) {
        unchanged++;
        continue;
      }
      plan.push(cookie);
      updated++;
    }
    return { plan, added, updated, unchanged, kept };
  }

  async function saveOutcome(settings, result) {
    const meta = await Store.getMeta();
    const summary = {
      ok: !!result.ok,
      at: result.at,
      message: result.message || '',
      added: result.added || 0,
      updated: result.updated || 0,
      failed: result.failed || 0,
      mode: result.mode || '',
      trigger: result.trigger || '',
      endpoint: result.endpoint || ''
    };
    await Store.saveMeta({
      lastSyncAt: result.ok ? result.at : meta.lastSyncAt,
      lastResult: summary,
      lastTrigger: result.trigger || ''
    });
    await Store.addHistory({
      at: result.at,
      trigger: result.trigger,
      ok: result.ok,
      code: result.code || '',
      message: result.message || '',
      mode: result.mode,
      direction: result.direction,
      added: result.added,
      updated: result.updated,
      kept: result.kept,
      total: result.remoteTotal || result.localTotal || 0,
      durationMs: result.durationMs,
      transport: 'webdav',
      endpoint: result.endpoint || '',
      encrypted: settings.encryption.enabled
    });
    try {
      if (result.ok) {
        await api.action.setBadgeText({ text: '' });
      } else {
        await api.action.setBadgeText({ text: '!' });
        await api.action.setBadgeBackgroundColor({ color: '#d9534f' });
      }
    } catch (e) {
      /* badge is cosmetic */
    }
  }

  async function runSync(options) {
    const opts = options || {};
    const trigger = opts.trigger || 'manual';
    if (inFlight) throw CB.err('busy');
    inFlight = true;
    const started = Date.now();
    let settings = null;
    let mode = '';
    let direction = '';
    let localStats = null;
    try {
      settings = await Store.getSettings();
      mode = settings.sync.mode;
      direction = mode;
      requireReady(settings);
      const local = await readLocal(settings);
      localStats = local.stats;
      if (mode === 'upload' && !local.cookies.length) throw CB.err('no_cookies');

      if (mode === 'upload') {
        const endpoint = CB.webdavEndpoints(settings)[0];
        const payload = CB.createPayload(local.cookies, settings, { source: 'sync' });
        const text = await CB.serializePayloadText(payload, settings);
        const pushed = await pushWithFallback(settings, text, endpoint);
        const at = Date.now();
        const result = {
          ok: true,
          at,
          trigger,
          mode,
          direction,
          added: 0,
          updated: 0,
          kept: 0,
          failed: 0,
          localTotal: local.cookies.length,
          remoteTotal: 0,
          uploaded: local.cookies.length,
          endpoint: pushed.endpoint.kind,
          endpointLabel: pushed.endpoint.label,
          durationMs: at - started,
          encrypted: settings.encryption.enabled,
          message: '已上传 ' + local.cookies.length + ' 条 Cookie'
        };
        await saveOutcome(settings, result);
        return result;
      }

      let remote = await readRemote(settings);
      if (mode === 'download' && !remote.payload) throw CB.err('no_remote_data');

      if (!remote.payload) {
        if (!local.cookies.length) throw CB.err('no_cookies');
        // First merge with an empty remote behaves like an upload.
        const payload = CB.createPayload(local.cookies, settings, { source: 'sync' });
        const text = await CB.serializePayloadText(payload, settings);
        const pushed = await pushWithFallback(settings, text, remote.endpoint);
        const at = Date.now();
        const result = {
          ok: true,
          at,
          trigger,
          mode,
          direction,
          added: 0,
          updated: 0,
          kept: 0,
          failed: 0,
          localTotal: local.cookies.length,
          remoteTotal: 0,
          uploaded: local.cookies.length,
          endpoint: pushed.endpoint.kind,
          endpointLabel: pushed.endpoint.label,
          durationMs: at - started,
          encrypted: settings.encryption.enabled,
          message: '建立远端副本，已上传 ' + local.cookies.length + ' 条 Cookie'
        };
        await saveOutcome(settings, result);
        return result;
      }

      const policy = mode === 'download' ? 'remote' : settings.sync.conflict;
      if (!local.cookies.length && !remote.cookies.length && !remote.preserved.length) throw CB.err('no_cookies');
      const plan = planRemote(local.cookies, remote.cookies, policy);
      const applied = await applyCookies(plan.plan);
      const merged = CB.mergeCookies(local.cookies, remote.cookies, policy);

      let uploaded = 0;
      let usedEndpoint = remote.endpoint;
      if (mode === 'merge') {
        const uploadCookies = CB.combineForUpload(merged.cookies, remote.preserved);
        const payload = CB.createPayload(uploadCookies, settings, { source: 'sync' });
        const text = await CB.serializePayloadText(payload, settings);
        const pushed = await pushWithFallback(settings, text, remote.endpoint);
        usedEndpoint = pushed.endpoint;
        uploaded = uploadCookies.length;
      }

      const at = Date.now();
      const result = {
        ok: applied.failed === 0,
        at,
        trigger,
        mode,
        direction,
        added: plan.added,
        updated: plan.updated,
        kept: plan.kept,
        unchanged: plan.unchanged,
        failed: applied.failed,
        applied: applied.applied,
        localTotal: local.cookies.length,
        remoteTotal: remote.cookies.length,
        preserved: remote.preserved.length,
        uploaded,
        endpoint: usedEndpoint.kind,
        endpointLabel: usedEndpoint.label,
        durationMs: at - started,
        encrypted: settings.encryption.enabled,
        code: applied.failed ? 'cookie_set_failed' : '',
        message: applied.failed
          ? '部分 Cookie 写入失败（' + applied.failed + ' 条）'
          : (plan.added || plan.updated
            ? '同步完成：新增 ' + plan.added + '，更新 ' + plan.updated
            : '已是最新'),
        errors: applied.errors
      };
      await saveOutcome(settings, result);
      return result;
    } catch (e) {
      const info = CB.errorInfo(e);
      const at = Date.now();
      const failure = {
        ok: false,
        at,
        trigger,
        mode,
        direction,
        code: info.code,
        message: info.message,
        added: 0,
        updated: 0,
        kept: 0,
        failed: 0,
        localTotal: localStats ? localStats.total : 0,
        remoteTotal: 0,
        durationMs: at - started,
        encrypted: !!(settings && settings.encryption.enabled)
      };
      if (settings) {
        try {
          await saveOutcome(settings, failure);
        } catch (historyError) {
          /* never hide the original failure */
        }
      }
      throw e;
    } finally {
      inFlight = false;
    }
  }

  async function exportPayload() {
    const settings = await Store.getSettings();
    if (settings.encryption.enabled) {
      const length = String(settings.encryption.passphrase || '').length;
      if (!length) throw CB.err('passphrase_required');
      if (length < 8) throw CB.err('passphrase_too_short');
    }
    const local = await readLocal(settings);
    if (!local.cookies.length) throw CB.err('no_cookies');
    const payload = CB.createPayload(local.cookies, settings, { source: 'export' });
    const text = await CB.serializePayloadText(payload, settings);
    const stamp = new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    const filename = 'CookieBridge-' + stamp.getFullYear() + pad(stamp.getMonth() + 1) + pad(stamp.getDate()) +
      '-' + pad(stamp.getHours()) + pad(stamp.getMinutes()) + '.cookies.json';
    return {
      ok: true,
      text,
      filename,
      count: local.cookies.length,
      encrypted: settings.encryption.enabled,
      bytes: text.length,
      stats: local.stats
    };
  }

  async function importPreview(text) {
    const settings = await Store.getSettings();
    const payload = await CB.parsePayloadText(text, settings.encryption.passphrase);
    let encrypted = false;
    try {
      encrypted = CB.isEncryptedEnvelope(JSON.parse(String(text).replace(/^\uFEFF/, '')));
    } catch (e) {
      encrypted = false;
    }
    const filtered = CB.filterCookies(payload.cookies, settings.filter, {
      includeSession: settings.sync.includeSession
    });
    return {
      ok: true,
      count: payload.cookies.length,
      allowed: filtered.cookies.length,
      blocked: filtered.stats.blocked,
      invalid: payload.invalid + filtered.stats.invalid,
      partitioned: payload.partitioned + filtered.stats.partitioned,
      encrypted,
      device: payload.device,
      createdAt: payload.createdAt,
      capturedAt: payload.capturedAt,
      summary: CB.summarizeCookies(filtered.cookies),
      domains: CB.summarizeDomains(filtered.cookies).slice(0, 8)
    };
  }

  async function importApply(text) {
    const settings = await Store.getSettings();
    const payload = await CB.parsePayloadText(text, settings.encryption.passphrase);
    const filtered = CB.filterCookies(payload.cookies, settings.filter, {
      includeSession: settings.sync.includeSession
    });
    if (!filtered.cookies.length) throw CB.err('no_cookies');
    const local = await readLocal(settings);
    const plan = planRemote(local.cookies, filtered.cookies, 'remote');
    const applied = await applyCookies(plan.plan);
    const at = Date.now();
    const result = {
      ok: applied.failed === 0,
      at,
      trigger: 'import',
      mode: 'import',
      direction: 'download',
      added: plan.added,
      updated: plan.updated,
      kept: plan.kept,
      failed: applied.failed,
      remoteTotal: filtered.cookies.length,
      localTotal: local.cookies.length,
      durationMs: 0,
      encrypted: settings.encryption.enabled,
      code: applied.failed ? 'cookie_set_failed' : '',
      message: applied.failed
        ? '部分 Cookie 写入失败（' + applied.failed + ' 条）'
        : '导入完成：新增 ' + plan.added + '，更新 ' + plan.updated,
      errors: applied.errors
    };
    await Store.addHistory({
      at,
      trigger: 'import',
      ok: result.ok,
      code: result.code,
      message: result.message,
      mode: 'import',
      direction: 'download',
      added: result.added,
      updated: result.updated,
      kept: result.kept,
      total: result.remoteTotal,
      durationMs: 0,
      transport: 'file',
      encrypted: result.encrypted
    });
    return result;
  }

  async function getOverview(tabUrl) {
    const settings = await Store.getSettings();
    const meta = await Store.getMeta();
    const local = await readLocal(settings);
    const summary = CB.summarizeCookies(local.cookies);
    let site = null;
    if (tabUrl && /^https?:/i.test(tabUrl)) {
      try {
        const url = new URL(tabUrl);
        const all = await api.cookies.getAll({ url: url.toString() });
        const domain = url.hostname;
        const enabled = CB.isDomainAllowed(domain, settings.filter);
        const filtered = CB.filterCookies(all, { mode: 'all', allow: [], block: [] }, {
          includeSession: settings.sync.includeSession
        });
        site = {
          domain,
          url: url.toString(),
          total: filtered.cookies.length,
          enabled,
          allowedCount: enabled ? filtered.cookies.length : 0
        };
      } catch (e) {
        site = null;
      }
    }
    return {
      ok: true,
      settings,
      meta,
      stats: summary,
      filtered: local.stats,
      transportReady: CB.isTransportReady(settings),
      encryptionReady: CB.isEncryptionReady(settings),
      fileUrl: CB.transportFileUrl(settings),
      endpointMode: settings.transport.webdav.endpointMode || 'auto',
      endpoints: CB.webdavEndpoints(settings).map(function (endpoint) {
        return {
          kind: endpoint.kind,
          label: endpoint.label,
          baseUrl: endpoint.baseUrl,
          fileUrl: endpoint.fileUrl
        };
      }),
      site
    };
  }

  async function toggleSite(rawDomain) {
    const domain = CB.normalizeDomain(rawDomain);
    if (!domain) throw CB.err('invalid_payload', '域名无效');
    const settings = await Store.getSettings();
    const mode = settings.filter.mode;
    const listName = mode === 'allow' ? 'allow' : 'block';
    const list = new Set(settings.filter[listName]);
    const matching = Array.from(list).filter(function (pattern) {
      return CB.listMatches(domain, [pattern]);
    });
    if (matching.length) matching.forEach(function (pattern) { list.delete(pattern); });
    else list.add(domain);
    settings.filter[listName] = Array.from(list).sort();
    await Store.saveSettings(settings);
    const enabled = CB.isDomainAllowed(domain, settings.filter);
    return { ok: true, domain, enabled, mode, list: settings.filter[listName] };
  }

  global.CBSync = {
    runSync,
    exportPayload,
    importPreview,
    importApply,
    getOverview,
    toggleSite,
    readLocal,
    readRemote,
    applyCookies,
    isBusy: function () { return inFlight; }
  };
})(globalThis);
