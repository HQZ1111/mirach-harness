/**
 * `@/store/profile` shim — the profile registry.
 *
 * Upstream: named config islands (~/.hermes/profiles/<name>), each with its own
 * skills/toolsets/MCP config, switchable at runtime, plus per-profile theme and
 * remote-override state.
 *
 * Host: pi has exactly one global agent dir (~/.pi/agent) and no profile concept.
 * The capabilities page reads this store for two things only — the active profile
 * key (to scope query caches) and a normalized key for display. Both collapse to
 * a single constant here, which is the truth: there is one profile, and a scope
 * selector offering more would be inventing one.
 */

import { atom, computed } from 'nanostores'

/** The one profile this host has. `null` = "no explicit scope", which every
 *  scoped query in the capabilities tree treats as the ambient profile. */
export const $activeGatewayProfile = atom<string>('default')

export type { AgentProfileRoute } from '@/hermes-mirror/store/profile'

/** Upstream normalizes profile names for cache keys; with one profile the key is
 *  a constant, but the signature is kept (call sites pass `null`, strings and
 *  objects). */
export function normalizeProfileKey(profile?: null | string | { profile?: null | string }): string {
  if (profile && typeof profile === 'object') {
    return (profile.profile ?? '').trim() || 'default'
  }
  return (profile ?? '').trim() || 'default'
}

/**
 * 侧栏/页面用的 profile 作用域（上游 `store/profile.ts` 的同名 atom）。
 *
 * 上游的取值是具体 profile 名或 `ALL_PROFILES`（跨 profile 聚合视图）。
 * 宿主只有一份配置，所以恒为 `'default'`——**不是** `ALL_PROFILES`：
 * 镜像来的 `cron/index.tsx:369` 会把它喂给 `cronProfileForScope()`，
 * 而 `'all'` 在宿主 API 里没有对应语义（宿主 API 忽略 profile 参数）。
 * 给 `'default'` 让作用域键稳定，查询缓存不会因每次渲染重建。
 */
export const $profileScope = atom<string>('default')

/** 上游「全部 profile」的哨兵值。宿主的 `$profileScope` 永不为它，
 *  但镜像来的比较表达式需要这个常量存在（否则 tsc 报未导出）。 */
export const ALL_PROFILES = 'all'

/* ── 上游 profile 存储的宿主投影（对齐 2026-12-09）───────────────────────
 * 上游把这些原语做成 `/api/profiles` 的客户端；宿主里「agent / profile」
 * 就是机器人（bot = 具名 profile home），所以列表从 botsStore 投影，
 * 预热/新会话走宿主 IPC。只补镜像新代码需要的名字，不发明行为。 */
import type { ProfileInfo } from '@/hermes-mirror/types/hermes'
import { invoke } from '@tauri-apps/api/core'
import { botsStore } from '@/components/panes/hub/bots-store'
import { switchProfileBridge } from '@/components/panes/session-manage/active-profile-bridge'

/** 具名 profile 名册（`default` 不列——本体由常量表示）。 */
export const $profiles = atom<ProfileInfo[]>([])
const syncProfiles = (): void => {
  $profiles.set(
    botsStore.getState().bots.map((bot) => ({ name: bot.name, display_name: (bot as any).displayName ?? bot.name }) as ProfileInfo)
  )
}
botsStore.subscribe(syncProfiles)
syncProfiles()

/** 上游「下一次转场目标」（列头/侧栏的过渡态）；宿主没有档位动画，保留即可。 */
export const $gatewaySwapTarget = atom<null | string>(null)

/** 水合期间要保持的 profile（上游 agent-settings 的加载闸）。 */
export const $hydrationSyncProfile = atom<null | string>(null)

/** 预热一个 profile 的 home（宿主对偶 = `pi_profile_ensure`）。 */
export async function prewarmProfileBackend(profile?: null | string, _connectionId?: null | string | { forceLegacyRoute?: boolean }): Promise<void> {
  const name = normalizeProfileKey(profile)
  if (name === 'default') return
  await invoke('pi_profile_ensure', { name })
}

export const ensureGatewayProfile = prewarmProfileBackend

/** agent = 该 bot 的 profile。 */
export async function ensureGatewayAgent(
  agentId?: null | string,
  profile?: string,
  _options?: { beforeActivate?: (...args: any[]) => any; rejectIfNotActivated?: boolean; signal?: any }
): Promise<void> {
  await prewarmProfileBackend(profile ?? agentId)
}

/** 在某 profile 里开新会话（cwd 由调用方给；宿主 pi_new_session 落该 home）。 */
export async function newSessionInProfile(profile: null | string, cwd?: string): Promise<void> {
  await prewarmProfileBackend(profile)
  await invoke('pi_new_session', cwd ? { cwd } : {})
}

export async function newSessionInAgent(
  agentId: null | string | { connectionId?: string; profile?: string },
  profile?: string
): Promise<void> {
  const name = typeof agentId === 'object' && agentId ? agentId.profile : agentId
  await newSessionInProfile(profile ?? name ?? null)
}


/** 切档：宿主走 active-profile-bridge（runtime 注册的显式切换器）。 */
export function selectProfile(profile: string): void {
  void switchProfileBridge(profile === 'default' ? null : profile)
}

export function setActiveProfile(profile: string): void {
  void switchProfileBridge(profile === 'default' ? null : profile)
}

export function refreshProfiles(): Promise<ProfileInfo[]> {
  return Promise.resolve($profiles.get())
}

/** 上游侧栏「全部配置档案」开关（宿主对偶在 sidebar-view，这里只留签名）。
 *  真正的过滤由宿主侧栏自己做；镜像页只读。 */
export const $showAllProfiles = atom<boolean>(false)
export function setShowAllProfiles(value: boolean): void {
  $showAllProfiles.set(value)
}

/* 上游实现里的通用字符串/排序工具：镜像 profile 已同步上游，直接转出。 */
export {
  $activeProfile,
  $profileColors,
  $profileCreateRequest,
  $sessionListProfileScope,
  $profileOrder,
  defaultAgentDisplayName,
  messagingTotalsKey,
  prewarmProfilePick,
  profileLabel,
  refreshActiveProfile,
  requestFreshSession,
  setProfileColor,
  setProfileOrder,
  sidebarProfileForScope,
  sortByProfileOrder,
} from '@/hermes-mirror/store/profile'

export {
  $freshSessionRequest,
  $newChatConnectionId,
  $newChatProfile,
  $newChatRoute,
} from '@/hermes-mirror/store/profile'

export {
  captureNewChatSource,
  currentNewChatIntent,
  isLegacyNewChatProfile,
  openGatewayAgent,
  pinLegacyNewChatProfile,
} from '@/hermes-mirror/store/profile'

/* 上游 profile 剩下的助手（镜像实现已同步；宿主同名实现保留在上方，
 * 这些是补齐面）。 */
export {
  currentProfileSelectionRevision,
  cycleProfile,
  DEFAULT_AGENT_DISPLAY_NAME,
  invalidateNewChatIntent,
  invalidateProfileListFetches,
  pinNewChatProfile,
  pinNewChatRoute,
  requestProfileCreate,
  resolveActiveSourceOwnerRoute,
  resolveNewChatOwnerRoute,
  switchProfileToSlot,
  switchToDefaultProfile,
  toggleShowAllProfiles,
} from '@/hermes-mirror/store/profile'
export type { EnsureGatewayAgentOptions } from '@/hermes-mirror/store/profile'
