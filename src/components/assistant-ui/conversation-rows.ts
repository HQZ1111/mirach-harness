/**
 * 会话行模型（ZCode `ConversationRow` / `ConversationTurnWorkSegment` 的宿主
 * 投影，2026-11-30 方案A）——**纯函数、无 React、无 DOM**。
 *
 * ZCode `packages/shared/src/zcode-protocol-v4/rows.ts` 的三条结构性规则逐条
 * 对应到宿主：
 *
 * 1. **row 自包含**：一行 = 一个可独立渲染的片段（user 行 / text 行 /
 *    thinking 行 / tool 行 / image 行）——渲染一行不看别的行；
 * 2. **结构变化换整行、文本增长用 append**：实时增量按 `rowId` upsert
 *    （`upsertRow`），整段权威覆盖按 turn 替换（`replaceTurnRows`，
 *    RUN_CONTENT 消费）；
 * 3. **turn 是 row 上的标签不是容器**：user 行开启 turn，assistant 行继承
 *    `turnId`；渲染层（`buildTurnUnits`）再按 turnId 分组。
 *
 * rowId 口径（= durable identity：pi message_id + content index）：
 * - 实时块行：`<entryId>:<contentIndex>`——pi 的 MessageStart/Update 都带
 *   `message_id` 与 `content_index`（agui.rs 原样下发）；
 * - 历史块行：`<messageId>:<partIndex>`（messageId = hydrate 的 TurnMessage
 *   id，在快照内稳定）；
 * - 没有身份字段的旧事件/旧快照：调用方提供的兜底 id——不冒充 durable。
 */
import type { TurnAttachment } from './attachments'
import type { TurnMessage, TurnPart } from './turn-actor'

export type ConversationRowKind = 'user' | 'text' | 'thinking' | 'tool' | 'image'

export interface ConversationRow {
  /** 稳定行身份（见文件头口径）。 */
  rowId: string
  /** 所属 durable 消息 id（pi entryId / 历史 messageId）。 */
  entryId: string
  /** entry 内块序（user 行 = 0）；也用于同 entry 内的行排序。 */
  contentIndex: number
  /** 产品轮标签（user 行 id；assistant 行继承）。 */
  turnId: string
  kind: ConversationRowKind
  text?: string
  toolCallId?: string
  toolName?: string
  args?: Record<string, unknown>
  result?: unknown
  isError?: boolean
  /** 工具执行起始（epoch ms）。 */
  startedAt?: number
  /** 工具执行完成 / 历史文本段被下一条消息取代的时刻。 */
  completedAt?: number
  /** 行时间（历史 = pi timestamp；实时 = 首见时刻）。 */
  createdAt?: number
  /** user 行的文件引用附件（历史水合/乐观提交）。 */
  attachments?: TurnAttachment[]
}

export function conversationRowId(entryId: string, contentIndex: number): string {
  return `${entryId}:${contentIndex}`
}

/** TurnPart → 行（kind 映射；image 行由 image 部件承载）。 */
function rowFromPart(
  part: TurnPart,
  ids: { rowId: string; entryId: string; contentIndex: number; turnId: string },
): ConversationRow {
  const base = {
    rowId: ids.rowId,
    entryId: ids.entryId,
    contentIndex: ids.contentIndex,
    turnId: ids.turnId,
  }
  if (part.type === 'text') {
    return {
      ...base,
      kind: 'text',
      text: part.text,
      ...(part.startedAt !== undefined ? { startedAt: part.startedAt } : {}),
      ...(part.completedAt !== undefined ? { completedAt: part.completedAt } : {}),
    }
  }
  if (part.type === 'thinking') {
    return {
      ...base,
      kind: 'thinking',
      text: part.text,
      ...(part.startedAt !== undefined ? { startedAt: part.startedAt } : {}),
      ...(part.completedAt !== undefined ? { completedAt: part.completedAt } : {}),
    }
  }
  if (part.type === 'tool-call') {
    return {
      ...base,
      kind: 'tool',
      toolCallId: part.toolCallId,
      toolName: part.toolName,
      ...(part.args !== undefined ? { args: part.args } : {}),
      ...(part.result !== undefined ? { result: part.result } : {}),
      ...(part.isError !== undefined ? { isError: part.isError } : {}),
      ...(part.startedAt !== undefined ? { startedAt: part.startedAt } : {}),
      ...(part.completedAt !== undefined ? { completedAt: part.completedAt } : {}),
    }
  }
  return { ...base, kind: 'image', text: part.image }
}

/** user 内容 → 纯文本（行只留文本；附件走 attachments 字段）。 */
function userText(content: string | TurnPart[]): string {
  if (typeof content === 'string') return content
  return content
    .filter((p): p is Extract<TurnPart, { type: 'text' }> => p.type === 'text')
    .map((p) => p.text)
    .join('')
}

/**
 * TurnMessage[] → 行序列（水合/快照用）。
 * user 消息开启新 turn；连续 assistant 消息共享同一 turnId（与
 * `hydratePiMessages` 的合并口径一致）。
 */
export function rowsFromTurnMessages(messages: readonly TurnMessage[]): ConversationRow[] {
  const rows: ConversationRow[] = []
  let turnId: string | null = null
  for (const message of messages) {
    if (message.role === 'user') {
      turnId = message.id
      rows.push({
        rowId: message.id,
        entryId: message.id,
        contentIndex: 0,
        turnId,
        kind: 'user',
        text: userText(message.content),
        ...(message.createdAt instanceof Date ? { createdAt: message.createdAt.getTime() } : {}),
        ...(message.attachments ? { attachments: message.attachments } : {}),
      })
      continue
    }
    if (turnId === null) turnId = `turn-${message.id}`
    const parts: TurnPart[] =
      typeof message.content === 'string'
        ? message.content
          ? [{ type: 'text', text: message.content }]
          : []
        : message.content
    parts.forEach((part, index) => {
      rows.push(
        rowFromPart(part, {
          rowId: part.rowId ?? conversationRowId(message.id, index),
          entryId: message.id,
          contentIndex: index,
          turnId: turnId as string,
        }),
      )
    })
  }
  return rows
}

/** pi assistant 内容块的白名单（与 pi-hydrate 同口径；SVG 非位图不收）。 */
const IMAGE_MIME_WHITELIST = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

/**
 * 终态 assistant 内容块 → 行（RUN_CONTENT / 历史水合共用口径）。
 * **保持原始块下标**（= pi content_index）：行 id 才能与实时增量
 * （`<entryId>:<contentIndex>`）对齐。空思考/未知块跳过并可见报错。
 */
export function assistantBlocksToRows(
  blocks: readonly unknown[],
  entryId: string,
  turnId: string,
): ConversationRow[] {
  const rows: ConversationRow[] = []
  blocks.forEach((raw, index) => {
    const block = raw as {
      type?: string
      text?: string
      thinking?: string
      id?: string
      name?: string
      arguments?: unknown
      data?: string
      mimeType?: string
    }
    const base = { rowId: conversationRowId(entryId, index), entryId, contentIndex: index, turnId }
    if (block?.type === 'text' && typeof block.text === 'string') {
      rows.push({ ...base, kind: 'text', text: block.text })
      return
    }
    if (block?.type === 'thinking' && typeof block.thinking === 'string') {
      rows.push({ ...base, kind: 'thinking', text: block.thinking })
      return
    }
    if (block?.type === 'toolCall' && typeof block.id === 'string') {
      rows.push({
        ...base,
        kind: 'tool',
        toolCallId: block.id,
        toolName: block.name ?? '',
        ...(block.arguments && typeof block.arguments === 'object' && !Array.isArray(block.arguments)
          ? { args: block.arguments as Record<string, unknown> }
          : {}),
      })
      return
    }
    if (block?.type === 'image' && typeof block.data === 'string' && typeof block.mimeType === 'string') {
      if (IMAGE_MIME_WHITELIST.has(block.mimeType)) {
        rows.push({ ...base, kind: 'image', text: `data:${block.mimeType};base64,${block.data}` })
      } else {
        console.error(`[rows] assistant 图片块 mime ${block.mimeType} 不在白名单——跳过`)
      }
      return
    }
    if (block?.type === 'thinking' || block?.type === 'redacted_thinking') {
      // redacted_thinking 无正文（pi 只给签名占位），不造假文本。
      console.error(`[rows] assistant 思考块无可渲染正文（type=${block.type}）——跳过`)
      return
    }
    console.error('[rows] assistant 内容块形状未识别——跳过', block)
  })
  return rows
}

/** 合成 entry 前缀（无 durable id 的兜底行）：`run:` = 旧事件兜底、
 *  `rc:` = RUN_CONTENT 与 MessageStart 记录对不上时的位置兜底。
 *  这些行**不冒充 durable**——投影回部件时不带 rowId，视图 key 退回下标。 */
const SYNTHETIC_ENTRY_PREFIXES = ['run:', 'rc:'] as const

function isSyntheticEntry(entryId: string): boolean {
  return SYNTHETIC_ENTRY_PREFIXES.some((prefix) => entryId.startsWith(prefix))
}

/** 行序列 → TurnPart[]（assistant 行；user 行跳过）。实时 run 段重建用。 */
export function rowsToParts(rows: readonly ConversationRow[]): TurnPart[] {
  const parts: TurnPart[] = []
  for (const row of rows) {
    if (row.kind === 'user') continue
    const identity = isSyntheticEntry(row.entryId) ? {} : { rowId: row.rowId }
    if (row.kind === 'text') {
      parts.push({
        type: 'text',
        text: row.text ?? '',
        ...identity,
        ...(row.startedAt !== undefined ? { startedAt: row.startedAt } : {}),
        ...(row.completedAt !== undefined ? { completedAt: row.completedAt } : {}),
      })
      continue
    }
    if (row.kind === 'thinking') {
      parts.push({
        type: 'thinking',
        text: row.text ?? '',
        ...identity,
        ...(row.startedAt !== undefined ? { startedAt: row.startedAt } : {}),
        ...(row.completedAt !== undefined ? { completedAt: row.completedAt } : {}),
      })
      continue
    }
    if (row.kind === 'tool') {
      parts.push({
        type: 'tool-call',
        toolCallId: row.toolCallId ?? '',
        toolName: row.toolName ?? '',
        // args 键恒在场（缺参 = undefined）——与旧投影形状一致（toMatchObject
        // 契约 / convertTurnMessage 的 args 分支都读它）。
        args: row.args,
        ...(row.result !== undefined ? { result: row.result } : {}),
        ...(row.isError !== undefined ? { isError: row.isError } : {}),
        ...(row.startedAt !== undefined ? { startedAt: row.startedAt } : {}),
        ...(row.completedAt !== undefined ? { completedAt: row.completedAt } : {}),
        ...identity,
      })
      continue
    }
    parts.push({ type: 'image', image: row.text ?? '', ...identity })
  }
  return parts
}

/** 渲染层（work-parts）消费的最小部件形状（assistant-ui 部件 + TurnPart
 *  的并集子集：`reasoning`/`thinking` 两种思考命名都收）。 */
export interface ViewPartLike {
  type: string
  text?: string
  rowId?: string
}

/**
 * 渲染层（work-parts）用：一条 assistant 消息的部件 → 行（保序 1:1——
 * 行下标即部件下标，`splitTurnRows` 的切分结果可直接当部件下标用）。
 * 只保留切分需要的维度：text 行 / thinking 行 / tool 行 / 其余（image 类）。
 */
export function rowsFromParts(
  parts: readonly ViewPartLike[],
  messageId: string,
  turnId = 'view',
): ConversationRow[] {
  return parts.map((part, index) => {
    const kind: ConversationRowKind =
      part.type === 'text'
        ? 'text'
        : part.type === 'reasoning' || part.type === 'thinking'
          ? 'thinking'
          : part.type === 'tool-call'
            ? 'tool'
            : 'image'
    return {
      rowId: part.rowId ?? conversationRowId(messageId, index),
      entryId: messageId,
      contentIndex: index,
      turnId,
      kind,
      ...(part.text !== undefined ? { text: part.text } : {}),
    }
  })
}

/**
 * 一行 upsert（ZCode `row.upserted` 的宿主对偶）：
 * - 同 rowId 已存在 → 整行替换（文本增长由调用方先在旧行上追加）；
 * - 新行 → 按「entry 首见序 + entry 内 contentIndex 升序」插入——新 entry
 *   追加到末尾，同 entry 的块按 contentIndex 排位（thinking 的 index 小于
 *   text 时自动插到 text 之前，不依赖事件到达顺序）。
 */
export function upsertRow(
  rows: readonly ConversationRow[],
  row: ConversationRow,
): ConversationRow[] {
  const at = rows.findIndex((r) => r.rowId === row.rowId)
  if (at >= 0) {
    const next = [...rows]
    next[at] = row
    return next
  }
  let first = -1
  let last = -1
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.entryId !== row.entryId) continue
    if (first < 0) first = i
    last = i
  }
  const next = [...rows]
  if (first < 0) {
    next.push(row)
    return next
  }
  let insertAt = last + 1
  for (let i = first; i <= last; i++) {
    if (rows[i]!.contentIndex > row.contentIndex) {
      insertAt = i
      break
    }
  }
  next.splice(insertAt, 0, row)
  return next
}

/** 替换整个 turn 的行（RUN_CONTENT 权威整段的宿主对偶）：新行落在被移除
 *  行的位置（保持该 turn 在整个会话里的先后次序）。turn 不在场 = 追加。 */
export function replaceTurnRows(
  rows: readonly ConversationRow[],
  turnId: string,
  next: readonly ConversationRow[],
): ConversationRow[] {
  const first = rows.findIndex((r) => r.turnId === turnId)
  const kept = rows.filter((r) => r.turnId !== turnId)
  if (first < 0) return [...kept, ...next]
  kept.splice(first, 0, ...next)
  return kept
}

/**
 * 替换单个 entry 的行（断档重水合的在途快照用，2026-11-30）：新行落在被
 * 移除行的位置（保持该 entry 在 run 内的先后次序）；entry 不在场 = 追加。
 */
export function replaceEntryRows(
  rows: readonly ConversationRow[],
  entryId: string,
  next: readonly ConversationRow[],
): ConversationRow[] {
  const first = rows.findIndex((r) => r.entryId === entryId)
  const kept = rows.filter((r) => r.entryId !== entryId)
  if (first < 0) return [...kept, ...next]
  kept.splice(first, 0, ...next)
  return kept
}

/**
 * 权威整段替换时的运行期事实合并（RUN_CONTENT 专用）：
 * 终态消息只有 toolCall 参数——结果/错误/计时只存在于增量侧；按 toolCallId
 * 把旧行的运行期事实并回新行，绝不丢工具结果。
 */
export function mergeRuntimeToolFacts(
  fresh: readonly ConversationRow[],
  prior: readonly ConversationRow[],
): ConversationRow[] {
  const byCall = new Map<string, ConversationRow>()
  for (const row of prior) {
    if (row.kind === 'tool' && row.toolCallId) byCall.set(row.toolCallId, row)
  }
  if (byCall.size === 0) return [...fresh]
  return fresh.map((row) => {
    if (row.kind !== 'tool' || !row.toolCallId) return row
    const old = byCall.get(row.toolCallId)
    if (!old) return row
    return {
      ...row,
      ...(old.result !== undefined ? { result: old.result } : {}),
      ...(old.isError !== undefined ? { isError: old.isError } : {}),
      ...(old.startedAt !== undefined ? { startedAt: old.startedAt } : {}),
      ...(old.completedAt !== undefined ? { completedAt: old.completedAt } : {}),
    }
  })
}

/** turn 内的行切分（ZCode `ConversationTurnWorkSegment` /
 *  `segmentHistoryRows` / `segmentFollowingRows` 的宿主投影）：
 * **最后一条非空正文**是折叠区外的主正文，它之前的全部行（含中间正文）
 * 进工作段；它之后的行（少见：正文后又有工具）在折叠区外顺序渲染。 */
export interface TurnRowsSplit {
  /** 折叠区内行下标（相对传入 rows）。 */
  history: readonly number[]
  /** 正文之后的行下标。 */
  following: readonly number[]
  /** 最后一条非空正文行下标（-1 = 本 turn 无正文）。 */
  finalTextIndex: number
}

export function splitTurnRows(rows: readonly ConversationRow[]): TurnRowsSplit {
  let finalTextIndex = -1
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]!
    if (row.kind === 'text' && (row.text ?? '').trim().length > 0) {
      finalTextIndex = i
      break
    }
  }
  const history: number[] = []
  const following: number[] = []
  for (let i = 0; i < rows.length; i++) {
    if (i === finalTextIndex) continue
    if (finalTextIndex >= 0 && i > finalTextIndex) following.push(i)
    else history.push(i)
  }
  return { history, following, finalTextIndex }
}

/** 渲染单元（ZCode `ConversationTurnRenderUnit` 的宿主最小投影）：一个
 *  turn 的行分组 + 工作段切分。宿主一个 run = 一条 assistant 消息 = 一个
 *  turn，故 work-parts 取 `buildTurnUnits(rows)[0]` 消费。 */
export interface ConversationTurnUnit {
  key: string
  turnId: string
  rows: readonly ConversationRow[]
  userRows: readonly ConversationRow[]
  workRows: readonly ConversationRow[]
  split: TurnRowsSplit
}

/** 按 turnId 分组（user 行开启新 turn；无 user 的前导 assistant 行成单独
 *  一 unit）。行序保持传入顺序。 */
export function buildTurnUnits(rows: readonly ConversationRow[]): ConversationTurnUnit[] {
  const units: ConversationTurnUnit[] = []
  let current: { turnId: string; rows: ConversationRow[] } | null = null
  for (const row of rows) {
    if (!current || row.turnId !== current.turnId) {
      current = { turnId: row.turnId, rows: [] }
      units.push({
        key: row.turnId,
        turnId: row.turnId,
        rows: current.rows,
        userRows: [],
        workRows: [],
        split: { history: [], following: [], finalTextIndex: -1 },
      })
    }
    current.rows.push(row)
  }
  return units.map((unit) => {
    const userRows = unit.rows.filter((row) => row.kind === 'user')
    const workRows = unit.rows.filter((row) => row.kind !== 'user')
    // 切分只针对工作行（user 行不属于折叠区；下标相对 workRows）。
    return { ...unit, userRows, workRows, split: splitTurnRows(workRows) }
  })
}
