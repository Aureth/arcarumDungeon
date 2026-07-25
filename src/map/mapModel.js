import {
  NODE_TYPE,
  getNodeTypeMeta,
  resolveNodeLabel,
} from './nodeTypes.js'

/**
 * @typedef {object} RawNode
 * @property {number} node_id
 * @property {number} position_x
 * @property {number} position_y
 * @property {number} node_type
 * @property {number[]} adjacent_node_ids
 * @property {boolean} is_shrinking  瘴气笼罩（已确认）
 * @property {boolean} is_visited
 * @property {boolean} [is_quest_check]
 * @property {number | null} [special_incident_id]
 */

/**
 * @typedef {object} MapNode
 * @property {number} id
 * @property {number} x
 * @property {number} y
 * @property {number} rawType
 * @property {number | null} specialIncidentId
 * @property {number[]} adjacentIds
 * @property {boolean} isShrinking  原始 is_shrinking
 * @property {boolean} hasMiasma    是否瘴气笼罩（= is_shrinking，已确认）
 * @property {boolean} isVisited
 * @property {boolean} isQuestCheck
 * @property {boolean} eventCleared  访问后事件已消失
 * @property {number} displayType    用于渲染的类型（清空后视为 EMPTY）
 * @property {string} label
 * @property {string} short
 * @property {string} color
 * @property {boolean} isCurrent
 */

/**
 * @typedef {object} MapEdge
 * @property {number} from
 * @property {number} to
 * @property {boolean} hasMiasma  两端任一按瘴气笼罩处理
 */

/**
 * 节点是否瘴气笼罩。已确认：`is_shrinking === true`。
 * 判断集中于此，渲染层请用 MapNode.hasMiasma。
 *
 * @param {{ is_shrinking?: boolean, isShrinking?: boolean }} node
 */
export function isMiasmaCovered(node) {
  return Boolean(node.is_shrinking ?? node.isShrinking)
}

/**
 * @typedef {object} DungeonMap
 * @property {string} name
 * @property {number | null} mapId  透传 dungeon.map_id；不是 map_bg 编号，含义待确认
 * @property {number | null} currentNodeId  当前所在节点（dungeon.current_node_id）
 * @property {number} totalTurn  已消耗回合 dungeon.total_turn；UI 用 displayTurnNumber → 第 totalTurn+1 回合
 * @property {number} [day]  攻略「第几天」；来源待确认，缺省按 1
 * @property {number} dungeonPoint  地城货币 possession_arcarum3_dungeon_point
 * @property {MiasmaStatus} miasma  瘴气概况（来自 miasma_info）
 * @property {MapNode[]} nodes
 * @property {MapEdge[]} edges
 * @property {{ minX: number, maxX: number, minY: number, maxY: number }} bounds
 */

/**
 * @typedef {object} MiasmaStatus
 * @property {boolean} active  is_miasmic
 * @property {number | null} level
 * @property {number | null} step
 * @property {number | null} stopCountdown  miasma_stop_countdown
 * @property {number | null} status
 * @property {number} coveredNodeCount  当前按瘴气笼罩计的节点数
 * @property {number[]} shrinkNodeIds  本轮收缩/蔓延相关节点（若有）
 */

/**
 * 判定访问后事件是否按「已清除」底图展示。
 *
 * 优先级：当前 `node_type` 为准。游戏清事件后通常把 type 置 0；
 * Boss 等可刷到曾走过的格子（`is_visited=true` 且 type≠0），必须仍显示事件。
 * 勿再用「is_visited + clearsOnVisit」隐藏非空 type。
 *
 * @param {RawNode} raw
 */
export function isEventCleared(raw) {
  if (raw.node_type !== NODE_TYPE.EMPTY) return false
  return Boolean(raw.is_visited)
}

/**
 * @param {RawNode} raw
 * @param {number | null | undefined} currentNodeId
 * @returns {MapNode}
 */
export function normalizeNode(raw, currentNodeId) {
  const cleared = isEventCleared(raw)
  const displayType = cleared ? NODE_TYPE.EMPTY : raw.node_type
  const meta = getNodeTypeMeta(displayType)
  const label = cleared
    ? `${getNodeTypeMeta(raw.node_type).name}（已清除）`
    : resolveNodeLabel(raw.node_type, raw.special_incident_id)
  const isShrinking = Boolean(raw.is_shrinking)

  return {
    id: raw.node_id,
    x: raw.position_x,
    y: raw.position_y,
    rawType: raw.node_type,
    specialIncidentId: raw.special_incident_id ?? null,
    adjacentIds: [...(raw.adjacent_node_ids ?? [])],
    isShrinking,
    hasMiasma: isMiasmaCovered(raw),
    isVisited: Boolean(raw.is_visited),
    isQuestCheck: Boolean(raw.is_quest_check),
    eventCleared: cleared,
    displayType,
    label,
    short: cleared ? '清' : meta.short,
    color: meta.color,
    isCurrent: currentNodeId != null && raw.node_id === currentNodeId,
  }
}

/**
 * 无向边去重：只保留 id 较小 → 较大
 * @param {MapNode[]} nodes
 * @returns {MapEdge[]}
 */
export function buildEdges(nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const seen = new Set()
  /** @type {MapEdge[]} */
  const edges = []

  for (const node of nodes) {
    for (const adj of node.adjacentIds) {
      const a = Math.min(node.id, adj)
      const b = Math.max(node.id, adj)
      const key = `${a}-${b}`
      if (seen.has(key)) continue
      seen.add(key)

      const other = byId.get(adj)
      edges.push({
        from: a,
        to: b,
        hasMiasma: node.hasMiasma || Boolean(other?.hasMiasma),
      })
    }
  }

  return edges
}

/**
 * @param {MapNode[]} nodes
 */
export function computeBounds(nodes) {
  if (!nodes.length) {
    return { minX: 0, maxX: 1, minY: 0, maxY: 1 }
  }
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const n of nodes) {
    minX = Math.min(minX, n.x)
    maxX = Math.max(maxX, n.x)
    minY = Math.min(minY, n.y)
    maxY = Math.max(maxY, n.y)
  }
  return { minX, maxX, minY, maxY }
}

/**
 * 从 dungeon.miasma_info 提取当前瘴气状态（兼容 before/after 包与扁平 after 对象）
 * @param {Record<string, unknown>} dungeon
 * @param {MapNode[]} nodes
 * @returns {MiasmaStatus}
 */
export function extractMiasmaStatus(dungeon, nodes) {
  const coveredNodeCount = nodes.filter((n) => n.hasMiasma).length
  /** @type {number[]} */
  let shrinkNodeIds = []
  /** @type {Record<string, unknown> | null} */
  let state = null

  const raw = dungeon.miasma_info
  if (raw && typeof raw === 'object') {
    const mi = /** @type {Record<string, unknown>} */ (raw)
    if (Array.isArray(mi.shrink_node_ids)) {
      shrinkNodeIds = mi.shrink_node_ids.filter((id) => typeof id === 'number')
    }
    if (mi.after && typeof mi.after === 'object') {
      state = /** @type {Record<string, unknown>} */ (mi.after)
    } else if ('is_miasmic' in mi || 'level' in mi || 'miasma_stop_countdown' in mi) {
      state = mi
    }
  }

  const numOrNull = (v) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }

  return {
    active: Boolean(state?.is_miasmic),
    level: state ? numOrNull(state.level) : null,
    step: state ? numOrNull(state.step) : null,
    stopCountdown: state ? numOrNull(state.miasma_stop_countdown) : null,
    status: state ? numOrNull(state.status) : null,
    coveredNodeCount,
    shrinkNodeIds,
  }
}

/**
 * 攻略进度用短文案
 * @param {MiasmaStatus} m
 */
export function formatMiasmaProgressText(m) {
  if (!m.active) {
    return m.coveredNodeCount > 0
      ? `未蔓延 · 笼罩 ${m.coveredNodeCount} 格`
      : '未蔓延'
  }
  /** @type {string[]} */
  const parts = ['蔓延中']
  if (m.level != null) parts.push(`Lv.${m.level}`)
  if (m.step != null) parts.push(`阶段 ${m.step}`)
  if (m.stopCountdown != null) parts.push(`停止倒计时 ${m.stopCountdown}`)
  parts.push(`笼罩 ${m.coveredNodeCount} 格`)
  return parts.join(' · ')
}

/**
 * 从游戏 dungeon 字段构建地图模型
 * @param {{ name?: string, map_id?: number, current_node_id?: number, node_list?: RawNode[], total_turn?: number, possession_arcarum3_dungeon_point?: number, miasma_info?: unknown }} dungeon
 * @returns {DungeonMap}
 */
export function buildDungeonMap(dungeon) {
  const currentNodeId = dungeon.current_node_id ?? null
  const nodes = (dungeon.node_list ?? []).map((raw) =>
    normalizeNode(raw, currentNodeId),
  )
  const edges = buildEdges(nodes)
  const bounds = computeBounds(nodes)
  const totalTurn = Number(dungeon.total_turn)
  const dayRaw = Number(/** @type {{ day?: number }} */ (dungeon).day)
  const pointRaw = Number(dungeon.possession_arcarum3_dungeon_point)
  const dungeonRec = /** @type {Record<string, unknown>} */ (
    /** @type {unknown} */ (dungeon)
  )
  return {
    name: dungeon.name ?? 'Dungeon',
    mapId: dungeon.map_id ?? null,
    currentNodeId,
    totalTurn: Number.isFinite(totalTurn) ? totalTurn : 0,
    // TODO(map): day 字段来源待确认
    day: Number.isFinite(dayRaw) && dayRaw > 0 ? dayRaw : 1,
    dungeonPoint: Number.isFinite(pointRaw) ? pointRaw : 0,
    miasma: extractMiasmaStatus(dungeonRec, nodes),
    nodes,
    edges,
    bounds,
  }
}

/**
 * 兼容整包 day*.json / content/index：取 option.dungeon
 * @param {unknown} payload
 */
export function extractDungeon(payload) {
  if (!payload || typeof payload !== 'object') return null
  const root = /** @type {Record<string, unknown>} */ (payload)
  if (root.option && typeof root.option === 'object') {
    const option = /** @type {Record<string, unknown>} */ (root.option)
    if (option.dungeon) return option.dungeon
  }
  if (root.dungeon) return root.dungeon
  if (Array.isArray(root.node_list)) return root
  return null
}
