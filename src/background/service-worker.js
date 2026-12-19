/*!
 * CookieBridge background entry.
 * Chromium loads this as a classic service worker (importScripts);
 * Firefox loads the dependency list from manifest background.scripts.
 */
if (typeof importScripts === 'function' && !globalThis.CB) {
  importScripts(
    '/shared/core.js',
    '/shared/api.js',
    '/shared/storage.js',
    '/shared/transports.js',
    '/shared/sync.js'
  );
}

(function (global) {
  'use strict';

  const CB = global.CB;
  const api = global.CBApi;
  const Store = global.CBStore;
  const Sync = global.CBSync;
  const Transport = global.CBTransport;

  async function statePayload(extra) {
    const settings = await Store.getSettings();
    const meta = await Store.getMeta();
    const history = await Store.getHistory();
    return Object.assign({
      ok: true,
      settings,
      meta,
      history,
      transportReady: CB.isTransportReady(settings),
      encryptionReady: CB.isEncryptionReady(settings),
      fileUrl: CB.transportFileUrl(settings),
      version: api.runtime.getManifest().version,
      device: CB.makeDeviceName(global.navigator && global.navigator.userAgent)
    }, extra || {});
  }

  async function handleMessage(message) {
    const type = message && message.type;
    switch (type) {
      case 'PING':
        return { ok: true, pong: true, version: api.runtime.getManifest().version };
      case 'GET_OVERVIEW':
        return Sync.getOverview(message.url);
      case 'GET_STATE':
        return statePayload();
      case 'SAVE_SETTINGS': {
        const current = await Store.getSettings();
        const incoming = message.settings || {};
        if (!incoming.deviceId) incoming.deviceId = current.deviceId;
        const settings = await Store.saveSettings(incoming);
        await Store.applyAutoAlarm(settings);
        const warnings = [];
        if (settings.sync.autoMinutes && !CB.isTransportReady(settings)) {
          warnings.push('自动同步需要先填写 WebDAV 地址');
        }
        if (settings.sync.autoMinutes && !CB.isEncryptionReady(settings)) {
          warnings.push('自动同步需要先设置同步口令');
        }
        return statePayload({ warnings });
      }
      case 'TEST_CONNECTION': {
        const settings = await Store.getSettings();
        if (!CB.isTransportReady(settings)) throw CB.err('transport_not_configured');
        const result = await Transport.testAll(settings);
        const successes = result.endpoints.filter(function (endpoint) { return endpoint.ok; });
        return {
          ok: true,
          endpoints: result.endpoints,
          dir: successes.length ? successes[0].dir : '',
          success: successes.length > 0,
          message: successes.length + '/' + result.endpoints.length + ' 个地址可读写'
        };
      }
      case 'SYNC_NOW': {
        const result = await Sync.runSync({ trigger: message.trigger || 'manual' });
        return { ok: true, result };
      }
      case 'EXPORT_PAYLOAD':
        return Sync.exportPayload();
      case 'IMPORT_PREVIEW':
        if (!message.text) throw CB.err('invalid_payload');
        return Sync.importPreview(message.text);
      case 'IMPORT_APPLY':
        if (!message.text) throw CB.err('invalid_payload');
        return Sync.importApply(message.text);
      case 'TOGGLE_SITE':
        return Sync.toggleSite(message.domain);
      case 'GET_HISTORY':
        return { ok: true, history: await Store.getHistory() };
      case 'CLEAR_HISTORY':
        await Store.clearHistory();
        return { ok: true };
      case 'RESET_SETTINGS': {
        const settings = await Store.resetSettings();
        return statePayload({ settings });
      }
      case 'OPEN_OPTIONS':
        await api.runtime.openOptionsPage();
        return { ok: true };
      default:
        return { ok: false, error: { code: 'unknown', message: '未知操作：' + String(type || '') } };
    }
  }

  api.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    handleMessage(message, sender)
      .then(function (response) { sendResponse(response); })
      .catch(function (error) {
        const info = CB.errorInfo(error);
        sendResponse({ ok: false, error: info });
      });
    return true;
  });

  api.runtime.onInstalled.addListener(function (details) {
    (async function () {
      const settings = await Store.getSettings();
      await Store.applyAutoAlarm(settings);
      try {
        await api.action.setBadgeText({ text: '' });
      } catch (e) {
        /* cosmetic */
      }
      if (details && details.reason === 'install') {
        setTimeout(function () { api.runtime.openOptionsPage(); }, 600);
      }
    })().catch(function () {
      /* startup work must not crash the worker */
    });
  });

  api.runtime.onStartup.addListener(function () {
    (async function () {
      const settings = await Store.getSettings();
      await Store.applyAutoAlarm(settings);
      if (settings.sync.autoMinutes > 0 && CB.isTransportReady(settings) && CB.isEncryptionReady(settings)) {
        try {
          await Sync.runSync({ trigger: 'startup' });
        } catch (e) {
          /* the failure is already recorded in history */
        }
      }
    })().catch(function () {
      /* ignore startup races */
    });
  });

  if (api.alarms.onAlarm) {
    api.alarms.onAlarm.addListener(function (alarm) {
      if (!Store.isAutoAlarm(alarm)) return;
      (async function () {
        const settings = await Store.getSettings();
        if (!settings.sync.autoMinutes) return;
        if (!CB.isTransportReady(settings) || !CB.isEncryptionReady(settings)) return;
        try {
          await Sync.runSync({ trigger: 'auto' });
        } catch (e) {
          /* the failure is already recorded in history */
        }
      })().catch(function () {
        /* ignore transient alarm errors */
      });
    });
  }
})(globalThis);
