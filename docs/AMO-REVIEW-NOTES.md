# AMO 审核备注（CookieBridge 1.0.1）

把下面这段英文贴到 AMO 的“Notes for reviewers / 给审核员的备注”输入框。字符数控制在 3000 以内。

```text
Reviewer notes — CookieBridge 1.0.1

CookieBridge is a local-first cookie synchronization extension. It has no developer
backend, accounts, analytics, advertising, or remote code. The only network destination
is the user's own WebDAV directory. Cookies are encrypted by default with AES-256-GCM
(PBKDF2-SHA256, 310,000 iterations); the passphrase never leaves the device.

Source and build:
- The XPI contains the complete readable source. No bundler, transpiler, minifier,
  obfuscator, eval(), or new Function() is used. There are no content scripts or remote
  scripts.
- Only the Firefox manifest overlay and a version string in pages/options.html are
  generated at build time; both are included and inspectable. A source archive with
  SOURCE-BUILD.md is supplied. From its root, `node scripts/build.mjs` reproduces the
  submitted XPI with Node.js 20+; no npm install or code transformation is needed.
- background/service-worker.js is loaded via background.scripts on Firefox, not as a
  Chrome service worker.

Third-party:
- glass/* is Qyin Liquid Glass 2.0.0 (MIT, Copyright (c) 2026 Qyin24), unmodified;
  headers, LICENSE, and THIRD_PARTY_NOTICES.md are included.

Permissions:
- cookies: read/write cookies (core function).
- storage: local settings, credentials, device ID, history.
- alarms: periodic auto-sync.
- <all_urls>: cookies are per-domain. No page content is read and there are no content
  scripts. No tabs permission; the active tab URL is only used for a popup hint where
  available.

Data collection:
- Firefox 140+ categories authenticationInfo, browsingActivity, websiteContent are
  declared because cookie names, values, and domains are sent to the user's WebDAV.
  Data is encrypted by default; the developer has no access.
- WebDAV credentials and the sync passphrase stay local and are not in the payload.
- No telemetry, analytics, or developer storage.

Testing:
- Installation makes no network request. The popup shows setup until WebDAV is
  configured.
- To test sync, configure any WebDAV directory and a passphrase of at least 8
  characters, then use "Test connection" and "Sync now"; the remote file is
  cookiebridge-sync.json.
- "Test connection" performs PROPFIND/MKCOL and writes then deletes a temporary
  .cookiebridge-write-test-* file.
- Disabling encryption shows an explicit plaintext warning. The extension does not
  delete browser cookies.

Privacy policy: https://cookiebridge.judekwong.com/privacy/ (also docs/PRIVACY.md).
```

## 中文要点（给提交者，不用贴给 AMO）

- 不要写“Android 已适配/已验证”——当前只是 manifest 声明 142+，没有 Android 实机验证。
- 不要写“没有收集任何数据”——Cookie 会传到用户自己的 WebDAV，所以数据类别是
  authenticationInfo / browsingActivity / websiteContent。
- 不要写“没有网络请求”——配置 WebDAV 后会请求用户的服务端；安装时不请求。
- 如果 AMO 要求源代码包，优先说明 XPI 内已经是未压缩的可读源码；必要时再单独提供
  `src/`、`scripts/`、`package.json` 的源码压缩包。
