import {
  LISTEN_PAGE_HINT,
  MSG,
  isBattleActionApiUrl,
  isDungeonMapApiUrl,
  isDungeonPageUrl,
  isDungeonRestApiUrl,
  isDungeonResultApiUrl,
  isDungeonResultRedirect,
  isDungeonShopIndexUrl,
  isDungeonShopRestUrl,
  isListenPageUrl,
  isObservedAjaxUrl,
  isSpacebookStatusListUrl,
  isPartyStatusUrl,
} from '../shared/messages.js'
import {
  applyDungeonEvent,
  classifyDungeonApiUrl,
  patchSavedMapPayload,
} from '../map/dungeonEvents.js'
import { extractDungeon } from '../map/mapModel.js'
import {
  emptyShopShelf,
  mergeShopIndex,
  mergeShopLineup,
  mergeShopPurchase,
  parseShopLineupTab,
} from '../map/shopModel.js'
import {
  applyOwnedDelta,
  collectSpellbookDefs,
  extractSpellbookActions,
  mergeSpellbookCatalog,
  normalizeSpellbookDef,
  parseSpacebookStatusList,
} from '../map/spellbookModel.js'
import { SPELLBOOK_CATALOG_SEED } from '../map/spellbookCatalog.seed.js'
import {
  applyBattlePartyHpUpdates,
  appendPendingPartyRecruit,
  extractPartyRecruitCandidates,
  extractPartyRecruitImageId,
  extractPartyStatusFromEvent,
  parsePartyStatus,
} from '../map/partyModel.js'
import {
  clearPartyRecruitCandidates,
  clearDungeonSession,
  loadLatestDungeon,
  loadListenTabId,
  loadPanelWindowId,
  loadPartyRecruitCandidates,
  loadPartyStatus,
  loadShopByNode,
  loadSpellbookCatalog,
  loadSpellbookOwned,
  saveLatestDungeon,
  saveListenTabId,
  savePanelWindowId,
  savePartyRecruitCandidates,
  savePartyStatus,
  saveShopByNode,
  saveSpellbookCatalog,
  saveSpellbookOwned,
} from '../shared/storage.js'

const PANEL_PATH = 'src/panel/index.html'
const PANEL_WIDTH = 1100
const PANEL_HEIGHT = 760

/** @type {{ kind: 'need_enter' | 'need_refresh' | 'listening' | 'no_game_tab', tabId: number | null, url: string | null, message: string } | null} */
let entryGuide = null

/**
 * 空目录时并入包内种子（samples/HAR 抽出）
 * @returns {Promise<Record<string, import('../map/spellbookModel.js').SpellbookDef>>}
 */
async function ensureSpellbookCatalog() {
  let catalog = await loadSpellbookCatalog()
  if (Object.keys(catalog).length) return catalog
  /** @type {import('../map/spellbookModel.js').SpellbookDef[]} */
  const defs = []
  for (const row of SPELLBOOK_CATALOG_SEED) {
    const def = normalizeSpellbookDef(row)
    if (def) defs.push(def)
  }
  if (!defs.length) return catalog
  catalog = mergeSpellbookCatalog(catalog, defs, { source: 'seed' }).catalog
  await saveSpellbookCatalog(catalog)
  console.debug('[arcarum] spellbook catalog seeded', defs.length)
  return catalog
}

/**
 * @returns {Promise<number | null>}
 */
async function currentDungeonNodeId() {
  const latest = await loadLatestDungeon()
  const wrapped = latest?.payload
  const root = wrapped?.payload ?? wrapped
  const dungeon = extractDungeon(root)
  if (!dungeon || typeof dungeon !== 'object') return null
  const id = /** @type {Record<string, unknown>} */ (dungeon).current_node_id
  return id != null ? Number(id) : null
}

/**
 * 从任意地城 AJAX 响应采集导本写入目录；spacebook_status_list / action 更新本局持有。
 * @param {string} url
 * @param {unknown} payload
 */
async function ingestSpellbookAjax(url, payload) {
  const kind = classifyDungeonApiUrl(url)
  const source = kind === 'other' ? url : kind
  const defs = collectSpellbookDefs(payload)
  const actions = extractSpellbookActions(payload)
  for (const list of [actions.gained, actions.removed, actions.choices]) {
    for (const d of list) {
      if (!defs.some((x) => x.statusId === d.statusId)) defs.push(d)
    }
  }

  let catalogChanged = false
  let ownedChanged = false
  let catalog = await ensureSpellbookCatalog()
  let owned = await loadSpellbookOwned()

  if (defs.length) {
    const merged = mergeSpellbookCatalog(catalog, defs, { source })
    if (merged.added || merged.updated) {
      catalog = merged.catalog
      catalogChanged = true
      await saveSpellbookCatalog(catalog)
      if (merged.added) {
        console.debug(
          '[arcarum] spellbook catalog +',
          merged.added,
          'upd',
          merged.updated,
        )
      }
    }
  }

  if (isSpacebookStatusListUrl(url)) {
    owned = parseSpacebookStatusList(payload)
    ownedChanged = true
    await saveSpellbookOwned(owned)
  } else if (actions.gained.length || actions.removed.length) {
    owned = applyOwnedDelta(owned, actions)
    ownedChanged = true
    await saveSpellbookOwned(owned)
  }

  if (!catalogChanged && !ownedChanged) return

  try {
    await chrome.runtime.sendMessage({
      type: MSG.SPELLBOOK_UPDATED,
      catalog,
      owned,
    })
  } catch {
    // panel may be closed
  }
}

/**
 * @param {string} url
 * @param {unknown} payload
 */
async function ingestShopAjax(url, payload) {
  const nodeId = await currentDungeonNodeId()
  if (nodeId == null) {
    console.debug('[arcarum] shop ajax without current node; ignored', url)
    return
  }

  const byNode = await loadShopByNode()
  const key = String(nodeId)
  let shelf = byNode[key] ?? emptyShopShelf(nodeId)
  shelf = { ...shelf, nodeId }

  if (isDungeonShopIndexUrl(url)) {
    shelf = mergeShopIndex(shelf, payload)
  } else if (/purchase_dungeon_shop_item\b/i.test(url)) {
    shelf = mergeShopPurchase(shelf, payload)
  } else if (/finish_dungeon_shop\b/i.test(url)) {
    // 离开商店：保留货架快照（已购不补货），仅标记
    shelf = { ...shelf, entered: true }
  } else {
    const tab = parseShopLineupTab(url)
    if (tab) shelf = mergeShopLineup(shelf, tab, payload)
    else return
  }

  byNode[key] = shelf
  await saveShopByNode(byNode)
  await ingestSpellbookAjax(url, payload)
}

/**
 * 保存并通知面板覆盖编队快照。
 *
 * @param {string} url
 * @param {import('../map/partyModel.js').PartyMember[]} members
 * @param {'party_status' | 'event_party_status' | 'event_recruit' | 'battle_action'} source
 */
async function publishPartyStatus(url, members, source) {
  await savePartyStatus(members)
  console.debug('[arcarum] party status', source, members.length, url)
  try {
    await chrome.runtime.sendMessage({
      type: MSG.PARTY_STATUS_UPDATED,
      members,
    })
  } catch {
    // panel may be closed
  }
}

/**
 * party_status：只更新编队快照，不改地图。
 *
 * @param {string} url
 * @param {unknown} payload
 */
async function ingestPartyStatusAjax(url, payload) {
  await publishPartyStatus(url, parsePartyStatus(payload), 'party_status')
}

/**
 * 战斗行动：合并已确认属于玩家角色的动作后 HP。
 *
 * @param {string} url
 * @param {unknown} payload
 */
async function ingestBattlePartyStatusAjax(url, payload) {
  const current = await loadPartyStatus()
  const next = applyBattlePartyHpUpdates(current, payload)
  if (next === current) return
  await publishPartyStatus(url, next, 'battle_action')
}

/**
 * 地城事件 action_type=300/301：采用 after_party_status 更新编队快照。
 *
 * @param {string} url
 * @param {unknown} payload
 */
async function ingestPartyStatusEventAjax(url, payload) {
  const members = extractPartyStatusFromEvent(payload)
  if (members == null) return
  await publishPartyStatus(url, members, 'event_party_status')
}

/**
 * 招募事件：action_type=202 保存候选；formation_voice 标识最终加入者。
 * 部分事件只返回 formation_voice，此时也先追加无 HP / user_npc_id 的待同步成员。
 * 招募确认响应不含 HP，先追加待同步角色，后续完整 party_status 再覆盖。
 *
 * @param {string} url
 * @param {unknown} payload
 */
async function ingestPartyRecruitEventAjax(url, payload) {
  let candidates = extractPartyRecruitCandidates(payload)
  if (candidates != null) {
    await savePartyRecruitCandidates(candidates)
    console.debug('[arcarum] party recruit candidates', candidates.length, url)
  }

  const imageId = extractPartyRecruitImageId(payload)
  if (!imageId) return
  if (candidates == null) candidates = await loadPartyRecruitCandidates()

  const current = await loadPartyStatus()
  const next = appendPendingPartyRecruit(current, imageId, candidates)
  await clearPartyRecruitCandidates()
  if (next.length === current.length) return
  await publishPartyStatus(url, next, 'event_recruit')
}

/**
 * 结算 / redirect / 手动重新检查：清空地图与商店，通知面板。
 * @param {'redirect' | 'result' | 'recheck'} reason
 * @param {string} [url]
 */
async function endDungeonSession(reason, url = '') {
  await clearDungeonSession()
  console.debug('[arcarum] dungeon session ended', reason, url)
  try {
    await chrome.runtime.sendMessage({
      type: MSG.DUNGEON_SESSION_ENDED,
      reason,
      url: url || null,
    })
  } catch {
    // panel may be closed
  }
}

/**
 * @param {string} url
 * @param {unknown} responseData
 * @param {unknown} [requestData]
 */
async function ingestDungeonAjax(url, responseData, requestData = null) {
  if (!isObservedAjaxUrl(url)) return

  let payload = responseData
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload)
    } catch (err) {
      console.debug('[arcarum] ajax JSON parse failed', url, err)
      return
    }
  }
  if (!payload || typeof payload !== 'object') return

  if (isBattleActionApiUrl(url)) {
    await ingestBattlePartyStatusAjax(url, payload)
    return
  }

  // 局结束：content/index → redirect，或直接拉结算页
  if (isDungeonResultApiUrl(url)) {
    await endDungeonSession('result', url)
    return
  }
  if (isDungeonMapApiUrl(url) && isDungeonResultRedirect(payload)) {
    await endDungeonSession('redirect', url)
    return
  }

  if (isDungeonShopIndexUrl(url) || isDungeonShopRestUrl(url)) {
    await ingestShopAjax(url, payload)
    return
  }

  // 导本列表：只更新持有/目录，不改地图
  if (isSpacebookStatusListUrl(url)) {
    await ingestSpellbookAjax(url, payload)
    return
  }

  // 编队 HP：只更新快照，不改地图
  if (isPartyStatusUrl(url)) {
    await ingestPartyStatusAjax(url, payload)
    return
  }

  // 回复/扣血事件可在 action_type=300/301 内直接更新 HP。
  // 独立于地图合并，确保尚无 content/index 快照时也不会漏掉。
  await ingestPartyStatusEventAjax(url, payload)
  await ingestPartyRecruitEventAjax(url, payload)

  let req = requestData
  if (typeof req === 'string') {
    try {
      req = JSON.parse(req)
    } catch {
      req = requestData
    }
  }

  let outPayload = payload
  let outUrl = url

  if (isDungeonRestApiUrl(url)) {
    const latest = await loadLatestDungeon()
    const wrapped = latest?.payload
    const savedRoot = wrapped?.payload ?? wrapped
    if (!savedRoot) {
      console.debug('[arcarum] rest event before map index; ignored', url)
      await ingestSpellbookAjax(url, payload)
      return
    }
    const kind = classifyDungeonApiUrl(url)
    const patched = patchSavedMapPayload(savedRoot, (dungeon) =>
      applyDungeonEvent(
        dungeon,
        kind,
        /** @type {Record<string, unknown>} */ (payload),
        req,
      ),
    )
    if (!patched) {
      console.debug('[arcarum] failed to patch dungeon from', url)
      await ingestSpellbookAjax(url, payload)
      return
    }
    outPayload = patched
    outUrl = wrapped?.url ?? latest?.url ?? url
  } else if (!isDungeonMapApiUrl(url)) {
    return
  }

  await ingestSpellbookAjax(url, payload)
  await saveLatestDungeon({ url: outUrl, payload: outPayload })
  try {
    await chrome.runtime.sendMessage({
      type: MSG.DUNGEON_PAYLOAD,
      url: outUrl,
      payload: outPayload,
    })
  } catch {
    // panel may be closed
  }
}

/**
 * @returns {Promise<{ tabId: number, url: string } | null>}
 */
async function findDungeonPageTab() {
  const tabs = await chrome.tabs.query({})
  /** @type {{ tabId: number, url: string } | null} */
  let arcarumHit = null
  for (const tab of tabs) {
    if (tab.id == null || !tab.url) continue
    if (isDungeonPageUrl(tab.url)) {
      return { tabId: tab.id, url: tab.url }
    }
    if (!arcarumHit && isListenPageUrl(tab.url)) {
      arcarumHit = { tabId: tab.id, url: tab.url }
    }
  }
  if (arcarumHit) return arcarumHit
  const game = tabs.find(
    (t) =>
      t.id != null &&
      t.url &&
      (t.url.includes('granbluefantasy.jp') ||
        t.url.includes('gbf.game.mbga.jp')),
  )
  if (game?.id != null && game.url) {
    return { tabId: game.id, url: game.url }
  }
  return null
}

/**
 * 经 scripting 注入/调用 content（同 isolated world 共享 `__arcarumContent`）。
 * 避免 tabs.sendMessage 在扩展重载后「Receiving end does not exist」及注入竞态。
 * @param {number} tabId
 * @param {'enable' | 'disable' | 'status'} method
 */
async function callContentApi(tabId, method) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['src/content/passive.js'],
      world: 'ISOLATED',
    })
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'ISOLATED',
      args: [method],
      func: async (apiMethod) => {
        const api = globalThis.__arcarumContent
        if (!api || typeof api[apiMethod] !== 'function') {
          return { ok: false, error: 'no_content_api' }
        }
        return await api[apiMethod]()
      },
    })
    const result = results?.[0]?.result
    if (result == null) {
      return {
        ok: false,
        error: 'no_content_script',
        hint: '请刷新游戏页后再点开插件（需加载 content script）',
      }
    }
    return result
  } catch (err) {
    console.debug('[arcarum] callContentApi failed', tabId, method, err)
    return {
      ok: false,
      error: 'inject_failed',
      hint: '无法注入 content script，请刷新游戏页后再点开插件',
    }
  }
}

/**
 * 仅在已有 content 时关闭监听；不强制注入，也不打 sendMessage 噪音日志。
 * @param {number} tabId
 */
async function tryDisableContent(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'ISOLATED',
      func: async () => {
        const api = globalThis.__arcarumContent
        if (api?.disable) await api.disable()
      },
    })
  } catch {
    // 非游戏页 / 无权限 / 标签已关
  }
}

/**
 * 在 arcarum3 页启用 ajaxSuccess 注入监听。
 * @param {number} tabId
 */
async function startListenOnTab(tabId) {
  const tab = await chrome.tabs.get(tabId)
  if (!tab.url || !isListenPageUrl(tab.url)) {
    return {
      ok: false,
      error: 'not_listen_page',
      hint: LISTEN_PAGE_HINT,
    }
  }
  const res = await callContentApi(tabId, 'enable')
  if (!res?.ok) {
    return {
      ok: false,
      error: res?.error || 'enable_failed',
      hint:
        res?.hint ||
        '请刷新游戏页后再点开插件（需加载 content script）',
    }
  }
  await saveListenTabId(tabId)
  await chrome.storage.local.set({ listenEnabled: true })
  return { ok: true, tabId }
}

async function stopListen() {
  const tabId = await loadListenTabId()
  if (tabId != null) await tryDisableContent(tabId)
  const tabs = await chrome.tabs.query({
    url: ['*://*.granbluefantasy.jp/*', '*://gbf.game.mbga.jp/*'],
  })
  await Promise.all(
    tabs.map((t) =>
      t.id != null ? tryDisableContent(t.id) : Promise.resolve(),
    ),
  )
  await saveListenTabId(null)
  await chrome.storage.local.set({ listenEnabled: false })
  return { ok: true }
}

/**
 * 根据当前标签生成引导，并在地城页启用 ajax 监听。
 */
async function prepareEntryGuideAndMaybeListen() {
  const hit = await findDungeonPageTab()
  if (!hit) {
    entryGuide = {
      kind: 'no_game_tab',
      tabId: null,
      url: null,
      message:
        '未找到碧蓝幻想标签页。请先打开游戏，进入贤者肉鸽（#arcarum3）后再点开本插件。',
    }
    return entryGuide
  }

  if (!isListenPageUrl(hit.url)) {
    entryGuide = {
      kind: 'need_enter',
      tabId: hit.tabId,
      url: hit.url,
      message: `当前不在贤者肉鸽页面。\n请先进入：\n${LISTEN_PAGE_HINT}\n（地址需包含 arcarum3）\n建议在进入地城前开启，以免错过 content/index/0。`,
    }
    await stopListen()
    return entryGuide
  }

  const started = await startListenOnTab(hit.tabId)
  const onDungeon = isDungeonPageUrl(hit.url)
  entryGuide = {
    kind: 'need_refresh',
    tabId: hit.tabId,
    url: hit.url,
    message: started.ok
      ? onDungeon
        ? '已在地城页，ajax 监听已开启（jQuery ajaxSuccess）。\n请刷新该游戏页以捕获：\n/arcarum3/dungeon/content/index/0'
        : '已在贤者肉鸽（#arcarum3）页，ajax 监听已开启。\n请进入地城（#arcarum3/dungeon）；进入时会请求 content/index/0。'
      : `无法在当前页启用监听：${started.error}\n${started.hint || ''}\n请先刷新游戏页，再点击本插件。`,
  }
  return entryGuide
}

export async function openPanelWindow() {
  const existingId = await loadPanelWindowId()
  if (existingId != null) {
    try {
      const win = await chrome.windows.get(existingId)
      if (win?.id != null) {
        await chrome.windows.update(win.id, { focused: true })
        return win.id
      }
    } catch {
      await savePanelWindowId(null)
    }
  }

  const win = await chrome.windows.create({
    url: chrome.runtime.getURL(PANEL_PATH),
    type: 'popup',
    width: PANEL_WIDTH,
    height: PANEL_HEIGHT,
    focused: true,
  })
  await savePanelWindowId(win.id ?? null)
  return win.id ?? null
}

chrome.action.onClicked.addListener(() => {
  void (async () => {
    const guide = await prepareEntryGuideAndMaybeListen()
    await openPanelWindow()
    try {
      await chrome.runtime.sendMessage({ type: MSG.ENTRY_GUIDE, guide })
    } catch {
      // panel loading
    }
  })()
})

chrome.windows.onRemoved.addListener((windowId) => {
  void (async () => {
    const id = await loadPanelWindowId()
    if (id === windowId) await savePanelWindowId(null)
  })()
})

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type
  ;(async () => {
    switch (type) {
      case MSG.OPEN_PANEL: {
        const guide = await prepareEntryGuideAndMaybeListen()
        sendResponse({
          ok: true,
          windowId: await openPanelWindow(),
          guide,
        })
        break
      }
      case MSG.RECHECK_PAGE: {
        await endDungeonSession('recheck')
        const guide = await prepareEntryGuideAndMaybeListen()
        try {
          await chrome.runtime.sendMessage({ type: MSG.ENTRY_GUIDE, guide })
        } catch {
          /* panel may be applying SESSION_ENDED */
        }
        sendResponse({
          ok: true,
          windowId: await openPanelWindow(),
          guide,
        })
        break
      }
      case MSG.GET_ENTRY_GUIDE:
        if (!entryGuide) await prepareEntryGuideAndMaybeListen()
        sendResponse({ type: MSG.ENTRY_GUIDE, guide: entryGuide })
        break
      case MSG.AJAX_CAPTURED:
        await ingestDungeonAjax(
          message.url,
          message.responseData,
          message.requestData ?? null,
        )
        sendResponse({ ok: true })
        break
      case MSG.START_NETWORK_LISTEN: {
        const tabId = message.tabId ?? sender.tab?.id
        if (tabId == null) {
          sendResponse({ ok: false, error: 'no_tab' })
          break
        }
        const result = await startListenOnTab(tabId)
        if (result.ok) {
          entryGuide = {
            kind: 'need_refresh',
            tabId,
            url: (await chrome.tabs.get(tabId)).url ?? null,
            message:
              'ajax 监听已开启。请进入或刷新地城页以捕获 /arcarum3/dungeon/content/index/0。',
          }
        }
        sendResponse(result)
        break
      }
      case MSG.STOP_NETWORK_LISTEN:
        sendResponse(await stopListen())
        break
      case MSG.LISTEN_STATUS: {
        const tabId = await loadListenTabId()
        const enabled = (await chrome.storage.local.get('listenEnabled'))
          .listenEnabled
        sendResponse({
          ok: true,
          listening: Boolean(enabled),
          tabId,
        })
        break
      }
      case MSG.GET_LATEST_DUNGEON:
        sendResponse({
          type: MSG.LATEST_DUNGEON,
          data: await loadLatestDungeon(),
        })
        break
      case MSG.GET_SPELLBOOK_STATE:
        sendResponse({
          type: MSG.SPELLBOOK_STATE,
          catalog: await ensureSpellbookCatalog(),
          owned: await loadSpellbookOwned(),
        })
        break
      case MSG.GET_PARTY_STATUS:
        sendResponse({
          type: MSG.PARTY_STATUS,
          members: await loadPartyStatus(),
        })
        break
      case MSG.DUNGEON_PAYLOAD:
        await saveLatestDungeon({
          url: message.url ?? null,
          payload: message.payload,
        })
        sendResponse({ ok: true })
        break
      case MSG.PING:
        sendResponse({ ok: true, pong: true })
        break
      default:
        sendResponse({ ok: false, error: 'unknown_type' })
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: String(err?.message || err) })
  })
  return true
})
