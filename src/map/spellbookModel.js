/**
 * 导本（spacebook / status）解析与目录合并
 *
 * 稀有度（已确认）：1=铜、2=银、3=金；另见 99（诅咒类，待确认展示名）
 * 持有实例：`user_status_id`；模板 id：`status_id`
 */

/** @@ 分隔符：游戏文案换行标记，展示前去掉 */
const BOOK_COMMENT_SEPARATOR = '@@'

/**
 * @typedef {1 | 2 | 3 | 99} SpellbookRarity
 */

/**
 * 稀有度数字 → 中文（1 铜 / 2 银 / 3 金）
 * @type {Record<number, string>}
 */
export const SPELLBOOK_RARITY_LABEL = {
  1: '铜',
  2: '银',
  3: '金',
  99: '诅咒', // 待确认：moveproceed 解锁武器附带 rarity=99
}

/**
 * action_scenario_list.action_type（导本相关，event.har / fkc-t 确认）
 * 400 获得；401 三选一候选；402 删除；407 打开选本 UI（删/转前）
 */
export const SPELLBOOK_ACTION = {
  GAIN: 400,
  CHOICE: 401,
  REMOVE: 402,
  SELECT_UI: 407,
}

/**
 * 导本模板（按 status_id 去重，作对照表 / 分析库条目）
 * @typedef {object} SpellbookDef
 * @property {number} statusId
 * @property {string} name
 * @property {string} [comment]
 * @property {number | null} rarity
 * @property {number | null} [iconCategory]
 * @property {number | null} [iconType]
 * @property {number | null} [isDuplicationPossible]  0=不可重复，1=可；待多样本
 * @property {number | null} [deckCondition]
 * @property {number | null} [targetType]
 * @property {string} [targetParam]
 * @property {number | null} [displayAilmentId]
 * @property {string[]} [sources]  样本/接口来源标记（分析用）
 * @property {number} [firstSeenAt]
 * @property {number} [lastSeenAt]
 * @property {number} [seenCount]
 */

/**
 * 本局持有实例（含 user_status_id，选删/转换时用）
 * @typedef {object} SpellbookOwned
 * @property {number} statusId
 * @property {number | null} userStatusId
 * @property {string} name
 * @property {number | null} rarity
 * @property {number | null} [iconCategory]
 * @property {number | null} [iconType]
 * @property {number} [num]  堆叠数量（schema 可选；多数为 1）
 */

/**
 * @param {string} text
 */
export function cleanSpellbookText(text) {
  return String(text || '')
    .replaceAll(BOOK_COMMENT_SEPARATOR, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .trim()
}

/**
 * @param {number | null | undefined} rarity
 */
export function spellbookRarityLabel(rarity) {
  if (rarity == null || !Number.isFinite(Number(rarity))) return '—'
  const n = Number(rarity)
  return SPELLBOOK_RARITY_LABEL[n] ?? `R${n}`
}

/**
 * @param {unknown} raw
 * @returns {SpellbookDef | null}
 */
export function normalizeSpellbookDef(raw) {
  if (!raw || typeof raw !== 'object') return null
  const o = /** @type {Record<string, unknown>} */ (raw)
  const statusId = Number(o.status_id ?? o.statusId)
  if (!Number.isFinite(statusId)) return null

  const name = cleanSpellbookText(String(o.name || o.item_name || ''))
  const comment = cleanSpellbookText(String(o.comment || o.item_comment || ''))
  if (!name && !comment) return null

  const rarityRaw = o.rarity
  const rarity =
    rarityRaw != null && Number.isFinite(Number(rarityRaw))
      ? Number(rarityRaw)
      : null

  return {
    statusId,
    name: name || comment || `导本#${statusId}`,
    comment: comment || undefined,
    rarity,
    iconCategory:
      o.icon_category != null
        ? Number(o.icon_category)
        : o.iconCategory != null
          ? Number(o.iconCategory)
          : null,
    iconType:
      o.icon_type != null
        ? Number(o.icon_type)
        : o.iconType != null
          ? Number(o.iconType)
          : null,
    isDuplicationPossible:
      o.is_duplication_possible != null
        ? Number(o.is_duplication_possible)
        : null,
    deckCondition: o.deck_condition != null ? Number(o.deck_condition) : null,
    targetType: o.target_type != null ? Number(o.target_type) : null,
    targetParam:
      o.target_param != null ? String(o.target_param) : undefined,
    displayAilmentId:
      o.display_ailment_id != null ? Number(o.display_ailment_id) : null,
  }
}

/**
 * @param {unknown} raw
 * @returns {SpellbookOwned | null}
 */
export function normalizeSpellbookOwned(raw) {
  const def = normalizeSpellbookDef(raw)
  if (!def) return null
  const o = /** @type {Record<string, unknown>} */ (raw)
  const userStatusId =
    o.user_status_id != null
      ? Number(o.user_status_id)
      : o.userStatusId != null
        ? Number(o.userStatusId)
        : null
  return {
    statusId: def.statusId,
    userStatusId: Number.isFinite(userStatusId) ? userStatusId : null,
    name: def.name,
    rarity: def.rarity,
    iconCategory: def.iconCategory ?? null,
    iconType: def.iconType ?? null,
    num: o.num != null ? Number(o.num) : undefined,
  }
}

/**
 * 从任意 payload 收集导本模板行（status_list / dungeon.status / 商店货架等）
 * @param {unknown} payload
 * @returns {SpellbookDef[]}
 */
export function collectSpellbookDefs(payload) {
  /** @type {SpellbookDef[]} */
  const out = []
  /** @type {Set<number>} */
  const seen = new Set()

  /**
   * @param {unknown} node
   * @param {string} path
   */
  function walk(node, path) {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      // status / status_list：数组元素可能是导本
      const isStatusArray =
        path.endsWith('.status') ||
        path.endsWith('.status_list') ||
        path === 'status' ||
        path === 'status_list'
      if (isStatusArray) {
        for (const row of node) {
          const def = normalizeSpellbookDef(row)
          if (def && !seen.has(def.statusId)) {
            seen.add(def.statusId)
            out.push(def)
          }
        }
      }
      for (let i = 0; i < node.length; i++) walk(node[i], `${path}[]`)
      return
    }

    const o = /** @type {Record<string, unknown>} */ (node)

    // 商店货架等：带 status_id + rarity/name 的单行
    if (o.status_id != null && (o.name != null || o.comment != null)) {
      if (o.rarity != null || o.icon_type != null || o.icon_category != null) {
        const def = normalizeSpellbookDef(o)
        if (def && !seen.has(def.statusId)) {
          seen.add(def.statusId)
          out.push(def)
        }
      }
    }

    for (const [k, v] of Object.entries(o)) {
      // 跳过庞大无关树
      if (k === 'node_list' || k === 'weapons' || k === 'deck_weapon') continue
      walk(v, path ? `${path}.${k}` : k)
    }
  }

  walk(payload, '')
  return out
}

/**
 * @param {unknown} payload  `{ status_list: [...] }`
 * @returns {SpellbookOwned[]}
 */
export function parseSpacebookStatusList(payload) {
  if (!payload || typeof payload !== 'object') return []
  const list = /** @type {Record<string, unknown>} */ (payload).status_list
  if (!Array.isArray(list)) return []
  /** @type {SpellbookOwned[]} */
  const out = []
  for (const row of list) {
    const owned = normalizeSpellbookOwned(row)
    if (owned) out.push(owned)
  }
  return out
}

/**
 * 从 proceed / status_change 等响应的 action_scenario_list 抽出获得/删除
 * @param {unknown} payload
 * @returns {{ gained: SpellbookDef[], removed: SpellbookDef[], choices: SpellbookDef[] }}
 */
export function extractSpellbookActions(payload) {
  /** @type {SpellbookDef[]} */
  const gained = []
  /** @type {SpellbookDef[]} */
  const removed = []
  /** @type {SpellbookDef[]} */
  const choices = []
  if (!payload || typeof payload !== 'object') {
    return { gained, removed, choices }
  }
  const scenarios =
    /** @type {Record<string, unknown>} */ (payload).action_scenario_list
  if (!Array.isArray(scenarios)) return { gained, removed, choices }

  for (const sc of scenarios) {
    if (!sc || typeof sc !== 'object') continue
    const o = /** @type {Record<string, unknown>} */ (sc)
    const actionType = Number(o.action_type)
    const list = Array.isArray(o.status_list) ? o.status_list : []
    /** @type {SpellbookDef[]} */
    const defs = []
    for (const row of list) {
      const def = normalizeSpellbookDef(row)
      if (def) defs.push(def)
    }
    if (actionType === SPELLBOOK_ACTION.GAIN) gained.push(...defs)
    else if (actionType === SPELLBOOK_ACTION.REMOVE) removed.push(...defs)
    else if (actionType === SPELLBOOK_ACTION.CHOICE) choices.push(...defs)
  }
  return { gained, removed, choices }
}

/**
 * 合并目录：按 status_id 去重，保留更完整字段，累计 seenCount
 * @param {Record<string, SpellbookDef>} catalog
 * @param {SpellbookDef[]} defs
 * @param {{ source?: string, now?: number }} [opts]
 * @returns {{ catalog: Record<string, SpellbookDef>, added: number, updated: number }}
 */
export function mergeSpellbookCatalog(catalog, defs, opts = {}) {
  const now = opts.now ?? Date.now()
  const source = opts.source
  /** @type {Record<string, SpellbookDef>} */
  const next = { ...catalog }
  let added = 0
  let updated = 0

  for (const def of defs) {
    const key = String(def.statusId)
    const prev = next[key]
    if (!prev) {
      next[key] = {
        ...def,
        sources: source ? [source] : [...(def.sources ?? [])],
        firstSeenAt: now,
        lastSeenAt: now,
        seenCount: 1,
      }
      added++
      continue
    }
    /** @type {SpellbookDef} */
    const merged = { ...prev }
    for (const [k, v] of Object.entries(def)) {
      if (k === 'sources' || k === 'firstSeenAt' || k === 'lastSeenAt' || k === 'seenCount') {
        continue
      }
      if (v == null || v === '') continue
      const cur = /** @type {Record<string, unknown>} */ (merged)[k]
      if (cur == null || cur === '') {
        /** @type {Record<string, unknown>} */ (merged)[k] = v
      }
    }
    if (source) {
      const sources = [...(merged.sources ?? [])]
      if (!sources.includes(source)) sources.push(source)
      merged.sources = sources
    }
    merged.lastSeenAt = now
    merged.seenCount = (prev.seenCount ?? 1) + 1
    next[key] = merged
    updated++
  }

  return { catalog: next, added, updated }
}

/**
 * 应用获得/删除到本局持有列表（无 user_status_id 时按 status_id 尽力匹配）
 * @param {SpellbookOwned[]} owned
 * @param {{ gained?: SpellbookDef[], removed?: SpellbookDef[] }} delta
 * @returns {SpellbookOwned[]}
 */
export function applyOwnedDelta(owned, delta) {
  let next = [...owned]
  for (const rem of delta.removed ?? []) {
    const idx = next.findIndex((o) => o.statusId === rem.statusId)
    if (idx >= 0) next.splice(idx, 1)
  }
  for (const g of delta.gained ?? []) {
    next.push({
      statusId: g.statusId,
      userStatusId: null,
      name: g.name,
      rarity: g.rarity,
      iconCategory: g.iconCategory ?? null,
      iconType: g.iconType ?? null,
    })
  }
  return next
}

/**
 * 目录 → CSV（分析用）
 * @param {Record<string, SpellbookDef>} catalog
 */
export function spellbookCatalogToCsv(catalog) {
  const headers = [
    'status_id',
    'rarity',
    'rarity_label',
    'name',
    'comment',
    'icon_category',
    'icon_type',
    'is_duplication_possible',
    'deck_condition',
    'target_type',
    'target_param',
    'display_ailment_id',
    'seen_count',
    'sources',
  ]
  const rows = Object.values(catalog).sort((a, b) => a.statusId - b.statusId)
  const escape = (v) => {
    const s = v == null ? '' : String(v)
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }
  const lines = [headers.join(',')]
  for (const e of rows) {
    lines.push(
      [
        e.statusId,
        e.rarity ?? '',
        spellbookRarityLabel(e.rarity),
        e.name,
        e.comment ?? '',
        e.iconCategory ?? '',
        e.iconType ?? '',
        e.isDuplicationPossible ?? '',
        e.deckCondition ?? '',
        e.targetType ?? '',
        e.targetParam ?? '',
        e.displayAilmentId ?? '',
        e.seenCount ?? '',
        (e.sources ?? []).join('|'),
      ]
        .map(escape)
        .join(','),
    )
  }
  return lines.join('\n') + '\n'
}

/**
 * @param {Record<string, SpellbookDef>} catalog
 */
export function listSpellbookCatalog(catalog) {
  return Object.values(catalog).sort((a, b) => {
    const ra = a.rarity ?? -1
    const rb = b.rarity ?? -1
    if (rb !== ra) return rb - ra
    return a.statusId - b.statusId
  })
}
