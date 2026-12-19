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
const NOTES = path.join(RELEASE, 'RELEASE_NOTES.md');

function fail(message) {
  console.error('\n[sign:firefox] ' + message);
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

function updateNotes(sha256) {
  let text = fs.readFileSync(NOTES, 'utf8');
  text = text.replace(/\n## Firefox 签名[\s\S]*$/u, '').replace(/\s+$/u, '');
  text += '\n\n## Firefox 签名\n\n';
  text += '- 渠道：unlisted（自发布签名）\n';
  text += '- 签名时间：' + new Date().toISOString() + '\n';
  text += '- 签名文件：' + path.basename(TARGET) + '\n';
  text += '- SHA256：`' + sha256 + '`\n';
  fs.writeFileSync(NOTES, text);
}

if (!fs.existsSync(path.join(SOURCE, 'manifest.json'))) {
  fail('找不到 .build/firefox。请先运行 `npm run build`，再运行 `npm run sign:firefox`。');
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
if (!fs.existsSync(path.join(ROOT, 'node_modules', 'web-ext', 'bin', 'web-ext.js'))) {
  fail('未安装 web-ext。请先运行 `npm install`。');
}

loadEnvFile(path.join(ROOT, '.secrets', 'amo.env'));
const apiKey = process.env.WEB_EXT_API_KEY || '';
const apiSecret = process.env.WEB_EXT_API_SECRET || '';
if (!apiKey || !apiSecret) {
  fail(
    '缺少 AMO API 凭证。\n' +
    '1. 登录 https://addons.mozilla.org/developers/ 并创建开发者账号\n' +
    '2. 打开 https://addons.mozilla.org/developers/addon/api/key/ 生成 JWT issuer / secret\n' +
    '3. 复制 scripts/amo.env.example 为 .secrets/amo.env，填入 WEB_EXT_API_KEY 和 WEB_EXT_API_SECRET\n' +
    '4. 重新运行 `npm run sign:firefox`\n' +
    '不要把凭证发到聊天或提交到 Git。'
  );
}

fs.rmSync(SIGNED_DIR, { recursive: true, force: true });
fs.mkdirSync(SIGNED_DIR, { recursive: true });

console.log('[sign:firefox] 提交 AMO unlisted 签名，版本 ' + VERSION + ' …');
const webExt = path.join(ROOT, 'node_modules', 'web-ext', 'bin', 'web-ext.js');
const result = spawnSync(process.execPath, [
  webExt,
  'sign',
  '--source-dir', SOURCE,
  '--artifacts-dir', SIGNED_DIR,
  '--channel', 'unlisted',
  '--no-input',
  '--timeout', '600000',
  '--approval-timeout', '600000'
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
  fail('AMO 签名失败（退出码 ' + result.status + '）。发布目录未改动；请检查上方 AMO 返回信息。');
}

const signed = findSignedXpi(SIGNED_DIR);
if (!signed) fail('web-ext 返回成功但未找到签名 XPI。');

let entries;
try {
  entries = listZipEntries(signed);
} catch (error) {
  fail('无法读取签名 XPI：' + error.message);
}
if (!hasMozillaSignature(entries)) {
  fail('AMO 返回的文件里没有找到 META-INF 签名，拒绝替换发布包。');
}

fs.copyFileSync(signed, TARGET);
writeSums(RELEASE);
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(TARGET)).digest('hex');
updateNotes(sha256);

console.log('\n[sign:firefox] 签名完成');
console.log('  ' + path.relative(ROOT, TARGET));
console.log('  SHA256 ' + sha256);
console.log('  已更新 ' + path.relative(ROOT, path.join(RELEASE, 'SHA256SUMS.txt')) + ' 与 RELEASE_NOTES.md');
