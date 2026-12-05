/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { PlanUsage } from '@hermes/shared';
import type { BillingAutoReload, BillingCardInfo, BillingChargeResponse, BillingChargeStatusResponse, BillingErrorPayload, BillingMonthlyCap, BillingMutationResponse, BillingRefusalCode, ChargeFailureReason, BillingStateResponse as SharedBillingStateResponse, SubscriptionPreviewResponse, SubscriptionStateResponse, SubscriptionTierOption, UsageBarData, UsageModelData } from '@hermes/shared';
/**
 * The gateway's `billing.state` payload as THIS app reads it: the shared shape
 * plus the free-tier fields newer gateways add. When `free_tier_account` is true there
 * is no account behind the call — `logged_in` is false and there is no balance,
 * card or usage — so the free-tier branch must be read before the logged-out
 * one. Both fields are absent on older gateways.
 */
export type BillingStateResponse = SharedBillingStateResponse & {
    free_tier_account?: boolean;
    free_tier_model?: null | string;
};
export type { BillingAutoReload, BillingCardInfo, BillingChargeResponse, BillingChargeStatusResponse, BillingErrorPayload, BillingMonthlyCap, BillingMutationResponse, BillingRefusalCode, ChargeFailureReason, PlanUsage, SharedBillingStateResponse, SubscriptionPreviewResponse, SubscriptionStateResponse, SubscriptionTierOption, UsageBarData, UsageModelData };
