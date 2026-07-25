/**
 * 地图视口：通过改 SVG viewBox 缩放/平移（保持矢量清晰），角落 +/- 控件。
 * 缩放状态挂在 container 上，同尺寸地图重绘后保留。
 */

const MIN_SCALE = 0.5
const MAX_SCALE = 4
export const ZOOM_STEP = 1.15

/**
 * @typedef {{ x: number, y: number, width: number, height: number }} ViewBox
 * @typedef {{ scale: number, vx: number, vy: number, baseX: number, baseY: number, baseW: number, baseH: number }} ViewportState
 */

/** @type {WeakMap<HTMLElement, ViewportState>} */
const stateByHost = new WeakMap()

/**
 * @param {HTMLElement} host
 * @param {ViewBox} baseView
 */
function getState(host, baseView) {
  let state = stateByHost.get(host)
  const sameBase =
    state &&
    state.baseW === baseView.width &&
    state.baseH === baseView.height &&
    state.baseX === baseView.x &&
    state.baseY === baseView.y
  if (!sameBase) {
    state = {
      scale: 1,
      vx: baseView.x,
      vy: baseView.y,
      baseX: baseView.x,
      baseY: baseView.y,
      baseW: baseView.width,
      baseH: baseView.height,
    }
    stateByHost.set(host, state)
  }
  return /** @type {ViewportState} */ (state)
}

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/**
 * @param {HTMLElement} host  .arcarum-map-root
 * @param {SVGSVGElement} svg
 * @param {ViewBox} baseView
 * @param {HTMLElement} labelEl
 * @returns {{ destroy: () => void, reset: () => void, zoomBy: (factor: number) => void }}
 */
export function attachMapViewport(host, svg, baseView, labelEl) {
  const state = getState(host, baseView)
  let dragging = false
  let lastX = 0
  let lastY = 0
  let moved = false

  function viewSize() {
    return {
      width: state.baseW / state.scale,
      height: state.baseH / state.scale,
    }
  }

  function apply() {
    const { width, height } = viewSize()
    svg.setAttribute('viewBox', `${state.vx} ${state.vy} ${width} ${height}`)
    labelEl.textContent = `${Math.round(state.scale * 100)}%`
  }

  /**
   * 屏幕坐标 → 当前 viewBox 下的 SVG 用户坐标
   * @param {number} clientX
   * @param {number} clientY
   */
  function clientToSvg(clientX, clientY) {
    const rect = svg.getBoundingClientRect()
    const { width, height } = viewSize()
    const fx = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5
    const fy = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5
    return {
      x: state.vx + fx * width,
      y: state.vy + fy * height,
      fx,
      fy,
    }
  }

  /**
   * @param {number} nextScale
   * @param {number} clientX
   * @param {number} clientY
   */
  function zoomAt(nextScale, clientX, clientY) {
    const scale = clamp(nextScale, MIN_SCALE, MAX_SCALE)
    const { x, y, fx, fy } = clientToSvg(clientX, clientY)
    state.scale = scale
    const { width, height } = viewSize()
    state.vx = x - fx * width
    state.vy = y - fy * height
    apply()
  }

  function zoomBy(factor) {
    const rect = svg.getBoundingClientRect()
    zoomAt(
      state.scale * factor,
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    )
  }

  function reset() {
    state.scale = 1
    state.vx = state.baseX
    state.vy = state.baseY
    apply()
  }

  /** @param {WheelEvent} e */
  function onWheel(e) {
    e.preventDefault()
    const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP
    zoomAt(state.scale * factor, e.clientX, e.clientY)
  }

  /** @param {PointerEvent} e */
  function onPointerDown(e) {
    if (e.button !== 0) return
    if (e.target instanceof Element && e.target.closest('.map-zoom-controls')) {
      return
    }
    // 点在节点上时不启动拖拽，避免微移吞掉 click（路径规划依赖节点点击）
    if (e.target instanceof Element && e.target.closest('.map-node')) {
      return
    }
    dragging = true
    moved = false
    lastX = e.clientX
    lastY = e.clientY
    host.setPointerCapture(e.pointerId)
    host.classList.add('is-panning')
  }

  /** @param {PointerEvent} e */
  function onPointerMove(e) {
    if (!dragging) return
    const dx = e.clientX - lastX
    const dy = e.clientY - lastY
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true
    lastX = e.clientX
    lastY = e.clientY

    const rect = svg.getBoundingClientRect()
    const { width, height } = viewSize()
    if (rect.width > 0 && rect.height > 0) {
      state.vx -= (dx * width) / rect.width
      state.vy -= (dy * height) / rect.height
      apply()
    }
  }

  /** @param {PointerEvent} e */
  function onPointerUp(e) {
    if (!dragging) return
    dragging = false
    host.classList.remove('is-panning')
    try {
      host.releasePointerCapture(e.pointerId)
    } catch {
      /* already released */
    }
    if (moved) {
      const swallow = (ev) => {
        ev.stopPropagation()
        ev.preventDefault()
        host.removeEventListener('click', swallow, true)
      }
      host.addEventListener('click', swallow, true)
    }
  }

  host.addEventListener('wheel', onWheel, { passive: false })
  host.addEventListener('pointerdown', onPointerDown)
  host.addEventListener('pointermove', onPointerMove)
  host.addEventListener('pointerup', onPointerUp)
  host.addEventListener('pointercancel', onPointerUp)

  apply()

  return {
    zoomBy,
    reset,
    destroy() {
      host.removeEventListener('wheel', onWheel)
      host.removeEventListener('pointerdown', onPointerDown)
      host.removeEventListener('pointermove', onPointerMove)
      host.removeEventListener('pointerup', onPointerUp)
      host.removeEventListener('pointercancel', onPointerUp)
      host.classList.remove('is-panning')
    },
  }
}

/**
 * @param {HTMLElement} host
 * @returns {{ viewport: HTMLElement, controls: HTMLElement, labelEl: HTMLElement }}
 */
export function createMapViewportChrome(host) {
  host.classList.add('arcarum-map-root')

  const viewport = document.createElement('div')
  viewport.className = 'arcarum-map-viewport'

  const controls = document.createElement('div')
  controls.className = 'map-zoom-controls'
  controls.innerHTML = `
    <button type="button" class="map-zoom-btn" data-zoom="out" title="缩小" aria-label="缩小">−</button>
    <span class="map-zoom-label">100%</span>
    <button type="button" class="map-zoom-btn" data-zoom="in" title="放大" aria-label="放大">+</button>
    <button type="button" class="map-zoom-btn" data-zoom="reset" title="重置" aria-label="重置">⟲</button>
  `

  const labelEl = /** @type {HTMLElement} */ (
    controls.querySelector('.map-zoom-label')
  )

  host.replaceChildren(viewport, controls)
  return { viewport, controls, labelEl }
}
