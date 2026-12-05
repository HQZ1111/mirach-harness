/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { InstallPhase } from '@hermes/shared';
/** Copy for the desktop catalog-install card (`manage_catalog`) and its Advanced dialog. */
export interface CatalogInstallTranslations {
    preparing: string;
    install: string;
    advanced: string;
    skip: string;
    installing: string;
    installed: string;
    notInstalled: string;
    failed: string;
    showNames: string;
    hideNames: string;
    skill: (name: string) => string;
    kind: {
        plugin: string;
        skill: string;
    };
    tier: {
        official: string;
        verified: string;
        community: string;
    };
    targetProfile: (profile: string) => string;
    sendFailed: string;
    commitLabel: string;
    subdirLabel: string;
    securityHeading: string;
    scan: {
        passed: string;
        warnings: string;
        failed: string;
    };
    requirementsLabel: string;
    requiresMirach: (range: string) => string;
    envVar: (name: string) => string;
    credentialsHeading: string;
    phase: Record<InstallPhase, string>;
    serverNotConnected: (server: string, reason: string) => string;
    notEnabled: string;
    missingEnv: (names: string) => string;
    alreadyInstalled: string;
}
