/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface GatewayHostTranslations {
    unavailableTitle: string;
    unavailableDesc: string;
    webappHostTitle: string;
    webappHostDesc: string;
    /** Finishing a saved gateway's sign-in from the address a browser on another machine landed on. */
    webappOauthPaste: {
        title: string;
        description: string;
        placeholder: string;
        finish: string;
        failed: string;
    };
    webAccess: WebAccessTranslations;
}
export interface WebAccessTranslations {
    title: string;
    intro: string;
    failed: string;
    running: string;
    stopped: string;
    starting: string;
    stopping: string;
    restartNeeded: string;
    unavailable: string;
    notRunningDetail: string;
    needsNous: string;
    runningLan: string;
    runningPublic: string;
    runningLocal: string;
    pendingOn: string;
    pendingOff: string;
    unavailableDetail: (reason: string) => string;
    restartBusy: string;
    restartFailed: string;
    /** A restart that exited without replacing the gateway, with the last line it wrote. */
    restartFailedBecause: (reason: string) => string;
    startTimedOut: string;
    stopTimedOut: string;
    /** What a Start in flight is doing: `preparing` until the backend names a step. */
    startStages: Record<'building' | 'preparing' | 'registering' | 'restarting', string>;
    /** How long the Start has run, already formatted (`45s`, `1:23`). */
    startElapsed: (time: string) => string;
    start: string;
    stop: string;
    restartGateway: string;
    modeLan: string;
    modeLanDetail: (url: string) => string;
    lanUnencrypted: string;
    noLan: string;
    modePublic: string;
    modePublicDetail: (port: number) => string;
}
