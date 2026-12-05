/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { SessionInfo } from '@/hermes-mirror/types/hermes';
export interface SidebarSessionEntry {
    branchStem?: string;
    session: SessionInfo;
}
export interface FlattenSessionsOptions {
    /**
     * Keep the input root order instead of re-sorting by group recency.
     * Use for hand-ordered surfaces (pinned ids, manual recents drag) so a
     * turn completing can't float a row. Branch children still nest under
     * their parent; sibling branches stay ordered by their own recency.
     */
    preserveOrder?: boolean;
}
/**
 * Parent id to nest under, or undefined for a top-level sibling.
 *
 * `/new` and idle/daily rotation keep `parent_session_id` for durable lineage
 * but stamp `_reset_from`. Those are new conversations, not nested forks.
 * Genuine `/branch` writes `_branched_from`. Optimistic desktop branch rows
 * (and legacy forks minted before the marker) only have `parent_session_id`.
 */
export declare function forkParentId(session: SessionInfo): string | undefined;
/** Flat list with branch/fork sessions nested visually under their parent. */
export declare function flattenSessionsWithBranches(input: readonly SessionInfo[], options?: FlattenSessionsOptions): SidebarSessionEntry[];
