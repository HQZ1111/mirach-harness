/**
 * 消息表情反应（hermes iMessage 式 tapback 的宿主本地对偶，2026-12-07）。
 *
 * pi 没有 message.react 后端行，所以宿主侧只做**本地表情**：按 durable
 * message id（= pi entryId；live 乐观行用提交 id）存一条用户反应，再点同
 * emoji 撤回。持久化 localStorage（跨重启保留），一个消息只留一个用户表情
 * （hermes `applyReaction` 同语义）。
 *
 * 键用 message id 而不是下标：分支/补页/TRIM 都不会错位。
 */
import { createStore, useStore } from 'zustand'

export const QUICK_REACTIONS = ['❤️', '👍', '👎', '😂', '‼️', '❓'] as const

const STORAGE_KEY = 'mirach:message-reactions.v1'

export interface LocalReaction {
  emoji: string
  at: number
}

interface Persisted {
  byMessage: Record<string, LocalReaction[]>
}

interface MessageReactionsState extends Persisted {
  toggle: (messageId: string, emoji: string) => void
  clear: (messageId: string) => void
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { byMessage: {} }
    const parsed = JSON.parse(raw) as Partial<Persisted>
    const byMessage: Record<string, LocalReaction[]> = {}
    for (const [id, list] of Object.entries(parsed.byMessage ?? {})) {
      if (!Array.isArray(list)) continue
      const valid = list.filter(
        (r): r is LocalReaction =>
          typeof r === 'object' && r !== null && typeof r.emoji === 'string',
      )
      if (valid.length > 0) byMessage[id] = valid
    }
    return { byMessage }
  } catch (e) {
    console.error('[reactions] localStorage 读取失败——按空表启动', e)
    return { byMessage: {} }
  }
}

function persist(byMessage: Record<string, LocalReaction[]>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ byMessage }))
  } catch (e) {
    console.error('[reactions] 持久化失败（本进程内仍生效）', e)
  }
}

export const messageReactions = createStore<MessageReactionsState>()((set, get) => ({
  ...load(),
  toggle: (messageId, emoji) => {
    if (!messageId || !emoji) return
    const current = get().byMessage[messageId] ?? []
    const same = current.some((r) => r.emoji === emoji)
    const next = { ...get().byMessage }
    if (same) delete next[messageId]
    else next[messageId] = [{ emoji, at: Date.now() }]
    persist(next)
    set({ byMessage: next })
  },
  clear: (messageId) => {
    const next = { ...get().byMessage }
    if (!(messageId in next)) return
    delete next[messageId]
    persist(next)
    set({ byMessage: next })
  },
}))

export const useMessageReactions = (messageId: string): LocalReaction[] =>
  useStore(messageReactions, (s) => s.byMessage[messageId]) ?? EMPTY

const EMPTY: LocalReaction[] = []
