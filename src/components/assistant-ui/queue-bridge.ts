/**
 * 排队消息的动作桥（队列面板 ↔ runtime / composer）。
 *
 * 面板（`queued-messages.tsx`）在 thread footer 里，runtime 与 composer 在别的
 * 子树——按宿主既有手法（preview-opener / checkpointBridge 同款）用模块级
 * 登记表传话，避免把 runtime 内部函数塞进 store。
 *
 * 三个动作的语义（对照 hermes `queue-panel.tsx` 与 ZCode
 * `ConversationQueuePanel` 的行内动作）：
 * - `sendNow`：hermes `queueSendNext` / ZCode `queue.sendNow`（"stop 当前 +
 *   消费该项"）——把该项提到队首、忙则中断当前 run，然后交给 drain 发。
 * - `steer`：hermes `queueSteer`（"引导 — 立即修正当前回合"）——**不**中断
 *   run，把文本注入当前 run 的下一个工具批次后（`pi_steer`），条目出队。
 * - `edit`：hermes `queueEdit`（"编辑"）——条目出队并**退回输入框**（ZCode
 *   `onEditItem` 的 composer 编辑态），用户改完再自行发送。
 */
export interface QueueBridge {
  /** 立即发送排队项（中断当前 run 后按队首消费）。 */
  sendNow: (id: string) => Promise<void>
  /** 引导当前回合（注入活跃 run，不中断；仅运行中且纯文本可用）。 */
  steer: (id: string) => Promise<void>
}

let handlers: QueueBridge | null = null

export function setQueueBridge(next: QueueBridge | null): void {
  handlers = next
}

export function queueSendNow(id: string): Promise<void> {
  if (!handlers) {
    return Promise.reject(new Error('[queue] runtime 尚未就绪——无法立即发送'))
  }
  return handlers.sendNow(id)
}

export function queueSteer(id: string): Promise<void> {
  if (!handlers) {
    return Promise.reject(new Error('[queue] runtime 尚未就绪——无法引导'))
  }
  return handlers.steer(id)
}

/** composer 侧登记「把文本放进输入框并聚焦」的实现（队列项「退回来修改」）。 */
let composerTextHandler: ((text: string) => void) | null = null

export function setComposerTextHandler(next: ((text: string) => void) | null): void {
  composerTextHandler = next
}

export function requestComposerEdit(text: string): void {
  if (!composerTextHandler) {
    throw new Error('[queue] composer 尚未就绪——无法退回修改')
  }
  composerTextHandler(text)
}
