/**
 * 从 samples/ 与本地 *.har 重建 data/spellbooks.json + .csv（分析用对照库）
 *
 * 用法：node scripts/build-spellbook-catalog.mjs
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'fs'
import { dirname, join, relative } from 'path'
import { fileURLToPath } from 'url'
import {
  collectSpellbookDefs,
  mergeSpellbookCatalog,
  spellbookCatalogToCsv,
  listSpellbookCatalog,
} from '../src/map/spellbookModel.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = join(root, 'data')
const samplesDir = join(root, 'samples')

/**
 * @param {string} dir
 * @param {(p: string) => boolean} pred
 * @returns {string[]}
 */
function walkFiles(dir, pred) {
  if (!existsSync(dir)) return []
  /** @type {string[]} */
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) out.push(...walkFiles(p, pred))
    else if (pred(p)) out.push(p)
  }
  return out
}

/**
 * @param {unknown} text
 * @param {string | undefined} encoding
 */
function decodeBody(text, encoding) {
  if (!text || typeof text !== 'string') return null
  if (encoding === 'base64') return Buffer.from(text, 'base64').toString('utf8')
  return text
}

/**
 * @param {string} s
 */
function tryJson(s) {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}

/** @type {Record<string, import('../src/map/spellbookModel.js').SpellbookDef>} */
let catalog = {}

/**
 * @param {unknown} payload
 * @param {string} source
 */
function ingest(payload, source) {
  const defs = collectSpellbookDefs(payload)
  if (!defs.length) return
  catalog = mergeSpellbookCatalog(catalog, defs, { source }).catalog
}

for (const file of walkFiles(samplesDir, (p) => p.endsWith('.json'))) {
  const base = file.replace(/\\/g, '/')
  if (
    /schema\.typed|parser\.typed|spacebook_status_list\.typed|_timeline/i.test(
      base,
    )
  ) {
    continue
  }
  const raw = readFileSync(file, 'utf8')
  const data = tryJson(raw)
  if (!data) continue
  const source = relative(root, file).replace(/\\/g, '/')
  // 抽出脚本包装：{ response: ... } / { meta, response }
  if (data && typeof data === 'object' && 'response' in data) {
    ingest(/** @type {{ response: unknown }} */ (data).response, source)
  } else {
    ingest(data, source)
  }
}

for (const harName of ['event.har', 'moveproceed.har', 'quest.har', 'store.har']) {
  const harPath = join(root, harName)
  if (!existsSync(harPath)) continue
  const har = tryJson(readFileSync(harPath, 'utf8'))
  if (!har?.log?.entries) continue
  for (const e of har.log.entries) {
    const url = String(e.request?.url || '')
    if (!/arcarum3\/dungeon/i.test(url)) continue
    if (/\.(js|css|png|jpg|webp|mp3|woff2?)(\?|$)/i.test(url)) continue
    const text = decodeBody(
      e.response?.content?.text,
      e.response?.content?.encoding,
    )
    if (!text || !text.includes('status_id')) continue
    const body = tryJson(text)
    if (!body) continue
    let path = url
    try {
      path = new URL(url).pathname
    } catch {
      /* keep */
    }
    ingest(body, `${harName}:${path}`)
  }
}

mkdirSync(dataDir, { recursive: true })
const list = listSpellbookCatalog(catalog)
const jsonPath = join(dataDir, 'spellbooks.json')
const csvPath = join(dataDir, 'spellbooks.csv')
writeFileSync(jsonPath, JSON.stringify(list, null, 2) + '\n', 'utf8')
writeFileSync(csvPath, spellbookCatalogToCsv(catalog), 'utf8')

/** 扩展包内种子（空目录时并入） */
const seedRows = list.map((e) => ({
  status_id: e.statusId,
  name: e.name,
  comment: e.comment,
  rarity: e.rarity,
  icon_category: e.iconCategory,
  icon_type: e.iconType,
  is_duplication_possible: e.isDuplicationPossible,
  deck_condition: e.deckCondition,
  target_type: e.targetType,
  target_param: e.targetParam,
  display_ailment_id: e.displayAilmentId,
}))
const seedJs = join(root, 'src', 'map', 'spellbookCatalog.seed.js')
writeFileSync(
  seedJs,
  `/** 由 scripts/build-spellbook-catalog.mjs 生成；运行时空目录时并入 */\nexport const SPELLBOOK_CATALOG_SEED = ${JSON.stringify(seedRows, null, 2)}\n`,
  'utf8',
)
console.log(`wrote ${list.length} spellbooks → data/spellbooks.json + .csv + seed.js`)
