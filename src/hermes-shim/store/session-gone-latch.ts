import { JsonRpcGatewayError } from '@hermes/shared'

/** Session ids the gateway has told us are gone. A session-scoped RPC against a
 *  runtime the gateway no longer holds fails 4001 "session not found" — terminal
 *  for THIS runtime id, not a transient socket loss.
 *
 *  Shared by every background poller (process.list, approval.pending, goal
 *  status) and by the owner-routed RPC seam that clears it. This module is a
 *  dependency-free leaf on purpose: `session-request-router` (which every
 *  store imports) must be able to clear the latch after a successful rebind
 *  without pulling the session/tile stores into its import graph. Stores that
 *  also need the heal levers import through `runtime-gone.ts` (which re-exports
 *  this module); cycle-sensitive callers (the router, the gateway event loop)
 *  import the leaf directly. */
const goneSessions = new Set<string>()

/** Adapt a store-level gateway handle (`$gateway.get()` or the narrower
 * `ApprovalGateway` shape) to the ambient-request callback
 * `requestForOwnedSession` expects. Callers that never pass a deadline keep the
 * 2-arg call shape exactly (gateway.request callers assert on it); one that
 * does (approval.respond, #55433) has the deadline forwarded. */
export function ambientRequestFor(gateway: {
  request: (
    method: string,
    params: Record<string, unknown>,
    timeoutMs?: number,
    signal?: AbortSignal
  ) => Promise<unknown>
}): <R>(method: string, params?: Record<string, unknown>, timeoutMs?: number, signal?: AbortSignal) => Promise<R> {
  return <R>(method: string, params?: Record<string, unknown>, timeoutMs?: number, signal?: AbortSignal) =>
    (timeoutMs === undefined && signal === undefined
      ? gateway.request(method, params ?? {})
      : gateway.request(method, params ?? {}, timeoutMs, signal)) as Promise<R>
}

/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  healsByStoredId,
  sessionRebindCount,
  onSessionRebound,
  isSessionGoneForBackgroundPolling,
  isSessionGone,
  latchSessionGone,
  resetBackgroundPollingGuard,
  resetBackgroundPollingGuardAfterRebind
} from '@/hermes-mirror/store/session-gone-latch'
