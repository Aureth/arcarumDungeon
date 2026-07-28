/**
 * 跨环境消息协议（content / background / panel）
 */

export const MSG = {
  PING: 'PING',
  OPEN_PANEL: 'OPEN_PANEL',
  DUNGEON_PAYLOAD: 'DUNGEON_PAYLOAD',
  /** 本局结束（结算 redirect / result）：清空地图与商店 */
  DUNGEON_SESSION_ENDED: 'DUNGEON_SESSION_ENDED',
  AJAX_CAPTURED: 'AJAX_CAPTURED',
  ENABLE_AJAX_LISTEN: 'ENABLE_AJAX_LISTEN',
  DISABLE_AJAX_LISTEN: 'DISABLE_AJAX_LISTEN',
  START_NETWORK_LISTEN: 'START_NETWORK_LISTEN',
  STOP_NETWORK_LISTEN: 'STOP_NETWORK_LISTEN',
  LISTEN_STATUS: 'LISTEN_STATUS',
  GET_LATEST_DUNGEON: 'GET_LATEST_DUNGEON',
  LATEST_DUNGEON: 'LATEST_DUNGEON',
  GET_ENTRY_GUIDE: 'GET_ENTRY_GUIDE',
  ENTRY_GUIDE: 'ENTRY_GUIDE',
  /** 面板「重新检查」：清空本局地图后重新判定页面并启用监听 */
  RECHECK_PAGE: 'RECHECK_PAGE',
  /** 导本目录 / 本局持有有更新 */
  SPELLBOOK_UPDATED: 'SPELLBOOK_UPDATED',
  GET_SPELLBOOK_STATE: 'GET_SPELLBOOK_STATE',
  SPELLBOOK_STATE: 'SPELLBOOK_STATE',
  /** party_status 更新 */
  PARTY_STATUS_UPDATED: 'PARTY_STATUS_UPDATED',
  GET_PARTY_STATUS: 'GET_PARTY_STATUS',
  PARTY_STATUS: 'PARTY_STATUS',
}

/**
 * 启用监听的入口页：贤者肉鸽（#arcarum3 及子页，含地城）
 */
export const LISTEN_PAGE_HINT =
  'https://game.granbluefantasy.jp/#arcarum3'

/** @deprecated 同 LISTEN_PAGE_HINT；历史命名 */
export const DUNGEON_PAGE_HINT = LISTEN_PAGE_HINT

/** 可启用 ajax 监听：地址含 arcarum3（#arcarum3、#arcarum3/dungeon 等） */
export const LISTEN_PAGE_URL_RE = /arcarum3/i

/** 地城子页（引导文案区分用） */
export const DUNGEON_PAGE_URL_RE = /arcarum3\/dungeon/i

/**
 * 初始地图接口（进入地城页后页面会请求）
 * 例：https://game.granbluefantasy.jp/arcarum3/dungeon/content/index/0?...
 * 响应体含 option.dungeon.node_list
 */
export const DUNGEON_MAP_API_URL_RE =
  /\/arcarum3\/dungeon\/content\/index\//i

/**
 * 结算页（通关/失败）
 * 例：/arcarum3/dungeon/result/content/index
 */
export const DUNGEON_RESULT_API_URL_RE =
  /\/arcarum3\/dungeon\/result\/content\/index\b/i

/** 商店壳页：content/shop_index */
export const DUNGEON_SHOP_INDEX_URL_RE =
  /\/arcarum3\/dungeon\/content\/shop_index\b/i

/**
 * 不刷新时的移动 / 节点事件增量接口（见 moveproceed.har / dungeonEvents.js）
 * move_node、proceed_node_event*、finish_node_event、incident_choose、
 * spacebook_status_list（导本持有列表）、party_status（编队 HP）
 */
export const DUNGEON_REST_API_URL_RE =
  /\/rest\/arcarum3\/dungeon\/(move_node|proceed_node_event(?:_[a-z0-9_]+)?|finish_node_event|incident_choose|spacebook_status_list|party_status)\b/i

/**
 * 商店 REST：货架 / 购买 / 离开商店
 * dungeon_shop_lineup/{1|2}、purchase_dungeon_shop_item、finish_dungeon_shop
 */
export const DUNGEON_SHOP_REST_URL_RE =
  /\/rest\/arcarum3\/dungeon\/(dungeon_shop_lineup\/\d+|purchase_dungeon_shop_item|finish_dungeon_shop)\b/i

/**
 * 战斗行动结果。仅被动读取已发生战斗的响应，用于同步地城队伍 HP。
 * 路径与 Chrome-Extension-Tarou 已验证的战斗监听范围对齐。
 */
export const BATTLE_ACTION_API_URL_RE =
  /\/rest\/(?:raid|multiraid)\/(?:normal_attack_result|summon_result|fatal_chain_result|ability_result|group_gauge_action_result|temporary_item_result|event_temporary_item_result|user_recovery)\.json\b/i

/**
 * @param {string} url
 */
function pathnameOf(url) {
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return new URL(url).pathname
    }
  } catch {
    /* fall through */
  }
  return url
}

/**
 * 是否可在此标签启用 ajax 监听（#arcarum3 及子页）
 * @param {string} url
 */
export function isListenPageUrl(url) {
  if (!url || !isGameTabUrl(url)) return false
  return LISTEN_PAGE_URL_RE.test(url)
}

/**
 * 是否已在地城子页（#arcarum3/dungeon…；仅引导文案区分）
 * @param {string} url
 */
export function isDungeonPageUrl(url) {
  if (!url || !isGameTabUrl(url)) return false
  return DUNGEON_PAGE_URL_RE.test(url)
}

/**
 * @param {string} url 可为绝对或相对路径
 */
export function isDungeonMapApiUrl(url) {
  return DUNGEON_MAP_API_URL_RE.test(pathnameOf(url))
}

/**
 * @param {string} url
 */
export function isDungeonResultApiUrl(url) {
  return DUNGEON_RESULT_API_URL_RE.test(pathnameOf(url))
}

/**
 * content/index 在局结束后返回 `{ redirect: "#arcarum3/dungeon_result" }`
 * @param {unknown} payload
 */
export function isDungeonResultRedirect(payload) {
  if (!payload || typeof payload !== 'object') return false
  const redirect = /** @type {Record<string, unknown>} */ (payload).redirect
  if (typeof redirect !== 'string') return false
  return /dungeon_result/i.test(redirect)
}

/**
 * @param {string} url
 */
export function isDungeonShopIndexUrl(url) {
  return DUNGEON_SHOP_INDEX_URL_RE.test(pathnameOf(url))
}

/**
 * @param {string} url
 */
export function isDungeonRestApiUrl(url) {
  return DUNGEON_REST_API_URL_RE.test(pathnameOf(url))
}

/**
 * @param {string} url
 */
export function isDungeonShopRestUrl(url) {
  return DUNGEON_SHOP_REST_URL_RE.test(pathnameOf(url))
}

/**
 * 导本持有列表：GET /rest/.../spacebook_status_list（可带 ?filter_type=）
 * @param {string} url
 */
export function isSpacebookStatusListUrl(url) {
  return /\/rest\/arcarum3\/dungeon\/spacebook_status_list\b/i.test(
    pathnameOf(url),
  )
}

/**
 * 编队状态：GET /rest/.../party_status
 * @param {string} url
 */
export function isPartyStatusUrl(url) {
  return /\/rest\/arcarum3\/dungeon\/party_status\b/i.test(pathnameOf(url))
}

/**
 * @param {string} url
 */
export function isBattleActionApiUrl(url) {
  return BATTLE_ACTION_API_URL_RE.test(pathnameOf(url))
}

/**
 * 地图初始包、结算、商店壳/货架、或 move/proceed/finish 等增量接口
 * @param {string} url
 */
export function isDungeonAjaxUrl(url) {
  return (
    isDungeonMapApiUrl(url) ||
    isDungeonResultApiUrl(url) ||
    isDungeonRestApiUrl(url) ||
    isDungeonShopIndexUrl(url) ||
    isDungeonShopRestUrl(url)
  )
}

/**
 * 当前被动监听允许转发给 background 的全部接口。
 * @param {string} url
 */
export function isObservedAjaxUrl(url) {
  return isDungeonAjaxUrl(url) || isBattleActionApiUrl(url)
}

/**
 * @param {string} url
 */
export function isGameTabUrl(url) {
  try {
    const u = new URL(url)
    return (
      u.hostname.endsWith('granbluefantasy.jp') ||
      u.hostname === 'gbf.game.mbga.jp'
    )
  } catch {
    return false
  }
}
