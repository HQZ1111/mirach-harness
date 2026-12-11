/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Mount-scoped contribution — the "reverse portal" companion to `Slot`.
 *
 * `ctx.register` is for PERMANENT contributions (registered at plugin load,
 * alive for the plugin's lifetime). `<Contribute>` is for chrome that belongs
 * to a mounted surface: while the owning component is mounted, `children`
 * render inside the target area's Slot; on unmount the contribution disposes
 * itself. No route sniffing, no `when()` polling — React's lifecycle IS the
 * visibility contract (a page's titlebar control leaves with the page).
 *
 * Children stay LIVE: they're projected through a nanostore the registered
 * render subscribes to, so caller state flows into the slot on every render
 * without re-registering (which would churn every other slot).
 */
import { type ReactNode } from 'react';
export interface ContributeProps {
    /** Target area id (e.g. `titleBar.center`). */
    area: string;
    /** Stable contribution id — namespace it (`kanban:board-switcher`). */
    id: string;
    order?: number;
    children: ReactNode;
}
export declare function Contribute({ area, children, id, order }: ContributeProps): null;
