import { atom, computed, type ReadableAtom } from 'nanostores'

import { $clarifyRequest } from './clarify'
import { respondToServerRequest } from './server-requests'
import { $activeSessionId } from './session'
import { setSessionsWaitingOnCard } from './session-card-wait'
import { ambientRequestFor } from './session-gone-latch'
import { requestForOwnedSession } from './session-states'

// Blocking interactive prompts the gateway raises mid-turn. Each is a
// server→client JSON-RPC request (`tui_gateway/server_requests.py`) the Python
// side blocks on; `requestId` is that request's id and the card answers through
// `store/server-requests.ts::respondToServerRequest`. Without a renderer for
// these the channel answers -32601 and the tool fails fast.
//
// Like clarify, every prompt is parked under the runtime session id that raised
// it (not one shared slot), so a *background* session running concurrently can
// raise an approval/sudo/secret prompt and have it wait — surfaced via the
// sidebar "needs input" badge — until the user switches to that chat. The
// exported $*Request view is scoped to the active session, so a background
// prompt never hijacks the foreground.

const keyFor = (sessionId: string | null | undefined): string => sessionId ?? ''

interface KeyedPrompt {
  sessionId: string | null
}

interface PromptStore<T extends KeyedPrompt> {
  $active: ReadableAtom<null | T>
  $all: ReadableAtom<Record<string, T>>
  clear: (sessionId?: string | null, requestId?: string) => void
  reset: () => void
  set: (request: T) => void
}

// One per-session prompt kind: a map keyed by session, plus an active-session
// view for the overlays. `clear` drops one session's entry (a request-id
// mismatch is a no-op so a stale resolve can't wipe a newer prompt); with no
// session hint it drops every entry, optionally filtered by request id.
function keyedPromptStore<T extends KeyedPrompt>(): PromptStore<T> {
  const $all = atom<Record<string, T>>({})
  const idOf = (value: T): string | undefined => (value as { requestId?: string }).requestId

  return {
    // An app-level prompt (sessionId null: the Bot Screen install card) is not about any chat, so it is
    // shown in whichever chat is active rather than only while the chat that happened to be open at
    // request time stays open.
    $active: computed([$all, $activeSessionId], (all, activeId) => all[keyFor(activeId)] ?? all[keyFor(null)] ?? null),
    $all,
    reset: () => $all.set({}),
    set: request => $all.set({ ...$all.get(), [keyFor(request.sessionId)]: request }),
    clear(sessionId, requestId) {
      const all = $all.get()

      if (sessionId !== undefined) {
        const key = keyFor(sessionId)
        const current = all[key]

        if (current && !(requestId && idOf(current) !== requestId)) {
          const next = { ...all }
          delete next[key]
          $all.set(next)
        }

        return
      }

      const next = Object.fromEntries(Object.entries(all).filter(([, v]) => requestId && idOf(v) !== requestId))

      if (Object.keys(next).length !== Object.keys(all).length) {
        $all.set(next as Record<string, T>)
      }
    }
  }
}

// Approval is queue-backed on the backend (`tools/approval.py`): `requestId` is
// the QUEUE entry's id (what `approval.pending` / `approval.received` /
// `approval.respond` key on), stable across delivery paths. The live prompt
// arrives as an `approval` server request whose id is `serverRequestId`; the
// card answers that request when it is still open and falls back to the
// `approval.respond` RPC when the prompt was restored from `approval.pending`.
export interface ApprovalRequest extends KeyedPrompt {
  // false when the backend won't honor a permanent allow → hide "Always allow".
  allowPermanent?: boolean
  choices?: string[]
  command: string
  description: string
  /** What the card asks for; absent means a command (`ApprovalRequestParams.kind`). */
  kind?: ApprovalKind
  requestId?: string
  /** One short line under the folder or site. */
  risk?: string
  serverRequestId?: string
  smartDenied?: boolean
  /** The folder (`access`) or site (`network`) the card names. */
  target?: ApprovalTarget
}

// A sandbox asks for a folder (`access`) or a site (`network`) through the same
// `approval` request and answer as a command. These cards can outlive the turn
// that raised them: the sandbox, not the agent loop, waits on the answer.
export type ApprovalKind = 'command' | 'access' | 'network'
export type ApprovalAccessLevel = 'read' | 'read_write'

export interface ApprovalAccessTarget {
  access?: ApprovalAccessLevel
  path: string
}

export interface ApprovalNetworkTarget {
  host: string
  /** A display name for the site, e.g. the Hermes tool that uses it. */
  label?: string
}

export type ApprovalTarget = ApprovalAccessTarget | ApprovalNetworkTarget
// Code points that draw nothing, end the line or reorder the text around them: controls, format
// characters (zero-width, bidirectional marks, overrides and isolates), unassigned and private-use
// code points, line and paragraph separators, and the blank glyphs. A card shows them as escapes,
// as the gateway does for a command (agent/redact_approval_display.py).
const HIDDEN_CHARS = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu

function escapeHiddenChar(char: string): string {
  const code = char.codePointAt(0) ?? 0
  const hex = code.toString(16)

  return code < 0x100
    ? `\\x${hex.padStart(2, '0')}`
    : code < 0x10000
      ? `\\u${hex.padStart(4, '0')}`
      : `\\U${hex.padStart(8, '0')}`
}

/** The sender's sentence about a request, as the user reads it: trimmed, with hidden characters
 *  made visible. */
const wireText = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim().replace(HIDDEN_CHARS, escapeHiddenChar) : undefined

// A space separator other than U+0020 is drawn like a space, and U+2423 is the mark `nameText`
// puts where a space would not be seen: in a name both are shown as escapes.
const LOOKALIKE_SPACES = /(?! )[\p{Zs}\u2423]/gu

/** A folder, a site or a site's label as the user reads it: the name whole, so that two names
 *  that differ only in spacing never read the same. Nothing is trimmed; a space at either end is
 *  shown as "␣". A name of white space only is no name. */
const nameText = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim()
    ? value
        .replace(HIDDEN_CHARS, escapeHiddenChar)
        .replace(LOOKALIKE_SPACES, escapeHiddenChar)
        .replace(/^ +| +$/g, spaces => '\u2423'.repeat(spaces.length))
    : undefined
export const isCommandApproval = (request: Pick<ApprovalRequest, 'kind'>): boolean =>
  !request.kind || request.kind === 'command'

/** A folder or site request that names no folder or site. It is refused and never parked:
 *  its card would offer Allow for something the user cannot read. */
const approvalNamesNothing = (request: Pick<ApprovalRequest, 'kind' | 'target'>): boolean =>
  !isCommandApproval(request) && !request.target
export interface SudoRequest extends KeyedPrompt {
  command?: string
  requestId: string
  /** Description override so the card can say WHAT the password is for (the Bot Screen install).
   *  The reply travels as a JSON-RPC response on the socket the request arrived on, so a password
   *  typed for host A can never reach host B without any origin bookkeeping here. */
  description?: string
}

export interface SecretRequest extends KeyedPrompt {
  envVar: string
  prompt: string
  requestId: string
}

// External password-manager unlock (agent/vault_backends): `vault.unlock_prompt`
// server request, answered `{value: password}`; "" keeps the manager locked.
export interface VaultUnlockRequest extends KeyedPrompt {
  backend: string
  displayName: string
  requestId: string
}

const EMPTY_APPROVALS: ApprovalRequest[] = []
const $approvalQueues = atom<Record<string, ApprovalRequest[]>>({})

// A folder or site card marks its session as waiting for as long as it is parked. Whatever
// parks or removes a card, the set of waiting sessions follows the queues.
$approvalQueues.listen(queues => {
  setSessionsWaitingOnCard(
    Object.entries(queues)
      .filter(([sessionId, queue]) => sessionId && queue.some(request => !isCommandApproval(request)))
      .map(([sessionId]) => sessionId)
  )
})
const $approvalStackSizes = atom<Record<string, number>>({})
// A replay started before a response/reset cannot resurrect the answered card.
let approvalRevision = 0
const sessionApprovalRevisions = new Map<string, number>()

const approval = {
  $all: computed($approvalQueues, queues =>
    Object.fromEntries(Object.entries(queues).map(([key, queue]) => [key, queue[0]]))
  ),
  reset() {
    approvalRevision += 1
    sessionApprovalRevisions.clear()
    $approvalStackSizes.set({})
    $approvalQueues.set({})
  },
  set(request: ApprovalRequest) {
    if (approvalNamesNothing(request)) {
      return
    }

    const key = keyFor(request.sessionId)
    const queues = $approvalQueues.get()
    const queue = queues[key] ?? EMPTY_APPROVALS
    const index = queue.findIndex(item => item.requestId === request.requestId)
    const next = [...queue]

    if (index < 0) {
      const sizes = $approvalStackSizes.get()
      $approvalStackSizes.set({ ...sizes, [key]: (sizes[key] ?? 0) + 1 })
      next.push(request)
    } else {
      next[index] = request
    }

    $approvalQueues.set({ ...queues, [key]: next })
  },
  // Drops `requestId` (or every approval) from the session's queue; `drop`
  // picks the entries instead when given.
  clear(sessionId?: string | null, requestId?: string, drop?: (item: ApprovalRequest) => boolean) {
    if (sessionId === undefined) {
      approvalRevision += 1
    } else {
      const key = keyFor(sessionId)
      sessionApprovalRevisions.set(key, (sessionApprovalRevisions.get(key) ?? 0) + 1)
    }

    const queues = $approvalQueues.get()
    const next = { ...queues }
    let changed = false

    for (const [key, queue] of Object.entries(queues)) {
      if (sessionId !== undefined && key !== keyFor(sessionId)) {
        continue
      }

      const remaining = drop
        ? queue.filter(item => !drop(item))
        : requestId
          ? queue.filter(item => item.requestId !== requestId)
          : EMPTY_APPROVALS

      if (remaining.length === queue.length) {
        continue
      }

      changed = true

      if (remaining.length) {
        next[key] = remaining
      } else {
        delete next[key]
        const sizes = { ...$approvalStackSizes.get() }
        delete sizes[key]
        $approvalStackSizes.set(sizes)
      }
    }

    if (changed) {
      $approvalQueues.set(next)
    }
  }
}

const sudo = keyedPromptStore<SudoRequest>()
const secret = keyedPromptStore<SecretRequest>()
const vaultUnlock = keyedPromptStore<VaultUnlockRequest>()

// "Save this login" for the page the agent is on (tools/browser_vault_tool): `vault.save_login`
// server request, answered `{value: JSON {identifier, password}}`; "" declines.
export interface VaultSaveLoginRequest extends KeyedPrompt {
  origin: string
  site: string
  requestId: string
}

const vaultSave = keyedPromptStore<VaultSaveLoginRequest>()

// Second-factor code for the page the agent is on: `vault.code` server request,
// answered `{value: code}`; "" skips.
export interface VaultCodeRequest extends KeyedPrompt {
  site: string
  hint: string
  requestId: string
}

const vaultCode = keyedPromptStore<VaultCodeRequest>()
export const $approvalRequest = computed(
  [approval.$all, $activeSessionId],
  (all, activeId) => all[keyFor(activeId)] ?? null
)
export const $sudoRequest = sudo.$active


export const $secretRequest = secret.$active


export const $vaultUnlockRequest = vaultUnlock.$active



export const $vaultSaveLoginRequest = vaultSave.$active



export const $vaultCodeRequest = vaultCode.$active



// True when the active session is blocked on the user (clarify question or an
// approval / sudo / secret prompt). Mirrors the pet's `awaitingInput` concept
// (agent/pet/state.py): the turn is paused on you, not working — so callers can
// suppress "thinking" indicators and the Esc-to-interrupt shortcut while you
// decide, instead of treating the wait as an in-flight turn.
export const $activeSessionAwaitingInput = computed(
  [
    $clarifyRequest,
    $approvalRequest,
    $sudoRequest,
    $secretRequest,
    $vaultUnlockRequest,
    $vaultSaveLoginRequest,
    $vaultCodeRequest
  ],
  (clarify, approval, sudo, secret, vault, save, code) =>
    Boolean(clarify || approval || sudo || secret || vault || save || code)
)


// Drop in-flight prompts for `sessionId` across every kind — or every parked
// prompt when no session is given (global reset / tests). `turn-end` is for a
// turn that ended on its own (complete, error, running→false): folder and site
// approvals outlive it because the sandbox, not the turn, waits on them. Stop,
// close and reclaim use `all`.
export type ClearPromptsMode = 'all' | 'turn-end'
