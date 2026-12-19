/*!
 * CookieBridge persistence: settings, sync metadata and a bounded history.
 */
(function (global) {
  'use strict';

  const CB = global.CB;
  const api = global.CBApi;
  const SETTINGS_KEY = 'cb_settings';
  const META_KEY = 'cb_meta';
  const HISTORY_KEY = 'cb_history';
  const HISTORY_LIMIT = 60;
  const ALARM_NAME = 'cookiebridge-auto';

  function newId() {
    try {
      if (global.crypto && global.crypto.randomUUID) return global.crypto.randomUUID();
    } catch (e) {
      /* fall through */
    }
    return 'dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  async function getSettings() {
    const data = await api.storage.get([SETTINGS_KEY]);
    const raw = data && data[SETTINGS_KEY];
    const settings = CB.normalizeSettings(raw, global.navigator && global.navigator.userAgent);
    if (!settings.deviceId) settings.deviceId = newId();
    if (!raw) {
      await api.storage.set({ [SETTINGS_KEY]: settings });
    } else if (!raw.deviceId) {
      await api.storage.set({ [SETTINGS_KEY]: settings });
    }
    return settings;
  }

  async function saveSettings(value) {
    const settings = CB.normalizeSettings(value, global.navigator && global.navigator.userAgent);
    if (!settings.deviceId) {
      const current = await getSettings();
      settings.deviceId = current.deviceId;
    }
    await api.storage.set({ [SETTINGS_KEY]: settings });
    return settings;
  }

  async function getMeta() {
    const data = await api.storage.get([META_KEY]);
    const meta = data && data[META_KEY];
    return {
      lastSyncAt: Number(meta && meta.lastSyncAt) || 0,
      lastResult: (meta && meta.lastResult) || null,
      lastTrigger: (meta && meta.lastTrigger) || ''
    };
  }

  async function saveMeta(meta) {
    const value = {
      lastSyncAt: Number(meta && meta.lastSyncAt) || 0,
      lastResult: (meta && meta.lastResult) || null,
      lastTrigger: (meta && meta.lastTrigger) || ''
    };
    await api.storage.set({ [META_KEY]: value });
    return value;
  }

  async function getHistory() {
    const data = await api.storage.get([HISTORY_KEY]);
    const list = data && data[HISTORY_KEY];
    return Array.isArray(list) ? list.slice(0, HISTORY_LIMIT) : [];
  }

  async function addHistory(entry) {
    const list = await getHistory();
    const record = {
      id: entry.id || newId(),
      at: Number(entry.at) || Date.now(),
      trigger: entry.trigger || 'manual',
      ok: !!entry.ok,
      code: entry.code || '',
      message: String(entry.message || '').slice(0, 300),
      mode: entry.mode || '',
      direction: entry.direction || '',
      added: Number(entry.added) || 0,
      updated: Number(entry.updated) || 0,
      kept: Number(entry.kept) || 0,
      total: Number(entry.total) || 0,
      durationMs: Number(entry.durationMs) || 0,
      transport: entry.transport || '',
      endpoint: entry.endpoint || '',
      encrypted: entry.encrypted !== false
    };
    list.unshift(record);
    await api.storage.set({ [HISTORY_KEY]: list.slice(0, HISTORY_LIMIT) });
    return record;
  }

  async function clearHistory() {
    await api.storage.set({ [HISTORY_KEY]: [] });
  }

  async function resetSettings() {
    const current = await getSettings();
    const next = CB.defaultSettings(global.navigator && global.navigator.userAgent);
    next.deviceId = current.deviceId;
    next.deviceName = current.deviceName;
    await saveSettings(next);
    await applyAutoAlarm(next);
    return next;
  }

  async function applyAutoAlarm(settings) {
    try {
      await api.alarms.clear(ALARM_NAME);
    } catch (e) {
      /* the alarm may not exist */
    }
    const minutes = Number(settings && settings.sync && settings.sync.autoMinutes) || 0;
    if (!minutes) return false;
    try {
      await api.alarms.create(ALARM_NAME, {
        delayInMinutes: Math.max(1, minutes),
        periodInMinutes: Math.max(1, minutes)
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  function isAutoAlarm(alarm) {
    return !!alarm && alarm.name === ALARM_NAME;
  }

  global.CBStore = {
    SETTINGS_KEY,
    META_KEY,
    HISTORY_KEY,
    HISTORY_LIMIT,
    ALARM_NAME,
    newId,
    getSettings,
    saveSettings,
    getMeta,
    saveMeta,
    getHistory,
    addHistory,
    clearHistory,
    resetSettings,
    applyAutoAlarm,
    isAutoAlarm
  };
})(globalThis);
