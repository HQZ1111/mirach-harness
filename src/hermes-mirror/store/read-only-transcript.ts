/**
 * Read-only stored-transcript resume — the no-owner recovery path (#94724).
 *
 * The fail-closed owner ladder is correct: a session-scoped RPC whose owner
 * nobody can name must NOT ride the ambient socket. But "fail closed" must
 * not mean "locked out of your own history": the transcripts of legacy
 * unowned rows sit fully intact in state.db, reachable over the id-only REST
 * read that needs no live-session routing at all.
 *
 * `resumeWithStoredTranscriptFallback` wraps a live `session.resume` dispatch
 * with exactly that recovery: when — and only when — the resume fails with
 * `SessionOwnerResolutionError` (owner genuinely unresolvable under registry
 * topology), it opens the stored transcript read-only instead of dead-ending.
 * Every other failure keeps its existing semantics. Rows whose owner IS
 * resolvable never take this path, and a later successful live resume (e.g.
 * after the single-match owner backfill stamps the row) clears the flag.
 *
 * A second, unrelated reason a stored transcript is read-only lives here too:
 * a cron run the scheduler no longer owns but never closed (#88443). It keeps
 * its own verdict (see `$cronRunReadOnlyVerdicts` below) so a live resume
 * cannot clear it, and `isStoredTranscriptReadOnly` reports both, so every
 * write path gets one answer.
 */
import { atom } from 'nanostores'

import type { SessionOwnerResolutionError } from './session-owner-resolution'
import { isSessionOwnerResolutionError } from './session-owner-resolution'



/**
 * Cron run write gate (#88443), one VERDICT per run session the desktop has
 * evaluated — never a permanent latch.
 *
 * A cron run is an autonomous scheduled execution. A run whose `ended_at` is
 * NULL while the scheduler no longer owns it is a ZOMBIE (watchdog kill,
 * crash, connection drop): resuming it as a desktop chat routes the user's
 * messages into a dead `source='cron'` session. A zombie's verdict is `true`
 * (read-only); a live or closed run's is `false`.
 *
 * The verdict is RE-EVALUATED whenever fresher run data arrives — every Cron
 * surface poll and, authoritatively, right before any send
 * (`refreshCronRunWriteGate`) — so a run that looked idle during a long tool
 * call, then ticked or closed, becomes writable again. It is deliberately
 * separate from the owner-recovery set above: a successful live resume of a
 * zombie must not clear it.
 */
export const $cronRunReadOnlyVerdicts = atom<ReadonlyMap<string, boolean>>(new Map())

export function recordCronRunVerdict(storedSessionId: string, readOnly: boolean): void {
  const id = storedSessionId.trim()
  const current = $cronRunReadOnlyVerdicts.get()

  if (!id || current.get(id) === readOnly) {
    return
  }

  $cronRunReadOnlyVerdicts.set(new Map(current).set(id, readOnly))
}

export function hasCronRunVerdict(storedSessionId: null | string | undefined): boolean {
  return Boolean(storedSessionId && $cronRunReadOnlyVerdicts.get().has(storedSessionId.trim()))
}
export type StoredTranscriptResumeOutcome<TResumed, TTranscript> =
  | { mode: 'live'; resumed: TResumed }
  | { error: SessionOwnerResolutionError; mode: 'read-only'; transcript: TTranscript }
