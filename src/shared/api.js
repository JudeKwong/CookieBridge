/*!
 * CookieBridge browser API facade.
 * Firefox exposes promise-based browser.*; Chromium exposes callback-based chrome.*.
 */
(function (global) {
  'use strict';

  const ns = global.browser || global.chrome;
  if (!ns) throw new Error('CookieBridge requires a WebExtension runtime');
  const isFirefox = !!global.browser && typeof global.browser.runtime !== 'undefined';

  function lastError() {
    try {
      return global.chrome && global.chrome.runtime && global.chrome.runtime.lastError;
    } catch (e) {
      return null;
    }
  }

  function wrap(areaName, methodName) {
    const area = areaName.split('.').reduce(function (value, key) {
      return value && value[key];
    }, ns);
    if (!area || typeof area[methodName] !== 'function') {
      return function () {
        return Promise.reject(new Error('Unsupported API: ' + areaName + '.' + methodName));
      };
    }
    return function () {
      const args = Array.prototype.slice.call(arguments);
      if (isFirefox) {
        try {
          const value = area[methodName].apply(area, args);
          return value && typeof value.then === 'function' ? value : Promise.resolve(value);
        } catch (e) {
          return Promise.reject(e);
        }
      }
      return new Promise(function (resolve, reject) {
        let settled = false;
        function done(value) {
          if (settled) return;
          settled = true;
          const error = lastError();
          if (error) reject(new Error(error.message));
          else resolve(value);
        }
        try {
          const returned = area[methodName].apply(area, args.concat([done]));
          if (returned && typeof returned.then === 'function') {
            returned.then(done, function (error) {
              if (settled) return;
              settled = true;
              reject(error);
            });
          }
        } catch (e) {
          if (settled) return;
          settled = true;
          reject(e);
        }
      });
    };
  }

  function sendMessage(message) {
    if (isFirefox) return ns.runtime.sendMessage(message);
    return new Promise(function (resolve, reject) {
      try {
        ns.runtime.sendMessage(message, function (response) {
          const error = lastError();
          if (error) reject(new Error(error.message));
          else resolve(response);
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  function openOptionsPage() {
    try {
      if (typeof ns.runtime.openOptionsPage === 'function') {
        const value = ns.runtime.openOptionsPage();
        if (value && typeof value.then === 'function') return value;
      } else if (ns.runtime.openOptionsPage) {
        ns.runtime.openOptionsPage();
      }
    } catch (e) {
      /* ignore; the caller can still navigate manually */
    }
    return Promise.resolve();
  }

  const api = {
    isFirefox,
    ns,
    runtime: {
      id: ns.runtime.id,
      getURL: function (path) { return ns.runtime.getURL(path); },
      sendMessage,
      openOptionsPage,
      getManifest: function () { return ns.runtime.getManifest(); },
      onMessage: ns.runtime.onMessage,
      onInstalled: ns.runtime.onInstalled,
      onStartup: ns.runtime.onStartup
    },
    storage: {
      get: wrap('storage.local', 'get'),
      set: wrap('storage.local', 'set'),
      remove: wrap('storage.local', 'remove'),
      onChanged: ns.storage && ns.storage.onChanged
    },
    cookies: {
      getAll: wrap('cookies', 'getAll'),
      get: wrap('cookies', 'get'),
      set: wrap('cookies', 'set'),
      remove: wrap('cookies', 'remove')
    },
    tabs: {
      query: wrap('tabs', 'query')
    },
    alarms: {
      create: function (name, info) {
        try {
          const value = ns.alarms.create(name, info);
          return value && typeof value.then === 'function' ? value : Promise.resolve();
        } catch (e) {
          return Promise.reject(e);
        }
      },
      clear: wrap('alarms', 'clear'),
      getAll: wrap('alarms', 'getAll'),
      onAlarm: ns.alarms && ns.alarms.onAlarm
    },
    action: {
      setBadgeText: function (details) {
        try {
          const value = ns.action && ns.action.setBadgeText && ns.action.setBadgeText(details);
          return value && typeof value.then === 'function' ? value : Promise.resolve();
        } catch (e) {
          return Promise.resolve();
        }
      },
      setBadgeBackgroundColor: function (details) {
        try {
          const value = ns.action && ns.action.setBadgeBackgroundColor && ns.action.setBadgeBackgroundColor(details);
          return value && typeof value.then === 'function' ? value : Promise.resolve();
        } catch (e) {
          return Promise.resolve();
        }
      }
    }
  };

  global.CBApi = api;
})(globalThis);
