/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * SESSION DOT STATE — one map from session id to the single status a surface
 * should paint, so the sidebar, the pane tabs, and the switcher can never
 * disagree about what a session is doing.
 *
 * It exists for two reasons the individual membership atoms cannot cover:
 *
 * 1. PRIORITY IN ONE PLACE. The signals overlap — a session can be working AND
 *    unread AND running a background job — and resolving that per call site is
 *    how surfaces drift apart.
 * 2. LINEAGE. Compression rotates a conversation's stored id, so a sidebar row,
 *    a persisted tile, and the route can each hold a different tip of one
 *    lineage. Every state is claimed under every alias (see `lineageAliases`),
 *    so a surface gets the right answer whichever tip it happens to hold.
 *
 * The inputs are all reference-stable across stream deltas, so this recomputes
 * on status edges rather than per token.
 *
 * Unread has TWO sources, both claiming the same state: the runtime marker
 * (a turn finished in the background while this window wasn't looking at it,
 * $unreadFinishedSessionIds — transient) and the backend's derived read-state
 * watermark (row.unread — persists across restarts and is visible to every
 * surface). The write side of the persisted flag lives in session-unread.ts.
 */
export declare const $delegatingSessionIds: import("nanostores").ReadableAtom<readonly string[]>;
export type SessionDotState = 'background' | 'draft' | 'idle' | 'needs-input' | 'stalled' | 'unread' | 'working';
/** The sidebar row's arc. A quiet turn is still authoritatively running, so
 *  `stalled` keeps it; so does `background`, because a turn that ended on
 *  delegate_task(background=true) or terminal(background=true) still has work
 *  running in the session, and a row with no arc read as finished. A blocking
 *  prompt drops it, because the amber dot is the louder cue and two treatments
 *  at once fight each other. The dot still tells background apart (hollow). */
export declare const showsRunningArc: (state: SessionDotState) => boolean;
/** Whether the session is live: brighter title, and the row's age yields to
 *  the actions menu. Wider than the arc — a turn waiting on an answer has not
 *  ended. */
export declare const hasLiveTurn: (state: SessionDotState) => boolean;
/** The buckets the sidebar's status filter and ordering work in. `stalled` and
 *  `background` fold into the state a user would name them. */
export type SessionStatusBucket = 'draft' | 'idle' | 'needs-input' | 'unread' | 'working';
export declare const sessionStatusBucket: (state?: SessionDotState) => SessionStatusBucket;
/** Loudest first — what ordering by status sorts on. */
export declare const sessionStatusRank: (state?: SessionDotState) => number;
export declare const $sessionDotStateById: import("nanostores").ReadableAtom<Readonly<Record<string, SessionDotState>>>;
/** Listed, non-archived rows whose resolved status is unread. Alias keys in
 *  `$sessionDotStateById` are ignored unless they are themselves a listed row. */
export declare function unreadSessionCount(byId: Readonly<Record<string, SessionDotState>>, ...lists: Array<readonly {
    archived?: boolean;
    id: string;
}[]>): number;
/** The titlebar badge. Cron sessions are deliberately EXCLUDED: cron runs
 *  finish unwatched by design, so counting them turns the badge into a cron
 *  run counter that is permanently lit (#93552). Their unread state stays
 *  visible where it belongs — the sidebar's cron section rows — and
 *  "mark all as read" still acks them (ackAllSessionsRead iterates cron rows). */
export declare const $unreadSessionCount: import("nanostores").ReadableAtom<number>;
