/**
 * TAIL HYDRATION（hermes `store/transcript-tail` + `app/chat/transcript-backfill`
 * 的宿主对偶，2026-11-19 性能轮）。
 *
 * ## 为什么
 *
 * 旧水合 = `pi_get_messages` 全量。巨会话（11MB / 2036 条条目）一次水合
 * 冷 3.9s / 热 0.6s（纯 IPC 载荷），切页签/切 bot 都要等它。hermes 的做法：
 * 首屏只拉**最新一页**（256 行），「显示更早」再按需补页。
 *
 * ## 口径
 *
 * - 页 = 引擎 `SessionTree::transcript_page(limit, before_id)`：从分支尾部
 *   往回切，`beforeId` = 上一页最老条目 id（None = 最新页）；
 * - `entryIds` 逐条对应消息——行 id 用它（`msg-<entryId>-<role>`），跨页
 *   prepend 时 React key / 树节点身份不漂移；
 * - 时间线标记（模型切换/压缩）用 `beforeMessageIndexFromEnd`（之后还剩几条
 *   user|assistant）定位：本地落点 = 已加载条数 − FromEnd，与是否加载了
 *   头部无关；
 * - 补页守卫：响应回来时会话已切走 → 丢弃；空页 → hasMore 归 false。
 *
 * ## 失败语义（规矩 12）
 *
 * 首屏页失败照常 throw（调用方本来就 await 水合，失败要可见）；补页失败
 * `console.error` + 返回 0，保留已加载内容，下次点击重试。
 */
import { invoke } from '@tauri-apps/api/core'
import { createStore, useStore } from 'zustand'

import {
  hydratePiMessages,
  usageFromPiMessages,
} from './pi-hydrate'
import type { TurnMessage, TurnUsage } from './turn-actor'

/** 一页的原始条目数（`pi_get_messages_page.limit` 缺省值，与 hermes 同量级）。 */
export const TRANSCRIPT_PAGE_SIZE = 128

interface MessagesPageWire {
  messages?: Record<string, unknown>[]
  entryIds?: string[]
  hasMore?: boolean
  leafId?: unknown
  /** 仅预览面（pi_peek_session_tail）带出：会话 header id */
  sessionId?: unknown
}

interface TranscriptTailState {
  /** 当前 tail 快照对应的会话 id */
  sessionId: string | null
  /** 下一页更老一页的 `before` 游标（当前已加载最老条目 id） */
  oldestEntryId: string | null
  /** 后端还有更老条目 */
  hasMore: boolean
  /** 补页请求在途（按钮 / 滚顶节流） */
  loading: boolean
  /** 已加载页的账本（oldest→newest），retention 用：每页投影后的消息条数
   *  与页首条目 id。 */
  pages: readonly { messages: number; firstEntryId: string | null }[]
  /** 引擎装配在途（peek 已画、pi_open_session 未返回）——composer 上方
   *  如实提示「正在准备会话」，避免用户对着可输入但发不出去的界面干等。 */
  engineAttaching: boolean
}

const emptyTail: TranscriptTailState = {
  sessionId: null,
  oldestEntryId: null,
  hasMore: false,
  loading: false,
  pages: [],
  engineAttaching: false,
}

/** 保留窗口：滚离顶部（往下滚）后只留最近 N 页历史，其余从 actor store
 *  释放（hermes boundRetainedTranscript 的宿主对偶）。再上滚时按游标重新
 *  补页，内容不丢。 */
const RETAINED_PAGES = 3
let lastTrimAt = 0

export const transcriptTailStore = createStore<TranscriptTailState>(() => emptyTail)
/** 水合回调：type 用 TurnEvent 的形态，由调用方交给 XState actor。 */
export interface TranscriptHydrator {
  send(
    event:
      | { type: 'HYDRATE'; messages: TurnMessage[]; usage?: TurnUsage | null }
      | { type: 'PREPEND_HISTORY'; messages: TurnMessage[] }
      | { type: 'TRIM_HISTORY'; keep: number },
  ): void
}

/** 当前 runtime 的 actor 注册表（thread.aui 的「显示更早」经此提交补页）。 */
let registeredActor: TranscriptHydrator | null = null

/**
 * 最近一次**发起**水合的目标会话（不是“已写入”的那个）。
 *
 * 为什么需要单独一个字段：`transcriptTailStore.sessionId` 是在 hydrate **写
 * 完之后**才更新的，拿它做在途校验永远成立（它还没被改）——挡不住竞态。
 *
 * 竞态场景（2026-11-27 用户实报「切换会话后内容就没了，丢会话内容，切换
 * 后又出现一部分」）：
 *   1. 点会话 A → pi_open_session(A) 完成 → 发起 hydrateTranscriptTail(A)
 *   2. 用户又点 B → pi_open_session(B) 插队执行（引擎单 handle）
 *   3. A 的 pi_get_messages_page 返回时，引擎已经切到 B：拿到的其实是 **B 的
 *      尾页**，却按 A 写进 actor → 新会话内容被旧请求覆盖/掺混。
 *
 * 守卫：每次发起时记下（会话 id + 序号），返回后比对——不是最新一次就把
 * 结果丢掉，不写 actor、不写 store。
 */
let hydratingFor: { sessionId: string | null; seq: number } | null = null
let hydrateSeq = 0

/**
 * 上一次预览**已经写进 actor** 的条目 id。引擎页与它逐条相同 = 预览就是最终
 * 内容：跳过 HYDRATE 的整段替换（128 条消息的重建 + 重渲染实测 300ms+），
 * 只更新分页元数据。不同（打开期间 run 追加过 / 分支变了）才重水合。
 */
let previewAppliedIds: string[] | null = null

/**
 * 预览对引擎页的覆盖程度：
 *  - `'exact'`：逐条相同（屏幕已是最终内容，不做消息动作）；
 *  - `n > 0`：已显示的是页尾，只缺头部 n 条（前插 n 条）；
 *  - `null`：对不上（预览后有追加 / 分支变化 / 没有预览），整段重水合。
 */
export function previewCoverage(
  preview: readonly string[] | null,
  pageIds: readonly string[],
): 'exact' | number | null {
  if (preview === null || preview.length === 0 || preview.length > pageIds.length) return null
  const offset = pageIds.length - preview.length
  if (!preview.every((id, i) => id === pageIds[offset + i])) return null
  return offset === 0 ? 'exact' : offset
}

export function registerTranscriptActor(actor: TranscriptHydrator): void {
  registeredActor = actor
}

/** 最新一页 -> actor HYDRATE（会话打开 / 分支切换 / fork 后重水合共用）。
 *
 * 返回是否**真的写入**（false = 已被更新的切换取代，结果已丢弃）——调用方
 * 据此决定要不要继续做后续动作（如滚动恢复），避免替别人的会话设滚动位。 */
export async function hydrateTranscriptTail(
  actor: TranscriptHydrator,
  sessionId: string | null,
): Promise<boolean> {
  const mySeq = ++hydrateSeq
  hydratingFor = { sessionId, seq: mySeq }
  const page = await invoke<MessagesPageWire>('pi_get_messages_page', {
    limit: TRANSCRIPT_PAGE_SIZE,
  })
  // 在途期间又发起了新的切换 → 本次结果作废（不写 actor / 不写 store）。
  // 注意：这是**正常**的取消路径（用户快速连点会话），不报错。
  if (hydratingFor?.seq !== mySeq) {
    return false
  }
  // **身份校验**（2026-11-28 宿主审查实锤）：`pi_get_messages_page` 读的是引擎
  // **当前 live 会话**的分页（pi_session.rs `messages_page` → `self.live()`），
  // 不是"按 sessionId 读"。若引擎的活动会话在两次调用之间被**别的调用方**换掉
  // （双对话分栏 / 机器人面板 / 群聊驱动的 `pi_open_session`），这里拿到的就是
  // 别的会话的尾页——写进本 actor 就是"内容串台/切一次会话内容变了"。上面的
  // seq 守卫只覆盖"又发起了新的水合"，覆盖不到这类外部切换。比对引擎活动
  // 会话 id；不符 = 丢弃本次结果（会话行保持选中，再次交互会重新水合）。
  if (sessionId) {
    try {
      const st = await invoke<{ sessionId: string | null }>('pi_get_state')
      if (st?.sessionId && st.sessionId !== sessionId) {
        console.error(
          `[transcript] 水合结果与引擎活动会话不符——丢弃（防串台）：want=${sessionId} got=${st.sessionId}`,
        )
        return false
      }
    } catch (e) {
      console.error('[transcript] 水合身份校验失败（继续写入）', e)
    }
  }
  const wire = Array.isArray(page?.messages) ? page.messages : []
  const messages = hydratePiMessages(wire, page?.entryIds)
  const pageIds = page?.entryIds ?? []
  // 预览已画在屏幕上：引擎页若只是「同一分支 + 更早的头部」，只前插缺失的
  // 前缀（PREPEND），不动已显示的行；逐条相同则什么都不做。整段替换（重建
  // 128 条消息 + 重渲染）是切会话里最大的一段主线程占用，只在真正不一致
  //（预览后有追加 / 分支变了）时做。
  const coverage = previewCoverage(previewAppliedIds, pageIds)
  const prefixCount = typeof coverage === 'number' ? coverage : 0
  previewAppliedIds = null
  if (prefixCount > 0) {
    actor.send({
      type: 'PREPEND_HISTORY',
      messages: messages.slice(0, prefixCount),
    })
  } else if (coverage !== 'exact') {
    actor.send({
      type: 'HYDRATE',
      messages,
      usage: usageFromPiMessages(wire),
    })
  }
  const prevPages = transcriptTailStore.getState().pages
  transcriptTailStore.setState({
    sessionId,
    oldestEntryId: page?.entryIds?.[0] ?? null,
    hasMore: page?.hasMore === true && wire.length > 0,
    loading: false,
    pages:
      prefixCount > 0
        ? [
            { messages: prefixCount, firstEntryId: pageIds[0] ?? null },
            ...prevPages,
          ]
        : [{ messages: messages.length, firstEntryId: page?.entryIds?.[0] ?? null }],
    engineAttaching: false,
  })
  return true
}

/** 组件订阅：引擎装配是否在途（composer 上方提示）。 */
export const useEngineAttaching = () =>
  useStore(transcriptTailStore, (s) => s.engineAttaching)

/** 切换/恢复路径使用：标记引擎装配在途 / 结束。 */
export function setEngineAttaching(attaching: boolean): void {
  transcriptTailStore.setState({ engineAttaching: attaching })
}

/**
 * 「显示更早」：向后端要更老的一页并前插。返回是否真的加进了行（false =
 * 没有更老内容 / 在途 / 会话已切走 / 失败）。
 */
export async function loadOlderTranscript(): Promise<boolean> {
  const tail = transcriptTailStore.getState()
  if (!tail.hasMore || !tail.oldestEntryId || tail.loading) return false
  const actor = registeredActor
  if (!actor) {
    console.error('[transcript] 补页被请求但 runtime actor 未注册——跳过')
    return false
  }
  const requestedFor = tail.sessionId
  transcriptTailStore.setState({ loading: true })
  let page: MessagesPageWire
  try {
    page = await invoke<MessagesPageWire>('pi_get_messages_page', {
      before: tail.oldestEntryId,
      limit: TRANSCRIPT_PAGE_SIZE,
    })
  } catch (e) {
    transcriptTailStore.setState({ loading: false })
    console.error('[transcript] 更早消息补页失败（保留已加载内容，可重试）', e)
    return false
  }
  // 过期响应守卫：拉取期间会话已切走 -> 丢弃
  if (transcriptTailStore.getState().sessionId !== requestedFor) return false
  const wire = Array.isArray(page?.messages) ? page.messages : []
  if (wire.length === 0) {
    transcriptTailStore.setState({ hasMore: false, loading: false })
    return false
  }
  actor.send({
    type: 'PREPEND_HISTORY',
    messages: hydratePiMessages(wire, page?.entryIds),
  })
  transcriptTailStore.setState({
    oldestEntryId: page?.entryIds?.[0] ?? tail.oldestEntryId,
    hasMore: page?.hasMore === true,
    loading: false,
    pages: [
      {
        messages: hydratePiMessages(wire, page?.entryIds).length,
        firstEntryId: page?.entryIds?.[0] ?? null,
      },
      ...tail.pages,
    ],
  })
  return true
}

/**
 * 保留窗口回收（滚离顶部后调用）：把最老的历史页从 actor store 释放，
 * 只留最近 `RETAINED_PAGES` 页；光标随保留窗首条推进。用户再上滚时
 * `loadOlderTranscript` 会按游标重新补回，内容不丢（只重读磁盘）。
 */
export function releaseTranscriptHistory(): void {
  const tail = transcriptTailStore.getState()
  if (!tail.hasMore || tail.loading) return
  if (tail.pages.length <= RETAINED_PAGES) return
  const now = Date.now()
  if (now - lastTrimAt < 1200) return
  const pages = tail.pages.slice(-RETAINED_PAGES)
  const keep = pages.reduce((n, p) => n + p.messages, 0)
  const actor = registeredActor
  if (!actor || keep <= 0) return
  lastTrimAt = now
  actor.send({ type: 'TRIM_HISTORY', keep })
  transcriptTailStore.setState({
    pages,
    oldestEntryId: pages[0]?.firstEntryId ?? tail.oldestEntryId,
  })
}

/**
 * 把当前会话的完整历史补进 store（Tail 水合后只有尾部一页）。
 *
 * 仅用于显式全量消费面（导出 Markdown 等）：逐页 loadOlderTranscript 直到
 * `hasMore=false`；页数上限 64（≈1.6 万条消息）防死循环，超限如实报错。
 * 失败向上传播（调用方决定是否按已加载内容继续）。
 */
export async function ensureFullTranscript(): Promise<void> {
  let guard = 0
  while (transcriptTailStore.getState().hasMore) {
    if (guard >= 64) {
      throw new Error('历史超过 64 页仍未读完——放弃全量加载')
    }
    if (!(await loadOlderTranscript())) return
    guard += 1
  }
}

type PeekResult = {
  messages: TurnMessage[]
  entryIds: string[]
  hasMore: boolean
  sessionId: string | null
}

/** 悬停预取缓存：短 TTL（文件可能刚追加）+ 小容量（只服务"马上要点"的
 *  那几行）。键含 limit，避免预览页大小不同时串用。 */
const PEEK_CACHE_TTL_MS = 60_000
const PEEK_CACHE_LIMIT = 8
const peekCache = new Map<string, { at: number; data: PeekResult }>()
const peekInFlight = new Map<string, Promise<PeekResult | null>>()
/** 已预取过的 path（Robrix `has_been_shown`：行第一次可见只做一次）。 */
const prefetchedPaths = new Set<string>()
const peekKey = (path: string, limit: number): string => `${limit}\u0000${path}`

/** 会话面板关闭：丢掉它的预取缓存（重开时文件可能已变，重新读更稳）。 */
export function clearPrefetchedPeek(path: string): void {
  prefetchedPaths.delete(path)
  const suffix = `\u0000${path}`
  for (const key of [...peekCache.keys()]) {
    if (key.endsWith(suffix)) peekCache.delete(key)
  }
  for (const key of [...peekInFlight.keys()]) {
    if (key.endsWith(suffix)) peekInFlight.delete(key)
  }
}

function rememberPeek(key: string, data: PeekResult): void {
  peekCache.delete(key)
  peekCache.set(key, { at: Date.now(), data })
  while (peekCache.size > PEEK_CACHE_LIMIT) {
    const oldest = peekCache.keys().next().value
    if (oldest === undefined) break
    peekCache.delete(oldest)
  }
}

/** 悬停预取（Robrix 房间行可见即预分页的宿主对偶，2026-12-11）：行
 *  pointerenter 250ms 后触发；结果进短 TTL 缓存，点击时的 peekTranscriptTail
 *  直接命中。失败静默（正式水合仍会走）。 */
export function prefetchTranscriptPeek(path: string, limit = TRANSCRIPT_PAGE_SIZE): void {
  if (!path) return
  if (prefetchedPaths.has(path)) return
  const key = peekKey(path, limit)
  const hit = peekCache.get(key)
  if (hit && Date.now() - hit.at <= PEEK_CACHE_TTL_MS) return
  if (peekInFlight.has(key)) return
  const pending = peekTranscriptTail(path, limit)
    .then((data) => {
      peekInFlight.delete(key)
      if (data) {
        // 成功才记“已预取”：失败/空页保留给悬停重试。
        prefetchedPaths.add(path)
        rememberPeek(key, data)
      }
      return data
    })
    .catch((e) => {
      peekInFlight.delete(key)
      console.error('[transcript] 会话尾部预取失败', e)
      return null
    })
  peekInFlight.set(key, pending)
}

/**
 * 文件尾预览（**不依赖引擎打开**，大会话秒开第二步）：
 * 读 JSONL 尾部一页，沿 parentId 回溯当前叶分支并裁到轮首。
 * 失败返回 null（等引擎打开后的正式水合兜底，错误已 console 可见）。
 *
 * 悬停预取命中直接返回；同一 path 的预取在途时等待它，避免双读。
 */
export async function peekTranscriptTail(path: string, limit = TRANSCRIPT_PAGE_SIZE): Promise<PeekResult | null> {
  const key = peekKey(path, limit)
  const hit = peekCache.get(key)
  if (hit) {
    if (Date.now() - hit.at <= PEEK_CACHE_TTL_MS) return hit.data
    peekCache.delete(key)
  }
  const pending = peekInFlight.get(key)
  if (pending) return pending

  let page: MessagesPageWire
  try {
    page = await invoke<MessagesPageWire>('pi_peek_session_tail', {
      path,
      limit,
    })
  } catch (e) {
    console.error('[transcript] 会话尾部预览失败（等引擎打开后水合）', e)
    return null
  }
  const wire = Array.isArray(page?.messages) ? page.messages : []
  if (wire.length === 0) return null
  const result: PeekResult = {
    messages: hydratePiMessages(wire, page?.entryIds),
    entryIds: Array.isArray(page?.entryIds) ? page.entryIds : [],
    hasMore: page?.hasMore === true,
    sessionId: typeof page?.sessionId === 'string' ? page.sessionId : null,
  }
  rememberPeek(key, result)
  return result
}

/** 把预览结果挂进 actor（引擎页到达前的快速首屏）。 */
export function applyTranscriptPeek(
  actor: TranscriptHydrator,
  peek: NonNullable<Awaited<ReturnType<typeof peekTranscriptTail>>>,
  sessionId: string | null,
): void {
  actor.send({ type: 'HYDRATE', messages: peek.messages, usage: null })
  // 记下已应用的条目 id：引擎页若与之一致就跳过重水合（见 previewAppliedIds）。
  previewAppliedIds = peek.entryIds.slice()
  transcriptTailStore.setState({
    sessionId,
    oldestEntryId: peek.entryIds[0] ?? null,
    hasMore: peek.hasMore,
    loading: false,
  })
}

/** 会话域重置（New Chat / 打开新会话前调用）：清空游标与在途态。 */
export function resetTranscriptTail(): void {
  previewAppliedIds = null
  transcriptTailStore.setState(emptyTail)
}