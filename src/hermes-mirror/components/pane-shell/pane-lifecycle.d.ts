/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export type PaneLifecycle = 'visible' | 'hot-hidden' | 'parked';
export declare const DEFAULT_HOT_HIDDEN_PANE_CAP = 2;
interface PaneLifecycleEntry {
    lifecycle: PaneLifecycle;
    lastVisible: number;
}
export interface PaneLifecycleState {
    clock: number;
    entries: Record<string, PaneLifecycleEntry>;
}
export declare const emptyPaneLifecycleState: () => PaneLifecycleState;
interface ReconcilePaneLifecycleOptions {
    activeId: string;
    hotHiddenCap?: number;
    keepAlive?: (id: string) => boolean;
    paneIds: readonly string[];
}
/**
 * Reconcile one zone's mounted pane cache.
 *
 * The foreground pane is visible, the most recently visible inactive panes stay
 * hot up to a small cap, and the rest park (unmount). Explicit keep-alive panes
 * such as the terminal remain hot outside that cap so hiding UI never kills the
 * stateful resource they host.
 */
export declare function reconcilePaneLifecycle(previous: PaneLifecycleState, { activeId, hotHiddenCap, keepAlive, paneIds }: ReconcilePaneLifecycleOptions): PaneLifecycleState;
export {};
