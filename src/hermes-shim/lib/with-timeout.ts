/** Shared budget for any renderer await that rides out a primary backend
 * cold boot (initial getConnection(), the registry restore's descriptor
 * wait). Matches the main-process spawn budget
 * (DEFAULT_BACKEND_READY_TIMEOUT_MS in electron/backend-health.ts): a
 * healthy cold boot publishes well within this; anything longer means the
 * backend is not coming and the caller should fail instead of hanging.
 * Reconnect-class awaits against an already-spawned backend use the shorter
 * RECONNECT_ATTEMPT_TIMEOUT_MS below instead. */
// Keep in lockstep with DEFAULT_BACKEND_READY_TIMEOUT_MS in
// electron/backend-health.ts: the renderer must out-wait the main process
// cold-boot budget, or it flips to "not connected" and re-drives boot while
// main is still mid-wait (#63454).


/** Rejection raised by withTimeout. The bounded work is NOT cancelled — the
 * caller decides what a straggler that settles later means. */
export class TimeoutError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TimeoutError'
  }
}

export function isTimeoutError(error: unknown): error is TimeoutError {
  return error instanceof TimeoutError
}

/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  RECONNECT_ATTEMPT_TIMEOUT_MS,
  withTimeout,
  withPausableTimeout
} from '@/hermes-mirror/lib/with-timeout'
