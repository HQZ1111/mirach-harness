/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { AppendMessage } from '@assistant-ui/react';
import { type Translations } from '@/i18n';
import type { ChatMessage } from '@/hermes-mirror/lib/chat-messages';
import { type CommandsCatalogLike } from '@/hermes-mirror/lib/desktop-slash-commands';
import type { ErrorSurface } from '@/hermes-mirror/lib/error-surface';
import type { ComposerAttachment } from '@/hermes-mirror/store/composer';
import type { SubmissionDestination } from './submission-destination';
export type GatewayRequest = <T>(method: string, params?: Record<string, unknown>, timeoutMs?: number) => Promise<T>;
export declare function delay(ms: number): Promise<void>;
export declare function isSessionIdCandidate(value: string): boolean;
export declare function blobToDataUrl(blob: Blob): Promise<string>;
export declare function isProviderSetupError(error: unknown): boolean;
export declare function inlineErrorMessage(error: unknown, fallback: string): string;
export declare function isSessionNotFoundError(error: unknown): boolean;
/**
 * Thrown when a stale-session recovery resumed successfully but the caller's
 * drift check says the user has since moved on (profile swap, route rebind,
 * a different chat in the foreground). The retry is deliberately NOT attempted:
 * landing it would run the prompt against a session the user is no longer
 * looking at. Callers unwind through their own abort path (#66889).
 */
export declare class SessionRecoveryAborted extends Error {
    readonly reason: string;
    readonly recoveredSessionId: string;
    constructor(reason: string, recoveredSessionId: string);
}
export interface SessionRecoveryDeps {
    requestGateway: GatewayRequest;
    /**
     * Owning profile for a stored session. A resume without it lands on
     * whichever gateway is active and forks the conversation into the wrong
     * profile's DB (#67603).
     *
     * Injected rather than imported so this module stays free of the session
     * store and the REST layer: the default implementation reaches through
     * `resolveStoredSession` → `getSession()`, a real fetch that makes any unit
     * test of this helper depend on leftover `$sessions` / `$profiles` state.
     */
    resolveProfile?: (storedSessionId: string) => Promise<string | undefined>;
    /**
     * Publish the fresh live id. Implementations must update BOTH the hot ref
     * and the `$activeSessionId` atom — a ref-only write leaves the atom
     * pointing at the dead runtime and every atom-reading surface desyncs
     * (#62471).
     */
    onRecovered?: (liveSessionId: string) => void;
    /**
     * Non-null reason ⇒ abort instead of retrying. Evaluated AFTER the resume
     * and BEFORE the retry, because the resume is the slow await during which a
     * profile switch or route rebind can land.
     */
    driftReason?: () => null | string;
}
/**
 * Re-register a durable stored session after the gateway dropped its
 * in-memory runtime id (sleep/wake, remote backend restart, long idle).
 * Returns the fresh live id, or null when the resume yields none.
 */
export declare function resumeStoredRuntimeSession(storedSessionId: string, deps: SessionRecoveryDeps): Promise<null | string>;
/**
 * Single resolver for "the runtime session id I hold is dead."
 *
 * Every session-scoped RPC needs this, not just `prompt.submit`. Attach,
 * `/compress`, checkpoint restore, and interrupt all run against the same
 * runtime id and all used to surface a raw "session not found" after sleep —
 * while plain text silently recovered, which is why the bug reads as "text
 * works, images don't."
 *
 * Runs `call(sessionId)`. On a stale-session error it resumes the stored
 * session ONCE, republishes the fresh id, and retries. Bounded to a single
 * retry: a second failure is a real error, not a stale binding.
 *
 * A resume that itself 404s (a never-persisted first-submit draft has no DB
 * row until its first successful submit) rethrows the ORIGINAL error rather
 * than the confusing secondary one (#67539).
 */
export declare function withSessionNotFoundResume<T>(sessionId: string, storedSessionId: null | string | undefined, call: (liveSessionId: string) => Promise<T>, deps: SessionRecoveryDeps, options?: {
    alsoTimeout?: boolean;
}): Promise<{
    recovered: boolean;
    result: T;
    sessionId: string;
}>;
/**
 * Is the session a prompt is about to run against currently mid-turn?
 *
 * The foreground `busyRef` is NOT the answer. It mirrors whatever chat is on
 * screen, while submit and slash both resolve their target through
 * `resolveTargetSessionId` — routinely a different session (a tile, a route
 * rebind, a session created by this very call). Reading the foreground flag
 * therefore gates one session's send on another session's turn: a stale
 * foreground `true` (a warm resume of a still-running chat leaves one behind)
 * blocks an IDLE target and reports "session busy" about a session doing
 * nothing, and the converse lets a background send fire mid-turn.
 *
 * The published per-session state is authoritative. A known target with no
 * slice yet is idle — never inherit another session's leftover foreground
 * flag (focusing B while A runs). Fall back to the foreground flag only for
 * a true draft (no session id), where that flag must be the focused view's
 * busy, not a process-global lock.
 */
export declare function isTargetSessionBusy(sessionStates: Record<string, {
    busy: boolean;
}>, sessionId: null | string, foregroundBusy: boolean): boolean;
export declare function isGatewayTimeoutError(error: unknown): boolean;
export declare const SESSION_BUSY_RETRY_TIMEOUT_MS = 6000;
export declare const SESSION_BUSY_RETRY_INTERVAL_MS = 150;
/**
 * prompt.submit refused an unconfirmed truncation that would archive later user turns (#133716).
 * The server counts turns with its own predicate, so it can refuse a cut the client judged shallow:
 * callers roll back at once (the submit wrote nothing), ask, and re-run the action with the deep cut
 * forced, so the retry re-reads and re-validates the session like any first attempt.
 */
export declare const GATEWAY_DEEP_TRUNCATE_REFUSED_CODE = 4033;
export declare function isDeepTruncateRefusal(error: unknown): boolean;
export declare function isSessionBusyError(error: unknown): boolean;
/** A busy refusal because another writer holds the compression lock (`field: 'compression'`). */
export declare function isCompressionBusyError(error: unknown): boolean;
/** prompt.submit refused because this principal's submission id on this session is ALREADY admitted
 *  with another payload (persistence.authority.vocabulary.ADMITTED_REQUEST_CONFLICT): the send was delivered.
 *  Every other `admission_conflict` (route, binding, lineage) names no such field and stays an error. */
export declare function isAdmittedSubmissionConflict(error: unknown): boolean;
export declare function isSessionNotOwnedError(error: unknown): boolean;
export declare function isSessionOwnerBusyError(error: unknown): boolean;
export declare function refusalDroppedImages(error: unknown): boolean;
export declare function ownershipErrorSurface(error: unknown): {
    errorSurface?: ErrorSurface;
};
export declare function isForwardedReceipt(legacyAccepted: boolean, result: {
    forwarded?: boolean | null;
    status?: string;
} | undefined): boolean;
/** TUI-26: the owner ended the session's voice chat on a typed stop phrase and admitted nothing. The
 * identityless legacy retry gets the same reply (the sidecar forwards it to the ledger owner), and no
 * turn will complete that send either. */
export declare function isVoiceStoppedReceipt(result: {
    voice_stopped?: boolean;
} | undefined): boolean;
export declare function withSessionBusyRetry<T>(call: () => Promise<T>): Promise<T>;
export declare const RECENT_INTERRUPT_COOLDOWN_MS = 3000;
export declare function markSessionRecentlyInterrupted(sessionId: string, now?: number): void;
export declare function isSessionRecentlyInterrupted(sessionId: string, now?: number): boolean;
/** Milliseconds left on the session's Stop cooldown (0 when none). */
export declare function recentInterruptRemainingMs(sessionId: string, now?: number): number;
export declare function clearSessionRecentlyInterrupted(sessionId?: string): void;
/** Whether a rewind/edit should interrupt before submit — busy OR recent Stop. */
export declare function shouldInterruptBeforeRewind(opts: {
    busy: boolean;
    sessionId: string;
    now?: number;
}): boolean;
export declare const SUBMIT_IN_FLIGHT_TTL_MS = 30000;
export declare function isSubmitInFlight(key: string, now?: number): boolean;
/** Returns true when the lock was acquired; false when another fresh hold blocks. */
export declare function acquireSubmitInFlight(key: string, now?: number): boolean;
export declare function releaseSubmitInFlight(key: string): void;
export declare function clearSubmitInFlight(): void;
export declare function base64FromDataUrl(dataUrl: string): string;
export declare function imageFilenameFromPath(filePath: string): string;
export declare function readImageForRemoteAttach(filePath: string): Promise<{
    contentBase64: string;
    filename: string;
} | null>;
export declare function readFileDataUrlForAttach(filePath: string): Promise<string | null>;
export declare function friendlyRemoteAttachError(err: unknown, label: string): Error;
export declare function renderCommandsCatalog(catalog: CommandsCatalogLike, copy: Translations['desktop']): string;
export declare function slashStatusText(command: string, output: string): string;
/**
 * Format the JSON reply from a gateway RPC surfaced as `kind: 'rpc'` in
 * desktop-slash-commands.ts. Kept here (instead of slash.ts) so it has no
 * React / store dependencies and can be unit-tested in isolation.
 *
 * The renderer follows the field conventions shared by the gateway handlers
 * we route to today:
 * - `session.compress`: { summary: { headline, token_line, note, noop } }
 *   (only used if /compress ever moves to `rpc`; it's an `action` today
 *   because it needs transcript replacement)
 * - `session.status`:   { output: "<multi-line plain text>" }
 * - `session.save`:     { file: "<absolute path>" }
 * - `session.usage`:    { calls, input, output, total, credits_lines? }
 * - `session.steer`:    { status: 'queued' | 'rejected', text }
 * - `process.stop`:     { killed: boolean }
 * - `agents.list`:      { processes: [{ session_id, command, status, uptime }] }
 *
 * Any RPC whose response doesn't match these shapes falls through to a
 * JSON.stringify dump so we never silently swallow data.
 */
export declare function renderRpcResult(response: unknown, name: string): string;
export declare function appendText(message: AppendMessage): string;
/** The one visible-user filter every user-ordinal computation must share —
 *  truncate ordinals, ordinal→index resolution, and survivor-rowId rebinding
 *  all rely on counting exactly the same turns. */
export declare function isVisibleUserMessage(message: ChatMessage): boolean;
/**
 * A user turn whose submit failed: the optimistic bubble stayed in the
 * transcript (followed by an assistant error), but the turn never reached the
 * gateway, so it does not exist in backend history. Every backend-facing
 * user-turn count must skip these or every later ordinal overshoots the
 * gateway's index and the rewind mis-aims / gets refused (#41275, #86573).
 */
export declare function isFailedUserTurn(messages: readonly ChatMessage[], index: number): boolean;
/**
 * Indices of the user turns the backend also knows about — visible AND not
 * failed. This is the ONE ordinal space shared with the gateway: truncate
 * ordinals, ordinal→index resolution, survivor-rowId rebinding, and durable
 * row-id resolution all iterate exactly this list.
 */
export declare function visibleUserMessageIndices(messages: readonly ChatMessage[]): number[];
export declare function visibleUserOrdinal(messages: readonly ChatMessage[], end: number): number;
export declare function visibleUserIndexAtOrdinal(messages: readonly ChatMessage[], targetOrdinal: number): number;
export interface SubmitTextOptions {
    /** Original slash invocation: retries must not re-expand a prepared prompt. */
    retryText?: string;
    /** Captured by slash dispatch before asynchronous expansion. */
    destination?: SubmissionDestination;
    /** Stable caller-owned identity; retain across uncertain admission retries. */
    submission_id?: string;
    attachments?: ComposerAttachment[];
    /** The composer scope key that was actually loaded when this text was
     *  submitted (see use-composer-draft's activeQueueSessionKeyRef). Compared
     *  against the resolved submit target in sessionContextDrift — a mismatch
     *  means the composer and the session-side refs disagreed about which
     *  session this send belongs to (#59305). Omit for non-composer submits
     *  (queue drain, steer, external submit requests): the check is a no-op
     *  without it. */
    composerScope?: string | null;
    /** This submit's fresh draft acquired a stored key. Never fired for navigation. */
    onComposerScopeAssigned?: (scope: string) => void;
    /** What the transcript shows for this send, when it differs from the text
     *  the agent receives. A `/skill` invocation expands into the whole skill
     *  body — model-facing scaffolding the UI must never render — so the slash
     *  dispatcher passes the invocation (`/work fix the leak`) here. */
    displayText?: string;
    /** `hidden` types the persisted user row (display_kind) so no bubble
     *  renders anywhere — the off-screen path for widget intents. The agent
     *  still receives the text as a normal user turn. */
    displayKind?: 'hidden';
    /** Per-turn client surface the gateway turns into a model-bound note. The
     *  HUD sets `hud` from its own store; a GPT-Live delegation passes
     *  `voice-live` (spoken transcript in, speakable prose out). */
    surface?: 'voice-live';
    /** With `surface: 'voice-live'`: the recent spoken exchange, appended to the
     *  model-bound note by the gateway (never persisted, never rendered). */
    voiceContext?: string;
    /** A spoken turn from the chained voice conversation: the gateway runs it on
     *  `auxiliary.voice_chat` (the session model when that slot is on auto). */
    voiceTurn?: boolean;
    fromQueue?: boolean;
    /** Called once with the EXACT session identity the backend accepted the
     *  prompt into — the live runtime id after any stale-runtime recovery, plus
     *  the durable stored id when the caller knows it. A caller that must prove
     *  delivery to another surface (Quick Entry) uses this instead of guessing
     *  from the foreground session. Never called for a rejected or aborted
     *  submit, and never for slash commands, which never reach prompt.submit. */
    onAccepted?: (identity: {
        runtimeSessionId: string;
        storedSessionId: null | string;
    }) => void;
    /** Runtime session id to submit into. Queue drains pass this so a
     *  backgrounded/source session cannot be replaced by the current foreground
     *  session between enqueue and drain. */
    sessionId?: string | null;
    /** Stable stored session id for optimistic/cache updates and stale-runtime
     *  recovery. Distinct from the runtime session id minted by the gateway. */
    storedSessionId?: string | null;
}
