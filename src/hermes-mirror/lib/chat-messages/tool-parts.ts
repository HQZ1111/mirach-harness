import type { ToolLabel } from '@hermes/shared'

import { TOOL_LABELS_ARG } from '@/hermes-mirror/lib/connector-tools'
import { normalize } from '@/lib/text'
import { effectiveToolCall } from '@/hermes-mirror/lib/tool-media-renderers'
import { isCardToolName } from '@/hermes-mirror/lib/tool-render-class'
import type { ToolResultMetadata } from '@/hermes-mirror/lib/tool-result-metadata'
import type { SessionMessage, StoredToolCallLabels } from '@/hermes-mirror/types/hermes'

import type { ChatMessage, ChatMessagePart } from './types'
export const QUESTION_CARD_TOOLS = new Set(['clarify'])

const REQUEST_BACKED_TOOLS = new Set([...QUESTION_CARD_TOOLS, 'setup_mcp'])
/** The gateway names what a bridged `tool_call` actually runs; the row renders those words.
 *  Under a key no tool can take as an argument, so a tool's own `labels` never collides. */
function labelArgs(labels: ToolLabel[] | undefined): { [TOOL_LABELS_ARG]: ToolLabel[] } | undefined {
  return labels?.length ? { [TOOL_LABELS_ARG]: labels } : undefined
}

function recordFromUnknown(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function parseMaybeJsonObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }

  if (typeof value !== 'string' || !value.trim()) {
    return {}
  }

  try {
    const parsed = JSON.parse(value)

    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function firstNonEmptyObject(...values: unknown[]): Record<string, unknown> {
  for (const value of values) {
    const parsed = parseMaybeJsonObject(value)

    if (Object.keys(parsed).length > 0) {
      return parsed
    }
  }

  return {}
}

export interface PendingClarifyProjection {
  messages: ChatMessage[]
  streamId: string
}

export interface SettledClarifyProjection {
  messages: ChatMessage[]
  streamId: string | null
}

const sameJson = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)

// Keys `toolArgs` folds into a row's args from the event itself, not the call:
// `todos` is the snapshot a todo tool's completion carries beside its args.
const EVENT_ARG_KEYS = new Set(['context', 'preview', 'todos', TOOL_LABELS_ARG])
const isQueuedPromptRow = (message: ChatMessage) => message.role === 'user' && message.id.startsWith('user-queued-')
/**
 * Turn-settle reconciliation: close every tool-call part that never received
 * its completion event. A `tool.complete` lost to a degraded websocket
 * (reconnect, profile swap, hidden window) leaves the part without a `result`,
 * which renders as a permanently spinning tool row even though the turn itself
 * completed. A settled session cannot have tools still running, so an open
 * part at settle time is a lost event, not live work. Pending messages are
 * left alone, and no-op calls return the input array unchanged.
 */
export function sealOpenToolParts(messages: ChatMessage[]): ChatMessage[] {
  let changed = false

  const next = messages.map(message => {
    if (message.role !== 'assistant' || message.pending) {
      return message
    }

    let partChanged = false

    const parts = message.parts.map(part => {
      if (part.type !== 'tool-call' || part.completedAt !== undefined || Object.hasOwn(part, 'result')) {
        return part
      }

      partChanged = true

      return { ...part, completedAt: part.timestamp ?? 0 }
    })

    if (!partChanged) {
      return message
    }

    changed = true

    return { ...message, parts }
  })

  return changed ? next : messages
}

// ── Stored-tool conversion (hydration path) ────────────────────────────────

export function textFromUnknown(value: unknown, depth = 0): string {
  if (typeof value === 'string') {
    return value
  }

  if (value === null || value === undefined) {
    return ''
  }

  if (depth > 2) {
    return ''
  }

  if (Array.isArray(value)) {
    return value.map(item => textFromUnknown(item, depth + 1)).join('')
  }

  if (typeof value === 'object') {
    const row = value as Record<string, unknown>
    const textValue = row.text ?? row.output_text ?? row.content ?? row.message
    const nestedText = textFromUnknown(textValue, depth + 1)

    if (nestedText) {
      return nestedText
    }

    try {
      return JSON.stringify(value)
    } catch {
      return ''
    }
  }

  return String(value)
}

function parseStoredToolResult(content: unknown): unknown {
  if (content === null) {
    return null
  }

  if (content && typeof content === 'object') {
    return content
  }

  const textContent = textFromUnknown(content)

  if (!textContent.trim()) {
    return ''
  }

  try {
    return JSON.parse(textContent)
  } catch {
    return textContent
  }
}

export function toolPartFromStoredCall(
  call: unknown,
  fallbackIndex: number,
  timestamp?: number,
  labels?: StoredToolCallLabels
): ChatMessagePart {
  const row = recordFromUnknown(call) ?? {}
  const fn = recordFromUnknown(row.function)
  const id = String(row.id || row.tool_call_id || `stored-tool-${fallbackIndex}`)

  const stored = {
    args: firstNonEmptyObject(fn?.arguments, row.arguments, row.args, row.input),
    toolName: String(
      row.name || row.tool_name || fn?.name || (recordFromUnknown(row.input)?.name as string | undefined) || 'tool'
    )
  }

  // A card tool reached through the deferred-tool bridge is stored as `tool_call` but streams live under its
  // own name; hydrate it under that name so its card, and the resume re-arm of an open card, still find it.
  const bridged = effectiveToolCall(stored)
  const { args: callArgs, toolName } = isCardToolName(bridged.toolName ?? '') ? (bridged as typeof stored) : stored
  const args = { ...callArgs, ...labelArgs(labels?.[id]) }

  return {
    type: 'tool-call',
    toolCallId: id,
    toolName,
    args: args as never,
    argsText: Object.keys(args).length ? JSON.stringify(args) : '',
    ...(timestamp !== undefined ? { timestamp } : {})
  }
}

function storedToolResultMetadata(toolMessage: SessionMessage): ToolResultMetadata | undefined {
  const display = parseMaybeJsonObject(toolMessage.display_metadata)
  const metadata = parseMaybeJsonObject(display.tool_result_metadata)

  return typeof metadata.inline_diff === 'string' ? { inline_diff: metadata.inline_diff } : undefined
}

export function applyStoredToolResult(messages: ChatMessage[], toolMessage: SessionMessage): boolean {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]

    if (message.role !== 'assistant') {
      continue
    }

    const parts = applyStoredToolResultToParts(message.parts, toolMessage)

    if (!parts) {
      continue
    }

    messages[i] = { ...message, parts, serverRowSpan: (message.serverRowSpan ?? 1) + 1 }

    return true
  }

  return false
}

export function applyStoredToolResultToParts(
  parts: ChatMessagePart[],
  toolMessage: SessionMessage
): ChatMessagePart[] | null {
  const toolCallId = toolMessage.tool_call_id || undefined
  const toolName = toolMessage.tool_name || toolMessage.name || 'tool'

  const content =
    toolMessage.content !== undefined
      ? toolMessage.content
      : (toolMessage.text ?? toolMessage.context ?? toolMessage.name)

  // Tool-call ids are not unique across turns (llama.cpp/Hermes reuse them),
  // so only an unresolved part may own a stored result. Property presence,
  // not truthiness: `false`/`null`/`''`/`0` are completed results too.
  const partIndex = parts.findIndex(
    part =>
      part.type === 'tool-call' &&
      !Object.hasOwn(part, 'result') &&
      ((toolCallId && part.toolCallId === toolCallId) || (!toolCallId && part.toolName === toolName))
  )

  if (partIndex < 0) {
    return null
  }

  const next = [...parts]
  const existing = next[partIndex]
  next[partIndex] = {
    ...existing,
    completedAt: toolMessage.timestamp,
    storedResultToolName: toolName,
    result: parseStoredToolResult(content),
    toolResultMetadata: storedToolResultMetadata(toolMessage),
    isError: false
  } as ChatMessagePart

  return next
}

export function storedToolMessagePart(toolMessage: SessionMessage, fallbackIndex: number): ChatMessagePart {
  const name = toolMessage.tool_name || toolMessage.name || 'tool'
  const context = textFromUnknown(toolMessage.context || toolMessage.text || toolMessage.content || '')
  // Prefer the full arguments when the gateway projection carries them:
  // `context` is an 80-char display preview, and the expanded tool row
  // rebuilds the real command from args. Keep `context` alongside as the
  // title-side placeholder.
  const storedArgs = parseMaybeJsonObject(toolMessage.args)

  const args = { ...storedArgs, ...(context ? { context } : {}), ...labelArgs(toolMessage.labels) }

  return {
    type: 'tool-call',
    toolCallId: toolMessage.tool_call_id || `stored-tool-message-${fallbackIndex}`,
    toolName: name,
    unpairedStoredToolResult: true,
    args: args as never,
    argsText: Object.keys(args).length ? JSON.stringify(args) : '',
    timestamp: toolMessage.timestamp,
    completedAt: toolMessage.timestamp,
    result: toolMessage.content !== undefined ? parseStoredToolResult(toolMessage.content) : context ? { context } : {},
    toolResultMetadata: storedToolResultMetadata(toolMessage),
    isError: false
  }
}

/**
 * Merge an activation page's stream row (`earlier`) with the live store's copy
 * of that turn (`later`) so each tool call appears once. A call keeps its place
 * in `earlier`, so text and reasoning that followed it there still follow it,
 * and the live copy's fields win unless only the page's copy carries a result.
 * Two parts are one call when tool name and id match and either their args
 * match or neither has finished: ids repeat across calls (llama.cpp sends one
 * constant id), and a finished call must not replace a running call, or an
 * answered clarify an open one, that shares its id. A re-delivered
 * `open_requests` marks the cached row changed, and a raw concat rendered the
 * same call twice.
 */
export function concatPartsByToolCall(earlier: ChatMessagePart[], later: ChatMessagePart[]): ChatMessagePart[] {
  const hasResult = (part: ChatMessagePart) => part.type === 'tool-call' && part.result !== undefined

  const argsOf = (part: ChatMessagePart) =>
    part.type === 'tool-call' ? (part.argsText ?? JSON.stringify(part.args ?? {})) : ''

  const sameCall = (a: ChatMessagePart, b: ChatMessagePart) =>
    a.type === 'tool-call' &&
    b.type === 'tool-call' &&
    Boolean(a.toolCallId) &&
    a.toolCallId === b.toolCallId &&
    a.toolName === b.toolName &&
    (argsOf(a) === argsOf(b) || (!hasResult(a) && !hasResult(b)))

  const placed = new Set<ChatMessagePart>()

  const merged = earlier.map(part => {
    const live = later.find(candidate => !placed.has(candidate) && sameCall(part, candidate))

    if (!live) {
      return part
    }

    placed.add(live)

    return hasResult(part) && !hasResult(live) ? part : live
  })

  return [...merged, ...later.filter(part => !placed.has(part))]
}

export function withUniqueToolCallIds(messages: ChatMessage[]): ChatMessage[] {
  return messages.map(message => {
    const seen = new Set<string>()
    let changed = false

    const parts = message.parts.map((part, index) => {
      if (part.type !== 'tool-call') {
        return part
      }

      const id = part.toolCallId || `${message.id}-tool-${index}`

      if (!seen.has(id)) {
        seen.add(id)

        if (part.toolCallId) {
          return part
        }

        changed = true

        return { ...part, toolCallId: id } as ChatMessagePart
      }

      changed = true
      const uniqueId = `${id}-${message.id}-${index}`
      seen.add(uniqueId)

      return { ...part, toolCallId: uniqueId } as ChatMessagePart
    })

    return changed ? { ...message, parts } : message
  })
}

/**
 * Ensure no two `tool-call` parts of a SINGLE message share a `toolCallId`.
 *
 * assistant-ui's `useResources` derives one resource key per content part
 * (`toolCallId-<id>`) and throws `Duplicate key <key> in useResources` on a
 * collision, which the desktop error boundary turns into a renderer crash loop
 * that blanks the window (#87857). Two paths can produce a message whose parts
 * carry the same id: the streaming reducer appends the same tool-call part
 * twice under a specific optimistic-update ordering, and coalescing tool-only
 * assistant turns can fold two parts with the same id into one message. Neither
 * passes through {@link withUniqueToolCallIds} — that runs only on the static
 * `toChatMessages` output, not the live runtime boundary — so the dedup is
 * applied again at the point ChatMessages are converted for the runtime.
 *
 * The scope is deliberately per-message (a fresh seen-set each call): the
 * assistant-ui key space is per-message, so a `toolCallId` shared across
 * different messages is not a collision and must not be renamed. Only the
 * later duplicate within one message is renamed, mirroring the list-level
 * helper. Returns the same reference when nothing changes, so the runtime
 * repository's identity cache is preserved for the common no-duplicate case.
 */
export function withUniqueToolCallIdsWithinMessage(message: ChatMessage): ChatMessage {
  let seen: null | Set<string> = null
  let changed = false

  const parts = message.parts.map((part, index) => {
    if (part.type !== 'tool-call' || !part.toolCallId) {
      return part
    }

    if (seen === null) {
      seen = new Set<string>()
    }

    if (!seen.has(part.toolCallId)) {
      seen.add(part.toolCallId)

      return part
    }

    changed = true
    const uniqueId = `${part.toolCallId}-dup-${index}`
    seen.add(uniqueId)

    return { ...part, toolCallId: uniqueId } as ChatMessagePart
  })

  return changed ? { ...message, parts } : message
}
