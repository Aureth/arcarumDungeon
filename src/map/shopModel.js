/**
 * 商店货架解析（来源：store.har）
 *
 * 流程摘要：
 * 1. move_node → 商店格（node_type=8）
 * 2. proceed_node_event ×N
 * 3. GET /arcarum3/dungeon/content/shop_index  — 壳页 + option（币、立绘、台词）
 * 4. GET /rest/.../dungeon_shop_lineup/1      — 导本 Tab
 * 5. GET /rest/.../dungeon_shop_lineup/2      — 道具 Tab
 * 6. POST purchase_dungeon_shop_item           — { lineup_id, num }
 * 7. （卷轴类）proceed_node_event_unlock_*
 * 8. POST finish_dungeon_shop → content/index → finish_node_event
 */

/** 货架 Tab：1=导本，2=道具 */
export const SHOP_TAB = {
  BOOK: 1,
  ITEM: 2,
}

/**
 * item_type（字符串数字）
 * 1 武器卷 2 召唤卷 3 角色卷 4 导本效果 6 删除导本效果
 */
export const SHOP_ITEM_TYPE = {
  WEAPON_SCROLL: '1',
  SUMMON_SCROLL: '2',
  FELLOW_SCROLL: '3',
  BOOK_EFFECT: '4',
  BOOK_REMOVE: '6',
}

/** 商品日文名 / item_type → 面板展示名 */
const SHOP_ITEM_DISPLAY_NAME = {
  ウェポン・スクロール: '武器卷轴',
  サモン・スクロール: '召唤卷轴',
  フェロー・スクロール: '角色卷轴',
  [SHOP_ITEM_TYPE.WEAPON_SCROLL]: '武器卷轴',
  [SHOP_ITEM_TYPE.SUMMON_SCROLL]: '召唤卷轴',
  [SHOP_ITEM_TYPE.FELLOW_SCROLL]: '角色卷轴',
  導本効果削除: '导本效果删除',
}

/**
 * @param {string} rawName
 * @param {string} itemType
 */
function shopItemDisplayName(rawName, itemType) {
  if (SHOP_ITEM_DISPLAY_NAME[rawName]) return SHOP_ITEM_DISPLAY_NAME[rawName]
  if (SHOP_ITEM_DISPLAY_NAME[itemType]) return SHOP_ITEM_DISPLAY_NAME[itemType]
  return rawName
}

/**
 * @typedef {object} ShopLineupItem
 * @property {number} lineupId
 * @property {string} itemType
 * @property {string} name
 * @property {string} comment
 * @property {number} price
 * @property {number} stockNum  库存；`stock_num > 0` 未购，`=== 0` 已购
 * @property {boolean} canPurchase  当前是否可买（钱够等）；**不是**库存/已购判定
 * @property {string} [itemImage]
 * @property {number} [statusId]
 * @property {number} [iconCategory]
 * @property {number} [iconType]
 * @property {number} [rarity]
 * @property {unknown} [raw]
 */

/**
 * @typedef {object} ShopShelf
 * @property {number | null} nodeId
 * @property {number | null} coinAmount
 * @property {boolean} isAllPurchased
 * @property {ShopLineupItem[]} books
 * @property {ShopLineupItem[]} items
 * @property {boolean} entered
 */

/**
 * @param {unknown} raw
 * @returns {ShopLineupItem | null}
 */
export function normalizeShopItem(raw) {
  if (!raw || typeof raw !== 'object') return null
  const o = /** @type {Record<string, unknown>} */ (raw)
  const lineupId = Number(o.lineup_id)
  if (!Number.isFinite(lineupId)) return null

  const itemType = String(o.item_type ?? '')
  const rawName =
    String(o.name || o.item_name || '')
      .replace(/@@/g, '')
      .trim() || `商品#${lineupId}`
  const name = shopItemDisplayName(rawName, itemType)
  const comment = String(o.comment || o.item_comment || '')
    .replace(/@@/g, '')
    .replace(/<br\s*\/?>/gi, '\n')

  return {
    lineupId,
    itemType,
    name,
    comment,
    price: Number(o.price) || 0,
    stockNum: Number(o.stock_num) || 0,
    canPurchase: Boolean(o.can_purchase),
    itemImage: o.item_image ? String(o.item_image) : undefined,
    statusId: o.status_id != null ? Number(o.status_id) : undefined,
    iconCategory: o.icon_category != null ? Number(o.icon_category) : undefined,
    iconType: o.icon_type != null ? Number(o.icon_type) : undefined,
    rarity: o.rarity != null ? Number(o.rarity) : undefined,
    raw: o,
  }
}

/**
 * @param {unknown} payload  lineup 响应 `{ item_list: [...] }`
 * @returns {ShopLineupItem[]}
 */
export function parseShopLineup(payload) {
  if (!payload || typeof payload !== 'object') return []
  const list = /** @type {Record<string, unknown>} */ (payload).item_list
  if (!Array.isArray(list)) return []
  /** @type {ShopLineupItem[]} */
  const out = []
  for (const row of list) {
    const item = normalizeShopItem(row)
    if (item) out.push(item)
  }
  return out
}

/**
 * @param {string} url
 * @returns {1 | 2 | null}
 */
export function parseShopLineupTab(url) {
  let path = url
  try {
    if (url.startsWith('http')) path = new URL(url).pathname
  } catch {
    /* keep */
  }
  const m = path.match(/\/dungeon_shop_lineup\/(\d+)\b/i)
  if (!m) return null
  const n = Number(m[1])
  if (n === 1 || n === 2) return /** @type {1 | 2} */ (n)
  return null
}

/**
 * @param {unknown} payload  shop_index 整包
 */
export function parseShopIndexOption(payload) {
  if (!payload || typeof payload !== 'object') return null
  const option = /** @type {Record<string, unknown>} */ (payload).option
  if (!option || typeof option !== 'object') return null
  const o = /** @type {Record<string, unknown>} */ (option)
  return {
    dungeonName: o.dungeon_name != null ? String(o.dungeon_name) : null,
    coinAmount: o.coin_amount != null ? Number(o.coin_amount) : null,
    isAllPurchased: Boolean(o.is_all_purchased),
    backGroundImageId: o.back_ground_image_id
      ? String(o.back_ground_image_id)
      : null,
    characterImageId: o.character_image_id
      ? String(o.character_image_id)
      : null,
    deckId: o.deck_id != null ? Number(o.deck_id) : null,
  }
}

/**
 * @param {unknown} payload  purchase 响应
 */
export function parseShopPurchase(payload) {
  if (!payload || typeof payload !== 'object') return null
  const o = /** @type {Record<string, unknown>} */ (payload)
  return {
    beforeCoin: Number(o.before_coin) || 0,
    afterCoin: Number(o.after_coin) || 0,
    isAllPurchased: Boolean(o.is_all_purchased),
  }
}

/**
 * @returns {ShopShelf}
 */
export function emptyShopShelf(nodeId = null) {
  return {
    nodeId,
    coinAmount: null,
    isAllPurchased: false,
    books: [],
    items: [],
    entered: false,
  }
}

/**
 * 合并一次 lineup 响应进货架
 * @param {ShopShelf} shelf
 * @param {1 | 2} tab
 * @param {unknown} lineupPayload
 * @returns {ShopShelf}
 */
export function mergeShopLineup(shelf, tab, lineupPayload) {
  const items = parseShopLineup(lineupPayload)
  return {
    ...shelf,
    entered: true,
    books: tab === SHOP_TAB.BOOK ? items : shelf.books,
    items: tab === SHOP_TAB.ITEM ? items : shelf.items,
  }
}

/**
 * @param {ShopShelf} shelf
 * @param {unknown} shopIndexPayload
 */
export function mergeShopIndex(shelf, shopIndexPayload) {
  const opt = parseShopIndexOption(shopIndexPayload)
  if (!opt) return shelf
  return {
    ...shelf,
    entered: true,
    coinAmount: opt.coinAmount ?? shelf.coinAmount,
    isAllPurchased: opt.isAllPurchased,
  }
}

/**
 * @param {ShopShelf} shelf
 * @param {unknown} purchasePayload
 */
export function mergeShopPurchase(shelf, purchasePayload) {
  const p = parseShopPurchase(purchasePayload)
  if (!p) return shelf
  return {
    ...shelf,
    coinAmount: p.afterCoin,
    isAllPurchased: p.isAllPurchased,
  }
}

/**
 * 尚未购买：以 `stock_num > 0` 判定有库存（勿用 can_purchase）
 * @param {ShopShelf} shelf
 * @returns {ShopLineupItem[]}
 */
export function listUnpurchased(shelf) {
  return [...shelf.books, ...shelf.items].filter((it) => it.stockNum > 0)
}

/**
 * 供节点详情展示
 * @param {ShopShelf | null | undefined} shelf
 * @returns {{
 *   entered: boolean,
 *   coinAmount?: number | null,
 *   sections?: { title: string, lines: { name: string, priceLabel: string, available: boolean }[] }[],
 *   unpurchased?: string[],
 * }}
 */
export function toShopDetailState(shelf) {
  if (!shelf?.entered) return { entered: false, unpurchased: [] }

  /**
   * @param {ShopLineupItem[]} items
   */
  function linesOf(items) {
    return items.map((it) => {
      const inStock = it.stockNum > 0
      return {
        name: it.name,
        priceLabel: inStock ? String(it.price) : '已购',
        available: inStock,
      }
    })
  }

  const sections = [
    { title: '导本', lines: linesOf(shelf.books) },
    { title: '道具', lines: linesOf(shelf.items) },
  ].filter((s) => s.lines.length > 0)

  return {
    entered: true,
    coinAmount: shelf.coinAmount,
    sections,
    unpurchased: listUnpurchased(shelf).map(
      (it) => `${it.name}（${it.price}）`,
    ),
  }
}
