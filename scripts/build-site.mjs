import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { hasMozillaSignature, listZipEntries } from './zip-inspect.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SRC = path.join(ROOT, 'site-src');
const OUT = path.join(ROOT, 'site');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const RELEASE = path.join(ROOT, 'releases', VERSION);
const CHROMIUM = path.join(RELEASE, 'CookieBridge-' + VERSION + '-chromium-extension.zip');
const FIREFOX = path.join(RELEASE, 'CookieBridge-' + VERSION + '-firefox-extension.xpi');
const DOMAIN = 'cookiebridge.judekwong.com';

function fail(message) {
  console.error('\n[site] ' + message);
  process.exit(1);
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db' || entry.name === '.git') continue;
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(source, target);
    else fs.copyFileSync(source, target);
  }
}

function cleanSite() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const entry of fs.readdirSync(OUT)) {
    if (entry === '.git') continue;
    fs.rmSync(path.join(OUT, entry), { recursive: true, force: true });
  }
}

function hash(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function size(file) {
  return Math.round(fs.statSync(file).size / 1024) + ' KB';
}

function readSums() {
  const file = path.join(RELEASE, 'SHA256SUMS.txt');
  const map = new Map();
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^([0-9a-f]{64})\s+(.+)$/i);
      if (match) map.set(match[2], match[1].toLowerCase());
    }
  }
  return map;
}

function privacyShell(content) {
  return `<!doctype html>
<html lang="zh-CN" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>隐私政策 — CookieBridge</title>
  <meta name="description" content="CookieBridge 隐私政策：本地优先、端到端加密、数据只写入你自己的 WebDAV。">
  <meta name="robots" content="index,follow">
  <meta name="theme-color" content="#05080f">
  <link rel="canonical" href="https://${DOMAIN}/privacy/">
  <link rel="icon" type="image/png" sizes="32x32" href="../assets/img/icon-32.png">
  <script src="../assets/theme.js"></script>
  <link rel="stylesheet" href="../assets/site.css">
</head>
<body>
  <canvas id="aurora" aria-hidden="true"></canvas>
  <div class="site">
    <header class="site-header glass-panel">
      <a class="brand" href="../" aria-label="CookieBridge 首页">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 40 40" fill="none">
            <rect x="1" y="1" width="38" height="38" rx="12" fill="rgba(255,255,255,.055)" stroke="rgba(255,255,255,.22)"/>
            <path d="M9 25.5c3.2-8.2 7.4-12.3 11-12.3s7.8 4.1 11 12.3" stroke="#7deed2" stroke-width="2.3" stroke-linecap="round"/>
            <path d="M11 29.5h18" stroke="#7deed2" stroke-width="1.4" stroke-linecap="round" opacity=".55"/>
            <circle cx="20" cy="21.5" r="3.1" fill="#7deed2"/>
          </svg>
        </span>
        <span class="brand-copy"><b>CookieBridge</b><small>Cookie · 加密同步</small></span>
      </a>
      <div class="header-actions">
        <button class="theme-toggle qg-icon-btn" id="themeToggle" type="button" aria-label="切换主题" title="切换主题">
          <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.2A8.5 8.5 0 0 1 9.8 4a8.5 8.5 0 1 0 10.2 10.2Z"/></svg>
          <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
        </button>
        <a class="btn btn-sm btn-quiet" href="../">返回首页</a>
      </div>
    </header>
    <main class="legal-page">
      <div class="legal-card glass-panel">
        <div class="legal-top"><a href="../">← 返回 CookieBridge</a><span class="pill">v${VERSION}</span></div>
        <article class="prose">${content}</article>
      </div>
    </main>
    <footer class="site-footer">
      <div class="footer-bottom">
        <span>© 2026 CookieBridge · ${DOMAIN}</span>
        <span>MIT License · No tracking</span>
      </div>
    </footer>
  </div>
  <script src="../assets/site.js"></script>
</body>
</html>`;
}

if (!fs.existsSync(CHROMIUM)) fail('缺少 Chromium 发布包：' + path.relative(ROOT, CHROMIUM));
if (!fs.existsSync(FIREFOX)) fail('缺少 Firefox 发布包：' + path.relative(ROOT, FIREFOX));

cleanSite();
copyDir(SRC, OUT);

const glassDir = path.join(OUT, 'assets', 'glass');
fs.mkdirSync(glassDir, { recursive: true });
for (const file of ['glass.css', 'core.js', 'optics.js', 'button.js']) {
  fs.copyFileSync(path.join(ROOT, 'src', 'glass', file), path.join(glassDir, file));
}

fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(OUT, 'LICENSE'));
fs.copyFileSync(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), path.join(OUT, 'THIRD_PARTY_NOTICES.md'));

let signed = false;
try { signed = hasMozillaSignature(listZipEntries(FIREFOX)); } catch (error) { signed = false; }
let pendingAmo = false;
try {
  const submission = JSON.parse(fs.readFileSync(path.join(RELEASE, 'AMO_SUBMISSION.json'), 'utf8'));
  pendingAmo = !signed && submission.status === 'pending_review';
} catch (error) { pendingAmo = false; }
const sums = readSums();
const shaChromium = sums.get(path.basename(CHROMIUM)) || hash(CHROMIUM);
const shaFirefox = sums.get(path.basename(FIREFOX)) || hash(FIREFOX);

const replacements = {
  '{{VERSION}}': VERSION,
  '{{SHA256_CHROMIUM}}': shaChromium,
  '{{SHA256_FIREFOX}}': shaFirefox,
  '{{CHROMIUM_SIZE}}': size(CHROMIUM),
  '{{FIREFOX_SIZE}}': size(FIREFOX),
  '{{FIREFOX_STATUS}}': signed ? 'AMO 已签名' : (pendingAmo ? 'AMO 审核中' : '未签名开发包'),
  '{{FIREFOX_STATUS_CLASS}}': signed ? 'ok' : 'warn',
  '{{FIREFOX_INSTALL_SHORT}}': signed
    ? '已由 AMO 签名，可永久安装。'
    : (pendingAmo ? '已提交 AMO 审核，当前仍是未签名开发包，只能临时载入。' : '当前为未签名开发包，只能临时载入。'),
  '{{FIREFOX_INSTALL_NOTE}}': signed
    ? '此包已由 Mozilla AMO 签名；Firefox 140+ 可永久安装，重启浏览器后仍保留。'
    : (pendingAmo
      ? '1.0.1 已提交 Mozilla AMO 公开商店审核（审核中）；通过后官网与 GitHub 会替换为可永久安装的签名 XPI。'
      : '当前发布包尚未签名：请在 about:debugging 中临时载入；AMO 签名完成后会替换成可永久安装的 XPI。')
};

function applyReplacements(text) {
  let output = text;
  for (const [key, value] of Object.entries(replacements)) output = output.split(key).join(value);
  return output;
}

const indexFile = path.join(OUT, 'index.html');
fs.writeFileSync(indexFile, applyReplacements(fs.readFileSync(indexFile, 'utf8')));
const notFoundFile = path.join(OUT, '404.html');
fs.writeFileSync(notFoundFile, applyReplacements(fs.readFileSync(notFoundFile, 'utf8')));

const privacyMarkdown = fs.readFileSync(path.join(ROOT, 'docs', 'PRIVACY.md'), 'utf8');
const privacyHtml = marked.parse(privacyMarkdown, { gfm: true });
const privacyDir = path.join(OUT, 'privacy');
fs.mkdirSync(privacyDir, { recursive: true });
fs.writeFileSync(path.join(privacyDir, 'index.html'), applyReplacements(privacyShell(privacyHtml)));

fs.writeFileSync(path.join(OUT, 'CNAME'), DOMAIN + '\n');
fs.writeFileSync(path.join(OUT, 'robots.txt'),
  'User-agent: *\nAllow: /\nSitemap: https://' + DOMAIN + '/sitemap.xml\n');
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://${DOMAIN}/</loc><lastmod>${today}</lastmod><priority>1.0</priority></url>
  <url><loc>https://${DOMAIN}/privacy/</loc><lastmod>${today}</lastmod><priority>0.6</priority></url>
</urlset>
`);

console.log('[site] built ' + path.relative(ROOT, OUT));
console.log('  version ' + VERSION + ' · firefox ' + (signed ? 'signed' : (pendingAmo ? 'pending AMO review' : 'unsigned')));
console.log('  chromium ' + size(CHROMIUM) + ' · firefox ' + size(FIREFOX));
console.log('  privacy -> /privacy/');
