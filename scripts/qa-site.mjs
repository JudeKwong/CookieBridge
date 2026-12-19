import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const EDGE = [
  process.env.CB_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean).find((candidate) => fs.existsSync(candidate));
const BASE = process.env.CB_SITE_URL || 'http://127.0.0.1:4173';
const SHOTS = path.join(ROOT, 'docs', 'site-screens');
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
const pageErrors = [];
const failedRequests = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('requestfailed', (request) => failedRequests.push(request.url() + ' ' + (request.failure()?.errorText || '')));

await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);

const desktop = await page.evaluate(() => {
  const rect = (selector) => {
    const node = document.querySelector(selector);
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height), bottom: Math.round(r.bottom) };
  };
  const loaded = Array.from(document.images).filter((image) => image.complete && image.naturalWidth > 0).length;
  return {
    title: document.title,
    lang: document.documentElement.lang,
    theme: document.documentElement.dataset.theme,
    doc: { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, scrollHeight: document.documentElement.scrollHeight },
    hero: rect('.hero'),
    header: rect('.site-header'),
    h1: rect('.hero h1'),
    stat: rect('.stat-strip'),
    sections: document.querySelectorAll('main section').length,
    images: { total: document.images.length, loaded },
    glass: { lenses: document.querySelectorAll('.qg-lens').length, rendered: document.querySelectorAll('.qg-lens.qg-rendered').length, hosts: document.querySelectorAll('.qg-host').length },
    anchors: Array.from(document.querySelectorAll('a[href^="#"]')).map((a) => a.getAttribute('href')).filter((href) => href.length > 1 && !document.querySelector(href)),
    downloadLinks: Array.from(document.querySelectorAll('a[download]')).map((a) => a.getAttribute('href'))
  };
});

assert.equal(desktop.doc.scrollWidth <= desktop.doc.innerWidth, true, 'desktop horizontal overflow');
assert.equal(desktop.images.total, desktop.images.loaded, 'all images should load');
assert.equal(desktop.anchors.length, 0, 'all anchor targets must exist');
assert.ok(desktop.sections >= 6);
assert.ok(desktop.glass.lenses >= 5, 'glass controls should be mounted');
assert.ok(desktop.glass.rendered >= 3, 'glass optics should render');
assert.equal(errors.length, 0, errors.join('\n'));
assert.equal(pageErrors.length, 0, pageErrors.join('\n'));

for (const href of desktop.downloadLinks) {
  const url = new URL(href, BASE + '/');
  const response = await page.request.get(url.toString());
  assert.equal(response.status(), 200, href);
  assert.ok(Number(response.headers()['content-length'] || 0) > 10000, href);
}

if (await page.evaluate(() => document.documentElement.dataset.theme) !== 'dark') {
  await page.click('#themeToggle');
  await page.waitForTimeout(300);
}
assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
await page.screenshot({ path: path.join(SHOTS, 'site-desktop.png'), fullPage: true });

await page.click('#themeToggle');
await page.waitForTimeout(450);
assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
await page.screenshot({ path: path.join(SHOTS, 'site-desktop-light.png'), fullPage: true });
await page.click('#themeToggle');
await page.waitForTimeout(300);

await page.click('[data-shot="popup-dark"]');
await page.waitForTimeout(250);
const shotState = await page.evaluate(() => ({
  src: document.querySelector('#shotImage').getAttribute('src'),
  pressed: document.querySelector('[data-shot="popup-dark"]').getAttribute('aria-pressed'),
  caption: document.querySelector('#shotCaption').textContent
}));
assert.equal(shotState.pressed, 'true');
assert.ok(shotState.src.includes('popup-dark'));

await page.setViewportSize({ width: 390, height: 844 });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(700);
const mobile = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  innerWidth: window.innerWidth,
  menuDisplay: getComputedStyle(document.querySelector('#menuToggle')).display,
  navDisplay: getComputedStyle(document.querySelector('#siteNav')).display
}));
assert.ok(mobile.scrollWidth <= mobile.innerWidth, 'mobile horizontal overflow');
assert.notEqual(mobile.menuDisplay, 'none');
assert.equal(mobile.navDisplay, 'none');
await page.click('#menuToggle');
await page.waitForTimeout(150);
assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#siteNav')).display), 'flex');
await page.screenshot({ path: path.join(SHOTS, 'site-mobile.png'), fullPage: true });

await page.goto(BASE + '/privacy/', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
const privacy = await page.evaluate(() => ({
  title: document.title,
  h1: document.querySelector('h1')?.textContent,
  tables: document.querySelectorAll('.prose table').length,
  links: document.querySelectorAll('.prose a').length,
  scrollWidth: document.documentElement.scrollWidth,
  innerWidth: window.innerWidth
}));
assert.ok(privacy.h1.includes('隐私政策'));
assert.ok(privacy.tables >= 3);
assert.ok(privacy.links >= 1);
assert.ok(privacy.scrollWidth <= privacy.innerWidth);
await page.screenshot({ path: path.join(SHOTS, 'site-privacy.png'), fullPage: true });

const summary = {
  desktop,
  mobile,
  privacy,
  shotState,
  errors,
  pageErrors,
  failedRequests,
  screenshots: fs.readdirSync(SHOTS)
};
console.log(JSON.stringify(summary, null, 2));
await browser.close();
