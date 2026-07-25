/**
 * 资源路径：始终优先本地 / 扩展包内 assets/。
 * CDN 仅在显式传入 `'cdn'` 时使用（调试用）。
 *
 * CDN：…/img_low/sp/arcarum3/assets/{rel}
 */

import { resolveSpecialEventIconFile } from './nodeTypes.js'

/** 相对 panel / map 页面：仓库或扩展根下的 assets/ */
export const LOCAL_ASSET_BASE = '../../assets'

/** @type {string} */
export const CDN_IMG_LOW =
  'https://prd-game-a-granbluefantasy.akamaized.net/assets/img_low/sp/arcarum3/assets'

/**
 * @param {string | null | undefined} [assetBase]
 *   省略 / `'local'` → 本地 assets；
 *   `'cdn'` → akamaized；
 *   其它字符串 → 自定义根路径（如 chrome.runtime.getURL('assets')）
 */
export function createAssetResolver(assetBase) {
  let raw
  if (assetBase === 'cdn') {
    raw = CDN_IMG_LOW
  } else if (assetBase == null || assetBase === '' || assetBase === 'local') {
    raw = LOCAL_ASSET_BASE
  } else {
    raw = assetBase
  }
  const base = raw.replace(/\/$/, '')

  /**
   * @param {string} rel  e.g. node_icon/1.png
   */
  function url(rel) {
    return `${base}/${rel.replace(/^\//, '')}`
  }

  /**
   * 事件图标：node_type → png；type 10 按 special_incident 子类后缀
   * 命名：`10_{suffix}.png`（如 teleport / research / teleport_glow / incident）
   * @param {number} displayType
   * @param {number | null | undefined} [specialIncidentId]
   * @param {{ truePortalConfirmed?: boolean }} [opts]
   */
  function eventIcon(displayType, specialIncidentId, opts = {}) {
    if (!displayType || displayType === 0) return null
    if (displayType === 10) {
      return url(
        `node_icon/${resolveSpecialEventIconFile(specialIncidentId, opts)}`,
      )
    }
    return url(`node_icon/${displayType}.png`)
  }

  /**
   * 底座图标：瘴气(miasma) / 已清除 / 普通
   * 是否瘴气笼罩请用 node.hasMiasma（见 mapModel.isMiasmaCovered；= is_shrinking）
   * @param {{ hasMiasma?: boolean, isShrinking?: boolean, eventCleared: boolean, displayType: number, isVisited: boolean }} node
   */
  function baseIcon(node) {
    const empty = node.displayType === 0 || node.eventCleared
    const miasma = Boolean(node.hasMiasma ?? node.isShrinking)
    if (miasma) {
      if (empty) {
        return url(
          node.isVisited || node.eventCleared
            ? 'node_icon/base_miasma_blank_cleared.png'
            : 'node_icon/base_miasma_blank.png',
        )
      }
      return url('node_icon/base_miasma.png')
    }
    if (empty && (node.isVisited || node.eventCleared)) {
      return url('node_icon/base_cleared.png')
    }
    return url('node_icon/base.png')
  }

  return {
    url,
    eventIcon,
    baseIcon,
    piece: url('node_icon/piece_1.png'),
    pieceGlow: url('node_icon/piece_glow.png'),
    currentPos: url('dungeon/btn_current_pos.png'),
    lineConnect: url('dungeon/line_connect_node.png'),
    lineAdjacent: url('dungeon/line_connect_node_adjacent.png'),
    /**
     * 地图背景：固定 map_bg/1.jpg。
     * TODO(map): dungeon.map_id 不是背景图编号，含义待确认；勿用其选图。
     * img_low 约为游戏坐标的 1/2，绘制时放大到坐标空间。
     */
    mapBg() {
      const nativeWidth = 1340
      const nativeHeight = 915
      const scale = 2
      return {
        href: url('map_bg/1.jpg'),
        nativeWidth,
        nativeHeight,
        scale,
        width: nativeWidth * scale,
        height: nativeHeight * scale,
      }
    },
  }
}
