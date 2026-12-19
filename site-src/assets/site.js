/* CookieBridge official site: aurora, glass controls, theme and screenshot tabs. */
(function (global) {
  'use strict';

  const root = document.documentElement;
  const canvas = document.getElementById('aurora');
  const themeToggle = document.getElementById('themeToggle');
  const menuToggle = document.getElementById('menuToggle');
  const header = document.querySelector('.site-header');
  const glass = global.QyinGlass || null;
  let currentTheme = root.dataset.theme === 'light' ? 'light' : 'dark';
  let resizeTimer = 0;

  function drawAurora(theme) {
    if (!canvas) return;
    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    const w = Math.max(1, global.innerWidth || 1200);
    const h = Math.max(1, global.innerHeight || 800);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const dark = theme === 'dark';

    const base = ctx.createLinearGradient(0, 0, w, h);
    if (dark) {
      base.addColorStop(0, '#04070d');
      base.addColorStop(0.5, '#08111e');
      base.addColorStop(1, '#050a12');
    } else {
      base.addColorStop(0, '#eef6ff');
      base.addColorStop(0.52, '#dfecfb');
      base.addColorStop(1, '#e9f2fd');
    }
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    function blob(x, y, radius, color) {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, color);
      gradient.addColorStop(0.52, color.replace(/[\d.]+\)$/, '0.09)'));
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    if (dark) {
      blob(w * 0.14, h * 0.04, Math.max(w, h) * 0.56, 'rgba(32, 205, 170, 0.3)');
      blob(w * 0.9, h * 0.12, Math.max(w, h) * 0.52, 'rgba(70, 120, 255, 0.25)');
      blob(w * 0.78, h * 0.94, Math.max(w, h) * 0.54, 'rgba(138, 96, 255, 0.18)');
      blob(w * 0.08, h * 0.9, Math.max(w, h) * 0.44, 'rgba(255, 150, 90, 0.07)');
    } else {
      blob(w * 0.12, h * 0.02, Math.max(w, h) * 0.6, 'rgba(86, 222, 196, 0.32)');
      blob(w * 0.94, h * 0.08, Math.max(w, h) * 0.52, 'rgba(106, 145, 255, 0.25)');
      blob(w * 0.8, h * 0.96, Math.max(w, h) * 0.5, 'rgba(174, 140, 255, 0.16)');
      blob(w * 0.06, h * 0.88, Math.max(w, h) * 0.42, 'rgba(255, 190, 130, 0.12)');
    }

    ctx.save();
    ctx.translate(w * 0.5, h * 0.32);
    ctx.rotate(-0.2);
    const ribbon = ctx.createLinearGradient(-w * 0.7, 0, w * 0.7, 0);
    ribbon.addColorStop(0, 'rgba(0,0,0,0)');
    ribbon.addColorStop(0.32, dark ? 'rgba(72, 230, 200, 0.06)' : 'rgba(255,255,255,0.42)');
    ribbon.addColorStop(0.6, dark ? 'rgba(120, 160, 255, 0.05)' : 'rgba(160, 200, 255, 0.32)');
    ribbon.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ribbon;
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.72, Math.max(40, h * 0.13), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    const cx = w * 0.52;
    const cy = h * 0.78;
    const radius = Math.max(w, h) * 0.46;
    const arc = ctx.createLinearGradient(0, cy - radius, w, cy);
    arc.addColorStop(0, dark ? 'rgba(125, 238, 210, 0)' : 'rgba(255,255,255,0)');
    arc.addColorStop(0.42, dark ? 'rgba(125, 238, 210, 0.18)' : 'rgba(255,255,255,0.7)');
    arc.addColorStop(0.72, dark ? 'rgba(143, 184, 255, 0.13)' : 'rgba(80, 130, 200, 0.18)');
    arc.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = arc;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.globalAlpha = dark ? 0.5 : 0.6;
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.7, cy + 2);
    ctx.lineTo(cx + radius * 0.7, cy + 2);
    ctx.stroke();
    ctx.restore();

    const noise = document.createElement('canvas');
    noise.width = 96;
    noise.height = 96;
    const nctx = noise.getContext('2d');
    const image = nctx.createImageData(96, 96);
    let seed = 20261219;
    function random() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (let i = 0; i < image.data.length; i += 4) {
      const value = Math.floor(random() * 255);
      image.data[i] = value;
      image.data[i + 1] = value;
      image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
    nctx.putImageData(image, 0, 0);
    const pattern = ctx.createPattern(noise, 'repeat');
    if (pattern) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = dark ? 0.045 : 0.032;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const vignette = ctx.createRadialGradient(w * 0.5, h * 0.4, Math.min(w, h) * 0.22, w * 0.5, h * 0.4, Math.max(w, h) * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, dark ? 'rgba(0, 4, 10, 0.5)' : 'rgba(38, 76, 126, 0.12)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }

  const reduceMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function configureGlass() {
    if (!glass) return;
    glass.configure({
      reflection: 'soft',
      appearance: 'persistent',
      quality: 'auto',
      theme: currentTheme,
      backdrop: canvas,
      reduceMotion,
      backgroundColor: currentTheme === 'dark' ? '#070c16' : '#e7f0fb'
    });
    glass.refresh();
  }

  function setTheme(theme, persist) {
    currentTheme = theme === 'light' ? 'light' : 'dark';
    root.dataset.theme = currentTheme;
    if (persist) {
      try { localStorage.setItem('cb-site-theme', currentTheme); } catch (error) { /* ignore */ }
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', currentTheme === 'dark' ? '#05080f' : '#edf4fc');
    if (themeToggle) {
      themeToggle.setAttribute('aria-label', currentTheme === 'dark' ? '切换到浅色主题' : '切换到深色主题');
      themeToggle.title = themeToggle.getAttribute('aria-label');
    }
    drawAurora(currentTheme);
    configureGlass();
  }

  function mountGlass() {
    if (!glass) return;
    document.querySelectorAll('[data-glass="button"]').forEach(function (element) {
      try { glass.button(element); } catch (error) { /* keep the native control usable */ }
    });
  }

  function bindScreenshotTabs() {
    const buttons = Array.from(document.querySelectorAll('[data-shot]'));
    const image = document.getElementById('shotImage');
    const caption = document.getElementById('shotCaption');
    const url = document.getElementById('shotUrl');
    if (!buttons.length || !image) return;
    const shots = {
      'options-light': {
        src: './assets/img/options-light.webp',
        alt: 'CookieBridge 浅色设置页：WebDAV、同步策略与数据统计',
        caption: '浅色主题下的设置页：WebDAV、同步策略、口令与数据统计。',
        url: 'cookiebridge / settings'
      },
      'popup-dark': {
        src: './assets/img/popup-dark.webp',
        alt: 'CookieBridge 弹窗：同步状态、当前站点与快捷操作',
        caption: '弹窗：上次同步结果、可同步 Cookie 数量、当前站点开关与快捷导出/导入。',
        url: 'cookiebridge / popup'
      },
      'options-sites': {
        src: './assets/img/options-sites.webp',
        alt: 'CookieBridge 站点规则：白名单、黑名单与域名列表',
        caption: '站点规则：全部同步、仅白名单或排除黑名单，支持子域名匹配。',
        url: 'cookiebridge / sites'
      }
    };
    function select(key) {
      const shot = shots[key];
      if (!shot) return;
      image.src = shot.src;
      image.alt = shot.alt;
      if (caption) caption.textContent = shot.caption;
      if (url) url.textContent = shot.url;
      buttons.forEach(function (button) {
        const active = button.dataset.shot === key;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    buttons.forEach(function (button) {
      button.addEventListener('click', function () { select(button.dataset.shot); });
    });
  }

  function bindMenu() {
    if (!menuToggle || !header) return;
    function close() {
      header.classList.remove('nav-open');
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', '打开导航');
    }
    menuToggle.addEventListener('click', function () {
      const open = !header.classList.contains('nav-open');
      header.classList.toggle('nav-open', open);
      menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuToggle.setAttribute('aria-label', open ? '关闭导航' : '打开导航');
    });
    document.querySelectorAll('.site-nav a').forEach(function (link) {
      link.addEventListener('click', close);
    });
    document.addEventListener('click', function (event) {
      if (!header.contains(event.target)) close();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') close();
    });
  }

  function bindTheme() {
    if (!themeToggle) return;
    themeToggle.addEventListener('click', function () {
      setTheme(currentTheme === 'dark' ? 'light' : 'dark', true);
    });
    const mq = global.matchMedia && global.matchMedia('(prefers-color-scheme: light)');
    if (mq && mq.addEventListener) {
      mq.addEventListener('change', function (event) {
        let saved = null;
        try { saved = localStorage.getItem('cb-site-theme'); } catch (error) { /* ignore */ }
        if (!saved) setTheme(event.matches ? 'light' : 'dark', false);
      });
    }
  }

  function boot() {
    setTheme(currentTheme, false);
    mountGlass();
    bindTheme();
    bindScreenshotTabs();
    bindMenu();
    global.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        drawAurora(currentTheme);
        if (glass) glass.refresh();
      }, 160);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(globalThis);
