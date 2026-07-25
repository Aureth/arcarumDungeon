# 导本转换事件样本（event.har）

普通事件节点：选择「触碰谜之花」→ 删除一本导本并随机换成另一本。

## 时序

1. `move_node` → 事件格（node_type=5）
2. `proceed_node_event` ×2 — 文案 + 选项（`choice_id` 10310101 = 转换）
3. `incident_choose` `{ choice_id }` — `action_type` 407 打开选本 UI
4. `GET content/book_index` — 选本页壳（无 status 数据）
5. `GET spacebook_status_list` — 当前持有（含 `user_status_id`）
6. `POST proceed_node_event_spacebook_status_change` `{ user_status_ids }`  
   - `action_type` **402** + `status_list` = 删除  
   - `action_type` **400** + `status_list` = 获得（随机新本）
7. `finish_node_event`

详见 `docs/KNOWLEDGE.md` §导本。
