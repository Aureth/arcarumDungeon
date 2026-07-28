/**
 * ISOLATED content script（经典脚本，勿用 import）
 *
 * Chrome content_scripts 对 `"type":"module"` 支持不稳定/易被忽略，
 * 静态 import 会报：Cannot use import statement outside a module。
 * 此处内联与 `src/shared/messages.js` 对齐的最小常量；权威过滤仍在 background。
 *
 * - 用户开启监听后，向 MAIN world 注入 inject.js（jQuery ajaxSuccess）
 * - 过滤地城相关 URL，转发 JSON 给 background
 * - 禁止：改游戏页可见 UI / 代发游戏请求
 *
 * 可被 content_scripts 与 scripting.executeScript 重复注入；用 init 守卫避免双注册。
 * background 优先经 `__arcarumContent` + executeScript 调用，避免 sendMessage 竞态。
 *
 * 扩展「重新加载」后旧实例会变成孤儿：DOM 监听仍在，但 chrome.* 抛
 * Extension context invalidated。必须检测并摘掉监听，避免写入错误页。
 */

;(function initArcarumPassive() {
  if (globalThis.__arcarumPassiveInit) return
  globalThis.__arcarumPassiveInit = true

  /** @type {boolean} */
  let listening = false
  /** @type {boolean} */
  let injected = false
  /** @type {boolean} */
  let eventBound = false
  /** @type {string} */
  let bridgeEventType = ''
  /** @type {((e: Event) => void) | null} */
  let bridgeHandler = null

  /** 与 shared/messages.js 的 MSG 键保持一致 */
  const MSG = {
    AJAX_CAPTURED: 'AJAX_CAPTURED',
    ENABLE_AJAX_LISTEN: 'ENABLE_AJAX_LISTEN',
    DISABLE_AJAX_LISTEN: 'DISABLE_AJAX_LISTEN',
    LISTEN_STATUS: 'LISTEN_STATUS',
  }

  /** 可启用监听：arcarum3 及子页（与 shared LISTEN_PAGE_URL_RE 对齐） */
  const LISTEN_PAGE_URL_RE = /arcarum3/i
  /** 粗过滤；精确接口匹配在 background `isObservedAjaxUrl` */
  const DUNGEON_AJAX_HINT_RE = /arcarum3\/dungeon/i
  const BATTLE_ACTION_AJAX_HINT_RE =
    /\/rest\/(?:raid|multiraid)\/(?:normal_attack_result|summon_result|fatal_chain_result|ability_result|group_gauge_action_result|temporary_item_result|event_temporary_item_result|user_recovery)\.json\b/i

  /** @returns {boolean} */
  function isContextValid() {
    try {
      return Boolean(chrome.runtime?.id)
    } catch {
      return false
    }
  }

  function tearDownOrphan() {
    listening = false
    if (bridgeHandler && bridgeEventType) {
      document.removeEventListener(bridgeEventType, bridgeHandler)
    }
    bridgeHandler = null
    eventBound = false
  }

  /**
   * @param {string} url
   */
  function isGameTabUrl(url) {
    try {
      const u = new URL(url)
      return (
        u.hostname.endsWith('granbluefantasy.jp') ||
        u.hostname === 'gbf.game.mbga.jp'
      )
    } catch {
      return false
    }
  }

  /**
   * @param {string} url
   */
  function isListenPageUrl(url) {
    if (!isGameTabUrl(url)) return false
    return LISTEN_PAGE_URL_RE.test(url)
  }

  /**
   * @param {string} url
   */
  function isObservedAjaxUrl(url) {
    return (
      DUNGEON_AJAX_HINT_RE.test(url) ||
      BATTLE_ACTION_AJAX_HINT_RE.test(url)
    )
  }

  function ensureAjaxBridge() {
    if (eventBound) return
    if (!isContextValid()) return
    eventBound = true
    bridgeEventType = chrome.runtime.id
    bridgeHandler = (e) => {
      if (!isContextValid()) {
        tearDownOrphan()
        return
      }
      if (!listening) return
      const detail = /** @type {CustomEvent} */ (e).detail
      let parcel
      try {
        parcel = typeof detail === 'string' ? JSON.parse(detail) : detail
      } catch {
        return
      }
      const url = String(parcel?.url || '')
      if (!isObservedAjaxUrl(url)) return
      try {
        void chrome.runtime
          .sendMessage({
            type: MSG.AJAX_CAPTURED,
            url,
            responseData: parcel.responseData,
            requestData: parcel.requestData ?? null,
          })
          .catch(() => {
            // SW 短暂未就绪
          })
      } catch {
        tearDownOrphan()
      }
    }
    document.addEventListener(bridgeEventType, bridgeHandler)
  }

  function injectAjaxHook() {
    if (injected) return
    if (!isContextValid()) return
    let base
    try {
      base = chrome.runtime.getURL('src/content/inject.js')
    } catch {
      tearDownOrphan()
      return
    }
    if (document.querySelector(`script[src^="${base}"]`)) {
      injected = true
      return
    }
    const script = document.createElement('script')
    // 动态 script 默认 async；false 更易让 inject 同步读到自身 src
    script.async = false
    const params = new URLSearchParams({ extensionId: chrome.runtime.id })
    script.src = `${base}?${params}`
    const doc = document.head || document.documentElement
    doc.appendChild(script)
    script.addEventListener('load', () => {
      script.remove()
    })
    script.addEventListener('error', () => {
      injected = false
      console.debug('[arcarum] inject.js failed to load')
    })
    injected = true
  }

  /**
   * @param {boolean} enabled
   */
  async function setListening(enabled) {
    if (!isContextValid()) {
      tearDownOrphan()
      return
    }
    listening = enabled
    ensureAjaxBridge()
    if (enabled) injectAjaxHook()
    try {
      await chrome.storage.local.set({ listenEnabled: enabled })
    } catch {
      tearDownOrphan()
    }
  }

  function statusPayload() {
    return {
      ok: true,
      listening,
      onListenPage: isListenPageUrl(location.href),
      href: location.href,
    }
  }

  /** @type {{ enable: () => Promise<object>, disable: () => Promise<object>, status: () => object }} */
  globalThis.__arcarumContent = {
    async enable() {
      // 硬边界：仅 arcarum3 页挂钩；勿像 Tarou 那样进站即 inject
      if (!isListenPageUrl(location.href)) {
        listening = false
        return {
          ok: false,
          error: 'not_listen_page',
          ...statusPayload(),
          listening: false,
        }
      }
      await setListening(true)
      return { ...statusPayload(), listening: true }
    },
    async disable() {
      await setListening(false)
      return { ok: true, listening: false }
    },
    status() {
      return statusPayload()
    },
  }

  async function bootFromStorage() {
    if (!isContextValid()) return
    try {
      const data = await chrome.storage.local.get('listenEnabled')
      if (data.listenEnabled && isListenPageUrl(location.href)) {
        await setListening(true)
      }
    } catch {
      tearDownOrphan()
    }
  }

  try {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!isContextValid()) {
        sendResponse({ ok: false, error: 'context_invalidated' })
        return false
      }
      const type = message?.type
      ;(async () => {
        switch (type) {
          case MSG.ENABLE_AJAX_LISTEN:
            sendResponse(await globalThis.__arcarumContent.enable())
            break
          case MSG.DISABLE_AJAX_LISTEN:
            sendResponse(await globalThis.__arcarumContent.disable())
            break
          case MSG.LISTEN_STATUS:
            sendResponse(globalThis.__arcarumContent.status())
            break
          default:
            sendResponse({ ok: false, error: 'unknown_type' })
        }
      })().catch((err) => {
        try {
          sendResponse({ ok: false, error: String(err?.message || err) })
        } catch {
          /* ignore */
        }
      })
      return true
    })
  } catch {
    tearDownOrphan()
    return
  }

  void bootFromStorage()
})()
