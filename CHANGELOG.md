# Changelog

## 1.0.1 — 2026-12-19

- 新增局域网 / 公网双 WebDAV 地址，自动模式局域网优先、失败回退公网。
- 新增本地零依赖 WebDAV 中继服务与 Cloudflare Tunnel 配置。
- 设置页支持单独测试每个端点；同步结果记录实际使用的端点。
- 兼容 1.0.0 设置：原 WebDAV 地址作为公网地址，自动迁移。

## 1.0.0 — 2026-12-19

首个稳定版本。

- Chrome / Edge（Chromium MV3）与 Firefox（MV3 event page）双包。
- Firefox 最低版本调整为 140（桌面）/ 142（Android），声明 AMO 数据收集类别，并加入
  AMO unlisted 签名脚本。
- WebDAV 同步：双向合并、仅上传、仅下载。
- AES-256-GCM + PBKDF2-SHA256 端到端加密；口令只存本机。
- 站点白名单/黑名单；合并时保留远端规则外 Cookie。
- 自动同步闹钟、同步历史、导入导出、站点快捷开关。
- 液态玻璃界面：Qyin Liquid Glass 2.0.0 按钮/标签栏/开关，自绘极光折射背景，玻璃面板，
  深浅主题，减少动态效果。
