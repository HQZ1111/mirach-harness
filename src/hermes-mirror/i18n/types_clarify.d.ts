/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** The clarify question card. */
export interface ClarifyCopy {
    notReady: string;
    gatewayDisconnected: string;
    sendFailed: string;
    loadingQuestion: string;
    other: string;
    placeholder: string;
    skip: string;
    skipped: string;
    noAnswer: string;
    confirmAndContinueLabel: string;
    singleSelectHint: string;
    multiSelectHint: string;
    oneQuestion: string;
    questionProgress: (answered: number, total: number) => string;
    notDelivered: string;
}
