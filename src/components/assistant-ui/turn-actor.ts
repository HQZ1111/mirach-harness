/**
 * 轮次状态机（XState v5）——AG-UI SSE 事件流的唯一归约者
 * （docs/pi-integration.md §0.2-5 定稿：XState 唯一轮次真相，assistant-ui
 * 经 ExternalStore 纯渲染）。
 *
 * 铁律：纯投影（不持会话真相，真相在 pi）；lastEventId 是续放句柄；
 * run 内交错 RUN_STARTED = 协议违例 fail loud、按新 run 段接受（§0.3-1，
 * 物理上不可能——Mutex 互斥）；run 外消息类事件 drop（§0.3-5）；
 * idle 态 run 外事件透传。
 */
import { assign, setup } from 'xstate'
import type { TurnAttachment } from './attachments'
// 权威整段转换（TEXT_MESSAGE_END.message → TurnPart[]）：与历史水合共用同一
// 份块转换。pi-hydrate 只 **type-only** 依赖本模块（`import type`），无运行期环。
import { assistantBlocksToParts } from './pi-hydrate'
import {
  assistantBlocksToRows,
  conversationRowId,
  mergeRuntimeToolFacts,
  replaceEntryRows,
  rowsToParts,
  upsertRow,
  type ConversationRow,
} from './conversation-rows'

export interface TurnMessage {
  id: string
  role: 'user' | 'assistant'
  /** string = 纯文本（用户消息/简单助手）；parts = 结构化（文本 + 工具调用 + 图片） */
  content: string | TurnPart[]
  /** 消息时刻：run 段 = RUN_STARTED 到达时刻、乐观用户消息 = 提交时刻、
   * 历史会话 = pi Message.timestamp（i64，epoch ms）。day-separator 用。 */
  createdAt?: Date
  /** 本轮结束时刻（epoch ms）：历史水合取本轮最后一条 pi 消息的 timestamp；
   * 实时路径不写（外层工作段时长回落到部件计时）。外层「已工作 N 分 M 秒」
   * 的结束边界（ZCode turn.activeMs 同口径）。 */
  completedAt?: number
  /** 文件引用附件（视频/音频/文档）：图片走 content 的 image part（原生
   *  多模态），这些没有原生块，只在本轮投影里留 chip + 路径元数据
   *  （convertTurnMessage 映射成 ThreadMessageLike.attachments）。 */
  attachments?: TurnAttachment[]
  /** **overlay 行专用**：权威投影已确认的 durable entryId（pi MessageStart
   *  的 message_id 回填，ZCode `optimisticCommands` 靠 `sourceCommandId`
   *  消解的对偶）。水合时按 id 精确丢弃该 overlay 行；没有它才退回文本匹配。 */
  confirmedEntryId?: string
}

/** 结构化内容部件（ThreadMessageLike 兼容形状；args 限 JSON 对象——
 * ThreadMessageLike 的 tool-call args 要求 ReadonlyJSONObject）。
 * thinking part 经 runtime convertMessage 映射为 assistant-ui 的
 * reasoning part（Reasoning 组件消费，§2.2 thinking 流式）。
 * image part 的 image 是 data URL（FileReader.readAsDataURL 产物 /
 * hydrate 时由 pi ContentBlock::Image 的 base64 拼装）。 */
export type TurnPart =
  | {
      type: 'text'
      text: string
      /** 稳定行身份（conversation-rows 的 ConversationRow.rowId）：视图
       *  分组/预览 key 用它——RUN_CONTENT 整段替换后不重挂组件。 */
      rowId?: string
      /** 部件起始时刻（epoch ms）——历史水合写所在 pi 消息的 timestamp；
       * 实时流式不写（文本计时对外层工作段无意义，见 work-segment）。 */
      startedAt?: number
      /** 部件结束时刻——历史水合里 = 下一条消息的 timestamp（该段输出
       * 被下一条消息取代即结束）。 */
      completedAt?: number
    }
  | {
      type: 'thinking'
      text: string
      rowId?: string
      /** 见 text 部件的同名字段。 */
      startedAt?: number
      completedAt?: number
    }
  | { type: 'image'; image: string; rowId?: string }
  | {
      type: 'tool-call'
      toolCallId: string
      toolName: string
      args?: Record<string, unknown>
      result?: unknown
      isError?: boolean
      rowId?: string
      /** 工具执行起始时刻（epoch ms）——CUSTOM tool_execution start 到达时记。
       * assistant-ui 的 `useToolCallElapsed` 读 `part.timing`（官方注释：
       * "hosts that need authoritative timings supply the field themselves"），
       * convertTurnMessage 把它转成 ToolCallTiming{startedAt,completedAt}。 */
      startedAt?: number
      /** 结果落地时刻（epoch ms）——end 到达时记；缺席 = 仍在跑。 */
      completedAt?: number
    }

/** 上下文压缩快照（AG-UI CUSTOM name=compaction，§数据面契约：
 * Start={phase:"start", reason}；End={phase:"end", tokensBefore?,
 * tokensAfter?, aborted, willRetry, errorMessage?}）。thread.aui 顶部
 * 压缩横幅（guardrail-notice 元素）消费；新 run 开始清。
 * type 而非 interface：可隐式获得 string 索引签名（adapter state 通道
 * 要求 ReadonlyJSONValue）。 */
export type CompactionSnapshot = {
  phase: 'start' | 'end'
  reason?: string
  tokensBefore?: number
  tokensAfter?: number
  aborted?: boolean
  errorMessage?: string
}

/**
 * 提供方重试快照（AG-UI CUSTOM name=provider_retry）。
 *
 * 引擎在上游 provider 瞬时失败（429/配额/过载/5xx）后、退避等待前发一次
 * （`agui.rs` 的 RetryScheduled → CUSTOM provider_retry）。
 *
 * 为什么必须有：此前这个事件被**完全忽略**，用户只看到会话“卡住很久 → 突然
 * 报错停下”，中间 10 次重试全无感知（2026-11-27 用户：“模型出问题了，不显示
 * 自动重连”）。hermes 在 assistant-message 里显示「Retrying at … — in Ns」+ 取消，
 * 这里用同一语义。
 *
 * run 结束（FINISHED/ERROR）、新 run 开始、RESET 清空。
 */
export type ProviderRetrySnapshot = {
  /** 第几次重试（1 起，首发不计）。 */
  attempt: number
  /** 本次请求允许的最大重试次数。 */
  maxRetries: number
  /** 本次退避时长 ms。 */
  delayMs: number
  /** 失败原因（引擎原文，展示层已由 agui 清洗过 HTML）。 */
  error: string
  /** 收到该事件的本机时刻（ms）——UI 据此倒计时。 */
  scheduledAt: number
}

// ── run 段行表操作（方案A：行身份 upsert；旧事件走无身份兜底路径）──────────
//
// 行模型契约见 `conversation-rows.ts`。本段只做**事件 → 行**的归约：
// - 事件带 entryId/contentIndex（pi MessageStart/Update 的 message_id +
//   content_index，agui.rs 原样下发）→ 按 `<entryId>:<contentIndex>` 精确
//   upsert——增量的落位不依赖到达顺序；
// - 事件无身份字段（旧引擎/单测构造的裸事件）→ 走与旧实现等价的启发式
//   （当前答案段 = 最后一个工具行之后），条数不变、语义不变。

/** 当前答案段边界：最后一个工具行的下标（-1 = 无工具）。 */
function lastToolRowIndex(rows: readonly ConversationRow[]): number {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i]!.kind === 'tool') return i
  }
  return -1
}

/** entry 内下一个空位 contentIndex（新块无 contentIndex 时的落位）。 */
function nextContentIndex(rows: readonly ConversationRow[], entryId: string): number {
  let max = -1
  for (const row of rows) {
    if (row.entryId === entryId) max = Math.max(max, row.contentIndex)
  }
  return max + 1
}

/** 追加文本增量（文本增长用 append，不换行）。 */
function appendTextRow(
  rows: readonly ConversationRow[],
  delta: string,
  identity: { entryId?: string; contentIndex?: number },
  runId: string,
): ConversationRow[] {
  const entryId = identity.entryId
  if (entryId !== undefined) {
    let at = -1
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i]!
      if (row.entryId !== entryId || row.kind !== 'text') continue
      if (identity.contentIndex !== undefined && row.contentIndex !== identity.contentIndex) continue
      at = i
      break
    }
    if (at >= 0) {
      const next = [...rows]
      const row = next[at]!
      next[at] = { ...row, text: (row.text ?? '') + delta }
      return next
    }
    const contentIndex = identity.contentIndex ?? nextContentIndex(rows, entryId)
    return upsertRow(rows, {
      rowId: conversationRowId(entryId, contentIndex),
      entryId,
      contentIndex,
      turnId: runId,
      kind: 'text',
      text: delta,
    })
  }
  // 无身份：当前答案段里最后一个 text 行
  const lastTool = lastToolRowIndex(rows)
  for (let i = rows.length - 1; i > lastTool; i--) {
    const row = rows[i]!
    if (row.kind !== 'text') continue
    const next = [...rows]
    next[i] = { ...row, text: (row.text ?? '') + delta }
    return next
  }
  const entry = `run:${runId}`
  const contentIndex = rows.length
  return upsertRow(rows, {
    rowId: `${entry}:text:${contentIndex}`,
    entryId: entry,
    contentIndex,
    turnId: runId,
    kind: 'text',
    text: delta,
  })
}

/**
 * thinking 增量/开块：插入位置 = 当前答案段（最后一个工具行之后）的 text
 * 行之前——live 投影对齐 pi 落盘形状 [thinking, text]，避免 text/thinking/text
 * 穿插。identity 在场时按 `<entryId>:<contentIndex>` 精确 upsert。
 * 返回 null = 幂等 no-op（重复 START 命中已有空思考行）。
 */
function upsertThinkingRow(
  rows: readonly ConversationRow[],
  delta: string,
  openBlock: boolean,
  identity: { entryId?: string; contentIndex?: number },
  runId: string,
): ConversationRow[] | null {
  const entryId = identity.entryId
  if (entryId !== undefined) {
    const rowId =
      identity.contentIndex === undefined
        ? undefined
        : conversationRowId(entryId, identity.contentIndex)
    let at = -1
    if (rowId !== undefined) {
      at = rows.findIndex((r) => r.rowId === rowId)
    } else {
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i]!
        if (row.entryId === entryId && row.kind === 'thinking') {
          at = i
          break
        }
      }
    }
    if (at >= 0) {
      const row = rows[at]!
      if (openBlock) {
        if ((row.text ?? '') === '') return null // 重复 START：幂等
        return rows as ConversationRow[]
      }
      const next = [...rows]
      next[at] = { ...row, text: (row.text ?? '') + delta }
      return next
    }
    const contentIndex = identity.contentIndex ?? nextContentIndex(rows, entryId)
    return upsertRow(rows, {
      rowId: conversationRowId(entryId, contentIndex),
      entryId,
      contentIndex,
      turnId: runId,
      kind: 'thinking',
      text: openBlock ? '' : delta,
    })
  }
  // 无身份：旧启发式（与 11-15 版 appendThinkingDelta 等价）
  const lastTool = lastToolRowIndex(rows)
  let insertAt = rows.length
  let thinkingAt = -1
  for (let i = lastTool + 1; i < rows.length; i++) {
    if (rows[i]!.kind === 'text') {
      insertAt = i
      break
    }
  }
  for (let i = insertAt - 1; i > lastTool; i--) {
    if (rows[i]!.kind === 'thinking') {
      thinkingAt = i
      break
    }
  }
  if (openBlock) {
    if (thinkingAt >= 0 && (rows[thinkingAt]!.text ?? '') === '') return null
    const entry = `run:${runId}`
    const next = [...rows]
    next.splice(insertAt, 0, {
      rowId: `${entry}:thinking:${rows.length}`,
      entryId: entry,
      contentIndex: rows.length,
      turnId: runId,
      kind: 'thinking',
      text: '',
    })
    return next
  }
  if (thinkingAt >= 0) {
    const next = [...rows]
    const row = next[thinkingAt]!
    next[thinkingAt] = { ...row, text: (row.text ?? '') + delta }
    return next
  }
  const entry = `run:${runId}`
  const next = [...rows]
  next.splice(insertAt, 0, {
    rowId: `${entry}:thinking:${rows.length}`,
    entryId: entry,
    contentIndex: rows.length,
    turnId: runId,
    kind: 'thinking',
    text: delta,
  })
  return next
}

/** run 段行表 → messages 尾段投影（content 保持旧形状：单 text 行 = 字符串）。 */
function syncRunSegment(
  ctx: TurnContext,
  runRows: readonly ConversationRow[],
  completedAt?: number,
): TurnMessage[] {
  const messages = [...ctx.messages]
  let at = -1
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!
    if (message.role !== 'assistant') continue
    if (ctx.currentRunId === null || message.id === ctx.currentRunId) {
      at = i
      break
    }
  }
  if (at < 0) return messages
  const parts = rowsToParts(runRows)
  const content: string | TurnPart[] =
    parts.length === 0
      ? ''
      : parts.length === 1 && parts[0]!.type === 'text'
        ? parts[0]!.text
        : parts
  const prev = messages[at]!
  messages[at] = {
    ...prev,
    content,
    ...(completedAt !== undefined ? { completedAt } : {}),
  }
  return messages
}
/** 会话用量快照（ContextDisplay 数据面；RUN_FINISHED.usage 原样投影；
 * cacheWriteTokens / costUsd 为可选增补字段） */
export interface TurnUsage {
  inputTokens?: number
  outputTokens?: number
  cachedInputTokens?: number
  cacheWriteTokens?: number
  totalTokens?: number
  costUsd?: number
}

export interface TurnContext {
  /**
   * 显示列表 = durable（引擎权威投影）+ optimistic（overlay，尾随）。
   * **durable 的写入只有两条路**：HYDRATE 整段替换 / run 内事件增量；
   * overlay 行只由 USER_SUBMIT 追加、由 HYDRATE 的权威行确认后消失
   * （ZCode `optimisticCommands` 的宿主对偶——它不产生会话事实）。
   */
  messages: TurnMessage[]
  /** 尚未被权威投影确认的用户行（只用于显示；见 messages 注释）。 */
  optimistic: TurnMessage[]
  /** **当前 run 段的行表**（ZCode `conversationProjectionStore` 行模型的对偶，
   *  2026-11-30 方案A）：run 内一切内容写入都经 `upsertRow` 按 rowId 落行，
   *  `messages` 尾段只是它的投影（rowsToParts）。RUN_CONTENT 整表替换。
   *  HYDRATE/RESET 清空；在途 run 保留（hydrate 的 runSegment 同规则）。 */
  runRows: ConversationRow[]
  /** 本 run 里 assistant 消息的 entryId 到达序（MESSAGE_START 记录）——
   *  RUN_CONTENT 的消息序与之一一对应，权威整段才能保住行身份
   *  （`<entryId>:<contentIndex>`），视图 key 不因整段替换而漂移。 */
  runEntryIds: string[]
  currentRunId: string | null
  lastEventId: number
  /** 断档重水合的水位裁剪范围：seq ≤ until 且 messageId ∈ ids 的事件已在
   *  水合快照里，mux 用 SEEK_SKIP 丢弃（只推进游标）。普通 SEEK 置 null。 */
  seekDedupe?: { until: number; ids: Set<string> } | null
  error: string | null
  /** 最新 run 结束时的用量（= 当前上下文规模近似，替换不累计） */
  usage: TurnUsage | null
  /** 上下文压缩横幅数据（CUSTOM name=compaction；新 run 开始清） */
  compaction: CompactionSnapshot | null
  /** 提供方自动重试中（CUSTOM name=provider_retry；run 收尾/新 run 清） */
  providerRetry: ProviderRetrySnapshot | null
  /** 用户中断标记：pi_interrupt 成功后置位，run 结束后 thread.aui 据此
   * 展示 StoppedRun（继续/丢弃）；新 run 开始、RESET、HYDRATE 清。 */
  interrupted: boolean
}

export type AguiEvent = { type: string } & Record<string, unknown>

export type TurnEvent =
  | { type: 'AGUI_EVENT'; event: AguiEvent; id: number }
  | { type: 'USER_SUBMIT'; text: string; messageId: string; images?: string[]; files?: TurnAttachment[] }
  /** 新会话（New Chat）：清空全部轮次态（§7-4 会话切换） */
  | { type: 'RESET' }
  /** 打开历史会话：注入 pi 会话历史（真相在 pi，机器只收投影快照） */
  | { type: 'HYDRATE'; messages: TurnMessage[]; usage?: TurnUsage | null }
  /** 上滚补页（hermes tail-hydration）：把更老的一页消息插到现有 store 头部。
   *  与 HYDRATE 不同——保留已加载行与在途 run 段，仅前插。 */
  | { type: 'PREPEND_HISTORY'; messages: TurnMessage[] }
  /** 视图窗 retention：滚离顶部后释放最老的行（hermes boundRetainedTranscript
   *  的宿主对偶；actor 只保最新 keep 条）。 */
  | { type: 'TRIM_HISTORY'; keep: number }
  /** 用户中断已成功（pi_interrupt IPC 返回后）——置 interrupted 标记，
   * run 结束后 StoppedRun 据此展示中断态 */
  | { type: 'CANCEL_MARK' }
  /** StoppedRun 的继续/丢弃被处理——清中断标记 */
  | { type: 'INTERRUPT_CLEAR' }
  /** 多会话并存（2026-11-28）：把游标拨到事件缓冲的指定 seq——新 actor
   *  从文件水合后跳过缓冲里已落盘的历史（文件 ≥ 缓冲），只收之后的
   *  增量。不改投影，只动 lastEventId。
   *  断档重水合带 `dedupeUntil/skipIds`：重放区间里已在水合快照的消息
   *  由 mux 发 SEEK_SKIP（见 seekDedupe）。 */
  | { type: 'SEEK'; id: number; dedupeUntil?: number; skipIds?: string[] }
  /** 水合已覆盖、无需再 reduce 的缓冲事件：只把游标推进到 id。 */
  | { type: 'SEEK_SKIP'; id: number }
  /** **在途快照修复**（2026-11-30）：断档重水合后，引擎侧最新 partial
   *  （某条在途 assistant 消息的当前完整内容）按 entryId 重建 run 段该
   *  条消息的行——断档期间丢掉的增量立即补齐，不必等 RUN_CONTENT。
   *  只在 run 在途时生效；run 外（快照过期/竞态）丢弃并告警。 */
  | { type: 'RUN_PARTIAL'; entryId: string; blocks: unknown[] }

/** 会往消息里写内容的事件类（run 归属事件）。currentRunId === null 时送达
 * = run 外残留/重放（RUN_ERROR 后的服务器尾流、断线重放窗口）——drop 并
 * 告警，防止写入旧会话消息（§0.3-5）。run 外 CUSTOM（compaction /
 * data_changed / extension_ui_request）不在此列，照常透传。 */
const MESSAGE_WRITE_TYPES = new Set([
  'TEXT_MESSAGE_START',
  'TEXT_MESSAGE_CONTENT',
  'THINKING_TEXT_MESSAGE_START',
  'THINKING_TEXT_MESSAGE_CONTENT',
  'THINKING_TEXT_MESSAGE_END',
  'TOOL_CALL_START',
  'TOOL_CALL_ARGS',
  'TOOL_CALL_END',
])

const isMessageWriteEvent = (ev: AguiEvent): boolean =>
  MESSAGE_WRITE_TYPES.has(ev.type) ||
  // 工具执行维度（start/update/end 全家族）：同为 run 归属事件
  (ev.type === 'CUSTOM' && ev.name === 'tool_execution')

/** 一段 assistant 消息是否**有可见内容**（RUN_ERROR 清空段用）：非空
 *  text/thinking 文本，或工具调用/图片部件。空段（RUN_STARTED 后什么都没
 *  流出来）返回 false。 */
function hasVisibleTurnContent(content: string | TurnPart[]): boolean {
  if (typeof content === 'string') return content.trim() !== ''
  return content.some((part) => {
    if (part.type === 'text' || part.type === 'thinking') return part.text.trim() !== ''
    return part.type === 'tool-call' || part.type === 'image'
  })
}

/** 归一化 user 消息文本（乐观行 vs 文件行对账）：只留文本部件、压平空白。 */
function normalizeUserText(content: string | TurnPart[]): string {
  const text =
    typeof content === 'string'
      ? content
      : content
          .filter((p): p is Extract<TurnPart, { type: 'text' }> => p.type === 'text')
          .map((p) => p.text)
          .join('')
  return text.replace(/\s+/g, ' ').trim()
}

/** 水合对账时间窗：文件行与乐观行的 createdAt（同机时钟）差值上限。超过 =
 *  不同提交，不判重（防"继续"这类重复文本的旧消息误吞新提交）。 */
const HYDRATE_DEDUPE_WINDOW_MS = 5 * 60_000

/** 文件页里是否已有这条乐观 user 消息（同文本 + 时间窗内）——是则文件行胜出，
 *  乐观行丢弃。hermes reconciliation 的 waitForPersistedUser 对偶子集。 */
function hydrateHasSameUserMessage(
  optimistic: TurnMessage,
  incoming: readonly TurnMessage[],
): boolean {
  const text = normalizeUserText(optimistic.content)
  if (!text) return false
  const mine = optimistic.createdAt instanceof Date ? optimistic.createdAt.getTime() : 0
  return incoming.some((inc) => {
    if (inc.role !== 'user') return false
    if (normalizeUserText(inc.content) !== text) return false
    if (mine <= 0) return true
    const at = inc.createdAt instanceof Date ? inc.createdAt.getTime() : 0
    if (at <= 0) return true
    return Math.abs(at - mine) <= HYDRATE_DEDUPE_WINDOW_MS
  })
}

/**
 * RUN_PARTIAL 归约（纯函数，可单测）：把引擎侧在途快照（某条 assistant
 * 消息的当前完整内容）并入 run 段行表——只替换该 entry 的行，其余 entry
 * （多消息 run 的前几步）原样保留；工具结果/计时按 toolCallId 并回。
 * run 外到达 = 快照过期/竞态，丢弃并告警（不写旧会话）。
 */
export function applyRunPartial(
  ctx: TurnContext,
  entryId: string,
  blocks: readonly unknown[],
): TurnContext {
  if (ctx.currentRunId === null) {
    console.warn('[turn] RUN_PARTIAL 落在 run 外（快照过期/竞态）——丢弃')
    return ctx
  }
  if (!entryId || !Array.isArray(blocks) || blocks.length === 0) {
    console.error('[turn] RUN_PARTIAL 缺少 entryId/content——丢弃')
    return ctx
  }
  const runId = ctx.currentRunId
  const fresh = assistantBlocksToRows(blocks, entryId, runId)
  if (fresh.length === 0) {
    console.warn(`[turn] RUN_PARTIAL 内容块不可用（entry=${entryId}）——保留现有行`)
    return ctx
  }
  const prior = ctx.runRows.filter((row) => row.entryId === entryId)
  const merged = mergeRuntimeToolFacts(fresh, prior)
  const runRows = replaceEntryRows(ctx.runRows, entryId, merged)
  return { ...ctx, runRows, messages: syncRunSegment(ctx, runRows) }
}

/** 归约单条 AG-UI 事件 → 上下文（纯函数，可单测）。 */
export function reduceAguiEvent(ctx: TurnContext, ev: AguiEvent, id: number): TurnContext {
  // ── 游标去重（根因修复，2026-11-15）────────────────────────────────────
  // SSE 事件带单调递增序号（服务端 Event::id(seq)）。重连重放/重复投递
  // 会把**已应用过**的事件再送一次——旧代码只把 id 记为游标、从不比较，
  // 于是同一事件（如 tool_execution start）被应用两次 → 同一 toolCallId
  // 出现两个部件 → assistant-ui useResources 抛 Duplicate key 崩渲染。
  // 这里按序号丢弃 id <= 已应用游标的整事件（游标不倒退），并 console.warn
  // 让重放可见（不静默）。id=0（无序号事件）不受影响。
  if (id > 0 && id <= ctx.lastEventId) {
    console.warn(
      `[turn] 丢弃重放事件 seq=${id}（已应用游标 ${ctx.lastEventId}，type=${ev.type}）`,
    )
    return ctx
  }
  const next = { ...ctx, lastEventId: id }
  if (ctx.currentRunId === null && isMessageWriteEvent(ev)) {
    console.warn(`[turn] run 外收到消息类事件 ${ev.type}——丢弃（无 run 段可写）`)
    return next // lastEventId 照常推进（游标必须走，§0.3-5）
  }
  switch (ev.type) {
    case 'MESSAGE_START': {
      // **权威 user 行落盘回执**（ZCode `sourceCommandId` 对偶）：pi 的
      // MessageStart 带 durable entryId + user 文本，回填到 overlay 行上；
      // 之后 HYDRATE 按 id 精确消解（不再依赖文本+时间窗）。显示不变——
      // 行仍在 overlay 里，等快照确认才真正消失。
      if (String(ev.role ?? '') !== 'user') {
        // assistant 消息的行身份登记：RUN_CONTENT 的消息序与之一一对应，
        // 权威整段据此保住 `<entryId>:<contentIndex>` 行 id（视图 key 稳定）。
        const entryId = typeof ev.entryId === 'string' ? ev.entryId : null
        if (!entryId || ctx.runEntryIds.includes(entryId)) return next
        return { ...next, runEntryIds: [...ctx.runEntryIds, entryId] }
      }
      const entryId = typeof ev.entryId === 'string' ? ev.entryId : null
      if (!entryId) return next
      const text = typeof ev.text === 'string' ? ev.text : ''
      const target = ctx.optimistic.find(
        (m) =>
          !m.confirmedEntryId &&
          (text.trim() === '' || normalizeUserText(m.content) === normalizeUserText(text)),
      )
      if (!target) return next
      const patched: TurnMessage = { ...target, confirmedEntryId: entryId }
      const swap = (list: TurnMessage[]): TurnMessage[] =>
        list.map((m) => (m.id === target.id ? patched : m))
      return {
        ...next,
        optimistic: swap(ctx.optimistic),
        messages: swap(ctx.messages),
      }
    }
    case 'RUN_STARTED': {
      const runId = String(ev.runId ?? '')
      return {
        ...next,
        currentRunId: runId,
        // 新 run 段的行表/entry 序从零开始（上一 run 的行已在收尾校准过）
        runRows: [],
        runEntryIds: [],
        // 新 run 开始清上一 run 的错误——错误条生命周期到下一个 run 为止
        error: null,
        // 新 run 开始清压缩横幅与中断标记（二者都只描述上一个 run）
        compaction: null,
        // 新 run 开始清上一 run 的重试提示（只描述上一个 run）
        providerRetry: null,
        interrupted: false,
        messages: [
          ...ctx.messages,
          {
            id: String(ev.runId ?? `run-${id}`),
            role: 'assistant',
            content: '',
            createdAt: new Date(),
          },
        ],
      }
    }
    case 'TEXT_MESSAGE_CONTENT': {
      // 文本增量：按行身份 upsert（无身份 → 旧启发式，语义不变）。
      const delta = String(ev.delta ?? '')
      const runId = String(ev.runId ?? ctx.currentRunId ?? '')
      const runRows = appendTextRow(
        ctx.runRows,
        delta,
        {
          ...(typeof ev.entryId === 'string' ? { entryId: ev.entryId } : {}),
          ...(typeof ev.contentIndex === 'number' ? { contentIndex: ev.contentIndex } : {}),
        },
        runId,
      )
      return { ...next, runRows, messages: syncRunSegment(next, runRows) }
    }
    case 'THINKING_TEXT_MESSAGE_START': {
      // 思考块开始：插到当前答案段 text 行之前（live 投影对齐 pi 落盘形状
      // [thinking, text]，避免 text/thinking/text 穿插）。
      const runId = String(ev.runId ?? ctx.currentRunId ?? '')
      const runRows = upsertThinkingRow(
        ctx.runRows,
        '',
        true,
        {
          ...(typeof ev.entryId === 'string' ? { entryId: ev.entryId } : {}),
          ...(typeof ev.contentIndex === 'number' ? { contentIndex: ev.contentIndex } : {}),
        },
        runId,
      )
      if (runRows === null) return next // 幂等 START：引用保持不变
      return { ...next, runRows, messages: syncRunSegment(next, runRows) }
    }
    case 'THINKING_TEXT_MESSAGE_CONTENT': {
      // 追加到当前答案段之前的 thinking；无则插到 text 前（START 缺失时
      // CONTENT 自立——Rust 侧 ThinkingStart 映射补齐前仍可用）。
      const delta = String(ev.delta ?? '')
      const runId = String(ev.runId ?? ctx.currentRunId ?? '')
      const runRows = upsertThinkingRow(
        ctx.runRows,
        delta,
        false,
        {
          ...(typeof ev.entryId === 'string' ? { entryId: ev.entryId } : {}),
          ...(typeof ev.contentIndex === 'number' ? { contentIndex: ev.contentIndex } : {}),
        },
        runId,
      )
      return { ...next, runRows: runRows ?? ctx.runRows, messages: syncRunSegment(next, runRows ?? ctx.runRows) }
    }
    case 'THINKING_TEXT_MESSAGE_END':
      // 块结束：TurnPart 无状态位，流式态由渲染层 auto-status 收尾（消息
      // 仍 running 时最后 part 即 running）——内容无关，透传游标。
      return next
    case 'TOOL_CALL_START': {
      // 工具行身份（ZCode row upsert）：TOOL_CALL_START 带 entryId +
      // contentIndex + toolCallId（agui.rs 的 tool_call_at 解析），先落行；
      // CUSTOM tool_execution start 补 args/计时。无 toolCallId = 等 CUSTOM
      // start（旧路径）——这里不猜。
      const toolCallId = typeof ev.toolCallId === 'string' ? ev.toolCallId : ''
      if (!toolCallId) return next
      if (ctx.runRows.some((row) => row.kind === 'tool' && row.toolCallId === toolCallId)) {
        return next
      }
      const runId = String(ev.runId ?? ctx.currentRunId ?? '')
      const entryId = typeof ev.entryId === 'string' ? ev.entryId : undefined
      const contentIndex =
        typeof ev.contentIndex === 'number'
          ? ev.contentIndex
          : entryId !== undefined
            ? nextContentIndex(ctx.runRows, entryId)
            : ctx.runRows.length
      const rowId =
        entryId !== undefined
          ? conversationRowId(entryId, contentIndex)
          : `run:${runId}:tool:${toolCallId}`
      const runRows = upsertRow(ctx.runRows, {
        rowId,
        entryId: entryId ?? `run:${runId}`,
        contentIndex,
        turnId: runId,
        kind: 'tool',
        toolCallId,
        toolName: typeof ev.toolName === 'string' ? ev.toolName : '',
      })
      return { ...next, runRows, messages: syncRunSegment(next, runRows) }
    }
    case 'TOOL_CALL_END': {
      // 工具调用的权威身份/参数（终态块）：按 toolCallId 补行（START 丢了
      // 也能在终态重建该行——行自包含，不依赖 START）。
      const toolCallId = typeof ev.toolCallId === 'string' ? ev.toolCallId : ''
      if (!toolCallId) return next
      const toolName = typeof ev.toolName === 'string' ? ev.toolName : undefined
      const args =
        ev.args && typeof ev.args === 'object' && !Array.isArray(ev.args)
          ? (ev.args as Record<string, unknown>)
          : undefined
      const at = ctx.runRows.findIndex((row) => row.kind === 'tool' && row.toolCallId === toolCallId)
      let runRows: ConversationRow[]
      if (at >= 0) {
        runRows = [...ctx.runRows]
        const row = runRows[at]!
        runRows[at] = {
          ...row,
          ...(toolName ? { toolName } : {}),
          ...(args !== undefined ? { args } : {}),
        }
      } else {
        const runId = String(ev.runId ?? ctx.currentRunId ?? '')
        const entryId = typeof ev.entryId === 'string' ? ev.entryId : undefined
        const contentIndex =
          typeof ev.contentIndex === 'number'
            ? ev.contentIndex
            : entryId !== undefined
              ? nextContentIndex(ctx.runRows, entryId)
              : ctx.runRows.length
        runRows = upsertRow(ctx.runRows, {
          rowId:
            entryId !== undefined
              ? conversationRowId(entryId, contentIndex)
              : `run:${runId}:tool:${toolCallId}`,
          entryId: entryId ?? `run:${runId}`,
          contentIndex,
          turnId: runId,
          kind: 'tool',
          toolCallId,
          toolName: toolName ?? '',
          ...(args !== undefined ? { args } : {}),
        })
      }
      return { ...next, runRows, messages: syncRunSegment(next, runRows) }
    }
    case 'TEXT_MESSAGE_END':
      // 单条消息边界（行身份已由 MESSAGE_START/delta 的 entryId 携带）。
      // 整段校准在 RUN_CONTENT（run 收尾）做——按单条消息替换会把同一 run
      // 里前几步的文本/工具调用抹掉（一个 run 有多条 assistant 消息）。
      return next
    case 'RUN_CONTENT': {
      // **权威整段（ZCode `row.upserted` 的"整行覆盖"）**：引擎在 AgentEnd
      // 一次性下发本 run 的全部 assistant 消息（含每次工具迭代）。用它重建
      // 当前 run 的行表——中间任何 delta 丢了（缓冲淘汰 / 半开连接 /
      // 断档重连）都在 run 收尾时整段校准，而不是永久缺字。
      // 行 id 按 MessageStart 记录的 entryId 对齐（`<entryId>:<contentIndex>`），
      // 与实时增量用的 id 相同 → 视图 key 不因整段替换而漂移。
      // 合并规则：工具结果/计时只存在于增量侧（终态消息只有 toolCall 参数），
      // 按 toolCallId 把 result/isError/计时并回权威行，绝不丢工具结果。
      const list = ev.messages
      if (!Array.isArray(list)) {
        console.error('[turn] RUN_CONTENT 缺少 messages 数组——丢弃')
        return next
      }
      const runId = String(ctx.currentRunId ?? '')
      if (ctx.runEntryIds.length !== list.length) {
        console.warn(
          `[turn] RUN_CONTENT 消息数 ${list.length} 与 MessageStart 记录 ${ctx.runEntryIds.length} 不一致——尾部行身份回退位置 id`,
        )
      }
      const fresh: ConversationRow[] = []
      list.forEach((message, mi) => {
        const blocks = (message as { content?: unknown } | null)?.content
        if (!Array.isArray(blocks)) return
        const entryId = ctx.runEntryIds[mi] ?? `rc:${runId}:${mi}`
        fresh.push(...assistantBlocksToRows(blocks, entryId, runId))
      })
      if (fresh.length === 0) return next
      const runRows = mergeRuntimeToolFacts(fresh, ctx.runRows)
      return { ...next, runRows, messages: syncRunSegment(next, runRows, Date.now()) }
    }
    case 'CUSTOM': {
      // 工具执行维度（§2.2）：start = push 工具调用部件（args 来自
      // 模型参数流）；end = 填结果。行内标记呈现退役，真工具 UI
      // （thread.aui 的 ToolFallback）按 parts 渲染。
      const value = ev.value as
        | { phase?: string; toolCallId?: string; toolName?: string; args?: unknown; result?: unknown; isError?: boolean }
        | undefined
      if (ev.name === 'tool_execution' && value?.phase === 'start' && value.toolCallId) {
        const args =
          value.args && typeof value.args === 'object' && !Array.isArray(value.args)
            ? (value.args as Record<string, unknown>)
            : undefined
        const startedAt = Date.now()
        // **投影幂等（协议契约，不是兜底）**：tool 事件流是 at-least-once——
        // ①SSE 断线重放（同 seq 已由入口游标挡掉）；②**水合与流的竞态**：
        // 切会话/挂载时先 pi_get_messages 水合（历史里已有该 toolCall 部件），
        // 而 SSE 是 150ms 轮询，水合前已产生、水合后才投递的
        // `tool_execution start` 会再挂一份 → 同一 toolCallId 两个部件 →
        // assistant-ui useResources 抛 "Duplicate key" 整窗崩（2026-11-15
        // 实锤 call_8c148f…）。toolCallId 是自然键：已存在即**跳过**该事件
        // （不合并、不改写既有部件——result 由后续 end 事件填），console.warn
        // 让竞态可见。这与"合并掩盖"不同：重复事件在语义上就是 no-op。
        // ①行表已有同 id 行（TOOL_CALL_START 已落行，或本 run 重放）：
        //   补 args/计时，不新建行——正常路径，无告警。
        const at = ctx.runRows.findIndex(
          (row) => row.kind === 'tool' && row.toolCallId === value.toolCallId,
        )
        if (at >= 0) {
          const runRows = [...ctx.runRows]
          const row = runRows[at]!
          runRows[at] = {
            ...row,
            ...(value.toolName && !row.toolName ? { toolName: value.toolName } : {}),
            ...(args !== undefined && row.args === undefined ? { args } : {}),
            ...(row.startedAt === undefined ? { startedAt } : {}),
          }
          return { ...next, runRows, messages: syncRunSegment(next, runRows) }
        }
        // ②水合历史里已有该工具（行表外）→ 竞态，跳过并告警。
        for (const m of ctx.messages) {
          const c = m.content
          if (typeof c === 'string') continue
          if (c.some((p) => p.type === 'tool-call' && p.toolCallId === value.toolCallId)) {
            console.warn(
              `[turn] tool_execution start 重复（${value.toolCallId}，水合/流竞态或重放）——已存在部件，跳过`,
            )
            return next
          }
        }
        // ③旧路径（无 TOOL_CALL_START）：用 toolCallId 造行
        const runId = String(ev.runId ?? ctx.currentRunId ?? '')
        const runRows = upsertRow(ctx.runRows, {
          rowId: `run:${runId}:tool:${value.toolCallId}`,
          entryId: `run:${runId}`,
          contentIndex: ctx.runRows.length,
          turnId: runId,
          kind: 'tool',
          toolCallId: value.toolCallId,
          toolName: value.toolName ?? '',
          ...(args !== undefined ? { args } : {}),
          startedAt,
        })
        return { ...next, runRows, messages: syncRunSegment(next, runRows) }
      }
      if (ev.name === 'tool_execution' && value?.phase === 'end' && value.toolCallId) {
        const completedAt = Date.now()
        const at = ctx.runRows.findIndex(
          (row) => row.kind === 'tool' && row.toolCallId === value.toolCallId,
        )
        if (at >= 0) {
          const runRows = [...ctx.runRows]
          runRows[at] = {
            ...runRows[at]!,
            result: value.result,
            isError: value.isError === true,
            completedAt,
          }
          return { ...next, runRows, messages: syncRunSegment(next, runRows) }
        }
        // 行表外（水合历史里的工具）：按旧路径就地补结果
        const messages = [...ctx.messages]
        for (let i = messages.length - 1; i >= 0; i--) {
          if (messages[i].role !== 'assistant' || typeof messages[i].content === 'string') continue
          const parts = (messages[i].content as TurnPart[]).map((p) =>
            p.type === 'tool-call' && p.toolCallId === value.toolCallId
              ? { ...p, result: value.result, isError: value.isError === true, completedAt }
              : p,
          )
          messages[i] = { ...messages[i], content: parts }
          break
        }
        return { ...next, messages }
      }
      // 提供方自动重试（CUSTOM name=provider_retry）：引擎在退避等待前发一次。
      // 形状不符 console.error 可见并丢弃（渲染选择非吞错）。
      if (ev.name === 'provider_retry' && value && typeof value === 'object') {
        const v = value as {
          attempt?: unknown
          maxRetries?: unknown
          delayMs?: unknown
          error?: unknown
        }
        const attempt = typeof v.attempt === 'number' ? v.attempt : null
        const maxRetries = typeof v.maxRetries === 'number' ? v.maxRetries : null
        const delayMs = typeof v.delayMs === 'number' ? v.delayMs : null
        if (attempt === null || maxRetries === null || delayMs === null) {
          console.error('[turn] provider_retry 事件字段缺失——丢弃', v)
          return next
        }
        const snap: ProviderRetrySnapshot = {
          attempt,
          maxRetries,
          delayMs,
          error: typeof v.error === 'string' ? v.error : '',
          scheduledAt: Date.now(),
        }
        return { ...next, providerRetry: snap }
      }
      // 上下文压缩（§数据面契约）：phase 严格二值，其余字段按类型收窄——
      // 形状不符 console.error 可见并丢弃（渲染选择非吞错）
      if (ev.name === 'compaction' && value && typeof value === 'object') {
        const v = value as {
          phase?: unknown
          reason?: unknown
          tokensBefore?: unknown
          tokensAfter?: unknown
          aborted?: unknown
          errorMessage?: unknown
        }
        if (v.phase !== 'start' && v.phase !== 'end') {
          console.error(`[turn] compaction 事件 phase 非法（${String(v.phase)}）——丢弃`)
          return next
        }
        const snap: CompactionSnapshot = { phase: v.phase }
        if (typeof v.reason === 'string') snap.reason = v.reason
        if (typeof v.tokensBefore === 'number') snap.tokensBefore = v.tokensBefore
        if (typeof v.tokensAfter === 'number') snap.tokensAfter = v.tokensAfter
        if (v.phase === 'end' && typeof v.aborted === 'boolean') snap.aborted = v.aborted
        if (typeof v.errorMessage === 'string') snap.errorMessage = v.errorMessage
        return { ...next, compaction: snap }
      }
      return next
    }
    case 'RUN_FINISHED': {
      // 用量快照（替换语义：最新 run 结束时的上下文规模）；cacheWriteTokens
      // / costUsd 为可选增补字段，缺省不写
      const usage = ev.usage as Partial<TurnUsage> | null | undefined
      const num = (x: unknown): number | undefined =>
        typeof x === 'number' ? x : undefined
      return {
        ...next,
        currentRunId: null,
        usage: usage
          ? {
              inputTokens: num(usage.inputTokens),
              outputTokens: num(usage.outputTokens),
              cachedInputTokens: num(usage.cachedInputTokens),
              cacheWriteTokens: num(usage.cacheWriteTokens),
              totalTokens: num(usage.totalTokens),
              costUsd: num(usage.costUsd),
            }
          : next.usage,
        // run 结束（无论成败）都不再有“重试中”——清掉，避免下一 run 残留。
        providerRetry: null,
        // 压缩横幅同样只描述**本 run**（2026-11-28 审查 P1）：启动压缩后
        // run 转红/收尾时不清，横幅会永远停在"压缩中"（下一个 RUN_STARTED
        // 才清）。run 结束即收。
        compaction: null,
      }
    }
    case 'RUN_ERROR': {
      // 失败 run 不留空 assistant 气泡（2026-11-28 用户实报"回复了三段，是
      // 错误的"）：RUN_STARTED 先落一条 assistant 段，被拒/失败的 POST
      // （lane 忙、HTTP 500）不会写任何内容——错误另有可见面（error 卡），
      // 空段就是"多出来的一段"。规则保守：只在尾段**完全没有可见内容**
      // （无非空 text/thinking 文本、无工具调用/图片部件）时删除。
      const messages = [...ctx.messages]
      const last = messages[messages.length - 1]
      const dropped =
        last && last.role === 'assistant' && !hasVisibleTurnContent(last.content)
      const trimmed = dropped ? messages.slice(0, -1) : messages
      return {
        ...next,
        messages: trimmed,
        // 空段被删 → 行表一并清（避免幽灵行在下次 hydrate 前存活）
        ...(dropped ? { runRows: [], runEntryIds: [] } : {}),
        currentRunId: null,
        error: String(ev.message ?? 'run error'),
        providerRetry: null,
        compaction: null,
      }
    }
    default:
      return next // run 外/未映射事件透传（§0.3-5）
  }
}

/**
 * 消息数组稳定化（流式增量同步，hermes
 * lib/incremental-external-store-runtime.ts 的「引用相等 = 未变」语义）：
 * 归约器保证未变消息段复用旧对象引用、只替换当前 run 段（尾段）；
 * 本函数是喂给 ExternalStore 前的最后一道门——
 * - prev/next 逐项引用相等（零变化重建，如重复 THINKING_START 的幂等
 *   路径）→ 返回 prev 数组本身：ExternalStore 的
 *   `oldStore.messages === store.messages` 快速通道命中，跳过全量转换
 *   与 repository 重写；
 * - 有变化/新增 → 返回 next（未变项已是旧引用，变化项是新对象）。
 * 纯函数，可单测；不改渲染结果（内容逐项相同，只动引用策略）。
 */
export function stabilizeMessages(prev: TurnMessage[], next: TurnMessage[]): TurnMessage[] {
  if (prev === next) return next
  if (prev.length !== next.length) return next
  for (let i = 0; i < next.length; i++) {
    if (prev[i] !== next[i]) return next
  }
  return prev
}

export const turnMachine = setup({
  types: {
    context: {} as TurnContext,
    events: {} as TurnEvent,
    input: {} as TurnContext,
  },
  actions: {
    appendUser: assign(({ context, event }) => {
      if (event.type !== 'USER_SUBMIT') return {}
      // **按 submission id 幂等**（2026-11-28）：队列 drain 重试、切换竞态、
      // 重放都可能重发同一条 USER_SUBMIT——同 id 已在 overlay/durable 里就
      // 不重复追加（hermes admitted-submissions 的宿主最小对偶）。
      if (
        context.optimistic.some((m) => m.id === event.messageId) ||
        context.messages.some((m) => m.id === event.messageId)
      ) {
        return {}
      }
      // 带图片附件时 content 摊成 parts（text + image data URL，
      // 经 convertMessage 原样透传给 ThreadMessageLike 渲染）；纯文本
      // 保持 string 形状不变
      const content: string | TurnPart[] =
        event.images && event.images.length > 0
          ? [
              { type: 'text', text: event.text },
              ...event.images.map((image) => ({ type: 'image' as const, image })),
            ]
          : event.text
      const row: TurnMessage = {
        id: event.messageId,
        role: 'user' as const,
        content,
        createdAt: new Date(),
        ...(event.files && event.files.length > 0 ? { attachments: event.files } : {}),
      }
      // 只进 overlay（不写 durable）：权威投影（HYDRATE 的 user 行）确认后
      // 由 hydrate 丢弃——ZCode optimisticCommands 同语义。显示位置按
      // createdAt 插入（run 已在流式时，提交应排在 run 段之前）。
      const optimistic = [...context.optimistic, row]
      const messages = [...context.messages]
      const mine = row.createdAt instanceof Date ? row.createdAt.getTime() : null
      // 无时间戳的行不能当"更晚"（旧实现用 +Infinity 会把新提交插到队首）；
      // 只有明确更晚的行才让位。
      let at = messages.length
      if (mine !== null) {
        for (let i = 0; i < messages.length; i++) {
          const c = messages[i]!.createdAt
          if (c instanceof Date && c.getTime() > mine) {
            at = i
            break
          }
        }
      }
      messages.splice(at, 0, row)
      return { optimistic, messages }
    }),
    reduce: assign(({ context, event }) => {
      if (event.type !== 'AGUI_EVENT') return context
      // RUN_ERROR 的 error 写入在 reduceAguiEvent 内（case 'RUN_ERROR'）——
      // 早期版本在此重复 set，已并入归约器单一来源。
      const reduced = reduceAguiEvent(context, event.event, event.id)
      // 增量同步门：归约只新建当前 run 段（RUN_STARTED 前的旧段对象引用
      // 原样保留）；零变化重建复用旧数组本身，喂 ExternalStore 的引用
      // 不变 → core 走 messages 全等快速通道（stabilizeMessages 详注）。
      return { ...reduced, messages: stabilizeMessages(context.messages, reduced.messages) }
    }),
    markCancelled: assign({ interrupted: () => true }),
    clearInterrupt: assign({ interrupted: () => false }),
    reset: assign(() => ({
      messages: [],
      optimistic: [],
      runRows: [],
      runEntryIds: [],
      currentRunId: null,
      lastEventId: 0,
      error: null,
      usage: null,
      compaction: null,
      providerRetry: null,
      interrupted: false,
    })),
    hydrate: assign(({ context, event }) => {
      if (event.type !== 'HYDRATE') return {}
      // **水合×live 对账**（2026-11-28；hermes reconciliation.ts 的对偶子集）：
      // 文件页是权威，但"文件还没落盘的实时行"不能被全量替换抹掉。actor 按
      // 会话分键，context 里未出现在 incoming（按 durable id = pi entryId）
      // 的行按三类保留：
      //  - 'user-' 开头 = 乐观提交（长会话冷开慢时最常撞，必留）；
      // **ZCode `conversationProjectionStore` 规则 1 的对偶：snapshot →
      // 整段替换，绝不 merge**。唯一例外 = optimistic overlay（只用于显示、
      // 不产生事实）与在途 run 段（按 run 身份保留，不是文本启发式）。
      // 旧实现的 createdAt 插位 / 文本+5min 时间窗 pending 对账已删除。
      const incomingUserRows = event.messages.filter((m) => m.role === 'user')
      const incomingIds = new Set(event.messages.map((m) => m.id))
      const optimistic = context.optimistic.filter((m) => {
        // ① 确定性路径：MESSAGE_START 回填过 entryId → 快照里同 id 命中即消解
        if (m.confirmedEntryId && incomingIds.has(m.confirmedEntryId)) return false
        // ② 回退：没有回执（旧引擎/断在回执前）才按文本+时间窗匹配
        return !hydrateHasSameUserMessage(m, incomingUserRows)
      })
      // 在途 run 段：run 没结束时流式增量堆出的 assistant 段还没落盘，
      // 按 id === currentRunId 保留；其余 incoming 之外的行一律丢弃。
      const runSegment =
        context.currentRunId === null
          ? []
          : context.messages.filter(
              (m) => m.id === context.currentRunId && !incomingIds.has(m.id),
            )
      // 显示列表 = 快照 ∪ overlay ∪ 在途 run 段。durable 之间**不做任何对账/
      // 插位**，顺序完全来自快照；overlay 行只做**显示排位**：快照行全有时间
      // 戳时按 createdAt 插入（overlay 可能比快照尾更早，直接 append 会排到
      // 回复下面——2026-11-28 实报"我的消息跑到了回复下面"），否则追加在快照
      // 之后。在途 run 段恒在最后（它是最新的回复段）。
      const allDated = event.messages.every(
        (m) => m.createdAt instanceof Date && !Number.isNaN(m.createdAt.getTime()),
      )
      const merged: TurnMessage[] = [...event.messages]
      for (const row of optimistic) {
        if (!allDated) {
          merged.push(row)
          continue
        }
        const mine =
          row.createdAt instanceof Date
            ? row.createdAt.getTime()
            : Number.POSITIVE_INFINITY
        let at = merged.length
        for (let i = 0; i < merged.length; i++) {
          const created = merged[i]!.createdAt
          const t = created instanceof Date ? created.getTime() : Number.POSITIVE_INFINITY
          if (t > mine) {
            at = i
            break
          }
        }
        merged.splice(at, 0, row)
      }
      merged.push(...runSegment)
      // 历史会话的用量 = pi 最后一条 assistant 的 usage（runtime 用
      // usageFromPiMessages 提取；provider 未回传时为 null）。
      return {
        messages: merged,
        optimistic,
        // 在途 run 的游标保住：run 还没收尾时 currentRunId 归零会让后续增量
        // 被「run 外丢弃」规则吞掉——视图停在半句。RUN_FINISHED 正常收尾。
        currentRunId: context.currentRunId,
        // 行表同理：在途 run 的行照留（runSegment 的投影）；空闲水合清掉
        // 上一 run 的残留行（messages 已经是文件快照，行表不再对应）。
        ...(context.currentRunId === null ? { runRows: [], runEntryIds: [] } : {}),
        error: null,
        usage: event.usage ?? null,
        compaction: null,
        providerRetry: null,
        interrupted: false,
      }
    }),
    prependOlder: assign(({ context, event }) => {
      if (event.type !== 'PREPEND_HISTORY' || event.messages.length === 0) return {}
      // 补页只在已有 store 上操作（空 store 说明会话已切走，丢弃由调用方守卫）
      return { messages: [...event.messages, ...context.messages] }
    }),
    trimHistory: assign(({ context, event }) => {
      if (event.type !== 'TRIM_HISTORY') return {}
      const keep = Math.max(0, Math.trunc(event.keep))
      if (keep === 0) return {}
      // 只裁 durable；overlay 行（尚未确认的提交）永远保留在尾部——
      // 裁掉会让用户刚发的消息凭空消失。
      const optimisticIds = new Set(context.optimistic.map((m) => m.id))
      const durable = context.messages.filter((m) => !optimisticIds.has(m.id))
      if (durable.length <= keep) return {}
      return {
        messages: [...durable.slice(durable.length - keep), ...context.optimistic],
      }
    }),
    seek: assign(({ context, event }) => {
      if (event.type !== 'SEEK') return {}
      const id = Math.max(0, Math.trunc(event.id))
      // 只前移不后退：游标是"本会话已消费到的缓冲位置"，倒退会造成重放
      // （dedupe 门会挡掉，但游标语义就该单调）。
      const next = id > context.lastEventId ? { lastEventId: id } : {}
      // 断档重水合的水位裁剪：`dedupeUntil` 内、`skipIds` 命中的事件已在水合
      // 快照里，mux 侧用 SEEK_SKIP 丢弃；普通 SEEK 不带这两项（清掉旧范围）。
      return {
        ...next,
        seekDedupe:
          event.dedupeUntil === undefined
            ? null
            : {
                until: Math.max(0, Math.trunc(event.dedupeUntil)),
                ids: new Set(event.skipIds ?? []),
              },
      }
    }),
    /** mux 判定"已在水合快照里"的缓冲事件：只推进游标，不动投影。
     *  不推进会让下一帧 seq 跳号 → 反复重水合。 */
    seekSkip: assign(({ context, event }) => {
      if (event.type !== 'SEEK_SKIP') return {}
      const id = Math.max(0, Math.trunc(event.id))
      return id > context.lastEventId ? { lastEventId: id } : {}
    }),
    applyPartial: assign(({ context, event }) => {
      if (event.type !== 'RUN_PARTIAL') return {}
      return applyRunPartial(context, event.entryId, event.blocks)
    }),
  },
  guards: {
    isRunStart: ({ event }) =>
      event.type === 'AGUI_EVENT' && event.event.type === 'RUN_STARTED',
    isRunEnd: ({ event }) =>
      event.type === 'AGUI_EVENT' &&
      (event.event.type === 'RUN_FINISHED' || event.event.type === 'RUN_ERROR'),
    isRunStartViolation: ({ context, event }) =>
      event.type === 'AGUI_EVENT' &&
      event.event.type === 'RUN_STARTED' &&
      context.currentRunId !== null &&
      context.currentRunId !== String(event.event.runId ?? ''),
  },
}).createMachine({
  id: 'turn',
  context: ({ input }) => input,
  initial: 'idle',
  states: {
    idle: {
      on: {
        USER_SUBMIT: { actions: 'appendUser' },
        RESET: { actions: 'reset' },
        HYDRATE: { actions: 'hydrate' },
        PREPEND_HISTORY: { actions: 'prependOlder' },
        TRIM_HISTORY: { actions: 'trimHistory' },
        CANCEL_MARK: { actions: 'markCancelled' },
        INTERRUPT_CLEAR: { actions: 'clearInterrupt' },
        SEEK: { actions: 'seek' },
        SEEK_SKIP: { actions: 'seekSkip' },
        RUN_PARTIAL: { actions: 'applyPartial' },
        AGUI_EVENT: [
          { guard: 'isRunStart', target: 'streaming', actions: 'reduce' },
          { actions: 'reduce' }, // idle 态 run 外事件透传（§0.3-5）
        ],
      },
    },
    streaming: {
      on: {
        USER_SUBMIT: { actions: 'appendUser' },
        RESET: { actions: 'reset' },
        HYDRATE: { actions: 'hydrate' },
        PREPEND_HISTORY: { actions: 'prependOlder' },
        TRIM_HISTORY: { actions: 'trimHistory' },
        CANCEL_MARK: { actions: 'markCancelled' },
        INTERRUPT_CLEAR: { actions: 'clearInterrupt' },
        SEEK: { actions: 'seek' },
        SEEK_SKIP: { actions: 'seekSkip' },
        RUN_PARTIAL: { actions: 'applyPartial' },
        AGUI_EVENT: [
          // streaming 中另一 runId 的 RUN_STARTED：协议违例（§0.3-1——
          // run 内交错在物理上不可能，AgentSessionHandle Mutex 互斥），
          // fail loud 上报；语义按注释意图接受为新 run 段（reduce 追加
          // 新 assistant 消息、currentRunId 换轨、phase 保持 streaming）。
          {
            guard: 'isRunStartViolation',
            actions: [
              ({ context, event }) => {
                if (event.type !== 'AGUI_EVENT') return
                console.error(
                  `[turn] 协议违例：streaming 中收到另一 runId 的 RUN_STARTED（run=${String(event.event.runId ?? '')}，当前=${context.currentRunId}）——按新 run 段接受`,
                )
              },
              'reduce',
            ],
          },
          { guard: 'isRunEnd', target: 'idle', actions: 'reduce' },
          { actions: 'reduce' },
        ],
      },
    },
  },
})
