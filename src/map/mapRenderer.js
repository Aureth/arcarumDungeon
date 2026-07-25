/**
 * SVG 地图渲染器：根据 DungeonMap 绘制节点与连线
 * 优先使用 HAR 抽出的官方 node_icon / dungeon 资源
 */

import { createAssetResolver } from './assets.js'
import {
  ZOOM_STEP,
  attachMapViewport,
  createMapViewportChrome,
} from './mapViewport.js'
import { isSkyCastleTruePortalConfirmed } from './nodeTypes.js'

const NS = 'http://www.w3.org/2000/svg'

/** 底座精灵原生尺寸（assets/node_icon/base*.png） */
const BASE_NATIVE_W = 45
const BASE_NATIVE_H = 50
/**
 * 底座 / 事件图标视觉锚点（发光椭圆中心）相对精灵宽高的比例。
 * base*.png 与事件 *.png 同为 45×50 且同框绘制；共用此锚点。
 * 勿用几何中心，否则会落在连线交点下方。
 */
const BASE_ANCHOR_X = 0.5
const BASE_ANCHOR_Y = 0.83

/**
 * @typedef {import('./mapModel.js').DungeonMap} DungeonMap
 * @typedef {import('./mapModel.js').MapNode} MapNode
 */

/**
 * @typedef {object} RenderOptions
 * @property {number} [padding]
 * @property {number} [nodeSize]  节点图标边长（游戏坐标空间）
 * @property {boolean} [useOfficialIcons]
 * @property {boolean} [showMapBg]
 * @property {string} [assetBase]
 * @property {(node: MapNode) => void} [onNodeClick]
 * @property {(node: MapNode) => void} [onNodeContextMenu]
 * @property {(node: MapNode) => void} [onNodeHover]
 */

/**
 * @param {string} tag
 * @param {Record<string, string | number | boolean>} [attrs]
 */
function el(tag, attrs = {}) {
  const node = document.createElementNS(NS, tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue
    node.setAttribute(key, String(value))
  }
  return node
}

/**
 * @param {DungeonMap} map
 * @param {RenderOptions} options
 * @param {number} padExtra
 * @param {{ width: number, height: number } | null} [bgSize]
 */
function createViewBox(map, options, padExtra = 0, bgSize = null) {
  // 有官方背景时：视口对齐整张 map_bg，避免外扩 padding 露出黑边
  if (bgSize) {
    return {
      x: 0,
      y: 0,
      width: bgSize.width,
      height: bgSize.height,
    }
  }

  const padding = (options.padding ?? 48) + padExtra
  const { minX, maxX, minY, maxY } = map.bounds
  const width = Math.max(maxX - minX, 1)
  const height = Math.max(maxY - minY, 1)
  return {
    x: minX - padding,
    y: minY - padding,
    width: width + padding * 2,
    height: height + padding * 2,
  }
}

/**
 * @typedef {object} HighlightFilter
 * @property {'current'} kind
 *
 * @typedef {object} HighlightTypeFilter
 * @property {'type'} kind
 * @property {number} displayType
 */

/**
 * @param {HTMLElement} container
 * @param {DungeonMap} map
 * @param {RenderOptions} [options]
 */
export function renderDungeonMap(container, map, options = {}) {
  const { viewport, controls, labelEl } = createMapViewportChrome(container)

  const nodeSize = options.nodeSize ?? 112
  const half = nodeSize / 2
  const useOfficialIcons = options.useOfficialIcons !== false
  const showMapBg = options.showMapBg !== false
  const assets = createAssetResolver(options.assetBase)
  const bg = showMapBg ? assets.mapBg() : null
  const view = createViewBox(map, options, half, bg)
  const byId = new Map(map.nodes.map((n) => [n.id, n]))

  const svg = el('svg', {
    class: 'arcarum-map-svg',
    viewBox: `${view.x} ${view.y} ${view.width} ${view.height}`,
    // slice：铺满容器（cover），避免 meet 在比例不匹配时留黑边
    preserveAspectRatio: 'xMidYMid slice',
    role: 'img',
    'aria-label': map.name,
  })

  const layerBg = el('g', { class: 'layer-bg' })
  const layerEdges = el('g', { class: 'layer-edges' })
  const layerRoute = el('g', {
    class: 'layer-route',
    'pointer-events': 'none',
  })
  const layerNodes = el('g', { class: 'layer-nodes' })
  const layerMarkers = el('g', { class: 'layer-markers' })
  // 路线在边之上、节点之下
  svg.append(layerBg, layerEdges, layerRoute, layerNodes, layerMarkers)

  if (bg) {
    layerBg.append(
      el('image', {
        class: 'map-bg',
        href: bg.href,
        x: 0,
        y: 0,
        width: bg.width,
        height: bg.height,
        preserveAspectRatio: 'none',
      }),
    )
  }

  for (const edge of map.edges) {
    const a = byId.get(edge.from)
    const b = byId.get(edge.to)
    if (!a || !b) continue

    const lo = Math.min(edge.from, edge.to)
    const hi = Math.max(edge.from, edge.to)
    layerEdges.append(
      el('line', {
        class: edge.hasMiasma ? 'map-edge miasma' : 'map-edge',
        'data-edge': `${lo}-${hi}`,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
      }),
    )
  }

  const truePortalConfirmed = isSkyCastleTruePortalConfirmed(map.nodes)

  for (const node of map.nodes) {
    const group = el('g', {
      class: [
        'map-node',
        node.isCurrent ? 'is-current' : '',
        node.hasMiasma ? 'is-miasma' : '',
        node.isVisited ? 'is-visited' : '',
        node.eventCleared ? 'is-cleared' : '',
        `type-${node.displayType}`,
      ]
        .filter(Boolean)
        .join(' '),
      'data-node-id': node.id,
      'data-raw-type': node.rawType,
      transform: `translate(${node.x}, ${node.y})`,
    })

    // 扩大点选：以坐标为中心的透明命中圆（图标仅作视觉）
    group.append(
      el('circle', {
        class: 'node-hit',
        r: half * 1.25,
      }),
    )

    if (useOfficialIcons) {
      // 底座与事件同为 45×50 精灵；共用锚点对齐发光环（约高 83%），勿分套缩放
      const baseW = nodeSize
      const baseH = nodeSize * (BASE_NATIVE_H / BASE_NATIVE_W)
      const imgX = -baseW * BASE_ANCHOR_X
      const imgY = -baseH * BASE_ANCHOR_Y
      group.append(
        el('image', {
          class: 'node-base',
          href: assets.baseIcon(node),
          x: imgX,
          y: imgY,
          width: baseW,
          height: baseH,
        }),
      )

      const eventSrc = assets.eventIcon(
        node.displayType,
        node.specialIncidentId,
        { truePortalConfirmed },
      )
      if (eventSrc) {
        group.append(
          el('image', {
            class: 'node-event',
            href: eventSrc,
            x: imgX,
            y: imgY,
            width: baseW,
            height: baseH,
          }),
        )
      }
    } else {
      group.append(
        el('circle', {
          class: 'node-body',
          r: half * 0.55,
          fill: node.color,
        }),
      )
    }

    const title = el('title')
    title.textContent = [
      `#${node.id} ${node.label}`,
      node.isCurrent ? '当前位置' : null,
      node.hasMiasma ? '瘴气覆盖（is_shrinking）' : null,
      node.isVisited ? '已访问' : null,
      node.eventCleared ? '事件已清除' : null,
      node.specialIncidentId != null
        ? `special_incident_id=${node.specialIncidentId}`
        : null,
    ]
      .filter(Boolean)
      .join(' · ')
    group.prepend(title)

    group.addEventListener('click', () => options.onNodeClick?.(node))
    group.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      e.stopPropagation()
      options.onNodeContextMenu?.(node)
    })
    group.addEventListener('pointerenter', () => options.onNodeHover?.(node))

    layerNodes.append(group)
  }

  const current = map.nodes.find((n) => n.isCurrent)
  if (current && useOfficialIcons) {
    const marker = el('g', {
      class: 'map-current-marker',
      transform: `translate(${current.x}, ${current.y})`,
      'pointer-events': 'none',
    })
    marker.append(
      el('image', {
        class: 'piece-glow',
        href: assets.pieceGlow,
        x: -half * 0.9,
        y: -half * 1.55,
        width: nodeSize * 0.9,
        height: nodeSize * 0.9,
      }),
      el('image', {
        class: 'piece',
        href: assets.piece,
        x: -half * 0.55,
        y: -half * 1.35,
        width: nodeSize * 0.55,
        height: nodeSize * 0.7,
      }),
    )
    layerMarkers.append(marker)
  }

  viewport.append(svg)

  const viewportApi = attachMapViewport(
    container,
    /** @type {SVGSVGElement} */ (svg),
    view,
    labelEl,
  )
  controls.addEventListener('click', (e) => {
    const btn =
      e.target instanceof Element ? e.target.closest('[data-zoom]') : null
    if (!btn) return
    const action = btn.getAttribute('data-zoom')
    if (action === 'in') viewportApi.zoomBy(ZOOM_STEP)
    else if (action === 'out') viewportApi.zoomBy(1 / ZOOM_STEP)
    else if (action === 'reset') viewportApi.reset()
  })

  /**
   * @param {HighlightFilter | HighlightTypeFilter | null} filter
   */
  function setHighlight(filter) {
    const active = filter != null
    svg.classList.toggle('is-filtering', active)

    for (const group of layerNodes.querySelectorAll('.map-node')) {
      const id = Number(group.getAttribute('data-node-id'))
      const node = byId.get(id)
      let match = false
      if (filter?.kind === 'current') match = !!node?.isCurrent
      else if (filter?.kind === 'type') {
        match = node?.displayType === filter.displayType
      }
      group.classList.toggle('is-highlighted', match)
    }

    const marker = layerMarkers.querySelector('.map-current-marker')
    if (marker) {
      marker.classList.toggle(
        'is-highlighted',
        filter?.kind === 'current',
      )
    }
  }

  /**
   * 高亮规划路径。
   * @param {number[] | null | undefined} pathIds
   * @param {{
   *   goalId?: number | null,
   *   viaIds?: number[],
   *   showCandidates?: boolean,
   * }} [opts]
   */
  function setRoutePath(pathIds, opts = {}) {
    const ids = pathIds?.length ? pathIds : []
    const active = ids.length > 0
    const goalId = opts.goalId ?? null
    const viaSet = new Set(opts.viaIds ?? [])
    const showCandidates = opts.showCandidates !== false
    svg.classList.toggle('is-routing', active)

    const idSet = new Set(ids)
    /** @type {Set<number>} */
    const candidates = new Set()
    if (active && showCandidates) {
      const tip = byId.get(ids[ids.length - 1])
      for (const adj of tip?.adjacentIds ?? []) {
        if (!idSet.has(adj)) candidates.add(adj)
      }
    }

    for (const group of layerNodes.querySelectorAll('.map-node')) {
      const id = Number(group.getAttribute('data-node-id'))
      const onRoute = idSet.has(id)
      group.classList.toggle('is-on-route', onRoute)
      group.classList.toggle(
        'is-route-tip',
        active && id === ids[ids.length - 1],
      )
      group.classList.toggle('is-route-start', active && id === ids[0])
      group.classList.toggle(
        'is-route-goal',
        active && goalId != null && id === goalId,
      )
      group.classList.toggle('is-route-via', active && viaSet.has(id))
      group.classList.toggle('is-route-candidate', candidates.has(id))
    }

    /** @type {Set<string>} */
    const edgeKeys = new Set()
    for (let i = 0; i < ids.length - 1; i++) {
      const lo = Math.min(ids[i], ids[i + 1])
      const hi = Math.max(ids[i], ids[i + 1])
      edgeKeys.add(`${lo}-${hi}`)
    }
    /** @type {Set<string>} */
    const candidateEdgeKeys = new Set()
    if (active && ids.length > 0 && showCandidates) {
      const tipId = ids[ids.length - 1]
      for (const adj of candidates) {
        const lo = Math.min(tipId, adj)
        const hi = Math.max(tipId, adj)
        candidateEdgeKeys.add(`${lo}-${hi}`)
      }
    }
    for (const line of layerEdges.querySelectorAll('.map-edge')) {
      const key = line.getAttribute('data-edge') || ''
      line.classList.toggle('is-on-route', edgeKeys.has(key))
      line.classList.toggle('is-route-candidate', candidateEdgeKeys.has(key))
    }

    layerRoute.replaceChildren()
    for (let i = 0; i < ids.length - 1; i++) {
      const a = byId.get(ids[i])
      const b = byId.get(ids[i + 1])
      if (!a || !b) continue
      layerRoute.append(
        el('line', {
          class: 'map-route-line',
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
        }),
      )
    }
  }

  return {
    svg,
    assets,
    setHighlight,
    setRoutePath,
    destroy() {
      viewportApi.destroy()
      container.replaceChildren()
    },
  }
}
