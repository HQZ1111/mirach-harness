/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type * as React from 'react';
import type { ChatMessage } from '@/hermes-mirror/lib/chat-messages';
import type { Tiered } from '@/hermes-mirror/store/interface-mode';
import type { SessionMessage, UsageStats } from '@/hermes-mirror/types/hermes';
export interface ContextSuggestion {
    text: string;
    display: string;
    meta?: string;
}
export interface ImageAttachResponse {
    attached?: boolean;
    path?: string;
    text?: string;
    message?: string;
    count?: number;
    bytes?: number;
    name?: string;
    width?: number;
    height?: number;
    token_estimate?: number;
}
export interface ImageDetachResponse {
    detached?: boolean;
    count?: number;
}
export interface FileAttachResponse {
    attached?: boolean;
    message?: string;
    path?: string;
    ref_path?: string;
    ref_text?: string;
    uploaded?: boolean;
    name?: string;
}
export interface SlashExecResponse {
    output?: string;
    warning?: string;
}
export interface BrowserManageResponse {
    connected?: boolean;
    url?: string;
    messages?: string[];
}
/** Response from the `session.compress` RPC. `messages` is the post-compress
 *  history (same shape `session.resume` returns via `_history_to_messages`),
 *  so the desktop can replace its transcript from it rather than leaving stale
 *  bubbles on screen. `summary` carries the "compressed N → M messages" line. */
export interface SessionCompressResponse {
    host_ack?: {
        output?: string;
    };
    info?: {
        title?: string;
        usage?: Partial<UsageStats>;
    };
    messages?: SessionMessage[];
    /** Set with `status: 'pending'` when the gateway's compute-host wait expired
     *  while compression is still running; the transcript refreshes from the
     *  pushed session.info / `compacted` status edge (#97948). */
    message?: string;
    removed?: number;
    status?: string;
    summary?: {
        aborted?: boolean;
        headline?: string;
        noop?: boolean;
        note?: null | string;
        token_line?: string;
    };
    usage?: Partial<UsageStats>;
}
export interface SessionSteerResponse {
    status?: 'queued' | 'rejected';
    text?: string;
}
export interface SessionRedirectResponse {
    status?: 'redirected' | 'queued' | 'rejected';
    text?: string;
    /** TUI-26: the text was a bare stop phrase that ended the LOCAL voice chat; no turn saw it. */
    voice_stopped?: boolean;
}
export interface SessionTitleResponse {
    title?: string;
    pending?: boolean;
    session_key?: string;
}
export interface HandoffRequestResponse {
    queued?: boolean;
    session_key?: string;
    platform?: string;
    home_name?: string;
}
export interface HandoffStateResponse {
    state?: string;
    platform?: string;
    error?: string;
}
export interface HandoffFailResponse {
    failed?: boolean;
    state?: string;
}
export type SidebarNavId = 'artifacts' | 'capabilities' | 'command-center' | 'cron' | 'messaging' | 'new-session' | 'settings';
export interface SidebarNavItem extends Tiered {
    /** Built-in view id, or a contributed row's namespaced contribution id. */
    id: SidebarNavId | (string & {});
    label: string;
    icon: React.ComponentType<{
        className?: string;
    }>;
    route?: string;
    action?: 'new-session';
    /** Keybind action id — when set, the tooltip shows the keybind hint. */
    keybindActionId?: string;
}
export interface PersistedDisplayTranscriptProvenance {
    source: 'persisted-display';
    connectionId: string;
    profile: string;
    storedSessionId: string;
    lineageRootId: string | null;
    coverage: 'latest-page';
}
export interface ClientSessionState {
    storedSessionId: string | null;
    transcriptAuthorityEpoch?: number;
    transcriptProvenance?: PersistedDisplayTranscriptProvenance;
    messages: ChatMessage[];
    branch: string;
    cwd: string;
    model: string;
    provider: string;
    reasoningEffort: string;
    /** Gateway-reported wire level for `reasoningEffort`; '' until the backend
     *  has stamped the current pick (so a clamp is never inferred client-side). */
    reasoningEffortWire?: string;
    /** The runtime has not reported this session's effort yet, so '' above means
     *  "unknown", not "profile default". A cold resume answers before the agent
     *  builds, and only the built agent knows the session's own pin (#79807). */
    reasoningEffortPending?: boolean;
    serviceTier: string;
    fast: boolean;
    yolo: boolean;
    personality: string;
    busy: boolean;
    awaitingResponse: boolean;
    streamId: string | null;
    sawAssistantPayload: boolean;
    /** This window picked up a turn it did not start — it resumed onto a session
     *  that was already running somewhere else (leaving HUD mode, opening a
     *  pop-out mid-turn). It therefore holds the reply but never received the
     *  prompt, so the usual "I streamed it, my transcript is complete" shortcut
     *  is false and the turn must hydrate from stored history when it settles. */
    adoptedRunningTurn: boolean;
    pendingBranchGroup: string | null;
    interrupted: boolean;
    /** True after message.interim finalized a bubble in the still-running turn. */
    interimBoundaryPending: boolean;
    /** Stream bubble a running=false heartbeat settled before its turn's
     *  message.complete arrived. The frame can be reordered behind the
     *  heartbeat (#119569); when it lands it settles onto this bubble instead of
     *  appending a duplicate. Cleared by the next message.start or complete. */
    heartbeatSettledStreamId?: null | string;
    /** `turn_id` of the newest message.start (tui_gateway/stream_segments.py): a
     *  re-sent start of the same turn is not a new occurrence. */
    streamTurnId?: null | string;
    /** The owner admission the live turn executes, from its frames' execution stamp (`admission_id`). The in-flight
     *  journal stores it so a reopen can ask the owner whether that exact execution is still pending. */
    turnAdmissionId?: null | string;
    /** Newest row on screen when that message.start arrived: rows above it are
     *  earlier turns, even when an interim seal left them marked `interim`. */
    turnAnchorId?: null | string;
    /** A blocking clarify prompt is waiting on the user for this session. Drives
     *  the sidebar "needs input" indicator; cleared when the turn resumes/ends. */
    needsInput: boolean;
    /** Epoch ms this renderer attached to the live runtime. Per-runtime so a
     *  cached session keeps its elapsed anchor when it becomes foreground again. */
    runtimeStartedAt: number;
    /** Epoch ms the current turn started, or null when idle. Per-session so a
     *  background turn's elapsed timer keeps counting while another session is
     *  focused, and switching sessions doesn't zero a still-running turn's clock.
     *  Seeded optimistically at submit (before the backend accepts), so it is a
     *  CLOCK, not proof the turn is live — gate on turnLive for that.
     *  The global $turnStartedAt mirrors whichever session is currently viewed. */
    turnStartedAt: number | null;
    /** The backend has confirmed this turn is running (message.start, a
     *  running=true session.info edge, or resuming onto an in-flight turn).
     *  False while a submit is only optimistically armed — the discriminator the
     *  no-payload settle gate needs now that turnStartedAt is seeded at send. */
    turnLive: boolean;
    /** Cumulative token usage, updated per completed turn. Per-session twin of
     *  the primary-only $currentUsage — the statusbar reads it for a focused
     *  tile's context count. Null until the first turn reports. */
    usage: null | UsageStats;
}
