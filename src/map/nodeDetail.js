/**
 * 节点详情文案：按 node_type 的通用说明 + 特殊事件独有信息。
 * 后续确认的特殊事件内容主要补 SPECIAL_INCIDENT_LORE / SPECIAL_GROUP_LORE。
 */

import {
  NODE_TYPE,
  SPECIAL_INCIDENT_META,
  getNodeTypeMeta,
  resolveNodeLabel,
} from './nodeTypes.js'

/**
 * @typedef {object} NodeLoreBlock
 * @property {string} summary  主说明
 * @property {string[]} [tips] 补充要点
 */

/**
 * 各 node_type 通用玩法说明（displayType / rawType 均可查）
 * @type {Record<number, NodeLoreBlock>}
 */
export const NODE_TYPE_LORE = {
  [NODE_TYPE.EMPTY]: {
    summary: '空地。无事件，可安全经过。',
  },
  [NODE_TYPE.BOSS]: {
    summary: 'Boss 战节点。通常较危险，寻路默认避开。',
    tips: ['访问后事件通常会清除'],
  },
  [NODE_TYPE.BATTLE]: {
    summary: '普通战斗。',
    tips: ['访问后事件通常会清除'],
  },
  [NODE_TYPE.STRONG]: {
    summary: '强敌：地图精英战（非关底）。难度高于普通战斗，寻路默认避开。',
    tips: ['访问后事件通常会清除'],
  },
  [NODE_TYPE.APPEARANCE]: {
    summary: '君临者：地图精英战（非关底）。',
    tips: ['访问后事件通常会清除'],
  },
  [NODE_TYPE.EVENT]: {
    summary: '一般事件格。',
    tips: ['访问后事件通常会清除'],
  },
  [NODE_TYPE.CHEST]: {
    summary: '宝箱。',
    tips: ['访问后事件通常会清除'],
  },
  [NODE_TYPE.HEAL]: {
    summary: '回复点。可用于恢复队伍状态。',
    tips: ['访问后事件通常会清除'],
  },
  [NODE_TYPE.SHOP]: {
    summary: '商店。可反复进入；货架商品不会刷新（已购不补货）。',
    tips: ['消耗地城货币购买；已购不补货，可反复进入'],
  },
  [NODE_TYPE.PORTAL]: {
    summary: '传送门。可行走到邻接格，也可选择传送到地图上其他传送门。',
    tips: [
      '传送为可选操作，不强制使用',
      '寻路规划中传送视为 0 步行耗步（可按规则调整）',
    ],
  },
  [NODE_TYPE.SPECIAL]: {
    summary: '特殊事件。',
    tips: ['访问后是否清除取决于事件选项（finish 的 is_delete_node）'],
  },
  [NODE_TYPE.SUPER_STRONG]: {
    summary: '超强敌：地图精英战（非关底），压力高于普通强敌。',
    tips: ['访问后是否清除取决于事件选项（finish 的 is_delete_node）'],
  },
}

/**
 * 特殊事件分组说明（同一 group 共享文案）
 * @type {Record<string, NodeLoreBlock>}
 */
export const SPECIAL_GROUP_LORE = {
  邪教祖: {
    summary:
      '邪教祖：随机刷出；进入特殊战斗。战斗难度低、奖励高。',
  },
  狂信者: {
    summary:
      '狂信者：随机刷出；进入特殊战斗。战斗难度低、奖励高。',
    tips: ['同组可能有多个 incident id（如 2、3）'],
  },
  浮遊城への転移: {
    summary:
      '浮空城传送口：确定真口前为 `10_teleport`；与研究者对话后假口消失，真口改为 `10_teleport_glow`。触发后随机传到某传送门（规划可枚举）。',
    tips: [
      '未定真：地图上可有多个传送口（si 可为同一值，如全是 6），图标 10_teleport',
      '已定真：假口被删、仅剩一口，图标 10_teleport_glow',
      '定真口增量来自带 spacebook 的 proceed：action_type 7 删格、11 改写真口 special_incident_id',
      '不强制使用；寻路可同时给出不走浮空城的最优路径',
    ],
  },
  浮遊城の研究者: {
    summary:
      '浮空城研究者（图标 `10_research`）：选导本后假传送口消失、真口定标，并转移到「真浮空城」（id 4）获得导本。',
  },
  真浮空城: {
    summary:
      '真浮空城：与浮空城研究者对话后转移到此处，并获得导本。',
  },
  时停塔: {
    summary: '时停塔：战斗遭遇；本战不触发缩圈（瘴气收缩）。',
    tips: ['编成：普通敌 ×2 + 强敌 ×2'],
  },
  全队回复复活: {
    summary: '血量回满并全体复活，并获得固定导本。',
    tips: [
      '固定导本（暂记）：全体技能 CD−1；开场回 10% 血',
    ],
  },
  火山监狱: {
    summary:
      '火山监狱：需钥匙进入。钥匙可由普通随机问号（一般事件）获得，或携带药师获得。',
    tips: [
      '通关方式：战斗',
      '奖励：召唤 或 金色导本，三选一',
    ],
  },
  金色导本战: {
    summary: '强敌战；通关后金色导本三选一。',
  },
  开场免疫导本: {
    summary:
      '开场免疫类导本：150 币两本随机，或 300 币一本固定；效果为战斗开始两回合内伤害无效、弱体无效、强化驱散无效。',
  },
  随机道具事件: {
    summary:
      '地图随机道具事件：可能获得道具；无道具时有概率遭遇强敌。',
  },
  强敌三连战: {
    summary: '强敌三连战：获得固定导本后进入战斗。',
    tips: [
      '固定导本（开场）：敌方全体伤害，攻防 DOWN，连击 DOWN；己方全体追击',
      '固定导本（回合末）：己方全体 HP 回复，奥义值 +10%',
    ],
  },
  强敌折扣店: {
    summary: '强敌战：通关后货币 +300，并出现 75 折商店。',
    tips: ['战斗类型：强敌', '奖励：货币 +300', '战后：75 折商店'],
  },
  特殊イベント: {
    summary: '事件尚未解析。',
  },
}

/**
 * 单个 special_incident_id 的独有补充（覆盖/追加在分组说明之后）
 * 确认内容后主要改这里，例如：
 *   2: { summary: '…', tips: ['…'] },
 * @type {Record<number, NodeLoreBlock>}
 */
export const SPECIAL_INCIDENT_LORE = {
  1: {
    summary: '邪教祖（special_incident_id = 1）。',
    tips: ['随机刷出', '特殊战斗：难度低、奖励高'],
  },
  2: {
    summary: '狂信者（special_incident_id = 2）。',
    tips: ['随机刷出', '特殊战斗：难度低、奖励高'],
  },
  3: {
    summary: '狂信者（special_incident_id = 3）。',
    tips: ['随机刷出', '特殊战斗：难度低、奖励高'],
  },
  4: {
    summary: '真浮空城（special_incident_id = 4）。',
    tips: [
      '由浮空城研究者（id 8）对话后转入',
      '转入时获得导本',
    ],
  },
  5: {
    summary: '浮空城传送口（special_incident_id = 5）。',
    tips: [
      '未定真：10_teleport；已定真（仅剩一口）：10_teleport_glow',
    ],
  },
  6: {
    summary: '浮空城传送口（special_incident_id = 6）。',
    tips: [
      '未定真：10_teleport；已定真（仅剩一口）：10_teleport_glow',
    ],
  },
  7: {
    summary: '浮空城传送口（special_incident_id = 7）。',
    tips: [
      '未定真：10_teleport；已定真（仅剩一口）：10_teleport_glow',
    ],
  },
  8: {
    summary: '浮空城研究者（special_incident_id = 8，图标 10_research）。',
    tips: [
      '选导本后：spacebook proceed 的 action_type 7 删除假口（与研究者格事件），action_type 11 标定真口',
      '真口图标改为 10_teleport_glow',
      '转移到真浮空城（id 4）并获得导本',
    ],
  },
  9: {
    summary: '时停塔（special_incident_id = 9）。',
    tips: ['战斗不缩圈', '普通敌 2 + 强敌 2'],
  },
  10: {
    summary: '全队回复复活（special_incident_id = 10）。',
    tips: [
      '血量回满、全体复活',
      '固定导本（暂记）：全体技能 CD−1；开场回 10% 血',
    ],
  },
  11: {
    summary: '火山监狱（special_incident_id = 11）。',
    tips: [
      '钥匙：普通随机问号，或携带药师',
      '通关：战斗',
      '奖励：召唤 / 金色导本 三选一',
    ],
  },
  14: {
    summary: '金色导本战（special_incident_id = 14）。',
    tips: ['强敌', '奖励：金色导本三选一'],
  },
  15: {
    summary: '开场免疫导本（special_incident_id = 15）。',
    tips: [
      '150：两本随机导本；或 300：一本固定导本',
      '效果：战斗开始两回合内 — 伤害无效 / 弱体无效 / 强化驱散无效',
    ],
  },
  16: {
    summary: '随机道具事件（special_incident_id = 16）。',
    tips: ['可能掉道具', '无道具时有概率碰强敌'],
  },
  17: {
    summary: '强敌三连战（special_incident_id = 17）。',
    tips: [
      '强敌三连',
      '固定导本（开场）：敌方全体伤害 / 攻防 DOWN / 连击 DOWN；己方全体追击',
      '固定导本（回合末）：己方全体 HP 回复；奥义值 +10%',
    ],
  },
  18: {
    summary: '强敌折扣店（special_incident_id = 18）。',
    tips: ['强敌战', '通关货币 +300', '战后出现 75 折商店'],
  },
}

/**
 * @param {number} nodeType
 * @returns {NodeLoreBlock}
 */
export function getNodeTypeLore(nodeType) {
  return (
    NODE_TYPE_LORE[nodeType] ?? {
      summary: `未知节点类型（${nodeType}）。`,
    }
  )
}

/**
 * @param {number | null | undefined} specialIncidentId
 * @returns {{ meta: { name: string, group: string } | null, groupLore: NodeLoreBlock | null, incidentLore: NodeLoreBlock | null }}
 */
export function getSpecialLore(specialIncidentId) {
  if (specialIncidentId == null) {
    return { meta: null, groupLore: null, incidentLore: null }
  }
  const meta = SPECIAL_INCIDENT_META[specialIncidentId] ?? null
  const groupLore = meta ? SPECIAL_GROUP_LORE[meta.group] ?? null : null
  const incidentLore = SPECIAL_INCIDENT_LORE[specialIncidentId] ?? null
  return { meta, groupLore, incidentLore }
}

/**
 * @typedef {object} ShopDetailLine
 * @property {string} name
 * @property {string} priceLabel
 * @property {boolean} available
 */

/**
 * @typedef {object} ShopDetailState
 * @property {boolean} entered  是否已进入过该商店（拿到过货架）
 * @property {number | null} [coinAmount]
 * @property {{ title: string, lines: ShopDetailLine[] }[]} [sections]
 * @property {string[]} [unpurchased]  兼容旧字段
 */

/**
 * @typedef {object} NodeDetailView
 * @property {string} title
 * @property {string} typeLine
 * @property {string[]} paragraphs
 * @property {string[]} tips
 * @property {string[]} statusLines
 * @property {string[]} shopLines  商店：未进入时的短提示
 * @property {ShopDetailState | null} shop
 * @property {string} debugText
 */

/**
 * @param {import('./mapModel.js').MapNode} node
 * @param {{ shop?: ShopDetailState | null }} [opts]
 * @returns {NodeDetailView}
 */
export function buildNodeDetailView(node, opts = {}) {
  const typeForLore = node.eventCleared ? node.rawType : node.displayType
  const typeMeta = getNodeTypeMeta(typeForLore)
  const title = resolveNodeLabel(node.rawType, node.specialIncidentId)

  /** @type {string[]} */
  const paragraphs = []
  /** @type {string[]} */
  const tips = []

  const isSpecial =
    typeForLore === NODE_TYPE.SPECIAL || node.rawType === NODE_TYPE.SPECIAL

  if (isSpecial) {
    const { meta, groupLore, incidentLore } = getSpecialLore(
      node.specialIncidentId,
    )
    const parsed =
      Boolean(incidentLore) ||
      (meta != null && meta.group !== '特殊イベント' && groupLore != null)

    if (parsed) {
      if (groupLore?.summary) paragraphs.push(groupLore.summary)
      if (groupLore?.tips) tips.push(...groupLore.tips)
      // id 独有 tips；summary 若只是标题重复则跳过
      if (
        incidentLore?.summary &&
        incidentLore.summary !== groupLore?.summary &&
        !incidentLore.summary.includes('special_incident_id')
      ) {
        paragraphs.push(incidentLore.summary)
      }
      if (incidentLore?.tips) tips.push(...incidentLore.tips)
    } else {
      paragraphs.push(
        node.specialIncidentId != null
          ? `事件尚未解析（id ${node.specialIncidentId}）`
          : '事件尚未解析',
      )
    }
    tips.push(...(getNodeTypeLore(NODE_TYPE.SPECIAL).tips ?? []))
  } else {
    const typeLore = getNodeTypeLore(typeForLore)
    paragraphs.push(typeLore.summary)
    tips.push(...(typeLore.tips ?? []))
  }

  if (node.eventCleared) {
    paragraphs.push('当前显示为已清除：事件已处理，地图上按空地渲染。')
  }

  /** @type {string[]} */
  const shopLines = []
  /** @type {ShopDetailState | null} */
  let shopState = null
  if (typeForLore === NODE_TYPE.SHOP || node.rawType === NODE_TYPE.SHOP) {
    const shop = opts.shop ?? null
    shopState = shop
    if (!shop || !shop.entered) {
      shopLines.push('本商店未进入（点击进入商店后可同步货架）')
    }
  }

  /** @type {string[]} */
  const statusLines = []
  if (node.isCurrent) statusLines.push('当前位置')
  if (node.hasMiasma) statusLines.push('瘴气笼罩（is_shrinking）')
  if (node.isVisited) statusLines.push('已访问')
  if (node.isQuestCheck) statusLines.push('任务相关格')

  const typeLine = (() => {
    const base = node.eventCleared
      ? `${typeMeta.name}（原始 type ${node.rawType} · 已清除）`
      : `${typeMeta.name}（type ${node.displayType}）`
    if (!isSpecial) return base
    const sid =
      node.specialIncidentId != null
        ? `special_incident_id ${node.specialIncidentId}`
        : 'special_incident_id 无'
    return `${base} · ${sid}`
  })()

  const debugText = [
    `node_id: ${node.id}`,
    `position: (${node.x}, ${node.y})`,
    `node_type: ${node.rawType} → display: ${node.displayType}`,
    `label: ${node.label}`,
    `special_incident_id: ${node.specialIncidentId ?? 'null'}`,
    `adjacent: [${node.adjacentIds.join(', ')}]`,
    `is_shrinking: ${node.isShrinking}`,
    `has_miasma: ${node.hasMiasma}`,
    `is_visited: ${node.isVisited}`,
    `event_cleared: ${node.eventCleared}`,
    `is_current: ${node.isCurrent}`,
    `is_quest_check: ${node.isQuestCheck}`,
  ].join('\n')

  const tipSet = [...new Set(tips)]

  return {
    title,
    typeLine,
    paragraphs,
    tips: tipSet,
    statusLines,
    shopLines,
    shop: shopState,
    debugText,
  }
}

/**
 * 渲染到详情容器（不含 debug）
 * @param {HTMLElement} root
 * @param {NodeDetailView | null} view
 */
export function renderNodeDetail(root, view) {
  root.replaceChildren()
  if (!view) {
    const p = document.createElement('p')
    p.className = 'node-detail-empty'
    p.textContent = '点击地图节点查看详情'
    root.append(p)
    return
  }

  const title = document.createElement('h3')
  title.className = 'node-detail-title'
  title.textContent = view.title
  root.append(title)

  const typeLine = document.createElement('p')
  typeLine.className = 'node-detail-type'
  typeLine.textContent = view.typeLine
  root.append(typeLine)

  if (view.statusLines.length) {
    const status = document.createElement('p')
    status.className = 'node-detail-status'
    status.textContent = view.statusLines.join(' · ')
    root.append(status)
  }

  for (const text of view.paragraphs) {
    const p = document.createElement('p')
    p.className = 'node-detail-p'
    p.textContent = text
    root.append(p)
  }

  if (view.shopLines?.length) {
    const box = document.createElement('div')
    box.className = 'node-detail-shop'
    for (const text of view.shopLines) {
      const p = document.createElement('p')
      p.className = 'node-detail-shop-line'
      p.textContent = text
      box.append(p)
    }
    root.append(box)
  }

  if (view.shop?.entered && view.shop.sections?.length) {
    const box = document.createElement('div')
    box.className = 'node-detail-shop is-shelf'
    if (view.shop.coinAmount != null) {
      const coin = document.createElement('p')
      coin.className = 'node-detail-shop-coin'
      coin.textContent = `持有货币 ${view.shop.coinAmount}`
      box.append(coin)
    }
    for (const section of view.shop.sections) {
      const h = document.createElement('h4')
      h.className = 'node-detail-shop-heading'
      h.textContent = section.title
      box.append(h)
      const ul = document.createElement('ul')
      ul.className = 'node-detail-shop-list'
      for (const line of section.lines) {
        const li = document.createElement('li')
        li.className = line.available
          ? 'node-detail-shop-item'
          : 'node-detail-shop-item is-sold'
        const name = document.createElement('span')
        name.className = 'node-detail-shop-name'
        name.textContent = line.name
        const price = document.createElement('span')
        price.className = 'node-detail-shop-price'
        price.textContent = line.priceLabel
        li.append(name, price)
        ul.append(li)
      }
      box.append(ul)
    }
    root.append(box)
  }

  if (view.tips.length) {
    const ul = document.createElement('ul')
    ul.className = 'node-detail-tips'
    for (const tip of view.tips) {
      const li = document.createElement('li')
      li.textContent = tip
      ul.append(li)
    }
    root.append(ul)
  }
}
