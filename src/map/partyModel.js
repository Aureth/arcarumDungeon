/**
 * 编队状态 party_status 解析
 *
 * GET /rest/arcarum3/dungeon/party_status → 角色对象数组。
 * 地城事件也可能通过 action_type=300/301 的 after_party_status 携带最新快照。
 */

/** HAR 已确认的编队角色头像根路径（非游戏业务 API）。 */
export const PARTY_PORTRAIT_CDN_BASE =
  'https://prd-game-a-granbluefantasy.akamaized.net/assets/img/sp/assets'

/** action_scenario_list 中已确认的编队状态变化动作。 */
export const PARTY_STATUS_ACTION = Object.freeze({
  /** 地图回复事件：用 after_party_status 覆盖回复后的 HP。 */
  RECOVER: 300,
  /** 地图扣血事件：用 after_party_status 覆盖扣血后的 HP。 */
  DAMAGE: 301,
})

/** action_scenario_list 中的加入角色候选动作。 */
export const PARTY_RECRUIT_ACTION = 202

/**
 * @typedef {object} PartyMember
 * @property {number} slot  队伍序号（0 起，响应数组下标）
 * @property {number | null} hp  当前 HP；新成员等待完整快照时为 null
 * @property {number | null} maxHp  最大 HP；新成员等待完整快照时为 null
 * @property {boolean} isPc  是否主人公
 * @property {number | null} userNpcId  NPC 实例 id；主人公为 null
 * @property {string} imageId  角色头像 id；拼入 raid_normal 图片路径
 * @property {number | null} attribute  属性枚举（待确认对照）
 * @property {boolean} pending  是否仅由加入事件识别、尚待 party_status 补全 HP
 */

/**
 * action_type=202 中的可加入角色。
 *
 * @typedef {object} PartyRecruitCandidate
 * @property {number | null} userNpcId  来源 `user_npc_id`
 * @property {string} imageId  来源 `image_id`
 */

/**
 * 加入角色候选动作。
 *
 * @typedef {object} PartyRecruitActionScenario
 * @property {number} action_type  202=列出可加入角色
 * @property {unknown[]} npc_list  可加入角色候选
 * @property {string[]} [weapon_kind_list]  与事件武器条件相关，具体语义待确认
 * @property {number} [is_npc_full_member]  NPC 编队是否已满标志，枚举待确认
 */

/**
 * 地城事件内的编队状态变化。
 *
 * @typedef {object} PartyStatusActionScenario
 * @property {number} action_type  300=回复；301=扣血
 * @property {unknown[]} before_party_status  事件生效前角色快照
 * @property {unknown[]} after_party_status  事件生效后角色快照；用于覆盖面板状态
 * @property {boolean} [is_all_dead]  扣血事件生效后是否全灭；回复响应可不含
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
    pending: false,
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

/**
 * 从 incident_choose / proceed_node_event 等地城响应中提取最新编队快照。
 * 同一响应有多个 300/301 时采用最后一个动作的 after_party_status。
 *
 * @param {unknown} payload
 * @returns {PartyMember[] | null} null 表示响应不含编队状态变化
 */
export function extractPartyStatusFromEvent(payload) {
  if (!payload || typeof payload !== 'object') return null
  const list =
    /** @type {Record<string, unknown>} */ (payload).action_scenario_list
  if (!Array.isArray(list)) return null

  /** @type {PartyMember[] | null} */
  let latest = null
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const action =
      /** @type {Partial<PartyStatusActionScenario>} */ (raw)
    const actionType = Number(action.action_type)
    if (
      actionType !== PARTY_STATUS_ACTION.RECOVER &&
      actionType !== PARTY_STATUS_ACTION.DAMAGE
    ) {
      continue
    }
    if (!Array.isArray(action.after_party_status)) continue
    latest = parsePartyStatus(action.after_party_status)
  }
  return latest
}

/**
 * 战斗行动中某个前排位置结算后的 HP。
 *
 * @typedef {object} BattlePartyHpUpdate
 * @property {number} position  战斗前排位置（0 起）
 * @property {number} hp  该动作结算后的当前 HP
 */

/**
 * 递归收集已确认属于 player 的动作分支中的 pos/hp。
 * damage 既可能是数组，也可能是以攻击次数为键的对象。
 *
 * @param {unknown} value
 * @param {Map<number, number>} latest
 */
function collectBattlePartyHp(value, latest) {
  if (!value || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) collectBattlePartyHp(item, latest)
    return
  }

  const row = /** @type {Record<string, unknown>} */ (value)
  const position = Number(row.pos)
  const hp = Number(row.hp)
  if (
    Number.isInteger(position) &&
    position >= 0 &&
    Number.isFinite(hp) &&
    hp >= 0
  ) {
    latest.set(position, hp)
  }
  for (const nested of Object.values(row)) {
    if (nested && typeof nested === 'object') {
      collectBattlePartyHp(nested, latest)
    }
  }
}

/**
 * 从战斗行动响应中提取队员 HP。
 *
 * 已确认：
 * - `heal` / `damage` / `loop_damage` 且 `to=player`
 * - `attack` 且 `from=boss`
 * - `die` 且 `to=player`
 *
 * 同一位置在一个响应内变化多次时，采用 scenario 顺序中的最后值。
 *
 * @param {unknown} payload
 * @returns {BattlePartyHpUpdate[]}
 */
export function extractBattlePartyHpUpdates(payload) {
  if (!payload || typeof payload !== 'object') return []
  const scenario = /** @type {Record<string, unknown>} */ (payload).scenario
  if (!Array.isArray(scenario)) return []

  /** @type {Map<number, number>} */
  const latest = new Map()
  for (const raw of scenario) {
    if (!raw || typeof raw !== 'object') continue
    const action = /** @type {Record<string, unknown>} */ (raw)
    const cmd = String(action.cmd ?? '')
    const to = String(action.to ?? '')
    const from = String(action.from ?? '')

    if (
      to === 'player' &&
      (cmd === 'heal' || cmd === 'damage' || cmd === 'loop_damage')
    ) {
      collectBattlePartyHp(action.list, latest)
      continue
    }
    if (cmd === 'attack' && from === 'boss') {
      collectBattlePartyHp(action.damage, latest)
      continue
    }
    if (cmd === 'die' && to === 'player') {
      const position = Number(action.pos)
      if (Number.isInteger(position) && position >= 0) {
        latest.set(position, 0)
      }
    }
  }

  return [...latest].map(([position, hp]) => ({ position, hp }))
}

/**
 * 从 status.ability 的头像 URL 提取战斗位置对应的角色图像 id。
 *
 * @param {unknown} payload
 * @returns {Map<number, string>}
 */
function extractBattlePartyImageIds(payload) {
  const result = new Map()
  if (!payload || typeof payload !== 'object') return result
  const status = /** @type {Record<string, unknown>} */ (payload).status
  if (!status || typeof status !== 'object') return result
  const ability = /** @type {Record<string, unknown>} */ (status).ability
  if (!ability || typeof ability !== 'object') return result

  for (const raw of Object.values(
    /** @type {Record<string, unknown>} */ (ability),
  )) {
    if (!raw || typeof raw !== 'object') continue
    const row = /** @type {Record<string, unknown>} */ (raw)
    const position = Number(row.pos)
    if (!Number.isInteger(position) || position < 0) continue
    const src = String(row.src ?? '')
    const match = src.match(/\/([^/?]+)\.(?:jpe?g|png)(?:[?#]|$)/i)
    if (match && /^[a-z0-9_]+$/i.test(match[1])) {
      result.set(position, match[1])
    }
  }
  return result
}

/**
 * 战斗状态头像对 NPC 常省略皮肤后缀，以前 10 位数字角色 id 对齐。
 *
 * @param {string} imageId
 */
function battleCharacterIdentity(imageId) {
  const id = String(imageId ?? '')
  return id.match(/^(\d{10})/)?.[1] ?? id
}

/**
 * 把战斗行动中的前排 HP 变化合并回完整地城队伍。
 * status.ability 可用时优先按角色头像匹配，以免换人后把 0～3 号位写错；
 * 响应没有头像映射时才回退到 party_status 的 slot。
 *
 * @param {PartyMember[]} members
 * @param {unknown} payload
 * @returns {PartyMember[]}
 */
export function applyBattlePartyHpUpdates(members, payload) {
  const current = Array.isArray(members) ? members : []
  const updates = extractBattlePartyHpUpdates(payload)
  if (!current.length || !updates.length) return current

  const activeImageIds = extractBattlePartyImageIds(payload)
  let next = current
  for (const update of updates) {
    const activeImageId = activeImageIds.get(update.position)
    let index = -1
    if (activeImageId) {
      const identity = battleCharacterIdentity(activeImageId)
      index = current.findIndex(
        (member) => battleCharacterIdentity(member.imageId) === identity,
      )
    } else {
      index = current.findIndex(
        (member) => Number(member.slot) === update.position,
      )
    }
    if (index < 0 || Number(current[index].hp) === update.hp) continue
    if (next === current) next = [...current]
    next[index] = { ...next[index], hp: update.hp }
  }
  return next
}

/**
 * @param {unknown} raw
 * @returns {PartyRecruitCandidate | null}
 */
function normalizePartyRecruitCandidate(raw) {
  if (!raw || typeof raw !== 'object') return null
  const o = /** @type {Record<string, unknown>} */ (raw)
  const imageId = String(o.image_id ?? '').trim()
  if (!/^[a-z0-9_]+$/i.test(imageId)) return null
  const userNpcId =
    o.user_npc_id != null ? Number(o.user_npc_id) : null
  return {
    userNpcId:
      userNpcId != null && Number.isFinite(userNpcId) ? userNpcId : null,
    imageId,
  }
}

/**
 * 从 action_type=202 提取可加入角色候选；同一响应有多个时采用最后一组。
 *
 * @param {unknown} payload
 * @returns {PartyRecruitCandidate[] | null}
 */
export function extractPartyRecruitCandidates(payload) {
  if (!payload || typeof payload !== 'object') return null
  const list =
    /** @type {Record<string, unknown>} */ (payload).action_scenario_list
  if (!Array.isArray(list)) return null

  /** @type {PartyRecruitCandidate[] | null} */
  let latest = null
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const action =
      /** @type {Partial<PartyRecruitActionScenario>} */ (raw)
    if (
      Number(action.action_type) !== PARTY_RECRUIT_ACTION ||
      !Array.isArray(action.npc_list)
    ) {
      continue
    }
    latest = action.npc_list
      .map(normalizePartyRecruitCandidate)
      .filter((candidate) => candidate != null)
  }
  return latest
}

/**
 * 招募确认响应以 `voice/{image_id}_formationNN.mp3` 标识选中的角色。
 *
 * @param {unknown} payload
 * @returns {string | null}
 */
export function extractPartyRecruitImageId(payload) {
  if (!payload || typeof payload !== 'object') return null
  const voice = /** @type {Record<string, unknown>} */ (payload)
    .formation_voice
  if (typeof voice !== 'string') return null
  const match = voice.match(/(?:^|\/)([a-z0-9_]+)_formation\d+\.mp3$/i)
  return match?.[1] ?? null
}

/**
 * 把已确认但尚无 HP 快照的新角色追加到当前编队。
 * 后续完整 party_status 会直接覆盖这个待同步成员。
 *
 * @param {PartyMember[]} members
 * @param {string} imageId
 * @param {PartyRecruitCandidate[] | null | undefined} candidates
 * @returns {PartyMember[]}
 */
export function appendPendingPartyRecruit(
  members,
  imageId,
  candidates,
) {
  const current = Array.isArray(members) ? members : []
  if (!/^[a-z0-9_]+$/i.test(imageId)) return current
  if (current.some((member) => member.imageId === imageId)) return current
  const candidate = Array.isArray(candidates)
    ? candidates.find((item) => item.imageId === imageId)
    : null
  const nextSlot =
    current.reduce((max, member) => {
      const slot = Number(member.slot)
      return Number.isFinite(slot) ? Math.max(max, slot) : max
    }, -1) + 1
  return [
    ...current,
    {
      slot: nextSlot,
      hp: null,
      maxHp: null,
      isPc: false,
      userNpcId: candidate?.userNpcId ?? null,
      imageId,
      attribute: null,
      pending: true,
    },
  ]
}

/**
 * 根据 party_status 的 `is_pc` / `image_id` 生成角色头像地址。
 * HAR 已确认：主人公位于 leader，其余角色位于 npc。
 *
 * @param {Pick<PartyMember, 'isPc' | 'imageId'> | null | undefined} member
 * @returns {string | null}
 */
export function partyPortraitUrl(member) {
  const imageId = String(member?.imageId ?? '').trim()
  if (!/^[a-z0-9_]+$/i.test(imageId)) return null
  const kind = member?.isPc ? 'leader' : 'npc'
  return `${PARTY_PORTRAIT_CDN_BASE}/${kind}/raid_normal/${imageId}.jpg`
}
