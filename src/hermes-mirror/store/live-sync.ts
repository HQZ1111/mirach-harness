import { atom } from 'nanostores'

// Event-driven "backend data changed" signals — the workspace-events twin for
// gateway-side state. The change watcher in tui_gateway broadcasts
// `pet.changed` / `cron.changed` / `sessions.changed` when its on-disk
// signatures move (see server._broadcast_watched_changes), the gateway-event
// lifecycle handler routes them here, and the surfaces that used to poll (cron
// sidebar/page, messaging lists, pet sprite, live session statuses) subscribe
// to these ticks and refresh — so they move exactly when the backend acts and
// stay idle otherwise.
//
// `$changeEventsAvailable` is the compat gate: gateway.ready advertises
// `change_events: true` on backends that broadcast. Consumers keep their old
// polls as SLOW backstops when it's true and at the legacy cadence when it's
// false (an older backend), so nothing goes dark mid-upgrade.

export const $changeEventsAvailable = atom(false)

export const $cronChangeTick = atom(0)

/** `pet.info.meta`-shaped payload carried on `pet.changed` — lets the pet skip
 *  the heavy sprite refetch when the broadcast already says enabled=false. */
export interface PetChangeMeta {
  enabled: boolean
  slug?: string
  displayName?: string
  scale?: number
  spritesheetRevision?: string
}

/** Monotonic clock for "how fresh is this backend boot?" — bumped on every
 *  `setup.ready` from the active source and on every gateway switch/wipe, so
 *  onboarding can tell a round that answered inside the boot window (secrets
 *  may still be hydrating; a `runtime_check` ok:false is not yet evidence)
 *  from a steady-state one. Kept here, beside the tick, so both come from the
 *  same lifecycle seam. */
export const $gatewayBootGeneration = atom(0)
