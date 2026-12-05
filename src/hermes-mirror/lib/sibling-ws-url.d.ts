/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Sibling WebSocket URLs beside `/api/ws` for a (connection, profile) route.
 *
 * Some gateway streams are not JSON-RPC and cannot share the gateway socket:
 * voice PCM (`/api/audio/speak-stream`) and the Bot Screen's raw RFB
 * (`/api/display/ws`). They ride the SAME authenticated origin the route's
 * `/api/ws` uses — a fresh credential for OAuth remotes, the registry-scoped
 * `*For` bridges for a remote riding over a local install (the bare
 * getConnection/getGatewayWsUrl pair answers for the v1 primary backend, which
 * would be the wrong machine). One resolver so every sibling stream routes the
 * way chat does.
 */
export interface SiblingWsRoute {
    connectionId?: null | string;
    profile?: null | string;
}
/**
 * Resolve `ws(s)://<gateway>/<path>` for `route`. `stripGatewayCredential`
 * drops the `?ticket=`/`?token=` the gateway URL carried when the sibling route
 * authenticates on its own credential (a one-shot ticket must not be spent
 * twice; the display bridge mints its own).
 */
export declare function resolveSiblingWsUrl(route: SiblingWsRoute, path: string, options?: {
    stripGatewayCredential?: boolean;
}): Promise<string>;
