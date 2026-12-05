import type { ChatMessage } from '@/hermes-mirror/lib/chat-messages'
import { withUniqueToolCallIdsWithinMessage } from '@/hermes-mirror/lib/chat-messages'

// ── Durable transcript-tail cache (#89206 "feels instant" layer) ────────────
// The in-memory warm cache (sessionStateByRuntimeIdRef) makes same-window
// re-opens instant, but dies with the window — so every app launch, backend
// reap, or profile respawn pays a full network round-trip before ANYTHING
// paints, and on a cold multi-profile boot that round-trip sits behind a
// backend spawn. This cache persists a bounded tail of each stored session's
// transcript in localStorage: a wake paints the cached tail at ~0ms, the
// paint-first hydration completes immediately, and the REST prefetch /
// runtime resume reconcile the authoritative transcript when they land
// (the existing reconcilers already treat painted content as "previous").
//
// Scope and bounds:
//   - TAIL ONLY (last TAIL_MESSAGES), size-capped per entry; oversized
//     messages evict the entry rather than truncating a message mid-parts.
//   - LRU across MAX_ENTRIES sessions; corrupt entries self-evict.
//   - Same trust domain as state.db on the same disk — no new exposure.
//   - Keyed by stored session id (durable identity), never runtime id,
//     SCOPED by the owning {connectionId, profile} (#94828). Stored ids are
//     only unique WITHIN one profile's state.db, and localStorage survives
//     profile switches in the same window: an unscoped key let profile A's
//     tail be painted against profile B's backend, which then retried a
//     session id that does not exist there ("session not found") on every
//     wake. The scope is the REQUEST scope the resume path passes (always a
//     named profile); the in-memory twin (transcript-tail.ts) keys by the
//     resolved owner instead and the two are never cross-read. Entries
//     persisted before scoping shipped (v1,
//     bare-id keys) carry no owner and are unreachable by construction —
//     they are swept once per window so a stale tail can never paint again.

const PREFIX = 'hermes.transcript-tail.v2:'
const LEGACY_ROOT = 'hermes.transcript-tail.v1'
const INDEX_KEY = 'hermes.transcript-tail.v2-index'
/** Owning scope of an entry — same shape the REST layer threads through
 *  `getLatestSessionMessages(id, scope)` and the in-memory twin stores in
 *  each TranscriptTailState. */
export type TranscriptTailScope =
  | null
  | string
  | {
      connectionId?: null | string
      profile?: null | string
    }
let legacyPurged = false

/** One-time sweep of pre-scoping v1 entries (#94828): a bare-id key cannot
 *  be attributed to a profile, so it must never paint again. Best effort —
 *  worst case a stale entry lingers unread until quota eviction. */
function purgeLegacyV1(store: Storage): void {
  if (legacyPurged) {
    return
  }

  try {
    const doomed: string[] = []

    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index)

      if (key && key.startsWith(LEGACY_ROOT)) {
        doomed.push(key)
      }
    }

    for (const key of doomed) {
      store.removeItem(key)
    }

    // Only latch on a completed sweep: a mid-sweep throw retries on the next
    // storage() touch instead of leaving a partial purge latched for the
    // window's lifetime.
    legacyPurged = true
  } catch {
    // best effort
  }
}

function storage(): Storage | null {
  try {
    const store = window.localStorage

    purgeLegacyV1(store)

    return store
  } catch {
    return null
  }
}
function readIndex(store: Storage): string[] {
  try {
    const raw = store.getItem(INDEX_KEY)
    const parsed = raw ? JSON.parse(raw) : []

    return Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string') : []
  } catch {
    return []
  }
}

function writeIndex(store: Storage, ids: string[]): void {
  try {
    store.setItem(INDEX_KEY, JSON.stringify(ids))
  } catch {
    // Quota — drop the index; entries become orphaned and are rewritten lazily.
  }
}
/** Re-key every cached tail owned by `oldProfile` under `newProfile` (profile
 *  rename; the sessions still exist, only their owner's name changed). Entries
 *  stay unreachable under the old name by construction, so without this a
 *  rename costs a cold paint for every open chat. Local connection only. Best effort. */
export function migrateTranscriptTailsForProfile(oldProfile: string, newProfile: string): void {
  const store = storage()
  const from = oldProfile.trim() || 'default'
  const to = newProfile.trim() || 'default'

  if (!store || from === to) {
    return
  }

  const ids = readIndex(store)

  for (const [position, suffix] of ids.entries()) {
    let parsed: unknown

    try {
      parsed = JSON.parse(suffix)
    } catch {
      continue // bare-id legacy suffix: carries no owner
    }

    if (!Array.isArray(parsed) || parsed.length !== 3 || parsed[1] !== from) {
      continue
    }

    const [connectionId, , storedId] = parsed as [string, string, string]

    // Local-connection state only (same rule as migrateTilesForProfile): a same-named
    // profile on a remote connection was not renamed.
    if ((String(connectionId ?? '').trim() || 'local') !== 'local') {
      continue
    }

    const next = JSON.stringify([connectionId, to, storedId])

    try {
      const raw = store.getItem(PREFIX + suffix)

      if (raw !== null) {
        store.setItem(PREFIX + next, raw)
      }

      store.removeItem(PREFIX + suffix)
      ids[position] = next
    } catch {
      // best effort
    }
  }

  writeIndex(store, ids)
}
