# Arcarum Dungeon（贤者肉鸽助手）

Chrome 扩展（Manifest V3）：辅助碧蓝幻想「贤者肉鸽」（arcarum3）的地图展示与路线规划。

## 硬边界（仓库行为）

本插件**只做两件事**：被动监听、在扩展自有弹窗里展示内容。

1. **不改游戏页可见界面**  
   不在游戏页叠 UI、不改样式/文案/结构。允许且仅允许注入一段 **MAIN world** 脚本，用 jQuery `ajaxSuccess` 只读监听（与 [Chrome-Extension-Tarou](https://github.com/Aureth/Chrome-Extension-Tarou) 同方案）。

2. **不向游戏发送业务请求**  
   不代打、不自动点击、不代发战斗/移动等接口；只读取游戏页**自己已经发出**的 AJAX 响应 JSON。  
   面板展示用地图图标/背景允许直链 `*.akamaized.net`（与 Tarou 同方案）。

3. **展示只在扩展弹窗**  
   地图 UI 只出现在扩展自己打开的弹窗（`src/panel`，标题「贤者肉鸽助手」）。

4. **监听时机**  
   仅在你**主动点击扩展图标**，且当前已位于 `arcarum3`（建议进地城前开启）时，才启用 ajax 监听；不在该页则只提示进入。点「停止监听」可关闭转发；点「重新检查页面」会**清空已有地图**并重新启用监听。

若某次更新违背以上边界，应视为缺陷，而不是预期功能。

## 使用免责声明

本扩展为**非官方、爱好者向**工具，与 Cygames / 碧蓝幻想官方无关。

- 仅辅助查看已捕获的地城地图与路线建议，**不保证**数据完整、解析正确或路线最优。
- 使用本扩展的风险由使用者自行承担；因账号、处罚、数据丢失等产生的后果，作者不承担责任。
- 请遵守游戏用户协议与当地法律；勿将本工具用于作弊、代打或任何破坏公平的行为。
- 路线与节点说明仅供参考，请以游戏内实际表现为准。

## 何时监听、从哪拿初始地图

| 项目 | 说明 |
|------|------|
| 方案 | 页面注入 `inject.js` → jQuery `ajaxSuccess` → content → background |
| 触发 | **用户主动点击扩展图标**后才启用监听 |
| 页面 | 地址需包含 `arcarum3`，例如 [贤者肉鸽](https://game.granbluefantasy.jp/#arcarum3)（可先于地城开启） |
| 初始地图接口 | [`/arcarum3/dungeon/content/index/0`](https://game.granbluefantasy.jp/arcarum3/dungeon/content/index/0) 的 JSON（`option.dungeon`） |

点击扩展图标时的提示逻辑：

1. **不在** `arcarum3` → 告知需先进入，**不**开启监听  
2. **已在** `arcarum3`（含地城）→ 注入/启用监听；已在地城可刷新以触发 `content/index/0`，在上级页则进入地城即可捕获  

「重新检查页面」：清空本局面板地图与商店 → 再跑一遍上述判定与启用监听。

## 安装说明

### 从仓库根目录安装（开发 / 调试）

1. 打开 Chrome → `chrome://extensions`
2. 打开右上角「开发者模式」
3. 「加载已解压的扩展程序」→ 选择**本仓库根目录**（须含 `manifest.json`）
4. 确认扩展已启用；改 `manifest.json` / `content` 后需在该页点「重新加载」

### 从打包 zip 安装

1. 仓库内执行 `npm run pack`，得到 `dist/arcarum-dungeon-v*.zip`
2. 将 zip **解压到任意文件夹**（不要直接拖 zip 进扩展页）
3. `chrome://extensions` → 开发者模式 →「加载已解压的扩展程序」→ 选解压后的文件夹（含 `manifest.json`）

### 首次使用

1. 打开碧蓝幻想，进入贤者肉鸽（地址含 `arcarum3`，建议 `#arcarum3`）
2. **点击扩展图标**打开「贤者肉鸽助手」弹窗（此时才启用监听）
3. 进入地城；若已在地城则**刷新游戏页**，以拉取 `content/index/0`
4. 若地图仍是上一局：点「重新检查页面」后再进入/刷新
5. 之后在弹窗中查看地图与路线

## 目录

```
manifest.json
src/
  background/          # 开窗、存数据、接收 AJAX JSON、按需注入 content
  content/
    inject.js          # MAIN world：jQuery ajaxSuccess
    passive.js         # ISOLATED 经典脚本：注入 + 过滤转发
  panel/               # 扩展弹窗 UI
  map/                 # 地图渲染核心（默认本地 assets/）
  shared/
icons/                 # 扩展图标
assets/                # 地图美术（扩展包内同源；预览默认）
preview/               # 跳转到 panel?preview=1
samples/shop/          # 商店 API 样本
docs/KNOWLEDGE.md      # 玩法与字段知识库
scripts/pack-extension.mjs
```

## 地图核心（纯 JS）

`src/map` 根据 `option.dungeon.node_list` 渲染：

| 字段 | 用途 |
|------|------|
| `position_x` / `position_y` | 节点坐标 |
| `adjacent_node_ids` | 连线 |
| `node_type` | 事件类型与图标 |
| `is_shrinking` | 瘴气笼罩（miasma）；判断集中在 `isMiasmaCovered()` |

| `is_visited` | 部分类型访问后事件清除 |

本地预览（需静态服务器；复用 `src/panel`，**始终优先本地 `assets/`**）：

```text
http://127.0.0.1:<port>/preview/index.html
# 等价于
http://127.0.0.1:<port>/src/panel/index.html?preview=1
```

预览地图需自行在仓库根放置 `day1.json` / `day2.json`（**仓库默认不附带**）。仅调试 CDN 时加 `&assets=cdn`。服务器根目录必须是仓库根，否则 `../../assets` 会 404。

## 权限说明

| 权限 | 原因 |
|------|------|
| `storage` | 缓存最近一次地城 JSON、监听开关 |
| `tabs` / `windows` | 打开弹窗、向游戏页 content 发启用/停用消息 |
| `scripting` | 扩展重载后按需重注 content script |
| host：`*.granbluefantasy.jp` / `gbf.game.mbga.jp` | 限定游戏域名（content / inject） |
| host：`*.akamaized.net` | 可选：面板强制 CDN（`?assets=cdn`）时直链 |

## 开发约定

见 [CLAUDE.md](./CLAUDE.md)。玩法与解析结论见 [docs/KNOWLEDGE.md](./docs/KNOWLEDGE.md)。
