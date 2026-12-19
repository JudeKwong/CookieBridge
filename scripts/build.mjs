import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipDirectory } from './zip.mjs';
import { writeSums } from './release-sums.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SRC = path.join(ROOT, 'src');
const BUILD = path.join(ROOT, '.build');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const RELEASE = path.join(ROOT, 'releases', VERSION);

const TARGETS = [
  {
    id: 'chromium',
    name: 'CookieBridge-' + VERSION + '-chromium-extension.zip',
    manifest: 'manifest.chromium.json'
  },
  {
    id: 'firefox',
    name: 'CookieBridge-' + VERSION + '-firefox-extension.xpi',
    manifest: 'manifest.firefox.json'
  }
];

function rm(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

function copyFile(rel, targetRoot) {
  const from = path.join(SRC, rel);
  const to = path.join(targetRoot, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function copyDir(rel, targetRoot, filter) {
  const from = path.join(SRC, rel);
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const childRel = path.join(rel, entry.name);
    if (entry.isDirectory()) copyDir(childRel, targetRoot, filter);
    else if (!filter || filter(childRel)) copyFile(childRel, targetRoot);
  }
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replaceAll('__VERSION__', VERSION));
}

function copyCommon(targetRoot) {
  copyDir('shared', targetRoot);
  copyDir('pages', targetRoot);
  copyDir('glass', targetRoot);
  copyDir('background', targetRoot);
  for (const size of [16, 32, 48, 128]) copyFile('icons/icon' + size + '.png', targetRoot);
  for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
    fs.copyFileSync(path.join(ROOT, name), path.join(targetRoot, name));
  }
}

function injectVersion(targetRoot) {
  const file = path.join(targetRoot, 'pages', 'options.html');
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, text.split('__VERSION__').join(VERSION));
}

function assertFile(targetRoot, rel, context) {
  const full = path.join(targetRoot, rel.replace(/^\//, ''));
  if (!fs.existsSync(full)) throw new Error(context + ': missing ' + rel);
}

function validate(targetRoot, manifest) {
  if (manifest.version !== VERSION) throw new Error('manifest version mismatch');
  if (manifest.description.length > 132) throw new Error('manifest description exceeds the Chrome limit');
  for (const [, rel] of Object.entries(manifest.icons || {})) assertFile(targetRoot, rel, 'icons');
  if (manifest.action && manifest.action.default_popup) {
    assertFile(targetRoot, manifest.action.default_popup, 'action popup');
  }
  if (manifest.action && manifest.action.default_icon) {
    for (const rel of Object.values(manifest.action.default_icon)) assertFile(targetRoot, rel, 'action icon');
  }
  if (manifest.options_ui && manifest.options_ui.page) assertFile(targetRoot, manifest.options_ui.page, 'options');
  if (manifest.background) {
    if (manifest.background.service_worker) assertFile(targetRoot, manifest.background.service_worker, 'service worker');
    for (const rel of manifest.background.scripts || []) assertFile(targetRoot, rel, 'background script');
  }
  for (const rel of ['pages/popup.html', 'pages/options.html']) assertFile(targetRoot, rel, 'page');

  for (const page of ['pages/popup.html', 'pages/options.html']) {
    const html = fs.readFileSync(path.join(targetRoot, page), 'utf8');
    if (/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(html)) {
      throw new Error(page + ': inline script would violate the MV3 CSP');
    }
    const scripts = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
    for (const src of scripts) {
      const rel = path.normalize(path.join(path.dirname(page), src));
      assertFile(targetRoot, rel, page + ' script');
    }
  }

  const jsFiles = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) jsFiles.push(full);
    }
  })(targetRoot);
  for (const file of jsFiles) {
    const text = fs.readFileSync(file, 'utf8');
    if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(text)) {
      throw new Error(path.relative(targetRoot, file) + ': eval/new Function is not allowed by MV3');
    }
  }
  for (const file of fs.readdirSync(path.join(targetRoot, 'glass'))) {
    if (!file.endsWith('.js') && !file.endsWith('.css')) continue;
    const text = fs.readFileSync(path.join(targetRoot, 'glass', file), 'utf8');
    if (!text.startsWith('/*! Qyin Liquid Glass 2.0.0 | Copyright (c) 2026 Qyin24 | MIT */')) {
      throw new Error('glass/' + file + ': upstream MIT header was removed');
    }
  }
}

function buildTarget(target) {
  const targetRoot = path.join(BUILD, target.id);
  copyCommon(targetRoot);
  injectVersion(targetRoot);
  const base = readJson(path.join(SRC, 'manifest.base.json'));
  const overlay = readJson(path.join(SRC, target.manifest));
  const manifest = { ...base, ...overlay };
  manifest.version = VERSION;
  fs.writeFileSync(path.join(targetRoot, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  validate(targetRoot, manifest);
  return targetRoot;
}

function writeReleaseNotes() {
  const notes = `# CookieBridge ${VERSION}

发布日期：2026-12-19

## 本版更新

- Chrome / Edge（Chromium）与 Firefox 双包发布。
- 局域网 / 公网双 WebDAV 地址：自动模式局域网优先，失败回退 Cloudflare Tunnel。
- 新增本地零依赖 WebDAV 中继、Docker 与 cloudflared 配置示例。
- WebDAV 跨设备 Cookie 同步，支持双向合并、仅上传、仅下载。
- 默认 AES-256-GCM + PBKDF2-SHA256 端到端加密，口令只留在本机。
- 按站点白名单 / 黑名单过滤，支持自动同步与同步历史。
- 液态玻璃界面：按钮、标签栏、开关使用 Qyin Liquid Glass 2.0.0，页面提供极光画布与玻璃面板。

## 安装

- Chromium：解压 ZIP，在 \`chrome://extensions\` 或 \`edge://extensions\` 打开开发者模式，选择“加载已解压的扩展程序”。
- Firefox：签名状态见本文件末尾；未签名时在 \`about:debugging#/runtime/this-firefox\` 选择“临时载入附加组件”。签名后可在 \`about:addons\` 的齿轮菜单选择“从文件安装附加组件”永久安装。

## 校验

见 \`SHA256SUMS.txt\`。
`;
  fs.writeFileSync(path.join(RELEASE, 'RELEASE_NOTES.md'), notes);
}

rm(BUILD);
rm(RELEASE);
fs.mkdirSync(RELEASE, { recursive: true });
fs.mkdirSync(BUILD, { recursive: true });

for (const target of TARGETS) {
  const targetRoot = buildTarget(target);
  const output = path.join(RELEASE, target.name);
  const result = zipDirectory(targetRoot, output);
  console.log('built ' + target.name + ' (' + result.files + ' files, ' + (result.bytes / 1024 / 1024).toFixed(2) + ' MB)');
}
writeSums(RELEASE);
writeReleaseNotes();
console.log('release written to ' + path.relative(ROOT, RELEASE));
