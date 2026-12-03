/**
 * 会话域投影的三件套（TODO / 终端作业 / 计划 / 子代理 / 本任务改动）：
 * 每个会话一份桶 + 当前焦点值。
 *
 * 背景（2026-12-03 用户："不同会话显示一样"）：这些 store 原来只有单个
 * 投影，事件来自任意后台 run 都写同一格，切会话时旧值先留在屏幕上、慢
 * 响应还会把 A 的数据落到 B 头上。ZCode 的面板按 sessionId 查询，天然
 * 分开；宿主改用同样的按会话分桶：
 *
 * - `activate(id)`：切焦点；命中缓存立即显示，否则清空等拉取；
 * - `commit(id, value)`：写该会话桶；只有它是焦点时才同步顶层 `value`；
 * - 渲染读取 `active === id ? value : empty`——切会话的第一帧就看不到
 *   上一个会话的气泡（不用等 effect/网络）。
 *
 * 桶上限 20（最久未命中的非焦点键淘汰）；会话删除时 `clear(id)`。
 */
import { useStore } from 'zustand'
import type { StoreApi } from 'zustand'

export interface SessionScopedSlice<T> {
  /** 当前焦点会话；null = New Chat / 无会话 */
  active: string | null
  /** 每会话桶（切回来先显示缓存，随后刷新覆盖） */
  bySession: Record<string, T>
  /** 焦点会话的值（渲染兼容旧字段） */
  value: T
}

const MAX_BUCKETS = 20

export const scopedInit = <T>(empty: T): SessionScopedSlice<T> => ({
  active: null,
  bySession: {},
  value: empty,
})

/** 切换焦点（幂等；命中桶 = 立即恢复，不命中 = 空态等刷新）。 */
export function scopedActivate<T>(
  state: SessionScopedSlice<T>,
  sessionId: string | null,
  empty: T,
): Partial<SessionScopedSlice<T>> {
  if (state.active === sessionId) return {}
  return {
    active: sessionId,
    value: sessionId === null ? empty : (state.bySession[sessionId] ?? empty),
  }
}

function putBucket<T>(
  bySession: Record<string, T>,
  sessionId: string,
  next: T,
): Record<string, T> {
  const entries = Object.entries(bySession).filter(([key]) => key !== sessionId)
  entries.push([sessionId, next])
  while (entries.length > MAX_BUCKETS) entries.shift()
  return Object.fromEntries(entries)
}

/**
 * 提交某会话的值。`sessionId` 省略 = 当前焦点；活动会话为 null 且未指明
 * 会话时只写顶层（单测/未聚焦调用的兼容路径）。
 */
export function scopedCommit<T>(
  state: SessionScopedSlice<T>,
  sessionId: string | null | undefined,
  next: T,
): Partial<SessionScopedSlice<T>> {
  const sid = sessionId === undefined ? state.active : sessionId
  if (sid === null) return { value: next }
  return {
    bySession: putBucket(state.bySession, sid, next),
    ...(state.active === sid ? { value: next } : {}),
  }
}

/** 清某会话桶；省略 = 清全部（会话域整体重置）。 */
export function scopedClear<T>(
  state: SessionScopedSlice<T>,
  empty: T,
  sessionId?: string,
): Partial<SessionScopedSlice<T>> {
  if (sessionId === undefined) return { active: null, bySession: {}, value: empty }
  const bySession = { ...state.bySession }
  delete bySession[sessionId]
  return {
    bySession,
    ...(state.active === sessionId ? { value: empty, active: null } : {}),
  }
}

/** 渲染读取：只有焦点命中才给值（切换首帧即隔离）。 */
export function useSessionScoped<T>(
  store: StoreApi<SessionScopedSlice<T>>,
  sessionId: string | null,
  empty: T,
): T {
  return useStore(store, (state) => (state.active === sessionId ? state.value : empty))
}
