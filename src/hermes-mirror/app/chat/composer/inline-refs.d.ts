/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { DroppedFile } from '../hooks/use-composer-actions';
/** A chip to insert: a raw `@kind:value` string, or a typed value + display label. */
export type InlineRefInput = string | {
    kind: string;
    label?: string;
    value: string;
};
/** A dragged sidebar session — carried in-memory by the pointer drag session
 *  (session-drag.ts); sessions never ride native DnD. */
export interface SessionDragPayload {
    id: string;
    profile: string;
    title: string;
}
/** A session's friendly display label — its title, or a localized fallback. */
export declare const sessionLabel: ({ id, title }: SessionDragPayload) => string;
/** Build a `@session:<profile>/<id>` chip. Value carries the metadata the agent
 * needs to resolve the link (session_search); label shows the friendly title. */
export declare function sessionInlineRef(payload: SessionDragPayload): InlineRefInput;
export declare function dragHasAttachments(transfer: DataTransfer | null, pathsMime: string): boolean;
export declare function droppedFileInlineRef(candidate: DroppedFile, cwd: string | null | undefined): string | null;
/** Resolve a batch of drops to their inline `@file:`/`@line:`/`@folder:` refs,
 * dropping any that carry no path. */
export declare function droppedFileInlineRefs(candidates: DroppedFile[], cwd: string | null | undefined): string[];
export declare function insertInlineRefsIntoEditor(editor: HTMLDivElement, refs: readonly InlineRefInput[], { interactive }?: {
    interactive?: boolean;
}): string | null;
