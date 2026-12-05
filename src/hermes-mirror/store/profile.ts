import { LOCAL_CONNECTION_ID } from '@hermes/shared'
import { atom, computed } from 'nanostores'

import type { MirachConnection } from '@/hermes-mirror/global'
import { setApiRequestProfile } from '@/hermes-mirror/hermes'
import { hostHas } from '@/hermes-mirror/lib/host-capabilities'
import { persistStore } from '@/hermes-mirror/lib/persist-store'
import { initialGatewayProfile } from '@/lib/platform'
import { sortByProfileOrder as sortProfilesByOrder } from '@/hermes-mirror/lib/profile-order'
import { invalidateProfileScopedQueries } from '@/hermes-mirror/lib/query-client'
import {
  persistBoolean,
  persistStringArray,
  persistStringRecord,
  storedBoolean,
  storedStringArray,
  storedStringRecord,
} from '@/hermes-mirror/lib/storage'
import { withTimeout } from '@/hermes-mirror/lib/with-timeout'
import { registryConnectionKind } from '@/hermes-mirror/store/connection-registry-state'
import { notifyError } from '@/hermes-mirror/store/notifications'
import { notifyRemoteOverrideAuthFailure } from '@/hermes-mirror/store/profile-remote-override'
import { dismissProfileSwitchFailure, invalidateProfileSwitch } from '@/hermes-mirror/store/profile-switch-state'
import { exitProjectScope } from '@/hermes-mirror/store/project-scope'
import {
  $connection,
  $selectedStoredSessionId,
} from '@/hermes-mirror/store/session'
import type { SessionOwnerRoute } from '@/hermes-mirror/store/session-request-router'
import { reloadOpenStarmapGraph, resetStarmapGraph } from '@/hermes-mirror/store/starmap'
import type { ProfileInfo } from '@/hermes-mirror/types/hermes'

// Canonical key for a profile: trimmed, empty → "default". Used everywhere we
// compare a session's owning profile against the live gateway's profile.
export function normalizeProfileKey(name: string | null | undefined): string {
  const value = (name ?? '').trim()

  return value || 'default'
}
// The profile the running local backend is actually scoped to (mirrors
// /api/profiles/active `current`). "default" is the root ~/.hermes. This is the
// display source of truth for the statusbar pill; the desktop's *stored*
// preference (which may be unset) lives in the Electron main process.
const $activeProfile = atom<string>('default')

// Cached profile list for the picker. Refreshed lazily; the dropdown also
// re-fetches on open so a profile created elsewhere shows up.
const NO_PROFILES: ProfileInfo[] = []
export const $profiles = atom<ProfileInfo[]>(NO_PROFILES)

// Successful lists belong to their source, not whichever gateway is active
// when a rail renders. A re-home repaints from this cache until the incoming
// source serves its own list, so a failed incoming read can neither borrow the
// outgoing source's profiles nor blank a source we already know.
export const $profilesByConnection = atom<ReadonlyMap<string, ProfileInfo[]>>(new Map())

// Registry descriptors carry their connection id (a slug, so it never contains
// ':'); legacy primaries are keyed by endpoint. Null is a reconnect blip (see
// setConnection), not a source. Every local backend is this computer, and so
// is a plugin-run profile's backend (this host answers its profile list): one
// source, so switching between them never blanks the rail.
function profileListSource(connection: MirachConnection | null): null | string {
  if (!connection) {
    return null
  }

  if (connection.connectionId) {
    return connection.connectionId
  }

  if (connection.launcher || (connection.mode ?? 'local') === 'local') {
    return LOCAL_CONNECTION_ID
  }

  return `${connection.mode}:${connection.baseUrl}`
}
// ── Stale-fetch invalidation across backend switches ───────────────────────
// $profiles mirrors the ACTIVE backend's /api/profiles. A connection/mode
// apply (the soft re-home) or a profile/agent activation changes which backend
// that is while a fetch may still be in flight — and a late response from the
// PREVIOUS backend must not clobber the list the new backend just served.
// That was #85731's disappearing rail: applying a different remote/Cloud
// connection let the old (often dying, profile-less) backend's response land
// last, collapsing $profiles and hiding the rail. Bumping the epoch strands
// every in-flight fetch: the response still resolves for its caller, but it
// no longer writes the shared cache ("guard against the past").
let profileListEpoch = 0

function invalidateProfileListFetches(): void {
  profileListEpoch += 1
  // Detach the single-flight slot too: a caller arriving AFTER a backend
  // switch must start a fresh fetch against the new backend, not ride the
  // previous backend's in-flight retry chain.
  refreshInFlight = null
}

// Single-flight guard: on gateway open both useBackgroundSync and the
// activeGatewayProfile-change effect call refreshActiveProfile() at once, and
// the Manage Profiles panel can join mid-flight. Dedupe so concurrent callers
// share one retry chain instead of stampeding /api/profiles (#70679).
let refreshInFlight: Promise<ProfileInfo[]> | null = null
// Source changes can keep the same profile name (default → default), including
// direct agent activations that never run the connection-switch wipe. The
// first published descriptor adopts whatever list is already loaded; a null
// descriptor is a reconnect blip and keeps the current owner (setConnection).
let profileListOwner: null | string = null

$connection.subscribe(connection => {
  const source = profileListSource(connection)

  if (source === null || source === profileListOwner) {
    return
  }

  const adopting = profileListOwner === null
  profileListOwner = source

  if (adopting) {
    return
  }

  invalidateProfileListFetches()
  $profiles.set($profilesByConnection.get().get(source) ?? NO_PROFILES)
})

// ── Rail order ─────────────────────────────────────────────────────────────
// User-defined order for the named (non-default) profile squares in the rail.
// Names absent from the list fall back to alphabetical, appended at the tail —
// so a freshly created profile lands at the end until the user drags it.
const PROFILE_ORDER_STORAGE_KEY = 'hermes.desktop.profileOrder'

export const $profileOrder = atom<string[]>(storedStringArray(PROFILE_ORDER_STORAGE_KEY))

persistStore($profileOrder, (value, options) => persistStringArray(PROFILE_ORDER_STORAGE_KEY, [...value], options), [])
// ── Rail colors ────────────────────────────────────────────────────────────
// Optional per-profile color override (long-press a rail square to pick). Absent
// names fall back to the deterministic hue from profileColor(); a local-only
// cosmetic preference, so single-profile users never touch it.
const PROFILE_COLORS_STORAGE_KEY = 'hermes.desktop.profileColors'

export const $profileColors = atom<Record<string, string>>(storedStringRecord(PROFILE_COLORS_STORAGE_KEY))

persistStore($profileColors, (value, options) => persistStringRecord(PROFILE_COLORS_STORAGE_KEY, value, options), {})
// ── Swap-minimal gateway routing ──────────────────────────────────────────
// One live gateway at a time. When the user opens/sends a session whose profile
// differs from the gateway's current profile, we lazily reconnect the single
// gateway to that profile's backend (spawned on demand by the Electron pool).
// A single-profile user never triggers a swap, so their path is unchanged.

// The profile the live gateway WebSocket is currently connected to. Starts on
// the registry's own initial route (initialGatewayProfile: a browser host's
// serving profile, else default) and follows the primary (window) backend's
// profile once boot adopts it. The gateway registry
// mirrors its own route into this atom via the onActiveRouteChanged callback
// (wired in use-gateway-boot's configureGatewayRegistry), so registry-internal
// eviction fallbacks (connection removal, profile delete) can never
// leave this naming a profile the active socket no longer serves (#89206).
export const $activeGatewayProfile = atom<string>(initialGatewayProfile())

// Profile for the NEXT new chat (chosen via the new-chat picker). null = primary
// / default, so single-profile users are unaffected.
const $newChatProfile = atom<string | null>(null)
/** The draft's exact owner — the same shape every session-scoped surface
 *  routes by (store/session-request-router SessionOwnerRoute). */
export type AgentProfileRoute = SessionOwnerRoute

// A draft remembers the source it was created for. The active gateway may
// change before the first Send; the draft's owner must not change with it.
const $newChatRoute = atom<AgentProfileRoute | null>(null)

// The registry source captured TOGETHER with a $newChatProfile intent
// (selectProfile / newSessionInProfile / a connection switch / `/profile`).
// A profile is not a machine-global name: "omar" picked while the remote
// registry source `homelab` is active means homelab::omar — the exact registry
// entry whose WebSocket will mint the runtime. Without this the profile-rail
// path (which deliberately clears $newChatRoute) reduced the owner to the bare
// string "omar", and every follow-up RPC dialed requestGatewayForProfile
// ("omar") — a DIFFERENT socket than the one that created the session —
// and 4001'd "session not found" (#94071). null = the intent dials the legacy
// profile-only path (a v1 primary with no registry identity, or a named
// profile pick on the explicit `local` source — see profilePickConnectionId).
const $newChatConnectionId = atom<null | string>(null)
// Bumped by every new-chat owner intent (each one captures its source). Async
// work that re-homes the draft late compares it to tell a newer intent from
// its own, even when the newer intent repeats the same route values.
let newChatIntentRevision = 0
/** Revoke delayed draft work without changing the draft's captured destination. */
export function invalidateNewChatIntent(): void {
  newChatIntentRevision += 1
  invalidateProfileSwitch()
}

// Bumped whenever the open session should be dropped for a fresh new-session
// draft: a profile switch/create (below), or deleting the project that owns the
// currently-open session (store/projects). The chat controller subscribes and
// resets to the intro draft, so we never strand the user in an orphaned view.
export const $freshSessionRequest = atom(0)

export function requestFreshSession(): void {
  invalidateNewChatIntent()
  $freshSessionRequest.set($freshSessionRequest.get() + 1)
}

// Opening a stored conversation also leaves the failed draft's retry behind.
// Selection can be an automatic launch resume, not a new draft intent.
$selectedStoredSessionId.listen(storedId => {
  if (storedId) {
    invalidateProfileSwitch()
  }
})

// Route profile-scoped REST settings (config/env/skills/tools/model/…) to the
// profile the live gateway is currently on, and drop cached settings from the
// previous profile so pages refetch against the right backend. Fires once
// immediately (no real change → no invalidation), so single-profile users just
// get "default" (→ the primary backend) with no extra fetches.
let _lastRoutedProfile: string | null = null

$activeGatewayProfile.subscribe(value => {
  const key = normalizeProfileKey(value)
  setApiRequestProfile(key)

  if (_lastRoutedProfile !== null && _lastRoutedProfile !== key) {
    // Profile-scoped settings + the unified session list are now stale.
    // Narrowed so account/marketplace/onboarding caches don't refetch on
    // every profile switch.
    invalidateProfileScopedQueries()
    resetStarmapGraph()
    // setApiRequestProfile above already routes requests to the new profile.
    reloadOpenStarmapGraph()
    // /api/profiles now routes to a different backend: strand any in-flight
    // profile-list fetch so the previous backend's late answer can't clobber
    // the rail (the #85731 class — same guard as the connection-apply wipe).
    invalidateProfileListFetches()
  }

  _lastRoutedProfile = key
})

// Target profile while a gateway swap is mid-flight (spawning/reconnecting that
// profile's backend), else null. Behavioural (transcript suppression, the
// gone-session verdict, tile retire calm) and the chat's switch indicator.
// Single-profile users never swap.
export const $gatewaySwapTarget = atom<string | null>(null)

// A new swap supersedes an earlier rail failure: its strip names a switch the
// user has since moved on from.
$gatewaySwapTarget.listen(target => {
  if (target) {
    dismissProfileSwitchFailure()
  }
})
const prewarmedAt = new Map<string, number>()
// Activate a connection-scoped agent's gateway — the (connectionId, profile)
// analogue of ensureGatewayProfile, and the door the SDK's ensureAgent goes
// through. Two invariants the raw store call (ensureGatewayForAgent) does not
// provide on its own:
//  - Every activation moves $activeGatewayProfile and resyncs $connection,
//    exactly like the profile path — otherwise activating an ALREADY-OPEN
//    registry agent left both describing the previous backend, routing
//    /api/fs, /api/media and image.attach to the wrong machine (the same
//    class as #46651) and pointing newSessionInProfile at the stale profile.
//  - Activations share the gatewaySwitch mutex with profile switches, so a
//    rapid agent↔profile (or agent↔agent) interleave can't finish out of
//    order and leave the EARLIER setActive() as the last write.
// Only a null connectionId falls through to the legacy profile path. Explicit
// `local` is a registry identity and must use the genuinely-local route.
//
// `beforeActivate` is the commit hook of the two-phase source switch
// (store/connections selectConnection). It runs INSIDE the serialized
// section, synchronously right before the socket is activated — i.e. after
// every earlier switch has published and before this one does — so the caller
// can sever the previous backend's session bindings at exactly that point
// (#93937). Returning false declines: nothing is activated or published, the
// mutex is released. That is how a switch superseded while queued behind
// another one steps aside without a destructive wipe. Not consulted on the
// null-connectionId profile fallthrough.
export interface EnsureGatewayAgentOptions {
  beforeActivate?: () => boolean
  /** Interactive rail picks surface a failed dial without changing other callers. */
  rejectIfNotActivated?: boolean
  /** Revokes this caller's right to activate or publish after async work. */
  signal?: AbortSignal
}
// ── Sidebar profile scope (the "workspace switcher" model) ─────────────────
// Mirrors how Slack/VS Code/Linear do multi-context: you're "in" one profile at
// a time and the sidebar shows only that profile's sessions (clean rows, no
// per-row tags). The lone exception is an explicit "All profiles" mode that
// fans every profile's sessions into one grouped, browsable list.

export const ALL_PROFILES = '__all__'

const SHOW_ALL_PROFILES_STORAGE_KEY = 'hermes.desktop.showAllProfiles'

// Opt-in unified view. When false, scope follows the live gateway profile, so
// single-profile users (who never see the switcher) are completely unaffected.
export const $showAllProfiles = atom<boolean>(storedBoolean(SHOW_ALL_PROFILES_STORAGE_KEY, false))

persistStore($showAllProfiles, (value, options) => persistBoolean(SHOW_ALL_PROFILES_STORAGE_KEY, value, options), false)

// The profile context the sidebar is currently showing: a concrete profile key,
// or ALL_PROFILES for the unified grouped view. Concrete scope is tied to the
// gateway so opening/selecting a profile (which swaps the gateway) moves the
// whole sidebar with it — a real context switch, not a separate filter to keep
// in sync.
export const $profileScope = computed([$showAllProfiles, $activeGatewayProfile], (showAll, gateway) =>
  showAll ? ALL_PROFILES : normalizeProfileKey(gateway)
)
