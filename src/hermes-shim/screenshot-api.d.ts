/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface ScreenshotStatus {
    enabled: boolean;
    state: 'disabled' | 'starting' | 'ready' | 'input-permission' | 'screen-permission' | 'unavailable';
}
export interface ScreenshotWindow {
    windowId: number;
    width: number;
    height: number;
}
export type ScreenshotResult = {
    ok: true;
    png: Uint8Array;
} | {
    ok: false;
    reason: 'expired' | 'screen-permission' | 'unavailable';
};
export interface ScreenshotApi {
    getSettings(): Promise<ScreenshotStatus>;
    setEnabled(enabled: boolean): Promise<ScreenshotStatus>;
    openPermissionSettings(kind: 'input' | 'screen'): Promise<void>;
    onStatus(callback: (status: ScreenshotStatus) => void): () => void;
    onRequest(callback: (requestId: string) => void): () => void;
    capture(requestId: string): Promise<ScreenshotResult>;
}
