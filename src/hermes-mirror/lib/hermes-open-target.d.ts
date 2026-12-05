/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Shared resolver for in-app navigation targets that must stay compatible with
 * `hermes://` deep links and `host.navigate('/path?…')`.
 *
 * Notification activation, deep-link delivery, and plugin `activate` payloads
 * all funnel through here so a toast click and an OS deep link land on the
 * same hash-router path.
 *
 * Supported deep-link shapes:
 *  - `hermes://index-network/intent/1` → `/index-network/intent/1` (plugin-scoped)
 *  - `hermes://open/my-page?item=x` → `/my-page?item=x` (generic open)
 *  - `/my-page?item=x` / `#/my-page?item=x` (hash-router paths)
 */
export type HermesOpenTarget = string | {
    href: string;
} | {
    path: string;
    params?: Record<string, string>;
};
/** Normalize a string target to a hash-router path, or null. */
export declare function normalizeHermesOpenString(raw: string): string | null;
/** Resolve any supported activate/open target to a hash-router path, or null. */
export declare function resolveHermesOpenPath(target: HermesOpenTarget | null | undefined): string | null;
/**
 * Build a navigate path from a parsed deep-link payload
 * (`hermes://<kind>/<name>?…` → kind/name/params).
 */
export declare function pathFromHermesDeepLink(kind: string, name: string, params?: Record<string, string>): string | null;
/** Convenience for `hermes://open/<name>?…` payloads. */
export declare function pathFromOpenDeepLink(name: string, params?: Record<string, string>): string | null;
