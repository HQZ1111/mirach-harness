/**
 * Layout tree store: one persisted tree replaces paneStates side/band
 * overrides. The DEFAULT tree is declared by the app root (like config);
 * the persisted tree is the user's customization; reset returns to default.
 */

import { atom, type ReadableAtom } from 'nanostores'

import { SIDEBAR_COLLAPSE_MEDIA_QUERY } from '@/hermes-mirror/app/layout-constants'
import { setPluginEnabled } from '@/hermes-shim/contrib/plugins-store'
import { registry } from '@/hermes-shim/contrib/registry'
import { translateNow } from '@/hermes-mirror/i18n'
import { LAYOUT_KEYS } from '@/hermes-mirror/lib/layout-persistence'
import { Codecs } from '@/hermes-mirror/lib/persisted'
import { writeKey } from '@/hermes-mirror/lib/storage'
import { type InterfaceMode, modeLayout } from '@/hermes-shim/store/interface-mode'
import { notify } from '@/hermes-shim/store/notifications'
import { clearAllPaneSizeOverrides } from '@/hermes-shim/store/panes'
import { isBrowserWindow, isSecondaryWindow } from '@/hermes-shim/store/windows'

import {
  allPaneIds,
  anchorsFirst,
  type DropPosition,
  findGroup,
  findGroupOfPane,
  findParentSplit,
  type GroupNode,
  insertAtGroup,
  isLayoutNode,
  type LayoutNode,
  migratePersistedTree,
  movePane as movePaneOp,
  normalize,
  removePane,
  setActivePane as setActivePaneOp,
  setGroupMinimized,
  type SplitNode,
} from './model'
import { isTreePaneParked } from './parked-panes'
import { FLOATING_PLACEMENT } from './renderer/floating-rect'
import { tabStripVisibleForZone } from './renderer/strip-visibility'

// v2: v1 trees were saved against placeholder panes with index-order zone
// assignment (chat could land in a corner cell). Retire them wholesale.
writeKey('hermes.desktop.layoutTree.v1', null)

const defaultTrees: Record<InterfaceMode, LayoutNode | null> = { advanced: null, simple: null }

function persist(tree: LayoutNode | null) {
  // A secondary window (single-chat pop-out) shares the origin's localStorage;
  // writing its stripped-down DEFAULT tree back would wipe the primary's layout.
  // A popped-out Browser is the same class of window.
  if (isSecondaryWindow() || isBrowserWindow()) {
    return
  }

  modeLayout.write(LAYOUT_KEYS.tree, tree === null ? null : JSON.stringify(tree))
}

/** The live tree (null until a default is declared). A secondary window ignores
 *  the persisted (primary) layout and boots to the default — nothing but its
 *  own routed session. */
export const $layoutTree = modeLayout.atom<LayoutNode | null>(
  LAYOUT_KEYS.tree,
  () => defaultTrees[modeLayout.mode],
  Codecs.json(parsed =>
    isLayoutNode(parsed) ? normalize(migratePersistedTree(parsed)) : defaultTrees[modeLayout.mode]
  ),
  true
)

/**
 * Which layout preset the current tree came from; `'custom'` after the user
 * rearranges anything. Drives the picker's active highlight.
 */
export const $activePresetId = modeLayout.atom(
  LAYOUT_KEYS.preset,
  () => (modeLayout.mode === 'simple' ? 'sidebar-left' : 'default'),
  Codecs.text
)

export function markActivePreset(id: string) {
  $activePresetId.set(id)
}

/**
 * Panes hidden by app chrome toggles (titlebar sidebar / right-sidebar
 * buttons). The tree KEEPS the zone and its mounted content; a zone whose
 * every pane is hidden collapses to nothing until a toggle brings it back.
 * Not persisted here — each binding's store owns persistence.
 */
export const $hiddenTreePanes = atom<ReadonlySet<string>>(new Set())

/** Add/remove `item` in a readonly set, returning a fresh set — or null when
 *  membership already matches `present` (so callers can early-out on a no-op). */
function toggledSet<T>(set: ReadonlySet<T>, item: T, present: boolean): Set<T> | null {
  if (set.has(item) === present) {
    return null
  }

  const next = new Set(set)

  if (present) {
    next.add(item)
  } else {
    next.delete(item)
  }

  return next
}

export function setTreePaneHidden(paneId: string, hidden: boolean) {
  const next = toggledSet($hiddenTreePanes.get(), paneId, hidden)

  if (!next) {
    return
  }

  $hiddenTreePanes.set(next)

  // Reactive unhides (e.g. `bindPaneVisibility('files', $hasWorkspace)`) are
  // state-driven, not user intent — opening the side or fronting the tab in
  // response to an environmental flag change would clobber an explicit user
  // collapse (Cmd+J) and silently re-open the rail after every session create.
  // Callers that want user-intent semantics (open the side, front the tab)
  // must call `revealTreePane` explicitly. We still front the pane in its
  // group so it's visible the next time the column is shown.
  if (!hidden && !modeLayout.restoring) {
    frontPaneInGroup(paneId)
  }
}

/** Make `paneId` the active tab in its group without touching side collapse
 *  or zone-minimized state — the safe "make it visible next time the column
 *  is shown" primitive that reactive unhides need. */
function frontPaneInGroup(paneId: string) {
  const tree = $layoutTree.get()
  const group = tree ? findGroupOfPane(tree, paneId) : null

  if (!tree || !group || group.active === paneId) {
    return
  }

  // Don't steal the active tab from a pane the user is already viewing. In the
  // Focus layout `files` shares a group with `workspace`, so a reactive unhide
  // (cwd arrives on the first reply) would otherwise yank the active tab off
  // the new session onto files. Only take the active slot when the current
  // active pane isn't itself showable — then fronting picks a valid tab.
  if (group.active && !$hiddenTreePanes.get().has(group.active)) {
    return
  }

  const next = setActivePaneOp(tree, group.id, paneId)

  if (next !== tree) {
    commit(next)
  }
}

/**
 * CLOSE — the tab context menu's "Close". Two routes:
 *  - a registered closer (core panes whose visibility an app store owns:
 *    review/terminal/preview/sessions) closes through that store, so the
 *    titlebar/statusbar toggles stay truthful;
 *  - unbound core panes and panes from multi-pane plugins are DISMISSED:
 *    removed from the tree and remembered so adoption doesn't re-add them.
 *    Reveal intent (a preview target, ⌘G) or a layout reset un-dismisses;
 *  - closing the sole pane from a plugin disables that plugin, preserving the
 *    discoverable Capabilities → Plugins recovery path for single-pane plugins.
 */
const paneSetCodec = {
  decode: (raw: string): ReadonlySet<string> => new Set(Codecs.stringArray.decode(raw)),
  encode: (value: ReadonlySet<string>) => Codecs.stringArray.encode([...value])
}

export const $dismissedPanes = modeLayout.atom<ReadonlySet<string>>(
  LAYOUT_KEYS.dismissed,
  () => new Set(),
  paneSetCodec
)

function setDismissed(paneId: string, dismissed: boolean) {
  const next = toggledSet($dismissedPanes.get(), paneId, dismissed)

  if (next) {
    $dismissedPanes.set(next)
  }
}
// SPLIT-SHARE MEMORY — a tile pane that leaves the tree (the browser closed,
// a page tile closed) records the share it held against its seam neighbor, so
// re-opening it docks at the size the user left it. Without this every
// re-open split the anchor zone [1, 1] again: each agent-triggered browser
// open re-took half the chat, whatever the user had resized it to.
const validShare = (share: unknown): share is number =>
  typeof share === 'number' && Number.isFinite(share) && share > 0 && share < 1

// The seam partner each recorded share was measured against. A share is only
// meaningful against THAT pane: a reload re-docks tiles in anchor order
// against a differently shaped row, and replaying an even-row 0.5 there is
// how tiles later in the re-dock chain came back at half width (#108679).
const $paneSharePartners = modeLayout.atom<Record<string, string>>(
  LAYOUT_KEYS.sharePartners,
  () => ({}),
  Codecs.json(value =>
    value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).filter(([, partner]) => typeof partner === 'string' && partner))
      : {}
  )
)

// True while the persisted tree is being reconciled at boot (the reload
// prune→re-register cycle). Share recording is suspended for its duration: a
// hydration prune is not a user resize, and remembering its geometry is what
// seeded the stale 0.5 shares #108679 replays.
let layoutHydrating = false

const $paneShares = modeLayout.atom<Record<string, number>>(
  LAYOUT_KEYS.shares,
  () => ({}),
  Codecs.json(value =>
    value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).filter(([, share]) => validShare(share)))
      : {}
  )
)

function rememberPaneShare(tree: LayoutNode, paneId: string) {
  // A hydration prune must never write remembered geometry (#108679): the
  // reload cycle removes every persisted tile and re-docks it moments later,
  // and the share it "held" at removal belongs to a row shape that no longer
  // exists by the time it returns.
  if (layoutHydrating) {
    return
  }

  const zone = findGroupOfPane(tree, paneId)

  // Only a pane ALONE in its zone owns the zone's track — a stacked tab's
  // removal doesn't change geometry, so there's no share to remember.
  if (!zone || zone.panes.length !== 1) {
    return
  }

  const parent = findParentSplit(tree, zone.id)

  if (!parent) {
    return
  }

  // The previous sibling is the seam partner a re-dock will split again (a
  // trailing dock lands the tile right of / below its anchor); the pane at
  // index 0 pairs with the sibling after it instead.
  const at = parent.children.findIndex(child => child.id === zone.id)
  const partner = at > 0 ? at - 1 : at + 1
  const pair = (parent.weights[at] ?? 1) + (parent.weights[partner] ?? 1)
  const share = pair > 0 ? (parent.weights[at] ?? 1) / pair : null

  if (validShare(share)) {
    // The seam partner as a PANE id, for partner-validated recall. A zone
    // holding several panes has no single seam pane — its share can never be
    // partner-validated, so it records without a partner and falls back to
    // even on any mismatched recall.
    const partnerGroup = parent.children[partner] as LayoutNode

    const partnerPane = partnerGroup.type === 'group' && partnerGroup.panes.length === 1 ? partnerGroup.panes[0] : null

    $paneShares.set({ ...$paneShares.get(), [paneId]: share })

    // Remember the seam partner only when it is a REAL pane id — a share
    // against a nameless or multi-pane zone can never be partner-validated.
    if (partnerPane) {
      $paneSharePartners.set({ ...$paneSharePartners.get(), [paneId]: partnerPane })
    }
  }
}

/** The [target, added] weight pair a re-inserted pane's edge split should get,
 *  or undefined for the even default. Persisted state is untrusted. */
function recalledEdgeWeights(paneId: string, anchorPaneId?: string): [number, number] | undefined {
  const share = $paneShares.get()[paneId]

  if (!validShare(share)) {
    return undefined
  }

  // Partner validation (#108679): the share was recorded against a specific
  // seam neighbor. Replaying it against a different partner docks the pane at
  // a share that belonged to another row shape — fall back to even instead.
  const partner = $paneSharePartners.get()[paneId]

  if (partner && anchorPaneId && partner !== anchorPaneId) {
    return undefined
  }

  return [1 - share, share]
}
// HIDE-ONLY STRIP TABS (`hideOnly` chrome: sessions / Bots) — standing chrome
// whose tab must never grow a ✕. Show/hide replaces Close for them: the zone
// menu's Show/Hide rows and the auto-registered ⌘K toggles both land here.
// Persisted separately from `$hiddenTreePanes` (whose persistence each side
// binding owns) so a hidden Bots tab stays hidden across launches even though
// dock enforcement re-adopts the pane into the sessions zone every boot.
export const $hiddenStripTabs = modeLayout.atom<ReadonlySet<string>>(
  LAYOUT_KEYS.hiddenTabs,
  () => new Set(),
  paneSetCodec
)
/** Would hiding `paneId` leave its zone with no visible tab? Hiding the last
 *  one strands an empty zone (or collapses the whole sidebar with no strip
 *  left to right-click), so the setter refuses and says why. */
function isLastShownInGroup(paneId: string): boolean {
  const tree = $layoutTree.get()
  const group = tree ? findGroupOfPane(tree, paneId) : null

  if (!group) {
    return false
  }

  const hidden = $hiddenTreePanes.get()

  return !group.panes.some(id => id !== paneId && !hidden.has(id))
}

/** Show/hide a hide-only chrome tab (the Close replacement for `hideOnly`
 *  panes). Returns false when the hide was refused — the zone must keep at
 *  least one visible tab, so the LAST shown tab can't be hidden. */
export function setStripTabHidden(paneId: string, hidden: boolean): boolean {
  if (hidden && isLastShownInGroup(paneId)) {
    notify({
      kind: 'info',
      title: translateNow('zones.lastTabKeptTitle'),
      message: translateNow('zones.lastTabKeptBody')
    })

    return false
  }

  const next = toggledSet($hiddenStripTabs.get(), paneId, hidden)

  if (next) {
    $hiddenStripTabs.set(next)
  }

  setTreePaneHidden(paneId, hidden)

  return true
}

// Boot hydration: re-apply persisted hides through the same chrome-hidden set
// the strips render from ($hiddenTreePanes starts empty every launch).
$hiddenStripTabs.subscribe((hidden, previous) => {
  for (const paneId of new Set([...hidden, ...(previous ?? [])])) {
    setTreePaneHidden(paneId, hidden.has(paneId))
  }
})

const paneClosers: Record<string, () => void> = {}
/** Pane ids whose Close an app store owns. True for the main workspace, whose
 *  pane can't leave the tree but whose TAB can still be emptied — the close
 *  GESTURE (⌘-click / middle-click) keys off this rather than `uncloseable`.
 *  An atom, not a lookup: a closer registered by a wiring EFFECT lands after
 *  the strip's first paint, and a plain read would leave that tab gestureless
 *  until something else happened to re-render it. */
const $panesWithCloser = atom<ReadonlySet<string>>(new Set())
// TOOL PANELS (terminal, logs, …): their toggle COLLAPSES the zone to a rail
// (tab stays) instead of hiding it, and the tab's ✕ REMOVES it (vs a session
// tile, whose ✕ closes the session). Membership tells the renderer which
// semantics a tab gets. See bindPaneCollapse in the controller.
const collapsePanes = new Set<string>()

const resetHandlers = new Set<() => void>()
/** The zone the user last interacted with (clicked / focused into) — the ⌘W
 *  target when nothing is DOM-focused (activeElement is often `body` after a
 *  click lands on a non-focusable surface). Tracked by trackActiveTreeGroup. */
export const $activeTreeGroup = atom<null | string>(null)

/** Record the interacted zone (pointerdown / focusin). Idempotent. */
export function noteActiveTreeGroup(groupId: null | string) {
  if (groupId !== $activeTreeGroup.get()) {
    $activeTreeGroup.set(groupId)
  }
}

/** The zone the pointer is currently over, or null off every zone. Transient —
 *  it only OVERRIDES the focused zone while the mouse actually sits in one, so
 *  moving the pointer away reverts the tab verbs to real focus rather than
 *  stranding them on whatever the mouse last brushed past. */
export const $hoveredTreeGroup = atom<null | string>(null)
/** The zone every keyboard tab verb acts on, as an ELIGIBILITY LADDER: the
 *  hovered zone, else the focused one, else the workspace's. Each rung must
 *  satisfy `eligible` to claim the keys, so a pointer parked somewhere that
 *  can't serve the verb — the sidebar, the titlebar, a single-pane rail —
 *  hands off to the next rung instead of swallowing the keystroke. Hover-first
 *  is what makes ⌘1…⌘9 land in the pane you're pointing at without clicking
 *  into it; the rungs below are why the keys still work when you're pointing
 *  at nothing. One resolver so the number keys, ⌃Tab, and the ⌘W / ⌘T family
 *  can never disagree about which zone is "the" zone. */
function tabTargetGroup(eligible: (group: GroupNode) => boolean): GroupNode | null {
  const tree = $layoutTree.get()

  if (!tree) {
    return null
  }

  for (const groupId of [$hoveredTreeGroup.get(), $activeTreeGroup.get()]) {
    const group = groupId ? findGroup(tree, groupId) : null

    if (group && eligible(group)) {
      return group
    }
  }

  const main = findGroupOfPane(tree, 'workspace')

  return main && eligible(main) ? main : null
}

const treeGroupOfEvent = (event: Event): null | string => {
  const el = event.target instanceof HTMLElement ? event.target : null

  return el?.closest<HTMLElement>('[data-tree-group]')?.dataset.treeGroup ?? null
}
const isUncloseablePane = (paneId: string): boolean =>
  Boolean(
    (registry.getArea('panes').find(c => c.id === paneId)?.data as { uncloseable?: boolean } | undefined)?.uncloseable
  )

/** Hide-only chrome tabs (sessions / Bots): excluded from every close verb —
 *  Close-others / Close-all sweeping the sessions strip must not take standing
 *  chrome with it. They hide through `setStripTabHidden` instead. */
const isHideOnlyPane = (paneId: string): boolean =>
  Boolean((registry.getArea('panes').find(c => c.id === paneId)?.data as { hideOnly?: boolean } | undefined)?.hideOnly)

/** A pane that belongs to a CHAT tab strip — the workspace or a session tile.
 *  Chat surfaces only: this gates where a session may DOCK (drops, ⌘T's "+"),
 *  not which zones the generic tab verbs serve — that's `isMainStripPane`. */
export const isSessionStripPane = (paneId: string): boolean =>
  paneId === 'workspace' || paneId.startsWith('session-tile:')
/** The zone the session-tab verbs (⌘T / ⌘⇧T / the strip's "+") act on: the
 *  first of hovered / focused / workspace that hosts a chat strip. Same ladder
 *  ⌘1…⌘9 indexes, so the number keys and the tab verbs can't disagree about
 *  which strip is "the" strip. A target parked in the sidebar / terminal /
 *  files must NOT retarget them — those zones fall through to main rather
 *  than letting ⌘T dock a session into the file tree. */
function focusedSessionGroup(): GroupNode | null {
  return tabTargetGroup(group => group.panes.some(isSessionStripPane))
}

/** The pane a NEW session tab should dock beside (⌘T): the focused chat zone's
 *  active session pane, else its first. Null when no zone hosts a chat strip —
 *  the caller falls back to the workspace. */
export function focusedSessionTabAnchor(): null | string {
  const group = focusedSessionGroup()

  if (!group) {
    return null
  }

  const active = group.active

  return active && isSessionStripPane(active) ? active : (group.panes.find(isSessionStripPane) ?? null)
}
/**
 * Keyboard slots (⌘1…⌘9, ⌃Tab) must index the SAME tabs the strip paints —
 * chrome-hidden panes (files in Focus layout), unregistered ones, and
 * narrow-collapsed collapsibles stay in `group.panes` but aren't chips. Walking
 * the raw array made ⌘2 land on what the strip called tab 1 after a hidden
 * pane sat earlier in the list (classic after-⌘W-shift offset).
 */
function shownPanesInGroup(group: { panes: readonly string[] }): string[] {
  const hidden = $hiddenTreePanes.get()
  const registered = registry.getArea('panes')
  const paneFor = (id: string) => registered.find(c => c.id === id)

  return group.panes.filter(id => {
    const pane = paneFor(id)

    if (!pane) {
      return false
    }

    if (hidden.has(id)) {
      return false
    }

    // Match TreeGroup's paneShown for the narrow breakpoint — collapsible
    // panes drop out of the strip when the viewport collapses them.
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.(SIDEBAR_COLLAPSE_MEDIA_QUERY).matches &&
      Boolean((pane.data as { collapsible?: boolean } | undefined)?.collapsible)
    ) {
      return false
    }

    return true
  })
}
/** The layout's root ROW — the split that contains main + the side columns.
 *  Usually the root itself (Default, Focus); in a column-root layout (Terminal
 *  deck, Quad) it's the row child that holds sessions/workspace/files. Returns
 *  null when the tree has no row split with side-eligible panes. */
export function rootRow(): SplitNode | null {
  const tree = $layoutTree.get()

  if (!tree || tree.type !== 'split') {
    return null
  }

  if (tree.orientation === 'row') {
    return tree
  }

  // Column root: find the row child that contains the main pane — that's the
  // row the side-collapse system operates on (sessions left, files right).
  const panes = registry.getArea('panes')

  const hasMain = (node: LayoutNode): boolean => {
    if (node.type === 'group') {
      return node.panes.some(
        id => (panes.find(p => p.id === id)?.data as { placement?: string } | undefined)?.placement === 'main'
      )
    }

    return node.children.some(hasMain)
  }

  return (
    (tree.children.find(child => child.type === 'split' && child.orientation === 'row' && hasMain(child)) as
      SplitNode | undefined) ?? null
  )
}

/** Which root-row side a pane currently lives in, or null when it's nested
 *  with main (dragged into the middle) — where a side collapse can't hide it.
 *  Lets side-bound closers (files/sessions) fall back to dismissal. */
export function paneRootSide(paneId: string): null | TreeSide {
  const row = rootRow()

  if (!row) {
    return null
  }

  const panes = registry.getArea('panes')
  const index = row.children.findIndex(c => allPaneIds(c).includes(paneId))

  const mainIndices = row.children.flatMap((child, i) =>
    allPaneIds(child).some(
      id =>
        id === 'workspace' ||
        (panes.find(p => p.id === id)?.data as { placement?: string } | undefined)?.placement === 'main'
    )
      ? [i]
      : []
  )

  if (index < 0 || mainIndices.length === 0) {
    return null
  }

  return index < mainIndices[0] ? 'left' : index > mainIndices[mainIndices.length - 1] ? 'right' : null
}

/** The closer-less Close: dismiss the pane (removed + remembered; reveal
 *  intent or a layout reset un-dismisses). */
export function dismissTreePane(paneId: string) {
  const tree = $layoutTree.get()

  if (tree) {
    setDismissed(paneId, true)
    rememberPaneShare(tree, paneId)
    commit(removePane(tree, paneId))
  }
}

export function closeTreePane(paneId: string) {
  const closer = paneClosers[paneId]

  if (closer) {
    closer()

    return
  }

  const panes = registry.getArea('panes')
  const source = panes.find(c => c.id === paneId)?.source

  if (source?.startsWith('plugin:')) {
    // A plugin may own several independent panes. Closing one of them must not
    // unload every contribution from that plugin (for example, closing Bot
    // Mode's Cronjobs pane must leave its Bots roster and composer middleware
    // alive). Dismiss just that pane; Layout reset remains the explicit way to
    // restore dismissed contributed panes.
    if (panes.filter(c => c.source === source).length > 1) {
      dismissTreePane(paneId)

      return
    }

    // A single-pane plugin keeps the existing symmetric behavior: Close uses
    // the same switch as Capabilities → Plugins. Its contribution unregisters but
    // the pane id stays in the tree, so re-enabling restores its exact place.
    const pluginId = source.slice('plugin:'.length)
    void setPluginEnabled(pluginId, false)
    notify({
      kind: 'info',
      title: translateNow('zones.pluginDisabled', pluginId),
      message: translateNow('zones.pluginDisabledBody')
    })

    return
  }

  dismissTreePane(paneId)
}

/**
 * POSITIONAL side collapse — the titlebar's left/right sidebar toggles (and
 * ⌘B / ⌘J). Everything on that side of the MAIN zone in the root row hides
 * together, whatever panes live there (this is what makes the buttons agree
 * with a rearranged layout; the flip derivation works the same way). An AND
 * on top of per-pane visibility: zone shown ⇔ side open ∧ some pane shown.
 */
export type TreeSide = 'left' | 'right'

export const $collapsedTreeSides = modeLayout.atom<ReadonlySet<TreeSide>>(LAYOUT_KEYS.collapsed, () => new Set(), {
  decode: raw => {
    const sides: unknown = JSON.parse(raw)

    if (!Array.isArray(sides) || !sides.every(side => side === 'left' || side === 'right')) {
      throw new Error('Invalid collapsed sides')
    }

    return new Set<TreeSide>(sides)
  },
  encode: value => JSON.stringify([...value])
})
const hasPersistedSides = modeLayout.has(LAYOUT_KEYS.collapsed)

// Side visibility is DERIVED from an app store (the binding owns persistence
// + button state). Reveals un-collapse the column directly instead of writing
// back through the setter — the right side's store IS the file tree's toggle,
// so a neighbour's reveal must not press it. Layout reset still reopens every
// side through its setter, because there the toggles SHOULD move.
const sideOpeners: Partial<Record<TreeSide, (open: boolean) => void>> = {}
const sideVisibility: Partial<Record<TreeSide, () => boolean>> = {}

modeLayout.onRestore(() => {
  if (!modeLayout.has(LAYOUT_KEYS.collapsed)) {
    $collapsedTreeSides.set(
      new Set((Object.keys(sideVisibility) as TreeSide[]).filter(side => !sideVisibility[side]?.()))
    )
  }
})

export function setTreeSideCollapsed(side: TreeSide, collapsed: boolean) {
  const next = toggledSet($collapsedTreeSides.get(), side, collapsed)

  if (next) {
    $collapsedTreeSides.set(next)
  }

  // Opening a side is an intent to SEE it — heal any pane of that side that a
  // stale dismissal record removed from the tree, so ⌘B/⌘J can never press on
  // nothing. Closing chrome panes is NEVER permanent (main parity).
  if (!collapsed && !modeLayout.restoring) {
    restoreDismissedSidePanes(side)
  }
}

/**
 * Un-dismiss + re-adopt every registered pane whose placement maps to `side`
 * (the same semantic mapping as `rootChildSide`: 'left' panes ⇔ ⌘B, everything
 * else non-main ⇔ ⌘J). Dismissal records for core chrome panes only exist as
 * legacy state (they all register closers now), but they must not strand the
 * pane where only a layout reset can recover it.
 */
function restoreDismissedSidePanes(side: TreeSide) {
  const dismissed = $dismissedPanes.get()

  if (dismissed.size === 0) {
    return
  }

  let changed = false

  for (const pane of registry.getArea('panes')) {
    if (!dismissed.has(pane.id)) {
      continue
    }

    const placement = (pane.data as { placement?: string } | undefined)?.placement
    const paneSide = placement === 'left' ? 'left' : placement === 'main' ? null : 'right'

    if (paneSide === side) {
      setDismissed(pane.id, false)
      changed = true
    }
  }

  if (changed) {
    adoptContributedPanes()
  }
}
/** The physical column's chrome toggle; main columns never side-collapse. */
export function treeSideOfPane(paneId: string): TreeSide | null {
  return paneRootSide(paneId)
}

/**
 * App intent "show pane X" (a preview target landed, ⌘G opened review, …):
 * open its side, unhide it, and bring it to the front of its group.
 */
export function revealTreePane(paneId: string) {
  // Reveal beats a Close: un-dismiss and let adoption put the pane back.
  if ($dismissedPanes.get().has(paneId)) {
    setDismissed(paneId, false)
  }

  // A layout replacement can omit a still-registered pane without dismissing
  // it. Reconcile that saved contribution before claiming to reveal it.
  const currentTree = $layoutTree.get()

  if (currentTree && !findGroupOfPane(currentTree, paneId)) {
    adoptContributedPanes()
  }

  // Reveal beats a hide too: clear the persisted hide-only record, or the
  // pane pops back hidden on the next launch even though it's on screen now.
  if ($hiddenStripTabs.get().has(paneId)) {
    $hiddenStripTabs.set(toggledSet($hiddenStripTabs.get(), paneId, false) ?? $hiddenStripTabs.get())
  }

  const side = treeSideOfPane(paneId)

  if (side && $collapsedTreeSides.get().has(side)) {
    // Un-collapse the COLUMN, never the side's bound store: on the right that
    // store is ⌘J / $fileBrowserOpen, i.e. the file tree's own toggle. Routing
    // a reveal through it dragged the tree open behind every neighbour that
    // shares the column — open the diff (⌘G) and the file tree appeared too.
    // The tree opens only when the user opens it.
    setTreeSideCollapsed(side, false)
  }

  const hiddenNow = $hiddenTreePanes.get()

  if (hiddenNow.has(paneId)) {
    setTreePaneHidden(paneId, false)
    // Reactive unhide preserves a visible sibling. Explicit reveal must also
    // front this pane and restore its group below.
  }

  const tree = $layoutTree.get()
  const group = tree ? findGroupOfPane(tree, paneId) : null

  if (tree && group) {
    // A minimized zone must be restored — "reveal" means show the pane, not
    // just front its tab behind a collapsed rail. Without this, a tool panel
    // (terminal/logs) in a shared zone stays minimized after its toggle opens
    // it: setPaneCollapsed's shared-zone branch calls revealTreePane instead
    // of setTreeGroupMinimized, so the zone never un-minimizes and the
    // pane appears to "close but not open" on ctrl-` / tab click.
    let next = tree

    if (group.minimized) {
      next = setGroupMinimized(next, group.id, false)
    }

    if (group.active !== paneId) {
      next = setActivePaneOp(next, group.id, paneId)
    }

    if (next !== tree) {
      commit(next)
    }
  }
}

/**
 * Narrow viewport (the app's sidebar-collapse breakpoint): panes whose
 * contribution declares `collapsible: true` leave the grid and become
 * edge overlays (see NarrowOverlays in renderer.tsx).
 */
// Optional-chained + `typeof window` guarded like every other matchMedia call
// site: this module is imported by non-DOM code paths (session actions) whose
// test env has no `window`/`matchMedia` — an unguarded call throws at load.
const narrowQuery = typeof window !== 'undefined' ? window.matchMedia?.(SIDEBAR_COLLAPSE_MEDIA_QUERY) : undefined

export const $narrowViewport = atom(Boolean(narrowQuery?.matches))

narrowQuery?.addEventListener('change', event => $narrowViewport.set(event.matches))
export interface DropHint {
  kind: 'group'
  /** The zone a drop will land in (ClosestCenter among `groupIds`). */
  groupId?: string
  /** Full highlighted set (multi-zone when Shift extends the range). */
  groupIds?: string[]
  pos?: DropPosition
  /** Hovering the target's TAB STRIP: the drop stacks at a specific slot —
   *  before this pane id, or at the end (`before: null`). The strip renders
   *  the insertion divider; the zone sheet stands down. */
  stack?: { before: null | string }
}
/**
 * LIVE pane adoption — a `panes` contribution that isn't in the tree yet
 * (a plugin registered after boot, incl. runtime-loaded ones) joins the
 * tree via the SAME primitive a human drag/drop commits with
 * (`insertAtGroup`: anchor group + side). The pane's data supplies the
 * gesture:
 *
 *  - `dock: { pane, pos }` — "drop me on that edge of that pane". Any pane,
 *    any side, exactly what the drop chips do.
 *  - otherwise the semantic `placement` role infers the anchor: stack with
 *    a settled pane of the same placement, main zone as last resort.
 *
 * Happens once per pane lifetime (the committed tree remembers it across
 * boots), so user rearrangement wins from then on and plugin reloads keep
 * the pane where the user left it.
 */
interface PaneDockHint {
  pane: string
  pos: DropPosition
  /** Center docks: stack BEFORE this pane id (the strip divider's slot). */
  before?: null | string
  /** Enforced dock invariant: the pane is re-homed onto this hint's anchor
   *  on EVERY boot when it isn't already in the declared relationship —
   *  no one-time token, and user placement does not exempt it. Once per
   *  adoption lifetime (per boot), so an intra-session drag sticks until the
   *  next boot. See `enforceDockedPanes`. */
  enforce?: boolean
}

// The retired one-time dock-heal ledger (`heal: '<token>'` hints). Its guards
// (token burned even when the heal was skipped; $userPlacedPanes exempt) left
// exactly the users who had fought the old stacked layout stuck with it —
// enforced docks (`enforce: true`) replaced it. Drop the stale key.
writeKey('hermes.desktop.paneDockHeals.v1', null)

// Panes already enforced THIS boot: the invariant re-asserts at boot, not
// against a live user — a mid-session drag out of the anchor strip sticks
// until the next launch, so there is never a tug-of-war.
const enforcedDocksThisBoot = new Set<string>()
/**
 * A `panes` contribution whose dock hint carries `enforce: true` is re-homed
 * onto the hint's anchor at every boot's first adoption pass when it isn't
 * already docked there. Unlike the retired one-time heal, nothing
 * exempts the pane — not a burned token, not $userPlacedPanes — because the
 * hint is the owner's standing invariant about where the pane lives
 * (Bot Mode's Bots pane IS the SESSIONS | BOTS tab strip), not a one-shot
 * migration. Center hints consolidate panes into their anchor's tab strip;
 * edge hints restore the declared split beside their anchor.
 *
 * Silent like adoption — the anchor zone keeps its active tab. The center
 * insert pins the zone's header shown, which is the point: the strip is how
 * the user finds the tab.
 */
function enforceDockedPanes(
  tree: LayoutNode,
  dataOf: (paneId: string) => { dock?: PaneDockHint; placement?: string } | undefined
): LayoutNode {
  let next = tree

  for (const pane of registry.getArea('panes')) {
    const dock = dataOf(pane.id)?.dock

    if (!dock?.enforce || !allPaneIds(next).includes(pane.id)) {
      continue
    }

    if (enforcedDocksThisBoot.has(pane.id)) {
      continue
    }

    enforcedDocksThisBoot.add(pane.id)

    const from = findGroupOfPane(next, pane.id)
    const anchor = findGroupOfPane(next, dock.pane)

    if (!from || !anchor) {
      continue
    }

    if (dock.pos === 'center' && from.id === anchor.id) {
      // Already stacked with its anchor, and nothing to repair: the trees that
      // produced the "my ui only shows bots now... cant find the sessions"
      // regression carried an accidental `headerHidden: true`, which the load
      // migration now drops outright. A surviving `never` here is deliberate
      // and recoverable from the toggle command, so boot does not overrule it.
      continue
    }

    if (dock.pos !== 'center') {
      const moved = movePaneOp(next, pane.id, {
        groupId: anchor.id,
        pos: dock.pos,
        before: dock.before
      })

      if (moved !== next) {
        next = moved
      }

      continue
    }

    const without = removePane(next, pane.id)
    const target = without ? findGroupOfPane(without, dock.pane)?.id : undefined

    if (!without || !target) {
      continue
    }

    next = insertAtGroup(without, target, pane.id, 'center', dock.before, false) ?? next
  }

  return next
}

export function adoptContributedPanes(): void {
  const tree = $layoutTree.get()

  if (!tree) {
    return
  }

  const panes = registry.getArea('panes')

  const dataOf = (paneId: string) =>
    panes.find(c => c.id === paneId)?.data as
      { defaultCollapsed?: boolean; dock?: PaneDockHint; placement?: string } | undefined

  const placementOf = (paneId: string) => dataOf(paneId)?.placement
  const mainId = panes.find(c => placementOf(c.id) === 'main')?.id
  const inTree = new Set(allPaneIds(tree))
  const dismissed = $dismissedPanes.get()

  // Enforced dock invariants run FIRST: they re-home panes that are ALREADY
  // in the tree, so the missing-pane adoption below never sees them.
  const healed = enforceDockedPanes(tree, dataOf)

  // `placement: 'floating'` opts OUT of the tree entirely — those panes render
  // as fixed cards above it (renderer/floating-panes.tsx). Adopting one would
  // turn it into a track that steals width from a zone, which is the whole
  // thing floating exists to avoid.
  const missing = panes.filter(
    c =>
      !inTree.has(c.id) && !dismissed.has(c.id) && !isTreePaneParked(c.id) && placementOf(c.id) !== FLOATING_PLACEMENT
  )

  if (missing.length === 0) {
    if (healed !== tree) {
      commit(healed)
    }

    return
  }

  let next = healed

  for (const pane of anchorsFirst(missing, id => dataOf(id)?.dock?.pane)) {
    const dock = dataOf(pane.id)?.dock
    const placement = placementOf(pane.id) ?? 'right'

    const anchor =
      (dock && allPaneIds(next).includes(dock.pane) ? dock.pane : undefined) ??
      allPaneIds(next).find(id => id !== pane.id && placementOf(id) === placement) ??
      mainId

    const target = findGroupOfPane(next, anchor ?? '')?.id

    if (target) {
      // Silent adoption: don't front over the zone's active tab — a reveal
      // does. An edge dock re-takes the share the pane held when it closed —
      // but only against the seam partner it was recorded with (#108679).
      //
      // Nothing writes the strip choice afterwards. This used to read the
      // host's hidden flag before the insert and stamp it back on after, purely
      // to undo the pin `insertAtGroup` applied; with the pin gone the zone's
      // own preference simply survives, and the adopted pane arrives with a
      // chip whenever auto says the zone has more than one.
      next =
        insertAtGroup(
          next,
          target,
          pane.id,
          dock?.pos ?? 'center',
          dock?.before,
          false,
          recalledEdgeWeights(pane.id, anchor)
        ) ?? next
    }
  }

  if (next !== tree) {
    commit(next)
  }

  // After the commit, so the zone exists to minimize. `defaultCollapsed` is the
  // pane's arrival state, not a standing invariant: it runs on the adoption
  // that put the pane in the tree, and a pane already in the tree is never
  // re-adopted — so a user's expand persists with the layout and is never
  // overruled on a later boot.
  for (const pane of missing) {
    if (dataOf(pane.id)?.defaultCollapsed) {
      setPaneCollapsed(pane.id, true)
    }
  }
}

function commit(next: LayoutNode | null) {
  if (!next) {
    return
  }

  $layoutTree.set(next)
  persist(next)
}

// ---------------------------------------------------------------------------
// USER-PLACED panes — "their spot wins". A pane the user has explicitly
// dragged (zone move / span / zone-menu split) keeps that placement; auto-
// docking (dockPaneBeside) only steers panes the user hasn't touched.
// Presets and resets hand placement back to the app.
// ---------------------------------------------------------------------------

export const $userPlacedPanes = modeLayout.atom<ReadonlySet<string>>(LAYOUT_KEYS.placed, () => new Set(), paneSetCodec)

function markPaneUserPlaced(paneId: string) {
  const next = toggledSet($userPlacedPanes.get(), paneId, true)

  if (next) {
    $userPlacedPanes.set(next)
  }
}
export function moveTreePane(paneId: string, target: { groupId: string; pos: DropPosition; before?: null | string }) {
  const tree = $layoutTree.get()

  if (!tree) {
    return
  }

  const next = movePaneOp(tree, paneId, target)

  // movePane returns the SAME root for no-op drops ("stays here") — only a
  // real move customizes the preset or pins the pane as user-placed.
  if (next !== tree) {
    commit(next)
    markActivePreset('custom')
    markPaneUserPlaced(paneId)
  }
}

export function activateTreePane(groupId: string, paneId: string) {
  const tree = $layoutTree.get()

  if (tree) {
    commit(setActivePaneOp(tree, groupId, paneId))
  }
}
export function setTreeGroupMinimized(groupId: string, minimized: boolean) {
  const tree = $layoutTree.get()

  if (tree) {
    commit(setGroupMinimized(tree, groupId, minimized))
  }
}

/** The group hosting `paneId`, or null. */
function paneGroup(paneId: string) {
  const tree = $layoutTree.get()

  return tree ? findGroupOfPane(tree, paneId) : null
}

/** Who takes the active slot when `paneId` steps out of the front of a SHARED
 *  zone that also hosts the uncloseable (workspace) pane: the workspace —
 *  New Session semantics — never an arbitrary adjacent sibling.
 *  [workspace, files, review, terminal] with the terminal active must land on
 *  workspace, not on review via `panes[at - 1]`, which stranded the user on a
 *  tool pane. Null when the zone has no uncloseable pane (a pure tool
 *  zone keeps its own rule). Shared by collapse (toggle) and Close (tab ✕). */
function chatZoneHandoff(group: { panes: string[] }, paneId: string): null | string {
  const anchor = group.panes.find(isUncloseablePane)

  if (!anchor) {
    return null
  }

  if (anchor !== paneId) {
    return anchor
  }

  // Defensive: the uncloseable pane itself (never bound to a tool toggle
  // store) — fall back to the sibling.
  const at = group.panes.indexOf(paneId)

  return group.panes[at - 1] ?? group.panes[at + 1] ?? null
}

/** Collapse/restore a pane's ZONE to a minimized rail — its tab stays visible.
 *  Store-driven (one-way): a tool panel's $open store mirrors here via
 *  bindPaneCollapse, so a toggle collapses rather than hides. */
export function setPaneCollapsed(paneId: string, collapsed: boolean) {
  const group = paneGroup(paneId)

  if (!group) {
    return
  }

  // SHARED zone (terminal + logs, or a tool panel stacked with the workspace):
  // one minimized flag but per-pane toggle stores — so "collapsed" is the
  // ZONE's. Open → reveal + front; close acts ONLY for the on-screen tab. An
  // inactive toggle folding its visible sibling is what re-collapsed the zone
  // on every boot (broke collapse persistence).
  if (group.panes.length > 1) {
    if (collapsed && group.active === paneId) {
      // Workspace can't minimize (strands the app) → hand it the active slot.
      const handoff = chatZoneHandoff(group, paneId)

      if (handoff) {
        activateTreePane(group.id, handoff)
      } else {
        setTreeGroupMinimized(group.id, true) // pure tool zone folds as a unit
      }
    } else if (!collapsed) {
      revealTreePane(paneId)
    }

    return
  }

  if (Boolean(group.minimized) !== collapsed) {
    setTreeGroupMinimized(group.id, collapsed)

    if (!collapsed) {
      revealTreePane(paneId)
    }
  }
}
/** Is a pane actually ON SCREEN? In the tree, not dismissed, not chrome
 *  hidden, its zone un-minimized, and holding its stack's active slot.
 *  True for every pane class — tool panels and hide-style panes alike. */
export function isPaneVisible(paneId: string): boolean {
  if ($dismissedPanes.get().has(paneId) || $hiddenTreePanes.get().has(paneId)) {
    return false
  }

  const group = paneGroup(paneId)

  return Boolean(group && !group.minimized && group.active === paneId)
}

const paneVisibleCache = new Map<string, ReadableAtom<boolean>>()
/**
 * The zone `view.toggleTabStrip` and its ⌘K row act on: the first of hovered /
 * focused / workspace that renders panes at all. Deliberately the widest
 * eligibility of any tab verb — the whole point of the command is to reach a
 * zone showing no chrome, so it must not require the chrome it restores.
 */
const tabStripTargetGroup = () => tabTargetGroup(candidate => shownPanesInGroup(candidate).length > 0)
export function resetLayoutTree() {
  persist(null)
  clearAllPaneSizeOverrides()
  // Reset restores EVERYTHING — closed panes included — and hands pane
  // placement back to the app (user-placed pins cleared).
  $dismissedPanes.set(new Set())
  $userPlacedPanes.set(new Set())

  // Hide-only chrome tabs (sessions / Bots) come back too — clear their
  // persisted hides through the setter so $hiddenTreePanes agrees.
  for (const paneId of [...$hiddenStripTabs.get()]) {
    setStripTabHidden(paneId, false)
  }

  $layoutTree.set(defaultTrees[modeLayout.mode])
  markActivePreset(modeLayout.mode === 'simple' ? 'sidebar-left' : 'default')
  // Owners PRE-PLACE their panes into the fresh default (session tiles stack
  // into main as tabs) FIRST, so generic adoption sees them already in-tree
  // and never scatters them to their old edges.
  resetHandlers.forEach(fn => fn())
  // Everything still missing (plugin panes) adopts by placement.
  adoptContributedPanes()

  // "Restore everything" includes collapsed SIDES: reopen every bound side
  // (through its store, so $sidebarOpen / the toggles stay truthful). Without
  // this a sidebar hidden before the reset silently survives it, flipping the
  // next ⌘B into a SHOW — so hiding never appears to persist.
  for (const side of Object.keys(sideOpeners) as TreeSide[]) {
    sideOpeners[side]?.(true)
  }
}

// Dev hook for automation.
if ((import.meta.env.DEV || import.meta.env.VITE_PERF_PROBE === '1') && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__HERMES_LAYOUT_TREE__ = {
    close: closeTreePane,
    dismissed: () => $dismissedPanes.get(),
    get: () => $layoutTree.get(),
    move: moveTreePane,
    registry,
    reset: resetLayoutTree,
    reveal: revealTreePane
  }
}
