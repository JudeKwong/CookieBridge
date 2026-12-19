/* Apply the saved theme before the first paint; pages wait for data-ready. */
(function (global) {
  'use strict';

  async function boot() {
    let settings;
    try {
      settings = await global.CBStore.getSettings();
    } catch (e) {
      settings = global.CB.normalizeSettings({}, global.navigator && global.navigator.userAgent);
    }
    global.CBInitialSettings = settings;
    const root = document.documentElement;
    root.dataset.theme = global.CB.resolveTheme(settings.ui.theme);
    root.dataset.reduceMotion = settings.ui.reduceMotion ? 'true' : 'false';
    root.dataset.ready = 'true';
  }

  global.CBThemeReady = boot();
})(globalThis);
