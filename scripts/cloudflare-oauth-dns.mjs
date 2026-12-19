import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PORT = Number(process.env.CB_OAUTH_PORT || 8976);
const REDIRECT = 'http://localhost:' + PORT + '/callback';
const MCP = 'https://mcp.cloudflare.com';
const RESOURCE = MCP + '/mcp';
const SCOPE = 'account:read zone.read dns.read dns.write';
const ZONE_NAME = 'judekwong.com';
const RECORD_NAME = 'cookiebridge';
const TARGET = 'cookiebridge.pages.dev';
const TOKEN_FILE = path.join(ROOT, '.secrets', 'cloudflare-oauth.json');

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64url');
}

function randomString(bytes) {
  return base64url(crypto.randomBytes(bytes));
}

function openBrowser(url) {
  if (process.env.CB_NO_OPEN === '1') return;
  const command = process.platform === 'win32'
    ? 'start "" "' + url.replace(/"/g, '\\"') + '"'
    : (process.platform === 'darwin' ? 'open "' + url + '"' : 'xdg-open "' + url + '"');
  exec(command, { windowsHide: true }, () => {});
}

async function json(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch (error) { body = text; }
  return { status: response.status, body };
}

async function registerClient() {
  const registration = await json(MCP + '/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'CookieBridge Website Setup',
      redirect_uris: [REDIRECT],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: SCOPE
    })
  });
  if (registration.status !== 201 || !registration.body.client_id) {
    throw new Error('动态注册 OAuth 客户端失败：' + JSON.stringify(registration.body));
  }
  return registration.body.client_id;
}

const clientId = await registerClient();
const verifier = randomString(48);
const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
const state = randomString(24);
const auth = new URL(MCP + '/authorize');
auth.searchParams.set('response_type', 'code');
auth.searchParams.set('client_id', clientId);
auth.searchParams.set('redirect_uri', REDIRECT);
auth.searchParams.set('scope', SCOPE);
auth.searchParams.set('state', state);
auth.searchParams.set('code_challenge', challenge);
auth.searchParams.set('code_challenge_method', 'S256');
auth.searchParams.set('resource', RESOURCE);

console.log('\nCloudflare 网页授权\n');
console.log('请在浏览器中登录并授权（只申请 DNS 编辑 + Zone 读取）：\n');
console.log(auth.toString());
console.log('\n等待授权回调…');
openBrowser(auth.toString());

const code = await new Promise((resolve, reject) => {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, REDIRECT);
    if (url.pathname !== '/callback') {
      response.writeHead(404);
      response.end('not found');
      return;
    }
    const error = url.searchParams.get('error');
    const returnedState = url.searchParams.get('state');
    const returnedCode = url.searchParams.get('code');
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    const ok = !error && returnedState === state && returnedCode;
    response.end('<!doctype html><meta charset="utf-8"><title>CookieBridge</title><body style="font-family:system-ui;background:#08111e;color:#edf4ff;display:grid;place-items:center;height:100vh"><div style="text-align:center"><h1>' + (ok ? '授权完成' : '授权失败') + '</h1><p>' + (ok ? '可以关闭此页面，DNS 记录会自动添加。' : String(error || 'state/code 校验失败').replace(/[<>&]/g, '')) + '</p></div></body>');
    server.close();
    if (ok) resolve(returnedCode);
    else reject(new Error(error || 'OAuth state/code validation failed'));
  });
  server.on('error', reject);
  server.listen(PORT, () => {});
  setTimeout(() => {
    server.close();
    reject(new Error('授权超时（10 分钟）'));
  }, 10 * 60 * 1000).unref();
});

const tokenResponse = await json(MCP + '/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT,
    client_id: clientId,
    code_verifier: verifier,
    resource: RESOURCE
  }).toString()
});
if (tokenResponse.status !== 200 || !tokenResponse.body.access_token) {
  throw new Error('换取访问令牌失败：' + JSON.stringify(tokenResponse.body));
}
const token = tokenResponse.body;
fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
fs.writeFileSync(TOKEN_FILE, JSON.stringify({ client_id: clientId, redirect_uri: REDIRECT, ...token }, null, 2));
console.log('\n授权成功，scope：' + (token.scope || '(not returned)'));

const headers = {
  Authorization: 'Bearer ' + token.access_token,
  'Content-Type': 'application/json'
};

const zones = await json(apiUrl('/zones?name=' + encodeURIComponent(ZONE_NAME)), { headers });
if (zones.status !== 200 || !zones.body.success) {
  console.error('Cloudflare API 拒绝令牌：', zones.status, JSON.stringify(zones.body).slice(0, 500));
  console.error('令牌已保存到 .secrets/cloudflare-oauth.json，可在 Cloudflare 授权管理中撤销。');
  process.exit(2);
}
const zone = zones.body.result.find((item) => item.name === ZONE_NAME);
if (!zone) throw new Error('找不到 zone ' + ZONE_NAME);

function apiUrl(pathname) {
  return 'https://api.cloudflare.com/client/v4' + pathname;
}

const existing = await json(apiUrl('/zones/' + zone.id + '/dns_records?name=' + encodeURIComponent(RECORD_NAME + '.' + ZONE_NAME)), { headers });
const records = existing.body.success ? existing.body.result : [];
const record = { type: 'CNAME', name: RECORD_NAME, content: TARGET, proxied: true, ttl: 1 };

if (records.length) {
  const current = records[0];
  if (current.type === 'CNAME' && current.content === TARGET && current.proxied === true) {
    console.log('CNAME 已存在：' + RECORD_NAME + '.' + ZONE_NAME + ' -> ' + TARGET);
  } else {
    const updated = await json(apiUrl('/zones/' + zone.id + '/dns_records/' + current.id), {
      method: 'PATCH',
      headers,
      body: JSON.stringify(record)
    });
    if (!updated.body.success) throw new Error('更新 CNAME 失败：' + JSON.stringify(updated.body));
    console.log('已更新 CNAME：' + RECORD_NAME + '.' + ZONE_NAME + ' -> ' + TARGET);
  }
} else {
  const created = await json(apiUrl('/zones/' + zone.id + '/dns_records'), {
    method: 'POST',
    headers,
    body: JSON.stringify(record)
  });
  if (!created.body.success) throw new Error('创建 CNAME 失败：' + JSON.stringify(created.body));
  console.log('已创建 CNAME：' + RECORD_NAME + '.' + ZONE_NAME + ' -> ' + TARGET + '（Proxied）');
}

console.log('\nDNS 记录完成。等待 Cloudflare Pages 验证自定义域名（通常 1–3 分钟）…');
for (let i = 0; i < 12; i++) {
  await new Promise((resolve) => setTimeout(resolve, 15000));
  try {
    const response = await fetch('https://cookiebridge.judekwong.com/', { redirect: 'manual' });
    console.log('第 ' + (i + 1) + ' 次检查：HTTP ' + response.status);
    if (response.status === 200) {
      console.log('\n自定义域名已可访问：https://cookiebridge.judekwong.com/');
      break;
    }
  } catch (error) {
    console.log('第 ' + (i + 1) + ' 次检查：' + error.message);
  }
}

console.log('\n完成后建议在 Cloudflare Profile → Access Management 撤销这个一次性 OAuth 授权。');
console.log('令牌文件：.secrets/cloudflare-oauth.json（已 gitignore）');
