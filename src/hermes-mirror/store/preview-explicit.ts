/**
 * An explicit preview open (tool or user `openPreview`) must survive a later
 * `follow()` from a zone the user was already in. `follow()` copies that
 * zone's tab into `$rightRailActiveTabId`; when the opened pane lives in a
 * different group, that copy is the desync `read_preview` used to report.
 *
 * A focus change after the open is a new look, so follow may sync then.
 * Hover is not tracked here — the reader treats the pointer as a live look.
 */

import { findGroupOfPane } from '@/hermes-mirror/components/pane-shell/tree/model'
import { $activeTreeGroup } from '@/hermes-mirror/components/pane-shell/tree/store'
import type { RightRailTabId } from '@/hermes-mirror/store/layout'
type ExplicitOpen = {
  tabId: RightRailTabId
  /** `$activeTreeGroup` when the open happened. Unchanged means follow is
   *  still the pre-open zone, not a zone the user moved to afterwards. */
  activeGroupAtSelect: null | string
}

let explicit: ExplicitOpen | null = null

/** Stamp a tool/user open. Call before `selectRightRailTab` so a synchronous
 *  follow from that select already sees the guard. */
export function noteExplicitPreviewOpen(tabId: RightRailTabId): void {
  explicit = { activeGroupAtSelect: $activeTreeGroup.get(), tabId }
}
