/**
 * 引擎工具审批的待答队列（2026-12-02）。
 *
 * 此前是全局单队列 + `fixed inset-0` 模态只渲染 `items[0]`：并行工具审批
 * 会静默堆在模态后面（不显示总数），后台会话的审批会盖住前台会话，刷新即
 * 丢卡（工具等满 600s 被按拒绝处理）。现在按 **sessionId 分桶**，各会话的
 * transcript 自己渲染（`approval-stack.tsx`），一眼能看到同类还有几个。
 *
 * 真相仍在 Rust（`pi_approvals_pending` 投影）：本 store 只做展示缓存，
 * reconcile 用后端全量剪掉超时/他窗已答的残留卡（busy 中的卡有宽限，
 * 防止应答在途时被剪掉又跳回来）。
 */
import { createStore } from 'zustand'

export interface ApprovalItem {
  id: string
  sessionId: string
  tool: string
  args: unknown
  createdAt: number
}

interface ApprovalQueueState {
  bySession: Record<string, ApprovalItem[]>
  /** 收到一条引擎审批（事件或补拉）。重复 id 不重复入队。 */
  enqueue: (item: ApprovalItem) => void
  /** 应答落账后移除。 */
  remove: (id: string) => void
  /**
   * 与后端全量对账：`rows` 为准，保留 `keepIds`（应答在途）里后端暂未反映的。
   * 新行按在原会话末尾追加；已有行保留原位置。
   */
  reconcile: (rows: ApprovalItem[], keepIds: ReadonlySet<string>) => void
  /** 会话删除时清桶。 */
  clearSession: (sessionId: string) => void
}

const withoutId = (bucket: ApprovalItem[] | undefined, id: string) =>
  (bucket ?? []).filter((item) => item.id !== id)

export const approvalQueue = createStore<ApprovalQueueState>((set) => ({
  bySession: {},
  enqueue: (item) =>
    set((state) => {
      const bucket = state.bySession[item.sessionId] ?? []
      if (bucket.some((row) => row.id === item.id)) {
        // 补拉可能带更新的 args/tool（同一 id 不会变，但保持幂等更新）。
        return {
          bySession: {
            ...state.bySession,
            [item.sessionId]: bucket.map((row) => (row.id === item.id ? { ...row, ...item } : row)),
          },
        }
      }
      return { bySession: { ...state.bySession, [item.sessionId]: [...bucket, item] } }
    }),
  remove: (id) =>
    set((state) => {
      const next: Record<string, ApprovalItem[]> = {}
      for (const [sessionId, bucket] of Object.entries(state.bySession)) {
        const kept = withoutId(bucket, id)
        if (kept.length > 0) next[sessionId] = kept
      }
      return { bySession: next }
    }),
  reconcile: (rows, keepIds) =>
    set((state) => {
      const existingById = new Map<string, ApprovalItem>()
      for (const bucket of Object.values(state.bySession)) {
        for (const item of bucket) existingById.set(item.id, item)
      }
      const next: Record<string, ApprovalItem[]> = {}
      const push = (item: ApprovalItem) => {
        next[item.sessionId] = [...(next[item.sessionId] ?? []), item]
      }
      for (const row of rows) {
        // 后端顺序（HashMap）不稳定：沿用本地 createdAt，新行取后端时间。
        push({ ...row, createdAt: existingById.get(row.id)?.createdAt ?? row.createdAt })
      }
      for (const item of existingById.values()) {
        if (!keepIds.has(item.id)) continue
        if (!next[item.sessionId]?.some((row) => row.id === item.id)) push(item)
      }
      for (const bucket of Object.values(next)) bucket.sort((a, b) => a.createdAt - b.createdAt)
      return { bySession: next }
    }),
  clearSession: (sessionId) =>
    set((state) => {
      if (!(sessionId in state.bySession)) return state
      const next = { ...state.bySession }
      delete next[sessionId]
      return { bySession: next }
    }),
}))

export const useApprovalQueue = approvalQueue

// dev 期实机注入入口（HMR 后页面里再 import 会拿到另一个 store 实例；
// 单测无 window，靠 typeof 守卫）。
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as { __approvalQueue?: typeof approvalQueue }).__approvalQueue = approvalQueue
}
