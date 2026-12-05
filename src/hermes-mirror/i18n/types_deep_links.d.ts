/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** Opening a skill install link. */
export interface SkillDeepLinkCopy {
    installTitle: (name: string) => string;
    installDescription: string;
    installTo: string;
    thisComputer: string;
    installing: string;
    installComplete: (name: string) => string;
    destinationChanged: string;
    installed: string;
    source: string;
}
/** Bots: reopening a gateway group by name or restored tab key (#140805). */
export interface GatewayGroupOpenCopy {
    opening: string;
    lookupFailed: string;
    missing: string;
}
