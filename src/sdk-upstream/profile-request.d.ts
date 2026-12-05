/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type SpawnPriority } from '@/hermes-mirror/store/gateway';
/** Plugin-facing profile routing for `host.requestProfile` and friends. */
export interface PluginProfileRoute {
    connectionId: string;
    mode: 'local' | 'remote';
    /** Electron's authoritative registry primary. Absent on older shells. */
    primary?: true;
    /** Desktop profile used to select the connection route. */
    profile: string;
    /** Backend Hermes profile served by that route. */
    targetProfile: string;
}
/** Options a plugin may attach to one `host.requestProfile` call. */
export interface PluginProfileRequestOptions {
    /** Tag the dial that may cold-spawn this route's backend. Default
     *  'background'; an explicit user action passes 'foreground' so its spawn
     *  takes the pool's reserved interactive slot (#102281 primitive). */
    spawnPriority?: SpawnPriority;
}
export declare function requestPluginProfile<T>(route: PluginProfileRoute | string, method: string, params: Record<string, unknown>, timeoutMs?: number, options?: PluginProfileRequestOptions): Promise<T>;
/** Re-read Electron's current registry before retrying an exact-owner wake.
 *  A route that was removed or replaced while the first hydration wait ran is
 *  no longer authority to touch that backend, even when its labels still look
 *  identical. */
export declare function pluginRouteStillRegistered(route: PluginProfileRoute): Promise<boolean>;
