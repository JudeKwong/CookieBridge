# CookieBridge 隐私政策

**生效日期：2026-12-19**  
**最后更新：2026-12-19**  
**适用版本：1.0.1**
**数据控制者：CookieBridge 项目（独立开发者）**

CookieBridge 是一个“本地优先”的浏览器扩展：它没有开发者账号系统，没有开发者服务器，
也不会把用户数据发送给开发者。它的唯一同步目的地是用户自己配置的 WebDAV 目录。

本政策说明 CookieBridge 处理哪些数据、为什么处理、如何处理，以及你可以如何控制这些数据。
本政策不适用于你选择的 WebDAV 服务商、浏览器厂商或 AMO 的独立隐私做法。

## 1. 一句话摘要

- 不收集开发者遥测、广告标识或使用统计。
- 没有 CookieBridge 账号，没有开发者中继服务器。
- Cookie 默认在本机用 AES-256-GCM 加密后，写入**你自己**的 WebDAV。
- WebDAV 密码、同步口令和设置只保存在本机扩展存储中。
- 唯一离开设备的数据是同步 payload，目的地是你配置的 WebDAV。

## 2. 处理哪些数据

### 2.1 同步 payload（会传输到你配置的 WebDAV）

当你触发同步或导出时，扩展会处理符合站点规则的 Cookie：

| 数据 | 示例 | 用途 |
| --- | --- | --- |
| Cookie 名称与值 | `session=...` | 在另一台浏览器恢复登录/会话状态 |
| Cookie 域名与路径 | `.example.com`、`/` | 正确写回对应站点 |
| Cookie 属性 | `secure`、`httpOnly`、`hostOnly`、`sameSite`、过期时间、会话标记 | 尽量保持原 Cookie 行为 |
| Firefox `firstPartyDomain`（如 API 返回） | `example.com` | Firefox 分区场景下的写回 |
| 设备信息 | 随机设备 ID、设备名称（如“Edge · Windows”）、浏览器标识 | 标记同步来源、显示来源信息 |
| 同步元数据 | 创建时间、捕获时间、来源类型 | 冲突处理与导入预览 |

Cookie 值可能包含登录会话、访问令牌、用户标识、偏好设置或其他网站数据。请只在你信任的
站点上使用同步，并使用强同步口令。

**默认加密**：上述 payload 先用 PBKDF2-SHA256（310,000 次迭代）派生密钥，再用
AES-256-GCM 加密，之后才写入 WebDAV。WebDAV 服务商通常只能看到文件大小、访问时间和你的 IP。

如果你在设置中关闭加密，payload 会以明文写入 WebDAV。扩展会在界面上明确警告；
此时 WebDAV 服务商和任何拿到该文件的人都能读取全部 Cookie。

### 2.2 仅保存在本机的数据

以下数据保存在浏览器扩展存储 `storage.local` 中，不会进入同步 payload：

| 数据 | 用途 |
| --- | --- |
| WebDAV 目录地址、用户名、密码/应用密码 | 连接你指定的 WebDAV |
| 同步口令 | 在本机派生 AES-256-GCM 密钥 |
| 设备 ID 与设备名称 | 标记本机；设备名称会随 payload 传输 |
| 站点白名单/黑名单、同步方向、冲突策略、自动同步间隔 | 执行同步规则 |
| 主题、反光强度、减少动态效果 | 界面显示 |
| 最近 60 条同步/导入历史、上次同步结果 | 展示状态与排错；不包含 Cookie 值 |

WebDAV 密码与同步口令以明文形式保存在扩展存储中。扩展不会把它们写入同步文件，也不会
发送给开发者；但如果攻击者能读取你的浏览器配置文件，就可能拿到它们。建议使用独立的
WebDAV 应用密码，并保持系统账户安全。

### 2.3 不收集的数据

CookieBridge 不读取或收集：

- 浏览器历史记录（不使用 `history` API）
- 网页正文、表单内容、键盘或鼠标输入（不注册 content script）
- 通讯录、日历、位置、健康、支付卡等系统数据
- 广告标识、分析事件、崩溃遥测
- 你在其他扩展或浏览器中的账号密码

**注意**：Cookie 的域名会随同步 payload 传输，因此从数据分类上属于“浏览活动”；
Cookie 本身属于“网站内容”。扩展不会为了分析目的单独收集这些信息。

## 3. 数据用途

CookieBridge 只将上述数据用于：

1. 在你配置的浏览器之间同步 Cookie 和登录状态；
2. 按站点规则过滤、按冲突策略合并；
3. 在界面上显示可同步数量、当前站点状态、上次同步结果；
4. 生成加密备份文件，供你手动导入/导出；
5. 排查同步失败（本地历史记录）。

不用于广告、画像、信用评估、出售或任何与同步无关的用途。

## 4. 数据如何传输和存储

### 4.1 传输

- 扩展自身只主动连接你填写的 WebDAV 地址。
- 不经过 CookieBridge 开发者服务器，也没有第三方中继。
- 建议使用 HTTPS WebDAV；使用 HTTP 时，网络中间人可能看到连接元数据或明文 payload
  （如果关闭了加密）。
- 浏览器/AMO 的安装、更新与签名验证由浏览器和 Mozilla 平台处理，不属于扩展自身的数据传输。

### 4.2 远端存储

- 远端只写入一个文件：`cookiebridge-sync.json`（加密信封或明文 payload）。
- 文件位于你指定的 WebDAV 目录；该目录的访问控制、备份、日志和保留策略由你和服务商决定。
- WebDAV 服务商可能记录你的 IP、访问时间、文件大小和账号信息；这些属于服务商的隐私政策范围。
- 如果你使用 Cloudflare Tunnel，Cloudflare 作为传输层会看到请求元数据和 WebDAV
  Basic Auth 头；Cookie payload 仍然由扩展端到端加密。请为 WebDAV 使用独立的应用密码。

### 4.3 本地存储与保留

- 本地设置、凭据、历史和元数据保留到你重置设置或卸载扩展。
- 同步历史最多保留 60 条，超出后自动删除最旧记录。
- 远端文件保留到你主动删除；CookieBridge 不会自动删除远端文件。
- 扩展不会删除本机浏览器 Cookie；同步只新增或覆盖同名 Cookie。

## 5. 共享、出售与披露

CookieBridge 不向开发者、广告商、数据经纪商或分析服务出售、出租或共享你的数据。

唯一的数据接收方是你自己配置的 WebDAV 服务商。该服务商是独立的数据处理者/存储者，
其隐私政策、日志策略和跨境传输规则由你自行评估。

除非法律要求，开发者没有能力访问你的 Cookie、WebDAV 凭据或同步文件——因为开发者
没有保存这些数据的服务器或账号系统。

## 6. 安全措施与限制

### 6.1 已采取的措施

- 默认 AES-256-GCM 认证加密，PBKDF2-SHA256 310,000 次迭代；
- 每次加密使用随机 salt 与 IV；
- 解密时校验 KDF 参数、salt/IV/密文长度和认证标签；
- 导入时校验 payload 格式、Cookie 数量与字段长度；
- 站点规则允许用户缩小同步范围；
- 不加载远程脚本、远程字体或 CDN 资源。

### 6.2 无法保证的部分

- 本机被入侵、浏览器配置文件被读取时，WebDAV 密码与同步口令可能泄露；
- 弱口令可能被离线暴力破解；
- WebDAV 服务商可能被入侵或主动记录数据；
- 关闭加密后，数据以明文传输/存储；
- 远端文件被有权限的人替换时，解密后的 Cookie 可能被写入本机；
- 浏览器、操作系统或第三方扩展的漏洞不在 CookieBridge 控制范围内。

## 7. 你的选择与权利

你可以在扩展设置中：

- 只同步白名单域名，或排除指定域名；
- 关闭“包含会话 Cookie”；
- 开启/关闭端到端加密，并修改同步口令；
- 选择双向合并、仅上传或仅下载；
- 导出备份（默认加密）、导入备份；
- 查看并清空同步历史；
- 重置全部设置（不会删除浏览器 Cookie）；
- 卸载扩展（会清除扩展本地存储）。

由于开发者不保存你的数据，开发者无法代你访问、导出或删除 Cookie/WebDAV 文件。
你需要在本机扩展设置和 WebDAV 服务商处完成这些操作。

如果你是欧盟/英国/加州居民，上述控制手段即为你对相关数据的主要访问、更正和删除方式；
如需就本政策联系开发者，请使用第 11 节的方式。

## 8. 权限说明

| 权限 | 用途 |
| --- | --- |
| `cookies` | 读取并按同步结果写入 Cookie |
| `storage` | 保存设置、凭据、历史、设备标识 |
| `alarms` | 定时自动同步 |
| `<all_urls>` | Cookie 按域名分布，扩展必须能读写任意站点；不读取网页正文 |

扩展没有申请 `tabs` 权限；读取标签页 URL 依赖主机权限，仅用于弹窗显示“当前站点”和
站点规则辅助，不会上传浏览历史。

在 Firefox Android 上，标签页 URL 可能因平台权限限制无法读取，此时“当前站点”辅助
功能会降级；这不会影响 Cookie 同步的核心功能。

## 9. Firefox 数据收集声明

Firefox 140+ 安装时会展示扩展声明的数据传输类别。CookieBridge 声明：

- `authenticationInfo`：Cookie 可能是登录会话或身份令牌；
- `browsingActivity`：Cookie 的域名会反映用户访问过哪些站点；
- `websiteContent`：Cookie 属于网站存储的嵌入数据。

这些类别描述的是同步 payload 中可能包含的数据，不代表开发者收集数据。数据只发往
用户配置的 WebDAV，默认加密。

## 10. 儿童隐私

CookieBridge 不是面向儿童设计的服务，也不会有意收集儿童的个人信息。由于扩展没有
开发者账号系统，开发者不会主动获取任何用户的年龄或身份信息。

## 11. 政策变更与联系

### 11.1 变更

本政策可能随扩展功能更新而调整。更新时会更正顶部的“最后更新”日期和适用版本；
重大变更会通过扩展更新说明或 AMO 附加组件页面提示。

### 11.2 联系

- GitHub：<https://github.com/JudeKwong>
- AMO：扩展发布后，可通过附加组件详情页的“支持站点”入口联系

请勿在公开 Issue 中粘贴 WebDAV 密码、同步口令或真实 Cookie。

## English summary

CookieBridge is a local-first browser extension. It has no developer-operated backend,
accounts, analytics, advertising, or data sales. It reads cookies allowed by your site
rules and writes them, encrypted by default (AES-256-GCM, PBKDF2-SHA256), to the WebDAV
directory you configure. WebDAV credentials and the sync passphrase stay in local
extension storage and are not included in the sync payload. The only data sent off your
device is the sync payload, sent to your WebDAV provider. You can delete local data by
resetting the extension or uninstalling it, and delete remote data by removing the file in
WebDAV. Firefox installations display the data categories: authentication information,
browsing activity, and website content. This summary is for convenience; the Chinese text
above is the controlling version.
