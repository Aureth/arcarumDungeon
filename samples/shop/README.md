# 商店样本（store.har）

从移动到商店格直到购买/离开的抓包解析。

## 时序

1. `POST move_node` → `node_type: 8`（商店）
2. `POST proceed_node_event` ×N
3. `GET /arcarum3/dungeon/content/shop_index` — 壳页 + `option`（货币、立绘、台词）
4. `GET /rest/.../dungeon_shop_lineup/1` — 导本 Tab
5. `GET /rest/.../dungeon_shop_lineup/2` — 道具 Tab
6. `POST purchase_dungeon_shop_item` — body `{ lineup_id, num }` → `{ before_coin, after_coin, is_all_purchased }`
7. 卷轴类会跟 `proceed_node_event_unlock_weapon` / `unlock_summon` 等
8. `POST finish_dungeon_shop` → `content/index` → `finish_node_event`

## 规范样本

| 文件 | 内容 |
|------|------|
| `canonical_shop_index_option.json` | shop_index 的 option 摘要 |
| `canonical_lineup_book.json` | Tab1 导本货架（进入时） |
| `canonical_lineup_item.json` | Tab2 道具货架（进入时） |
| `canonical_purchase.json` | 单次购买响应 |
| `canonical_lineup_*_after_buys.json` | 购买后库存（`stock_num:0` / `can_purchase:false`） |

编号 `01_…`～`26_…` 为 HAR 逐条抽出；解析逻辑见 `src/map/shopModel.js`。
