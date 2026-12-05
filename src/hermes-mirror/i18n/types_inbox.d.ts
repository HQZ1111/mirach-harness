/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** Inbox page: finished scheduled-job results, plus their new-result alerts. */
export interface InboxCopy {
    title: string;
    /** Badge aria-label on the sidebar row. */
    unreadCount: (count: number) => string;
    loading: string;
    /** First list failed; shown above a Retry button. */
    loadFailed: string;
    emptyTitle: string;
    emptyDesc: string;
    /** Chip on a run the scheduler is still executing. */
    running: string;
    unread: string;
    /** Stand-in when a run finished without response text. */
    noPreview: string;
    refresh: string;
    refreshing: string;
    markReadFailed: string;
    /** Alert title when several results landed at once. */
    newResultsTitle: (count: number) => string;
    newResultsBody: string;
}
