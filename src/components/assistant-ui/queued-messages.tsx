/**
 * 排队消息面板（输入框**上方**，2026-11-28 用户："插话排队加入队列，完全都是
 * 错的什么都没显示，应该在输入框上面显示排队的话啊，然后点击发送能直接发送，
 * 而且还能退回来修改啊，仔细看看这部分 hermes 和 zcode 是怎么做的"）。
 *
 * 形态对齐 hermes `app/chat/composer/queue-panel.tsx`（StatusSection 行：
 * 序号 + 预览 + 行内动作）与 ZCode `v4/ConversationQueuePanel.tsx`（标题
 * 「待发送消息（N）」+ 立即 / 编辑 / 移除）。宿主差异（如实标注）：
 * - ZCode 有拖拽排序（dnd-kit）→ 宿主不做（pi 的排队是短命态，立即发送已
 *   覆盖"先发这条"的需求；hermes 也只提供 sendNext 不提供拖排）；
 * - ZCode 有编辑锁（跨窗口/设备）→ 宿主单进程单队列，无需锁。
 *
 * 行内动作（与 hermes 一一对应）：
 * - 立即发送（CornerDownLeft / hermes queueSendNext·queueSend）：忙则中断
 *   当前回合，条目提到队首后由 drain 发出；
 * - 引导（Navigation / hermes queueSteer「引导 — 立即修正当前回合」）：仅
 *   **运行中**出现，把文本注入当前 run，不中断；
 * - 编辑（Pencil / hermes queueEdit）：条目出队并退回输入框（composer）；
 * - 移除（X / hermes dismiss）。
 *
 * 显示条件 = **队列非空**（不再要求 isRunning——此前 `!isRunning` 直接
 * return null，收尾窗口里排队消息在界面上完全消失，用户实报"什么都没显示"）。
 */
import { FC, useState } from 'react'
import { useStore } from 'zustand'
import { useAuiState } from '@assistant-ui/react'
import { CornerDownLeft, Navigation, Pencil, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  sessionQueue,
  useSessionQueueItems,
  type QueuedMessage,
} from './session-queue-store'
import { queueSendNow, queueSteer, requestComposerEdit } from './queue-bridge'

const IconButton: FC<{
  label: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}> = ({ label, onClick, disabled, children }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className="text-(--text-4) hover:bg-(--hover-wash) hover:text-(--text-1) grid size-6 shrink-0 place-items-center rounded-[7px] transition-colors disabled:pointer-events-none disabled:opacity-40"
  >
    {children}
  </button>
)

export const QueuedMessagesPanel: FC = () => {
  const isRunning = useAuiState((s) => s.thread.isRunning)
  const queued = useSessionQueueItems()
  const activeKey = useStore(sessionQueue, (s) => s.activeKey)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (queued.length === 0) return null

  const runAction = (id: string, action: (id: string) => Promise<void> | void): void => {
    setError(null)
    setBusyId(id)
    Promise.resolve(action(id))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusyId(null))
  }

  const edit = (item: QueuedMessage): void => {
    setError(null)
    try {
      sessionQueue.getState().remove(activeKey, item.id)
      requestComposerEdit(item.text)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section
      data-slot="aui_message-queue"
      aria-label="排队消息"
      className="w-full max-w-none"
    >
      <div className="text-(--text-4) mb-1 flex items-baseline justify-between px-1 text-[11px]">
        <span data-slot="queue-count">{queued.length} 条排队</span>
        <span>{isRunning ? '当前回合结束后自动发送' : '等待发送'}</span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {queued.map((item, index) => (
          <li
            key={item.id}
            data-slot="queue-item"
            className={cn(
              'border-(--stroke) flex items-center gap-2 rounded-[10px] border bg-(--surface) py-1 pr-1.5 pl-2',
              busyId === item.id && 'opacity-60',
            )}
          >
            <span className="text-(--text-4) w-3 shrink-0 text-[11px] tabular-nums">
              {index + 1}
            </span>
            <span
              className="text-(--text-2) min-w-0 flex-1 truncate text-[12.5px]"
              title={item.text}
            >
              {item.text}
            </span>
            {isRunning && (
              <IconButton
                label="引导当前回合（不中断）"
                disabled={busyId !== null}
                onClick={() => runAction(item.id, (id) => queueSteer(id))}
              >
                <Navigation className="size-[var(--size-icon-md)]" />
              </IconButton>
            )}
            <IconButton
              label="立即发送（中断当前回合）"
              disabled={busyId !== null}
              onClick={() => runAction(item.id, (id) => queueSendNow(id))}
            >
              <CornerDownLeft className="size-[var(--size-icon-md)]" />
            </IconButton>
            <IconButton
              label="退回来修改"
              disabled={busyId !== null}
              onClick={() => edit(item)}
            >
              <Pencil className="size-[var(--size-icon-md)]" />
            </IconButton>
            <IconButton
              label="移除"
              disabled={busyId !== null}
              onClick={() => {
                setError(null)
                sessionQueue.getState().remove(activeKey, item.id)
              }}
            >
              <X className="size-[var(--size-icon-md)]" />
            </IconButton>
          </li>
        ))}
      </ul>
      {error && (
        <p
          className="text-destructive mt-1 px-1 text-[11px] leading-4 break-words"
          role="alert"
        >
          {error}
        </p>
      )}
    </section>
  )
}
