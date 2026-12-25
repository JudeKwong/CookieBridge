# CookieBridge

把登录状态安全地从一台设备带到另一台。  
Chrome / Edge / Firefox 扩展 · 局域网 / Cloudflare Tunnel · AES-256-GCM 端到端加密 · 液态玻璃界面

官网：<https://cookiebridge.judekwong.com/>（Cloudflare Pages；自定义域名已生效）
GitHub：<https://github.com/JudeKwong/CookieBridge>

> **官网**：[cookiebridge.judekwong.com](https://cookiebridge.judekwong.com/) ·
> **下载**：[GitHub Releases](https://github.com/JudeKwong/CookieBridge/releases) ·
> **隐私政策**：[cookiebridge.judekwong.com/privacy](https://cookiebridge.judekwong.com/privacy/)
>
> 官网源码在 [`site-src/`](site-src/)，通过 Cloudflare Pages 部署；部署步骤见
> [docs/WEBSITE.md](docs/WEBSITE.md)。

<p>
  <img src="docs/screenshots/popup-dark.png" width="320" alt="CookieBridge 弹窗深色主题">
  <img src="docs/screenshots/options-dark.png" width="860" alt="CookieBridge 设置页深色主题">
</p>

## 为什么做这个

设备与浏览器之间的 Cookie 是不互通的。换设备或换浏览器，往往要在每个网站重新登录一次。
CookieBridge 用**你自己的 WebDAV 目录**当同步通道：读取指定范围内的 Cookie，在本机加密，
写成一个小 JSON 文件；另一台设备用同一口令解密后写回。没有 CookieBridge 账号，
没有第三方中继，也没有遥测。

## 功能

- **双向合并 / 仅上传 / 仅下载**：双向模式会取两端并集，再按冲突策略处理同名 Cookie。
- **默认端到端加密**：AES-256-GCM + PBKDF2-SHA256（310,000 次迭代），口令只保存在本机。
- **站点规则**：全部同步、仅白名单、排除黑名单，支持子域名匹配。
- **文件导入导出**：没有 WebDAV 也能先在浏览器之间搬一次登录状态。
- **自动同步**：关闭 / 15 分钟 / 1 小时 / 6 小时 / 每天。
- **局域网 / 公网双端点**：1.0.1 可同时填写局域网 WebDAV 和 Cloudflare Tunnel 地址，
  局域网优先，失败自动回退公网。
- **同步历史**：最近 60 条记录，失败保留错误码。
- **液态玻璃界面**：按钮、标签栏、开关使用 [Qyin Liquid Glass 2.0.0](THIRD_PARTY_NOTICES.md)，
  页面背后是一块自绘极光画布，玻璃会真实采样它做折射；WebGL 不可用时自动退化为 CSS 分层外观。
- **深色 / 浅色主题**：跟随系统或手动选择；支持“减少动态效果”。

## 支持范围

| 浏览器 | 版本 | 状态 |
| --- | --- | --- |
| Microsoft Edge | 111+ | 已在 Edge 159 上完成端到端自动化验证 |
| Google Chrome | 111+ | 与 Edge 共用同一 MV3 包；Chrome 稳定版对 `--load-extension` 有限制，本机未做运行时验证 |
| Mozilla Firefox | 140+（桌面） | 独立 MV3 包，`web-ext lint` 0 error / 0 warning；1.0.0 已通过 AMO 审核公开，1.0.1 已提交审核；未做 Firefox 运行时验证 |

CookieBridge 只处理浏览器 Cookie，不注入网页、不读取页面正文。Safari 扩展需要另外的
Xcode 工程与签名流程，不在 1.0.1 范围内。

## 安装

发布产物：[GitHub Releases v1.0.1](https://github.com/JudeKwong/CookieBridge/releases/tag/v1.0.1)：

- `CookieBridge-1.0.1-chromium-extension.zip`：Chrome / Edge
- `CookieBridge-1.0.1-firefox-extension.xpi`：Firefox
- `CookieBridge-1.0.1-source.zip`：AMO 源码审核包

全部版本：<https://github.com/JudeKwong/CookieBridge/releases>

### Chrome / Edge（加载已解压）

1. 解压 `CookieBridge-1.0.1-chromium-extension.zip` 到任意固定目录。
2. 打开 `chrome://extensions` 或 `edge://extensions`，开启“开发者模式”。
3. 选择“加载已解压的扩展程序”，选中解压后的目录。

### Firefox

1.0.1 已提交 AMO 公开商店审核；审核通过前，未签名包只能临时载入：

1. 打开 `about:debugging#/runtime/this-firefox`。
2. 选择“临时载入附加组件”，选中 `CookieBridge-1.0.1-firefox-extension.xpi`。

> 未签名的 XPI 不能永久安装到 Firefox 正式版。长期使用需要自行签名（AMO 或
> `web-ext sign`），或使用允许关闭签名校验的 Firefox 版本。临时载入会在重启后失效。

签名后（推荐）：

1. 打开 `about:addons`。
2. 右上角齿轮 → “从文件安装附加组件”，选中签名后的 XPI。
3. 扩展详情应显示 Mozilla 签名；重启 Firefox 后仍保留。

签名步骤与 AMO API 凭证配置见 [Firefox 签名说明](docs/AMO-SIGNING.md)。
Firefox 140+ 安装时会展示数据收集声明：身份验证信息、浏览活动、网站内容（Cookie）。

## 快速开始

1. **准备一个 WebDAV 目录**  
   Nextcloud、坚果云、群晖等都可以。建议单独建一个目录，例如
   `https://cloud.example.com/remote.php/dav/files/me/CookieBridge/`。
2. **填写连接信息**  
   在扩展设置 → 同步 → 云端通道里填入目录地址、用户名和应用密码，点“测试连接”。
3. **设置同步口令**  
   两台浏览器必须使用同一个口令（至少 8 个字符）。口令只在本机保存，不会写入远端文件。
4. **选择站点范围**  
   默认同步全部站点。也可以只放行指定域名，或排除不想同步的站点。
5. **点击“立即同步”**  
   第一次同步会建立远端副本；另一台浏览器配置同一目录与口令后，再同步一次即可。

### 冲突策略

| 策略 | 行为 | 适合 |
| --- | --- | --- |
| 远端优先（默认） | 同名 Cookie 用远端值覆盖本机 | 从一台已登录的浏览器复制到另一台 |
| 本机优先 | 同名 Cookie 保留本机值 | 把本机作为唯一可信来源 |
| 有效期更长优先 | 比较 `expirationDate`，更长的一侧胜出；相同则保留本机 | 尽量减少“过早过期”的覆盖 |

双向合并会保留远端在本地站点规则之外的 Cookie，不会因为本地过滤而把它们从远端删掉。
同步只新增或覆盖，**不删除本机 Cookie**。

## 局域网与内网穿透

1.0.1 支持两个 WebDAV 地址：

- **局域网地址**：`http://192.168.1.10:8787/dav/`
- **公网 / 隧道地址**：`https://sync.judekwong.com/dav/`

连接方式可选“自动（局域网优先，失败回退公网）”“仅局域网”“仅公网”。两个地址应指向同一份
WebDAV 数据。仓库里的 [`relay/`](relay/) 提供一个零依赖的本地 WebDAV 中继，以及
Cloudflare Tunnel 配置示例：

```powershell
cd relay
Copy-Item .env.example .env
notepad .env
node server.mjs
```

详细部署见 [relay/README.md](relay/README.md)。扩展本身不能监听端口，因此局域网同步需要
一台常开设备运行中继（PC、NAS 或 Docker）。

算法、payload 结构与浏览器差异见 [架构说明](docs/ARCHITECTURE.md)；
玻璃材质与回退策略见 [液态玻璃说明](docs/LIQUID-GLASS.md)。

## 安全与隐私

- **没有开发者服务器**：扩展只直接连接你填写的 WebDAV 地址。
- **默认加密**：Cookie 在扩展内用 WebCrypto 加密后才上传；远端文件里看不到域名和值。
- **本地保存的敏感项**：WebDAV 密码、同步口令、设备标识保存在 `chrome.storage.local`
  （Firefox 为 `browser.storage.local`）。它们不会进入同步文件，但本机配置文件被读取时仍可能暴露。
- **局域网 / Cloudflare Tunnel**：中继只保存加密 payload；Cloudflare 作为传输层能看到
  WebDAV 认证头和连接元数据，因此请使用独立的 WebDAV 应用密码。
- **权限**：`cookies`、`storage`、`alarms`，以及 `<all_urls>` 主机权限。Cookie 必须按域名读写，
  这是功能本身的要求；扩展不会读取网页正文。
- **同步只写 Cookie**：不会修改网页，不会注入脚本，不会上传浏览历史。

完整说明见 [隐私说明](docs/PRIVACY.md)。

## 开发

需要 Node.js 20+；端到端测试需要 Windows 上的 Microsoft Edge。

```powershell
npm install
npm test            # 核心逻辑 + manifest 单元测试
npm run build       # 生成 .build/chromium、.build/firefox 与 releases/1.0.1 两个包
npm run test:e2e    # Edge 真机加载扩展：WebDAV 加密同步、导出导入、UI 截图
npm run sign:firefox # 用 .secrets/amo.env 的 AMO 凭证签名 Firefox 包
npm run site:all    # 构建官网
npm run site:deploy # 构建并部署到 Cloudflare Pages
npm run source:zip  # 生成 AMO 用的源码包
```

重新生成图标需要 Python 3 与 Pillow：`npm run icons`。  
端到端测试默认查找 Edge；不在默认路径时可用 `CB_EDGE` 指定 `msedge.exe`。

Firefox 包静态校验：

```powershell
npm run lint:firefox
```

## 目录结构

```text
CookieBridge/
├─ src/                 扩展源码（manifest、shared、pages、glass、icons）
├─ assets/              品牌图标母版
├─ scripts/             构建、ZIP 打包、E2E 与图标生成脚本
├─ tests/               单元测试与 manifest 测试
├─ docs/                架构、隐私、测试、液态玻璃说明与截图
├─ site-src/            官网源码（构建产物 site/ 已 gitignore）
├─ relay/               局域网 WebDAV 中继与 cloudflared 示例
├─ releases/            本地构建产物（已 gitignore，GitHub Releases 保存发布资产）
├─ package.json
├─ LICENSE
└─ THIRD_PARTY_NOTICES.md
```

构建临时目录 `.build/` 与测试临时目录 `.artifacts/` 均不进入发布目录，已加入 `.gitignore`。
官网源码与部署说明见 [docs/WEBSITE.md](docs/WEBSITE.md)。

## 版本与发布

- 当前版本：`1.0.1`。
- 本地发布目录只保留两个平台包、校验和与发布说明；源码与文档不进入 `releases/`。
- 按通用文件管理要求，Beta / 迭代版本不上传远端；正式版本发布时需要把两个平台包与源码资产
  一起上传到 GitHub Release。1.0.0 与 1.0.1 均已上传。
- 产物校验：GitHub Release 中的 `SHA256SUMS.txt`。

## 已知限制

- 分区 Cookie（CHIPS / `partitionKey`）暂不同步，会在读取时跳过。
- Firefox 的 dFPI 分区场景只保留 API 返回的 `firstPartyDomain`；跨浏览器迁移不保证覆盖所有分区。
- Firefox for Android 在 manifest 中声明 142+，但弹窗/设置页未做 Android 实机验证。
- WebDAV 仅支持 Basic Auth，不支持 Digest / OAuth；请使用应用密码。
- 局域网中继需要一台常开设备；扩展自身不能监听端口。
- 同一远端文件没有锁机制，两台设备同时写入时后写入者生效。
- 修改同步口令不会自动重加密远端旧文件；需要先用旧口令同步，或改用“仅上传”重建副本。
- 仅下载模式会以远端值覆盖同名本机 Cookie；仍不会删除本机独有的 Cookie。

## 许可证

CookieBridge 以 MIT 许可证发布，见 [LICENSE](LICENSE)。  
界面组件 Qyin Liquid Glass 2.0.0（Copyright © 2026 Qyin24，MIT）的声明见
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
