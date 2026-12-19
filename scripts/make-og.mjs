import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const EDGE = [
  process.env.CB_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean).find((candidate) => fs.existsSync(candidate));

if (!EDGE) {
  console.error('Microsoft Edge not found. Set CB_EDGE or install Edge.');
  process.exit(1);
}

const shot = fs.readFileSync(path.join(ROOT, 'site-src', 'assets', 'img', 'options-dark.webp')).toString('base64');
const icon = fs.readFileSync(path.join(ROOT, 'site-src', 'assets', 'img', 'icon-128.png')).toString('base64');

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });

await page.setContent(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1200px; height: 630px; }
  body {
    position: relative;
    overflow: hidden;
    color: #edf4ff;
    font-family: "Segoe UI Variable", "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
    background:
      radial-gradient(ellipse 760px 560px at 8% 0%, rgba(32, 205, 170, .30), transparent 66%),
      radial-gradient(ellipse 700px 540px at 96% 8%, rgba(70, 120, 255, .28), transparent 68%),
      radial-gradient(ellipse 620px 500px at 74% 108%, rgba(138, 96, 255, .20), transparent 70%),
      linear-gradient(135deg, #04070d, #08111e 52%, #050a12);
  }
  body::before {
    content: "";
    position: absolute; inset: 0;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.35'/%3E%3C/svg%3E");
    opacity: .055;
    mix-blend-mode: overlay;
  }
  .grain { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 44%, transparent 30%, rgba(0,0,0,.55) 100%); }
  .content { position: relative; z-index: 2; display: grid; grid-template-columns: 560px 1fr; gap: 32px; height: 100%; padding: 54px 44px 46px 62px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { width: 46px; height: 46px; border-radius: 14px; box-shadow: 0 12px 30px rgba(0,0,0,.5); }
  .brand b { display: block; font-size: 21px; letter-spacing: -.03em; line-height: 1.1; }
  .brand small { display: block; margin-top: 4px; color: #93a6c0; font-size: 11px; letter-spacing: .08em; }
  .eyebrow { margin-top: 58px; color: #7deed2; font-size: 11px; font-weight: 700; letter-spacing: .18em; }
  h1 { margin: 14px 0 0; font-size: 66px; line-height: 1.02; letter-spacing: -.065em; font-weight: 760; }
  h1 span { color: transparent; background: linear-gradient(100deg, #b9fff0, #7deed2 38%, #8fb8ff 80%); -webkit-background-clip: text; background-clip: text; }
  p { margin: 20px 0 0; max-width: 500px; color: #9db0c9; font-size: 16px; line-height: 1.65; }
  .chips { display: flex; gap: 8px; margin-top: 24px; flex-wrap: wrap; }
  .chip { padding: 6px 11px; border: 1px solid rgba(255,255,255,.16); border-radius: 999px; color: #c9d7ec; font-size: 10px; background: rgba(255,255,255,.05); }
  .chip b { color: #7deed2; font-weight: 700; }
  .url { position: absolute; left: 62px; bottom: 26px; color: #7b8eaa; font-size: 10px; letter-spacing: .06em; font-family: Consolas, monospace; }
  .visual { position: relative; align-self: center; }
  .frame {
    position: relative;
    border: 1px solid rgba(255,255,255,.2);
    border-radius: 22px;
    padding: 0;
    overflow: hidden;
    background: #0a1321;
    box-shadow: 0 40px 100px -30px rgba(0,0,0,.95), 0 0 0 1px rgba(255,255,255,.04) inset;
    transform: perspective(1400px) rotateY(-5deg) rotateX(1deg);
    margin-right: -60px;
  }
  .bar { display: flex; align-items: center; gap: 10px; height: 30px; padding: 0 12px; border-bottom: 1px solid rgba(255,255,255,.1); background: rgba(5,10,19,.7); }
  .dots { display: flex; gap: 4px; }
  .dots i { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,.22); }
  .dots i:nth-child(1) { background: rgba(255,129,129,.8); }
  .dots i:nth-child(2) { background: rgba(255,209,125,.8); }
  .dots i:nth-child(3) { background: rgba(125,238,210,.8); }
  .addr { padding: 3px 10px; border: 1px solid rgba(255,255,255,.12); border-radius: 99px; color: #7b8eaa; font: 9px Consolas, monospace; }
  .frame img { display: block; width: 100%; height: auto; }
  .badge {
    position: absolute; right: 8px; top: 18px; display: flex; align-items: center; gap: 8px;
    padding: 10px 13px; border: 1px solid rgba(255,255,255,.18); border-radius: 14px;
    background: rgba(10,18,31,.72); box-shadow: 0 20px 40px -20px rgba(0,0,0,.8);
    color: #edf4ff; font-size: 9px;
  }
  .badge i { width: 7px; height: 7px; border-radius: 50%; background: #7deed2; box-shadow: 0 0 10px #7deed2; }
</style>
</head>
<body>
  <div class="grain"></div>
  <div class="content">
    <div>
      <div class="brand">
        <img src="data:image/png;base64,${icon}" alt="">
        <div><b>CookieBridge</b><small>COOKIE · ENCRYPTED SYNC</small></div>
      </div>
      <div class="eyebrow">CHROME / EDGE / FIREFOX</div>
      <h1>让登录状态，<br><span>跟着你换设备。</span></h1>
      <p>在设备与浏览器之间加密同步 Cookie。局域网优先，外网走 Cloudflare Tunnel。</p>
      <div class="chips">
        <span class="chip"><b>AES-256-GCM</b> 加密</span>
        <span class="chip">站点白/黑名单</span>
        <span class="chip">MIT 许可</span>
      </div>
      <div class="url">cookiebridge.judekwong.com</div>
    </div>
    <div class="visual">
      <div class="frame">
        <div class="bar"><span class="dots"><i></i><i></i><i></i></span><span class="addr">cookiebridge / settings</span></div>
        <img src="data:image/webp;base64,${shot}" alt="">
      </div>
      <div class="badge"><i></i>数据只去你的 WebDAV</div>
    </div>
  </div>
</body>
</html>`);

await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all(Array.from(document.images).map((image) => image.decode().catch(() => {})));
});
await page.waitForTimeout(250);
const output = path.join(ROOT, 'site-src', 'assets', 'img', 'og-image.png');
await page.screenshot({ path: output });
console.log('OG image written to ' + path.relative(ROOT, output));
await browser.close();
