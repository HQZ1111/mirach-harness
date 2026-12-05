import { randomUuid } from '@hermes/shared'
import { atom } from 'nanostores'

import {
  type ComposerAttachment,
  revokeAttachmentPreviewUrls,
} from './composer'
import { connectionWire } from './connection-wire'
import { $connection } from './session'
import { knownOwnerForSession } from './session-states'

/** The owner's connection admits queued input, attachments and rewinds when it negotiated the
 *  canonical session wire, local or remote; a legacy peer's queue stays in the renderer. */
export function serverOwnsComposerQueue(sessionId: string | null | undefined): boolean {
  const owner = knownOwnerForSession(sessionId)
  const route = owner && typeof owner === 'object' ? owner : null
  const connection = $connection.get()
  const wire = connectionWire(route ?? connection)

  if (wire) { return wire === 'canonical' }

  // Before the owner's socket is ready: a local owner is a native dial, and so is a window whose
  // own socket carries the native-dial marker.
  if (route?.mode === 'local') { return true }

  if (route && route.connectionId !== connection?.connectionId) { return false }

  return Boolean(connection?.wsUrl && new URL(connection.wsUrl).searchParams.has('native_dial'))
}

export interface RemoveQueuedPromptOptions {
  /**
   * When true, leave blob: preview URLs alive because submit/optimistic now
   * owns the snapshot (drain handoff). Default false = entry discarded.
   */
  retainPreviewUrls?: boolean
}

export interface QueuedPromptEntry {
  id: string
  serverStatus?: string
  /** The queued-row verbs the owner serves for a server row (`steer`, `replace`); none from an
   *  owner that predates them. Projected from the pending snapshot, never set locally. */
  serverControls?: string[]
  text: string
  /** What the queue panel and the sent bubble show, when it differs from the
   *  text the agent receives. A queued `/skill` invocation carries the whole
   *  expanded skill body as `text` — the UI shows the invocation instead.
   *  A queued `@terminal:` chip keeps the chip form here (and in `text`); the
   *  fenced selection payload lives only in the runtime map. */
  displayText?: string
  /** A hidden note (a setup line for the model) parked while the turn ran. The panel
   *  shows a neutral label and the drain submits it hidden again. */
  displayKind?: 'hidden'
  /** Consecutive auto-drain attempts that rejected this entry, persisted with
   *  the queue so a restart does not replay the whole retry ladder (and its
   *  exhaustion notice) for a session that is just as dead as before (#98015).
   *  A user gesture — manual send, redirect, queueing a fresh prompt — clears
   *  it, exactly like the composer's in-process counter. */
  drainFailures?: number
  /** The submission id a local entry drains under once its words or attachments were edited (else
   *  `id`). The first drain may already be admitted with its ack lost: under that id the edit would
   *  read as the original's retry and settle as delivered without ever running. */
  submissionId?: string
  attachments: ComposerAttachment[]
  queuedAt: number
}

/** The `submission_id` a queued entry is sent (and matched against the owner's admissions) under. */
export const queuedSubmissionId = (entry: Pick<QueuedPromptEntry, 'id' | 'submissionId'>): string =>
  entry.submissionId ?? entry.id

export interface EnqueueQueuedPromptPayload {
  /** Stable id to reuse (a canonical submission id), else one is minted. */
  id?: string
  text: string
  attachments: ComposerAttachment[]
  displayText?: string
  displayKind?: 'hidden'
  /** Fenced `@terminal` transport. Runtime-only; never written to localStorage. */
  frozenTransport?: string
}

export type ResolvedQueuedPromptTransport =
  { ok: true; transportText: string; displayText?: string } | { ok: false; reason: 'missing-terminal-payload' }

/**
 * Frozen terminal transport for queued entries, keyed by stable `queuedPromptId`.
 * Memory-only on purpose: persisting selection CONTENTS in
 * `hermes.desktop.composerQueue.v1` would survive renderer restart as stale
 * secrets-adjacent terminal output, and label reuse after reload cannot
 * reconstruct the original pane (#77078).
 */
const frozenQueuedTransportById = new Map<string, string>()





const dropFrozenTransportsRemovedFrom = (previous: QueuedPromptEntry[], next: QueuedPromptEntry[]) => {
  const nextIds = new Set(next.map(entry => entry.id))

  for (const entry of previous) {
    if (!nextIds.has(entry.id)) {
      frozenQueuedTransportById.delete(entry.id)
    }
  }
}

const toPersistedEntry = (entry: QueuedPromptEntry): QueuedPromptEntry => {
  const frozen = frozenQueuedTransportById.get(entry.id)?.trim()

  if (!frozen) {
    return entry
  }

  // Never write fenced selection CONTENTS into localStorage. Prefer the chip
  // form already on the entry; if `text` accidentally holds transport, swap it.
  const persisted: QueuedPromptEntry = { ...entry }

  if (persisted.text === frozen) {
    persisted.text = persisted.displayText ?? ''
  }

  if (persisted.displayText === frozen) {
    delete persisted.displayText
  }

  return persisted
}
type QueueState = Record<string, QueuedPromptEntry[]>

const STORAGE_KEY = 'hermes.desktop.composerQueue.v1'

const load = (): QueueState => {
  if (typeof window === 'undefined') {
    return {}
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null

    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as QueueState) : {}
  } catch {
    return {}
  }
}

// Cleared when a save throws (quota, unavailable storage): storage then lags
// the atom, so mutations build on the atom instead and the queue keeps working
// in-memory for this window.
let storageCurrent = typeof window !== 'undefined'

const persistableState = (state: QueueState): QueueState => {
  const out: QueueState = {}

  for (const [sid, queue] of Object.entries(state)) {
    out[sid] = queue.map(toPersistedEntry)
  }

  return out
}

const save = (state: QueueState) => {
  if (typeof window === 'undefined') {
    return
  }

  try {
    if (Object.keys(state).length === 0) {
      window.localStorage.removeItem(STORAGE_KEY)
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistableState(state)))
    }

    storageCurrent = true
  } catch {
    storageCurrent = false
  }
}

export const $queuedPromptsBySession = atom<QueueState>(load())
/**
 * Sessions whose queue the user explicitly halted (Stop button / Esc). A parked
 * queue is skipped by both auto-drain paths until the user acts on it again —
 * resume, send-now, a manual drain, queueing a fresh prompt, or emptying the
 * queue all unpark. Deliberately in-memory only: a fresh app process starts
 * unparked, so restored-entry semantics stay a separate concern.
 */
const $parkedQueueSessions = atom<Record<string, true>>({})

const setParked = (sid: string, parked: boolean) => {
  const current = $parkedQueueSessions.get()

  if (Boolean(current[sid]) === parked) {
    return
  }

  const next = { ...current }

  if (parked) {
    next[sid] = true
  } else {
    delete next[sid]
  }

  $parkedQueueSessions.set(next)
}

const current = (): QueueState => (storageCurrent ? load() : $queuedPromptsBySession.get())

// Apply `op` to the LIVE persisted queue, not to one derived from the in-memory
// atom: another window may have written since our last storage event, into any
// session including this one, and saving our stale snapshot would drop its
// entries (#46732). `op` returns the next queue, or null for no change.
const mutateSession = (sid: string, op: (queue: QueuedPromptEntry[]) => null | QueuedPromptEntry[]): boolean => {
  const live = current()
  const previous = live[sid] ?? []
  const queue = op(previous)

  if (!queue) {
    return false
  }

  dropFrozenTransportsRemovedFrom(previous, queue)

  const next: QueueState = { ...live }

  if (queue.length === 0) {
    delete next[sid]
  } else {
    next[sid] = queue
  }

  $queuedPromptsBySession.set(next)
  save(next)

  if (queue.length === 0) {
    // An empty queue has nothing to hold back — drop the park so it can't
    // linger as stale state and silently gate entries queued much later.
    setParked(sid, false)
  }

  return true
}

/** Replace one session's queue wholesale (canonical receipt reconciliation),
 *  through the same live-merge path as every other mutation. */
export const writeSessionQueue = (sid: string, queue: QueuedPromptEntry[]): boolean =>
  mutateSession(sid, () => queue)

if (typeof window !== 'undefined') {
  // Cross-window sync (#46732): every desktop window boots the queue atom from
  // the same localStorage key. The `storage` event fires in every window EXCEPT
  // the writer, so there is no self-echo to guard — adopting the fresh map here
  // keeps the other windows' entries from vanishing (their writes clobbered
  // ours) or resurrecting (our stale snapshot re-queued what they drained).
  // `event.key === null` is the full-clear signal (localStorage.clear()).
  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== STORAGE_KEY) {
      return
    }

    $queuedPromptsBySession.set(load())
  })
}

const sidOf = (key: string | null | undefined): null | string => {
  const trimmed = key?.trim()

  return trimmed ? trimmed : null
}

const queueFor = (sid: string) => $queuedPromptsBySession.get()[sid] ?? []

const nextId = () => `queued-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const cloneAttachments = (attachments: ComposerAttachment[]) => attachments.map(a => ({ ...a }))

const attachmentKeys = (attachments: ComposerAttachment[]) => JSON.stringify(attachments.map(a => a.id))

// An edited local entry is a new message: it drains under a fresh submission id (see `submissionId`).
// The frozen `@terminal` transport is part of what is sent: a new selection behind the same chip text
// changes the payload, so under the old id it would read as the original's retry and be dropped.
const editedSubmission = (
  entry: QueuedPromptEntry,
  text: string,
  attachments: ComposerAttachment[],
  previousTransport: string | undefined
) =>
  !entry.serverStatus &&
  (entry.text !== text ||
    attachmentKeys(entry.attachments) !== attachmentKeys(attachments) ||
    (previousTransport?.trim() ?? '') !== (frozenQueuedTransportById.get(entry.id)?.trim() ?? ''))
    ? { submissionId: randomUuid() }
    : {}

export const getQueuedPrompts = (key: string | null | undefined): QueuedPromptEntry[] => {
  const sid = sidOf(key)

  return sid ? queueFor(sid) : []
}









export const clearQueuedPrompts = (key: string | null | undefined) => {
  const sid = sidOf(key)

  if (!sid) {
    return
  }

  mutateSession(sid, queue => {
    for (const entry of queue) {
      revokeAttachmentPreviewUrls(entry.attachments)
    }

    return []
  })
}



/** Inputs to {@link shouldAutoDrain}. */
export interface AutoDrainInput {
  isBusy: boolean
  /** The user explicitly halted this session's queue (Stop / Esc). */
  parked?: boolean
  queueLength: number
}

