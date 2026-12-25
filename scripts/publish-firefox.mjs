import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeSums } from './release-sums.mjs';
import { hasMozillaSignature, listZipEntries } from './zip-inspect.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const SOURCE = path.join(ROOT, '.build', 'firefox');
const SIGNED_DIR = path.join(ROOT, '.build', 'signed');
const RELEASE = path.join(ROOT, 'releases', VERSION);
const TARGET = path.join(RELEASE, 'CookieBridge-' + VERSION + '-firefox-extension.xpi');
const SOURCE_ARCHIVE = path.join(RELEASE, 'CookieBridge-' + VERSION + '-source.zip');
const NOTES = path.join(RELEASE, 'RELEASE_NOTES.md');
const SUBMISSION = path.join(RELEASE, 'AMO_SUBMISSION.json');

function fail(message) {
  console.error('\n[publish:firefox] ' + message);
  process.exit(1);
}

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[match[1]]) process.env[match[1]] = value;
  }
}

function findSignedXpi(dir) {
  const out = [];
  (function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.xpi')) out.push(full);
    }
  })(dir);
  out.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return out[0] || '';
}

function appendNotes(section, fields) {
  let text = fs.readFileSync(NOTES, 'utf8');
  text = text.replace(/\n## Firefox (?:签名|AMO 审核)[\s\S]*$/u, '').replace(/\s+$/u, '');
  text += '\n\n## ' + section + '\n\n';
  for (const [key, value] of Object.entries(fields)) text += '- ' + key + '：' + value + '\n';
  fs.writeFileSync(NOTES, text);
}

if (!fs.existsSync(path.join(SOURCE, 'manifest.json'))) {
  fail('找不到 .build/firefox。请先运行 `npm run build`，再运行 `npm run publish:firefox`。');
}
const builtManifest = JSON.parse(fs.readFileSync(path.join(SOURCE, 'manifest.json'), 'utf8'));
if (builtManifest.version !== VERSION) {
  fail('构建版本 ' + builtManifest.version + ' 与 package.json ' + VERSION + ' 不一致，请重新 build。');
}
const gecko = builtManifest.browser_specific_settings && builtManifest.browser_specific_settings.gecko;
if (!gecko || !gecko.id || !gecko.data_collection_permissions || !gecko.data_collection_permissions.required) {
  fail('Firefox manifest 缺少 add-on ID 或 data_collection_permissions，拒绝提交 AMO。');
}
if (!fs.existsSync(RELEASE)) fail('发布目录不存在：' + path.relative(ROOT, RELEASE));
if (!fs.existsSync(SOURCE_ARCHIVE)) fail('缺少源码包：' + path.relative(ROOT, SOURCE_ARCHIVE) + '；请先运行 npm run source:zip。');
if (!fs.existsSync(path.join(ROOT, 'node_modules', 'web-ext', 'bin', 'web-ext.js'))) {
  fail('未安装 web-ext。请先运行 `npm install`。');
}

loadEnvFile(path.join(ROOT, '.secrets', 'amo.env'));
const apiKey = process.env.WEB_EXT_API_KEY || '';
const apiSecret = process.env.WEB_EXT_API_SECRET || '';
if (!apiKey || !apiSecret) {
  fail(
    '缺少 AMO API 凭证。请在 https://addons.mozilla.org/developers/addon/api/key/ 创建 Key，' +
    '并填入 .secrets/amo.env 的 WEB_EXT_API_KEY / WEB_EXT_API_SECRET（不要把凭证发到聊天或提交到 Git）。'
  );
}

fs.rmSync(SIGNED_DIR, { recursive: true, force: true });
fs.mkdirSync(SIGNED_DIR, { recursive: true });

console.log('[publish:firefox] 向 AMO 公开商店提交 ' + VERSION + '（listed + 源码包）…');
const webExt = path.join(ROOT, 'node_modules', 'web-ext', 'bin', 'web-ext.js');
const result = spawnSync(process.execPath, [
  webExt,
  'sign',
  '--source-dir', SOURCE,
  '--artifacts-dir', SIGNED_DIR,
  '--channel', 'listed',
  '--no-input',
  '--timeout', '180000',
  '--approval-timeout', '0',
  '--upload-source-code', SOURCE_ARCHIVE
], {
  cwd: ROOT,
  stdio: 'inherit',
  env: Object.assign({}, process.env, {
    WEB_EXT_API_KEY: apiKey,
    WEB_EXT_API_SECRET: apiSecret
  })
});

if (result.error) fail('调用 web-ext 失败：' + result.error.message);
if (result.status !== 0) {
  fail('AMO 提交失败（退出码 ' + result.status + '）。发布目录未改动；请检查上方 AMO 返回信息。');
}

const signed = findSignedXpi(SIGNED_DIR);
const submittedAt = new Date().toISOString();
if (signed) {
  let entries;
  try { entries = listZipEntries(signed); } catch (error) { fail('无法读取 AMO 返回的 XPI：' + error.message); }
  if (!hasMozillaSignature(entries)) fail('AMO 返回的 XPI 没有 META-INF 签名，拒绝替换发布包。');
  fs.copyFileSync(signed, TARGET);
  writeSums(RELEASE);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(TARGET)).digest('hex');
  fs.writeFileSync(SUBMISSION, JSON.stringify({
    version: VERSION, channel: 'listed', status: 'signed', submittedAt, signedAt: submittedAt,
    sha256, sourceArchive: path.basename(SOURCE_ARCHIVE)
  }, null, 2));
  appendNotes('Firefox AMO 签名', {
    '渠道': 'listed（公开商店）',
    '签名时间': submittedAt,
    '签名文件': path.basename(TARGET),
    'SHA256': '`' + sha256 + '`'
  });
  console.log('\n[publish:firefox] AMO 已签名并替换发布包：' + path.relative(ROOT, TARGET));
  console.log('  SHA256 ' + sha256);
} else {
  fs.writeFileSync(SUBMISSION, JSON.stringify({
    version: VERSION, channel: 'listed', status: 'pending_review', submittedAt,
    sourceArchive: path.basename(SOURCE_ARCHIVE)
  }, null, 2));
  appendNotes('AMO 审核', {
    '渠道': 'listed（公开商店）',
    '提交时间': submittedAt,
    '状态': '已提交，等待 Mozilla 审核；通过后需下载签名 XPI 并替换发布包',
    '源码包': path.basename(SOURCE_ARCHIVE)
  });
  console.log('\n[publish:firefox] 已提交 AMO 审核（listed）。');
  console.log('  AMO 审核通过后再替换签名 XPI；当前未签名 XPI 保持不变。');
}
console.log('  提交记录：' + path.relative(ROOT, SUBMISSION));
