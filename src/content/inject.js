/**
 * MAIN world 注入脚本（与 Tarou 同方案）
 * 仅挂接 jQuery ajaxSuccess，把请求 URL / 响应数据抛给 ISOLATED content script。
 * 禁止：改页面 DOM、代发请求、改写业务逻辑。
 *
 * 注意：动态插入的 <script async> 上 document.currentScript 常为 null，
 * 必须用 src 查询参数 / DOM 回退解析 extensionId，否则会静默不挂钩。
 */
;(() => {
  const maxAttempts = 100
  const interval = 100
  let attempts = 0

  /**
   * @returns {string | null}
   */
  function resolveExtensionId() {
    const cur = document.currentScript
    if (cur instanceof HTMLScriptElement && cur.src) {
      try {
        const id = new URL(cur.src).searchParams.get('extensionId')
        if (id) return id
      } catch {
        /* fall through */
      }
    }
    const nodes = document.querySelectorAll(
      'script[src*="content/inject.js"]',
    )
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i]
      if (!(el instanceof HTMLScriptElement) || !el.src) continue
      try {
        const id = new URL(el.src).searchParams.get('extensionId')
        if (id) return id
      } catch {
        /* continue */
      }
    }
    return null
  }

  const extensionId = resolveExtensionId()
  if (!extensionId) {
    console.debug('[arcarum] inject: no extensionId, skip')
    return
  }

  const flag = '__arcarumDungeonAjaxHooked'
  if (window[flag]) return
  window[flag] = true

  const checkJquery = setInterval(() => {
    const jq = window.jQuery || window.$
    if (typeof jq !== 'undefined') {
      clearInterval(checkJquery)
      jq(document).ajaxSuccess((_event, _xhr, settings, data) => {
        let detail
        try {
          detail = JSON.stringify({
            url: settings && settings.url,
            requestData: settings && settings.data,
            responseData: data,
          })
        } catch (err) {
          console.debug('[arcarum] inject: stringify failed', err)
          return
        }
        document.dispatchEvent(
          new CustomEvent(extensionId, {
            detail,
          }),
        )
      })
      console.debug('[arcarum] inject: ajaxSuccess hooked')
      return
    }
    if (++attempts > maxAttempts) {
      clearInterval(checkJquery)
      window[flag] = false
      console.debug('[arcarum] inject: jQuery not found')
    }
  }, interval)
})()
