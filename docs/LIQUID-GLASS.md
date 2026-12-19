# 液态玻璃实现说明

## 范围

平台：WebExtension 页面（Popup / Options）。  
使用随 Skill 提供的 **Qyin Liquid Glass 2.0.0** Web 实现（MIT），文件位于 `src/glass/`，
文件头的版权与许可声明保留。未使用 WPF 实现。

## 组成

| 层 | 实现 |
| --- | --- |
| 背景 | `pages/ui.js` 在 `#aurora` canvas 上绘制深/浅两套极光、桥形弧线、噪点与暗角 |
| 按钮 / 标签栏 / 开关 | Qyin 组件；`backdrop` 指向极光 canvas，WebGL 做真实折射 |
| 大面板 / 快捷卡片 | 项目自定义 `.glass-panel` / `.quick-card`：半透明渐变 + `backdrop-filter` + 渐变描边 + 高光 |
| 手感 | Qyin 内置欠阻尼弹簧；按压形变、拖动、回弹 |
| 主题 | `theme.js` 在首帧前读设置并写 `data-theme`，避免闪烁 |

## 为什么大面板不用 Qyin

Qyin 的 `button` / `tabs` / `switch` 组件面向小面积高频控件。同步卡片、设置列表面积大，
每个都做 WebGL 折射会显著增加合成开销，也会让文字对比不稳定。因此：

- **小面积控件**保留真实折射和弹性；
- **大面积容器**用 CSS 分层玻璃，采样同一张极光画布，视觉语言一致；
- 页面只有一个 WebGL 上下文，空闲不排帧。

## 配置记录

```json
{
  "schema": 1,
  "runtime": "2.0.0",
  "platform": "web",
  "mode": "adaptive",
  "settings": {
    "reflection": "soft",
    "appearance": "persistent",
    "quality": "auto",
    "theme": "auto",
    "reduceMotion": false,
    "backdrop": "#aurora"
  },
  "bindings": [
    { "id": "popup.sync", "component": "button", "options": {} },
    { "id": "popup.settings", "component": "button", "options": {} },
    { "id": "popup.siteToggle", "component": "switch", "options": {} },
    { "id": "options.tabs", "component": "tabs", "options": { "keyboard": true } },
    { "id": "options.switches", "component": "switch", "options": {} }
  ]
}
```

用户可在设置 → 外观与数据里切换三种反光：

| 选项 | Qyin `reflection` | 观感 |
| --- | --- | --- |
| 自然融合 | `soft` | 常驻柔和玻璃，默认 |
| 低调微光 | `subtle` | 亮边更克制 |
| 晶莹通透 | `crystal` | 强方向高光与边沿色散 |

## 背景与折射

`ui.drawAurora()` 以 DPR ≤ 2 绘制：

- 深色：深海军蓝底，青绿/蓝/紫三团极光，桥形弧线与水平桥面；
- 浅色：雾蓝底，低饱和青绿/蓝/紫；
- 96×96 噪点以 overlay 混合，抑制大面积渐变条带；
- 暗角把注意力收回到内容。

Qyin 的 `optics.js` 通过 `backdrop` 读取同一张 canvas。由于 canvas 是扩展自绘、同源，
不会污染画布，能走完整折射路径。窗口 resize 后重绘并 `glass.refresh()`。

## 回退

| 情况 | 行为 |
| --- | --- |
| 无 WebGL / 上下文丢失 / 着色器失败 | Qyin 自动使用 `.qg-lens:not(.qg-rendered)` 的 CSS 分层外观 |
| 强制色模式 | 隐藏 canvas，保留描边与原生控件 |
| 减少动态效果 | 系统 `prefers-reduced-motion` 或设置项都关闭位移/追光，保留选中态与颜色 |

页面上的说明明确写出：关闭 WebGL 时会退化为 CSS 分层外观，控件仍可正常使用。

## 无障碍

- 原生 `button` / `input[type=checkbox]` 保留，玻璃层 `aria-hidden`、`pointer-events:none`。
- 标签栏支持方向键、Home/End；开关支持 Space/Enter。
- 焦点框使用 `--qg-accent` 与 2px outline；强制色模式不依赖 canvas 表达状态。
- 导入/重置使用原生 `<dialog>`，焦点陷阱与 Escape 关闭由浏览器提供。
- 深浅主题的文字对比色单独调整；浅色主题的强调色使用更深的青绿，避免小字号对比不足。

## 验收记录

- Edge 159 headless，真实加载扩展：Popup 6 个 lens 全部 `qg-rendered`。
- 导入弹窗打开后，弹窗内按钮从隐藏状态补渲染成功。
- 极光 canvas 采样 64 种颜色，确认不是纯色。
- 深/浅主题切换后 `data-theme`、canvas、玻璃配置同步。
- 无控制台 error / pageerror。
- 本扩展的背景是固定极光画布，不提供背景切换演示面板；按深/浅两套背景验证。
  纯黑、纯灰、复杂照片背景的演示面板不属于交付物。
- 未做 Firefox 运行时、读屏器、高 DPI 与强制色模式实测，详见 `TESTING.md`。
