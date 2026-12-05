/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Page-owned header controls (#123597). A page route can render in the
 * workspace pane, whose zone paints `WORKSPACE_PAGE_HEADER_AREA` as the page
 * header, or in a route tile, where nothing reads that area. The control asks
 * WHERE it renders instead of reading the window-global `$workspaceIsPage`,
 * which can't tell a tile's mount from the workspace's.
 */
import { type ReactNode } from 'react';
/** True inside the workspace pane's routes, whose zone paints the page header.
 *  Provided only by the workspace pane registration (controller.tsx). The
 *  default is false, so any other host fails safe to rendering inline. */
export declare const WorkspacePageHeaderHostContext: import("react").Context<boolean>;
/** Page-owned control: projected into the workspace page header when this
 *  subtree is hosted by it; rendered inline, in place, anywhere else. */
export declare function WorkspacePageHeaderControl({ children, id }: {
    children: ReactNode;
    id: string;
}): import("react").JSX.Element;
