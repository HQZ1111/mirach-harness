/**
 * 本任务改动摘要桥（rpi #489 part B 的宿主消费面，2026-11-30）：
 * `pi_task_change_summary` → 引擎的 `rpi_agent::task_change_summary` 投影
 * （会话自己的 edit/write 等 mutating 工具，从 `details.diff` 数 +/− 行）。
 *
 * **与 gitBridge 的区别**：gitBridge = 整个工作区相对 HEAD 的改动（用户手改的
 * 也算）；本桥 = **本任务**（本会话工具链）动过的文件——ZCode
 * `activeTaskChangeSummary` 的宿主对偶（git 弹窗的「本会话文件」预选 / 标记）。
 */
import { invoke } from '@tauri-apps/api/core'
import { createStore, useStore } from 'zustand'

export interface TaskChangedFile {
  path: string
  added: number
  removed: number
}

export interface TaskChangeSummary {
  files: number
  additions: number
  deletions: number
  items: TaskChangedFile[]
}

/** 路径归一（比对 git 列表与任务摘要）：反斜杠→斜杠、去 ./ 前缀与尾斜杠。 */
export function normalizeTaskPath(path: string): string {
  return path
    .trim()
    .split(String.fromCharCode(92)).join('/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '')
  // 说明：只做词法归一，不碰文件系统（两边的路径来源不同层）。
}

/** 任务摘要里的路径可能是绝对路径（工具原样），git 列表是仓库相对路径：
 *  逐段后缀匹配（绝对路径的尾段 == 相对路径），不做文件系统解析。 */
export function isTaskPath(
  taskPaths: ReadonlySet<string>,
  candidate: string,
): boolean {
  const normalized = normalizeTaskPath(candidate)
  if (taskPaths.has(normalized)) return true
  for (const taskPath of taskPaths) {
    if (taskPath.endsWith('/' + normalized)) return true
  }
  return false
}

const asNumber = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null

/** 严格解析 IPC 返回；形状非法 → console.error + null（不渲染）。 */
export function parseTaskChangeSummary(raw: unknown): TaskChangeSummary | null {
  if (typeof raw !== 'object' || raw === null) {
    console.error('[task-changes] 返回形状非法——丢弃', raw)
    return null
  }
  const r = raw as Record<string, unknown>
  const files = asNumber(r.files)
  const additions = asNumber(r.additions)
  const deletions = asNumber(r.deletions)
  const items = Array.isArray(r.items)
    ? r.items.flatMap((item) => {
        if (typeof item !== 'object' || item === null) return []
        const row = item as Record<string, unknown>
        const path = typeof row.path === 'string' ? row.path : null
        const added = asNumber(row.added)
        const removed = asNumber(row.removed)
        if (path === null || added === null || removed === null) {
          console.error('[task-changes] 行形状非法——跳过', item)
          return []
        }
        return [{ path, added, removed }]
      })
    : []
  if (files === null || additions === null || deletions === null) {
    console.error('[task-changes] 字段缺失/非法——丢弃', raw)
    return null
  }
  return { files, additions, deletions, items }
}

interface TaskChangesState {
  summary: TaskChangeSummary | null
  /** 本任务改动路径集合（归一化）——git 列表行标记用。 */
  paths: ReadonlySet<string>
  refresh: () => Promise<void>
  reset: () => void
}

export const taskChangesBridge = createStore<TaskChangesState>((set) => ({
  summary: null,
  paths: new Set<string>(),
  refresh: async () => {
    try {
      const parsed = parseTaskChangeSummary(await invoke<unknown>('pi_task_change_summary'))
      set({
        summary: parsed,
        paths: new Set((parsed?.items ?? []).map((item) => normalizeTaskPath(item.path))),
      })
    } catch (e) {
      console.error('[task-changes] 拉取失败', e)
    }
  },
  reset: () => set({ summary: null, paths: new Set<string>() }),
}))

export const useTaskChanges = () => useStore(taskChangesBridge)
