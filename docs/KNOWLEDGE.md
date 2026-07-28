# 贤者肉鸽（arcarum3）知识库

> 汇总截至当前已确认的**玩法**与**数据解析**结论。  
> 代码权威落点：`src/map/nodeTypes.js`、`src/map/nodeDetail.js`、`src/map/mapModel.js`、`src/map/shopModel.js`、`src/map/spellbookModel.js`、`src/map/partyModel.js`、`src/map/dungeonEvents.js`、`src/path/search.js`、`src/path/weightedRoute.js`、`src/shared/messages.js`。  
> 样本：商店 `samples/shop/`（`store.har` 抽出）；导本转换 `samples/event-spellbook/`（`event.har`）；地图 content/index 全量样本**默认不在仓库**（本地预览可自备根目录 `day1.json` / `day2.json`）。  
> 导本分析库：`data/spellbooks.json` / `data/spellbooks.csv`（`npm run catalog:spellbook`）。
> 下文「day1 / day2」对比来自历史样本快照，用于阶段字段对照，不代表仓库现附文件。

---

## 1. 整体流程（玩法）

开局进入地城后的宏观循环（玩家描述，样本部分印证）：

1. **Day 阶段开局**：完整地图出现（样本 day1：`total_turn = 0`，几乎未访问）。
2. **缩圈（瘴气蔓延）**：节点 `is_shrinking` / `miasma_info` 相关（样本两份快照均处「未蔓延」间歇，字段见下）。
3. **Boss / 君临者出现**后可能再缩圈。
4. **打完该轮 Boss**：瘴气消退，**随机刷新部分新事件节点**（同 node_id 上 type/special 变化；节点集合 id 不变）。
5. **重复缩圈流程**。
6. **打完第二个 Boss** 结束。

「Day1 / Day2」是**人工样本命名**（历史快照对比见下），游戏 JSON **没有** `day` / `phase` / `stage` 字段。

---

## 2. 数据入口与监听

| 项目 | 结论 |
|------|------|
| 协议 | 游戏页 **HTTP AJAX（jQuery）**，不是 WebSocket |
| 监听 | MAIN `inject.js` → `ajaxSuccess` → content（经典脚本）→ background；扩展重载后可 `scripting` 重注 |
| 禁止 | `chrome.debugger`；扩展代发游戏请求；改游戏页可见 UI |
| 全量地图 | `GET/… /arcarum3/dungeon/content/index/0` → `option.dungeon` |
| 结算（失败/通关） | 地城已结束时 `content/index/0` 仅返回 `{ redirect: "#arcarum3/dungeon_result" }`；结算页 `GET …/dungeon/result/content/index` → `option.result_data`（见 `samples/failed/`）。扩展监听到 redirect 或 result 后**清空地图与商店**，等待下一局 `content/index/0`。 |
| 增量 | `/rest/arcarum3/dungeon/move_node`、`proceed_node_event*`（**含 `*spacebook*`，属地图变化**）、`finish_node_event`、`incident_choose` |
| 合并 | `applyDungeonEvent` 把增量合进已有 `dungeon`（无完整 `node_list`）；并吃 `action_scenario_list`：`action_type` 7=`delete_node_ids` 清事件、11=改写 `special_incident_id`（浮空城定真口） |
| 资源 | **优先本地 `assets/`**；`?assets=cdn` 才走 akamaized |

页面判定：URL 含 `arcarum3` 即可启用监听（建议 `#arcarum3` 上级页开启后再进地城）。面板「重新检查页面」会清空本局面图与商店后重开监听。

---

## 3. `option.dungeon` 关键字段

| 字段 | 含义 | 状态 |
|------|------|------|
| `node_list[]` | 地图节点 | 已用 |
| `current_node_id` | 当前位置 | 已用 |
| `total_turn` | 已消耗回合；UI 显示 **第 `total_turn + 1` 回合** | 已用 |
| `possession_arcarum3_dungeon_point` | 地城货币 | 已用 |
| `map_id` | 透传；**不是** `map_bg/{id}.jpg` 编号 | 背景暂固定 `map_bg/1.jpg` |
| `name` | 地图名 | 已用 |
| `dungeon_status` | 状态机枚举 | **待确认**（day1/day2 样本均为 `2`） |
| `miasma_info` | 瘴气 before/after + `shrink_node_ids` | 结构已知；与缩圈阶段对应关系待多样本 |
| `hint.text` | **阶段引导**文案（HTML），**不是**导本 | 与阶段相关，**尽量不解析文字** |
| `hint.target_node_types` | 当前引导目标节点类型 id 数组 | **阶段信号首选（非文案）** |
| `status` | **导本**持有列表（若有；含 `status_id` / `name` / `rarity` 等） | 样本 content/index 常缺此键；持有以 `spacebook_status_list` 为准，见 §6.3 |
| `is_shop_progress` | 商店进度相关？ | 待确认 |
| `day` | — | **JSON 中不存在**；预览用文件名注入 |

### day1 vs day2 样本差异（历史快照；无 day 字段）

| | day1 | day2 |
|--|------|------|
| `hint.target_node_types` | `[2,5,6]` 戦/事/箱 | `[8]` 店 |
| `total_turn` | `0` | `55` |
| `possession_…_point` | `0` | `890` |
| `miasma_info.after.is_miasmic` | `false` | `false` |
| `dungeon_status` | `2` | `2` |
| 节点 id 集合 | 153 个，两天相同 | 同 |
| 可见变化 | — | 大量已清除；空地→新特殊（如 si 10、14）；时停塔(9)已清 |

**阶段判定建议**：优先 `hint.target_node_types`；辅以 `total_turn` / 节点刷新启发式。不要依赖 `hint.text`。  
**导本**：见 §6.3（稀有度铜1/银2/金3）。勿把 `hint` 当导本。

### `miasma_info.after`（及 before）常见键

`is_miasmic`、`step`、`miasma_stop_countdown`、`level`、`status`（**瘴气状态**，与导本 `status` 不同）、`pattern_id`、`center_node_id`、坐标、`bgm` 等。  
节点级瘴气笼罩（已确认）：`is_shrinking === true` → `hasMiasma`（`isMiasmaCovered()`）。

---

## 4. 节点类型 `node_type`

| id | 名 | 中文 | clearsOnVisit | 备注 |
|----|----|------|---------------|------|
| 0 | 空地 | 空地 | 否 | |
| 1 | Boss | Boss | 是 | **关底 Boss**；寻路避开 |
| 2 | 戦闘 | 战斗 | 是 | 寻路高价值 |
| 3 | 強敵 | 强敌 | 是 | 精英怪；寻路避开 |
| 4 | 君臨者 | 君临者 | 是 | 精英怪 |
| 5 | イベント | 事件 | 是 | 寻路高价值；问号可掉火山监狱钥匙 |
| 6 | 宝箱 | 宝箱 | 是 | 寻路高价值 |
| 7 | 回復 | 回复 | 是 | |
| 8 | ショップ | 商店 | 否 | 可反复进；货不刷新；详情「未进入 / 未购列表」待货架数据 |
| 9 | 転移 | 传送 | 否 | 可选传到其他门；寻路传送暂计 0 步行 |
| 10 | 特殊 | 特殊 | 取决于选项 | 看 `special_incident_id`；是否清除由事件选项 / `is_delete_node` 决定 |
| 11 | 超強敵 | 超强敌 | 是 | 精英怪；是否清除由事件选项 / `is_delete_node` 决定 |

渲染：以当前 `node_type` 为准；标签用 `resolveNodeLabel`。`is_visited` **基本只影响底座**（空地/已清除时的已走底座等），**不影响寻路**；不得因 `is_visited` 隐藏仍有事件的非空 type（Boss 等可刷到已走过格）。

战斗档位：**Boss(1)=关底**（通关后当前阶段结束 → 进入下一阶段，或直接游戏结束）；**強敵(3) / 君臨者(4) / 超強敵(11)=地图精英**（非关底）。

---

## 5. 特殊事件 `special_incident_id`（type 10）

分组来源最初对齐 `node_icon_info.special_incident_ids`；玩法说明以确认内容为准。

| id | 名称 | 已确认玩法 | 备注 |
|----|------|------------|------|
| **1** | **邪教祖** | 随机刷出；特殊战斗；难度低、奖励高 | 已确认 |
| **2–3** | **狂信者** | 同上 | 同组多 id |
| 4 | **真浮空城** | 与浮空城研究者对话后转入此处，并获得导本 | 已确认 |
| 5–7 | 浮遊城への転移 | 未定真 `10_teleport`；研究者后假口消失、真口 `10_teleport_glow`；可选随机传到门 | 定真口：`proceed_node_event_*spacebook*` 的 `action_type` 7/11 |
| **8** | **浮遊城の研究者** | 图标 `10_research`；选导本后定真口 → 真浮空城(4) + 导本 | 已确认（fkc-t.har） |
| **9** | **时停塔** | 战斗不缩圈；普通×2+强敌×2 | 已确认 |
| **10** | **全队回复复活** | 回满血+全体复活；固定导本（暂记：全体技能 CD−1；开场回 10% 血） | 已确认 |
| **11** | **火山监狱** | 钥匙：问号或药师；通关：战斗；召唤/金色导本三选一 | 已确认 |
| 12–13 | （未归类） | — | |
| **14** | **金色导本战** | 强敌；金色导本三选一 | 已确认（day2 刷新出现） |
| **15** | **开场免疫导本** | 150 两随机 / 300 固定；开场两回合伤害·弱体·驱散无效 | 已确认 |
| **16** | **随机道具事件** | 可能得道具；无道具时有概率强敌 | 已确认 |
| **17** | **强敌三连战** | 强敌三连；固定导本（开场：敌全体伤+攻防/连击 DOWN、己方全体追击；回合末：己方回血、奥义+10%） | 已确认 |
| **18** | **强敌折扣店** | 强敌；通关货币 +300；战后 75 折商店 | 已确认 |

文案维护：`SPECIAL_INCIDENT_META` + `SPECIAL_GROUP_LORE` / `SPECIAL_INCIDENT_LORE`（`nodeDetail.js`）。  
type 10 子类图标命名：`assets/node_icon/10_{suffix}.png`（已知：`teleport` / `teleport_glow` / `research` / `incident`）。

---

## 6. 寻路（预算收益）

模块：`src/path/search.js`（`findPath` / `findRoutes`）。

| 项 | 约定 |
|----|------|
| 输入 | 起点、`safeNodeIds`（外部算）、`maxSteps`（`0 ≤ x < 20`） |
| 目标 | 最大化途经 type **2/5/6** 个数（**起点不计分**；同一格回头再踩不加分） |
| 避开 | type **1/3** 硬禁止进入 |
| 步数 | **≤ x**；同分更短更好 |
| 路径 | **允许走回头路**（步行可复访）；0 步传送另防门间死循环 |
| 传送门 | 可选 0 步传到其他门 |
| 浮空城 | 可选 0 步落到某门；返回 `withoutSkyCastle` + `skyCastleBest[]` |
| 算法 | DFS + 乐观上界剪枝 |

### 6.1 面板路线规划（目标 + 途经）

模块：`src/path/weightedRoute.js`，面板接线 `src/panel/main.js`。

| 项 | 约定 |
|----|------|
| 流程 | 左键查看；右键设目标/途经；「微调」后左键相邻改道 |
| 预设 | `short` 最短；`reward` 偏好 2/5/6、软罚 1/3；`safe` 硬避 1/3 |
| 算法 | Dijkstra（进入节点计权）+ 途经分段拼接；**段间可复用节点**（死胡同折返） |
| 进度 | 路径含重复点时，当前位置按 `lastIndexOf` 匹配 |
| 高亮 | 路径蓝、目标粉、途经紫；微调时绿圈标相邻备选 |

### 6.2 商店（store.har）

模块：`src/map/shopModel.js`；监听 URL 见 `messages.js`（`shop_index` / `dungeon_shop_lineup` / `purchase` / `finish_dungeon_shop`）。

| 项 | 约定 |
|----|------|
| 进入 | `move_node` 到 type8 → `shop_index` + `lineup/1`（导本）+ `lineup/2`（道具） |
| 货架字段 | `lineup_id` / `item_type` / `price` / `stock_num` / `can_purchase`；导本另有 `name`+`status_id`，道具用 `item_name` |
| 库存/已购 | **`stock_num`**：`>0` 有货未购，`===0` 已购；`can_purchase` 仅表示当前能否买（如钱够），勿当已购 |
| 购买 | `POST purchase_dungeon_shop_item` `{lineup_id,num}` → 扣币；再拉 lineup，已购 `stock_num=0` |
| 离开 | `finish_dungeon_shop` → 回地图 `content/index` → `finish_node_event` |
| 面板 | 按 `current_node_id` 写入 `shopByNodeId`；节点详情显示未购清单 |

样本：`samples/shop/canonical_*.json`。

### 6.3 导本（spellbook / spacebook）

模块：`src/map/spellbookModel.js`；运行时目录 `chrome.storage.local.spellbookCatalog`（跨局）；本局持有 `spellbookOwned`（结算清空）。分析库：`data/spellbooks.json` + `.csv`（`npm run catalog:spellbook` 从 samples/HAR 重建）。

| 项 | 结论 |
|----|------|
| 来源 | 战斗/事件奖励、商店购买；事件可删、可随机转换；商店可买「导本效果削除」 |
| 稀有度 `rarity` | **1=铜、2=银、3=金**（已确认）；另见 **99**（诅咒类弱体，展示名待确认） |
| 模板键 | `status_id`（效果种类） |
| 持有实例 | `user_status_id`（选删/转换请求体用） |
| 常见字段 | `name`、`rarity`、`icon_category`、`icon_type`、`is_duplication_possible`、`target_type` / `target_param`；文案中 `@@` 为换行标记 |

**相关接口（event.har：删一本并随机换一本）**

| 接口 | 作用 |
|------|------|
| `GET …/spacebook_status_list` | 当前持有列表 `{ status_list: [...] }`（可带 `filter_type`） |
| `GET …/content/book_index` | 选本页壳，无导本数据 |
| `POST …/proceed_node_event_spacebook_status_change` | body `{ user_status_ids }`；响应 scenario 见下 |
| `POST …/proceed_node_event_spacebook_status_add` | body `{ status_ids }`（三选一确认；fkc-t） |

**`action_scenario_list.action_type`（导本，已确认子集）**

| type | 含义 |
|------|------|
| 400 | 获得（`status_list`） |
| 401 | 三选一候选（`status_list` + candidate_num） |
| 402 | 删除（`status_list`） |
| 407 | 打开选本 UI（`select_num_min/max`） |

监听：凡地城 AJAX 中出现导本行即写入目录；面板「导本」页展示本局持有 + 目录，可导出 JSON/CSV。  
**持有完整性**：局内多为增量（获得/删/转）；开局已有或漏监听时列表可能不全。完整列表依赖游戏内打开导本页触发 `spacebook_status_list`（面板提示已写；主动引导/同步逻辑待补）。

样本：`samples/event-spellbook/`、`samples/fkc-t/`（研究者三选一）、`samples/shop/`（货架）。

### 6.4 编队 `party_status`

模块：`src/map/partyModel.js`；存储 `chrome.storage.local.partyStatus`（本局；结算清空）。

| 项 | 结论 |
|----|------|
| 独立接口 | `GET /rest/arcarum3/dungeon/party_status`；响应为角色数组 |
| 触发场景 | 进入/刷新编队状态及换人后都会触发；监听方不区分原因，每次都按响应数组顺序整体覆盖 |
| 事件内嵌 | `incident_choose` / `proceed_node_event*` 等响应的 `action_scenario_list`：`action_type=300`=回复、`301`=扣血 |
| 事件字段 | `before_party_status`=生效前；`after_party_status`=生效后；扣血可带 `is_all_dead` |
| 合并规则 | 独立接口直接覆盖；事件采用最后一个 300/301 的 `after_party_status` 覆盖 |
| 招募事件 | `action_type=202` 可给出 `npc_list` 候选；后续响应的 `formation_voice` 文件名标识最终加入角色。部分事件没有候选列表，需直接按语音文件中的 `image_id` 追加待同步成员 |
| 招募显示 | 确认加入时先以 `image_id` 追加“HP 待同步”角色；下次完整 `party_status` 覆盖为真实顺序和 HP |
| 已用字段 | `hp`、`max_hp`、`is_pc`、`image_id`；`user_npc_id` / `attribute` 已建模待用 |
| 头像 | `is_pc=true`：`assets/img/sp/assets/leader/raid_normal/{image_id}.jpg`；否则为 `.../npc/raid_normal/{image_id}.jpg` |
| 战斗 HP | 被动监听 raid/multiraid 的行动结果；`heal/damage/loop_damage to=player` 与 `attack from=boss` 的 `pos/hp` 表示动作后的队员 HP |
| 战斗位置 | 优先用 `status.ability[*].pos/src` 对齐完整六人队伍；NPC 战斗头像可能省略皮肤后缀，按 10 位角色 id 匹配 |

面板「编队」Tab：展示角色头像、位置、`当前HP / 最大HP` 与百分比（低血量提示）。

样本：`samples/fkc-t/03_…party_status.json`、`samples/event-spellbook/07_…`。

---

## 7. UI / 工程约定

- 面板：地图 + 攻略进度（日程/货币/瘴气）+ 节点详情（可读说明；`?debug=1` 才出原始字段）；弹窗名「贤者肉鸽助手」。
- 导本 Tab：本局持有 + 跨局目录；可导出 JSON/CSV；空目录时用包内种子。
- 预览：可选根目录 `day1.json` / `day2.json`（仓库不附带）；有文件时默认 Day2，并用文件名注入 `dungeon.day`。
- 布局：标题+Tab+地图锁视口高度，右侧栏内滚动。
- 商店详情：无货架数据时显示「本商店未进入」；进入商店后监听 lineup，展示未购（含价格）。
- 打包：`npm run pack` → 仅 runtime（manifest / icons / assets / src）。

---

## 8. 待确认清单

1. `dungeon_status` 枚举含义。  
2. 缩圈中 `miasma_info` 多样本（阶段与 `after`/`shrink_node_ids` 对应关系）。  
3. 正式「第几天」是否存在别的接口字段（当前无）。  
4. ~~商店货架 / 已购状态的请求与字段。~~ → 见 §6.2 / `store.har` / `src/map/shopModel.js`。  
5. id 10 导本原文与完整奖励结构。  
6. 12/13 玩法；真浮空城导本效果原文；邪教祖/狂信者奖励与刷出条件细节。  
7. 传送是否应计 1 步。  
8. `map_id` 真实用途。

---

## 9. 相关文件速查

| 路径 | 内容 |
|------|------|
| `day1.json` / `day2.json` | （可选）content/index 本地预览样本；**仓库默认不附带** |
| `store.har` | 商店进入～购买～离开（通常 gitignore） |
| `samples/shop/` | 商店 API 抽出样本 |
| `src/map/nodeTypes.js` | 类型与 special 元数据 |
| `src/map/nodeDetail.js` | 玩法说明文案 |
| `src/map/mapModel.js` | 地图模型、瘴气、货币 |
| `src/map/shopModel.js` | 商店货架解析 |
| `src/map/spellbookModel.js` | 导本解析 / 目录合并 / CSV |
| `src/map/partyModel.js` | party_status 解析与角色头像 URL |
| `data/spellbooks.json` | 导本对照库（分析用） |
| `src/map/dungeonEvents.js` | 增量合并、回合展示 |
| `src/path/search.js` | 预算收益寻路 |
| `src/path/weightedRoute.js` | 目标/途经加权寻路 |
| `src/shared/messages.js` | URL / 消息协议 |
| `CLAUDE.md` | 产品硬边界与开发约定 |
