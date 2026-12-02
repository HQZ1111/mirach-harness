/**
 * 排队消息（运行中提交的可见面）：**用 assistant-ui 原生 `MessageQueue`
 * 元素**渲染（2026-11-28 用户："队列的横幅不用，有原生的 ui 就用 ass 原生的"）。
 *
 * 宿主只做三件必做的事，不重做 UI：
 * - 文案注入（上游 en-only → zh：`N 条排队` / `当前回合结束后自动发送`）；
 * - 两个行内动作（hermes `queueSendNext`·`queueEdit` / ZCode `sendNow`·`edit`
 *   的对偶）：立即发送（`queue-bridge` → runtime 提队首 + 中断当前 run + drain）、
 *   退回来修改（出队 + 文本回填 composer）；
 * - 数据显示条件：**队列非空就渲染**（不再要求 isRunning——旧实现在收尾窗口
 *   整块消失，用户报"排队什么都没显示"）；`running` 传 null = 不要那条横幅。
 */
import { FC, useState } from 'react'
import { useStore } from 'zustand'
import { useAuiState } from '@assistant-ui/react'

import { useHostT } from '@/i18n/host'

import { MessageQueue } from './elements/message-queue'
import { sessionQueue, useSessionQueueItems } from './session-queue-store'
import { queueSendNow, requestComposerEdit } from './queue-bridge'

export const QueuedMessagesPanel: FC = () => {
  const t = useHostT()
  const isRunning = useAuiState((s) => s.thread.isRunning)
  const queued = useSessionQueueItems()
  const activeKey = useStore(sessionQueue, (s) => s.activeKey)
  const [error, setError] = useState<string | null>(null)

  if (queued.length === 0) return null

  return (
    <div data-slot="aui_message-queue-wrap" className="w-full max-w-none">
      <MessageQueue
        className="w-full max-w-none"
        // 用户不要运行中横幅：传 null 让元素不渲染那颗胶囊
        running={null}
        queued={queued}
        labels={{
          queued: (n) => `${n} ${t('条排队')}`,
          sendsWhen: isRunning ? t('当前回合结束后自动发送') : t('等待发送'),
          remove: () => t('移除排队消息'),
          sendNow: t('立即发送（中断当前回合）'),
          edit: t('退回来修改'),
        }}
        onSendNow={(id) => {
          setError(null)
          void queueSendNow(id).catch((e) =>
            setError(e instanceof Error ? e.message : String(e)),
          )
        }}
        onEdit={(id) => {
          setError(null)
          const item = queued.find((m) => m.id === id)
          if (!item) return
          try {
            sessionQueue.getState().remove(activeKey, id)
            requestComposerEdit(item.text)
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e))
          }
        }}
        onCancel={(id) => {
          setError(null)
          sessionQueue.getState().remove(activeKey, id)
        }}
      />
      {error && (
        <p className="text-destructive mt-1 px-1 text-[11px] leading-4 break-words" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
