import type { ChatMessage } from '@/hermes-mirror/lib/chat-messages'

import { persistedTurnsEquivalent } from './pending-turn-identity'


// Structural compare WITHOUT JSON.stringify — the only consumer asks "did
// the transcript change, should I call setMessages?", so a slightly
// conservative compare (occasionally false-negative → one extra idempotent
// setMessages) is safe, but a false-POSITIVE (claiming equal when different)
// would skip a needed update.
export function chatPartsEquivalent(aPart: ChatMessage['parts'][number], bPart: ChatMessage['parts'][number]): boolean {
  // Reference equality fast-path
  if (aPart === bPart) {
    return true
  }

  if (aPart.type !== bPart.type) {
    return false
  }

  if (aPart.timestamp !== bPart.timestamp || aPart.completedAt !== bPart.completedAt) {
    return false
  }

  if (aPart.type === 'text' || aPart.type === 'reasoning') {
    if (aPart.sourceRowId !== bPart.sourceRowId) {
      return false
    }

    return (aPart as { text: string }).text === (bPart as { text: string }).text
  }

  if (aPart.type === 'tool-call') {
    const aCall = aPart as { argsText?: string; toolCallId?: string; toolName?: string; result?: unknown }
    const bCall = bPart as { argsText?: string; toolCallId?: string; toolName?: string; result?: unknown }

    if (aCall.toolCallId !== bCall.toolCallId || aCall.toolName !== bCall.toolName) {
      return false
    }

    // A clarify re-arm changes only the row's args and its request binding;
    // a view that kept the old ones would never show the next card.
    if (aCall.argsText !== bCall.argsText || aPart.clarifyRequestId !== bPart.clarifyRequestId) {
      return false
    }

    // Compare whether result is present (undefined on both or defined on both)
    const aHasResult = aCall.result !== undefined
    const bHasResult = bCall.result !== undefined

    return aHasResult === bHasResult
  }

  // For all other handled part types (source, image, file, data, generative-ui,
  // audio, data-*), fall back to shallow primitive-key comparison — conservative:
  // if we're not sure, claim not-equal (one extra setMessages is harmless, but
  // skipping an update would break the UI).
  // SAFETY: both parts already narrowed by `type` to flat primitive part kinds;
  // the cast only exposes their keys for comparison, never reinterprets them.
  const aPrimitive = aPart as unknown as Record<string, unknown>
  // SAFETY: same narrowing as above; key comparison only.
  const bPrimitive = bPart as unknown as Record<string, unknown>
  const aKeys = Object.keys(aPrimitive).filter(k => typeof aPrimitive[k] !== 'object' || aPrimitive[k] === null)
  const bKeys = Object.keys(bPrimitive).filter(k => typeof bPrimitive[k] !== 'object' || bPrimitive[k] === null)

  if (aKeys.length !== bKeys.length) {
    return false
  }

  return aKeys.every(k => aPrimitive[k] === bPrimitive[k])
}

export function chatReactionsEquivalent(a: ChatMessage['reactions'], b: ChatMessage['reactions']): boolean {
  const aList = a ?? []
  const bList = b ?? []

  if (aList === bList) {
    return true
  }

  return (
    aList.length === bList.length &&
    aList.every((reaction, index) => reaction.emoji === bList[index].emoji && reaction.author === bList[index].author)
  )
}

// Optional flags, unset meaning false. `interim` gates the action footer, so
// flipping it must repaint (e.g. a previewed final settling onto a sealed
// interim bubble restores the bar); `queuedTurnStarted` must reach the view's
// copy because resume seeds session state from it; `continued` is set once, at
// the continuation's start, so a resume waiting meanwhile must keep it.
const FLAG_FIELDS = ['interim', 'queuedTurnStarted', 'continued'] as const

const flagsDiffer = (a: ChatMessage, b: ChatMessage) =>
  a.pluginCard?.cardId !== b.pluginCard?.cardId ||
  FLAG_FIELDS.some(field => (a[field] ?? false) !== (b[field] ?? false))

// Structured display descriptors — the error card (errorSurface) and the
// safety-refused notice (contentRefused) each arrive as a fresh object per
// resume/replay, so identity comparison would repaint forever; both need a
// structural compare of their rendered fields. Kept out of the host comparator
// so its branch count stays within the ratchet.
const displayDescriptorsDiffer = (a: ChatMessage, b: ChatMessage) =>
  (a.errorSurface?.layer ?? null) !== (b.errorSurface?.layer ?? null) ||
  (a.errorSurface?.code ?? null) !== (b.errorSurface?.code ?? null) ||
  (a.errorSurface?.retryable ?? null) !== (b.errorSurface?.retryable ?? null) ||
  // Safety-refused block: compare presence and notice.
  Boolean(a.contentRefused) !== Boolean(b.contentRefused) ||
  (a.contentRefused?.notice ?? null) !== (b.contentRefused?.notice ?? null)

export function chatMessagesEquivalent(a: ChatMessage, b: ChatMessage): boolean {
  if (
    a.id !== b.id ||
    a.rowId !== b.rowId ||
    !persistedTurnsEquivalent(a.persistedTurn, b.persistedTurn) ||
    a.role !== b.role ||
    a.durableComplete !== b.durableComplete ||
    a.recovered !== b.recovered ||
    a.pending !== b.pending ||
    a.error !== b.error ||
    displayDescriptorsDiffer(a, b) ||
    a.hidden !== b.hidden ||
    a.branchGroupId !== b.branchGroupId ||
    a.timestamp !== b.timestamp ||
    a.completedAt !== b.completedAt ||
    flagsDiffer(a, b) ||
    !chatReactionsEquivalent(a.reactions, b.reactions)
  ) {
    return false
  }

  if (a.parts.length !== b.parts.length) {
    return false
  }

  return a.parts.every((part, index) => chatPartsEquivalent(part, b.parts[index]))
}

export function chatMessageArraysEquivalent(a: ChatMessage[], b: ChatMessage[]): boolean {
  // Array-level identity fast-path (same reference)
  if (a === b) {
    return true
  }

  return a.length === b.length && a.every((message, index) => chatMessagesEquivalent(message, b[index]))
}
