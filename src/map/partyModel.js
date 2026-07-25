/**
 * 编队状态 party_status 解析
 *
 * GET /rest/arcarum3/dungeon/party_status → 角色对象数组。
 * 触发场景多（含获得导本后）；监听方不区分触发原因，有响应即更新。
 */

/**
 * @typedef {object} PartyMember
 * @property {number} slot  队伍序号（0 起，响应数组下标）
 * @property {number} hp  当前 HP（游戏常为字符串数字）
 * @property {number} maxHp  最大 HP
 * @property {boolean} isPc  是否主人公
 * @property {number | null} userNpcId  NPC 实例 id；主人公为 null
 * @property {string} imageId  立绘/头像 id（渲染待接入）
 * @property {number | null} attribute  属性枚举（待确认对照）
 */

/**
 * @param {unknown} raw
 * @param {number} slot
 * @returns {PartyMember | null}
 */
export function normalizePartyMember(raw, slot) {
  if (!raw || typeof raw !== 'object') return null
  const o = /** @type {Record<string, unknown>} */ (raw)
  const hp = Number(o.hp)
  const maxHp = Number(o.max_hp ?? o.maxHp)
  if (!Number.isFinite(hp) || !Number.isFinite(maxHp)) return null

  return {
    slot,
    hp,
    maxHp,
    isPc: Boolean(o.is_pc ?? o.isPc),
    userNpcId:
      o.user_npc_id != null
        ? Number(o.user_npc_id)
        : o.userNpcId != null
          ? Number(o.userNpcId)
          : null,
    imageId: String(o.image_id ?? o.imageId ?? ''),
    attribute:
      o.attribute != null && Number.isFinite(Number(o.attribute))
        ? Number(o.attribute)
        : null,
  }
}

/**
 * @param {unknown} payload  响应体：角色数组
 * @returns {PartyMember[]}
 */
export function parsePartyStatus(payload) {
  if (!Array.isArray(payload)) return []
  /** @type {PartyMember[]} */
  const out = []
  for (let i = 0; i < payload.length; i++) {
    const m = normalizePartyMember(payload[i], i)
    if (m) out.push(m)
  }
  return out
}
