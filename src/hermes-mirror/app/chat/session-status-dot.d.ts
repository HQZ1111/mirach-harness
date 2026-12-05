/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type SessionDotState } from '@/hermes-mirror/store/session-dot-state';
import type { SessionInfo } from '@/hermes-mirror/types/hermes';
/** The dot a state paints, for surfaces that describe a status rather than
 *  render a session — the sidebar's status filter, say. Idle carries no color
 *  of its own (it inherits the project's), so callers supply one. */
export declare const sessionDotClassName: (state: SessionDotState) => string;
export interface SessionStatusDotProps {
    /** The STORED session id — the key every live-state atom (working /
     *  attention / stalled / unread / background) is keyed by, on BOTH surfaces:
     *  the sidebar row's `session.id` and a pane tile's `storedSessionId` are the
     *  same stored id (`$workingSessionIds` et al. map `storedSessionId`).
     *
     *  Null on a new chat that has yet to reach the backend — no id to key by,
     *  and no turn behind it, which is the draft state by definition. */
    storedSessionId: null | string;
    /** The session row for color resolution — recents OR the project tree. Both
     *  call sites already hold it; passing it lets the idle dot inherit the
     *  project color even for a session older than the paginated recents page
     *  (which has no `$sessionColorById` entry). */
    session?: null | SessionInfo;
    /** TUI-style tree stem for a branched session (`└─ ` / `├─ `). */
    branchStem?: string;
    /** Applied to the OUTER wrapper (stem + dot) — e.g. hover-fade on the
     *  reorder handle. */
    className?: string;
}
/**
 * SESSION STATUS DOT — the ONE primitive the sidebar row, the pane tabs, and
 * the session switcher render, so a session's status can never disagree
 * between surfaces. It resolves everything itself from the stored session id:
 * the live state (via `$sessionDotStateById`, already reduced to one mutually
 * exclusive answer) and the color (override → project, via `sessionColorFor`).
 * An idle session shows its project color; the active states own the dot with
 * their semantic color so an attention cue is never masked by the tint.
 */
export declare function SessionStatusDot({ storedSessionId, session, branchStem, className }: SessionStatusDotProps): import("react").JSX.Element;
