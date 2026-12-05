import { isUnroutedRestPath } from '@/hermes-mirror/lib/gateway-rpc'
import { maybeBackfillLegacySessionOwners } from '@/hermes-mirror/lib/legacy-session-owner-backfill'
import { stampRowsWithOwningConnection } from '@/hermes-mirror/lib/session-owner-stamp'
import { pageHonorsLatestOrder, recordTranscriptTail } from '@/hermes-mirror/store/transcript-tail'
import type {
  PaginatedSessions,
  SessionInfo,
  SessionMessage,
  SessionMessagesResponse,
} from '@/hermes-mirror/types/hermes'

import { createSessionMutationClient, type SessionMutationIdentity, type SessionMutationSnapshot } from '@hermes/shared/session-http-mutations'

import {
  ambientOwnerConnectionId,
  capabilityScoped,
  connectionScoped,
  getApiRequestConnection,
  getApiRequestProfile,
  hermesApi,
  type ProfileScope,
  profileScoped,
  sessionReadOwnerPin
} from './client'

const SESSION_LIST_REQUEST_TIMEOUT_MS = 60_000

function sessionScoped(scope?: ProfileScope): { connectionId?: string; profile?: string } {
  if (scope === undefined || scope === null) {
    return {}
  }

  // Session reads keep the ambient dial default (main's background): the
  // cross-profile probe that resolves a remembered/404'd session id walks every
  // other profile (resolveStoredSession) and must not cold-start each one on the
  // pool's reserved foreground slot. The tag belongs to the scope selectors
  // (Settings, Capabilities, Messaging), not to session lookups.
  const { priority: _priority, ...scoped } = capabilityScoped(scope)

  if (typeof scope === 'object' && scope.connectionId?.trim() === 'local') {
    return { ...scoped, connectionId: 'local' }
  }

  return scoped
}

/**
 * The profile a session WRITE must name in its body. The PATCH handler reads
 * its target DB from `body.profile` alone (`_with_db(body.profile, ...)`), and
 * under multiplex-only there is no per-profile backend whose HERMES_HOME could
 * stand in for it: an unnamed owner lands the rename/pin/archive/mark-read on
 * the shared backend's own state.db. "Unnamed" therefore means "the profile I
 * am looking at", not "whatever home the backend was launched in".
 */
function sessionWriteProfile(profile?: null | string): string | undefined {
  return String(profile ?? '').trim() || getApiRequestProfile() || undefined
}

/** Request scope for a list read that names ONE profile: the named profile
 *  rides the request too, so a Bot Mode read of a bot other than the ambient
 *  profile never pairs `?profile=<ambient>` with the bot's selector (the
 *  gateway's grant check refuses the pair: 403 profile_scope_mismatch). */
function listProfileScoped(profile: string): { profile?: string } {
  const { priority: _priority, ...ambient } = profileScoped()
  const named = String(profile || '').trim()

  return named && named !== 'all' && named !== ambient.profile ? { ...ambient, profile: named } : ambient
}
/**
 * The active registered gateway owns every row it returns, but its HTTP APIs
 * correctly know nothing about this Desktop-local registry id. Preserve an
 * explicit owner from a multi-source response; otherwise stamp the active
 * non-local source so a later resume cannot fall back to a same-named local
 * profile. Delegates to the canonical row-stamp helper so this stays the ONE
 * write shape for connection_id on backend-returned rows.
 */
function stampActiveConnectionOwner(sessions: SessionInfo[]): SessionInfo[] {
  // Durable half of the same ownership contract (#94724): enumeration under
  // registry topology triggers the one-shot server-side owner backfill for
  // the serving store when its owner is a single match. Fire-and-forget;
  // idempotent server-side; never blocks or fails the list that triggered it.
  maybeBackfillLegacySessionOwners()

  return stampRowsWithOwningConnection(sessions, getApiRequestConnection())
}

/**
 * Trim a page to its window WITHOUT discarding pinned rows.
 *
 * The list endpoints deliberately back-fill pinned conversations past their
 * LIMIT — a pin means "always reachable", so an aged-out pinned chat is
 * appended after the recency window. A plain `slice(0, limit)` throws exactly
 * those rows away again, which is why pins silently stopped rendering past
 * some count: the sidebar could only ever show the pins that happened to fall
 * inside the most-recent page.
 */
function pageWindow(sessions: SessionInfo[], limit: number): SessionInfo[] {
  if (sessions.length <= limit) {
    return sessions
  }

  const recent = sessions.slice(0, limit)

  return [...recent, ...sessions.slice(limit).filter(session => session.pinned)]
}
// Unified, read-only session list aggregated across ALL profiles. Served by the
// primary backend straight off each profile's state.db — no per-profile backend
// is spawned. Single-profile users get the same rows as listSessions(), tagged
// profile="default".
// Source scoping lets callers split the unified list into independent slices:
// recents pass `excludeSources: ['cron']`, the cron-jobs section passes
// `source: 'cron'`. Without this a burst of (always-newest) cron sessions
// consumes the whole recents page and starves real conversations.
export interface SessionSourceFilter {
  source?: string
  excludeSources?: string[]
}

export async function listAllProfileSessions(
  limit = 40,
  minMessages = 0,
  archived: 'exclude' | 'include' | 'only' = 'exclude',
  order: 'created' | 'recent' = 'recent',
  profile: 'all' | (string & {}) = 'all',
  filter: SessionSourceFilter = {},
  offset = 0
): Promise<PaginatedSessions> {
  const sourceParam = filter.source ? `&source=${encodeURIComponent(filter.source)}` : ''

  const excludeParam = filter.excludeSources?.length
    ? `&exclude_sources=${encodeURIComponent(filter.excludeSources.join(','))}`
    : ''

  const result = await hermesApi<PaginatedSessions>({
    ...listProfileScoped(profile),
    path:
      `/api/profiles/sessions?limit=${limit}&offset=${Math.max(0, offset)}&min_messages=${Math.max(0, minMessages)}` +
      `&archived=${archived}&order=${order}&profile=${encodeURIComponent(profile)}${sourceParam}${excludeParam}`,
    timeoutMs: SESSION_LIST_REQUEST_TIMEOUT_MS
  })

  return {
    ...result,
    sessions: pageWindow(stampActiveConnectionOwner(result.sessions), limit),
    offset: Math.max(0, offset)
  }
}

// Batched sidebar slices in one request: recents (scoped to the active profile),
// cron, and messaging. The backend opens each profile's state.db once and runs
// all three filtered queries, replacing three separate listAllProfileSessions
// calls that each reopened + re-counted every profile DB per refresh. Electron
// splices remote profiles per slice (see interceptSessionRequestForRemote).
export interface SidebarSessionSlice {
  sessions: SessionInfo[]
  /** Per-profile "the window came back full, more rows exist on disk" flags —
   *  what pagination needs, without a COUNT(*) per profile DB per refresh. */
  profiles_truncated?: Record<string, boolean>
  /** Per-profile tokens and spend over every session, not just this window.
   *  Absent from the legacy per-slice endpoint, which has no aggregate. */
  profiles_usage?: Record<string, { cost_usd: number; tokens: number }>
  /** This slice is a failed load, not a successful empty session list. */
  failed?: boolean
  /** Ask the sidebar to offer Retry instead of rendering "No sessions yet". */
  retry?: boolean
  /** Profiles whose scan failed while a sibling profile still returned rows. */
  profiles_failed?: Record<string, { failed?: boolean; retry?: boolean; error?: string }>
  /** Profiles whose scan for THIS slice failed. Batched `/sidebar` stamps the
   *  same profile errors on every slice (one DB open). Legacy per-slice calls
   *  stamp only the slice that actually failed, so a cron I/O error cannot
   *  carry-forward recents. */
  errors?: Array<{ profile: string; error: string }>
}
export interface SidebarSessionsResponse {
  recents: SidebarSessionSlice
  cron: SidebarSessionSlice
  messaging: SidebarSessionSlice
  errors?: Array<{ profile: string; error: string }>
  /** Profiles that failed while another profile's rows are still in the slices. */
  profiles_failed?: Record<string, { failed?: boolean; retry?: boolean; error?: string }>
  /** `{profile: 'corrupt'}` for each profile whose state.db the backend has found
   *  structurally damaged. Absent from older backends. */
  storage?: Record<string, 'corrupt'>
}

export interface SidebarSessionsRequest {
  recentsProfile: 'all' | (string & {})
  recentsLimit: number
  recentsExclude: string[]
  cronLimit: number
  messagingLimit: number
  messagingExclude: string[]
}

// The batched /sidebar endpoint shipped later than the per-slice route, so a
// newer desktop can meet an older backend that 404s it ("No such API
// endpoint"). Endpoint-missing is a capability signal, not a transient
// failure: remember it and serve every subsequent refresh straight from the
// three proven per-slice calls instead of re-probing a known-dead route once
// per turn/broadcast. It is a fact about ONE backend, so it is keyed by the
// connection the request rode: a gateway pick re-scopes requests in place
// (no reload, no list wipe), and the next gateway may well have the route.
// Keyed at request time, a late 404 from the gateway just left still lands on
// that gateway, not on the one now in front.
const sidebarBatchEndpointMissing = new Set<string>()

// A Settings apply can re-point a connection id at a different backend, so it
// forgets every remembered capability and re-probes.
export function resetSidebarBatchCapability() {
  sidebarBatchEndpointMissing.clear()
}
/** The PR each of these sessions opened, recovered from its own transcript —
 *  for sessions whose recorded branch can't answer (they started on trunk and
 *  did the work in a worktree). Also returns every id it looked at, so the
 *  caller can remember a miss and never ask again. */
export function scanSessionPullRequests(
  ids: string[]
): Promise<{ pull_requests: Record<string, { number: number; url: string }>; scanned: string[] }> {
  return hermesApi<{
    pull_requests: Record<string, { number: number; url: string }>
    scanned: string[]
  }>({
    path: '/api/profiles/sessions/pull-requests',
    method: 'POST',
    body: { ids }
  })
}
const runSessionMutation = createSessionMutationClient()

class MissingMutationSnapshotRoute extends Error {}

/** Run one fenced session edit. The fencing protocol is a backend capability: an older
 *  standalone runtime has no snapshot route and keeps its base write. Only that route-level
 *  verdict on the read, before any write was attempted, selects it; a session/profile 404,
 *  refusal, conflict, timeout or failed write keeps the canonical CAS path and its retained
 *  identity. */
export function mutateSessionFenced<T>(key: string, read: () => Promise<SessionMutationSnapshot>,
  send: (identity: Partial<SessionMutationIdentity>) => Promise<T>): Promise<T> {
  return runSessionMutation(key, () => read().catch(error => {
    // The prepared read is shared by equal concurrent edits; its verdict must
    // travel with that rejection, rather than one caller's local closure.
    if (isUnroutedRestPath(error)) { throw new MissingMutationSnapshotRoute(String(error), { cause: error }) }
    throw error
  }), send).catch(error => {
    if (!(error instanceof MissingMutationSnapshotRoute)) { throw error }

    return send({})
  })
}

function mutateSessionHttp<T>(id: string, method: 'PATCH' | 'DELETE', payload: Record<string, unknown>, profile?: ProfileScope): Promise<T> {
  // Null is the window's v1 route (its primary, local or remote); defaulting it to
  // the registry's 'local' source would pin a remote primary's edits to this machine.
  const scope = { connectionId: getApiRequestConnection(), ...sessionScoped(profile) }
  const path = `/api/sessions/${encodeURIComponent(id)}`
  const query = new URLSearchParams(scope.profile ? { profile: scope.profile } : {})
  const suffix = query.size ? `?${query}` : ''
  const key = JSON.stringify([scope, id, method, payload])

  const send = (identity: Partial<SessionMutationIdentity>) => {
    if (method === 'DELETE') {
      const params = new URLSearchParams(query)

      for (const [name, value] of Object.entries(identity)) { params.set(name, String(value)) }

      return hermesApi<T>({ ...scope, path: params.size ? `${path}?${params}` : path, method })
    }

    return hermesApi<T>({ ...scope, path, method,
      body: { ...payload, ...identity, ...(scope.profile ? { profile: scope.profile } : {}) } })
  }

  return mutateSessionFenced(key, () => hermesApi<SessionMutationSnapshot>({ ...scope, path: `${path}/mutation-snapshot${suffix}` }), send)
}
export function setSessionPinnedRemote(id: string, pinned: boolean, profile?: string | null): Promise<{ ok: boolean }> {
  return mutateSessionHttp(id, 'PATCH', { pinned }, sessionWriteProfile(profile))
}

export function setSessionUnreadRemote(id: string, unread: boolean, profile?: string | null): Promise<{ ok: boolean }> {
  return mutateSessionHttp(id, 'PATCH', { unread }, sessionWriteProfile(profile))
}
// Resolves a single session row by id on one backend (the active profile, or
// the given `profile`). The backend resolves exact ids and unique prefixes and
// 404s when the id isn't on that profile — so a cheap by-id lookup replaces the
// cross-profile list scan when locating an unknown id's owner.
export function getSession(id: string, profile?: ProfileScope): Promise<SessionInfo> {
  // Pin the read to the session's OWNER connection (#125372): the ambient dial
  // 404s on the wrong backend whenever two connections expose a same-named
  // profile.
  const scope = { ...sessionScoped(profile), ...sessionReadOwnerPin(id, profile) }
  const suffix = scope.profile ? `?profile=${encodeURIComponent(scope.profile)}` : ''

  return hermesApi<SessionInfo>({
    ...scope,
    path: `/api/sessions/${encodeURIComponent(id)}${suffix}`
  })
}

// Reads another profile's transcript. For a remote profile Electron reroutes
// this GET to the remote backend (which serves its own state.db); for a local
// profile the primary opens that profile's state.db via ?profile=. Omit for
// the current/default profile.
export function getSessionMessages(
  id: string,
  profile?: ProfileScope,
  page: { limit?: number; offset?: number; order?: 'latest' | 'oldest'; includeCompacted?: boolean } = {},
  options: { passive?: boolean } = {}
): Promise<SessionMessagesResponse> {
  const query = new URLSearchParams()

  // Owner connection pin (#125372) — see getSession.
  const sessionScope = { ...sessionScoped(profile), ...sessionReadOwnerPin(id, profile) }

  if (sessionScope.profile) {
    query.set('profile', sessionScope.profile)
  }

  if (page.limit !== undefined) {
    query.set('limit', String(page.limit))
  }

  if (page.offset !== undefined) {
    query.set('offset', String(page.offset))
  }

  if (page.order) {
    query.set('order', page.order)
  }

  if (page.includeCompacted !== undefined) {
    query.set('include_compacted', String(page.includeCompacted))
  }

  const suffix = query.size ? `?${query.toString()}` : ''

  return hermesApi<SessionMessagesResponse>({
    ...sessionScope,
    path: `/api/sessions/${encodeURIComponent(id)}/messages${suffix}`,
    ...(options.passive ? { passive: true } : {})
  })
}

/**
 * The initial hydration page: enough tail to fill the transcript window a few
 * times over, small enough that opening a long session doesn't ship (and
 * convert) hundreds of rows nobody has scrolled to. Older rows load on demand
 * via `getOlderSessionMessages` when "Show earlier" exhausts the in-memory
 * store (see app/chat/transcript-backfill).
 */
const LATEST_SESSION_MESSAGES_LIMIT = 120

export function getLatestSessionMessages(
  id: string,
  profile?: ProfileScope,
  options: { passive?: boolean } = {}
): Promise<SessionMessagesResponse> {
  // Key pagination by the effective request owner, not the caller's spelling
  // (ambient, profile string, or explicit pin). Otherwise refreshes create
  // duplicate tail entries and "Show earlier" cannot resolve the loaded tail.
  // Capture before awaiting: the active gateway may change during the read.
  const route = { ...connectionScoped(), ...sessionScoped(profile), ...sessionReadOwnerPin(id, profile) }
  // Only the lookup key is normalized — backfill replays `route` verbatim.
  const ambientConnectionId = route.connectionId || ambientOwnerConnectionId()
  const ambientProfile = getApiRequestProfile() || 'default'

  // includeCompacted: durable display history must include rows preserved by
  // in-place compaction (active=0, compacted=1); without them the transcript
  // silently ends at the compaction boundary and earlier turns are unreachable.
  return getSessionMessages(
    id,
    profile,
    {
      limit: LATEST_SESSION_MESSAGES_LIMIT,
      order: 'latest',
      includeCompacted: true
    },
    options
  ).then(async page => {
    // Order-echo guard. A backend built before the `order` param silently drops
    // it (FastAPI ignores unknown query params) and serves the OLDEST page
    // while still answering with a `pagination` object — so a full page looked
    // like a truncated tail and the transcript silently became its first N
    // rows, with "Show earlier" then prepending rows N..2N counted from the
    // oldest end. Only a page that echoes `order: 'latest'` may be adopted as
    // the tail; anything else is read as the complete transcript instead, which
    // is the one paging contract both backend generations honour.
    const authoritativePage = pageHonorsLatestOrder(page)
      ? page
      : await completeTranscriptForOrderlessBackend(id, profile, page, options)

    // Record whether the tail was truncated (page came back full) and where
    // the next older page starts, so "Show earlier" can backfill over REST
    // (app/chat/transcript-backfill). Keyed under both the requested id and
    // the resolved id — callers hold either.
    // A backend that predates the `profile` field cannot name itself; its
    // untagged read landed on the ambient profile.
    const owner = {
      ...route,
      connectionId: ambientConnectionId,
      profile: route.profile || page.profile || ambientProfile
    }

    recordTranscriptTail(id, authoritativePage, route, owner)

    if (authoritativePage.session_id && authoritativePage.session_id !== id) {
      recordTranscriptTail(authoritativePage.session_id, authoritativePage, route, owner)
    }

    return authoritativePage
  })
}

/**
 * Complete chronological transcript for a backend that did not honour
 * `order=latest` (#92508).
 *
 * A page with no `pagination` at all (the pre-paging generation) or an
 * orderless page that came back SHORT already holds every row: both were
 * served from the oldest row at offset 0. Only a full orderless page needs
 * the paged read. `getAllSessionMessages` pages with `order: 'oldest'`: the
 * newer generation honours that explicitly and the older one drops the param
 * and always paged from the start, so both return the same full history. The
 * result carries NO `pagination`, the established "this is everything" signal
 * (`tailStateFromPage`), so nothing arms a REST backfill against the wrong end
 * of the transcript.
 */
async function completeTranscriptForOrderlessBackend(
  id: string,
  profile: ProfileScope | undefined,
  page: SessionMessagesResponse,
  options: { passive?: boolean }
): Promise<SessionMessagesResponse> {
  const { pagination, ...complete } = page

  if (!pagination || page.messages.length < pagination.limit) {
    return complete
  }

  return { ...complete, messages: (await getAllSessionMessages(id, profile, options)).messages }
}
/**
 * One page of messages OLDER than the `offset` newest rows.
 *
 * Backend semantics (`_handle_session_messages` → `messages.read_transcript`
 * with `TranscriptRead(latest=True)`): the offset is measured back from the NEWEST message
 * and the selected page is returned in chronological order. So after a tail
 * hydration of N rows, `getOlderSessionMessages(id, profile, N)` returns the
 * page immediately preceding it, ready to prepend.
 *
 * Legacy backends without pagination support return the full transcript and
 * no `pagination` metadata — callers detect that via the missing field and
 * treat the response as the complete history (see transcript-backfill).
 */
export function getOlderSessionMessages(
  id: string,
  profile: ProfileScope,
  offset: number,
  limit: number = LATEST_SESSION_MESSAGES_LIMIT
): Promise<SessionMessagesResponse> {
  return getSessionMessages(id, profile, { includeCompacted: true, limit, offset, order: 'latest' })
}

async  function getAllSessionMessages(
  id: string,
  profile?: ProfileScope,
  options: { maxJsonChars?: number; passive?: boolean } = {}
): Promise<SessionMessagesResponse> {
  const messages: SessionMessage[] = []
  const pageSize = 500
  const maxJsonChars = options.maxJsonChars ?? 32_000_000
  let jsonChars = 0
  let offset = 0
  let resolvedSessionId = id

  while (true) {
    const page = await getSessionMessages(
      id,
      profile,
      {
        limit: pageSize,
        offset,
        order: 'oldest',
        includeCompacted: true
      },
      { passive: options.passive }
    )

    resolvedSessionId = page.session_id
    jsonChars += (JSON.stringify(page.messages) ?? '').length

    if (jsonChars > maxJsonChars) {
      throw new Error(
        'Session transcript exceeds the Desktop safe-load limit; use the Web Dashboard export for this session.'
      )
    }

    messages.push(...page.messages)

    // Legacy backends ignore pagination and return the full transcript.
    if (!page.pagination || page.messages.length === 0 || page.messages.length < page.pagination.limit) {
      break
    }

    offset += page.messages.length
  }

  return { session_id: resolvedSessionId, messages }
}

