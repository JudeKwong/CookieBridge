# 架构

CookieBridge 是纯前端 WebExtension：没有开发者后端，所有同步都发生在扩展与用户自己的
WebDAV 目录之间。源码按“纯逻辑 / 浏览器适配 / 传输 / 界面”分层，便于在 Node 里测试核心算法。

## 数据流

```mermaid
flowchart LR
  P[Popup] -->|runtime message| W[Background]
  O[Options Page] -->|runtime message| W
  W --> C[chrome.cookies / browser.cookies]
  W --> S[storage.local]
  W --> X[WebCrypto AES-GCM]
  W --> D[WebDAV]
  D --> F[(cookiebridge-sync.json)]
  F --> D
```

```
Popup / Options
   │  GET_OVERVIEW · SAVE_SETTINGS · SYNC_NOW · EXPORT_PAYLOAD · IMPORT_*
   ▼
Background（service worker / Firefox event page）
   ├─ CBStore       设置、同步元数据、历史
   ├─ CBSync        过滤、合并、写入 Cookie、生成 payload
   ├─ CBTransport   WebDAV GET/PUT/PROPFIND/MKCOL
   └─ CB (pure)     域名匹配、冲突策略、加密、payload 校验
```

## 模块

| 文件 | 职责 |
| --- | --- |
| `src/shared/core.js` | 纯函数：设置归一化、域名过滤、Cookie 归一化、合并、加密、payload 校验、URL 构建 |
| `src/shared/api.js` | 统一 `browser.*`（Promise）与 `chrome.*`（回调）两套 WebExtension API |
| `src/shared/storage.js` | `cb_settings` / `cb_meta` / `cb_history`，自动同步闹钟 |
| `src/shared/transports.js` | 标准 WebDAV：GET / PUT / PROPFIND / MKCOL，Basic Auth，端点按序回退 |
| `src/shared/sync.js` | 同步编排、导入导出、站点开关、概览统计 |
| `src/background/service-worker.js` | 消息路由、安装/启动、alarm、Badge |
| `src/pages/*` | Popup、设置页、极光画布、玻璃控件挂载、提示与导入弹窗 |
| `src/glass/*` | Qyin Liquid Glass 2.0.0，MIT，文件头声明保留 |

## 同步算法

### 双向合并

1. 读取本机全部 Cookie，按站点规则、`includeSession` 过滤；跳过分区 Cookie 和已过期 Cookie。
2. `GET` 远端文件。首次没有文件时，直接把本机过滤结果加密上传。
3. 解密并校验远端 payload。把远端 Cookie 分成：
   - **参与合并**：符合本地站点规则。
   - **保留**：不符合本地站点规则（域名被排除，或关闭了会话 Cookie），本次不参与合并，
     但上传时原样带回远端，避免因为本机规则把远端数据删掉。
4. 以 `domain + path + name + firstPartyDomain` 为键，按冲突策略决定是否覆盖。
5. 只对本机缺失或需要覆盖的 Cookie 调用 `cookies.set`；逐条容错，统计失败数。
6. 把“合并结果 + 保留的远端 Cookie”重新加密上传，让两端收敛到同一份状态。

### 局域网 / 公网双端点

1.0.1 的 `transport.webdav` 支持：

- `lanUrl`：局域网地址，例如 `http://192.168.1.10:8787/dav/`；
- `url`：公网 / Cloudflare Tunnel 地址；
- `endpointMode`：`auto`（局域网优先，失败回退公网）、`lan`、`public`。

读取时按端点顺序尝试，跳过不可达地址；一旦某个端点有数据，就用它作为本次写回的优先端点。
写回失败时再尝试其余端点。设置页的“测试连接”会分别测试每个端点。

`relay/` 是一个零依赖的本地 WebDAV 中继，配合 `cloudflared` 把局域网服务暴露为
`https://sync.judekwong.com/dav/`；扩展本身不监听端口。

### 仅上传 / 仅下载

- **仅上传**：不读取远端，用本机过滤结果覆盖远端文件。适合修复损坏的远端副本。
- **仅下载**：读取远端，同名一律用远端值覆盖本机；不上传。本机独有的 Cookie 不会被删除。

## Payload

明文 payload（仅在关闭加密时出现）：

```json
{
  "format": "cookiebridge",
  "version": 1,
  "createdAt": "2026-12-19T10:00:00.000Z",
  "capturedAt": 1766138400000,
  "device": { "id": "uuid", "name": "Edge · Windows", "browser": "Edge · Windows" },
  "source": "sync",
  "cookies": [
    {
      "name": "session",
      "value": "…",
      "domain": ".example.com",
      "path": "/",
      "secure": true,
      "httpOnly": true,
      "hostOnly": false,
      "sameSite": "lax",
      "session": false,
      "expirationDate": 1766142000
    }
  ]
}
```

加密信封：

```json
{
  "format": "cookiebridge-encrypted",
  "version": 1,
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 310000 },
  "cipher": { "name": "AES-GCM", "tagLength": 128 },
  "salt": "base64",
  "iv": "base64",
  "data": "base64",
  "createdAt": "…"
}
```

解密时校验 KDF 迭代次数（10,000–1,000,000）、salt/iv/密文长度，避免恶意文件把浏览器拖死。
payload 限制 24 MB、50,000 条 Cookie。

## 冲突策略

| 值 | 判定 |
| --- | --- |
| `remote` | 远端覆盖本机 |
| `local` | 保留本机 |
| `expiry` | `expirationDate` 更大者胜；相同保留本机；会话 Cookie 视为 0 |

两端 Cookie 签名相同（值、secure、httpOnly、sameSite、有效期）时计入 `unchanged`，不重复写入。

## 存储

| key | 内容 |
| --- | --- |
| `cb_settings` | 设备 ID/名称、WebDAV 地址与凭据、同步口令、站点规则、同步策略、UI 设置 |
| `cb_meta` | 上次成功同步时间、上次结果、触发来源 |
| `cb_history` | 最近 60 条同步/导入记录（不含 Cookie 值） |

## 浏览器差异

| 项目 | Chromium | Firefox |
| --- | --- | --- |
| Manifest | MV3 + `background.service_worker` | MV3 + `background.scripts` |
| 后台加载 | `importScripts()` | manifest 按顺序加载经典脚本 |
| API | `chrome.*` 回调 | `browser.*` Promise |
| Cookie 额外字段 | `storeId`（不透传） | `firstPartyDomain`（仅在写入 Firefox 时传递） |
| 安装包 | ZIP（加载已解压） | XPI（AMO unlisted 签名；签名前仅临时载入） |

`api.js` 只用一份调用面，页面与后台共享。`service-worker.js` 在 Firefox 中检测到
`importScripts` 不存在时会跳过加载，直接使用 manifest 已注入的依赖。

## 失败模型

所有后台错误都归一为 `{ code, message, detail? }`。页面通过 `CB.ERROR_MESSAGES` 显示中文，
历史记录保留错误码。主要错误码：

`transport_not_configured`、`passphrase_required`、`passphrase_too_short`、`auth_failed`、
`network_error`、`http_error`、`invalid_payload`、`decrypt_failed`、`busy`、
`no_remote_data`、`no_cookies`。

单个 Cookie 写入失败不会中断整批同步：失败的条数进入 `failed`，前 3 条错误信息进入结果，
整体标记为部分失败，其余成功写入的 Cookie 仍会上传。

## 性能

- 玻璃折射只用于按钮、标签栏、开关等小面积控件；大面板使用 CSS 分层玻璃，避免整页 WebGL 重绘。
- 所有液态玻璃实例共用一个 WebGL 上下文；空闲时不排帧。
- Cookie 写入串行调用，避免触发浏览器频率限制；历史等本地记录有上限。
