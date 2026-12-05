/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { ComponentProps } from "react";
export interface SubagentItem {
    name: string;
    model: string;
}
export declare function SubagentList({ agents, completedCount, progress, showSummary, summaryAgent, className, ...props }: Omit<ComponentProps<"div">, "children" | "agents" | "completedCount" | "progress" | "showSummary" | "summaryAgent"> & {
    agents: readonly SubagentItem[];
    completedCount: number;
    progress: readonly number[];
    showSummary: boolean;
    summaryAgent: SubagentItem;
}): import("react").JSX.Element;
