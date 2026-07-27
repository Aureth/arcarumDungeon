const KEY_LATEST = 'latestDungeonPayload'
const KEY_PANEL_WINDOW_ID = 'panelWindowId'
const KEY_LISTEN_TAB_ID = 'listenTabId'
const KEY_LISTEN_ENABLED = 'listenEnabled'
/** @type {Record<string, import('../map/shopModel.js').ShopShelf>} nodeId -> shelf */
const KEY_SHOP_BY_NODE = 'shopByNodeId'
/** 跨局累积的导本对照表 statusId → SpellbookDef */
const KEY_SPELLBOOK_CATALOG = 'spellbookCatalog'
/** 本局持有导本（结算时清空，目录保留） */
const KEY_SPELLBOOK_OWNED = 'spellbookOwned'
/** 本局 party_status 快照（结算时清空） */
const KEY_PARTY_STATUS = 'partyStatus'
/** action_type=202 的可加入角色候选（选中后清空） */
const KEY_PARTY_RECRUIT_CANDIDATES = 'partyRecruitCandidates'

/**
 * @param {unknown} payload
 */
export async function saveLatestDungeon(payload) {
  await chrome.storage.local.set({
    [KEY_LATEST]: {
      receivedAt: Date.now(),
      payload,
    },
  })
}

export async function loadLatestDungeon() {
  const data = await chrome.storage.local.get(KEY_LATEST)
  return data[KEY_LATEST] ?? null
}

/** 清空本局地图、商店、持有导本与编队（结算后等待下一局；导本目录保留） */
export async function clearDungeonSession() {
  await chrome.storage.local.remove([
    KEY_LATEST,
    KEY_SHOP_BY_NODE,
    KEY_SPELLBOOK_OWNED,
    KEY_PARTY_STATUS,
    KEY_PARTY_RECRUIT_CANDIDATES,
  ])
}

/**
 * @param {Record<string, import('../map/spellbookModel.js').SpellbookDef>} catalog
 */
export async function saveSpellbookCatalog(catalog) {
  await chrome.storage.local.set({ [KEY_SPELLBOOK_CATALOG]: catalog })
}

/**
 * @returns {Promise<Record<string, import('../map/spellbookModel.js').SpellbookDef>>}
 */
export async function loadSpellbookCatalog() {
  const data = await chrome.storage.local.get(KEY_SPELLBOOK_CATALOG)
  return data[KEY_SPELLBOOK_CATALOG] ?? {}
}

/**
 * @param {import('../map/spellbookModel.js').SpellbookOwned[]} owned
 */
export async function saveSpellbookOwned(owned) {
  await chrome.storage.local.set({ [KEY_SPELLBOOK_OWNED]: owned })
}

/**
 * @returns {Promise<import('../map/spellbookModel.js').SpellbookOwned[]>}
 */
export async function loadSpellbookOwned() {
  const data = await chrome.storage.local.get(KEY_SPELLBOOK_OWNED)
  return Array.isArray(data[KEY_SPELLBOOK_OWNED])
    ? data[KEY_SPELLBOOK_OWNED]
    : []
}

/**
 * @param {import('../map/partyModel.js').PartyMember[]} members
 */
export async function savePartyStatus(members) {
  await chrome.storage.local.set({ [KEY_PARTY_STATUS]: members })
}

/**
 * @returns {Promise<import('../map/partyModel.js').PartyMember[]>}
 */
export async function loadPartyStatus() {
  const data = await chrome.storage.local.get(KEY_PARTY_STATUS)
  return Array.isArray(data[KEY_PARTY_STATUS]) ? data[KEY_PARTY_STATUS] : []
}

/**
 * @param {import('../map/partyModel.js').PartyRecruitCandidate[]} candidates
 */
export async function savePartyRecruitCandidates(candidates) {
  await chrome.storage.local.set({
    [KEY_PARTY_RECRUIT_CANDIDATES]: candidates,
  })
}

/**
 * @returns {Promise<import('../map/partyModel.js').PartyRecruitCandidate[]>}
 */
export async function loadPartyRecruitCandidates() {
  const data = await chrome.storage.local.get(KEY_PARTY_RECRUIT_CANDIDATES)
  return Array.isArray(data[KEY_PARTY_RECRUIT_CANDIDATES])
    ? data[KEY_PARTY_RECRUIT_CANDIDATES]
    : []
}

export async function clearPartyRecruitCandidates() {
  await chrome.storage.local.remove(KEY_PARTY_RECRUIT_CANDIDATES)
}

/**
 * @param {Record<string, import('../map/shopModel.js').ShopShelf>} map
 */
export async function saveShopByNode(map) {
  await chrome.storage.local.set({ [KEY_SHOP_BY_NODE]: map })
}

/**
 * @returns {Promise<Record<string, import('../map/shopModel.js').ShopShelf>>}
 */
export async function loadShopByNode() {
  const data = await chrome.storage.local.get(KEY_SHOP_BY_NODE)
  return data[KEY_SHOP_BY_NODE] ?? {}
}

/**
 * @param {number | null} windowId
 */
export async function savePanelWindowId(windowId) {
  await chrome.storage.local.set({ [KEY_PANEL_WINDOW_ID]: windowId })
}

export async function loadPanelWindowId() {
  const data = await chrome.storage.local.get(KEY_PANEL_WINDOW_ID)
  return data[KEY_PANEL_WINDOW_ID] ?? null
}

/**
 * @param {number | null} tabId
 */
export async function saveListenTabId(tabId) {
  await chrome.storage.local.set({ [KEY_LISTEN_TAB_ID]: tabId })
}

export async function loadListenTabId() {
  const data = await chrome.storage.local.get(KEY_LISTEN_TAB_ID)
  return data[KEY_LISTEN_TAB_ID] ?? null
}

/**
 * @param {boolean} enabled
 */
export async function saveListenEnabled(enabled) {
  await chrome.storage.local.set({ [KEY_LISTEN_ENABLED]: enabled })
}

export async function loadListenEnabled() {
  const data = await chrome.storage.local.get(KEY_LISTEN_ENABLED)
  return Boolean(data[KEY_LISTEN_ENABLED])
}
