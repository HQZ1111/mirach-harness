/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** Gateway display hints are not the tool's result. Keep them off the raw
 * payload so summaries cannot overwrite evidence, including false/null/"". */
export interface ToolResultMetadata {
    duration_s?: number;
    error?: string | boolean;
    inline_diff?: string;
    message?: string;
    preview?: string;
    summary?: string;
    todos?: unknown;
}
export interface ToolResultSource {
    result?: unknown;
    toolResultMetadata?: ToolResultMetadata;
}
/** A derived record for existing presentation code; never stored as the result. */
export declare function toolResultRecord(source: ToolResultSource): Record<string, unknown>;
/** The event's own account of a failure, for calls whose result carries none. */
export declare function envelopeErrorText(metadata: ToolResultMetadata | undefined): string;
