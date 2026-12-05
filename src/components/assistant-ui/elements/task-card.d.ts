/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ComponentProps, type ReactNode } from "react";
export type TaskCardState = "working" | "waiting" | "done" | "failed" | "cancelled";
export declare function TaskStateIcon({ state, className, }: {
    state: TaskCardState;
    className?: string;
}): import("react").JSX.Element;
export declare function TaskCard({ label, meta, state, elapsed, actions, result, open, onOpenChange, children, className, ...props }: Omit<ComponentProps<"div">, "children" | "label" | "state" | "result" | "open" | "onOpenChange"> & {
    label: string;
    meta?: string | undefined;
    state: TaskCardState;
    elapsed?: string | undefined;
    actions?: ReactNode | undefined;
    result?: ReactNode | undefined;
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
    children?: ReactNode | undefined;
}): import("react").JSX.Element;
