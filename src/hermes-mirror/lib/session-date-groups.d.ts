/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type SidebarSessionEntry } from '@/hermes-mirror/lib/session-branch-tree';
import { type SessionBucket } from '@/hermes-mirror/lib/time';
export type SidebarListRow = {
    bucket: SessionBucket;
    key: string;
    kind: 'divider';
} | {
    entry: SidebarSessionEntry;
    kind: 'session';
} | {
    key: string;
    kind: 'divider';
    label: string;
};
export declare function groupEntriesByRecency(entries: readonly SidebarSessionEntry[], nowMs?: number, weekStartsOn?: number, maxGroups?: number): SidebarListRow[];
export declare function groupEntriesByStatus(entries: readonly SidebarSessionEntry[], isWorking: (entry: SidebarSessionEntry) => boolean, labels: {
    done: string;
    working: string;
}): SidebarListRow[];
export declare function toSessionRows(entries: readonly SidebarSessionEntry[]): SidebarListRow[];
/** Drop session rows that sit under a closed divider. The divider itself stays
 *  so the group can be opened again. Sessions above the first divider (the
 *  unlabelled head) are never gated. Returns the input array when nothing is
 *  hidden so callers keep a stable reference. */
export declare function hideCollapsedGroupRows(rows: readonly SidebarListRow[], isOpen: (key: string) => boolean): SidebarListRow[];
