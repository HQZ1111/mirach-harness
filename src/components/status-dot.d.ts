/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { ComponentProps } from 'react';
export type StatusTone = 'good' | 'muted' | 'warn' | 'bad';
interface StatusDotProps extends ComponentProps<'span'> {
    tone: StatusTone;
}
export declare const StatusDot: import("react").NamedExoticComponent<StatusDotProps>;
export {};
