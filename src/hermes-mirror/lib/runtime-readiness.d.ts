/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface SetupStatusSnapshot {
    provider_configured?: boolean;
    /** Additive launch-profile fields (newer backends only; absent on older
     *  ones). Carried for consumers that read the record — readiness itself
     *  still keys on `provider_configured` + `setup.runtime_check`. */
    ready?: boolean;
    free_tier_account?: boolean;
    free_tier_route?: boolean;
    other_providers?: boolean;
    inference_provider?: string;
    /** Present only when the boot bootstrap could not create the free-tier
     *  identity: the failure code, its sentence, and whether / when a retry can
     *  succeed. Same shape as `free_tier.status`. */
    error?: string;
    error_code?: string;
    retryable?: boolean;
    retry_after?: number;
}
export interface RuntimeCheckSnapshot {
    error?: string;
    /** Why the check failed, when the backend names it (`local_runtime_unavailable`: the managed
     *  local model server is down). Absent on older backends and for unclassified failures. */
    error_code?: string;
    /** True when the resolved route is the free tier rather than a credential of
     *  the user's own. Absent on older backends. */
    free_tier_route?: boolean;
    model?: string;
    ok?: boolean;
    provider?: string;
}
export interface RuntimeReadinessSignals {
    setup: null | SetupStatusSnapshot;
    setupError: null | string;
    runtime: null | RuntimeCheckSnapshot;
    runtimeError: null | string;
}
export interface RuntimeReadinessOptions {
    defaultReason?: string;
    requestedProvider?: string;
    unknownReady?: boolean;
}
export interface RuntimeReadinessResult {
    checksDisagree: boolean;
    /** Passed through from `setup.runtime_check.error_code`. */
    errorCode?: string;
    /** Passed through from `setup.runtime_check`: the resolved route is the free
     *  tier. Undefined when the check did not answer (older backend, transport
     *  fallback) — never read it as "not free tier". */
    freeTier?: boolean;
    /** Passed through from `setup.runtime_check`: the model the route resolved
     *  to. Undefined when the check did not answer. */
    model?: string;
    ready: boolean;
    reason: null | string;
    source: 'fallback' | 'runtime_check' | 'setup_status';
}
export type RuntimeReadinessDisplay = 'checking' | 'needs_setup' | 'ready' | 'unavailable';
export type RuntimeReadinessRequester = <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>;
export declare function fetchRuntimeReadinessSignals(requestGateway: RuntimeReadinessRequester, requestedProvider?: string): Promise<RuntimeReadinessSignals>;
export declare function interpretRuntimeReadiness(signals: RuntimeReadinessSignals, options?: RuntimeReadinessOptions): RuntimeReadinessResult;
export declare function runtimeReadinessDisplay(status: RuntimeReadinessResult | null): RuntimeReadinessDisplay;
export declare function evaluateRuntimeReadiness(requestGateway: RuntimeReadinessRequester, options?: RuntimeReadinessOptions): Promise<RuntimeReadinessResult>;
