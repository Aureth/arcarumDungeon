/**
 * 手动路径规划：统计回合数与途经节点类型数量
 */

import { NODE_TYPE_META, getNodeTypeMeta } from '../map/nodeTypes.js'

/**
 * @typedef {object} RouteSummary
 * @property {number} steps  回合数（步行边数 = path.length - 1）
 * @property {number[]} pathIds
 * @property {{ type: number, name: string, count: number }[]} typeCounts  路径上（不含起点）各 displayType 数量
 */

/**
 * @param {import('./mapModel.js').DungeonMap} map
 * @param {number[]} pathIds
 * @returns {RouteSummary}
 */
export function summarizeRoute(map, pathIds) {
  const byId = new Map(map.nodes.map((n) => [n.id, n]))
  /** @type {Map<number, number>} */
  const tally = new Map()

  for (let i = 1; i < pathIds.length; i++) {
    const node = byId.get(pathIds[i])
    if (!node) continue
    const t = node.displayType
    tally.set(t, (tally.get(t) || 0) + 1)
  }

  const typeCounts = [...tally.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([type, count]) => ({
      type,
      name: getNodeTypeMeta(type).name,
      count,
    }))

  return {
    steps: Math.max(0, pathIds.length - 1),
    pathIds: pathIds.slice(),
    typeCounts,
  }
}

/**
 * 两节点是否相邻
 * @param {import('./mapModel.js').MapNode | undefined} a
 * @param {number} bId
 */
export function areAdjacent(a, bId) {
  return Boolean(a?.adjacentIds?.includes(bId))
}

/**
 * @param {number} type
 */
export function nodeTypeShortName(type) {
  return NODE_TYPE_META[type]?.name ?? `类型${type}`
}
