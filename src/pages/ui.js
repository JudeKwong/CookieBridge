/*!
 * CookieBridge page UI helpers: aurora backdrop, liquid-glass mounting,
 * toast, dialogs, icons and page-to-background messaging.
 */
(function (global) {
  'use strict';

  const CB = global.CB;
  const api = global.CBApi;
  const icons = {
    sync: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 9a7 7 0 0 1 11.4-2.6L20 9M4 15l2.5 2.6A7 7 0 0 0 17.9 15"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 21h14"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.2.42.6.72 1.05.9H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1.1Z"/>',
    export: '<path d="M12 3v11"/><path d="m8 7 4-4 4 4"/><path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
    import: '<path d="M12 14V3"/><path d="m8 10 4 4 4-4"/><path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 15h10l1-15"/><path d="M10 11v6M14 11v6"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    alert: '<path d="M12 3 2.6 20h18.8L12 3Z"/><path d="M12 9v5M12 17.5v.5"/>',
    shield: '<path d="M12 3 4.5 6v5.5c0 4.7 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.8 7.5-9.5V6L12 3Z"/><path d="m9 12 2 2 4-4"/>',
    lock: '<rect x="4.5" y="10" width="15" height="10" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1"/>',
    file: '<path d="M6 2h8l4 4v16H6V2Z"/><path d="M14 2v4h4"/><path d="M9 13h6M9 17h6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cookie: '<path d="M21 12a9 9 0 1 1-9-9 4 4 0 0 0 4 4 4 4 0 0 0 4 4 3 3 0 0 0 1 1Z"/><circle cx="9" cy="9" r=".8" fill="currentColor" stroke="none"/><circle cx="8" cy="15" r=".8" fill="currentColor" stroke="none"/><circle cx="14" cy="14" r=".8" fill="currentColor" stroke="none"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
    eyeOff: '<path d="m3 3 18 18"/><path d="M10.6 6.2A11.8 11.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.7 6.8A17.4 17.4 0 0 0 2 12s3.5 6 10 6a10 10 0 0 0 4.2-.9"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l2 2M14 9l2 2"/>',
    cloud: '<path d="M7 18a4 4 0 0 1-.4-8A6 6 0 0 1 18 9.5a3.5 3.5 0 0 1 .5 7H7Z"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
    external: '<path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    spark: '<path d="m12 3 1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6L12 3Z"/><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"/>'
  };

  let glass = null;
  let canvas = null;
  let settingsRef = null;
  let toastTimer = 0;
  let resizeTimer = 0;
  let mediaQuery = null;

  function icon(name, className) {
    const body = icons[name] || icons.info;
    return '<svg xmlns="http://www.w3.org/2000/svg" class="' + (className || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  function iconElement(name, className) {
    const parsed = new DOMParser().parseFromString(icon(name), 'image/svg+xml');
    const svg = document.importNode(parsed.documentElement, true);
    if (className) svg.classList.add(className);
    return svg;
  }

  function drawAurora(target, theme) {
    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    const w = Math.max(1, target.clientWidth || global.innerWidth || 360);
    const h = Math.max(1, target.clientHeight || global.innerHeight || 560);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (target.width !== pw) target.width = pw;
    if (target.height !== ph) target.height = ph;
    const ctx = target.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    const dark = theme === 'dark';
    const base = ctx.createLinearGradient(0, 0, w, h);
    if (dark) {
      base.addColorStop(0, '#04070d');
      base.addColorStop(0.48, '#08111e');
      base.addColorStop(1, '#050a12');
    } else {
      base.addColorStop(0, '#edf5ff');
      base.addColorStop(0.5, '#deebfb');
      base.addColorStop(1, '#e9f2fd');
    }
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    function blob(x, y, radius, color) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, color);
      g.addColorStop(0.52, color.replace(/[\d.]+\)$/, '0.10)'));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    if (dark) {
      blob(w * 0.16, h * 0.06, Math.max(w, h) * 0.54, 'rgba(32, 205, 170, 0.30)');
      blob(w * 0.9, h * 0.1, Math.max(w, h) * 0.5, 'rgba(70, 120, 255, 0.26)');
      blob(w * 0.74, h * 0.9, Math.max(w, h) * 0.52, 'rgba(138, 96, 255, 0.18)');
      blob(w * 0.08, h * 0.92, Math.max(w, h) * 0.42, 'rgba(255, 150, 90, 0.07)');
    } else {
      blob(w * 0.12, h * 0.02, Math.max(w, h) * 0.6, 'rgba(86, 222, 196, 0.34)');
      blob(w * 0.94, h * 0.08, Math.max(w, h) * 0.5, 'rgba(106, 145, 255, 0.26)');
      blob(w * 0.78, h * 0.94, Math.max(w, h) * 0.5, 'rgba(174, 140, 255, 0.17)');
      blob(w * 0.06, h * 0.88, Math.max(w, h) * 0.42, 'rgba(255, 190, 130, 0.12)');
    }

    // A slow aurora ribbon gives the glass a directional light source.
    ctx.save();
    ctx.translate(w * 0.5, h * 0.34);
    ctx.rotate(-0.22);
    const ribbon = ctx.createLinearGradient(-w * 0.7, 0, w * 0.7, 0);
    ribbon.addColorStop(0, 'rgba(0,0,0,0)');
    ribbon.addColorStop(0.3, dark ? 'rgba(72, 230, 200, 0.055)' : 'rgba(255,255,255,0.4)');
    ribbon.addColorStop(0.58, dark ? 'rgba(120, 160, 255, 0.06)' : 'rgba(160, 200, 255, 0.32)');
    ribbon.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ribbon;
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.72, Math.max(38, h * 0.14), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Brand motif: a quiet bridge arc, visible through the glass rather than on top of it.
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    const cx = w * 0.5;
    const cy = h * 0.72;
    const radius = Math.max(w, h) * 0.42;
    const arcGradient = ctx.createLinearGradient(0, cy - radius, w, cy);
    arcGradient.addColorStop(0, dark ? 'rgba(125, 238, 210, 0)' : 'rgba(255,255,255,0)');
    arcGradient.addColorStop(0.42, dark ? 'rgba(125, 238, 210, 0.22)' : 'rgba(255,255,255,0.8)');
    arcGradient.addColorStop(0.72, dark ? 'rgba(143, 184, 255, 0.15)' : 'rgba(80, 130, 200, 0.2)');
    arcGradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = arcGradient;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.globalAlpha = dark ? 0.55 : 0.65;
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.72, cy + 2);
    ctx.lineTo(cx + radius * 0.72, cy + 2);
    ctx.stroke();
    ctx.restore();

    // Fine grain prevents banding in large gradients and gives the glass texture.
    const noise = document.createElement('canvas');
    noise.width = 96;
    noise.height = 96;
    const nctx = noise.getContext('2d');
    const image = nctx.createImageData(96, 96);
    let seed = 20260101;
    function random() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (let i = 0; i < image.data.length; i += 4) {
      const v = Math.floor(random() * 255);
      image.data[i] = v;
      image.data[i + 1] = v;
      image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
    nctx.putImageData(image, 0, 0);
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = dark ? 0.05 : 0.035;
    ctx.fillStyle = ctx.createPattern(noise, 'repeat');
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const vignette = ctx.createRadialGradient(w * 0.5, h * 0.42, Math.min(w, h) * 0.22, w * 0.5, h * 0.42, Math.max(w, h) * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, dark ? 'rgba(0, 4, 10, 0.55)' : 'rgba(38, 76, 126, 0.16)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }

  function applyTheme(settings) {
    settingsRef = settings || settingsRef || global.CBInitialSettings;
    if (!settingsRef) return '';
    const theme = CB.resolveTheme(settingsRef.ui.theme);
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.reduceMotion = settingsRef.ui.reduceMotion ? 'true' : 'false';
    if (canvas) drawAurora(canvas, theme);
    if (glass) {
      glass.configure({
        reflection: settingsRef.ui.reflection,
        appearance: 'persistent',
        quality: 'auto',
        theme,
        backdrop: canvas,
        reduceMotion: settingsRef.ui.reduceMotion,
        backgroundColor: theme === 'dark' ? '#070c16' : '#e7f0fb'
      });
      glass.refresh();
    }
    return theme;
  }

  function init(settings) {
    settingsRef = settings || global.CBInitialSettings;
    glass = global.QyinGlass || null;
    canvas = document.getElementById('aurora');
    if (canvas) applyTheme(settingsRef);
    if (mediaQuery == null && global.matchMedia) {
      mediaQuery = global.matchMedia('(prefers-color-scheme: dark)');
      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', function () {
          if (settingsRef && settingsRef.ui.theme === 'auto') applyTheme(settingsRef);
        });
      }
    }
    global.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (canvas) drawAurora(canvas, CB.resolveTheme(settingsRef.ui.theme));
        if (glass) glass.refresh();
      }, 160);
    });
    return settingsRef;
  }

  async function whenReady() {
    if (global.CBThemeReady) {
      try {
        await global.CBThemeReady;
      } catch (e) {
        /* a storage hiccup must not block the page */
      }
    }
    if (!settingsRef) settingsRef = global.CBInitialSettings;
    return settingsRef;
  }

  function mountButtons(root) {
    if (!glass) return [];
    const handles = [];
    (root || document).querySelectorAll('[data-glass="button"]').forEach(function (el) {
      try {
        handles.push(glass.button(el));
      } catch (e) {
        /* a missing target should not break the whole page */
      }
    });
    return handles;
  }

  function mountSwitch(el) {
    if (!glass || !el) return null;
    try {
      return glass.switch(el);
    } catch (e) {
      return null;
    }
  }

  function mountTabs(el, options) {
    if (!glass || !el) return null;
    try {
      return glass.tabs(el, Object.assign({ keyboard: true }, options || {}));
    } catch (e) {
      return null;
    }
  }

  async function send(message) {
    let response;
    try {
      response = await api.runtime.sendMessage(message);
    } catch (e) {
      throw CB.err('unknown', e && e.message);
    }
    if (!response) throw CB.err('unknown', '后台没有响应');
    if (!response.ok) {
      const info = response.error || { code: 'unknown', message: CB.ERROR_MESSAGES.unknown };
      const error = new Error(info.message);
      error.code = info.code;
      error.detail = info.detail;
      throw error;
    }
    return response;
  }

  function toast(message, type) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = String(message || '');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, type === 'err' ? 5200 : 3200);
  }

  function toastError(error) {
    const info = CB.errorInfo(error);
    toast(info.message + (info.detail ? '（' + info.detail + '）' : ''), 'err');
  }

  function setBusy(button, busy) {
    if (!button) return;
    button.classList.toggle('is-busy', !!busy);
    button.disabled = !!busy;
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  function downloadText(filename, text) {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  async function readTextFile(file) {
    if (!file) throw CB.err('invalid_payload');
    if (file.size > CB.MAX_PAYLOAD_CHARS) throw CB.err('payload_too_large');
    return file.text();
  }

  function debounce(fn, wait) {
    let timer = 0;
    return function () {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(null, args); }, wait);
    };
  }

  function activeTab() {
    return api.tabs.query({ active: true, currentWindow: true }).then(function (tabs) {
      return tabs && tabs[0] ? tabs[0] : null;
    }).catch(function () { return null; });
  }

  async function activeWebTab() {
    try {
      const tabs = await api.tabs.query({});
      const web = (tabs || []).filter(function (tab) {
        return tab && /^https?:/i.test(tab.url || '');
      });
      web.sort(function (a, b) {
        return (Number(b.lastAccessed) || 0) - (Number(a.lastAccessed) || 0);
      });
      return web[0] || null;
    } catch (e) {
      return null;
    }
  }

  function safeHost(url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.hostname;
    } catch (e) {
      return '';
    }
  }

  function initialOf(text) {
    const s = String(text || '?').replace(/^www\./, '');
    return (s[0] || '?').toUpperCase();
  }

  global.CBUI = {
    icon,
    iconElement,
    init,
    whenReady,
    applyTheme,
    drawAurora,
    mountButtons,
    mountSwitch,
    mountTabs,
    send,
    toast,
    toastError,
    setBusy,
    downloadText,
    readTextFile,
    debounce,
    activeTab,
    activeWebTab,
    safeHost,
    initialOf,
    get glass() { return glass; },
    get settings() { return settingsRef; }
  };
})(globalThis);
