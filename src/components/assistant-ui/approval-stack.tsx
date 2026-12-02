/**
 * 引擎工具审批卡（2026-12-02 重做：会话内联栈，替掉全局模态）。
 *
 * 旧实现是 `fixed inset-0` 模态只渲染全局队列的 `items[0]`：
 * - 并行工具的多条审批会静默堆在模态后面，不显示还有几条；
 * - 任意后台会话的审批都会盖住前台会话，用户对着看不见的上下文按“允许”；
 * - 刷新页面 = 卡片全丢，工具只能等满 600s 被按拒绝处理。
 *
 * 现在：按会话分桶（`approval-queue.ts`），各 thread 的 footer 自己渲染；
 * 队首一张 + “还有 N 个”的工具清单（hermes PendingApprovalStack 的
 * 最小形态，CardStack/滑动拒绝未移植）；`pi_approvals_pending` 每 1.5s
 * 对账，超时/他窗已答的残留卡自动剪掉。
 */
import { useEffect, useRef, useState } from 'react'
import { useAuiState } from '@assistant-ui/react'
import { invoke } from '@tauri-apps/api/core'
import { useStore } from 'zustand'

import { useThreadSessionId } from '@/components/assistant-ui/thread-session-id'
import { cn } from '@/lib/utils'
import { useHostT } from '@/i18n/host'

import { approvalQueue, type ApprovalItem } from './approval-queue'

const EMPTY: ApprovalItem[] = []

interface PendingRow {
  id?: string
  session_id?: string
  tool?: string
  args?: unknown
  created_ms?: number
}

/** 与 composer 同一条会话 id 归一：pane 提供优先；占位 id（主 runtime 新草稿）→ null。 */
function useSessionId(): null | string {
  const scoped = useThreadSessionId()
  const fromAui = useAuiState((s) => s.threadListItem.id)
  if (scoped) return scoped
  if (fromAui === 'DEFAULT_THREAD_ID' || fromAui === '__DEFAULT_ID__') return null
  return fromAui
}

function argsText(args: unknown): string {
  try {
    const text = JSON.stringify(args)
    return text.length > 600 ? `${text.slice(0, 600)}…` : text
  } catch {
    return String(args)
  }
}

export function ApprovalStack() {
  const t = useHostT()
  const sessionId = useSessionId()
  const items = useStore(approvalQueue, (state) => (sessionId ? state.bySession[sessionId] ?? EMPTY : EMPTY))
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busyRef = useRef<Set<string>>(new Set())

  // 后端真相对账：补拉漏掉的事件（刷新/换窗口），剪掉超时或他窗已答的卡。
  useEffect(() => {
    let disposed = false
    const refresh = async () => {
      try {
        const rows = await invoke<PendingRow[]>('pi_approvals_pending')
        if (disposed) return
        const items: ApprovalItem[] = []
        for (const row of rows) {
          if (typeof row.id !== 'string' || typeof row.session_id !== 'string') continue
          items.push({
            id: row.id,
            sessionId: row.session_id,
            tool: typeof row.tool === 'string' ? row.tool : '',
            args: row.args,
            createdAt: typeof row.created_ms === 'number' ? row.created_ms : Date.now(),
          })
        }
        approvalQueue.getState().reconcile(items, busyRef.current)
      } catch (e) {
        console.error('[approval] 挂起审批拉取失败', e)
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 1500)
    return () => {
      disposed = true
      window.clearInterval(timer)
    }
  }, [])

  const head = items[0]
  const headId = head?.id

  // 队首换人（上一条已答/被剪）时清掉上一张卡的错误。
  useEffect(() => {
    setError(null)
  }, [headId])

  if (!sessionId || !head) return null

  const respond = async (allow: boolean) => {
    busyRef.current.add(head.id)
    setBusyId(head.id)
    setError(null)
    try {
      await invoke('pi_approval_decision', {
        id: head.id,
        allow,
        reason: allow ? undefined : '用户拒绝',
      })
      approvalQueue.getState().remove(head.id)
    } catch (e) {
      // 失败保留卡片（可重试）；后端可能已清理，下一轮对账仍会剪。
      setError(String(e))
    } finally {
      busyRef.current.delete(head.id)
      setBusyId(null)
    }
  }

  const busy = busyId === head.id

  return (
    <div className="flex flex-col gap-2" data-slot="approval-stack">
      <div className="rounded-(--composer-radius) bg-(--surface) p-3 shadow-sm">
        <div className="mb-1 flex items-center gap-2 text-xs text-(--text-3)">
          <span className="font-medium tracking-wide uppercase">{t('需要审批')}</span>
          <span className="font-mono">{head.tool}</span>
          {items.length > 1 && (
            <span className="ms-auto shrink-0 rounded-full bg-foreground/[0.06] px-2 py-0.5">
              {t('第')} 1 / {items.length} {t('个')}
            </span>
          )}
        </div>
        <p className="text-xs text-(--text-2)">{t('工具想执行一次操作。')}</p>
        <pre className="mt-2 max-h-32 overflow-auto rounded bg-black/[0.04] p-2 text-xs break-all whitespace-pre-wrap text-(--text-2)">
          {argsText(head.args)}
        </pre>
        <div className="mt-2 flex items-center gap-2">
          <button
            className="rounded-full bg-(--fl-accent) px-3 py-1 text-xs text-white disabled:opacity-50"
            disabled={busy}
            onClick={() => void respond(true)}
            type="button"
          >
            {t('允许一次')}
          </button>
          <button
            className="rounded-full border border-(--stroke-soft) px-3 py-1 text-xs text-(--text-2) disabled:opacity-50"
            disabled={busy}
            onClick={() => void respond(false)}
            type="button"
          >
            {t('拒绝')}
          </button>
        </div>
        {items.length > 1 && (
          <div className="mt-2 border-t border-(--stroke-soft) pt-1.5">
            {items.slice(1).map((item, index) => (
              <div
                className={cn('flex items-baseline gap-2 py-0.5 text-[11px] text-(--text-3)')}
                key={item.id}
              >
                <span className="w-6 shrink-0 tabular-nums">{index + 2}.</span>
                <span className="font-mono">{item.tool}</span>
                <span className="truncate opacity-70">{argsText(item.args).slice(0, 80)}</span>
              </div>
            ))}
          </div>
        )}
        {error !== null && (
          <p className="mt-2 text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
