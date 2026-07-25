/**
 * 「节点」列表：当前位置 + 编号类型图标，点击筛选地图高亮。
 */

import { NODE_TYPE, NODE_TYPE_META } from './nodeTypes.js'

/**
 * @typedef {{ kind: 'current' } | { kind: 'type', displayType: number } | null} NodeHighlightFilter
 */

/**
 * @param {{ url: (rel: string) => string, piece: string }} assets
 * @returns {{ key: string, label: string, short: string, src: string, filter: Exclude<NodeHighlightFilter, null> }[]}
 */
export function buildNodeTypeListItems(assets) {
  /** @type {{ key: string, label: string, short: string, src: string, filter: Exclude<NodeHighlightFilter, null> }[]} */
  const items = [
    {
      key: 'current',
      label: '当前位置',
      short: '当前',
      src: assets.piece,
      filter: { kind: 'current' },
    },
  ]

  for (const [type, meta] of Object.entries(NODE_TYPE_META)) {
    const displayType = Number(type)
    if (displayType === NODE_TYPE.EMPTY) continue
    const src =
      displayType === NODE_TYPE.SPECIAL
        ? assets.url('node_icon/10_incident.png')
        : assets.url(`node_icon/${displayType}.png`)
    items.push({
      key: `type-${displayType}`,
      label: meta.name,
      short: meta.short,
      src,
      filter: { kind: 'type', displayType },
    })
  }

  return items
}

/**
 * @param {HTMLElement} container
 * @param {{ url: (rel: string) => string, piece: string }} assets
 * @param {{
 *   selectedKey?: string | null,
 *   onSelect: (filter: NodeHighlightFilter, key: string | null) => void,
 * }} options
 */
export function renderNodeTypeList(container, assets, options) {
  const { selectedKey = null, onSelect } = options
  container.replaceChildren()

  for (const item of buildNodeTypeListItems(assets)) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'node-list-item'
    btn.dataset.key = item.key
    btn.title = item.label
    btn.setAttribute('aria-label', item.label)
    if (item.key === selectedKey) btn.classList.add('is-active')
    btn.innerHTML = `<img class="icon" src="${item.src}" alt="" />`
    btn.addEventListener('click', () => {
      const nextKey = item.key === selectedKey ? null : item.key
      onSelect(nextKey ? item.filter : null, nextKey)
    })
    container.append(btn)
  }
}
