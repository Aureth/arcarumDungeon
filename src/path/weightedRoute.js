/**
 * 目标导向加权寻路：当前位置 →（途经点…）→ 目标
 *
 * 预设：
 * - short  最短步数
 * - reward 步数优先，偏好途经高价值（战斗/事件/宝箱），软惩罚危险格
 * - safe   硬避开 Boss/强敌，其余按最短
 */

import { NODE_TYPE } from '../map/nodeTypes.js'
import { AVOID_TYPES, REWARD_TYPES } from './search.js'

/** @typedef {'short' | 'reward' | 'safe'} RoutePreset */

export const ROUTE_PRESETS = /** @type {const} */ ([
  {
    id: 'short',
    label: '最短',
    hint: '只看步数',
  },
  {
    id: 'reward',
    label: '收益',
    hint: '偏高价值，软避危险',
  },
  {
    id: 'safe',
    label: '安全',
    hint: '硬避开 Boss/强敌',
  },
])

const COST_STEP = 1000
const REWARD_BONUS = 280
const AVOID_SOFT_PENALTY = 2500

/**
 * @param {RoutePreset} preset
 * @param {number} displayType
 * @param {boolean} isTarget  目标格本身允许踏入（即使是危险）
 */
function enterCost(preset, displayType, isTarget) {
  const isAvoid = AVOID_TYPES.has(displayType)
  const isReward = REWARD_TYPES.has(displayType)

  if (preset === 'safe' && isAvoid && !isTarget) {
    return Number.POSITIVE_INFINITY
  }

  let cost = COST_STEP
  if (preset === 'reward') {
    if (isReward) cost -= REWARD_BONUS
    if (isAvoid && !isTarget) cost += AVOID_SOFT_PENALTY
  }
  return cost
}

/**
 * Dijkstra：from → to，边权取决于「进入」节点的类型。
 * @param {import('../map/mapModel.js').DungeonMap} map
 * @param {number} fromId
 * @param {number} toId
 * @param {RoutePreset} preset
 * @param {{ banned?: Set<number> }} [opts]  banned 不可进入（终点除外）
 * @returns {number[] | null}
 */
export function findWeightedPath(map, fromId, toId, preset, opts = {}) {
  if (fromId === toId) return [fromId]

  const byId = new Map(map.nodes.map((n) => [n.id, n]))
  if (!byId.has(fromId) || !byId.has(toId)) return null

  const banned = opts.banned ?? new Set()

  /** @type {Map<number, number>} */
  const dist = new Map([[fromId, 0]])
  /** @type {Map<number, number>} */
  const prev = new Map()
  /** @type {{ id: number, d: number }[]} */
  const heap = [{ id: fromId, d: 0 }]

  /** @param {number} id @param {number} d */
  function push(id, d) {
    heap.push({ id, d })
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p].d <= heap[i].d) break
      ;[heap[p], heap[i]] = [heap[i], heap[p]]
      i = p
    }
  }

  /** @returns {{ id: number, d: number } | undefined} */
  function pop() {
    if (heap.length === 0) return undefined
    const top = heap[0]
    const last = heap.pop()
    if (heap.length && last) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let best = i
        if (l < heap.length && heap[l].d < heap[best].d) best = l
        if (r < heap.length && heap[r].d < heap[best].d) best = r
        if (best === i) break
        ;[heap[i], heap[best]] = [heap[best], heap[i]]
        i = best
      }
    }
    return top
  }

  while (heap.length) {
    const item = pop()
    if (!item) break
    if (item.d !== dist.get(item.id)) continue
    const u = item.id
    if (u === toId) break

    const node = byId.get(u)
    if (!node) continue

    for (const v of node.adjacentIds) {
      if (v !== toId && banned.has(v)) continue
      const vn = byId.get(v)
      if (!vn) continue
      const step = enterCost(preset, vn.displayType, v === toId)
      if (!Number.isFinite(step)) continue
      const nd = item.d + step
      const old = dist.get(v)
      if (old != null && old <= nd) continue
      dist.set(v, nd)
      prev.set(v, u)
      push(v, nd)
    }
  }

  if (!dist.has(toId)) return null

  /** @type {number[]} */
  const path = []
  let cur = toId
  while (cur !== fromId) {
    path.push(cur)
    const p = prev.get(cur)
    if (p == null) return null
    cur = p
  }
  path.push(fromId)
  path.reverse()
  return path
}

/**
 * 分段拼接：start → via1 → … → goal。
 * 地城可走回头路：段与段之间允许复用已走节点（如死胡同折返），
 * 不优先「避复用」，以免被迫绕远路。
 * @param {import('../map/mapModel.js').DungeonMap} map
 * @param {number} startId
 * @param {number} goalId
 * @param {number[]} viaIds
 * @param {RoutePreset} preset
 * @returns {{ path: number[] | null, error?: string }}
 */
export function planRouteWithVias(map, startId, goalId, viaIds, preset) {
  const waypoints = [
    startId,
    ...viaIds.filter((id) => id !== startId && id !== goalId),
    goalId,
  ]
  // 去重相邻重复
  const cleaned = waypoints.filter((id, i, arr) => i === 0 || id !== arr[i - 1])
  if (cleaned.length < 2) {
    return { path: [startId] }
  }

  /** @type {number[]} */
  const path = [cleaned[0]]

  for (let i = 0; i < cleaned.length - 1; i++) {
    const from = cleaned[i]
    const to = cleaned[i + 1]
    const seg = findWeightedPath(map, from, to, preset)
    if (!seg) {
      return {
        path: null,
        error: `无法连通 #${from} → #${to}（预设：${preset}）`,
      }
    }
    for (let j = 1; j < seg.length; j++) {
      path.push(seg[j])
    }
  }

  return { path }
}

/**
 * @param {import('../map/mapModel.js').DungeonMap} map
 * @param {number[]} pathIds
 */
export function countRouteRewards(map, pathIds) {
  const byId = new Map(map.nodes.map((n) => [n.id, n]))
  let reward = 0
  let avoid = 0
  for (let i = 1; i < pathIds.length; i++) {
    const t = byId.get(pathIds[i])?.displayType
    if (t == null) continue
    if (REWARD_TYPES.has(t)) reward++
    if (AVOID_TYPES.has(t)) avoid++
  }
  return { reward, avoid }
}

/**
 * @param {number} type
 */
export function isRewardNodeType(type) {
  return REWARD_TYPES.has(type)
}

/**
 * @param {number} type
 */
export function isAvoidNodeType(type) {
  return AVOID_TYPES.has(type)
}

/** @type {Record<RoutePreset, string>} */
export const PRESET_LABEL = {
  short: '最短',
  reward: '收益',
  safe: '安全',
}

export { REWARD_TYPES, AVOID_TYPES, NODE_TYPE }
