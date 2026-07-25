# failed.har 抽出

探索**失败/结算**时的 HAR。游戏业务请求仅 3 条（已滤静态资源）。

| # | 路径 | 要点 |
|---|------|------|
| 01 | `POST /rest/skyscope/complete_mission` | 无关结算，天空仪任务完成 |
| 02 | `GET /arcarum3/dungeon/content/index/0` | **无 dungeon**：`{ "redirect": "#arcarum3/dungeon_result" }` |
| 03 | `GET /arcarum3/dungeon/result/content/index` | 结算页；核心在 `option.result_data` |

精简样本：[`canonical_result_data.json`](./canonical_result_data.json)

## `result_data`（本局失败）

| 字段 | 值 / 含义 |
|------|-----------|
| `is_success` | `false` → 失败 |
| `dungeon_id` | `1` |
| `reward_list` | 仍有掉落（kind/id/num） |
| `blessing_upgrade_point_info` | before→after 祝福点 |
| `arcarum3_point_info` | before→after 贤者点 |
| `explore_level_info` | 探索经验/等级条（本局 +50 exp，等级未升） |

`option.display_list` 为账号物品大表，与单局结算无关，可忽略。

## 对扩展的影响

地城已结束时再请求 `content/index/0` 只会拿到 `redirect`，**没有** `option.dungeon`。  
扩展在 background 识别 `redirect` 或 `result/content/index` 后清空 `latestDungeonPayload` 与 `shopByNodeId`，面板提示等待下一局。
