/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface SharedMetricsTranslations {
    consentTitle: string;
    dialogTitle: string;
    consentBody: string;
    whatIsCollected: string;
    collectedActivity: string;
    collectedModels: string;
    collectedNames: string;
    collectedMilestones: string;
    collectedReliability: string;
    collectedUsage: string;
    collectedMachine: string;
    sending: string;
    readDocs: string;
    share: string;
    off: string;
    saveFailed: string;
    sendLabel: string;
    sendDesc: string;
    unavailable: string;
    stripBody: string;
    stripReaskBody: string;
    stripChoices: {
        share: string;
        off: string;
    };
    stripDetails: string;
}
