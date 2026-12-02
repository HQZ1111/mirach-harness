/**
 * `@hermes/plugin-sdk` 的类型导出 —— **单一类型宇宙**（2026-12-02）。
 *
 * 全部改指上游真源：
 * - `@/sdk-upstream` = 上游 `apps/desktop/src/sdk/` 的 vendor（index/profile-request）
 * - `@/hermes-mirror/contrib/plugin` = 上游 `contrib/plugin.ts` 的 vendor
 * - `@hermes/shared` / `@/shared/gateway-contract.generated` = 随包契约
 *
 * 此前本文件是"只保留 bots 实际用到字段"的手写近似，上游字段一多就逐条漂移
 * （ctx.i18n 可选、ChatEmptyProps 缺 sessionId、RpcEvent 少 profile/connectionId…）。
 * 不再手写近似体；缺什么就从真源 re-export。
 */

/** 上游 `sdk/index.ts`：`GatewayEvent as RpcEvent`（socket 事件）。 */
export type { GatewayEvent as RpcEvent } from '@hermes/shared'

/** 上游 `contrib/plugin.ts`：插件注册上下文与它的门类型。 */
export type {
  PetSayOptions,
  PluginContext,
  PluginNativeNotificationInput
} from '@/hermes-mirror/contrib/plugin'

/** 上游 `lib/chat-empty.ts`：聊天空态贡献（props 带 `sessionId`）。 */
export type { ChatEmptyProps } from '@/hermes-mirror/lib/chat-empty'

/** 上游 `app/routes.ts`：profile 分组路由（侧栏分组头贡献用）。 */
export type { ProfileGroupRoute } from '@/hermes-mirror/app/routes'

/** 上游 `sdk/index.ts` 自身声明的两个 options 接口。 */
export type { PluginNewChatOptions, PluginOpenSessionOptions } from '@/sdk-upstream'

/** 上游 `sdk/profile-request.ts`：单 profile 路由。 */
export type { PluginProfileRoute } from '@/sdk-upstream/profile-request'

/** 上游经 `@hermes/shared` 转出的会话行/预览/创建结果（真源在生成的契约里）。 */
export type {
  ProfileSessionPreview,
  ProfilesCreateResult,
  SessionListRow
} from '@/shared/gateway-contract.generated'

// ── Display* 面：直接 re-export 随包 vendor 的上游契约（2026-12-02）─────
// src/shared/gateway-contract.generated.ts 逐字上游；此前 SDK 维护的是子集，
// bots screen-pane 需要 viewer_id/ticket/lease 等字段时缺口就露出来了。
export type {
  DisplayImageSwitch,
  DisplayLease,
  DisplayObserveResult,
  DisplayStatus,
  DisplayThumbnailResult
} from '@/shared/gateway-contract.generated'
