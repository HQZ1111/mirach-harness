/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * @/store/layout — sidebar row metadata, verbatim subset.
 *
 * Upstream this is a 1,059-line store driving the whole hermes sidebar and pane
 * tree (per-profile layout persistence, pull-request badges through the Electron
 * git bridge, session ordering, project/worktree dismissal). The host's sidebar
 * is `components/panes/session-manage` with its own catalog store and the pane
 * tree is dockview, so the only thing the mirrored tree still reads here is the
 * row-metadata preference (`app/chat/sidebar/chrome.tsx`) plus the
 * `SidebarRowMeta` type (`store/interface-mode.ts`).
 *
 * Both are reproduced EXACTLY as upstream declares them — same union, same
 * storage key, same default, same sanitizing codec, same `modeBound` wrapper —
 * because a drifted shape silently changes what the sidebar renders. The other
 * ~1,000 lines are not ported: nothing reachable from the capabilities page
 * reads them, and inventing them would be the "手写替身" AGENTS.md forbids.
 */
/** Optional per-row metadata the user can switch on. `preview` is card-only:
 *  the one-line row has nowhere to put a second line. */
export type SidebarRowMeta = 'cost' | 'pr' | 'preview' | 'profile' | 'tokens' | 'updated';
export declare const $sidebarRowMeta: import("nanostores").WritableAtom<SidebarRowMeta[]>;
