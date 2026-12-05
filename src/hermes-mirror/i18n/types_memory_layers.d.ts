/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface MemoryLayersTranslations {
    activeProvider: string;
    selectedProvider: string;
    /** `current` is the active provider's name or `builtinMemory`. */
    selectedDesc: (current: string) => string;
    builtinMemory: string;
    noProvider: string;
    noProviderDesc: string;
    providerDesc: (name: string) => string;
    providerNotReadyDesc: (name: string) => string;
    providerUnknownDesc: (name: string) => string;
    statusUnavailable: string;
    statusUnavailableDesc: string;
    retry: string;
    status: {
        ready: string;
        needs_config: string;
        unavailable: string;
        missing: string;
    };
    builtinLayer: string;
    onByDefault: string;
    on: string;
    off: string;
    onlyFile: (file: string) => string;
    builtinDesc: string;
}
