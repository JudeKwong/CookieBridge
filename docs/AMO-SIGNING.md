# Firefox 发布（AMO listed / unlisted）

Firefox 正式版只安装由 Mozilla 签名的扩展。AMO 项目 `cookiebridge` 的 1.0.0 已通过审核并公开；
1.0.1 通过下方 **listed** 流程发布到商店。

## 公开商店（listed）

`npm run publish:firefox` 使用 AMO API v5（JWT API Key + Secret）直接上传，不操作浏览器：

```powershell
npm run build
npm run source:zip
npm run publish:firefox
```

脚本会：

- 以 `listed` 渠道提交 `.build/firefox`（1.0.1）；
- 通过 `--upload-source-code` 提交 `releases/1.0.1/CookieBridge-1.0.1-source.zip`；
- 使用 `--approval-timeout 0`，上传成功后立即返回，不阻塞等待人工审核；
- 写入 `releases/1.0.1/AMO_SUBMISSION.json`：`pending_review` 或 `signed`。

当前状态：1.0.1 已于 2026-12-25 提交 listed 审核，AMO 开发者版本 ID 为 `6924140`；
状态 `pending_review`，等待 Mozilla 审核。

AMO 审核通过后，再从开发者中心下载签名 XPI，替换发布包、重新生成 SHA256，并更新 GitHub Release
与官网。审核期间官网不会把 1.0.1 误标为“已签名”。

## 自发布签名（unlisted）

下面是 unlisted 自发布签名流程：

1. 用你的 AMO 账号生成 API 凭证。
2. `web-ext sign --channel=unlisted` 把 `.build/firefox` 提交到 addons.mozilla.org。
3. AMO 返回签名后的 XPI。
4. 脚本用签名 XPI 替换 `releases/1.0.1/` 里的未签名包，并更新 SHA256 与发布说明。

`unlisted` 不会出现在 AMO 搜索结果里。

## 一次性准备

### 1. 创建 AMO 开发者账号

打开 <https://addons.mozilla.org/developers/>，用邮箱注册/登录，完成邮箱验证。
首次提交前，AMO 可能要求你：

- 设置开发者显示名称；
- 接受 Firefox Add-on Distribution Agreement；
- 填写基础开发者信息。

### 2. 生成 API 凭证

登录后打开 <https://addons.mozilla.org/developers/addon/api/key/>，生成
**JWT issuer** 与 **JWT secret**。secret 通常只显示一次。

### 3. 写入本地凭证文件

```powershell
New-Item -ItemType Directory -Force .secrets
Copy-Item scripts\amo.env.example .secrets\amo.env
notepad .secrets\amo.env
```

填入：

```dotenv
WEB_EXT_API_KEY=user:12345678:123
WEB_EXT_API_SECRET=你的长随机secret
```

`.secrets/` 已加入 `.gitignore`，不会进入发布包或 Git。
也可以不用文件，直接设置环境变量 `WEB_EXT_API_KEY` / `WEB_EXT_API_SECRET`。

> 不要把 API secret 贴到聊天、Issue、截图或提交记录里。若已泄露，立即在 AMO 页面撤销并重新生成。

## 签名

AMO 源码审核包：

```text
releases/1.0.1/CookieBridge-1.0.1-source.zip
```

源码包可在不安装依赖的情况下用 `node scripts/build.mjs` 复现相同的 XPI。

```powershell
npm run build            # 生成 .build/firefox 与未签名发布包
npm run sign:firefox     # 读取 .secrets/amo.env，提交 AMO，下载签名 XPI
```

或者一步完成（仅建议首次签名或新版本）：

```powershell
npm run release:firefox
```

成功后：

- `releases/1.0.1/CookieBridge-1.0.1-firefox-extension.xpi` 被替换为签名 XPI；
- `SHA256SUMS.txt` 重新计算；
- `RELEASE_NOTES.md` 追加签名时间、渠道与 SHA256；
- 签名 XPI 内包含 `META-INF/manifest.mf` 与 `META-INF/mozilla.rsa` / `mozilla.sf`。

**签名后不要再运行 `npm run build`**，否则会把签名 XPI 覆盖回未签名版本。
需要重新构建时，构建后再执行一次签名；同一版本号不能重复签名。

## 版本规则

AMO 不允许同一 add-on ID 重复提交相同版本号。当前：

- add-on ID：`{65155ce4-7abe-4d94-9336-e3f890b99754}`
- 版本：`1.0.1`

如果签名成功后又改了代码，需要按通用文件管理要求递增阶段号，例如
`1.0.1beta1` → `1.0.1beta2`，再重新构建、签名。主版本号只有用户明确要求时才改。

## Firefox 数据收集声明

从 2025-11-03 起，提交到 AMO 的新扩展必须声明数据收集。CookieBridge 在
`browser_specific_settings.gecko.data_collection_permissions` 中声明：

```json
"required": [
  "authenticationInfo",
  "browsingActivity",
  "websiteContent"
]
```

原因：

- Cookie 中可能包含登录会话/身份令牌（`authenticationInfo`）；
- 同步的 Cookie 域名反映用户访问过哪些站点（`browsingActivity`）；
- Cookie 本身属于网站存储的嵌入数据（`websiteContent`）。

这不是新增遥测；数据只发往用户自己填写的 WebDAV，且默认加密。完整说明见
`docs/PRIVACY.md`；公开 URL 为 <https://cookiebridge.judekwong.com/privacy/>。
Firefox 140+ 安装时会显示这些数据类别，用户必须同意才能安装。

## 签后验证

1. 打开 `about:addons`。
2. 右上角齿轮 → “从文件安装附加组件” → 选择签名 XPI。
3. 扩展详情应显示由 Mozilla 签名；重启 Firefox 后仍保留。
4. 若 AMO 返回的文件被手动解压再压缩，签名会失效；不要修改签名 XPI 内容。

可以用 PowerShell 检查包内是否有签名目录：

```powershell
Copy-Item releases\1.0.1\CookieBridge-1.0.1-firefox-extension.xpi $env:TEMP\cb.xpi
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::OpenRead("$env:TEMP\cb.xpi").Entries |
  Where-Object FullName -like 'META-INF/*' |
  Select-Object FullName
```

## 常见错误

| 错误 | 处理 |
| --- | --- |
| `Unauthorized` / `Unknown JWT iss` | API key/secret 不正确或已被撤销；重新生成 |
| `Version already exists` | 该版本已提交过；递增版本号后重新构建 |
| `Add-on ID already in use` | GUID 冲突（概率极低）；更换 ID 后重新构建 |
| 签名一直 pending | AMO 人工审核可能排队；`web-ext` 默认最多等待 10 分钟，可稍后到 AMO 开发者页查看 |
| 安装提示“扩展已损坏” | 文件被重新压缩或传输损坏；从 `releases/1.0.1/` 重新取签名 XPI |
| Firefox 提示版本不支持 | 需要 Firefox 140+（桌面）/ 142+（Android） |

## 与“关闭签名校验”的区别

网上常见的 `xpinstall.signatures.required=false` 只对 Firefox Developer Edition / Nightly
等版本有效，正式版 Firefox 仍会拒绝未签名扩展，也不适用于分发给普通用户。
CookieBridge 采用 AMO 签名，签名后可在正式版 Firefox 永久安装。
