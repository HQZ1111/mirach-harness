/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Sidebar "New session" drag — the NEW-session resolver over the shared
 * pointer drag session (pane-shell drag-session.ts). Same machinery and drop
 * language as a session drag (session-drag.ts): a chat zone's TAB STRIP stacks,
 * a chat zone's EDGE splits, and the CENTER stacks a fresh tab.
 *
 * The ONE deliberate difference from a session drag: there is no "link to chat"
 * (composer `@session` chip) target. A session that doesn't exist yet can't be
 * linked, so a center drop creates + stacks instead. This is why the drag rides
 * the distinct NEW_SESSION_DRAG sentinel (not SESSION_TILE_DRAG): the overlay's
 * `sessionDrag` checks that gate the link affordance stay false here, so the
 * zone sheet shows its normal "stack here" wash over a chat center and the
 * composer's "Drop to link this chat" overlay never lights — with zero edits to
 * those hot overlay paths.
 *
 * Create-on-commit: the session is only created when the drag commits over a
 * valid target. A sub-threshold release stays an ordinary click (the button's
 * own onClick), an Esc abort or a release on a deny zone creates nothing — no
 * orphan empty sessions.
 */
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { AgentProfileRoute } from '@/hermes-shim/store/profile';
import type { TileDock } from '@/hermes-shim/store/session-states';
/** Create a new session as a tile at a resolved drop target. The shared
 *  handler shape threaded from every create-drag source through the sidebar
 *  into `openNewSessionTile` — one declaration, so the payload cannot drift
 *  between call sites. */
export type NewSessionSplitHandler = (dir: TileDock, opts?: {
    anchor?: string;
    before?: null | string;
    cwd?: null | string;
    profile?: string;
    route?: AgentProfileRoute | null;
}) => void;
/** Where a dragged new session lands. `center` stacks a fresh tab into the
 *  anchor's zone (optionally at a strip slot via `before`); an edge dir splits
 *  a new tile docked to that edge of the anchor. `cwd` pins the new session to
 *  a project's path when the drag started from a project row (null = the
 *  default new-session cwd). `profile` / `route` pins the new session to a
 *  specific profile when dragged from a profile group. */
export interface NewSessionPlacement {
    anchor: string;
    before?: null | string;
    cwd?: null | string;
    dir: TileDock;
    profile?: string;
    route?: AgentProfileRoute | null;
}
/**
 * Begin dragging a brand-new session from the sidebar's "New session" row. The
 * drop language mirrors a session drag (stack / split), but commit CREATES the
 * session at the resolved placement via `onCreate` rather than moving an
 * existing one. Sub-threshold releases stay ordinary clicks (`opts.onTap`), so
 * the row's normal new-session action is untouched; Esc aborts instantly and
 * creates nothing.
 */
export declare function startNewSessionDrag(onCreate: (placement: NewSessionPlacement) => void, e: ReactPointerEvent<HTMLElement>, opts?: {
    /** Pin the created session to a project's path (drag from a project row).
     *  Omitted/null = the default new-session cwd (drag from "New session"). */
    cwd?: null | string;
    /** Ghost chip label — the project's name for a project-row drag, else the
     *  default "New session". */
    label?: string;
    /** Pin the created session to a specific profile (drag from a profile group). */
    profile?: string;
    route?: AgentProfileRoute | null;
    onTap?: () => void;
}): void;
/**
 * Begin dragging a brand-new PROJECT from the project-overview header's
 * "New project" + button. Same machinery and drop language as
 * {@link startNewSessionDrag} — tab strip / pane edge / pane center — but the
 * gesture arms a placement that is CONSUMED BY THE DIALOG FLOW rather than
 * creating anything at release:
 *
 * 1. Engaging the drag records the placement via `onArm`.
 * 2. A sub-threshold release stays an ordinary click (`opts.onTap` → the
 *    project dialog); an Esc abort or a deny-zone release creates nothing and
 *    clears the armed placement.
 * 3. A valid commit opens the exact same "New project" dialog. When that flow
 *    later creates a project, the completion side replays the placement so the
 *    project's fresh session draft opens precisely where it was dropped — and
 *    stays there.
 */
export declare function startNewProjectDrag(onArm: (placement: NewSessionPlacement | null) => void, e: ReactPointerEvent<HTMLElement>, opts?: {
    onTap?: () => void;
}): void;
