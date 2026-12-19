import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const ENV_FILE = path.join(ROOT, '.secrets', 'cloudflare.env');
const DOMAIN = 'judekwong.com';
const RECORD_NAME = 'cookiebridge.judekwong.com';
const TARGET = 'cookiebridge.pages.dev';

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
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

function fail(message) {
  console.error('\n[cloudflare:dns] ' + message);
  process.exit(1);
}

loadEnv(ENV_FILE);
const token = process.env.CLOUDFLARE_API_TOKEN || '';
if (!token) {
  fail(
    '缺少 CLOUDFLARE_API_TOKEN。\n' +
    '请在 https://dash.cloudflare.com/profile/api-tokens 创建仅限 judekwong.com 的 Token：\n' +
    '  Zone -> DNS -> Edit\n' +
    '  Zone -> Zone -> Read\n' +
    '然后复制 scripts/cloudflare.env.example 为 .secrets/cloudflare.env 并填入。\n' +
    '不要把 Token 发到聊天或提交到 Git。'
  );
}

async function api(pathname, options) {
  const response = await fetch('https://api.cloudflare.com/client/v4' + pathname, Object.assign({
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json'
    }
  }, options || {}));
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    const detail = (body.errors || []).map((error) => error.message).join('; ') || ('HTTP ' + response.status);
    throw new Error(detail);
  }
  return body.result;
}

async function findZone() {
  if (process.env.CLOUDFLARE_ZONE_ID) return process.env.CLOUDFLARE_ZONE_ID;
  const zones = await api('/zones?name=' + encodeURIComponent(DOMAIN));
  const zone = zones.find((item) => item.name === DOMAIN);
  if (!zone) fail('Token 无法访问 ' + DOMAIN + '；请检查 Zone:Read 权限。');
  return zone.id;
}

const zoneId = await findZone();
const encodedName = encodeURIComponent(RECORD_NAME);
const existing = await api('/zones/' + zoneId + '/dns_records?name=' + encodedName);
const record = {
  type: 'CNAME',
  name: 'cookiebridge',
  content: TARGET,
  proxied: true,
  ttl: 1
};

if (existing.length) {
  const current = existing[0];
  if (current.type === 'CNAME' && current.content === TARGET && current.proxied === true) {
    console.log('[cloudflare:dns] CNAME 已存在：' + RECORD_NAME + ' -> ' + TARGET);
  } else {
    console.log('[cloudflare:dns] 更新现有记录 ' + current.type + ' ' + current.content + ' -> CNAME ' + TARGET);
    await api('/zones/' + zoneId + '/dns_records/' + current.id, {
      method: 'PATCH',
      body: JSON.stringify(record)
    });
    console.log('[cloudflare:dns] 已更新 CNAME');
  }
} else {
  await api('/zones/' + zoneId + '/dns_records', {
    method: 'POST',
    body: JSON.stringify(record)
  });
  console.log('[cloudflare:dns] 已创建 CNAME：' + RECORD_NAME + ' -> ' + TARGET + '（Proxied）');
}

console.log('[cloudflare:dns] 等待 Pages 域名验证；通常需要 1–3 分钟。');
