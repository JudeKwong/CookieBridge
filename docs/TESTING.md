# 测试与验收

## 环境

- Windows（本机开发环境）
- Node.js 24.19.0
- Microsoft Edge 159.0.4402.55（headless，加载 `.build/chromium`）
- Playwright Core 1.66.1
- `web-ext` 10.10.0（lint / sign）

## 单元测试

```powershell
npm test
```

覆盖 23 个用例：

- 域名归一化、通配符、端口、IPv6、无效输入
- 白名单 / 黑名单 / 子域名匹配
- 分区 Cookie、过期 Cookie、会话 Cookie 过滤
- 三种冲突策略、并集、签名相同不重复写
- 合并上传时保留远端规则外 Cookie
- host-only / domain Cookie 写入参数、sameSite 映射、firstPartyDomain
- payload 生成与校验
- AES-GCM 加解密、错误口令、明文解析
- 设置归一化与安全边界
- WebDAV 文件 URL 构建
- 局域网 / 公网双端点顺序、模式与 1.0.0 设置迁移
- 本地 WebDAV 中继的认证、PROPFIND、PUT/GET/DELETE 与临时写测试
- 两个 manifest 的版本、图标、后台加载顺序、权限、CSP 安全、无 eval

## 浏览器端到端测试

```powershell
npm run test:e2e
```

`test:e2e` 会先自动构建，再在 `127.0.0.1` 启动一个带 Basic Auth 的模拟 WebDAV，并加载真实扩展：

1. 通过扩展页面写入 WebDAV 配置、口令、白名单。
2. 在测试站点写入会话 Cookie，并用 `cookies.set` 写入 HttpOnly Cookie。
3. 首次双向合并：建立远端副本；断言远端文件是加密信封且不含明文 Cookie 值。
4. 删除本机 Cookie，再次同步：断言两条 Cookie 均恢复。
5. 错误口令同步：断言 `decrypt_failed`。
6. 导出加密文件 → 删除 Cookie → 预览 → 导入 → 断言恢复。
7. 自动同步闹钟创建/清除。
8. 双端点：局域网可用/公网不可用断言走 `lan`；局域网不可用/公网可用断言回退 `public`。
9. 远端注入一条规则外 Cookie，合并后断言仍保留在远端、且没有写入本机。
10. 用 `cookies.set` 写入 `.example.com` 域 Cookie，断言 `hostOnly === false`。
11. 站点开关关闭/重新开启白名单，断言 `TOGGLE_SITE` 行为。
12. 打开导入弹窗，断言弹窗内玻璃按钮在显示后完成渲染。
13. 深色/浅色主题下截取 Popup 与设置页；断言无控制台错误、无未捕获异常、无横向溢出。

最近一次结果：

```
23 unit tests pass
domain cookie write ok
upload ok / download ok / wrong passphrase rejected
export ok / import ok / auto alarm create/clear ok
merge preserved remote-only cookie: 1
dual endpoint fallback ok: lan -> public
site switch toggled off/on
glass: 6 hosts, 6 lenses, 6 rendered
```

截图输出到 `docs/screenshots/`。

## Firefox 静态校验

```powershell
npm run build
npm run lint:firefox
```

最近一次结果：`errors: 0, warnings: 0, notices: 0`。

Firefox 签名流程（需要 AMO 账号凭证）：

```powershell
npm run build
npm run sign:firefox
```

签名脚本会验证 `.build/firefox` 的版本、add-on ID 与 `data_collection_permissions`，
提交 AMO unlisted 签名，检查返回 XPI 的 `META-INF` 签名，再替换发布包并更新校验和。
1.0.1 已通过 AMO API 提交 listed 审核（开发者版本 6924140，提交时间 2026-12-25），
当前等待 Mozilla 审核，签名 XPI 尚未生成；流程见
[AMO-SIGNING.md](AMO-SIGNING.md)。

## 界面验收

| 项 | 结果 |
| --- | --- |
| Popup 尺寸 | 400×580，内容全部在视口内，无横向溢出 |
| 设置页 1440×1000 | 无横向溢出；内容纵向滚动 |
| 玻璃控件 | Popup 6 个 lens 全部渲染；设置页可见控件全部渲染 |
| 弹窗内的玻璃 | 打开导入弹窗后 3 个按钮补渲染成功 |
| 背景采样 | 极光画布 64 种采样颜色，不是纯色 |
| 深/浅主题 | 均生成截图，切换后 `data-theme` 与画布同步 |
| 控制台 | 无 error、无 pageerror |
| 减少动态效果 | 配置传入 Qyin `reduceMotion`，CSS 同步禁用位移动画；未做读屏器实测 |

## 未验证 / 限制

- **Firefox 运行时**：本机未安装 Firefox，只做了 `web-ext lint` 与代码路径审查。
- **Chrome 稳定版运行时**：Edge 159 已验证同一 MV3 包；Chrome 稳定版对本机
  `--load-extension` 有策略限制，未完成自动化加载。
- **真实 WebDAV 服务**：E2E 使用本地模拟服务（Basic Auth、PROPFIND/MKCOL/PUT/GET），
  未逐一登录 Nextcloud / 坚果云 / 群晖验证。
- **Safari**：不在 1.0.1 范围。
- **高 DPI、混合 DPI、读屏器、强制色模式**：未实测。
- **大量 Cookie**（数千条）下的写入耗时与 Service Worker 生命周期：未压测。

## 手工验收清单

在真实 WebDAV 上：

- [ ] 测试连接提示目录可读写
- [ ] 首次同步在远端生成加密文件
- [ ] 第二台浏览器用同一口令可解密并恢复登录
- [ ] 错误口令给出明确提示
- [ ] “仅上传”能修复损坏的远端文件
- [ ] 站点黑名单生效，且远端规则外 Cookie 不被删除
- [ ] 关闭加密时出现明文警告
- [ ] 自动同步闹钟按间隔触发
- [ ] 深/浅主题、减少动态效果、键盘 Tab 操作正常
