import type { ConnectionState } from '@hermes/shared'
import { atom } from 'nanostores'

import { setApiRequestLocalMode } from '@/hermes-mirror/api/client'
import { lastVisibleMessageIsUser } from '@/hermes-mirror/app/chat/thread-loading'
import type { ContextSuggestion } from '@/hermes-mirror/app/types'
import type { MirachConnection } from '@/hermes-mirror/global'
import type { ChatMessage } from '@/hermes-mirror/lib/chat-messages'
import {
  activeConnectionScopeSuffix,
  connectionScopeSuffix,
  rescopeConnectionScopedStores
} from '@/hermes-mirror/lib/connection-scoped'
import { hostHas } from '@/hermes-mirror/lib/host-capabilities'
import { isMessagingSource } from '@/hermes-mirror/lib/session-source'
import type { TileSessionFocusStamp } from '@/hermes-mirror/lib/session-timer-since'
import {
  persistBoolean,
  persistString,
  readJson,
  storedBoolean,
  storedString,
  writeJson,
} from '@/hermes-mirror/lib/storage'
import type { SessionInfo, UsageStats } from '@/hermes-mirror/types/hermes'

import { isSessionRemovalPending } from './session-removal'
import type { SessionOwnerRoute, SessionOwnerScope } from './session-request-router'
import { clearUnreadOnOpen } from './session-unread-remote'

type Updater<T> = T | ((current: T) => T)
export type ComposerModelSource = '' | 'default' | 'manual'

export interface ComposerModelSelection {
  model: string
  provider: string
  source: ComposerModelSource
}

const WORKSPACE_CWD_KEY = 'hermes.desktop.workspace-cwd'

// The composer's model/effort/fast is sticky UI state, NOT the profile default
// (that lives in Settings → Model). Persisting it in localStorage makes a pick
// follow across Cmd+N and app restarts instead of snapping back to the default.
// Model/provider/source are scoped to the remote (connection, profile) owner so
// a provider authenticated on one profile cannot contaminate another profile's
// session.create. Local/single-backend users retain the historical bare keys.
const COMPOSER_MODEL_KEY = 'hermes.desktop.composer.model'
const COMPOSER_PROVIDER_KEY = 'hermes.desktop.composer.provider'
const COMPOSER_MODEL_SOURCE_KEY = 'hermes.desktop.composer.model-source'
const COMPOSER_EFFORT_KEY = 'hermes.desktop.composer.reasoning-effort'
const COMPOSER_FAST_KEY = 'hermes.desktop.composer.fast'
const COMPOSER_SERVICE_TIER_KEY = 'hermes.desktop.composer.service-tier'

// Unlike presentation-oriented $connection, this scope is published from the
// gateway activation coordinate before profile-change effects can reseed the
// composer. null means the exact owner is temporarily unknown: values may still
// paint, but must not be written through the previous backend's storage key.
let composerSelectionScope: string | null = ''

function composerScopeForConnection(connection: MirachConnection | null): string | null {
  if (!connection) {
    return null
  }

  // Electron may infer the sole `local` registry id onto the ordinary primary
  // descriptor. That remains the legacy single-backend path: only an explicit
  // registry-scoped route earns a new namespace.
  if (connection.mode !== 'remote' && !connection.registryScoped) {
    return ''
  }

  if (connection.connectionId) {
    return `.registry.${encodeURIComponent(connection.connectionId)}.${encodeURIComponent(connection.profile || 'default')}`
  }

  return connectionScopeSuffix(connection)
}

function composerSelectionKey(base: string): string | null {
  return composerSelectionScope === null ? null : `${base}${composerSelectionScope}`
}

function storedComposerString(base: string): string | null {
  const key = composerSelectionKey(base)

  return key === null ? null : storedString(key)
}

// The last chat the user had open, so a relaunch lands back on it instead of an
// empty new-chat. Stored (not runtime) id — the route is keyed by stored id.
//
// Scoped per profile with an explicit namespace (`.profile.<encoded>`) and
// encodeURIComponent so a profile name carrying `/` or other reserved chars
// cannot collide or leak across keys. Legacy global (unsuffixed) keys are
// discarded on first read to prevent cross-profile bleed — ownership of the old
// global values is unknowable, and guessing the owning profile is exactly the
// cross-profile corruption this storage boundary prevents (#67709).
const LAST_SESSION_KEY = 'hermes.desktop.lastSessionId'
const LAST_ROUTE_KEY = 'hermes.desktop.lastRoute'

function profileNavigationKey(base: string, profile: string): string {
  const key = profile.trim() || 'default'

  // Also carries the CONNECTION scope: the same profile name on a different
  // gateway is a different backend with its own sessions, and windows on
  // different gateways share this localStorage area — restoring one
  // gateway's remembered session under another navigates to a session that
  // backend has never seen (#77318).
  return `${base}.profile.${encodeURIComponent(key)}${activeConnectionScopeSuffix()}`
}

// Discard legacy global keys once per tick. A module-level flag avoids
// redundant synchronous localStorage reads on every get/set call within
// the same synchronous block. The flag resets on cross-window `storage`
// events, which are the only way another window can recontaminate between
// ticks.
let legacyDiscardNeeded = true

if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key === LAST_SESSION_KEY || e.key === LAST_ROUTE_KEY) {
      legacyDiscardNeeded = true
    }
  })
}

function discardLegacyRememberedNavigation(): void {
  if (!legacyDiscardNeeded) {
    return
  }

  legacyDiscardNeeded = false

  // Ownership of the old global values is unknowable. Never migrate them into
  // a profile: guessing is exactly the cross-profile corruption this storage
  // boundary prevents.
  if (storedString(LAST_SESSION_KEY) !== null) {
    persistString(LAST_SESSION_KEY, null)
  }

  if (storedString(LAST_ROUTE_KEY) !== null) {
    persistString(LAST_ROUTE_KEY, null)
  }
}


/** A renamed profile keeps its sessions, so the remembered session / route and
 *  every owner hint pointing at the old name move to the new one instead of
 *  routing the next open at a backend that no longer exists (#111868). */
export function migrateRememberedNavigationForProfile(oldProfile: string, newProfile: string): void {
  discardLegacyRememberedNavigation()

  for (const base of [LAST_SESSION_KEY, LAST_ROUTE_KEY]) {
    const value = storedString(profileNavigationKey(base, oldProfile))

    if (value !== null) {
      persistString(profileNavigationKey(base, newProfile), value)
      persistString(profileNavigationKey(base, oldProfile), null)
    }
  }
}

export function migrateSessionOwnerHintsForProfile(oldProfile: string, newProfile: string): void {
  const from = oldProfile.trim() || 'default'
  const to = newProfile.trim() || 'default'
  let changed = false

  for (const [key, entry] of [...sessionOwnerHints]) {
    const { route } = entry

    // Local-connection hints only, like every other rename family: a same-named
    // profile on another connection was not renamed.
    if (route.connectionId !== 'local' || (route.profile !== from && route.targetProfile !== from)) {
      continue
    }

    sessionOwnerHints.delete(key)
    rememberSessionOwnerHint(entry.id, {
      ...route,
      profile: route.profile === from ? to : route.profile,
      ...(route.targetProfile === from ? { targetProfile: to } : {})
    })
    changed = true
  }

  if (changed) {
    persistSessionOwnerHints()
  }
}
function messagingListOwnerForOmittedProfile(session: SessionInfo | undefined): SessionOwnerScope {
  if (!session || !isMessagingSource(session.source) || !messagingListServer) {
    return undefined
  }

  const connectionId = messagingListServer.connectionId?.trim() || ''
  const profile = messagingListServer.profile?.trim() || 'default'

  // Non-primary list: the connection is the owner. A bare profile would
  // collapse onto the primary socket.
  if (connectionId && connectionId !== 'local') {
    return { connectionId, profile }
  }

  // Primary pool served this list. Name its profile door; do not fall through
  // to the ambient request.
  return profile
}

/**
 * The complete known owner of a session: the EXACT route when the row is
 * connection-tagged (an optimistic row from a routed create, a foreign
 * registry row from the unified-list splice, or a tag mergeSessionPage carried
 * across a refresh), else the open-time / create-time owner hint when it
 * agrees with the row, else the bare profile. Session-scoped RPC callers must
 * use this instead of `knownSessionProfile`: two sources can expose the same
 * profile name, so returning only that name silently collapses the route back
 * to the local/profile-only path. The exact rungs are what let a session's
 * owner be reconstructed after the bounded hint map has evicted it or the app
 * relaunched. A messaging row that omits `profile` is still owned by the
 * backend that served its list: a non-primary list keeps that connection,
 * and a primary-pool list names the primary profile door. An unrecorded
 * list is not assumed to be primary.
 */
export function knownSessionOwner(sessions: readonly SessionInfo[], sessionId: null | string): SessionOwnerScope {
  if (!sessionId) {
    return undefined
  }

  const session = sessions.find(candidate => sessionMatchesStoredId(candidate, sessionId))
  const profile = session?.profile?.trim()
  const connectionId = session?.connection_id?.trim()
  const hint = getSessionOwnerHint(sessionId)

  if (connectionId) {
    return { connectionId, profile: profile || 'default' }
  }

  const hintProfiles = new Set([hint?.profile.trim() || 'default', hint?.targetProfile?.trim() || 'default'])

  if (hint && (!profile || hintProfiles.has(profile || 'default'))) {
    return hint
  }

  if (profile) {
    return profile
  }

  const served = messagingListOwnerForOmittedProfile(session)

  if (served) {
    return served
  }

  return hint
}
function workspaceCwdKey(connection: MirachConnection | null = $connection.get()): string {
  const profile = connection?.profile?.trim() || 'default'

  if (connection?.mode !== 'remote') {
    // One desktop runs several local profiles, and one shared key let the last
    // profile's project leak into every other profile's new chats (#96834).
    // The default profile keeps the bare key — byte-identical for
    // single-profile users, the connection-scoped.ts contract.
    return profile === 'default' ? WORKSPACE_CWD_KEY : `${WORKSPACE_CWD_KEY}.profile.${encodeURIComponent(profile)}`
  }

  const base = encodeURIComponent(connection.baseUrl || 'remote')

  return `${WORKSPACE_CWD_KEY}.remote.${base}.${encodeURIComponent(profile)}`
}

export const getRememberedWorkspaceCwd = (): string => storedString(workspaceCwdKey())?.trim() || ''
export type NewChatWorkspaceTarget = null | string | undefined
interface AppAtom<T> {
  get: () => T
  set: (value: T) => void
}

function updateAtom<T>(store: AppAtom<T>, next: Updater<T>) {
  store.set(typeof next === 'function' ? (next as (current: T) => T)(store.get()) : next)
}

/** Durable id for pinning. Auto-compression rotates a conversation's session
 *  id (root -> continuation tip), so pins keyed on the live id evaporate. The
 *  lineage root is stable across every compression, so we pin on that. */
export const sessionPinId = (session: Pick<SessionInfo, '_lineage_root_id' | 'id'>): string =>
  session._lineage_root_id ?? session.id

/** True when a stored/lineage id resolves to this session — it matches either
 *  the live id or the stable lineage root (see sessionPinId). The one place the
 *  "same conversation across compression" test lives. */
export const sessionMatchesStoredId = (
  session: Pick<SessionInfo, '_lineage_ids' | '_lineage_root_id' | 'id'>,
  storedSessionId: string
): boolean =>
  session.id === storedSessionId ||
  session._lineage_root_id === storedSessionId ||
  Boolean(session._lineage_ids?.includes(storedSessionId))

// Alias lookup, memoized per sessions-list reference. `lineageAliases` runs
// per cached session state per status projection per message delta — an
// O(sessions) scan there multiplies out to states × sessions × ~30Hz per busy
// session, which is what made a populated recents list drag every stream. The
// list is replaced wholesale (never mutated), so its reference is the cache key.
type LineageRow = Pick<SessionInfo, '_lineage_ids' | '_lineage_root_id' | 'id'>
const lineageIndexBySessions = new WeakMap<readonly LineageRow[], Map<string, string[]>>()

function lineageIndex(sessions: readonly LineageRow[]): Map<string, string[]> {
  const cached = lineageIndexBySessions.get(sessions)

  if (cached) {
    return cached
  }

  const index = new Map<string, string[]>()

  const add = (key: string, value: string) => {
    const bucket = index.get(key)

    if (!bucket) {
      index.set(key, [value])
    } else if (!bucket.includes(value)) {
      bucket.push(value)
    }
  }

  for (const session of sessions) {
    add(session.id, session.id)

    if (session._lineage_root_id) {
      add(session.id, session._lineage_root_id)
      add(session._lineage_root_id, session.id)
      add(session._lineage_root_id, session._lineage_root_id)
    }

    // Chains three+ segments deep: the projected row carries every id the
    // conversation has answered to, so a surface keyed to a MIDDLE segment
    // (it was the tip when the surface opened) still aliases to the rest.
    // Without this, only tip↔root connect and such a surface reads as a
    // different conversation — one chat open twice after a compaction.
    const ids = session._lineage_ids

    if (ids && ids.length > 1) {
      for (const a of ids) {
        for (const b of ids) {
          add(a, b)
        }
      }
    }
  }

  lineageIndexBySessions.set(sessions, index)

  return index
}

/** Every id one conversation answers to: the id we were handed, plus the live
 *  id and lineage root of each session it resolves to.
 *
 *  Status sets are published under a session's CURRENT stored id, but a sidebar
 *  row, a persisted tile, and the route can each hold a different tip of the
 *  same lineage after a compression. Publishing every alias lets those surfaces
 *  keep using a plain membership test instead of each re-deriving lineage —
 *  and getting it wrong, which reads as a running session going idle mid-turn. */
export function lineageAliases(storedId: string, sessions: readonly LineageRow[]): string[] {
  // Every key is in its own bucket by construction, so the bucket IS the
  // alias set. Copied so no caller can mutate the shared index.
  return lineageIndex(sessions).get(storedId)?.slice() ?? [storedId]
}

/**
 * Stable composer + `/queue` scope for a selected stored session.
 *
 * Same durability rule as {@link sessionPinId}: prefer the lineage root so
 * auto-compression tip rotation does not remount the composer onto an empty
 * draft/queue key mid-keystroke. Falls back to the live id when the row is
 * not in the in-memory list yet.
 */
export function resolveComposerSessionKey(
  selectedSessionId: string | null | undefined,
  sessions: readonly Pick<SessionInfo, '_lineage_root_id' | 'id'>[]
): string | null {
  if (!selectedSessionId) {
    return null
  }

  const row = sessions.find(session => sessionMatchesStoredId(session, selectedSessionId))

  return row ? sessionPinId(row) : selectedSessionId
}

/** Merge a fresh server session page into the in-memory list, keeping any
 *  row the server omitted that we still want visible — both still-"working"
 *  sessions and pinned sessions.
 *
 *  Two reasons the server drops a row we must keep:
 *
 *  1. A brand-new session's first user message isn't flushed to the session store
 *     until its turn is persisted, so `listSessions(min_messages=1)` skips
 *     sessions that are mid-first-response. Because every `message.complete`
 *     triggers a full refresh, a hard replace makes concurrent new chats vanish
 *     the instant any one of them finishes.
 *  2. The sidebar lists only the most-recent page (`SIDEBAR_SESSIONS_PAGE_SIZE`)
 *     ordered by activity. A pinned conversation that hasn't been touched in a
 *     while falls off that page, so a hard replace silently evicts it from the
 *     in-memory list — and because the Pinned section resolves pins against
 *     that list, the pin "disappears until you refresh".
 *
 *  `keepIds` carries both the working set and the pinned set. Pins are stored
 *  on the durable lineage-root id (see {@link sessionPinId}), while the loaded
 *  row surfaces under its live compression tip, so we match a survivor by
 *  either its live `id` or its `_lineage_root_id`. Optimistic deletes/archives
 *  drop the row from `previous` (and unpin it), so a removed session can't be
 *  resurrected here. */
const profileKeyOf = (profile: null | string | undefined): string => (profile ?? '').trim() || 'default'
export const $connection = atom<MirachConnection | null>(null)
export const $gatewayState = atom<ConnectionState>('idle')
export const $sessions = atom<SessionInfo[]>([])
// Cron-job sessions (source === 'cron') are fetched as their own list so the
// scheduler's always-newest sessions never crowd recents out of the page
// budget. Powers the collapsed "Cron jobs" sidebar section.
export const $cronSessions = atom<SessionInfo[]>([])
// Messaging-platform sessions (telegram/discord/...) are fetched as their own
// slice — separate from local recents — so each platform renders a
// self-managed sidebar section and never interleaves with (or buries) local
// chats in the recents page. One combined fetch seeds every platform; a
// platform that exceeds this cap gets its own per-platform "load more".
export const $messagingSessions = atom<SessionInfo[]>([])
/** The backend that served the current messaging list. Null until a list
 *  publish records it. `connectionId` is null for the primary pool; a
 *  non-primary registry id must be kept. `profile` is null when the client
 *  omitted a named profile on that request. */
export interface MessagingListServer {
  connectionId: null | string
  profile: null | string
}

let messagingListServer: MessagingListServer | null = null
// Exact per-platform conversation totals, keyed by source id. Empty until a
// per-platform "load more" fetch resolves it (the combined seed fetch only
// knows the aggregate), so sections fall back to their loaded count.
const $messagingPlatformTotals = atom<Record<string, number>>({})
// True when the combined seed fetch hit MESSAGING_SECTION_LIMIT, so at least
// one platform may have more rows on disk than were loaded.
const $messagingTruncated = atom<boolean>(false)

/**
 * Ownership stubs for UNLISTED draft tiles (the tab-strip "+" / project
 * sidebar "+" with `listed: false`, see `openNewSessionTile`). A brand-new
 * backend session is in-memory only until its first turn persists a row, so
 * these drafts have no row in any sidebar slice — yet the tile's immediate
 * `session.resume` must still name the backend that minted them. Without a
 * stub, a draft minted on the legacy ambient route (null owner route: local
 * source + named profile) records its owner NOWHERE — no tile route, no hint,
 * no row — and every session-scoped RPC fails closed with
 * SessionOwnerResolutionError on multi-profile installs (#102792).
 *
 * Stubs carry the SAME owner stamps an optimistic row would (ambient profile
 * when the create was unrouted, exact connection tag when routed) but live
 * outside $sessions so the drafts stay out of the visible sidebar list. Real
 * rows always outrank stubs (shadow-filtered below); the first send replaces
 * the stub via the normal optimistic upsert.
 */
export const $unlistedSessionOwnerRows = atom<SessionInfo[]>([])

/** Drop stubs shadowed by a real row `id` already present in `rows`. Returns
 *  `rows` untouched (same reference) when there is nothing to append, so
 *  per-list memo caches keyed on the array identity still hit. */
function withUnlistedOwnerStubs(rows: SessionInfo[], stubs: readonly SessionInfo[]): SessionInfo[] {
  if (!stubs.length) {
    return rows
  }

  const listed = new Set<string>()

  for (const row of rows) {
    listed.add(row.id)
  }

  const visible = stubs.filter(stub => !listed.has(stub.id))

  return visible.length ? [...rows, ...visible] : rows
}

/**
 * Every session row the renderer knows, for OWNER lookups. The sidebar splits
 * its fetch into three source-scoped slices ($sessions / $cronSessions /
 * $messagingSessions), and each slice's rows carry the same `profile` (and,
 * when tagged, `connection_id`) stamps — but the owner ladder's row rung only
 * searched recents. A cron or messaging session's approval.respond (or any
 * session-scoped RPC) therefore found no owner, and on a registry-topology
 * install failed closed with SessionOwnerResolutionError even though the row
 * naming its owner was already in memory, one atom over. Concatenation order
 * mirrors lookup priority: recents first (they can carry fresher optimistic
 * connection tags), then the cron and messaging slices. Unlisted-draft stubs
 * ($unlistedSessionOwnerRows) ride last: a real row for the same id always
 * shadows its stub, so a listed session never resolves off a stale stamp.
 */
export function ownerLookupSessionRows(): SessionInfo[] {
  const cron = $cronSessions.get()
  const messaging = $messagingSessions.get()
  const stubs = $unlistedSessionOwnerRows.get()

  // Recents-only stays the common case; keep its array identity (no copy) so
  // per-list memo caches (lineageAliases) keyed on the reference still hit.
  if (!cron.length && !messaging.length) {
    return withUnlistedOwnerStubs($sessions.get(), stubs)
  }

  return withUnlistedOwnerStubs([...$sessions.get(), ...cron, ...messaging], stubs)
}

// Whether a profile's last session page was CAPPED by the request limit, keyed
// by profile name — i.e. more rows exist on disk than were loaded. Replaces the
// old exact per-profile totals: rendering `loaded/total` in the sidebar cost a
// COUNT(*) per profile DB on every refresh and only ever confused people, while
// "is there another page?" is what pagination actually needs and comes free
// from the row count the query already returned.
const $sessionProfilesTruncated = atom<Record<string, boolean>>({})

/** Tokens and spend per profile across ALL its sessions, not just the loaded
 *  page — summed in SQL so a profile group's header total doesn't move when the
 *  window does. Keyed by profile name. */
export interface ProfileUsage {
  cost_usd: number
  tokens: number
}

const $sessionProfilesUsage = atom<Record<string, ProfileUsage>>({})

/** Profiles named in the last recents scan's errors (see isSessionProfileUnread). */
const $sessionProfilesFailed = atom<string[]>([])
const $sessionsLoading = atom(true)
/** True when the first sidebar read failed before it could populate any rows. */
const $sessionsLoadError = atom(false)
export const $activeSessionId = atom<string | null>(null)
export const $selectedStoredSessionId = atom<string | null>(null)
export interface ActiveSessionStoredIdRotation {
  nextStoredSessionId: string
  previousStoredSessionId: string
  runtimeSessionId: string
}

// One-shot event for when auto-compression rotates the active runtime's stored
// id. Carrying the runtime + previous id is load-bearing: a bare next id cannot
// tell whether the user has already navigated away while React is waiting to
// run the route-following effect, which lets a background session steal the
// foreground route.
export const $activeSessionStoredIdRotation = atom<ActiveSessionStoredIdRotation | null>(null)
export const $messages = atom<ChatMessage[]>([])

const $freshDraftReady = atom(false)
export const $busy = atom(false)
export const $awaitingResponse = atom(false)

export interface SessionResumeRequest {
  authoritativeSnapshot?: boolean
  ownerRoute?: SessionOwnerRoute
  sequence: number
  sessionId: string
}
let sessionResumeRequestSequence = 0
const $sessionResumeRequest = atom<SessionResumeRequest | null>(null)
// ── Exact session owner hints ───────────────────────────────────────────────
// The (connectionId, profile[, targetProfile, mode]) route a session was
// created / resumed / opened on, keyed by stored id. Bounded LRU and
// PERSISTED (best-effort, same origin storage as the tiles): the runtime a
// routed create minted lives on one concrete socket, and after the sidebar
// refresh replaced the optimistic row, or after a relaunch, this record is
// how the exact owner is reconstructed for that session's next RPC instead of
// degrading to a bare profile name that dials a different socket. Connection
// ids are stable registry identities (`local`, registry uuids), so a hint
// stays valid across restarts; forgetSessionOwnerHintsForConnection drops
// them when a connection is removed from the registry.
const SESSION_OWNER_HINT_LIMIT = 256
const SESSION_OWNER_HINTS_KEY = 'hermes.desktop.sessionOwnerHints.v1'
const sessionOwnerHints = new Map<string, { id: string; route: SessionOwnerRoute }>()

function sessionOwnerHintKey(sessionId: string, route: Pick<SessionOwnerRoute, 'connectionId' | 'profile'>): string {
  return JSON.stringify([route.connectionId.trim(), route.profile.trim() || 'default', sessionId])
}

function normalizeOwnerRoute(route: SessionOwnerRoute): SessionOwnerRoute {
  return {
    ...route,
    connectionId: route.connectionId.trim(),
    profile: route.profile.trim() || 'default',
    ...(route.targetProfile ? { targetProfile: route.targetProfile.trim() || 'default' } : {})
  }
}

function persistSessionOwnerHints(): void {
  writeJson(
    SESSION_OWNER_HINTS_KEY,
    sessionOwnerHints.size === 0 ? null : [...sessionOwnerHints.values()].map(entry => [entry.id, entry.route])
  )
}

function rememberSessionOwnerHint(sessionId: string, route: SessionOwnerRoute): boolean {
  const id = sessionId.trim()
  const normalized = normalizeOwnerRoute(route)

  if (!id || !normalized.connectionId) {
    return false
  }

  const key = sessionOwnerHintKey(id, normalized)
  sessionOwnerHints.delete(key)
  sessionOwnerHints.set(key, { id, route: normalized })

  while (sessionOwnerHints.size > SESSION_OWNER_HINT_LIMIT) {
    const oldest = sessionOwnerHints.keys().next().value

    if (oldest === undefined) {
      break
    }

    sessionOwnerHints.delete(oldest)
  }

  return true
}

/** Load persisted hints (oldest first, so LRU order survives). Malformed or
 *  foreign-shaped entries are skipped; nothing here can throw. */
export function hydrateSessionOwnerHints(): void {
  const raw = readJson<unknown>(SESSION_OWNER_HINTS_KEY)

  if (!Array.isArray(raw)) {
    return
  }

  for (const entry of raw) {
    if (!Array.isArray(entry) || entry.length !== 2) {
      continue
    }

    const [id, route] = entry as [unknown, unknown]

    if (
      typeof id !== 'string' ||
      !route ||
      typeof route !== 'object' ||
      typeof (route as SessionOwnerRoute).connectionId !== 'string' ||
      typeof (route as SessionOwnerRoute).profile !== 'string'
    ) {
      continue
    }

    const candidate = route as SessionOwnerRoute

    rememberSessionOwnerHint(id, {
      connectionId: candidate.connectionId,
      profile: candidate.profile,
      ...(typeof candidate.targetProfile === 'string' ? { targetProfile: candidate.targetProfile } : {}),
      ...(candidate.mode === 'local' || candidate.mode === 'remote' ? { mode: candidate.mode } : {})
    })
  }
}

hydrateSessionOwnerHints()

export function setSessionOwnerHint(sessionId: string, route: SessionOwnerRoute): void {
  if (rememberSessionOwnerHint(sessionId, route)) {
    persistSessionOwnerHints()
  }
}
export function getSessionOwnerHint(
  sessionId: string,
  scope?: Pick<SessionOwnerRoute, 'connectionId' | 'profile'>
): SessionOwnerRoute | undefined {
  const id = sessionId.trim()

  if (scope) {
    const entry = sessionOwnerHints.get(sessionOwnerHintKey(id, scope))

    return entry ? { ...entry.route } : undefined
  }

  const matches = [...sessionOwnerHints.values()].filter(entry => entry.id === id)

  return matches.length === 1 ? { ...matches[0].route } : undefined
}

// Stored-session id whose resume has EXHAUSTED its bounded auto-retries (the
// terminal-failure latch above kept failing through all MAX_RESUME_RETRIES
// attempts). Distinct from $resumeFailedSessionId, which is armed *during* the
// backoff window too: this fires only once auto-recovery has given up, so the
// chat view can swap the perpetual loader for an explicit error + manual Retry
// affordance. A fresh resumeSession() (manual Retry, reconnect, reselect)
// clears it and resets the retry counter. Null whenever the active route has a
// healthy, in-flight, or still-auto-retrying resume.
const $resumeExhaustedSessionId = atom<string | null>(null)
export const $currentModel = atom(storedComposerString(COMPOSER_MODEL_KEY) ?? '')
export const $currentProvider = atom(storedComposerString(COMPOSER_PROVIDER_KEY) ?? '')
const $currentReasoningEffort = atom(storedString(COMPOSER_EFFORT_KEY) ?? '')
const $currentServiceTier = atom(storedString(COMPOSER_SERVICE_TIER_KEY) ?? '')
const $currentFastMode = atom(storedBoolean(COMPOSER_FAST_KEY, false))
// Effective approval-bypass state mirrored from the gateway (session.info).
// Persistence lives in the backend config (approvals.mode), so this is a plain
// reflection of the truth the gateway reports rather than its own store.
const $yoloActive = atom(false)
export const $currentCwd = atom(getRememberedWorkspaceCwd())

// Which conversation the live `$currentCwd` is known to describe. Three
// inhabitants, and the difference between the last two is load-bearing:
// a stored-session id (that conversation owns the path), `null` (the fresh-draft
// state, which MATCHES a null selection and therefore reads as OWNED — a draft's
// workspace is immediately usable), and the released marker
// `WORKSPACE_CWD_UNOWNED` below, which matches no selection and so reads as
// owned by nobody. `null` cannot double as the release value precisely because
// it matches: releasing to `null` while a draft is selected would hand the
// leftover path to the draft as its own workspace.
//
// A conversation switch publishes the new stored id immediately, but the new
// workspace only arrives when the resume settles, so for that whole window
// `$currentCwd` still holds the PREVIOUS conversation's folder. Without a way to
// say "this path is not this conversation's yet", workspace-derived surfaces
// treat the leftover path as authoritative and show the old repo's cached Git
// facts under the newly selected chat (#71254).
//
// Ownership, not emptiness, is what makes the switch atomic: clearing the path
// would collapse the workspace panes and drop file-tree state on every switch,
// so the path stays put and is simply marked as not-yet-owned.
export const $workspaceCwdOwner = atom<null | string>(null)


const $currentBranch = atom('')
const $currentUsage = atom<UsageStats>({
  calls: 0,
  input: 0,
  output: 0,
  total: 0
})
const $sessionStartedAt = atom<number | null>(null)
// $sessionStartedAt is primary-only; tiles get their own "focused since" stamp
// for the statusbar timer (#103123), set when a tile becomes the focused surface.
export const $tileSessionFocusStartedAt = atom<null | TileSessionFocusStamp>(null)
export const $turnStartedAt = atom<number | null>(null)
const $currentPersonality = atom('')


const $modelPickerOpen = atom(false)
function rescopeComposerSelection(nextScope: string | null): void {
  if (nextScope === composerSelectionScope) {
    return
  }

  composerSelectionScope = nextScope
  $currentModel.set(storedComposerString(COMPOSER_MODEL_KEY) ?? '')
  $currentProvider.set(storedComposerString(COMPOSER_PROVIDER_KEY) ?? '')
  $currentModelSource.set(getCurrentModelSource())
}

/** Publish an exact registry route before active-profile effects can persist a
 * forced default. A registry id is authority even while its descriptive
 * MirachConnection lookup is unavailable. */
/** The composer storage scope of the (connection, profile) owner. */
export const composerScopeForOwner = (connectionId: string, profile: string): string =>
  `.registry.${encodeURIComponent(connectionId)}.${encodeURIComponent(profile.trim() || 'default')}`

export const setConnection = (next: Updater<MirachConnection | null>) => {
  updateAtom($connection, next)
  // Repoint connection-scoped persistence (pins, manual session order,
  // remembered navigation) at the new backend's storage scope before any
  // consumer reconciles against it. A null descriptor (reconnect blip)
  // keeps the current scope.
  rescopeConnectionScopedStores($connection.get())

  // Null descriptor = reconnect blip; keep the last resolved mode (same
  // contract as rescopeConnectionScopedStores above).
  const mode = $connection.get()?.mode

  if (mode) {
    setApiRequestLocalMode(mode === 'local')
  }

  rescopeComposerSelection(composerScopeForConnection($connection.get()))
}

export const setGatewayState = (next: Updater<ConnectionState>) => updateAtom($gatewayState, next)
export const setSessions = (next: Updater<SessionInfo[]>) => updateAtom($sessions, next)
export const setUnlistedSessionOwnerRows = (next: Updater<SessionInfo[]>) => updateAtom($unlistedSessionOwnerRows, next)
export const setCronSessions = (next: Updater<SessionInfo[]>) => updateAtom($cronSessions, next)
export const setMessagingSessions = (next: Updater<SessionInfo[]>) => updateAtom($messagingSessions, next)







export const setActiveSessionStoredIdRotation = (next: Updater<ActiveSessionStoredIdRotation | null>) =>
  updateAtom($activeSessionStoredIdRotation, next)

// A background session finished and the user hasn't opened it since. This atom
// is the transient PAINT layer (what the dots subscribe to); durability lives
// in session-unread.ts, which persists explicit finish markers + per-session
// "seen message_count" watermarks and rebuilds this atom from them on every
// list refresh — so the green dot survives an app restart, and a session that
// finished while the app was CLOSED still comes up unread. The explicit
// Mark-as-unread toggle rides the BACKEND watermark instead
// (the store's sessions.set_read, session-unread-remote.ts). Written by
// session-states.ts (live busy→idle edge), cleared here on session open.
export const $unreadFinishedSessionIds = atom<string[]>([])
// Last time the user actually viewed a session. A finished turn should only
// re-arm the unread marker if it settles AFTER this baseline; otherwise an
// already-viewed completion keeps re-lighting the row.
export const $lastReadAtBySessionId = atom<Record<string, number>>({})

/** A new turn started for this session: the read baseline only guarded the
 *  PREVIOUS completion's re-asserts, so drop it — the new turn's finish must
 *  re-light even when it lands in the same millisecond as the last read. */
export const clearReadBaseline = (storedSessionId: string) => {
  const map = $lastReadAtBySessionId.get()

  if (storedSessionId in map) {
    const { [storedSessionId]: _dropped, ...rest } = map
    $lastReadAtBySessionId.set(rest)
  }
}
/** Record that the user has seen a session (and its conversation family) at
 *  this moment. Clears the unread set for the family and stores a last-read
 *  baseline so a later completion that settles BEFORE this view is not
 *  re-lit. Must be callable before any focus short-circuit (openSession top)
 *  so re-clicking an already-visible session still clears its dot. */
export const markSessionRead = (storedSessionId: string | null | undefined) => {
  if (!storedSessionId) {
    return
  }

  // The family is the opened session's own profile's rows: another profile's same-id session is a
  // different conversation. Its owner is the first matching row, recents first as selection reads them.
  // (Local normalize: importing @/store/profile here would be circular.)
  const profileOf = (row: SessionInfo) => (row.profile ?? '').trim() || 'default'
  const rows = [...$sessions.get(), ...$messagingSessions.get(), ...$cronSessions.get()]
  const opened = rows.find(row => sessionMatchesStoredId(row, storedSessionId))
  const own = opened ? rows.filter(row => profileOf(row) === profileOf(opened)) : rows
  const familyIds = new Set<string>(lineageAliases(storedSessionId, own))

  const lastReadAt = Date.now()
  const nextReadMap = { ...$lastReadAtBySessionId.get() }

  for (const id of familyIds) {
    nextReadMap[id] = lastReadAt
  }

  $lastReadAtBySessionId.set(nextReadMap)
  $unreadFinishedSessionIds.set($unreadFinishedSessionIds.get().filter(id => !familyIds.has(id)))
}

export const requestSessionResume = (
  sessionId: string,
  ownerRoute?: SessionOwnerRoute,
  options?: { authoritativeSnapshot?: boolean }
) => {
  const id = sessionId.trim()

  if (!id) {
    return
  }

  // A chat on its way out must never be re-selected. The push path
  // (markRuntimeGone) and the RPC seam both queue a resume off a 4001, and an
  // idle reap can land one in the same tick as a delete — that queued request
  // then resumes a tombstoned id, 404s, and toasts "Resume failed / Session
  // not found" for a chat the user deliberately removed. Filtering at the
  // producer means no consumer has to re-derive "is this id doomed".
  if (isSessionRemovalPending(id)) {
    return
  }

  if (ownerRoute) {
    setSessionOwnerHint(id, ownerRoute)
  }

  $sessionResumeRequest.set({
    ...(options?.authoritativeSnapshot ? { authoritativeSnapshot: true } : {}),
    ...(ownerRoute ? { ownerRoute: { ...ownerRoute } } : {}),
    sequence: ++sessionResumeRequestSequence,
    sessionId: id
  })
}
export const setBusy = (next: Updater<boolean>) => updateAtom($busy, next)
export const setAwaitingResponse = (next: Updater<boolean>) => updateAtom($awaitingResponse, next)

/** Move the visible model/provider without claiming it as the composer's sticky
 *  selection.
 *
 *  For values that come from the RUNTIME rather than the user: the periodic
 *  `session.info` heartbeat's resolved model/provider (e.g. the generic `custom`
 *  billing class a named provider resolves to). Persisting those through
 *  `setCurrentModel`/`setCurrentProvider` overwrote the user's actual composer
 *  pick in localStorage on every heartbeat, so a later new chat followed the
 *  last-seen runtime class instead of the selection or the Settings default.
 */
export const setCurrentModelTransient = (next: Updater<string>) => updateAtom($currentModel, next)
export const setCurrentProviderTransient = (next: Updater<string>) => updateAtom($currentProvider, next)

export const getCurrentModelSource = (): ComposerModelSource => {
  const source = storedComposerString(COMPOSER_MODEL_SOURCE_KEY)

  return source === 'default' || source === 'manual' ? source : ''
}
// Reactive mirror of the persisted source so UI (the composer pill's
// override badge) can subscribe. The getter above stays storage-backed —
// it's read cross-window, where this atom wouldn't see writes.
export const $currentModelSource = atom<ComposerModelSource>(getCurrentModelSource())

const setCurrentModelSource = (source: ComposerModelSource) => {
  const key = composerSelectionKey(COMPOSER_MODEL_SOURCE_KEY)

  if (key !== null) {
    persistString(key, source || null)
  }

  $currentModelSource.set(source)
}
export const setCurrentReasoningEffort = (next: Updater<string>) => {
  updateAtom($currentReasoningEffort, next)
  persistString(COMPOSER_EFFORT_KEY, $currentReasoningEffort.get() || null)
  // The wire level is only meaningful for the effort the gateway computed it
  // for; an optimistic pick clears it until the next session.info re-stamps.
  $currentReasoningEffortWire.set('')
}

/** The level the route actually sends for `$currentReasoningEffort`
 *  (`session.info.reasoning_effort_wire`): '' when unknown, equal when verbatim,
 *  weaker when the route clamps a Hermes-internal step such as `ultra`. Never
 *  persisted — it describes the live route, not a user preference. */
const $currentReasoningEffortWire = atom('')

export const setCurrentReasoningEffortWire = (next: string) => {
  $currentReasoningEffortWire.set(next)
}
export const setCurrentServiceTier = (next: Updater<string>) => {
  updateAtom($currentServiceTier, next)
  persistString(COMPOSER_SERVICE_TIER_KEY, $currentServiceTier.get())
}

export const setCurrentFastMode = (next: Updater<boolean>) => {
  updateAtom($currentFastMode, next)
  persistBoolean(COMPOSER_FAST_KEY, $currentFastMode.get())
}

export const setYoloActive = (next: Updater<boolean>) => updateAtom($yoloActive, next)
/** Move the live workspace without claiming it as the user's chosen one.
 *
 *  For paths that come from a conversation rather than from the user: resume
 *  settling, a warm switch, the agent relocating mid-turn, detaching a draft.
 */
export const setCurrentCwdTransient = (next: Updater<string>) => updateAtom($currentCwd, next)

// Released-ownership marker: the live path belongs to no conversation. `null`
// cannot serve as the release value because it MATCHES a fresh draft (whose
// selected id is also null), which would declare a leftover path to be the
// draft's own workspace — #71254, one selection over. Kept here beside the atom
// and the comparison so a release site cannot reinvent a subtly different value.
const WORKSPACE_CWD_UNOWNED = 'desktop:workspace-cwd-unowned'

/** Mark the live workspace as belonging to `storedSessionId`.
 *
 *  Call this wherever a cwd is established for a conversation (resume settling,
 *  a warm switch, an explicit folder pick). Until it is called for the newly
 *  selected conversation, primary workspace-derived selectors hide the previous
 *  conversation's cached facts rather than publishing them (#71254).
 */
export const setWorkspaceCwdOwner = (storedSessionId: null | string) => updateAtom($workspaceCwdOwner, storedSessionId)

/** Declare that no conversation owns the live workspace path.
 *
 *  For a conversation whose workspace is not known yet: the path on screen is
 *  provably still the previous conversation's, so workspace-derived surfaces must
 *  hide it rather than adopt it. The path itself is deliberately left alone —
 *  clearing it would collapse the workspace/review panes and drop file-tree
 *  state on every switch.
 */
export const releaseWorkspaceCwdOwner = () => updateAtom($workspaceCwdOwner, WORKSPACE_CWD_UNOWNED)

/** Commit `cwd` as the workspace of the conversation the user is looking at.
 *
 *  The single primitive for "this path IS the selected conversation's" — a folder
 *  pick, a project entry, the agent relocating itself. Prefer it over a bare
 *  `setCurrentCwdTransient`, which moves the path while leaving ownership naming
 *  whatever held it before; workspace-derived slices then stay hidden even though
 *  the path is correct (#71254).
 */
export const commitWorkspaceCwdForSelectedSession = (cwd: string) => {
  setCurrentCwdTransient(cwd)
  setWorkspaceCwdOwner($selectedStoredSessionId.get())
}
export const setCurrentBranch = (next: Updater<string>) => updateAtom($currentBranch, next)
export const setCurrentUsage = (next: Updater<UsageStats>) => updateAtom($currentUsage, next)
export const setSessionStartedAt = (next: Updater<number | null>) => updateAtom($sessionStartedAt, next)
export const setTileSessionFocusStartedAt = (next: Updater<null | TileSessionFocusStamp>) =>
  updateAtom($tileSessionFocusStartedAt, next)
export const setTurnStartedAt = (next: Updater<number | null>) => updateAtom($turnStartedAt, next)
export const setCurrentPersonality = (next: Updater<string>) => updateAtom($currentPersonality, next)


export const setModelPickerOpen = (next: Updater<boolean>) => updateAtom($modelPickerOpen, next)
