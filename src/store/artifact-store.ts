/**
 * 产物注册表（hermes `store/artifacts.ts` 的宿主对偶，2026-12-02）。
 *
 * = 会话里生成的大块内容（HTML 页 / 大 SVG / 长代码）从消息流里提升出来，
 * 进入「产物」面板：全局列表 + 会话级列表、版本历史、点击预览。
 *
 * 语义照抄 hermes：
 * - **身份**：一个产物 = 一个 (session, slug) 对；slug = kind:language:title。
 *   模型在同一个会话里反复重写「同一个 dashboard」= 一个产物多版本。
 * - **记忆-only**：transcript 才是耐久副本；卡片每次渲染重新注册，刷新后
 *   注册表重建（不把 MB 级生成内容塞进 localStorage）。
 * - 上限：每会话 24 个产物 / 每产物 20 个版本（hermes 同款）。
 */
import { createStore, useStore } from 'zustand'

import {
  artifactContentHash,
  artifactSlug,
  type ArtifactDetection,
  type ArtifactKind
} from '@/hermes-mirror/lib/artifact-detect'

export interface ArtifactVersion {
  content: string
  createdAt: number
  hash: string
}

export interface ArtifactRecord {
  id: string
  sessionId: string
  slug: string
  kind: ArtifactKind
  language: string
  title: string
  createdAt: number
  updatedAt: number
  /** 从旧到新；最后一项 = 当前版本。 */
  versions: ArtifactVersion[]
}

const MAX_ARTIFACTS_PER_SESSION = 24
const MAX_VERSIONS_PER_ARTIFACT = 20

function recordId(sessionId: string, slug: string): string {
  return `${sessionId}::${slug}`
}

export type ArtifactViewMode = 'global' | 'session'

interface ArtifactState {
  /** sessionId → 该会话的产物（按 createdAt 排序）。 */
  registry: Record<string, ArtifactRecord[]>
  /** 产物面板当前选中的产物 id。 */
  activeId: string | null
  /** 视图模式：全局（左侧栏入口，带人格/会话筛选）| 会话（聊天记录钮，锁定当前会话）。 */
  viewMode: ArtifactViewMode
  /** 全局视图筛选：人格（bot profile）与会话 id。 */
  personaFilter: string | null
  sessionFilter: string | null
  setViewMode: (mode: ArtifactViewMode) => void
  setPersonaFilter: (profile: string | null) => void
  setSessionFilter: (sessionId: string | null) => void
  /** 注册一次渲染到的产物内容；相同 hash 不产生新版本。返回产物 id。 */
  register: (sessionId: string, detection: ArtifactDetection, content: string) => string
  select: (id: string | null) => void
  listForSession: (sessionId: string | null) => ArtifactRecord[]
  listAll: () => ArtifactRecord[]
  find: (id: string) => ArtifactRecord | null
}

export const artifactStore = createStore<ArtifactState>((set, get) => ({
  registry: {},
  activeId: null,
  viewMode: 'global',
  personaFilter: null,
  sessionFilter: null,

  register: (sessionId, detection, content) => {
    const slug = artifactSlug(detection)
    const id = recordId(sessionId, slug)
    const hash = artifactContentHash(content)
    const now = Date.now()
    const registry = { ...get().registry }
    const records = [...(registry[sessionId] ?? [])]
    const index = records.findIndex((record) => record.id === id)

    if (index < 0) {
      records.push({
        id,
        sessionId,
        slug,
        kind: detection.kind,
        language: detection.language,
        title: detection.title,
        createdAt: now,
        updatedAt: now,
        versions: [{ content, createdAt: now, hash }]
      })
    } else {
      const record = records[index]
      const last = record.versions.at(-1)

      if (last?.hash === hash) {
        // 同一份内容（重新渲染）——只刷新时间，不追加版本。
        records[index] = { ...record, updatedAt: now }
      } else {
        const versions = [...record.versions, { content, createdAt: now, hash }].slice(
          -MAX_VERSIONS_PER_ARTIFACT
        )
        records[index] = { ...record, updatedAt: now, versions }
      }
    }

    registry[sessionId] = records.slice(-MAX_ARTIFACTS_PER_SESSION)
    set({ registry })

    return id
  },

  select: (id) => set({ activeId: id }),
  setViewMode: (mode) => set({ viewMode: mode }),
  setPersonaFilter: (profile) => set({ personaFilter: profile, sessionFilter: null }),
  setSessionFilter: (sessionId) => set({ sessionFilter: sessionId }),

  listForSession: (sessionId) => (sessionId ? (get().registry[sessionId] ?? []) : []),

  listAll: () =>
    Object.values(get().registry)
      .flat()
      .sort((a, b) => b.updatedAt - a.updatedAt),

  find: (id) => {
    for (const records of Object.values(get().registry)) {
      const hit = records.find((record) => record.id === id)
      if (hit) return hit
    }
    return null
  }
}))

export function useArtifactStore<T>(selector: (s: ArtifactState) => T): T {
  return useStore(artifactStore, selector)
}
