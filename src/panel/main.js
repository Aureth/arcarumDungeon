import {
  buildDungeonMap,
  buildNodeDetailView,
  createAssetResolver,
  displayTurnNumber,
  emptyShopShelf,
  extractDungeon,
  formatMiasmaProgressText,
  listSpellbookCatalog,
  mergeShopIndex,
  mergeShopLineup,
  mergeSpellbookCatalog,
  normalizeSpellbookDef,
  parsePartyStatus,
  partyPortraitUrl,
  renderDungeonMap,
  renderNodeDetail,
  renderNodeTypeList,
  spellbookCatalogToCsv,
  spellbookRarityLabel,
  toShopDetailState,
} from '../map/index.js'
import { SPELLBOOK_CATALOG_SEED } from '../map/spellbookCatalog.seed.js'
import { areAdjacent, summarizeRoute } from '../path/routePlan.js'
import {
  PRESET_LABEL,
  countRouteRewards,
  planRouteWithVias,
} from '../path/weightedRoute.js'
import { LISTEN_PAGE_HINT, MSG } from '../shared/messages.js'

const params = new URLSearchParams(location.search)
/** 开发预览：无扩展运行时，或显式 ?preview=1 */
const isPreview =
  params.has('preview') ||
  typeof chrome === 'undefined' ||
  !chrome?.runtime?.id
/** Debug：展示原始字段折叠区 */
const isDebug = params.has('debug')

if (isPreview) document.body.classList.add('is-preview')

const mapEl = document.getElementById('map')
const titleEl = document.getElementById('map-title')
const turnEl = document.getElementById('map-turn')
const subEl = document.getElementById('map-sub')
const detailEl = document.getElementById('node-detail')
const detailDebugWrapEl = document.getElementById('node-debug')
const detailDebugEl = document.getElementById('detail-debug')
const progressTextEl = document.getElementById('progress-text')
const progressPointValueEl = document.getElementById('progress-point-value')
const progressMiasmaEl = document.querySelector('.progress-row.is-miasma')
const progressMiasmaTextEl = document.getElementById('progress-miasma-text')
const nodeListEl = document.getElementById('node-list')
const statusEl = document.getElementById('status')
const guideEl = document.getElementById('guide')
const btnRecheck = document.getElementById('btn-recheck')
const btnStop = document.getElementById('btn-stop')
const btnPreviewDay1 = document.getElementById('btn-preview-day1')
const btnPreviewDay2 = document.getElementById('btn-preview-day2')
const previewControls = document.querySelector('.preview-controls')
const btnRouteManual = document.getElementById('btn-route-manual')
const btnRouteUndo = document.getElementById('btn-route-undo')
const btnRouteClear = document.getElementById('btn-route-clear')
const routePresetButtons = [
  ...document.querySelectorAll('.route-preset[data-preset]'),
]
const routeHintEl = document.getElementById('route-hint')
const routeStatsEl = document.getElementById('route-stats')
const spellbookOwnedEl = document.getElementById('spellbook-owned')
const spellbookCatalogEl = document.getElementById('spellbook-catalog')
const btnExportSpellbookJson = document.getElementById('btn-export-spellbook-json')
const btnExportSpellbookCsv = document.getElementById('btn-export-spellbook-csv')
const partyBodyEl = document.getElementById('party-body')
const tabButtons = [...document.querySelectorAll('.tab[data-tab]')]
const tabPanels = [...document.querySelectorAll('[data-tab-panel]')]

/**
 * 资源根：始终优先本地 / 扩展包 assets/。
 * 仅 ?assets=cdn 时走 akamaized。
 */
function resolveAssetBase() {
  if (params.get('assets') === 'cdn') return 'cdn'
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      return chrome.runtime.getURL('assets')
    }
  } catch {
    // ignore
  }
  return 'local'
}

const assetBase = resolveAssetBase()
const assets = createAssetResolver(assetBase)

/** @type {import('../map/mapModel.js').DungeonMap | null} */
let currentMap = null
/** @type {{ destroy: () => void, setHighlight: (f: import('../map/nodeTypeList.js').NodeHighlightFilter) => void, setRoutePath?: (ids: number[] | null, opts?: object) => void } | null} */
let handle = null
/** @type {import('../map/nodeTypeList.js').NodeHighlightFilter} */
let highlightFilter = null
/** @type {string | null} */
let selectedKey = null

/** @type {import('../path/weightedRoute.js').RoutePreset} */
let routePreset = 'short'
/** 自动规划目标；null 表示无规划 */
/** @type {number | null} */
let routeGoalId = null
/** 途经点（不含起点/终点） */
/** @type {number[]} */
let routeViaIds = []
/** 当前展示路径（含起点） */
/** @type {number[] | null} */
let routePath = null
/** 微调：只点相邻延伸/截断 */
let routeManual = false

/** 商店货架：nodeId → shelf（监听 lineup / purchase） */
/** @type {Record<string, import('../map/shopModel.js').ShopShelf>} */
let shopByNode = {}

/** @type {import('../map/mapModel.js').MapNode | null} */
let selectedDetailNode = null

/** @type {unknown | null} */
let previewDay1Payload = null
/** @type {unknown | null} */
let previewDay2Payload = null
/** @type {'day1' | 'day2'} */
let previewMode = 'day2'
/** @type {'map' | 'spellbook' | 'party'} */
let activeTab = 'map'

/**
 * @param {'map' | 'spellbook' | 'party'} tab
 */
function setActiveTab(tab) {
  activeTab = tab
  for (const btn of tabButtons) {
    const on = btn.dataset.tab === tab
    btn.classList.toggle('is-active', on)
    btn.setAttribute('aria-selected', on ? 'true' : 'false')
  }
  for (const panel of tabPanels) {
    const on = panel.dataset.tabPanel === tab
    panel.classList.toggle('is-active', on)
    panel.hidden = !on
  }
  // 切回地图时补一次尺寸，避免隐藏时 viewport 为 0
  if (tab === 'map' && currentMap) {
    paint()
  }
}

for (const btn of tabButtons) {
  btn.addEventListener('click', () => {
    const tab = /** @type {'map' | 'spellbook' | 'party'} */ (btn.dataset.tab)
    if (tab) setActiveTab(tab)
  })
}

/**
 * 编队页由 renderPartyPanel 刷新（不再依赖 dungeon.deck_id 占位）
 * @param {Record<string, unknown> | null} _dungeon
 */
function renderSideTabs(_dungeon) {
  renderPartyPanel()
}

/** @type {import('../map/partyModel.js').PartyMember[]} */
let partyMembers = []

function renderPartyPanel() {
  if (!partyBodyEl) return
  if (!partyMembers.length) {
    partyBodyEl.className = 'page-body muted'
    partyBodyEl.textContent = '等待 party_status…'
    return
  }
  partyBodyEl.className = 'page-body'
  const cards = partyMembers
    .map((m) => {
      const position = m.slot + 1
      const hasHp =
        m.hp != null &&
        m.maxHp != null &&
        Number.isFinite(Number(m.hp)) &&
        Number.isFinite(Number(m.maxHp))
      const hp = hasHp ? Number(m.hp) : null
      const maxHp = hasHp ? Number(m.maxHp) : null
      const label = m.pending
        ? '新成员'
        : m.isPc
          ? '主角'
          : `${position}号位`
      const portrait = partyPortraitUrl(m)
      const hpPercent =
        hasHp && maxHp > 0
          ? Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)))
          : 0
      const hpState =
        !hasHp
          ? 'is-pending'
          : hp <= 0
            ? 'is-dead'
            : hpPercent <= 25
              ? 'is-low-hp'
              : ''
      const statusHtml = hasHp
        ? `<div class="party-hp-line">
            <span class="party-hp-label">HP</span>
            <strong class="party-hp-current">${hp}</strong>
            <span class="party-hp-max">/ ${maxHp}</span>
          </div>
          <div
            class="party-hp-track"
            role="meter"
            aria-label="${escapeHtml(label)} HP"
            aria-valuemin="0"
            aria-valuemax="${maxHp}"
            aria-valuenow="${hp}"
          >
            <span class="party-hp-fill" style="width: ${hpPercent}%"></span>
          </div>
          <p class="party-hp-percent">${hpPercent}%</p>`
        : `<div class="party-hp-line">
            <span class="party-hp-label">HP</span>
            <strong class="party-hp-pending">待同步</strong>
          </div>
          <div class="party-hp-track is-pending" aria-hidden="true">
            <span class="party-hp-fill"></span>
          </div>
          <p class="party-hp-percent is-pending">等待 party_status</p>`
      const portraitHtml = portrait
        ? `<img
            class="party-portrait"
            src="${escapeHtml(portrait)}"
            alt="${escapeHtml(label)}头像"
            loading="lazy"
            referrerpolicy="no-referrer"
          />`
        : ''
      return `<li class="party-member-card ${hpState}">
        <div class="party-portrait-frame">
          ${portraitHtml}
          <span class="party-portrait-fallback" aria-hidden="true">角色 ${position}</span>
          <span class="party-position">${escapeHtml(label)}</span>
        </div>
        <div class="party-member-status">
          ${statusHtml}
        </div>
      </li>`
    })
    .join('')
  partyBodyEl.innerHTML = `<ul class="party-member-list">${cards}</ul>`

  for (const image of partyBodyEl.querySelectorAll('.party-portrait')) {
    image.addEventListener(
      'error',
      () => {
        image.classList.add('is-missing')
      },
      { once: true },
    )
  }
}

/**
 * @param {import('../map/partyModel.js').PartyMember[]} members
 */
function applyPartyStatus(members) {
  partyMembers = Array.isArray(members) ? members : []
  renderPartyPanel()
}

/** @type {Record<string, import('../map/spellbookModel.js').SpellbookDef>} */
let spellbookCatalog = {}
/** @type {import('../map/spellbookModel.js').SpellbookOwned[]} */
let spellbookOwned = []

/**
 * @param {number | null | undefined} rarity
 */
function rarityBadgeHtml(rarity) {
  const label = spellbookRarityLabel(rarity)
  const n = rarity != null ? Number(rarity) : 0
  const cls =
    n === 3 ? 'rarity-gold' : n === 2 ? 'rarity-silver' : n === 1 ? 'rarity-copper' : 'rarity-other'
  return `<span class="rarity-badge ${cls}">${label}</span>`
}

/**
 * @param {string} text
 */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderSpellbookPanels() {
  if (spellbookOwnedEl) {
    if (!spellbookOwned.length) {
      spellbookOwnedEl.className = 'page-body muted'
      spellbookOwnedEl.textContent =
        '尚无本局持有记录（获得/转换时增量更新；完整列表需打开游戏内导本页，同步待接入）'
    } else {
      spellbookOwnedEl.className = 'page-body'
      const rows = spellbookOwned
        .map(
          (b) => `<li class="spellbook-row">
            ${rarityBadgeHtml(b.rarity)}
            <span class="spellbook-name">${escapeHtml(b.name)}</span>
            <span class="spellbook-id">#${b.statusId}</span>
          </li>`,
        )
        .join('')
      spellbookOwnedEl.innerHTML = `<ul class="spellbook-list">${rows}</ul>`
    }
  }

  if (spellbookCatalogEl) {
    const list = listSpellbookCatalog(spellbookCatalog)
    if (!list.length) {
      spellbookCatalogEl.className = 'page-body muted'
      spellbookCatalogEl.textContent = '尚无记录'
    } else {
      spellbookCatalogEl.className = 'page-body'
      const rows = list
        .map(
          (b) => `<tr>
            <td>${b.statusId}</td>
            <td>${rarityBadgeHtml(b.rarity)}</td>
            <td>${escapeHtml(b.name)}</td>
            <td class="num">${b.seenCount ?? 1}</td>
          </tr>`,
        )
        .join('')
      spellbookCatalogEl.innerHTML = `
        <p class="meta">已收录 ${list.length} 种</p>
        <table class="spellbook-table">
          <thead><tr><th>ID</th><th>稀有度</th><th>名称</th><th>见</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>`
    }
  }
}

/**
 * @param {Record<string, import('../map/spellbookModel.js').SpellbookDef>} catalog
 * @param {import('../map/spellbookModel.js').SpellbookOwned[]} owned
 */
function applySpellbookState(catalog, owned) {
  spellbookCatalog = catalog && typeof catalog === 'object' ? catalog : {}
  spellbookOwned = Array.isArray(owned) ? owned : []
  renderSpellbookPanels()
}

/**
 * @param {string} filename
 * @param {string} text
 * @param {string} mime
 */
function downloadText(filename, text, mime) {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
function setStatus(text) {
  statusEl.textContent = text
}

function setGuide(text) {
  guideEl.textContent = text
}

function paintNodeList() {
  renderNodeTypeList(nodeListEl, assets, {
    selectedKey,
    onSelect(filter, key) {
      highlightFilter = filter
      selectedKey = key
      paintNodeList()
      handle?.setHighlight(highlightFilter)
    },
  })
}

/**
 * @param {import('../map/mapModel.js').MapNode} node
 */
function showDetail(node) {
  selectedDetailNode = node
  const shop = toShopDetailState(shopByNode[String(node.id)])
  const view = buildNodeDetailView(node, { shop })
  if (detailEl) renderNodeDetail(detailEl, view)
  if (isDebug && detailDebugWrapEl && detailDebugEl) {
    detailDebugWrapEl.hidden = false
    detailDebugEl.textContent = view.debugText
  } else if (detailDebugWrapEl) {
    detailDebugWrapEl.hidden = true
  }
  document
    .querySelector('.node-detail-panel')
    ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

function updateRouteUi() {
  const planning = routePath != null && routeGoalId != null
  if (btnRouteManual instanceof HTMLButtonElement) {
    btnRouteManual.classList.toggle('is-active', routeManual)
    btnRouteManual.disabled = !planning
  }
  if (btnRouteUndo instanceof HTMLButtonElement) {
    btnRouteUndo.disabled = !planning || routeViaIds.length === 0
  }
  if (btnRouteClear instanceof HTMLButtonElement) {
    btnRouteClear.disabled = !planning
  }
  for (const btn of routePresetButtons) {
    const id = btn.getAttribute('data-preset')
    btn.classList.toggle('is-active', id === routePreset)
  }

  if (!planning || !currentMap || !routePath) {
    if (routeHintEl) {
      routeHintEl.textContent =
        '左键查看节点；右键设为目标 / 加途经。开启微调后左键点相邻格改道。'
    }
    if (routeStatsEl) {
      routeStatsEl.hidden = true
      routeStatsEl.innerHTML = ''
    }
    handle?.setRoutePath?.(null)
    return
  }

  const summary = summarizeRoute(currentMap, routePath)
  const { reward, avoid } = countRouteRewards(currentMap, routePath)
  if (routeHintEl) {
    const viaText =
      routeViaIds.length > 0
        ? ` · 途经 ${routeViaIds.map((id) => `#${id}`).join('、')}`
        : ''
    routeHintEl.textContent = routeManual
      ? `微调中 → 目标 #${routeGoalId}${viaText}。左键点绿圈相邻格改道；点路径可截断。`
      : `目标 #${routeGoalId}${viaText} · ${PRESET_LABEL[routePreset]}。右键其它节点加途经，再右键途经可移除。`
  }
  if (routeStatsEl) {
    routeStatsEl.hidden = false
    const rows = [
      `<dt>回合数</dt><dd class="is-accent">${summary.steps}</dd>`,
      `<dt>高价值</dt><dd>${reward}</dd>`,
      `<dt>危险格</dt><dd>${avoid}</dd>`,
      ...summary.typeCounts.map(
        (c) => `<dt>${c.name}</dt><dd>${c.count}</dd>`,
      ),
    ]
    routeStatsEl.innerHTML = rows.join('')
  }
  handle?.setRoutePath?.(routePath, {
    goalId: routeGoalId,
    viaIds: routeViaIds,
    showCandidates: routeManual,
  })
}

/**
 * 按当前目标 / 途经 / 预设重算路径。
 * @param {string} [okStatus]
 */
function recomputeRoute(okStatus) {
  if (!currentMap?.currentNodeId || routeGoalId == null) return false
  const startId = currentMap.currentNodeId
  const { path, error } = planRouteWithVias(
    currentMap,
    startId,
    routeGoalId,
    routeViaIds,
    routePreset,
  )
  if (!path) {
    setStatus(error || '无法规划路线')
    return false
  }
  routePath = path
  updateRouteUi()
  if (okStatus) setStatus(okStatus)
  return true
}

function clearRoutePlan(reason = '已放弃路线') {
  routeGoalId = null
  routeViaIds = []
  routePath = null
  routeManual = false
  updateRouteUi()
  setStatus(reason)
}

function undoRouteVia() {
  if (routeViaIds.length === 0) return
  routeViaIds = routeViaIds.slice(0, -1)
  recomputeRoute('已撤销途经点')
}

/**
 * @param {import('../path/weightedRoute.js').RoutePreset} preset
 */
function setRoutePreset(preset) {
  routePreset = preset
  if (routeGoalId != null) {
    recomputeRoute(`已切换为「${PRESET_LABEL[preset]}」`)
  } else {
    updateRouteUi()
  }
}

function toggleRouteManual() {
  if (routeGoalId == null) return
  routeManual = !routeManual
  updateRouteUi()
  setStatus(routeManual ? '已进入微调：点相邻格改道' : '已退出微调')
}

/**
 * 右键：设目标 / 加途经 / 移除途经 / 改目标
 * @param {import('../map/mapModel.js').MapNode} node
 */
function onMapNodeContextMenu(node) {
  showDetail(node)
  if (!currentMap) return
  const startId = currentMap.currentNodeId
  if (startId == null) {
    setStatus('无当前位置，无法规划')
    return
  }
  if (node.id === startId) {
    setStatus('不能以当前位置为目标')
    return
  }

  if (routeGoalId == null) {
    routeGoalId = node.id
    routeViaIds = []
    if (!recomputeRoute(`已设目标 #${node.id}（${PRESET_LABEL[routePreset]}）`)) {
      routeGoalId = null
      routePath = null
      updateRouteUi()
    }
    return
  }

  if (node.id === routeGoalId) {
    setStatus(`#${node.id} 已是目标`)
    return
  }

  const viaIdx = routeViaIds.indexOf(node.id)
  if (viaIdx >= 0) {
    routeViaIds = routeViaIds.filter((id) => id !== node.id)
    recomputeRoute(`已移除途经 #${node.id}`)
    return
  }

  if (routePath) {
    const onPath = routePath.indexOf(node.id)
    if (onPath > 0) {
      routeGoalId = node.id
      routeViaIds = routeViaIds.filter((id) => {
        const vi = routePath.indexOf(id)
        return vi > 0 && vi < onPath
      })
      recomputeRoute(`目标改为 #${node.id}`)
      return
    }
  }

  routeViaIds = [...routeViaIds, node.id]
  if (!recomputeRoute(`已添加途经 #${node.id}`)) {
    routeViaIds = routeViaIds.slice(0, -1)
    updateRouteUi()
  }
}

/**
 * 左键：查看详情；微调模式下可改道
 * @param {import('../map/mapModel.js').MapNode} node
 */
function onMapNodeClick(node) {
  showDetail(node)
  if (!currentMap) return

  if (!routeManual || !routePath) return

  const idx = routePath.indexOf(node.id)
  if (idx >= 0) {
    routePath = routePath.slice(0, idx + 1)
    updateRouteUi()
    return
  }
  const tipId = routePath[routePath.length - 1]
  const tip = currentMap.nodes.find((n) => n.id === tipId)
  if (!areAdjacent(tip, node.id)) {
    setStatus(`#${node.id} 与路径终点不相邻（微调中）`)
    return
  }
  routePath = [...routePath, node.id]
  updateRouteUi()
}

/**
 * @param {number | null} currentId
 */
function syncRouteWithCurrent(currentId) {
  if (routeGoalId == null || routePath == null || currentId == null) return
  if (currentId === routeGoalId) {
    clearRoutePlan(`已到达目标 #${currentId}`)
    return
  }
  // 路径可含回头重复点：按最远已匹配下标视为进度（假定沿规划前进）
  const idx = routePath.lastIndexOf(currentId)
  if (idx < 0) {
    // 人走到路线外：以新位置为起点重算
    if (!recomputeRoute(`已从 #${currentId} 重算路线`)) {
      setStatus(`当前位置 #${currentId} 无法连到目标`)
    }
    return
  }
  if (idx > 0) {
    // 途经点若只出现在当前进度之前则去掉
    routeViaIds = routeViaIds.filter((id) => {
      for (let i = idx + 1; i < routePath.length; i++) {
        if (routePath[i] === id) return true
      }
      return false
    })
    recomputeRoute()
  }
}

/**
 * @param {import('../map/mapModel.js').DungeonMap} map
 */
function renderStats(map) {
  turnEl.hidden = false
  turnEl.textContent = `第 ${displayTurnNumber(map.totalTurn)} 回合`
  // TODO(map): 「天」字段来源待确认；暂无 JSON 对应项时先显示 1
  const day = map.day ?? 1
  progressTextEl.textContent = `第 ${day} 天 · 第 ${displayTurnNumber(map.totalTurn)} 回合`
  if (progressPointValueEl) {
    progressPointValueEl.textContent = String(map.dungeonPoint ?? 0)
  }
  const miasma = map.miasma
  if (progressMiasmaTextEl) {
    progressMiasmaTextEl.textContent = formatMiasmaProgressText(
      miasma ?? {
        active: false,
        level: null,
        step: null,
        stopCountdown: null,
        status: null,
        coveredNodeCount: 0,
        shrinkNodeIds: [],
      },
    )
  }
  if (progressMiasmaEl instanceof HTMLElement) {
    progressMiasmaEl.classList.toggle('is-active', Boolean(miasma?.active))
  }
}

function paint() {
  if (!currentMap || !mapEl) return
  handle?.destroy()
  handle = renderDungeonMap(mapEl, currentMap, {
    useOfficialIcons: true,
    assetBase,
    onNodeClick: onMapNodeClick,
    onNodeContextMenu: onMapNodeContextMenu,
  })
  handle.setHighlight(highlightFilter)
  updateRouteUi()
}

/** 本局结束：清空地图 / 商店 / 路线，等待下一局 content/index */
function clearSessionForNextRun(reason = '') {
  handle?.destroy()
  handle = null
  currentMap = null
  selectedDetailNode = null
  selectedKey = null
  shopByNode = {}
  clearRoutePlan()
  if (mapEl) mapEl.innerHTML = ''
  if (detailEl) {
    detailEl.innerHTML =
      '<p class="node-detail-empty">本局已结束，等待下一局地图…</p>'
  }
  if (detailDebugEl) detailDebugEl.textContent = '—'
  titleEl.textContent = '贤者肉鸽助手'
  subEl.textContent = '等待下一局…'
  turnEl.hidden = true
  turnEl.textContent = ''
  renderStats(
    /** @type {import('../map/mapModel.js').DungeonMap} */ ({
      day: 1,
      totalTurn: 0,
      dungeonPoint: 0,
      miasma: {
        active: false,
        level: null,
        step: null,
        stopCountdown: null,
        status: null,
        coveredNodeCount: 0,
        shrinkNodeIds: [],
      },
      name: '',
      mapId: null,
      currentNodeId: null,
      nodes: [],
      edges: [],
      bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0 },
    }),
  )
  if (spellbookOwnedEl) {
    spellbookOwned = []
    renderSpellbookPanels()
  }
  partyMembers = []
  renderPartyPanel()
  const why =
    reason === 'result'
      ? '已进入结算页（result）'
      : reason === 'redirect'
        ? '地图接口返回结算跳转（redirect）'
        : reason === 'recheck'
          ? '已重新检查并清空'
          : '本局已结束'
  setStatus(`${why} · 已清空 · 等待下一局`)
  setGuide(
    reason === 'recheck'
      ? '已清空地图与商店。\n监听将按当前标签重新开启。\n请进入或刷新地城以捕获 content/index/0。'
      : `${why}。\n地图与商店数据已清空。\n请开始新的一局贤者肉鸽；进入地城并刷新后将重新捕获 content/index/0。`,
  )
}

/**
 * @param {unknown} root
 * @param {{ previewNote?: string }} [opts]
 */
function applyPayload(root, opts = {}) {
  const dungeon = extractDungeon(root)
  if (!dungeon) {
    setStatus('收到数据，但未找到 option.dungeon')
    return
  }
  currentMap = buildDungeonMap(dungeon)
  titleEl.textContent = currentMap.name
  subEl.textContent = ''
  renderStats(currentMap)
  renderSideTabs(/** @type {Record<string, unknown>} */ (dungeon))
  paint()
  if (routeGoalId != null) {
    const ids = new Set(currentMap.nodes.map((n) => n.id))
    if (!ids.has(routeGoalId) || currentMap.currentNodeId == null) {
      clearRoutePlan('地图已更新，路线已清除')
    } else {
      routeViaIds = routeViaIds.filter(
        (id) => ids.has(id) && id !== currentMap.currentNodeId,
      )
      if (!recomputeRoute()) {
        clearRoutePlan('地图已更新，无法重算路线')
      } else {
        syncRouteWithCurrent(currentMap.currentNodeId)
      }
    }
  }
  if (isPreview) {
    setStatus(`preview · 已渲染 · ${new Date().toLocaleTimeString()}`)
    setGuide(
      opts.previewNote ||
        '本地预览模式。\n数据：day1.json / day2.json\n资源：优先本地 assets/',
    )
  } else {
    setStatus(`已从地图接口渲染 · ${new Date().toLocaleTimeString()}`)
    setGuide(
      '已捕获地城地图数据。\n来源：content/index 与 move/proceed/finish 增量合并。\n可继续在地城中操作；若地图未更新可刷新游戏页。',
    )
  }
}

/**
 * @param {unknown} payload
 * @param {number} day
 */
function withDungeonDay(payload, day) {
  const root = structuredClone(payload)
  if (!root || typeof root !== 'object') return payload
  const rec = /** @type {Record<string, unknown>} */ (root)
  if (rec.option && typeof rec.option === 'object') {
    const option = /** @type {Record<string, unknown>} */ (rec.option)
    if (option.dungeon && typeof option.dungeon === 'object') {
      /** @type {Record<string, unknown>} */ (option.dungeon).day = day
    }
  } else if (rec.dungeon && typeof rec.dungeon === 'object') {
    /** @type {Record<string, unknown>} */ (rec.dungeon).day = day
  }
  return root
}

/**
 * @param {'day1' | 'day2'} mode
 */
function setPreviewMode(mode) {
  previewMode = mode
  btnPreviewDay1?.classList.toggle('is-active', mode === 'day1')
  btnPreviewDay2?.classList.toggle('is-active', mode === 'day2')
  if (mode === 'day2' && previewDay2Payload) {
    applyPayload(previewDay2Payload, {
      previewNote: '本地预览 · day2.json',
    })
  } else if (previewDay1Payload) {
    applyPayload(previewDay1Payload, {
      previewNote: '本地预览 · day1.json',
    })
  }
  void loadPreviewShopSample()
}

/**
 * 预览：把 store.har 抽出的货架挂到 #36（HAR 中的商店格）
 */
async function loadPreviewShopSample() {
  if (!currentMap) return
  const shopNodeId = 36
  const shopNode = currentMap.nodes.find((n) => n.id === shopNodeId) ?? null
  if (!shopNode) {
    shopByNode = {}
    return
  }
  try {
    const [optRes, bookRes, itemRes] = await Promise.all([
      fetch('../../samples/shop/canonical_shop_index_option.json'),
      fetch('../../samples/shop/canonical_lineup_book.json'),
      fetch('../../samples/shop/canonical_lineup_item.json'),
    ])
    if (!optRes.ok || !bookRes.ok || !itemRes.ok) return
    const opt = await optRes.json()
    const book = await bookRes.json()
    const item = await itemRes.json()
    let shelf = emptyShopShelf(shopNodeId)
    shelf = mergeShopIndex(shelf, {
      option: {
        dungeon_name: opt.dungeonName,
        coin_amount: opt.coinAmount,
        is_all_purchased: opt.isAllPurchased,
      },
    })
    shelf = mergeShopLineup(shelf, 1, book)
    shelf = mergeShopLineup(shelf, 2, item)
    shopByNode = { [String(shopNodeId)]: shelf }
    if (selectedDetailNode?.id === shopNodeId) showDetail(shopNode)
  } catch (err) {
    console.debug('[preview] shop sample load failed', err)
  }
}

/**
 * @param {{ kind?: string, message?: string, tabId?: number | null, url?: string | null } | null} guide
 */
function applyGuide(guide) {
  if (!guide) {
    setGuide(
      `请点击扩展图标打开本窗。\n目标页面：\n${LISTEN_PAGE_HINT}`,
    )
    return
  }
  setGuide(guide.message || '')
  if (guide.kind === 'need_enter' || guide.kind === 'no_game_tab') {
    setStatus('等待进入贤者肉鸽')
    subEl.textContent = '请先进入 #arcarum3'
  } else if (guide.kind === 'need_refresh') {
    const onDungeon = /arcarum3\/dungeon/i.test(guide.url || '')
    setStatus(`监听中 · tab=${guide.tabId ?? '?'}`)
    subEl.textContent = onDungeon
      ? '请刷新游戏页以捕获 content/index/0'
      : '请进入地城以捕获 content/index/0'
  } else if (guide.kind === 'listening') {
    setStatus(`监听中 · tab=${guide.tabId ?? '?'}`)
  }
}

async function loadGuide() {
  const res = await chrome.runtime.sendMessage({ type: MSG.GET_ENTRY_GUIDE })
  applyGuide(res?.guide ?? null)
}

async function bootPreview() {
  paintNodeList()
  titleEl.textContent = '地图预览'
  subEl.textContent = '检查本地样本…'
  setStatus('preview · 加载中…')
  setGuide(
    '本地预览模式。\n地图样本：仓库根目录 day1.json / day2.json（默认不附带）。\n资源：优先本地 assets/',
  )
  if (previewControls instanceof HTMLElement) {
    previewControls.hidden = false
  }

  // 导本 / 编队：用种子与样本灌演示数据，便于看 Tab 形态
  const seedDefs = []
  for (const row of SPELLBOOK_CATALOG_SEED) {
    const def = normalizeSpellbookDef(row)
    if (def) seedDefs.push(def)
  }
  const { catalog } = mergeSpellbookCatalog({}, seedDefs, { source: 'preview' })
  const demoOwned = [
    catalog['31'] && {
      statusId: 31,
      userStatusId: 10228116,
      name: catalog['31'].name,
      rarity: catalog['31'].rarity,
      iconCategory: catalog['31'].iconCategory ?? null,
      iconType: catalog['31'].iconType ?? null,
    },
    catalog['2'] && {
      statusId: 2,
      userStatusId: 10228117,
      name: catalog['2'].name,
      rarity: catalog['2'].rarity,
      iconCategory: catalog['2'].iconCategory ?? null,
      iconType: catalog['2'].iconType ?? null,
    },
  ].filter(Boolean)
  applySpellbookState(catalog, demoOwned)

  try {
    const partyRes = await fetch(
      '../../samples/event-spellbook/07_rest_arcarum3_dungeon_party_status.json',
    )
    if (partyRes.ok) {
      const wrapped = await partyRes.json()
      applyPartyStatus(parsePartyStatus(wrapped.response ?? wrapped))
    }
  } catch {
    applyPartyStatus(
      parsePartyStatus([
        {
          attribute: 3,
          image_id: '340001_ax_1_01',
          max_hp: 23976,
          hp: '16783',
          is_pc: true,
          user_npc_id: null,
        },
        {
          attribute: 3,
          image_id: '3710254000_01',
          max_hp: 16770,
          hp: '11739',
          is_pc: false,
          user_npc_id: 213503615,
        },
        {
          attribute: 3,
          image_id: '3040630000_02',
          max_hp: 15416,
          hp: '10791',
          is_pc: false,
          user_npc_id: 241922318,
        },
      ]),
    )
  }

  btnExportSpellbookJson?.addEventListener('click', () => {
    const list = listSpellbookCatalog(spellbookCatalog)
    downloadText(
      'spellbooks.json',
      JSON.stringify(list, null, 2),
      'application/json',
    )
  })
  btnExportSpellbookCsv?.addEventListener('click', () => {
    downloadText(
      'spellbooks.csv',
      spellbookCatalogToCsv(spellbookCatalog),
      'text/csv;charset=utf-8',
    )
  })

  const [day1Res, day2Res] = await Promise.all([
    fetch('../../day1.json').catch(() => null),
    fetch('../../day2.json').catch(() => null),
  ])
  const day1Ok = day1Res?.ok
  const day2Ok = day2Res?.ok
  if (!day1Ok && !day2Ok) {
    titleEl.textContent = '预览（无地图样本）'
    subEl.textContent = '可切换「导本」「编队」Tab 查看形态'
    setStatus('preview · 无 day1/day2.json · 已加载导本/编队演示')
    setGuide(
      '未找到 day1.json / day2.json，地图 Tab 为空。\n导本 / 编队已灌入演示数据，请点上方 Tab 查看。',
    )
  } else {
    if (day1Ok) {
      previewDay1Payload = withDungeonDay(await day1Res.json(), 1)
    }
    if (day2Ok) {
      previewDay2Payload = withDungeonDay(await day2Res.json(), 2)
    }
    btnPreviewDay1?.addEventListener('click', () => setPreviewMode('day1'))
    btnPreviewDay2?.addEventListener('click', () => setPreviewMode('day2'))
    if (previewDay2Payload) setPreviewMode('day2')
    else if (previewDay1Payload) setPreviewMode('day1')
  }

  const tabParam = params.get('tab')
  if (tabParam === 'spellbook' || tabParam === 'party' || tabParam === 'map') {
    setActiveTab(tabParam)
  }
}

async function bootExtension() {
  paintNodeList()

  btnRecheck.addEventListener('click', async () => {
    const res = await chrome.runtime.sendMessage({ type: MSG.RECHECK_PAGE })
    if (res?.guide) applyGuide(res.guide)
    else await loadGuide()
  })

  btnStop.addEventListener('click', async () => {
    const res = await chrome.runtime.sendMessage({
      type: MSG.STOP_NETWORK_LISTEN,
    })
    setStatus(res?.ok ? '已停止监听' : `停止失败: ${res?.error ?? 'unknown'}`)
  })

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    if (changes.shopByNodeId) {
      shopByNode = changes.shopByNodeId.newValue ?? {}
      if (selectedDetailNode) showDetail(selectedDetailNode)
    }
    if (!changes.latestDungeonPayload) return
    const next = changes.latestDungeonPayload.newValue
    if (!next) {
      // storage 被 remove：与 SESSION_ENDED 一致
      if (currentMap) clearSessionForNextRun('redirect')
      return
    }
    const wrapped = next?.payload
    if (!wrapped) return
    if (wrapped.payload) {
      applyPayload(wrapped.payload)
    } else {
      applyPayload(wrapped)
    }
  })

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === MSG.ENTRY_GUIDE) {
      applyGuide(message.guide ?? null)
      return
    }
    if (message?.type === MSG.DUNGEON_SESSION_ENDED) {
      clearSessionForNextRun(message.reason || '')
      return
    }
    if (message?.type === MSG.SPELLBOOK_UPDATED) {
      applySpellbookState(message.catalog ?? {}, message.owned ?? [])
      return
    }
    if (message?.type === MSG.PARTY_STATUS_UPDATED) {
      applyPartyStatus(message.members ?? [])
      return
    }
    if (message?.type === MSG.DUNGEON_PAYLOAD && message.payload) {
      applyPayload(message.payload)
    }
  })

  btnExportSpellbookJson?.addEventListener('click', () => {
    const list = listSpellbookCatalog(spellbookCatalog)
    downloadText(
      'spellbooks.json',
      JSON.stringify(list, null, 2),
      'application/json',
    )
  })
  btnExportSpellbookCsv?.addEventListener('click', () => {
    downloadText(
      'spellbooks.csv',
      spellbookCatalogToCsv(spellbookCatalog),
      'text/csv;charset=utf-8',
    )
  })

  await loadGuide()
  try {
    const shopData = await chrome.storage.local.get('shopByNodeId')
    shopByNode = shopData.shopByNodeId ?? {}
  } catch {
    shopByNode = {}
  }
  try {
    const sb = await chrome.runtime.sendMessage({ type: MSG.GET_SPELLBOOK_STATE })
    if (sb?.catalog != null) applySpellbookState(sb.catalog, sb.owned ?? [])
    else renderSpellbookPanels()
  } catch {
    renderSpellbookPanels()
  }
  try {
    const ps = await chrome.runtime.sendMessage({ type: MSG.GET_PARTY_STATUS })
    if (ps?.members != null) applyPartyStatus(ps.members)
    else renderPartyPanel()
  } catch {
    renderPartyPanel()
  }
  const res = await chrome.runtime.sendMessage({ type: MSG.GET_LATEST_DUNGEON })
  const data = res?.data
  if (data?.payload) {
    const wrapped = data.payload
    if (wrapped.payload) {
      applyPayload(wrapped.payload)
    } else {
      applyPayload(wrapped)
    }
  }
}

for (const btn of routePresetButtons) {
  btn.addEventListener('click', () => {
    const id = /** @type {import('../path/weightedRoute.js').RoutePreset | null} */ (
      btn.getAttribute('data-preset')
    )
    if (id === 'short' || id === 'reward' || id === 'safe') {
      setRoutePreset(id)
    }
  })
}
btnRouteManual?.addEventListener('click', () => toggleRouteManual())
btnRouteUndo?.addEventListener('click', () => undoRouteVia())
btnRouteClear?.addEventListener('click', () => clearRoutePlan())

updateRouteUi()

const boot = isPreview ? bootPreview() : bootExtension()
boot.catch((err) => {
  const msg = String(err?.message || err)
  setStatus(msg)
  if (isPreview) {
    titleEl.textContent = '加载失败'
    subEl.textContent = msg
  }
  console.error(err)
})
