/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { ThreadMessageLike } from '@assistant-ui/react';
import { type BillingBlock, type MessageCompletePayload, type PersistedTurn, type ToolLabel } from '@hermes/shared';
import type { ErrorSurface } from '@/hermes-mirror/lib/error-surface';
import type { ToolResultMetadata } from '@/hermes-mirror/lib/tool-result-metadata';
import type { MessageReaction, SessionMessage, UsageStats } from '@/hermes-mirror/types/hermes';
export interface TimelinePartMetadata {
    toolResultMetadata?: ToolResultMetadata;
    /** Unix seconds when this visible activity segment began. Fractional values
     * preserve the millisecond precision available on live gateway events. */
    timestamp?: number;
    /** Unix seconds when this segment stopped or handed off to the next one. */
    completedAt?: number;
    /** A tool call the user stopped or redirected before its result arrived. */
    interrupted?: boolean;
    /** Raw streamed text behind a `text` part whose MEDIA tags are already rendered,
     * so the next delta re-renders from the source instead of the render. */
    mediaSource?: string;
    /** Stored reply a live `text` tail part already shows ahead of its stream (a
     * reconnect page's body the live row adopted): its raw text and the segment
     * offset it reaches, so the stream's deltas that repeat it (including ones
     * past a chunk the reconnect lost) are not drawn twice. */
    storedTail?: {
        end: number;
        text: string;
    };
    /** Stored tool result without a matching assistant call in the loaded page.
     *  Render for history, but never treat it as authoritative Todo state. */
    unpairedStoredToolResult?: boolean;
    /** Actual completed tool name when the assistant called a wrapper such as tool_call. */
    storedResultToolName?: string;
    /** Durable source occurrence, even when several backend rows share a bubble. */
    sourceRowId?: number;
    /** A clarify row's tie to the session's live request, set by the transcript re-arm
     *  (`restorePendingClarifyToolCall`): the id of the request it bound to this row, or `''` on every
     *  other open clarify row it saw. Only the row carrying the live request's id renders it. */
    clarifyRequestId?: string;
}
export type ChatMessagePart = Exclude<ThreadMessageLike['content'], string>[number] & TimelinePartMetadata;
/** A card a plugin posted into the conversation (display kind `plugin_card`).
 *  `directive` names a transcript directive the plugin's Desktop half claims;
 *  its attrs are untrusted strings. Without a claim the row is its text. */
export interface PluginCard {
    pluginId: string;
    cardId: string;
    directive?: {
        name: string;
        attrs: Record<string, string>;
    };
}
export type ChatMessage = {
    id: string;
    role: SessionMessage['role'];
    parts: ChatMessagePart[];
    /** Result body only; the system text remains the compact completion label. */
    asyncResult?: string;
    asyncResultKind?: 'process';
    /** A plugin's card (`ctx.post_card`): the directive its Desktop half renders. */
    pluginCard?: PluginCard;
    timestamp?: number;
    completedAt?: number;
    pending?: boolean;
    error?: string;
    /** Structured layer descriptor for a failed turn (parsed error_surface).
     *  Drives the error card's layer label + actions; absent on older
     *  backends, where the card falls back to generic copy. */
    errorSurface?: ErrorSurface;
    branchGroupId?: string;
    hidden?: boolean;
    /** Sealed mid-turn commentary (`message.interim`) — rendered without the
     *  action footer so only the turn's final reply carries copy/refresh, and
     *  the live view matches rehydration (which merges the turn into one bubble). */
    interim?: boolean;
    /** The user stopped this reply before it finished; its text is partial. */
    interrupted?: boolean;
    /** A stopped reply that the next turn went on with (a hidden prompt, no visible row between): it
     *  did not end there, so its stopped mark is not drawn (use-message-stream/interrupted-reply.ts). */
    continued?: boolean;
    /** A projected queued prompt (`user-queued-…`) whose own turn has started:
     *  `message.start` arrived after it was drawn. It is now that turn's user
     *  row, not a prompt still waiting for a later turn. */
    queuedTurnStarted?: boolean;
    /** Locally recovered output not yet represented by a durable completed reply. */
    recovered?: boolean;
    /** Whether hydration reached a final assistant source row, rather than a tool round. */
    durableComplete?: boolean;
    /** Exact gateway receipt; whole-turn coverage is never inferred from prose. */
    persistedTurn?: PersistedTurn;
    /** Whole-turn wall-clock seconds (message.start → message.complete),
     *  stamped by the desktop when it watched the turn run. Absent for
     *  messages hydrated from history — the backend doesn't persist it. */
    durationS?: number;
    /** Composer attachment ref strings (`@file:...`, `@image:...`) sent with this user message. */
    attachmentRefs?: string[];
    /** Durable backend `messages.id`. Absent until the row is persisted. */
    rowId?: number;
    /** The send a stored prompt row holds (`display_metadata.submission_id`); its live copy's id is `user-<it>`. */
    submissionId?: string;
    /** Backend transcript rows this message represents — the hydration fold
     *  merges a turn's tool rows into the assistant message they belong to, so a
     *  message is not one backend row. The older-page offset (transcript-tail) is
     *  counted in backend rows, so anything that rewinds that offset must convert
     *  through this. Absent means one row. */
    serverRowSpan?: number;
    /** Emoji reactions on this message — one per author (see MessageReaction). */
    reactions?: MessageReaction[];
    /** A safety-refused turn kept for display only. The backend dropped the whole
     *  refused turn from the model's context but retained the user's own message
     *  (projected as a `content_refused` user row). It renders as a greyed,
     *  non-interactive block showing the text plus `notice` — never a normal user
     *  bubble and never the model's reply. `notice` is absent on older backends;
     *  the renderer falls back to an i18n string. */
    contentRefused?: {
        notice?: string;
    };
};
export type GatewayEventPayload = {
    /** Unix seconds supplied by tests/newer gateways; the desktop falls back to
     * its local receipt clock when older gateways omit it. */
    timestamp?: number;
    text?: string;
    rendered?: string;
    status?: string;
    message?: string;
    id?: string;
    name?: string;
    tool_id?: string;
    tool_call_id?: string;
    /** tool.progress: 0-100 when the MCP server sent a total. */
    percent?: number | null;
    args?: unknown;
    arguments?: unknown;
    context?: string;
    input?: unknown;
    labels?: ToolLabel[];
    preview?: string;
    result?: unknown;
    summary?: string;
    error?: string | boolean;
    code?: string;
    error_surface?: unknown;
    inline_diff?: string;
    duration_s?: number;
    todos?: unknown;
    revision?: number;
    model?: string;
    provider?: string;
    reasoning_effort?: string;
    reasoning_effort_wire?: string;
    service_tier?: string;
    fast?: boolean;
    approval_mode?: string;
    yolo?: boolean;
    running?: boolean;
    turn_started_at?: number | null;
    /** message.start / delta / interim: the prompt turn's wire identity (segment-identity.ts). */
    turn_id?: string;
    segment?: number;
    offset?: number;
    /** message.start of an automation admission: its async-result card's kind
     *  (gateway/session_automation.admission_display), a visible row in history. */
    display_kind?: string;
    cwd?: string;
    branch?: string;
    terminal_backend?: string;
    credential_warning?: string;
    install_warning?: string;
    personality?: string;
    usage?: Partial<UsageStats>;
    api_calls?: number | null;
    cache_read_tokens?: number | null;
    completion_tokens?: number | null;
    compression_count?: number | null;
    context_length?: number | null;
    context_source?: string | null;
    input_tokens?: number | null;
    last_prompt_tokens?: number | null;
    output_tokens?: number | null;
    prompt_tokens?: number | null;
    tokens_per_s?: number | null;
    total_tokens?: number | null;
    process_id?: string;
    chunk?: string;
    request_id?: string;
    question?: string;
    task_id?: string;
    questions?: unknown;
    answers?: Record<string, unknown>;
    op_id?: string;
    deadline_at?: number;
    targets?: unknown;
    action?: string;
    reason?: string;
    command?: string;
    description?: string;
    allow_permanent?: boolean;
    smart_denied?: boolean;
    env_var?: string;
    prompt?: string;
    backend?: string;
    display_name?: string;
    /** vault.save_login.request / vault.code.request */
    origin?: string;
    site?: string;
    hint?: string;
    start?: number;
    count?: number;
    kind?: string;
    pane?: string;
    surface?: string;
    selector?: string;
    side?: string;
    steps?: unknown;
    step_index?: number;
    ref?: string;
    submit?: boolean;
    key?: string;
    amount?: number;
    to?: string;
    max?: number;
    row_id?: number;
    reactions?: MessageReaction[];
    role?: string;
    session_id?: string;
    title?: string;
    stored_session_id?: string;
    label?: string;
    index?: number;
    aggregator?: string;
    refs_done?: number;
    refs_total?: number;
    phase?: string;
    response_previewed?: boolean;
    response_transformed?: MessageCompletePayload['response_transformed'];
    response_reused?: MessageCompletePayload['response_reused'];
    paused?: MessageCompletePayload['paused'];
    persisted_turn?: PersistedTurn | null;
    warning?: string;
    partial?: boolean;
    recoverable?: boolean;
    billing?: BillingBlock;
    failure_reason?: string;
};
