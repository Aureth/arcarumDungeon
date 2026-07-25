# CLAUDE.md

Chrome 扩展（Manifest V3），贤者肉鸽助手。原生 ES Module 直接加载（根目录 `manifest.json`）；**content script `passive.js` 为经典脚本**（勿用静态 `import`）。

玩法、字段语义、特殊事件、寻路规则等持续知识库：**[`docs/KNOWLEDGE.md`](docs/KNOWLEDGE.md)**（勿在本文件重复维护）。

## 产品边界（硬性）

本插件**只做两件事**：被动监听、在扩展自有弹窗展示内容。

1. **不改游戏页可见界面**  
   禁止在游戏页叠 UI、改样式/文案。  
   **允许例外**：向 MAIN world 注入 `src/content/inject.js`，仅挂 jQuery `ajaxSuccess` 只读回调（Tarou 同方案）。禁止 hook 之外的页面逻辑改写。
2. **严禁主动发游戏业务请求**  
   禁止扩展向游戏域名主动 `fetch`/XHR 业务 API；禁止代打/代点；只读取页面已发出的 AJAX 响应。  
   **允许例外**：面板 / 预览对 `*.akamaized.net` 的图片展示直链。禁止把该例外扩大到游戏 API。
3. **展示隔离**  
   UI 只在 `src/panel` 弹窗（标题「贤者肉鸽助手」）。
4. **监听时机**  
   用户点击扩展图标且位于 `arcarum3`（含地城子页）后才 `ENABLE_AJAX_LISTEN`；**不要**用 `chrome.debugger`。细节见知识库 §2。

## 网络监听（权威路径）

```
游戏 jQuery AJAX
  → inject.js (MAIN) ajaxSuccess
  → CustomEvent(extensionId)
  → content/passive.js (ISOLATED) 过滤地城相关 URL
  → background AJAX_CAPTURED
  → chrome.storage + panel 渲染
```

扩展重载后已打开标签页的 content 会失效；background 用 `chrome.scripting.executeScript` 按需重注 `passive.js`（需 `scripting` 权限）。`inject.js` 勿依赖 `document.currentScript`（动态 script 常为 null）。

增量合并入口：[`src/map/dungeonEvents.js`](src/map/dungeonEvents.js)。API 时序与字段见知识库。

## 地图资源

- 默认本地 `assets/`；面板优先 `chrome.runtime.getURL('assets')`
- CDN 仅显式：`createAssetResolver('cdn')` / `?assets=cdn`
- 扩展图标在 `icons/`（勿依赖游戏美术包）

## Commands

- 加载调试: `chrome://extensions` → 开发者模式 → 加载本仓库根目录（改 manifest / content 后需重新加载）
- 打包: `npm run pack` → `dist/arcarum-dungeon-v*.zip`（仅 `manifest.json` / `icons` / `assets` / `src`）
- 地图本地预览: 静态服务器打开 `preview/index.html`；需自备根目录 `day1.json` / `day2.json`（**默认不附带**）
- 语法检查（需 Node）: `npm run check:syntax`

## 架构边界

| 环境 | 职责 |
|------|------|
| `src/background/` | 开窗、storage、接收 AJAX JSON、按需注入 content |
| `src/content/inject.js` | MAIN world，仅 ajaxSuccess |
| `src/content/passive.js` | ISOLATED 经典脚本，注入与过滤转发 |
| `src/panel/` | 扩展弹窗；`chrome.storage.local` |
| `icons/` | 扩展图标 |
| `assets/` | 地图美术（预览默认；扩展包内同源） |

跨环境只通过 `chrome.runtime` / `chrome.tabs` 消息 + `chrome.storage`（`src/shared/messages.js`）。

## 代码规范

- Manifest V3；权限最小化，禁止 `<all_urls>`
- 禁止远程代码：`eval` / CDN `<script>`（inject 必须是扩展包内文件；图片 CDN 直链除外）
- content `run_at`: `document_end`；**content 勿用 `"type":"module"` / 静态 import**
- camelCase / PascalCase / UPPER_SNAKE_CASE；单引号；2 空格；分号；async/await；消息异步 `return true`
- `chrome.*`、消息协议、URL 假设写 JSDoc
- **数据模型（必建 + 必注）**：凡业务会读/写/合并/展示的游戏 JSON 字段，**必须**进入对应 `@typedef` / 模型属性，**不得**因语义未确认而省略或只在散落代码里裸读。每个字段旁写清注释：已确认的写含义与来源（对应游戏键）；未确认的标 `待确认` 或 `TODO(map):`（或同类前缀），禁止无注释透传。玩法结论同步写入 `docs/KNOWLEDGE.md`，勿只改代码注释。
- 调试用 `console.debug`
- TODO：`TODO(name): ...`

## 变更规则

- 改 `manifest.json` 后必须重新加载扩展
- 新增 `chrome.*` 前先补 `permissions`
- 消息字段变更同步收发两端
- 不要把 Debugger HTTP 抓包或代发游戏业务请求加回来

## Verification

1. 扩展能加载，service worker 无报错  
2. 地城页点图标启用监听并刷新后，弹窗能渲染 `content/index/0` 地图；Console 可见 `[arcarum] inject: ajaxSuccess hooked`  
3. 游戏页无扩展 UI；Network 无扩展发起的游戏业务 API；可选图片请求可来自 `*.akamaized.net`（`?assets=cdn`）
