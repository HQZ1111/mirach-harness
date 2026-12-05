import { randomUuid } from '@hermes/shared'
import { atom, computed } from 'nanostores'

import { readJson, writeKey } from '@/hermes-mirror/lib/storage'
import { normalize } from '@/lib/text'

import { recordFeatureUse } from './desktop-metrics'
import { $rightRailActiveTabId, type RightRailTabId, selectRightRailTab } from './layout'
import { noteExplicitPreviewOpen } from './preview-explicit'
import {
  $pendingRuntimeByTab,
  $rotatedSessionIds,
  $selectionIsListed,
  bucketTabsFor,
  currentSessionId,
  drawerShowsTab,
  ownerIdentity,
  setPendingRuntime,
} from './preview-ownership'
import { normalizeProfileKey } from './profile'
import { $activeSessionId } from './session'
import { $focusedSessionIsTile, $focusedStoredSessionId } from './session-focus'
/**
 * PREVIEW RAIL — one list of tabs, one way in.
 *
 * Everything the rail can show is a `PreviewTarget` in `$previewTabs`: a file
 * on disk, a live URL, or a generated artifact. There is no privileged "live
 * preview" slot alongside the tabs; `openPreview` is the only entry point, so
 * a tool result, a file-browser click, and an artifact card all travel the
 * same road and behave identically once open.
 *
 * Every tab belongs to the session that opened it (#73890): the drawer shows
 * the focused session's tabs plus the pinned ones, and a hidden session's
 * tabs stay alive until it comes back. Tabs close when you close them.
 */

/** How an HTML file target shows: the live page, or its source. */
export type PreviewRenderMode = 'preview' | 'source'

export interface PreviewTarget {
  binary?: boolean
  byteSize?: number
  /** Inline image bytes (a `data:` URL) when the renderer already holds them —
   * e.g. a pasted/dropped screenshot whose only on-disk copy is a transient
   * path the preview can't reliably re-read. Rendered directly and NOT
   * persisted (it would bloat localStorage). */
  dataUrl?: string
  /** `artifact` targets have nothing behind them on disk or on the network —
   * `url` is an id into the artifact registry, which owns the content. They
   * are what lets the rail preview generated HTML the workspace never saw. */
  kind: 'artifact' | 'file' | 'url'
  label: string
  large?: boolean
  language?: string
  mimeType?: string
  path?: string
  /** `directory`/`missing` are typed non-previewable results from main-process
   * normalization (#101683): they never reach `openPreview` — callers branch on
   * them for the native folder action / not-found reporting instead. */
  previewKind?: 'binary' | 'directory' | 'html' | 'image' | 'missing' | 'pdf' | 'text'
  renderMode?: PreviewRenderMode
  /** Tombstone set when a read/watch confirmed the file is gone. The tab stays
   *  open for the session showing an explicit "file no longer exists" state,
   *  but is dropped at the next restore so day-2 boots stop re-probing it. */
  missing?: boolean
  source: string
  /** Runtime-only target that cannot be restored from persisted state. */
  transient?: boolean
  url: string
}

export interface PreviewServerRestart {
  message?: string
  status: 'complete' | 'error' | 'running'
  taskId: string
  url: string
}

export interface PreviewTab {
  id: RightRailTabId
  target: PreviewTarget
  /** Stored id of the session that owns the tab. Absent on a tab opened in a
   *  fresh draft (adopted when the draft becomes a session) and on legacy rows
   *  written before session scoping (decodePreviewTabs migrates those to
   *  pinned). */
  sessionId?: string
  /** Pinned tabs render in EVERY session — the explicit cross-session
   *  workspace. Everything else is visible only in the session that owns it.
   *  Always written by this build, so a missing flag marks a legacy row. */
  pinned?: boolean
}

const TABS_STORAGE_KEY = 'hermes.desktop.previewTabs.v2'
/** Superseded by the tab list above; cleared so it can't leak forever. */
const LEGACY_SESSION_REGISTRY_KEY = 'hermes.desktop.sessionPreviews.v1'

function isPreviewTarget(value: unknown): value is PreviewTarget {
  if (!value || typeof value !== 'object') {
    return false
  }

  const r = value as Record<string, unknown>

  return (
    (r.kind === 'artifact' || r.kind === 'file' || r.kind === 'url') &&
    typeof r.label === 'string' &&
    typeof r.source === 'string' &&
    typeof r.url === 'string'
  )
}

// Artifact tabs are never written (their registry is memory-only), so a
// restored artifact row is stale storage — drop it rather than reviving a tab
// with nothing behind it.
function isPreviewTab(value: unknown): value is PreviewTab {
  if (!value || typeof value !== 'object') {
    return false
  }

  const r = value as Record<string, unknown>

  return typeof r.id === 'string' && (r.id.startsWith('file:') || r.id.startsWith('url:')) && isPreviewTarget(r.target)
}

function isPdfFileTarget(target: PreviewTarget): boolean {
  if (target.kind !== 'file') {
    return false
  }

  if (target.mimeType?.toLowerCase() === 'application/pdf') {
    return true
  }

  if ([target.path, target.source].some(value => (value ? /\.pdf$/i.test(value) : false))) {
    return true
  }

  try {
    return /\.pdf$/i.test(new URL(target.url).pathname)
  } catch {
    return false
  }
}
function parseTabList(parsed: unknown): PreviewTab[] {
  const pdfUpgraded = (Array.isArray(parsed) ? parsed.filter(isPreviewTab) : [])
    .map(tab =>
      isPdfFileTarget(tab.target) && tab.target.previewKind === 'binary'
        ? { ...tab, target: { ...tab.target, previewKind: 'pdf' as const } }
        : tab
    )
    // Drop tombstoned file tabs (a previous session confirmed the file is
    // gone). Keeping them would re-probe a known-dead path on every boot.
    .filter(tab => !tab.target.missing)

  // Legacy rows (written before session scoping) have no owner and no way to
  // recover one — keep them as workspace-pinned rather than dropping them or
  // dumping every stale tab into one chat. Ids are kept verbatim: a Browser's
  // minted id is how the pop-out window finds its tab (#119850).
  return pdfUpgraded.map(tab =>
    tab.sessionId !== undefined || tab.pinned !== undefined ? tab : { ...tab, pinned: true }
  )
}

/** The tabs a profile's rail is showing, keyed by profile. */
type TabsByProfile = Record<string, PreviewTab[]>

/** Read every profile's bucket. A value written by a build that stored ONE
 *  global array is held back and adopted by the first scope to arrive rather
 *  than dropped — tabs the user can see are the tabs that must survive. */
let pendingLegacyTabs: PreviewTab[] | null = null

function loadTabsByProfile(): TabsByProfile {
  const stored = readJson<unknown>(TABS_STORAGE_KEY)

  if (Array.isArray(stored)) {
    pendingLegacyTabs = parseTabList(stored)

    return {}
  }

  if (!stored || typeof stored !== 'object') {
    return {}
  }

  const byProfile: TabsByProfile = {}

  for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
    byProfile[normalizeProfileKey(key)] = parseTabList(value)
  }

  return byProfile
}

const tabsByProfile = loadTabsByProfile()

/** Inline bytes are not restorable. Strip them from images, and skip remote
 *  HTML and artifact tabs that cannot render without their in-memory payload. */
function persistableTabs(tabs: PreviewTab[]): PreviewTab[] {
  return tabs.filter(
    tab =>
      tab.target.kind !== 'artifact' &&
      !tab.target.transient &&
      !(tab.target.previewKind === 'html' && tab.target.dataUrl)
  )
}

function persistTabs() {
  const buckets: TabsByProfile = {}

  for (const [key, tabs] of Object.entries(tabsByProfile)) {
    const persistable = persistableTabs(tabs)

    if (persistable.length > 0) {
      buckets[key] = persistable
    }
  }

  // `dataUrl` holds inline bytes that cannot be restored; drop the key wherever
  // it survives the filter above (an image tab). An empty map removes the key
  // rather than storing `{}`, matching the tiles store.
  writeKey(
    TABS_STORAGE_KEY,
    Object.keys(buckets).length === 0
      ? null
      : JSON.stringify(buckets, (key, value) => (key === 'dataUrl' ? undefined : value))
  )
}

// Tabs are scoped to THE CHAT ON SCREEN, not to the window's gateway socket.
// `session-states.ts` resolves the focused session's owner and pushes it here
// via `setPreviewScope`; the two must not be conflated, because a focused tab
// does not swap the socket — every bot chat is served by one pooled backend, so
// a socket-keyed rail showed one agent's preview in every agent's chat. That is
// the same trap `bot-row.tsx` documents for the roster highlight. (It also owns
// the resolver, so it pushes rather than having this module reach for it — this
// file is already imported by session-states.ts.)
//
// Which bucket the atom mirrors. A RENAME moves the view without the scope
// changing, so this has to follow the rename or the persist subscriber below
// would resurrect the bucket the rename just deleted.
let viewKey = 'default'

export const $previewTabs = atom<PreviewTab[]>([])

// Adoption phase: emissions that carry storage THIS MODULE JUST READ, not a
// change. nanostores' subscribe fires immediately, and writing what was just
// read back is a data-loss clobber: every renderer boots against storage it
// has not adopted yet, and echoing the empty view back overwrites the real
// record before adoption can read it. A legacy single-array store is wiped
// this way before `pendingLegacyTabs` is ever adopted; a bucket store loses
// its `default` bucket the same way.
let adoptingStoredTabs = true

$previewTabs.subscribe(tabs => {
  if (adoptingStoredTabs) {
    return
  }

  // `subscribe` hands a readonly view; the bucket is a mutable store of its own.
  tabsByProfile[viewKey] = [...tabs]
  persistTabs()
  forgetGonePendingTabs()
})

// Seed the view with this renderer's own bucket. Without it the primary
// profile's rail never restores: `viewKey` already IS 'default', so
// `setPreviewScope` early-returns and nothing else moves the bucket into the
// atom. Suppressed like the creation emission above — a persist here would
// echo the just-read record back out (wiping a legacy store before adoption).
$previewTabs.set(tabsByProfile[viewKey] ?? [])
adoptingStoredTabs = false

/** Re-home the rail onto the profile that owns the chat on screen. Called by
 *  `session-states.ts` whenever the focused session (or its resolved owner)
 *  changes; the previous agent's tabs must not leak into the next one. */
export function setPreviewScope(scope: string) {
  const next = normalizeProfileKey(scope) || 'default'

  if (next === viewKey) {
    return
  }

  applyPreviewScope(next)
}

/** Swap the view onto `next`'s bucket (legacy tabs ride along into it). Split
 *  from `setPreviewScope` so `adoptPersistedBrowserTab` can force a re-home
 *  onto the bucket a persisted tab lives in — the same-key early return above
 *  would skip exactly that case (a fresh pop-out renderer starts on 'default'
 *  while the popped tab belongs to another profile). */
function applyPreviewScope(next: string) {
  if (pendingLegacyTabs) {
    tabsByProfile[next] = [...(tabsByProfile[next] ?? []), ...pendingLegacyTabs]
    pendingLegacyTabs = null
    persistTabs()
  }

  viewKey = next
  $previewTabs.set(tabsByProfile[next] ?? [])
}

/** Drop one profile's rail. Delete counterpart of the tiles store's
 *  `dropTilesForProfile`, which profile deletion calls. `local` (default true)
 *  is false for a REMOTE profile deletion: the tab list is memory/renderer
 *  state, but the cookie jar lives in LOCAL userData, so only a local delete
 *  may clear it (F4). */
export function dropPreviewTabsForProfile(profile: string, local = true) {
  const key = normalizeProfileKey(profile)

  delete tabsByProfile[key]
  persistTabs()

  if (key === viewKey) {
    $previewTabs.set([])
  } else {
    forgetGonePendingTabs()
  }

  // P2-7 (#150283): the imported real-profile sign-ins record + per-profile cookie jar live in
  // Electron main (userData); signal main to drop them so a later same-named profile does not
  // inherit the cookies. Called from a profile-delete handler, never at module load.
  //
  // F4: a REMOTE profile's jar lives on another machine — deleting it must never clear the
  // same-named LOCAL profile's jar. Only a local deletion touches local userData.
  if (local) {
    void window.hermesDesktop?.dropPreviewSigninsForProfile?.({ profile: key })?.catch(() => undefined)
  }
}

/** Move one profile's rail to another. Rename counterpart of the tiles store's
 *  `migrateTilesForProfile`: without it a rename strands the tabs under a
 *  profile that no longer exists. */
export function migratePreviewTabsForProfile(oldProfile: string, newProfile: string) {
  const from = normalizeProfileKey(oldProfile)
  const to = normalizeProfileKey(newProfile)

  if (from === to) {
    return
  }

  const moved = tabsByProfile[from]

  if (moved) {
    delete tabsByProfile[from]
    tabsByProfile[to] = [...(tabsByProfile[to] ?? []), ...moved]
  }

  // The view belongs to the renamed profile; only its NAME changed. Re-point it
  // BEFORE the atom is set, so the persist subscriber writes the new bucket
  // rather than resurrecting the one just deleted.
  const wasInView = from === viewKey

  if (wasInView) {
    viewKey = to
  }

  persistTabs()

  if (wasInView) {
    $previewTabs.set(tabsByProfile[to] ?? [])
  }

  // P2-7 (#150283): move the imported sign-ins record + per-profile cookie jar (Electron main,
  // userData) old→new so the rename does not strand or orphan the cookies.
  void window.hermesDesktop?.migratePreviewSigninsForProfile?.({ oldProfile: from, newProfile: to })?.catch(() => undefined)
}

if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem(LEGACY_SESSION_REGISTRY_KEY)
  } catch {
    // Storage access can throw in locked-down contexts; nothing depends on it.
  }
}
/** Tabs the FOCUSED session sees. The layout-tree mirror renders only these,
 *  so a session switch swaps the drawer; hidden tabs stay in `$previewTabs`.
 *  The primary also shows the tabs its runtime opened before its stored id
 *  arrived: the selection can name that id a beat before the runtime binds it,
 *  and a Browser hidden in that gap would lose its page. Never under a listed
 *  session: a resume selects it a beat before it unbinds the runtime. */
export const $visiblePreviewTabs = computed(
  [
    $previewTabs,
    $focusedStoredSessionId,
    $rotatedSessionIds,
    $pendingRuntimeByTab,
    $activeSessionId,
    $focusedSessionIsTile,
    $selectionIsListed
  ],
  (tabs, sessionId, rotated, pending, activeRuntime, focusedIsTile, selectionIsListed) =>
    tabs.filter(tab =>
      drawerShowsTab(tab, { activeRuntime, focusedIsTile, pending, rotated, selectionIsListed, sessionId })
    )
)

// The tab each session last had in front, so switching back to a session
// fronts what it was showing instead of its first tab. Memory-only.
const activeTabBySession = new Map<string, RightRailTabId>()

function rememberActiveTab(sessionId: null | string, tabId: RightRailTabId | null): void {
  const key = currentSessionId(sessionId)

  if (key && tabId) {
    activeTabBySession.set(key, tabId)
  }
}

/** Rekey a rotated conversation's tabs onto its new stored id. Every profile
 *  bucket, not just the view: a background tile's conversation rotates too. */
export function rekeyPreviewTabsSession(previousId: string, nextId: string): void {
  // Both ends resolve to their current tips first: a late or replayed event
  // can name an id that already rotated, or point back at an older tip, and
  // linking anything but two distinct tips would close an alias cycle.
  const from = currentSessionId(previousId)
  const to = currentSessionId(nextId)

  if (!from || !to || from === to) {
    return
  }

  const owned = (tab: PreviewTab) => currentSessionId(tab.sessionId) === from

  const rekey = (tabs: PreviewTab[]) =>
    tabs.some(owned) ? tabs.map(tab => (owned(tab) ? { ...tab, sessionId: to } : tab)) : null

  let backgroundChanged = false

  for (const [key, tabs] of Object.entries(tabsByProfile)) {
    const next = key === viewKey ? null : rekey(tabs)

    if (next) {
      tabsByProfile[key] = next
      backgroundChanged = true
    }
  }

  if (backgroundChanged) {
    persistTabs()
  }

  const view = rekey($previewTabs.get())

  // Only after the rekey: `owned` resolves through the map as it was.
  $rotatedSessionIds.set(new Map([...$rotatedSessionIds.get(), [from, to]]))

  if (view) {
    $previewTabs.set(view)
  }

  const remembered = activeTabBySession.get(from)

  if (remembered) {
    activeTabBySession.set(to, remembered)
  }
}
$rightRailActiveTabId.listen(tabId => {
  const sessionId = $focusedStoredSessionId.get()

  if (tabId && $visiblePreviewTabs.get().some(tab => tab.id === tabId)) {
    rememberActiveTab(sessionId, tabId)
  }
})

/** Drop the runtime notes of tabs no profile bucket holds any more (closed,
 *  pruned, or their profile dropped). */
function forgetGonePendingTabs(): void {
  const pending = $pendingRuntimeByTab.get()

  if (pending.size === 0) {
    return
  }

  const alive = new Set<string>(Object.values(tabsByProfile).flatMap(tabs => tabs.map(tab => tab.id)))

  if ([...pending.keys()].some(id => !alive.has(id))) {
    $pendingRuntimeByTab.set(new Map([...pending].filter(([id]) => alive.has(id))))
  }
}

/** `runtimeId`'s stored id was just bound (its session state went from no
 *  stored id to `storedSessionId`): the tabs it opened before then are that
 *  session's. Called by the session-state layer at that transition — never on
 *  a selection change, which is also what resuming another session looks
 *  like. Every profile bucket: the runtime may not be the one in view. */
export function adoptPendingRuntimeTabs(runtimeId: string, storedSessionId: string): void {
  const ids = new Set([...$pendingRuntimeByTab.get()].filter(([, runtime]) => runtime === runtimeId).map(([id]) => id))

  if (ids.size === 0) {
    return
  }

  const adopt = (tabs: PreviewTab[]) =>
    tabs.some(tab => ids.has(tab.id) && tab.sessionId == null)
      ? tabs.map(tab => (ids.has(tab.id) && tab.sessionId == null ? { ...tab, sessionId: storedSessionId } : tab))
      : null

  let backgroundChanged = false

  for (const [key, tabs] of Object.entries(tabsByProfile)) {
    const next = key === viewKey ? null : adopt(tabs)

    if (next) {
      tabsByProfile[key] = next
      backgroundChanged = true
    }
  }

  if (backgroundChanged) {
    persistTabs()
  }

  const view = adopt($previewTabs.get())

  // Owner first, then the note: the other order leaves a beat where the tab
  // is neither owned nor pending and drops out of the drawer.
  if (view) {
    $previewTabs.set(view)
  }

  $pendingRuntimeByTab.set(new Map([...$pendingRuntimeByTab.get()].filter(([id]) => !ids.has(id))))
}

/** The tab the rail actually shows. A stale or missing selection falls back to
 *  the first tab, so the strip, `⌘W`, and the pane never disagree about which
 *  tab is on screen. */
function resolveActiveTab(tabs: PreviewTab[], activeTabId: RightRailTabId | null): PreviewTab | null {
  return tabs.find(tab => tab.id === activeTabId) ?? tabs[0] ?? null
}

// A restored active id whose tab didn't survive validation would leave the rail
// pointing at nothing. Checked against every tab, not the visible ones: at
// boot no session is focused yet, and re-homing onto the focused session's
// tabs is the preview tiles' job once one is.
selectRightRailTab(resolveActiveTab($previewTabs.get(), $rightRailActiveTabId.get())?.id ?? null)
export interface BrowserPage {
  title: string
  url: string
}

/**
 * What each Browser tab is SHOWING right now, as opposed to the target it was
 * opened with. Kept out of the target on purpose: the pane builds its guest
 * from `target.url`, so folding navigation back in would tear the webview down
 * and lose the history behind it. Memory-only — a restored tab reports again
 * on its first load.
 */
const $browserPages = atom<Record<string, BrowserPage>>({})
/** Tabs currently shown in a popped-out Browser window. The docked tree
 *  hides them so the page isn't in two places; closing the window docks
 *  them again. Memory-only — a relaunch with no pop-out window restores. */
const $poppedBrowserTabIds = atom<ReadonlySet<string>>(new Set())




/** The tab that owns `target`. Files and artifacts are keyed by IDENTITY —
 *  the same file is always the same tab, reopening it re-fronts the one it
 *  already has. A URL has no identity here: a Browser tab is a vessel you
 *  navigate, so it is picked (`browserTabId`) rather than derived.
 *
 *  A FILE tab is additionally owned by a session — the same file opened in
 *  two conversations is two tabs (#73890) — so a session-owned file tab's id
 *  carries the owner it was opened by. The id is identity only: lookups match
 *  a file by its canonical path and owner (`fileTabFor`), so an id never needs
 *  rekeying when the owner changes (draft adoption, compression rotation). */
export function previewTabId(target: PreviewTarget, sessionId?: null | string): RightRailTabId {
  if (target.kind === 'file' && sessionId) {
    return `file:${sessionId}:${target.url}`
  }

  return `${target.kind}:${target.url}`
}

/** A file's identity independent of entry point: a `file://` URL and a plain
 *  path name the same file. */
function canonicalFileKey(target: Pick<PreviewTarget, 'path' | 'url'>): string {
  return (target.path || target.url).replace(/^file:\/\//, '')
}

/** The tab already showing `target`'s file in `tabs` (a session's visible set). */
function fileTabFor(tabs: readonly PreviewTab[], target: PreviewTarget): PreviewTab | undefined {
  const key = canonicalFileKey(target)

  return tabs.find(tab => tab.target.kind === 'file' && canonicalFileKey(tab.target) === key)
}

/** `base`, suffixed until no tab holds it: a file's owner-derived id can be
 *  taken by a same-path tab whose owner later changed. */
function unusedTabId(base: RightRailTabId, tabs: readonly PreviewTab[]): RightRailTabId {
  let id = base

  for (let n = 2; tabs.some(tab => tab.id === id); n++) {
    id = `${base}#${n}` as RightRailTabId
  }

  return id
}

const isBrowserTab = (tab: PreviewTab): boolean => tab.target.kind === 'url'

/** A Browser tab's id, minted the way a terminal's is — there is no identity to
 *  derive one from. Random rather than the lowest free slot: an id is never
 *  handed out twice, so per-tab state keyed by it (`$browserPages`, the console
 *  buffer) cannot resurface under a later tab if a close ever fails to wipe it. */
function mintBrowserTabId(): RightRailTabId {
  const unique = randomUuid()

  return `url:browser-${unique}`
}

/** The Browser a URL should open in: the one you're looking at, else the one
 *  you used last. A link from chat navigates the browser you already have
 *  rather than stacking another identical tab — new tabs are something you
 *  ask for (the strip's "+"), the way they are in a real browser. `tabs` is
 *  the opening session's visible set: another session's Browser is never
 *  taken over. */
function browserTabFor(tabs: readonly PreviewTab[]): PreviewTab | undefined {
  const active = tabs.find(tab => tab.id === $rightRailActiveTabId.get())

  return active && isBrowserTab(active) ? active : tabs.findLast(isBrowserTab)
}
/** HTML files open rendered unless the caller asks for a mode. A re-open keeps
 *  the mode the tab is already in, so refreshing the target never undoes a
 *  user's Source pick. */
function withRenderMode(target: PreviewTarget, existing?: PreviewTarget): PreviewTarget {
  if (target.kind !== 'file' || target.previewKind !== 'html' || target.renderMode) {
    return target
  }

  return { ...target, renderMode: existing?.renderMode ?? 'preview' }
}

/** Open (or re-front) the tab for `target`. Re-opening an existing tab refreshes
 *  its target so a stale label/path can't outlive the thing it points at. The
 *  only way anything reaches a preview.
 *
 *  The tab belongs to `owner` — the stored id of the session that asked for
 *  it, the focused one unless the caller knows better (an agent turn in a
 *  side tile). Reuse is decided among the tabs `owner` can see (its own plus
 *  the pinned ones), so one session's open never takes over another
 *  session's tab; a reused tab keeps its owner and pin. Opening for a session
 *  that is not focused does not touch the focused drawer's selection — the
 *  tab is fronted when that session's drawer shows. */
export function openPreview(
  target: PreviewTarget,
  requestedOwner: null | string = $focusedStoredSessionId.get(),
  /** The runtime asking: an ownerless tab is handed to it once its stored id
   *  binds. An agent event passes its own session id; anything else is the
   *  primary's runtime. */
  runtimeId: null | string = $activeSessionId.get(),
  /** The asking agent's profile, when it is not the chat on screen: only that
   *  profile's pins may be reused. Omitted = the viewed profile. */
  profile?: null | string
) {
  // Stamp the tip, not an alias: the alias map is memory-only, so a tab
  // stamped with a rotated-away id would be orphaned by the next relaunch.
  const owner = currentSessionId(requestedOwner)
  const current = $previewTabs.get()

  // Reuse never crosses runtimes: with no stored id yet, the runtime decides
  // which ownerless tabs are this opener's (its own pending ones, or the
  // draft's when it is the draft on screen).
  const visible = bucketTabsFor(
    current,
    ownerIdentity({ profile, runtimeId: owner === null ? runtimeId : null, sessionId: owner }),
    viewKey,
    viewKey
  )

  const existing =
    target.kind === 'url'
      ? browserTabFor(visible)
      : target.kind === 'file'
        ? fileTabFor(visible, target)
        : current.find(tab => tab.id === previewTabId(target))

  const id =
    existing?.id ?? (target.kind === 'url' ? mintBrowserTabId() : unusedTabId(previewTabId(target, owner), current))

  const tab: PreviewTab = {
    id,
    pinned: Boolean(existing?.pinned),
    // An artifact is one tab per artifact; opening it from another session
    // re-owns it, or the session that just asked for it would not see it.
    sessionId: (existing?.pinned ? existing.sessionId : owner) ?? undefined,
    target: withRenderMode(target, existing?.target)
  }

  $previewTabs.set(existing ? current.map(item => (item === existing ? tab : item)) : [...current, tab])

  setPendingRuntime(id, tab.sessionId == null && !tab.pinned ? runtimeId : null)

  if (!$visiblePreviewTabs.get().some(item => item.id === id)) {
    rememberActiveTab(owner, id)

    return
  }

  noteExplicitPreviewOpen(id)
  selectRightRailTab(id)
}
