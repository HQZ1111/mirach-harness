/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Shared Remote Spending wire contracts.
 *
 * These shapes round-trip between the Python tui_gateway and TypeScript clients
 * such as the TUI and desktop app. Keep rendering state, client logic, and the
 * gateway event union out of this runtime-free module.
 */
/**
 * Structured billing-wall descriptor emitted by the gateway on the
 * `message.complete` event (`payload.billing`) when an inference call fails
 * because the account is out of credits / payment is required — mirrors the
 * Python `agent/billing_links.py::BillingBlock`.
 *
 * Detection is backend-only (`agent/error_classifier.py` →
 * `FailoverReason.billing`), so every surface renders from this one signal and
 * never re-classifies free-form error text. `is_nous` routes recovery: Nous is
 * the managed route with in-app billing (desktop Settings → Billing, TUI
 * `/topup`), while third-party providers deep-link to `billing_url`.
 */
export type { BillingBlock } from './gateway-contract.generated.js';
import type { PlanUsage } from './gateway-contract.generated.js';
/** One serialized usage bar (mirrors server `_serialize_usage_bar`). */
export interface UsageBarData {
    kind: 'plan' | 'topup';
    remaining_display: string;
    total_display: string;
    spent_display: string;
    pct_used: null | number;
    fill_fraction: number;
}
/** The shared dollar usage model (mirrors server `_serialize_usage_model`). */
export interface UsageModelData {
    available: boolean;
    status?: string;
    plan_name?: null | string;
    renews_at?: null | string;
    renews_display?: null | string;
    subscription_remaining_display?: null | string;
    topup_remaining_display?: null | string;
    total_spendable_display?: null | string;
    has_topup?: boolean;
    plan_bar?: null | UsageBarData;
    topup_bar?: null | UsageBarData;
}
/**
 * The closed set of refusal/error codes the gateway serializes today
 * (`_serialize_billing_error` preserves the raw NAS code where one exists,
 * plus the client-originated transport codes). Closed on purpose: an
 * exhaustive `Record<KnownBillingRefusalCode, …>` (classification tables,
 * copy maps, tests) gets a compile error when a code is added here but not
 * mapped.
 */
export type KnownBillingRefusalCode = 'auto_top_up_disabled_failures' | 'cli_billing_disabled' | 'consent_required' | 'endpoint_unavailable' | 'idempotency_conflict' | 'idempotency_key_required' | 'insufficient_scope' | 'internal_error' | 'invalid_charge_id' | 'invalid_request' | 'monthly_cap_exceeded' | 'network_error' | 'no_payment_method' | 'org_access_denied' | 'preview_rejected' | 'rate_limited' | 'remote_spending_disabled' | 'remote_spending_revoked' | 'role_required' | 'session_revoked' | 'stripe_unavailable' | 'temporarily_unavailable' | 'upgrade_cap_exceeded' | 'validation_failed';
/**
 * What the wire actually carries: a known code, or an unknown future one
 * (e.g. the NAS W3 card-health family). The `(string & {})` arm keeps unknown
 * codes assignable — consumers must keep an unknown-code fallback branch.
 */
export type BillingRefusalCode = KnownBillingRefusalCode | (string & {});
/**
 * The closed set of terminal reasons a settled-poll charge can fail with (NAS
 * `cli-charge-failure-reason.ts` — all four values), plus the raw Stripe code
 * NAS pre-#711 leaks for SCA-on-upgrade.
 */
export type KnownChargeFailureReason = 'authentication_required' | 'card_declined' | 'payment_method_expired' | 'processing_error' | 'subscription_payment_intent_requires_action';
/** Wire shape: a known reason or an unknown future one; degrade safely. */
export type ChargeFailureReason = KnownChargeFailureReason | (string & {});
export interface BillingCardInfo {
    brand: string;
    last4: string;
    masked: string;
    /** "Visa ····4242 — the card on your subscription" (= masked when provenance unknown). */
    display?: string;
    /** Raw card-resolution rung ("subPin" | "customerDefault" | "autoRefill") or null on older NAS. */
    resolved_via?: null | string;
}
/**
 * The org's payment method on file.
 *
 * This is the authoritative field. `card` is a lossy older view of the same
 * thing: it is populated only when the method is a card, and is null for
 * every other kind — so `!card` does NOT mean "no payment method on file".
 * A surface that gates on `card` alone will tell a Link customer they have
 * nothing on file.
 *
 * Older gateways omit this field entirely, so absence means "this gateway
 * didn't say", not "nothing on file".
 *
 * A kind this client predates arrives as `unknown` rather than as its real
 * name, which keeps `kind` narrowable — every arm is a literal, so
 * `if (pm.kind === 'card')` gives you the card fields. (The `string & {}`
 * trick used by BillingRefusalCode does not work here: on an object union it
 * makes the discriminant non-literal and defeats narrowing for every arm.)
 */
export type BillingPaymentMethod = {
    kind: 'card';
    brand: string;
    last4: string;
    /** Wallet that wrapped the card (e.g. "apple_pay", "google_pay"), if any. */
    wallet: string | null;
    /** Card-resolution rung ("subPin" | "customerDefault" | "autoRefill") or null. */
    resolved_via: null | string;
} | {
    kind: 'link';
    /** Link displays as the account email; can be absent on the Stripe side. */
    email: null | string;
    resolved_via: null | string;
} | {
    kind: 'unknown';
    /** What the server actually called it, for logs and neutral copy. */
    raw_kind: string;
    resolved_via: null | string;
};
export interface BillingMonthlyCap {
    is_default_ceiling: boolean;
    limit_display: string;
    limit_usd: string | null;
    spent_display: string;
    spent_this_month_usd: string | null;
}
export interface BillingAutoReload {
    card: {
        kind: 'canonical';
    } | {
        kind: 'distinct';
        payment_method_id: string;
        brand: string | null;
        last4: string | null;
    } | {
        kind: 'none';
    } | null;
    enabled: boolean;
    reload_to_display: string;
    reload_to_usd: string | null;
    threshold_display: string;
    threshold_usd: string | null;
}
export interface BillingStateResponse {
    auto_reload: BillingAutoReload | null;
    balance_display: string;
    balance_usd: string | null;
    can_change_plan?: boolean;
    can_charge: boolean;
    card: BillingCardInfo | null;
    payment_method?: BillingPaymentMethod | null;
    charge_presets: string[];
    charge_presets_display: string[];
    cli_billing_enabled: boolean;
    error?: string | null;
    keep_going_on_credits?: boolean | null;
    is_admin: boolean;
    logged_in: boolean;
    max_usd: string | null;
    min_usd: string | null;
    monthly_cap: BillingMonthlyCap | null;
    ok: boolean;
    org_name: string | null;
    portal_url: string | null;
    role: string | null;
    usage?: UsageModelData;
    plan_usage?: PlanUsage | null;
}
/**
 * Raw error payload echoed from the server (`_serialize_billing_error`). Carries
 * the extra fields a few error codes attach — notably `remainingUsd` on
 * `monthly_cap_exceeded` — so the client can render the same detail the CLI does.
 */
export interface BillingErrorPayload {
    isDefaultCeiling?: boolean;
    remainingUsd?: string;
}
export interface BillingChargeResponse {
    actor?: string;
    charge_id?: string;
    code?: string;
    error?: BillingRefusalCode;
    idempotency_key?: string;
    message?: string;
    ok: boolean;
    payload?: BillingErrorPayload;
    portal_url?: string | null;
    recovery?: string;
    retry_after?: number | null;
}
export interface BillingChargeStatusResponse {
    amount_usd?: string | null;
    error?: BillingRefusalCode;
    message?: string;
    ok: boolean;
    payload?: BillingErrorPayload;
    portal_url?: string | null;
    reason?: ChargeFailureReason | null;
    retry_after?: number | null;
    settled_at?: string | null;
    status?: string;
}
export interface BillingMutationResponse {
    actor?: string;
    code?: string;
    error?: BillingRefusalCode;
    granted?: boolean;
    message?: string;
    ok: boolean;
    /**
     * On ok:false, the structured error payload. On ok:true the gateway passes
     * through the raw NAS success body (e.g. rail, changeType, cancelAtPeriodEnd
     * for subscription mutations), which has no stable shape here.
     */
    payload?: BillingErrorPayload | Record<string, unknown>;
    portal_url?: string | null;
    recovery?: string;
    retry_after?: number | null;
}
export interface SubscriptionTierOption {
    tier_id: string;
    name: string;
    tier_order: number;
    dollars_per_month_display: string;
    monthly_credits: string | null;
    is_current: boolean;
    is_enabled: boolean;
}
export interface SubscriptionStateResponse {
    ok: boolean;
    logged_in: boolean;
    is_admin: boolean;
    can_change_plan: boolean;
    org_name: string | null;
    org_id: string | null;
    role: string | null;
    context: 'personal' | 'team';
    current: {
        tier_id: string | null;
        tier_name: string | null;
        monthly_credits: string | null;
        credits_remaining: string | null;
        cycle_ends_at: string | null;
        pending_downgrade_tier_name: string | null;
        pending_downgrade_at: string | null;
        pending_downgrade_display: string | null;
        cancel_at_period_end: boolean;
        cancellation_effective_at: string | null;
        cancellation_effective_display: string | null;
    } | null;
    tiers: SubscriptionTierOption[];
    portal_url: string | null;
    error?: string | null;
    usage?: UsageModelData;
    plan_usage?: PlanUsage | null;
}
export interface SubscriptionPreviewResponse {
    ok: boolean;
    effect?: 'charge_now' | 'scheduled' | 'no_op' | 'blocked';
    reason?: string | null;
    current_tier_id?: string | null;
    current_tier_name?: string | null;
    target_tier_id?: string | null;
    target_tier_name?: string | null;
    monthly_credits_delta?: string | null;
    amount_due_now_cents?: number | null;
    effective_at?: string | null;
    error?: BillingRefusalCode;
    message?: string;
    portal_url?: string | null;
    retry_after?: number | null;
    payload?: BillingErrorPayload;
    actor?: string;
    code?: string;
    recovery?: string;
}
export interface SubscriptionUpgradeResponse {
    ok: boolean;
    status?: 'upgraded' | 'already_on_tier' | 'requires_action' | 'payment_failed';
    target_tier_name?: string | null;
    recovery_url?: string | null;
    reason?: ChargeFailureReason | null;
    idempotency_key?: string;
    error?: BillingRefusalCode;
    message?: string;
    portal_url?: string | null;
    retry_after?: number | null;
    payload?: BillingErrorPayload;
    actor?: string;
    code?: string;
    recovery?: string;
}
