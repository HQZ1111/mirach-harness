/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface DesktopCommandNotices {
    error: (message: string) => string;
    rollbackUsage: string;
    checkpointsDisabled: string;
    checkpointsEmpty: string;
    checkpointsHeader: string;
    checkpointsHint: string;
    noDiff: string;
    rollbackFailed: (error: string) => string;
    unknownError: string;
    restored: (hash: string) => string;
    rewound: (count: string) => string;
    reopenForRewind: string;
    agentsEmpty: string;
    subagentsHeader: (count: string) => string;
    subagentFallback: string;
    statusRunning: string;
    toolCalls: (count: string) => string;
    processesHeader: (count: string) => string;
    configHeader: string;
    configDefaults: string;
    configFooter: string;
    historyHeader: (count: string) => string;
    historyEmpty: string;
    historyYou: string;
    historyMirach: string;
    saveUsage: string;
    backupUsage: string;
    saveLegacyRefused: string;
    savedOnHost: (path: string) => string;
    unknownPath: string;
    saveUnsupported: string;
    saveDialogTitle: string;
    savedTo: (path: string) => string;
    saveCancelled: string;
    exportRemote: string;
    importRemote: string;
    timestampsUsage: string;
    timestampsOn: string;
    timestampsOff: string;
}
