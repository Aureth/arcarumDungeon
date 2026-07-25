/**
 * 从 store.har 抽出商店相关请求/响应样本到 samples/shop/
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs'

const har = JSON.parse(readFileSync('./store.har', 'utf8'))
const entries = har.log?.entries ?? []

function decodeBody(text, encoding) {
  if (!text) return null
  if (encoding === 'base64') return Buffer.from(text, 'base64').toString('utf8')
  return text
}

function tryJson(s) {
  if (s == null) return null
  try {
    return JSON.parse(s)
  } catch {
    return s
  }
}

function postParams(e) {
  const t = e.request?.postData?.text
  if (!t) return e.request?.postData?.params ?? null
  try {
    const sp = new URLSearchParams(t)
    const o = {}
    for (const [k, v] of sp) o[k] = v
    return o
  } catch {
    return t
  }
}

const wantSubstrings = [
  '/rest/arcarum3/dungeon/move_node',
  '/rest/arcarum3/dungeon/proceed_node_event',
  '/arcarum3/dungeon/content/shop_index',
  '/rest/arcarum3/dungeon/dungeon_shop_lineup/',
  '/rest/arcarum3/dungeon/purchase_dungeon_shop_item',
  '/rest/arcarum3/dungeon/finish_dungeon_shop',
  '/rest/arcarum3/dungeon/finish_node_event',
]

mkdirSync('./samples/shop', { recursive: true })

let i = 0
const timeline = []

for (const e of entries) {
  const url = e.request?.url ?? ''
  if (!wantSubstrings.some((s) => url.includes(s))) continue
  // skip asset typed.js etc — only game hosts paths above
  if (url.includes('/assets/')) continue

  const u = new URL(url)
  const path = u.pathname
  const reqBody = postParams(e)
  const raw = decodeBody(
    e.response?.content?.text,
    e.response?.content?.encoding,
  )
  const resBody = tryJson(raw)
  const out = {
    t: e.startedDateTime,
    method: e.request.method,
    path,
    query: Object.fromEntries(u.searchParams),
    request: reqBody,
    response:
      typeof resBody === 'string' && resBody.length > 8000
        ? { _truncated: true, preview: resBody.slice(0, 4000), length: resBody.length }
        : resBody,
  }
  const slug = path
    .split('/')
    .filter(Boolean)
    .slice(-3)
    .join('_')
    .replace(/\W+/g, '_')
  const name = `${String(++i).padStart(2, '0')}_${slug}`
  writeFileSync(`./samples/shop/${name}.json`, JSON.stringify(out, null, 2))

  const resKeys =
    resBody && typeof resBody === 'object' && !Array.isArray(resBody)
      ? Object.keys(resBody)
      : typeof resBody
  timeline.push({
    i,
    t: out.t,
    method: out.method,
    path,
    reqKeys:
      reqBody && typeof reqBody === 'object' ? Object.keys(reqBody) : null,
    resKeys,
  })

  console.log(`\n=== ${out.method} ${path} ===`)
  if (reqBody) console.log('REQ', JSON.stringify(reqBody).slice(0, 600))
  if (resBody && typeof resBody === 'object' && !Array.isArray(resBody)) {
    const shallow = {}
    for (const [k, v] of Object.entries(resBody)) {
      if (v && typeof v === 'object') {
        shallow[k] = Array.isArray(v)
          ? `array(${v.length})`
          : `object(${Object.keys(v).slice(0, 15).join(',')})`
      } else shallow[k] = v
    }
    console.log('RES', JSON.stringify(shallow, null, 2).slice(0, 1800))
    if (/lineup|purchase/.test(path)) {
      console.log(JSON.stringify(resBody, null, 2).slice(0, 3500))
    }
  } else if (typeof resBody === 'string') {
    console.log('RES string len', resBody.length, resBody.slice(0, 200))
  }
}

writeFileSync('./samples/shop/_timeline.json', JSON.stringify(timeline, null, 2))
console.log('\nwritten', i, 'files')
