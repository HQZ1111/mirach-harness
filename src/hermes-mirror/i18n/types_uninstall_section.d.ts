/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface UninstallSectionTranslations {
    dangerZone: string;
    checkingInstalled: string;
    uninstallMirach: string;
    managedBody: string;
    dataKept: (path: string) => string;
    openAppsSettings: string;
    chooseHowMuch: string;
    confirmUninstall: string;
    confirmBody: (what: string) => string;
    appLabel: string;
    couldNotStart: string;
    uninstalling: string;
    yesUninstall: string;
    options: {
        gui: {
            title: string;
            description: string;
            consequence: string;
        };
        lite: {
            title: string;
            description: string;
            consequence: string;
        };
        full: {
            title: string;
            description: string;
            consequence: string;
        };
    };
}
