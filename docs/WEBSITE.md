# CookieBridge 官网

官方站点：<https://cookiebridge.judekwong.com/>  
Cloudflare Pages 生产域名：<https://cookiebridge.pages.dev/>  
隐私政策：<https://cookiebridge.judekwong.com/privacy/>

## 站点结构

源码在 `site-src/`，构建产物在 `site/`（已 gitignore，供直接上传）：

```text
site-src/
├─ index.html          官网首页（含构建占位符）
├─ 404.html
├─ _headers            Cloudflare Pages 安全头
├─ assets/
│  ├─ theme.js         首帧主题
│  ├─ site.js          极光、玻璃控件、主题、截图切换
│  ├─ site.css         液态玻璃官网样式
│  └─ img/             WebP 截图、图标、OG 图
scripts/build-site.mjs  复制资源、注入版本/哈希、生成隐私页/CNAME/robots/sitemap
scripts/make-og.mjs     生成 1200×630 社交分享图
scripts/optimize-site-images.py  截图转 WebP
```

## 构建

```powershell
npm run site:all       # 截图优化 + OG 图 + 构建
npm run site:preview   # http://127.0.0.1:4173/
```

`site:build` 会从 `releases/1.0.1/` 读取包大小、SHA256 与 Firefox 签名状态用于展示；
**所有下载按钮统一跳转到 GitHub Releases**，站点不再复制安装包。
如果 `releases/1.0.1/AMO_SUBMISSION.json` 标记为 `pending_review` 且 XPI 尚未签名，
Firefox 状态会显示“AMO 审核中”。

## 部署到 Cloudflare Pages

当前项目已创建并部署：

- Pages 项目：`cookiebridge`
- 生产地址：<https://cookiebridge.pages.dev/>
- 构建命令：`npm run site:deploy`（等价于 `site:build` + `wrangler pages deploy site`）

Cloudflare Pages 是**直接上传**模式，没有连接 Git 仓库；更新站点时重新构建并部署。

## 自定义域名

`cookiebridge.judekwong.com` 已在 Pages 项目里添加，并已通过 Cloudflare DNS 生效：

| 类型 | 名称 | 目标 | 代理 |
| --- | --- | --- | --- |
| CNAME | `cookiebridge` | `cookiebridge.pages.dev` | Proxied（橙色云） |

实际添加的记录（Proxied）已生效；HTTPS 证书验证通过，HTTP 会 301 到 HTTPS。

如果使用 Cloudflare API 添加：

```text
POST /zones/<judekwong.com zone id>/dns_records
{
  "type": "CNAME",
  "name": "cookiebridge",
  "content": "cookiebridge.pages.dev",
  "proxied": true,
  "ttl": 1
}
```

需要 `Zone.DNS Edit` 权限；Wrangler 自带的 OAuth token 没有 DNS 写权限。

如果不想在控制台手点，也可以创建一个仅限 `judekwong.com` 的 API Token：

- `Zone -> DNS -> Edit`
- `Zone -> Zone -> Read`

复制 `scripts/cloudflare.env.example` 为 `.secrets/cloudflare.env`，填入
`CLOUDFLARE_API_TOKEN`，然后运行：

```powershell
npm run site:dns
```

脚本会创建/更新 `cookiebridge` CNAME 到 `cookiebridge.pages.dev`（Proxied）。

也可以通过 Cloudflare 官方 MCP OAuth 网页授权完成（`npm run site:oauth`）：
请求 `dns.read dns.write zone.read account:read`，授权后自动创建 CNAME。
Cloudflare 本次授权返回了更宽的 scope，已完成操作后撤销了 access/refresh token；
如需再次使用，重新授权即可。

## 隐私政策 URL

站点生成 `/privacy/`，用于 AMO 隐私策略字段：

```text
https://cookiebridge.judekwong.com/privacy/
```

Cloudflare Pages 的 `*.pages.dev` 备用地址：

```text
https://cookiebridge.pages.dev/privacy/
```

## 更新流程

1. 替换 `docs/screenshots/` 或修改 `site-src/`。
2. 需要新截图时运行 `npm run site:images`。
3. 运行 `npm run site:all`。
4. 运行 `npm run site:deploy`。
5. 自定义域名生效后，访问 `/` 与 `/privacy/`，并检查 HTTPS 证书。

## 验收记录

- Cloudflare Pages 生产地址返回 200，`/privacy/` 返回 200。
- 自定义域名 `https://cookiebridge.judekwong.com/` 返回 200，`/privacy/` 返回 200；
  HTTP 返回 301 到 HTTPS，证书校验通过（`ssl_verify_result=0`）。
- 已部署 Cloudflare 安全头（CSP、X-Frame-Options、Referrer-Policy 等）。
- Edge 桌面 1440×1000、手机 390×844 均无横向溢出。
- 6 个内部锚点、4 个下载 CTA、3 张界面截图、5 个玻璃控件加载正常。
- 所有下载 CTA 均指向 <https://github.com/JudeKwong/CookieBridge/releases>。
- 深/浅主题、截图切换、移动导航、HTML 下载导航均验证通过。
- 无控制台错误、无未捕获异常、无失败请求。
