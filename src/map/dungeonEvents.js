/**
 * 地城移动 / 节点事件 API 解析与状态合并
 *
 * 来源：moveproceed.har（不刷新页面时的交互）
 *
 * 时序（典型）：
 * 1. POST /rest/arcarum3/dungeon/move_node
 *    — 「移走」：离开当前格，目标为请求 body.node_id
 * 2. POST /rest/arcarum3/dungeon/proceed_node_event（第一次）
 *    — 「移入」：进入目标格
 * 3. 之后若干 proceed_node_event / proceed_node_event_* / incident_choose / …
 *    — 触发该格事件（战斗、选项、解封装备等）
 * 4. POST /rest/arcarum3/dungeon/finish_node_event
 *    — 事件收尾；可能清除节点事件（is_delete_node）
 *
 * 这些响应用增量字段，不含完整 node_list，需合并进已有 content/index 的 dungeon。
 *
 * 地图变化（fkc-t.har 确认）：
 * - 路径名含 `spacebook` 的 `proceed_node_event_*` 与普通 proceed 一样归类为
 *   `proceed_node_event`，其 `action_scenario_list` **会改地图**，必须合并。
 * - `action_type === 7` + `delete_node_ids`：清除所列节点事件（假传送口、研究者等）
 * - `action_type === 11` + `node_id` + `special_incident_id`：改写该格特殊事件
 *   （浮空城定真口：留下的传送口被标成真口）
 */

/**
 * @typedef {object} MoveNodeRequest
 * @property {null|string} [special_token]
 * @property {number} node_id  目标节点 id（移入目标）
 */

/**
 * @typedef {object} MoveNodeResponse
 * @property {number} before_current_node_id  移动前当前位置
 * @property {number} after_current_node_id   移动后当前位置（= 目标）
 * @property {number} node_type              目标格当前事件类型
 * @property {number} dungeon_status         地城状态机枚举（含义待确认）
 * @property {object} [miasma_info]          瘴气 before/after/shrink_node_ids
 * @property {unknown[]} [action_scenario_list]
 * @property {unknown} [redirect_scene]
 * @property {number} total_turn             已消耗回合计数；UI 展示「第 total_turn+1 回合」
 * @property {object} [tutorial_info]
 */

/**
 * @typedef {object} ProceedNodeEventResponse
 * @property {number} node_type
 * @property {number} dungeon_status
 * @property {object} [miasma_info]
 * @property {unknown[]} [action_scenario_list]  含地图增量（尤其 spacebook 系列）
 * @property {number} total_turn
 * @property {object} [tutorial_info]
 */

/**
 * action_scenario_list 条目中与地图相关的字段（已确认子集）
 * @typedef {object} MapActionScenario
 * @property {number} [scenario_type]
 * @property {number} [action_type]  7=按 delete_node_ids 清事件；11=改写 special_incident_id；202=招募候选；300/301=编队回复/扣血（后两类由 partyModel 处理）
 * @property {number[]} [delete_node_ids]
 * @property {number} [node_id]
 * @property {number} [special_incident_id]
 */

/**
 * @typedef {object} FinishNodeEventResponse
 * @property {number} node_type              收尾后类型（常为 0）
 * @property {number} dungeon_status
 * @property {boolean} is_delete_node        是否清除该格事件展示
 * @property {boolean} is_visited_node       是否记为已访问
 * @property {object} [miasma_info]
 * @property {unknown[]} [special_incident_appearance_info]
 * @property {object} [hint]
 * @property {number} total_turn
 * @property {object} [tutorial_info]
 */

/** @typedef {'map_index'|'move_node'|'proceed_node_event'|'finish_node_event'|'incident_choose'|'shop_index'|'shop_lineup'|'shop_purchase'|'shop_finish'|'spacebook_status_list'|'party_status'|'other'} DungeonApiKind */

/**
 * UI 展示回合号：第 (total_turn + 1) 回合
 * @param {number | null | undefined} totalTurn
 */
export function displayTurnNumber(totalTurn) {
  const n = Number(totalTurn)
  return (Number.isFinite(n) ? n : 0) + 1
}

/**
 * @param {string} url
 * @returns {DungeonApiKind}
 */
export function classifyDungeonApiUrl(url) {
  let path = url
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      path = new URL(url).pathname
    }
  } catch {
    /* keep raw */
  }
  if (/\/arcarum3\/dungeon\/content\/index\//i.test(path)) return 'map_index'
  if (/\/arcarum3\/dungeon\/content\/shop_index\b/i.test(path)) return 'shop_index'
  if (/\/rest\/arcarum3\/dungeon\/dungeon_shop_lineup\//i.test(path)) {
    return 'shop_lineup'
  }
  if (/\/rest\/arcarum3\/dungeon\/purchase_dungeon_shop_item\b/i.test(path)) {
    return 'shop_purchase'
  }
  if (/\/rest\/arcarum3\/dungeon\/finish_dungeon_shop\b/i.test(path)) {
    return 'shop_finish'
  }
  if (/\/rest\/arcarum3\/dungeon\/move_node\b/i.test(path)) return 'move_node'
  if (/\/rest\/arcarum3\/dungeon\/finish_node_event\b/i.test(path)) {
    return 'finish_node_event'
  }
  if (/\/rest\/arcarum3\/dungeon\/incident_choose\b/i.test(path)) {
    return 'incident_choose'
  }
  if (/\/rest\/arcarum3\/dungeon\/spacebook_status_list\b/i.test(path)) {
    return 'spacebook_status_list'
  }
  if (/\/rest\/arcarum3\/dungeon\/party_status\b/i.test(path)) {
    return 'party_status'
  }
  if (/\/rest\/arcarum3\/dungeon\/proceed_node_event/i.test(path)) {
    return 'proceed_node_event'
  }
  return 'other'
}

/**
 * @param {unknown} value
 * @returns {Record<string, unknown> | null}
 */
function asObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return /** @type {Record<string, unknown>} */ (value)
}

/**
 * 浅拷贝 dungeon + node_list 元素，便于安全打补丁
 * @param {Record<string, unknown>} dungeon
 */
function cloneDungeon(dungeon) {
  const next = { ...dungeon }
  if (Array.isArray(dungeon.node_list)) {
    next.node_list = dungeon.node_list.map((n) =>
      n && typeof n === 'object' ? { .../** @type {object} */ (n) } : n,
    )
  }
  return next
}

/**
 * @param {Record<string, unknown>} dungeon
 * @param {number} nodeId
 */
function findNode(dungeon, nodeId) {
  const list = dungeon.node_list
  if (!Array.isArray(list)) return null
  return (
    list.find(
      (n) =>
        n &&
        typeof n === 'object' &&
        /** @type {{ node_id?: number }} */ (n).node_id === nodeId,
    ) ?? null
  )
}

/**
 * 清除节点上的事件展示（保留格子与邻接，等同空地）
 * @param {Record<string, unknown>} dungeon
 * @param {number} nodeId
 */
function clearNodeEvent(dungeon, nodeId) {
  const node = findNode(dungeon, nodeId)
  if (!node) return
  const n = /** @type {Record<string, unknown>} */ (node)
  n.node_type = 0
  n.special_incident_id = null
}

/**
 * 合并 action_scenario_list 中的地图增量。
 * 含 `spacebook` 的 proceed 变体同样携带这些字段（浮空城定真口等）。
 *
 * @param {Record<string, unknown>} dungeon
 * @param {Record<string, unknown>} event
 */
function applyActionScenarioList(dungeon, event) {
  const list = event.action_scenario_list
  if (!Array.isArray(list)) return

  for (const raw of list) {
    const sc = asObject(raw)
    if (!sc) continue
    const actionType = sc.action_type

    if (actionType === 7 && Array.isArray(sc.delete_node_ids)) {
      for (const id of sc.delete_node_ids) {
        if (typeof id === 'number') clearNodeEvent(dungeon, id)
      }
      continue
    }

    if (
      actionType === 11 &&
      typeof sc.node_id === 'number' &&
      typeof sc.special_incident_id === 'number'
    ) {
      const node = findNode(dungeon, sc.node_id)
      if (!node) continue
      const n = /** @type {Record<string, unknown>} */ (node)
      n.special_incident_id = sc.special_incident_id
      if (typeof n.node_type !== 'number' || n.node_type === 0) {
        n.node_type = 10
      }
    }
  }
}

/**
 * 将 move / proceed / finish 等增量响应合并进已有 dungeon（content/index 形状）
 *
 * @param {Record<string, unknown>} dungeon
 * @param {DungeonApiKind} kind
 * @param {Record<string, unknown>} event
 * @param {unknown} [requestData]  move_node 时可读 body.node_id
 * @returns {Record<string, unknown>}
 */
export function applyDungeonEvent(dungeon, kind, event, requestData) {
  const next = cloneDungeon(dungeon)

  if (typeof event.total_turn === 'number') {
    next.total_turn = event.total_turn
  }
  if (typeof event.possession_arcarum3_dungeon_point === 'number') {
    next.possession_arcarum3_dungeon_point =
      event.possession_arcarum3_dungeon_point
  }
  if (typeof event.dungeon_status === 'number') {
    next.dungeon_status = event.dungeon_status
  }
  if (event.miasma_info && typeof event.miasma_info === 'object') {
    const mi = /** @type {Record<string, unknown>} */ (event.miasma_info)
    const prev =
      next.miasma_info && typeof next.miasma_info === 'object'
        ? /** @type {Record<string, unknown>} */ (next.miasma_info)
        : {}
    if (mi.after != null || mi.before != null || Array.isArray(mi.shrink_node_ids)) {
      next.miasma_info = {
        ...prev,
        before: mi.before ?? prev.before,
        after: mi.after ?? prev.after,
        shrink_node_ids: Array.isArray(mi.shrink_node_ids)
          ? mi.shrink_node_ids
          : (prev.shrink_node_ids ?? []),
      }
    } else {
      // 扁平状态：视为最新 after
      next.miasma_info = {
        ...prev,
        after: mi,
        shrink_node_ids: prev.shrink_node_ids ?? [],
      }
    }
  }

  if (kind === 'move_node') {
    const afterId = event.after_current_node_id
    if (typeof afterId === 'number') {
      next.current_node_id = afterId
    } else {
      const req = asObject(requestData) ?? parseMaybeJson(requestData)
      if (req && typeof req.node_id === 'number') {
        next.current_node_id = req.node_id
      }
    }
    const node = findNode(next, /** @type {number} */ (next.current_node_id))
    if (node && typeof event.node_type === 'number') {
      /** @type {Record<string, unknown>} */ (node).node_type = event.node_type
    }
  }

  if (
    kind === 'proceed_node_event' ||
    kind === 'incident_choose'
  ) {
    const cur = next.current_node_id
    const node = typeof cur === 'number' ? findNode(next, cur) : null
    if (node && typeof event.node_type === 'number') {
      /** @type {Record<string, unknown>} */ (node).node_type = event.node_type
    }
  }

  if (kind === 'finish_node_event') {
    const cur = next.current_node_id
    const node = typeof cur === 'number' ? findNode(next, cur) : null
    if (node) {
      const n = /** @type {Record<string, unknown>} */ (node)
      if (event.is_visited_node) n.is_visited = true
      if (event.is_delete_node && typeof event.node_type === 'number') {
        n.node_type = event.node_type
      } else if (event.is_delete_node) {
        n.node_type = 0
      }
    }
  }

  // spacebook 等 proceed 变体与 move/incident 均可携带地图 scenario
  if (
    kind === 'move_node' ||
    kind === 'proceed_node_event' ||
    kind === 'incident_choose' ||
    kind === 'finish_node_event'
  ) {
    applyActionScenarioList(next, event)
  }

  return next
}

/**
 * @param {unknown} raw
 * @returns {Record<string, unknown> | null}
 */
function parseMaybeJson(raw) {
  if (raw == null) return null
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return /** @type {Record<string, unknown>} */ (raw)
  }
  if (typeof raw !== 'string') return null
  try {
    const v = JSON.parse(raw)
    return asObject(v)
  } catch {
    return null
  }
}

/**
 * 从已保存的 content/index 包中取出可写的 dungeon 引用路径并返回克隆后的整包
 * @param {unknown} savedPayload  content/index 整包或 { dungeon }
 * @param {(d: Record<string, unknown>) => Record<string, unknown>} patchFn
 * @returns {unknown | null}
 */
export function patchSavedMapPayload(savedPayload, patchFn) {
  const root = asObject(savedPayload)
  if (!root) return null

  if (root.option && typeof root.option === 'object') {
    const option = { .../** @type {Record<string, unknown>} */ (root.option) }
    const dungeon = asObject(option.dungeon)
    if (!dungeon) return null
    option.dungeon = patchFn(dungeon)
    return { ...root, option }
  }

  if (root.dungeon && typeof root.dungeon === 'object') {
    return {
      ...root,
      dungeon: patchFn(/** @type {Record<string, unknown>} */ (root.dungeon)),
    }
  }

  if (Array.isArray(root.node_list)) {
    return patchFn(root)
  }

  return null
}

/**
 * @param {unknown} har  Chrome HAR log 根对象（含 log.entries）
 * @returns {{ kind: DungeonApiKind, requestData: unknown, responseData: Record<string, unknown> }[]}
 */
export function extractDungeonRestStepsFromHar(har) {
  const root = asObject(har)
  const log = asObject(root?.log)
  const entries = Array.isArray(log?.entries) ? log.entries : []
  /** @type {{ kind: DungeonApiKind, requestData: unknown, responseData: Record<string, unknown> }[]} */
  const steps = []

  for (const entry of entries) {
    const e = asObject(entry)
    if (!e) continue
    const req = asObject(e.request)
    const url = String(req?.url || '')
    const kind = classifyDungeonApiUrl(url)
    if (
      kind !== 'move_node' &&
      kind !== 'proceed_node_event' &&
      kind !== 'finish_node_event' &&
      kind !== 'incident_choose'
    ) {
      continue
    }
    const responseData = readHarJsonBody(e.response, 'content')
    if (!responseData) continue
    const requestData =
      readHarJsonBody(req, 'postData') ?? req?.postData ?? null
    steps.push({ kind, requestData, responseData })
  }
  return steps
}

/**
 * 将 HAR 中的 move/proceed/finish 按顺序合并进 content/index 包
 * @param {unknown} basePayload
 * @param {unknown} har
 * @returns {{ payload: unknown, stepCount: number } | null}
 */
export function replayHarIntoPayload(basePayload, har) {
  const steps = extractDungeonRestStepsFromHar(har)
  if (!steps.length) return null
  let payload = basePayload
  for (const step of steps) {
    const next = patchSavedMapPayload(payload, (dungeon) =>
      applyDungeonEvent(dungeon, step.kind, step.responseData, step.requestData),
    )
    if (!next) return null
    payload = next
  }
  return { payload, stepCount: steps.length }
}

/**
 * @param {unknown} container  request 或 response
 * @param {'content'|'postData'} field
 * @returns {Record<string, unknown> | null}
 */
function readHarJsonBody(container, field) {
  const box = asObject(container)
  const part = asObject(box?.[field])
  if (!part) return null
  let text = part.text
  if (typeof text !== 'string' || !text) return null
  if (part.encoding === 'base64') {
    try {
      text = atob(text)
    } catch {
      return null
    }
  }
  return parseMaybeJson(text)
}
