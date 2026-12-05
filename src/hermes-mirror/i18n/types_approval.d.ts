/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface ApprovalCopy {
    gatewayDisconnected: string;
    sendFailed: string;
    reconnect: string;
    timedOutSystemLine: string;
    openSafetySettings: string;
    run: string;
    command: string;
    commandDetails: string;
    moreOptions: string;
    allowSession: string;
    alwaysAllowMenu: string;
    jumpToApproval: string;
    reject: string;
    alwaysTitle: string;
    alwaysDescription: (pattern: string) => string;
    alwaysAllow: string;
    deny: string;
    allow: string;
    allowHint: string;
    denyReason: string;
    denyReasonPlaceholder: string;
    access: {
        title: string;
        readOnly: string;
        readWrite: string;
        timedOut: (folder: string) => string;
        alwaysTitle: string;
        alwaysDescription: string;
    };
    network: {
        title: string;
        timedOut: (site: string) => string;
        alwaysTitle: string;
        alwaysDescription: string;
    };
}
