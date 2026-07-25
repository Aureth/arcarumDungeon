/**
 * 节点类型定义（对齐 option.dungeon.node_icon_info）
 * clearsOnVisit: 玩法上「走完会清」的类型说明（10/11 实际取决于选项，见 KNOWLEDGE）；
 * 渲染以 node_type 为准（见 isEventCleared）
 */

export const NODE_TYPE = {
  EMPTY: 0,
  BOSS: 1,
  BATTLE: 2,
  STRONG: 3,
  APPEARANCE: 4,
  EVENT: 5,
  CHEST: 6,
  HEAL: 7,
  SHOP: 8,
  PORTAL: 9,
  SPECIAL: 10,
  SUPER_STRONG: 11,
}

/** @type {Record<number, { name: string, short: string, color: string, clearsOnVisit: boolean }>} */
export const NODE_TYPE_META = {
  [NODE_TYPE.EMPTY]: {
    name: '空地',
    short: '空',
    color: '#6b7280',
    clearsOnVisit: false,
  },
  [NODE_TYPE.BOSS]: {
    name: 'ボス',
    short: 'Boss',
    color: '#dc2626',
    clearsOnVisit: true,
  },
  [NODE_TYPE.BATTLE]: {
    name: '戦闘',
    short: '战',
    color: '#ea580c',
    clearsOnVisit: true,
  },
  [NODE_TYPE.STRONG]: {
    name: '強敵',
    short: '强',
    color: '#c2410c',
    clearsOnVisit: true,
  },
  [NODE_TYPE.APPEARANCE]: {
    name: '君臨者',
    short: '君',
    color: '#7c2d12',
    clearsOnVisit: true,
  },
  [NODE_TYPE.EVENT]: {
    name: 'イベント',
    short: '事',
    color: '#7c3aed',
    clearsOnVisit: true,
  },
  [NODE_TYPE.CHEST]: {
    name: '宝箱',
    short: '箱',
    color: '#ca8a04',
    clearsOnVisit: true,
  },
  [NODE_TYPE.HEAL]: {
    name: '回復',
    short: '回',
    color: '#16a34a',
    clearsOnVisit: true,
  },
  [NODE_TYPE.SHOP]: {
    name: 'ショップ',
    short: '店',
    color: '#0891b2',
    clearsOnVisit: false,
  },
  [NODE_TYPE.PORTAL]: {
    name: '転移',
    short: '转',
    color: '#2563eb',
    clearsOnVisit: false,
  },
  [NODE_TYPE.SPECIAL]: {
    name: '特殊',
    short: '特',
    color: '#db2777',
    clearsOnVisit: true,
  },
  [NODE_TYPE.SUPER_STRONG]: {
    name: '超強敵',
    short: '超',
    color: '#991b1b',
    clearsOnVisit: true,
  },
}

/**
 * special_incident_id → 显示名（node_type === 10 时使用）
 * 来源：node_icon_info 中 special_incident_ids 分组
 *
 * 图标命名：`node_icon/10_{suffix}.png`（子类后缀）
 * - 浮空城传送口未定真：`10_teleport`
 * - 研究者：`10_research`
 * - 已定真实传送口：`10_teleport_glow`
 * - 未单独拆资源时回退：`10_incident`
 *
 * @typedef {{ name: string, group: string, icon?: string }} SpecialIncidentMeta
 *   icon：固定后缀；传送口 5–7 的 glow 由地图上是否仅剩一口动态决定
 *   （定真口：spacebook 等 proceed 的 action_type 7 删假口、11 改写真口 si）
 */
/** 浮空城「传送口」special_incident_id（未定真 / 已定真均可出现；图标靠是否仅剩一口） */
export const SKY_CASTLE_PORTAL_IDS = new Set([5, 6, 7])

export const SPECIAL_INCIDENT_META = {
  1: { name: '邪教祖', group: '邪教祖' },
  2: { name: '狂信者', group: '狂信者' },
  3: { name: '狂信者', group: '狂信者' },
  4: { name: '真浮空城', group: '真浮空城' },
  5: { name: '浮遊城への転移', group: '浮遊城への転移', icon: 'teleport' },
  6: { name: '浮遊城への転移', group: '浮遊城への転移', icon: 'teleport' },
  7: { name: '浮遊城への転移', group: '浮遊城への転移', icon: 'teleport' },
  8: { name: '浮遊城の研究者', group: '浮遊城の研究者', icon: 'research' },
  9: { name: '时停塔', group: '时停塔' },
  10: { name: '全队回复复活', group: '全队回复复活' },
  11: { name: '火山监狱', group: '火山监狱' },
  12: { name: '特殊イベント', group: '特殊イベント' },
  13: { name: '特殊イベント', group: '特殊イベント' },
  14: { name: '金色导本战', group: '金色导本战' },
  15: { name: '开场免疫导本', group: '开场免疫导本' },
  16: { name: '随机道具事件', group: '随机道具事件' },
  17: { name: '强敌三连战', group: '强敌三连战' },
  18: { name: '强敌折扣店', group: '强敌折扣店' },
}

/**
 * type 10 事件图标文件名（相对 node_icon/）
 * @param {number | null | undefined} specialIncidentId
 * @param {{ truePortalConfirmed?: boolean }} [opts]
 *   truePortalConfirmed：地图上 5/6/7 仅剩一口（研究者对话后假口已消失）→ 用 glow
 */
export function resolveSpecialEventIconFile(specialIncidentId, opts = {}) {
  if (specialIncidentId == null) return '10_incident.png'
  if (SKY_CASTLE_PORTAL_IDS.has(specialIncidentId)) {
    return opts.truePortalConfirmed
      ? '10_teleport_glow.png'
      : '10_teleport.png'
  }
  const meta = SPECIAL_INCIDENT_META[specialIncidentId]
  if (meta?.icon) return `10_${meta.icon}.png`
  return '10_incident.png'
}

/**
 * 地图上是否已「确定真实传送口」（5/6/7 仅剩 1 个）
 * @param {{ displayType: number, specialIncidentId: number | null }[]} nodes
 */
export function isSkyCastleTruePortalConfirmed(nodes) {
  let n = 0
  for (const node of nodes) {
    if (node.displayType !== NODE_TYPE.SPECIAL) continue
    if (node.specialIncidentId != null && SKY_CASTLE_PORTAL_IDS.has(node.specialIncidentId)) {
      n++
      if (n > 1) return false
    }
  }
  return n === 1
}

/**
 * @param {number} nodeType
 * @param {number | null | undefined} specialIncidentId
 */
export function resolveNodeLabel(nodeType, specialIncidentId) {
  if (nodeType === NODE_TYPE.SPECIAL && specialIncidentId != null) {
    const special = SPECIAL_INCIDENT_META[specialIncidentId]
    if (special) return special.name
  }
  return NODE_TYPE_META[nodeType]?.name ?? `未知(${nodeType})`
}

/**
 * @param {number} nodeType
 */
export function getNodeTypeMeta(nodeType) {
  return (
    NODE_TYPE_META[nodeType] ?? {
      name: `未知(${nodeType})`,
      short: '?',
      color: '#9ca3af',
      clearsOnVisit: false,
    }
  )
}
