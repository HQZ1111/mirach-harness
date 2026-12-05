/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { SharedMetricsConsentResult } from '@hermes/shared';
/** Public page describing exactly what shared metrics contain and how consent windows work. */
export declare const SHARED_METRICS_DOCS_URL = "https://hermes-agent.nousresearch.com/docs/developer-guide/relay-shared-metrics";
export type SharedMetricsConsent = SharedMetricsConsentResult;
/** The first-run answers, as the two config opt-ins `hermes setup` writes: each sets both. */
export type SharedMetricsChoice = 'off' | 'share';
export declare const SHARED_METRICS_CHOICES: Record<SharedMetricsChoice, {
    enabled: boolean;
    send: boolean;
}>;
export type SharedMetricsRequester = <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>;
/**
 * Name the profile on every consent RPC: an unscoped one resolves to the
 * backend's launch home, so on a shared backend the answer landed in another
 * profile's config.yaml and the focused profile's offer never retired (#130714).
 * `custom` is a HERMES_HOME outside profiles/ the backend cannot resolve by
 * name; there the ambient route already is that home.
 */
export declare function sharedMetricsProfileRequester(request: SharedMetricsRequester, profile: string): SharedMetricsRequester;
/**
 * The profile's opt-ins, straight from its config.yaml (the backend is the
 * only authority; nothing is latched in the renderer, so an answer given in
 * `hermes setup` and one given here are the same answer). `null` when the
 * backend could not say — an older backend without the method, or a flap —
 * which every caller treats as "don't ask".
 */
export declare function readSharedMetricsConsent(request: SharedMetricsRequester): Promise<SharedMetricsConsent | null>;
/** Write both opt-ins; the backend forces `send` off without `enabled` and reconciles consent. */
export declare function saveSharedMetricsConsent(request: SharedMetricsRequester, flags: {
    enabled: boolean;
    send: boolean;
}, { firstRun }?: {
    firstRun?: boolean;
}): Promise<SharedMetricsConsent>;
/**
 * The focused profile's answer, as last read from the backend by the consent
 * host. `null` = not asked yet or the backend could not say (never offer then).
 * A cache of backend truth: the host re-reads it on every profile switch.
 */
export declare const $sharedMetricsConsent: import("nanostores").PreinitializedWritableAtom<SharedMetricsConsentResult | null> & object;
/** The "What is collected" details dialog, opened only by the user from the strip. */
export declare const $sharedMetricsDetailsOpen: import("nanostores").PreinitializedWritableAtom<boolean> & object;
/** The first-run offer is still unanswered for the focused profile. */
export declare function sharedMetricsOfferPending(consent: SharedMetricsConsent | null): boolean;
/** Record a first-run answer; the strip and the dialog retire as soon as the backend reports it decided. */
export declare function answerSharedMetricsOffer(request: SharedMetricsRequester, choice: SharedMetricsChoice, profileScope: string): Promise<void>;
/**
 * Send the packaged self-update run main persisted (it survives the restart
 * that applied it). Main keeps the record until the RPC resolves, and its claim
 * makes concurrent callers a no-op. Fire-and-forget: errors are swallowed.
 */
export declare function reportPendingUpdateRun(request: SharedMetricsRequester): Promise<void>;
