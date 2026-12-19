/*!
 * CookieBridge local WebDAV relay.
 * Zero dependencies. Stores one encrypted payload file and speaks the small
 * WebDAV subset used by the extension (PROPFIND/MKCOL/GET/PUT/DELETE).
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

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

loadEnv(path.join(HERE, '.env'));

const HOST = process.env.CB_RELAY_HOST || '0.0.0.0';
const PORT = Number(process.env.CB_RELAY_PORT || 8787);
const DATA_RAW = process.env.CB_RELAY_DATA || 'data';
const DATA_DIR = path.isAbsolute(DATA_RAW) ? DATA_RAW : path.resolve(HERE, DATA_RAW);
const FILE = path.join(DATA_DIR, 'cookiebridge-sync.json');
const USER = process.env.CB_RELAY_USER || '';
const PASS = process.env.CB_RELAY_PASS || '';
const MAX_BODY = 30 * 1024 * 1024;

if (!USER || !PASS) {
  console.error(
    'CookieBridge relay: CB_RELAY_USER / CB_RELAY_PASS are required.\n' +
    'Copy relay/.env.example to relay/.env and set a strong pair, or pass them as environment variables.'
  );
  process.exit(1);
}

fs.mkdirSync(DATA_DIR, { recursive: true });

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, DELETE, PROPFIND, MKCOL, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Depth, If-Match, If-None-Match');
  res.setHeader('Access-Control-Expose-Headers', 'ETag, Content-Length');
  res.setHeader('Cache-Control', 'no-store');
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function authorized(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Basic\s+(.+)$/i);
  if (!match) return false;
  let decoded = '';
  try { decoded = Buffer.from(match[1], 'base64').toString('utf8'); } catch (error) { return false; }
  const split = decoded.indexOf(':');
  if (split < 0) return false;
  const user = decoded.slice(0, split);
  const pass = decoded.slice(split + 1);
  return safeEqual(user, USER) && safeEqual(pass, PASS);
}

function etag(buffer) {
  return '"' + crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 32) + '"';
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function xmlEscape(value) {
  return String(value).replace(/[<>&"]/g, (character) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;'
  }[character]));
}

function propfind(res) {
  let exists = false;
  let length = 0;
  let modified = new Date().toUTCString();
  try {
    const stat = fs.statSync(FILE);
    exists = true;
    length = stat.size;
    modified = stat.mtime.toUTCString();
  } catch (error) { /* no file yet */ }
  res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
  res.end('<?xml version="1.0" encoding="utf-8"?>' +
    '<d:multistatus xmlns:d="DAV:">' +
    '<d:response><d:href>/dav/</d:href><d:propstat><d:prop>' +
    '<d:resourcetype><d:collection/></d:resourcetype>' +
    '</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' +
    (exists ? '<d:response><d:href>/dav/cookiebridge-sync.json</d:href><d:propstat><d:prop>' +
      '<d:resourcetype/><d:getcontentlength>' + length + '</d:getcontentlength>' +
      '<d:getlastmodified>' + xmlEscape(modified) + '</d:getlastmodified>' +
      '</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' : '') +
    '</d:multistatus>');
}

function contentType(req) {
  return String(req.headers['content-type'] || '');
}

const server = http.createServer(async (req, res) => {
  cors(res);
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, service: 'cookiebridge-relay', version: 1 }));
    return;
  }

  if (!url.pathname.startsWith('/dav')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
    return;
  }

  if (!authorized(req)) {
    res.writeHead(401, {
      'WWW-Authenticate': 'Basic realm="CookieBridge"',
      'Content-Type': 'text/plain; charset=utf-8'
    });
    res.end('authentication required');
    return;
  }

  const dirPath = url.pathname === '/dav' || url.pathname === '/dav/';
  const filePath = url.pathname === '/dav/cookiebridge-sync.json';
  const writeTestPath = /^\/dav\/\.cookiebridge-write-test-[a-z0-9]+$/i.test(url.pathname);

  if (req.method === 'PROPFIND' && dirPath) {
    propfind(res);
    return;
  }

  if (req.method === 'MKCOL' && dirPath) {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('collection already exists');
    return;
  }

  if (filePath && (req.method === 'GET' || req.method === 'HEAD')) {
    let buffer;
    try {
      buffer = fs.readFileSync(FILE);
    } catch (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
    const tag = etag(buffer);
    if (req.headers['if-none-match'] === tag) {
      res.writeHead(304, { ETag: tag });
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': buffer.length,
      ETag: tag
    });
    res.end(req.method === 'HEAD' ? undefined : buffer);
    return;
  }

  if (filePath && req.method === 'PUT') {
    let body;
    try {
      body = await readBody(req);
    } catch (error) {
      res.writeHead(413, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('payload too large');
      return;
    }
    const type = contentType(req);
    if (type && !/json|text\/plain/i.test(type)) {
      res.writeHead(415, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('expected JSON');
      return;
    }
    try {
      JSON.parse(body.toString('utf8'));
    } catch (error) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('invalid JSON');
      return;
    }
    const temp = FILE + '.tmp-' + process.pid + '-' + Date.now();
    fs.writeFileSync(temp, body, { mode: 0o600 });
    fs.renameSync(temp, FILE);
    const tag = etag(body);
    res.writeHead(201, { ETag: tag });
    res.end();
    return;
  }

  if (filePath && req.method === 'DELETE') {
    try { fs.unlinkSync(FILE); } catch (error) { /* already absent */ }
    res.writeHead(204);
    res.end();
    return;
  }

  if (writeTestPath && req.method === 'PUT') {
    await readBody(req).catch(() => Buffer.alloc(0));
    res.writeHead(201);
    res.end();
    return;
  }

  if (writeTestPath && req.method === 'DELETE') {
    res.writeHead(204);
    res.end();
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('not found');
});

server.listen(PORT, HOST, () => {
  const actualPort = server.address().port;
  console.log('CookieBridge relay listening on http://' + HOST + ':' + actualPort + '/dav/');
  console.log('Data file: ' + FILE);
  console.log('LAN URL:    http://<this-device-ip>:' + actualPort + '/dav/');
  console.log('Auth user:  ' + USER + ' (password is not logged)');
});
