/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ReadableAtom } from 'nanostores';
export type ToolViewMode = 'product' | 'technical';
type ToolDisclosureStates = Record<string, boolean>;
export declare const $toolViewMode: import("nanostores").WritableAtom<ToolViewMode>;
export declare const $hideCodeDiffs: import("nanostores").WritableAtom<boolean>;
export declare const $toolDisclosureStates: import("nanostores").PreinitializedWritableAtom<ToolDisclosureStates> & object;
export declare function setToolViewMode(mode: ToolViewMode): void;
export declare function setHideCodeDiffs(hidden: boolean): void;
export declare function $toolDisclosureOpen(id: string): ReadableAtom<boolean | undefined>;
/**
 * Whether any of a set of disclosures is open — a run asking about its rows.
 *
 * Computed rather than reading the whole map so a toggle anywhere in the
 * transcript only re-renders the runs whose own answer changed.
 */
export declare function $anyToolDisclosureOpen(ids: readonly string[]): ReadableAtom<boolean>;
export declare function setToolDisclosureOpen(id: string, open: boolean): void;
export {};
