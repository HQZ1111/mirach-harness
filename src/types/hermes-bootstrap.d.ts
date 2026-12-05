/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * 首次安装（bootstrap）事件/状态类型 —— 从 hermes
 * `apps/desktop/src/global.d.ts`（L1605-1680）**逐字复制**的类型声明。
 *
 * 为什么单独一个模块：hermes 里这些类型挂在 `@/global`（一个巨大的
 * `window.hermesDesktop` 环境声明），宿主没有那个文件；安装浮层只用到这几型，
 * 单列出来免得为了四个类型去造一整个 `global.d.ts`。
 */
export interface DesktopBootstrapStageDescriptor {
    name: string;
    title?: string;
    category?: string;
    needs_user_input?: boolean;
}
export type DesktopBootstrapStageState = 'pending' | 'running' | 'succeeded' | 'skipped' | 'failed';
export interface DesktopBootstrapStageResult {
    state: DesktopBootstrapStageState;
    durationMs: number | null;
    startedAt: number | null;
    json: {
        ok: boolean;
        skipped?: boolean;
        reason?: string | null;
        stage: string;
    } | null;
    error: string | null;
}
export interface DesktopBootstrapUnsupportedPlatform {
    platform: string;
    activeRoot: string;
    installCommand: string;
    docsUrl: string;
}
export interface DesktopBootstrapSetupChoice {
    platform: string;
    activeRoot: string;
    /** What the local card represents: 'none' = installer offer; the rest = use existing. */
    local: 'none' | 'installed' | 'bundled';
    /** This artifact is a bundled install (payload ships in-app). */
    bundled: boolean;
}
export interface DesktopBootstrapState {
    active: boolean;
    manifest: {
        type: 'manifest';
        stages: DesktopBootstrapStageDescriptor[];
        protocolVersion: number | null;
    } | null;
    stages: Record<string, DesktopBootstrapStageResult>;
    error: string | null;
    log: Array<{
        ts: number;
        stage: string | null;
        line: string;
        stream?: 'stdout' | 'stderr';
    }>;
    startedAt: number | null;
    completedAt: number | null;
    setupChoice: DesktopBootstrapSetupChoice | null;
    unsupportedPlatform: DesktopBootstrapUnsupportedPlatform | null;
    /** This artifact is a bundled install (payload ships in-app). */
    bundled: boolean;
}
export type DesktopBootstrapEvent = {
    type: 'dismissed';
} | {
    type: 'setup-choice';
    active: boolean;
    platform?: string;
    activeRoot?: string;
    local?: DesktopBootstrapSetupChoice['local'];
    bundled?: boolean;
} | {
    type: 'manifest';
    stages: DesktopBootstrapStageDescriptor[];
    protocolVersion: number | null;
} | {
    type: 'stage';
    name: string;
    state: DesktopBootstrapStageState;
    durationMs?: number;
    json?: DesktopBootstrapStageResult['json'];
    error?: string | null;
} | {
    type: 'log';
    stage?: string | null;
    line: string;
    stream?: 'stdout' | 'stderr';
} | {
    type: 'complete';
    marker: Record<string, unknown>;
} | {
    type: 'failed';
    stage?: string | null;
    error: string;
} | {
    type: 'unsupported-platform';
    platform: string;
    activeRoot: string;
    installCommand: string;
    docsUrl: string;
};
