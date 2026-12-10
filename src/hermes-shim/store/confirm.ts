import { atom } from 'nanostores'

export interface ConfirmRequest {
  title: string
  description?: string
  confirmLabel?: string
  busyLabel?: string
  doneLabel?: string
  details?: { label: string; value: string }[]
  onConfirm?: () => Promise<void>
  cancelLabel?: string
  destructive?: boolean
}

export interface PendingConfirm extends ConfirmRequest {
  id: number
  resolve: (confirmed: boolean) => void
  phase?: 'running' | 'done'
}

export const $confirmRequest = atom<null | PendingConfirm>(null)
let nextRequestId = 0

// Imperative front door to ConfirmDialog, for handlers that want the answer
// inline the way window.confirm gave it — `if (!ok) return`. Pass onConfirm
// to use the shared dialog's progress, completion and inline error states.
export function confirm(request: ConfirmRequest): Promise<boolean> {
  // An action already in progress must not lose its owner or completion UI.
  if ($confirmRequest.get()?.phase) {
    return Promise.resolve(false)
  }

  // One modal at a time: a second ask supersedes an unanswered question.
  settleConfirm(false)

  return new Promise<boolean>(resolve => {
    $confirmRequest.set({ ...request, id: ++nextRequestId, resolve })
  })
}
/** Answer the open request, if there still is one. Idempotent. */
export function settleConfirm(confirmed: boolean, expected?: PendingConfirm): void {
  const pending = $confirmRequest.get()

  if (!pending || pending.phase === 'running' || (expected && pending !== expected)) {
    return
  }

  $confirmRequest.set(null)
  pending.resolve(confirmed)
}

/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  confirmInScope,
  runConfirm
} from '@/hermes-mirror/store/confirm'
