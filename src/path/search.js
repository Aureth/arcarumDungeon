import { NODE_TYPE } from '../map/nodeTypes.js'

/**
 * 寻路：在步数预算内，最大化途经「高价值」格，并硬避开危险格。
 *
 * 约定：
 * - startId：计入路径，不计分
 * - safeNodeIds：可踏入集合（由外部模块计算；起点自动并入）
 * - maxSteps：0 ≤ x < 20，步数 **≤ x**；同分优先更短（部分格实际耗时可能 >1）
 * - 得分：路径上（不含起点）displayType ∈ {2,5,6} 的**去重**个数（回头再踩不计分）
 * - 硬避开：displayType ∈ {1,3} 不可进入
 * - 允许走回头路：步行可再次进入已访问节点；0 步传送另防环
 *
 * 特殊节点（可选，不强制使用）：
 * - 传送门 displayType === 9：可走到邻接，也可 **0 步** 传到其它传送门
 * - 浮空城 type10 且 specialIncidentId ∈ {5,6,7}：可走到邻接，也可 **0 步**
 *   随机落到某个传送门；规划时枚举落点。结果里同时给出：
 *   1) 不使用浮空城传送的最优路径
 *   2) 使用浮空城传送且达到「允许浮空城时的最优」的各落点路径
 *
 * 算法：DFS + 乐观上界剪枝。
 */

/** 戦闘 / イベント / 宝箱 */
export const REWARD_TYPES = new Set([
  NODE_TYPE.BATTLE, // 2
  NODE_TYPE.EVENT, // 5
  NODE_TYPE.CHEST, // 6
])

/** ボス / 強敵 */
export const AVOID_TYPES = new Set([
  NODE_TYPE.BOSS, // 1
  NODE_TYPE.STRONG, // 3
])

/**
 * 浮遊城への転移（node_icon_info 分组）
 * @type {ReadonlySet<number>}
 */
export const SKY_CASTLE_INCIDENT_IDS = new Set([5, 6, 7])

/**
 * @typedef {object} PathNodeView
 * @property {number} id
 * @property {number} displayType
 * @property {number[]} adjacentIds
 * @property {number | null} [specialIncidentId]
 * @property {number} [rawType]
 */

/**
 * @typedef {object} PathWarp
 * @property {'portal' | 'skycastle'} kind
 * @property {number} fromId
 * @property {number} toId
 * @property {number} atPathIndex  path 中 fromId 的下标；toId 为下一格
 */

/**
 * @typedef {object} PathDetail
 * @property {number[]} path
 * @property {number} score
 * @property {number} steps  仅计步行边，传送不耗步
 * @property {number[]} rewardNodeIds
 * @property {PathWarp[]} warps
 * @property {boolean} usedSkyCastle
 */

/**
 * @typedef {object} PathRoutes
 * @property {PathDetail} withoutSkyCastle  禁止浮空城传送时的最优
 * @property {PathDetail[]} skyCastleBest
 *   允许浮空城时，使用了浮空城传送且达到该次搜索最优 (score, steps) 的路径
 *   （按落点等可能性列出；若最优解都不用浮空城则为 []）
 * @property {number} bestScore  max(without, sky…) 的得分
 */

/**
 * @typedef {object} PathInput
 * @property {number} startId
 * @property {Iterable<number>} safeNodeIds
 * @property {number} maxSteps
 * @property {Iterable<PathNodeView>} nodes
 */

/**
 * @param {number} t
 */
export function isRewardType(t) {
  return REWARD_TYPES.has(t)
}

/**
 * @param {number} t
 */
export function isAvoidType(t) {
  return AVOID_TYPES.has(t)
}

/**
 * 传送门（転移）
 * @param {PathNodeView} node
 */
export function isPortalNode(node) {
  return node.displayType === NODE_TYPE.PORTAL
}

/**
 * 浮空城（浮遊城への転移）
 * @param {PathNodeView} node
 */
export function isSkyCastleNode(node) {
  if (node.displayType !== NODE_TYPE.SPECIAL) return false
  const sid = node.specialIncidentId
  return sid != null && SKY_CASTLE_INCIDENT_IDS.has(sid)
}

/**
 * @param {PathInput} input
 * @returns {PathRoutes}
 */
export function findRoutes(input) {
  const { startId, maxSteps } = input
  if (!Number.isInteger(maxSteps) || maxSteps < 0 || maxSteps >= 20) {
    throw new RangeError('maxSteps must be an integer satisfying 0 <= x < 20')
  }

  /** @type {Map<number, PathNodeView>} */
  const byId = new Map()
  for (const n of input.nodes) byId.set(n.id, n)

  if (!byId.has(startId)) {
    throw new Error(`startId ${startId} not found in nodes`)
  }

  const safe = new Set(input.safeNodeIds)
  safe.add(startId)

  /** @type {Map<number, number[]>} */
  const walkAdj = new Map()
  /** @type {number[]} */
  const portalIds = []

  for (const id of safe) {
    const node = byId.get(id)
    if (!node) continue
    if (isPortalNode(node)) portalIds.push(id)

    const next = []
    for (const nb of node.adjacentIds) {
      if (!safe.has(nb)) continue
      const other = byId.get(nb)
      if (!other) continue
      if (isAvoidType(other.displayType)) continue
      next.push(nb)
    }
    walkAdj.set(id, next)
  }

  let rewardPool = 0
  for (const id of safe) {
    if (id === startId) continue
    const n = byId.get(id)
    if (n && isRewardType(n.displayType)) rewardPool += 1
  }

  const withoutSkyCastle = searchOnce({
    byId,
    walkAdj,
    portalIds,
    startId,
    maxSteps,
    rewardPool,
    allowSkyCastleWarp: false,
  }).best

  const withSky = searchOnce({
    byId,
    walkAdj,
    portalIds,
    startId,
    maxSteps,
    rewardPool,
    allowSkyCastleWarp: true,
  })

  const skyCastleBest = withSky.skyOptima.filter((p) =>
    isBetterOrEqualPath(p, withSky.best),
  )

  const bestScore = Math.max(withoutSkyCastle.score, withSky.best.score)

  return { withoutSkyCastle, skyCastleBest, bestScore }
}

/**
 * 兼容旧接口：返回「不使用浮空城传送」的最优路径
 * @param {PathInput} input
 * @returns {PathDetail}
 */
export function findPath(input) {
  return findRoutes(input).withoutSkyCastle
}

/**
 * @param {{ nodes: PathNodeView[] }} map
 * @param {{ startId: number, safeNodeIds: Iterable<number>, maxSteps: number }} opts
 */
export function findRoutesOnMap(map, opts) {
  return findRoutes({
    startId: opts.startId,
    safeNodeIds: opts.safeNodeIds,
    maxSteps: opts.maxSteps,
    nodes: map.nodes,
  })
}

/**
 * @param {{ nodes: PathNodeView[] }} map
 * @param {{ startId: number, safeNodeIds: Iterable<number>, maxSteps: number }} opts
 */
export function findPathOnMap(map, opts) {
  return findRoutesOnMap(map, opts).withoutSkyCastle
}

/**
 * @param {object} ctx
 * @param {Map<number, PathNodeView>} ctx.byId
 * @param {Map<number, number[]>} ctx.walkAdj
 * @param {number[]} ctx.portalIds
 * @param {number} ctx.startId
 * @param {number} ctx.maxSteps
 * @param {number} ctx.rewardPool
 * @param {boolean} ctx.allowSkyCastleWarp
 */
function searchOnce(ctx) {
  const {
    byId,
    walkAdj,
    portalIds,
    startId,
    maxSteps,
    rewardPool,
    allowSkyCastleWarp,
  } = ctx

  /** @type {PathDetail} */
  let best = emptyDetail(startId)
  /** @type {PathDetail[]} */
  let skyOptima = []

  /** @type {number[]} */
  const path = [startId]
  /** @type {PathWarp[]} */
  const warps = []
  /** 已计分的奖励格（回头再踩不加分） */
  const collected = new Set()
  /**
   * 自上次步行以来，经 0 步传送触及的节点（含传送起点）。
   * 步行可回头；此处只阻断「门↔门」零耗步死循环。
   * @type {Set<number>}
   */
  let sinceWalk = new Set()

  /**
   * @param {PathDetail} cand
   */
  function consider(cand) {
    const cmp = comparePath(cand, best)
    if (cmp > 0) {
      best = cloneDetail(cand)
      skyOptima = cand.usedSkyCastle ? [cloneDetail(cand)] : []
    } else if (cmp === 0) {
      if (cand.usedSkyCastle) {
        const key = pathKey(cand.path) + '|' + warpKey(cand.warps)
        if (
          !skyOptima.some(
            (p) => pathKey(p.path) + '|' + warpKey(p.warps) === key,
          )
        ) {
          skyOptima.push(cloneDetail(cand))
        }
      }
    }
  }

  /**
   * @param {number} cur
   * @param {number} steps
   * @param {number} score
   * @param {number} remainRewards
   * @param {boolean} usedSky
   */
  function dfs(cur, steps, score, remainRewards, usedSky) {
    consider({
      path: path.slice(),
      score,
      steps,
      rewardNodeIds: [...collected],
      warps: warps.map((w) => ({ ...w })),
      usedSkyCastle: usedSky,
    })

    const stepsLeft = maxSteps - steps
    const canWarp =
      canPortalWarpFrom(cur, byId) ||
      (allowSkyCastleWarp && canSkyWarpFrom(cur, byId))
    // 传送不耗步：仍有步行预算时，若站在可传送点则上界放宽到 remainRewards
    // 每步最多新计 1 个奖励，故步行上界仍为 min(stepsLeft, remainRewards)
    let ubGain = 0
    if (stepsLeft > 0) {
      ubGain = canWarp
        ? remainRewards
        : Math.min(stepsLeft, remainRewards)
    }
    // 步数用尽后只能传到门（不计分），无法再提高 score
    if (score + ubGain < best.score) return
    if (score === best.score && steps >= best.steps && remainRewards === 0) {
      return
    }

    // 步行邻接（允许进入已访问格 / 走回头路）
    if (steps < maxSteps) {
      for (const nb of walkAdj.get(cur) || []) {
        const node = byId.get(nb)
        if (!node) continue
        const gain =
          !collected.has(nb) && isRewardType(node.displayType) ? 1 : 0
        if (gain) collected.add(nb)
        path.push(nb)
        const savedSince = sinceWalk
        sinceWalk = new Set()
        dfs(nb, steps + 1, score + gain, remainRewards - gain, usedSky)
        sinceWalk = savedSince
        path.pop()
        if (gain) collected.delete(nb)
      }
    }

    const curNode = byId.get(cur)

    // 传送门：可选传到其它门（0 步）
    if (curNode && isPortalNode(curNode)) {
      for (const dest of portalIds) {
        if (dest === cur) continue
        applyWarp('portal', cur, dest, usedSky, steps, score, remainRewards)
      }
    }

    // 浮空城：可选随机落到某门（规划枚举，0 步）
    if (allowSkyCastleWarp && curNode && isSkyCastleNode(curNode)) {
      for (const dest of portalIds) {
        applyWarp('skycastle', cur, dest, true, steps, score, remainRewards)
      }
    }
  }

  /**
   * @param {'portal' | 'skycastle'} kind
   * @param {number} fromId
   * @param {number} toId
   * @param {boolean} nextUsedSky
   * @param {number} stepsNow
   * @param {number} scoreNow
   * @param {number} remainNow
   */
  function applyWarp(
    kind,
    fromId,
    toId,
    nextUsedSky,
    stepsNow,
    scoreNow,
    remainNow,
  ) {
    const dest = byId.get(toId)
    if (!dest) return
    if (isAvoidType(dest.displayType)) return
    // 零耗步链：首次传送时把起点纳入集合，避免门之间来回传送死循环
    const startedChain = sinceWalk.size === 0
    if (startedChain) sinceWalk.add(fromId)
    if (sinceWalk.has(toId)) {
      if (startedChain) sinceWalk.delete(fromId)
      return
    }
    sinceWalk.add(toId)
    path.push(toId)
    warps.push({
      kind,
      fromId,
      toId,
      atPathIndex: path.length - 2,
    })
    dfs(toId, stepsNow, scoreNow, remainNow, nextUsedSky)
    warps.pop()
    path.pop()
    sinceWalk.delete(toId)
    if (startedChain) sinceWalk.delete(fromId)
  }

  dfs(startId, 0, 0, rewardPool, false)
  return { best, skyOptima }
}

/**
 * @param {number} cur
 * @param {Map<number, PathNodeView>} byId
 */
function canPortalWarpFrom(cur, byId) {
  const n = byId.get(cur)
  return Boolean(n && isPortalNode(n))
}

/**
 * @param {number} cur
 * @param {Map<number, PathNodeView>} byId
 */
function canSkyWarpFrom(cur, byId) {
  const n = byId.get(cur)
  return Boolean(n && isSkyCastleNode(n))
}

/**
 * @param {number} startId
 * @returns {PathDetail}
 */
function emptyDetail(startId) {
  return {
    path: [startId],
    score: 0,
    steps: 0,
    rewardNodeIds: [],
    warps: [],
    usedSkyCastle: false,
  }
}

/**
 * @param {PathDetail} d
 */
function cloneDetail(d) {
  return {
    path: d.path.slice(),
    score: d.score,
    steps: d.steps,
    rewardNodeIds: d.rewardNodeIds.slice(),
    warps: d.warps.map((w) => ({ ...w })),
    usedSkyCastle: d.usedSkyCastle,
  }
}

/**
 * >0 cand better; 0 equal; <0 worse
 * @param {PathDetail} a
 * @param {PathDetail} b
 */
function comparePath(a, b) {
  if (a.score !== b.score) return a.score > b.score ? 1 : -1
  if (a.steps !== b.steps) return a.steps < b.steps ? 1 : -1
  const ka = pathKey(a.path)
  const kb = pathKey(b.path)
  if (ka === kb) return 0
  return ka < kb ? 1 : -1
}

/**
 * cand 是否不差于 ref（同 score/steps，用于筛选 sky 最优并列）
 * @param {PathDetail} cand
 * @param {PathDetail} ref
 */
function isBetterOrEqualPath(cand, ref) {
  return cand.score === ref.score && cand.steps === ref.steps
}

/**
 * @param {number[]} p
 */
function pathKey(p) {
  return p.join(',')
}

/**
 * @param {PathWarp[]} warps
 */
function warpKey(warps) {
  return warps.map((w) => `${w.kind}:${w.fromId}->${w.toId}`).join(';')
}
