import { type ChatMessage, chatMessageText, type GatewayEventPayload, textPart } from '@/lib/chat-messages'
import { normalizePersonalityValue } from '@/lib/chat-runtime'
import type { ErrorSurface } from '@/lib/error-surface'
import { isTodoToolName } from '@/lib/todos'

import type { ClientSessionState } from '../../../types'
import { noteAuthoritativeModel, noteHeldConfirmedPolicy, shouldHoldBackSessionInfoModel } from '../model-pick-ledger'

export type SessionRuntimeStatePatch = Partial<
  Pick<
    ClientSessionState,
    | 'branch'
    | 'cwd'
    | 'fast'
    | 'model'
    | 'modelRevision'
    | 'personality'
    | 'provider'
    | 'reasoningEffort'
    | 'reasoningEffortPending'
    | 'reasoningEffortWire'
    | 'revision'
    | 'serviceTier'
    | 'yolo'
  >
>

/** Model, policy and revision fields a frame older than the cached revision must not write. */
export const STALE_REVISION_PATCH_KEYS: readonly (keyof SessionRuntimeStatePatch)[] = [
  'model',
  'provider',
  'modelRevision',
  'revision',
  'reasoningEffort',
  'reasoningEffortPending',
  'reasoningEffortWire',
  'fast',
  'serviceTier'
]

/** Model and policy fields held back while an in-flight pick owns the slice; the revision still advances. */
export const HELD_MODEL_PATCH_KEYS: readonly (keyof SessionRuntimeStatePatch)[] = STALE_REVISION_PATCH_KEYS.filter(
  key => key !== 'revision'
)

export function stripPatchKeys(
  patch: SessionRuntimeStatePatch,
  keys: readonly (keyof SessionRuntimeStatePatch)[]
): void {
  for (const key of keys) {
    delete patch[key]
  }
}

/** Fence a runtime snapshot (`session.activate` / `session.resume` info) the way `session.info` is fenced:
 *  one older than the cached revision keeps out of the model, policy and revision fields, so a late
 *  snapshot can neither restore an older route nor lower the fence; one an in-flight pick holds back
 *  leaves that pick's paint alone but keeps its policy for the pick's rollback; an accepted route is
 *  recorded so a failed pick cannot roll back over it. */
export function fenceRuntimeSnapshotPatch(
  patch: SessionRuntimeStatePatch,
  known: Pick<ClientSessionState, 'model' | 'provider' | 'revision'> | undefined,
  pickKey: string
): void {
  const { model, provider, revision } = patch

  if (revision !== undefined && known?.revision !== undefined && revision < known.revision) {
    stripPatchKeys(patch, STALE_REVISION_PATCH_KEYS)
  } else if (shouldHoldBackSessionInfoModel(pickKey, { model, provider, revision })) {
    if (revision !== undefined) {
      const { fast, reasoningEffort, reasoningEffortWire, serviceTier } = patch
      noteHeldConfirmedPolicy(pickKey, revision, { fast, reasoningEffort, reasoningEffortWire, serviceTier }, patch)
    }

    stripPatchKeys(patch, HELD_MODEL_PATCH_KEYS)
  } else if (revision !== undefined && (model !== undefined || provider !== undefined)) {
    noteAuthoritativeModel(pickKey, {
      model: model ?? known?.model ?? '',
      provider: provider ?? known?.provider ?? '',
      reasoningEffortWire: patch.reasoningEffortWire,
      revision
    })
  }
}

export function sessionInfoStatePatch(payload: GatewayEventPayload | undefined): SessionRuntimeStatePatch {
  const patch: SessionRuntimeStatePatch = {}

  if (typeof payload?.model === 'string') {
    patch.model = payload.model || ''
  }

  if (typeof payload?.provider === 'string') {
    patch.provider = payload.provider || ''
  }

  if (typeof payload?.revision === 'number') {
    patch.revision = payload.revision

    if (typeof payload?.model === 'string' || typeof payload?.provider === 'string') {
      patch.modelRevision = payload.revision
    }
  }

  if (typeof payload?.cwd === 'string') {
    patch.cwd = payload.cwd
  }

  if (typeof payload?.branch === 'string') {
    patch.branch = payload.branch
  }

  if (typeof payload?.personality === 'string') {
    patch.personality = normalizePersonalityValue(payload.personality)
  }

  if (typeof payload?.reasoning_effort === 'string') {
    patch.reasoningEffort = payload.reasoning_effort
    patch.reasoningEffortPending = false
  }

  if (typeof payload?.reasoning_effort_wire === 'string') {
    patch.reasoningEffortWire = payload.reasoning_effort_wire
  }

  if (typeof payload?.service_tier === 'string') {
    patch.serviceTier = payload.service_tier
  }

  if (typeof payload?.fast === 'boolean') {
    patch.fast = payload.fast
  }

  if (typeof payload?.yolo === 'boolean') {
    patch.yolo = payload.yolo
  }

  return patch
}


const SESSION_INFO_PATCH_KEYS = [
  'branch',
  'cwd',
  'fast',
  'model',
  'personality',
  'provider',
  'reasoningEffort',
  'reasoningEffortWire',
  'serviceTier',
  'yolo'
] as const

function sessionInfoFieldsUnchanged(state: ClientSessionState, patch: SessionRuntimeStatePatch): boolean {
  for (const key of SESSION_INFO_PATCH_KEYS) {
    if (patch[key] !== undefined && patch[key] !== state[key]) {
      return false
    }
  }

  return (
    patch.reasoningEffortPending === undefined || patch.reasoningEffortPending === Boolean(state.reasoningEffortPending)
  )
}

/**
 * Minimum gap before the next assistant-text flush.
 *
 * Visible: 30->25 fps text growth, stretched to 3x the measured flush cost so a
 * heavy commit never saturates the thread.
 *
 * Hidden and no voice consumer: nothing can paint, and the assistant-ui store
 * update + React commit still run on every flush. A hidden 300-word reply
 * measured ~2.3 s of renderer script with only layouts removed; batching at the
 * 4/s ceiling cuts the commits ~6x. Voice output (read-aloud, hands-free
 * conversation, dictation) deliberately keeps the responsive floor — its
 * consumers read the transcript on a timer, not from the screen.
 */

// How long an optimistically armed turn (busy/awaitingResponse set at submit /
// restore / edit, before the backend confirms it live) may hold off a
// session.info running=false heartbeat. Within this window a running=false is
// treated as a PRE-START report — the submit round trip hasn't finished, so
// settling on it would drop the spinner and reopen the send guard mid-flight.
// Past it, the gateway's running=false is authoritative: the turn never went
// live (rewind refused after the arm, gateway bounce, dropped submit response,
// missed terminal error event) and holding busy any longer latches the
// composer shut until app restart (#86795 — every send gets queued behind a
// turn that does not exist, and the queue drain waits on busy→false forever).
// Generous vs. the real pre-start gap: the busy-retry deadline is 6s and the
// backend flips running=true on accept, so heartbeats stop carrying false
// within a couple seconds of a healthy submit.

// Gateway/provider failures sometimes arrive as message.complete text instead
// of an explicit error event. Treat matches as inline assistant errors so they
// persist like real error events and don't get erased by hydrate fallback.
const COMPLETION_ERROR_PATTERNS = [
  /^API call failed after \d+ retries:/i,
  /^HTTP\s+\d{3}\b/i,
  /^(Provider|Gateway)\s+error:/i
]


/**
 * Replace a live safety-refused turn with the SAME greyed display row stored
 * hydration builds (toChatMessages for a `content_refused` row): the user's own
 * prompt — plus any assistant/tool rows it produced — collapse into ONE
 * non-interactive `system` row that carries the user's text and the
 * `contentRefused` marker. So an active chat shows the greyed block the instant
 * the refusal lands, not only after a reload. The live frame carries no notice
 * text, so the marker is left empty and the renderer fills the i18n fallback —
 * exactly what a stored row from an older backend does.
 */

// Anonymous progress events that carry todos but no name still belong to the
// todo stream; named todo events are obviously routed there too.

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function parseMaybeRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      return asRecord(JSON.parse(value))
    } catch {
      return {}
    }
  }

  return asRecord(value)
}

const firstString = (...candidates: unknown[]): string => {
  for (const v of candidates) {
    if (typeof v === 'string' && v) {
      return v
    }
  }

  return ''
}


