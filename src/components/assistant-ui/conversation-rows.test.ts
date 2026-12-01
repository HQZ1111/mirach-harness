/**
 * 会话行模型单测（conversation-rows：ZCode ConversationRow /
 * ConversationTurnWorkSegment 的宿主投影，方案A）。node 环境纯函数。
 */
import { describe, expect, it } from 'vitest'

import {
  assistantBlocksToRows,
  buildTurnUnits,
  conversationRowId,
  mergeRuntimeToolFacts,
  replaceTurnRows,
  rowsFromParts,
  rowsFromTurnMessages,
  rowsToParts,
  splitTurnRows,
  upsertRow,
  type ConversationRow,
} from './conversation-rows'
import type { TurnMessage } from './turn-actor'

const user = (id: string, text: string): TurnMessage => ({
  id,
  role: 'user',
  content: text,
})
const assistant = (id: string, parts: TurnMessage['content'], createdAt?: Date): TurnMessage => ({
  id,
  role: 'assistant',
  content: parts,
  ...(createdAt ? { createdAt } : {}),
})

describe('rowsFromTurnMessages（row 自包含 + turn 标签）', () => {
  it('user 行开启 turn，assistant 块行按 entry:index 编号', () => {
    const rows = rowsFromTurnMessages([
      user('u1', '你好'),
      assistant('m1', [
        { type: 'thinking', text: '想' },
        { type: 'text', text: '答' },
      ]),
    ])
    expect(rows.map((r) => r.kind)).toEqual(['user', 'thinking', 'text'])
    expect(rows[0]!.turnId).toBe('u1')
    expect(rows[1]!.turnId).toBe('u1')
    expect(rows[1]!.rowId).toBe(conversationRowId('m1', 0))
    expect(rows[2]!.rowId).toBe(conversationRowId('m1', 1))
  })

  it('连续 assistant 消息共享同一 turn（与 hydrate 合并口径一致）', () => {
    const rows = rowsFromTurnMessages([
      user('u1', '问题'),
      assistant('m1', [{ type: 'text', text: '第一段' }]),
      assistant('m2', [{ type: 'tool-call', toolCallId: 'c1', toolName: 'bash' }]),
    ])
    expect(rows.map((r) => r.turnId)).toEqual(['u1', 'u1', 'u1'])
  })

  it('前导 assistant 行（无 user）自成 turn；字符串内容展开成 text 行', () => {
    const rows = rowsFromTurnMessages([assistant('lead', '开场白')])
    expect(rows).toHaveLength(1)
    expect(rows[0]!.kind).toBe('text')
    expect(rows[0]!.turnId).toBe('turn-lead')
  })

  it('已有 rowId 的部件保留其身份（实时投影再进 rows 时不漂移）', () => {
    const rows = rowsFromTurnMessages([
      user('u1', 'x'),
      assistant('run1', [
        { type: 'text', text: 'a', rowId: 'entry-9:2' },
      ]),
    ])
    expect(rows[1]!.rowId).toBe('entry-9:2')
  })
})

describe('rowsToParts（run 段投影回部件）', () => {
  it('text/thinking/tool/image 全形状往返，且带 rowId', () => {
    const rows: ConversationRow[] = [
      {
        rowId: 'm1:0',
        entryId: 'm1',
        contentIndex: 0,
        turnId: 'run1',
        kind: 'text',
        text: 'hi',
      },
      {
        rowId: 'm1:1',
        entryId: 'm1',
        contentIndex: 1,
        turnId: 'run1',
        kind: 'tool',
        toolCallId: 'c1',
        toolName: 'read',
        args: { path: 'a.ts' },
        result: { ok: true },
        startedAt: 10,
        completedAt: 20,
      },
      { rowId: 'm1:2', entryId: 'm1', contentIndex: 2, turnId: 'run1', kind: 'image', text: 'data:image/png;base64,AA' },
    ]
    const parts = rowsToParts(rows)
    expect(parts.map((p) => p.type)).toEqual(['text', 'tool-call', 'image'])
    expect(parts[1]).toMatchObject({
      type: 'tool-call',
      toolCallId: 'c1',
      toolName: 'read',
      args: { path: 'a.ts' },
      result: { ok: true },
      startedAt: 10,
      completedAt: 20,
      rowId: 'm1:1',
    })
  })
})

describe('upsertRow（row.upserted：整行替换 / 按序插入）', () => {
  const text = (rowId: string, entryId: string, contentIndex: number, body = ''): ConversationRow => ({
    rowId,
    entryId,
    contentIndex,
    turnId: 'run1',
    kind: 'text',
    text: body,
  })

  it('同 rowId = 整行替换', () => {
    const before = [text('e:0', 'e', 0, 'a')]
    const after = upsertRow(before, text('e:0', 'e', 0, 'ab'))
    expect(after).toHaveLength(1)
    expect(after[0]!.text).toBe('ab')
  })

  it('新 entry 追加到末尾（entry 首见序）', () => {
    const before = [text('e1:0', 'e1', 0, 'a')]
    const after = upsertRow(before, text('e2:0', 'e2', 0, 'b'))
    expect(after.map((r) => r.entryId)).toEqual(['e1', 'e2'])
  })

  it('同 entry 内按 contentIndex 排位（thinking 0 后到也插到 text 1 之前）', () => {
    const before = [text('e1:1', 'e1', 1, '正文')]
    const after = upsertRow(before, {
      rowId: 'e1:0',
      entryId: 'e1',
      contentIndex: 0,
      turnId: 'run1',
      kind: 'thinking',
      text: '',
    })
    expect(after.map((r) => r.rowId)).toEqual(['e1:0', 'e1:1'])
  })
})

describe('replaceTurnRows / mergeRuntimeToolFacts（RUN_CONTENT 整表替换）', () => {
  it('整 turn 替换后保持该 turn 在会话中的位置', () => {
    const rows: ConversationRow[] = [
      { rowId: 'u1', entryId: 'u1', contentIndex: 0, turnId: 'u1', kind: 'user', text: 'a' },
      { rowId: 'old', entryId: 'old', contentIndex: 0, turnId: 't2', kind: 'text', text: 'x' },
      { rowId: 'u2', entryId: 'u2', contentIndex: 0, turnId: 'u2', kind: 'user', text: 'b' },
    ]
    const next = replaceTurnRows(rows, 't2', [
      { rowId: 'new1', entryId: 'new1', contentIndex: 0, turnId: 't2', kind: 'text', text: 'y' },
    ])
    expect(next.map((r) => r.rowId)).toEqual(['u1', 'new1', 'u2'])
  })

  it('工具结果/错误/计时按 toolCallId 并回权威行（终态只有参数也不丢结果）', () => {
    const prior: ConversationRow[] = [
      {
        rowId: 'e1:1',
        entryId: 'e1',
        contentIndex: 1,
        turnId: 'run',
        kind: 'tool',
        toolCallId: 'c1',
        toolName: 'bash',
        result: { content: [] },
        isError: true,
        startedAt: 5,
        completedAt: 9,
      },
    ]
    const fresh: ConversationRow[] = [
      {
        rowId: 'e1:1',
        entryId: 'e1',
        contentIndex: 1,
        turnId: 'run',
        kind: 'tool',
        toolCallId: 'c1',
        toolName: 'bash',
        args: { cmd: 'ls' },
      },
    ]
    const merged = mergeRuntimeToolFacts(fresh, prior)
    expect(merged[0]).toMatchObject({
      args: { cmd: 'ls' },
      result: { content: [] },
      isError: true,
      startedAt: 5,
      completedAt: 9,
    })
  })
})

describe('splitTurnRows（ZCode segmentHistoryRows / segmentFollowingRows）', () => {
  const row = (kind: ConversationRow['kind'], text?: string): ConversationRow => ({
    rowId: `${kind}:${text ?? ''}`,
    entryId: 'e',
    contentIndex: 0,
    turnId: 't',
    kind,
    ...(text !== undefined ? { text } : {}),
  })

  it('最后一条非空正文留在折叠区外，它之前的一切进工作段', () => {
    const rows = [
      row('thinking', ''),
      row('tool'),
      row('text', '中间正文'),
      row('tool'),
      row('text', '最终回答'),
    ]
    const split = splitTurnRows(rows)
    expect(split.finalTextIndex).toBe(4)
    expect(split.history).toEqual([0, 1, 2, 3])
    expect(split.following).toEqual([])
  })

  it('正文之后还有工具：进 following', () => {
    const split = splitTurnRows([row('text', '答案'), row('tool')])
    expect(split.finalTextIndex).toBe(0)
    expect(split.history).toEqual([])
    expect(split.following).toEqual([1])
  })

  it('没有正文：全部进工作段', () => {
    const split = splitTurnRows([row('thinking', ''), row('tool')])
    expect(split.finalTextIndex).toBe(-1)
    expect(split.history).toEqual([0, 1])
    expect(split.following).toEqual([])
  })

  it('空白正文不算正文（流式尚未出字）', () => {
    const split = splitTurnRows([row('tool'), row('text', '   ')])
    expect(split.finalTextIndex).toBe(-1)
    expect(split.history).toEqual([0, 1])
  })
})

describe('buildTurnUnits（turn 分组）', () => {
  it('按 turnId 分组；user 行与工作行分开；每 unit 带切分结果', () => {
    const rows: ConversationRow[] = [
      { rowId: 'u1', entryId: 'u1', contentIndex: 0, turnId: 'u1', kind: 'user', text: 'q1' },
      { rowId: 'a1', entryId: 'a1', contentIndex: 0, turnId: 'u1', kind: 'thinking', text: '' },
      { rowId: 'a2', entryId: 'a1', contentIndex: 1, turnId: 'u1', kind: 'text', text: '答1' },
      { rowId: 'u2', entryId: 'u2', contentIndex: 0, turnId: 'u2', kind: 'user', text: 'q2' },
      { rowId: 'a3', entryId: 'a3', contentIndex: 0, turnId: 'u2', kind: 'text', text: '答2' },
    ]
    const units = buildTurnUnits(rows)
    expect(units.map((u) => u.key)).toEqual(['u1', 'u2'])
    expect(units[0]!.userRows).toHaveLength(1)
    expect(units[0]!.workRows.map((r) => r.rowId)).toEqual(['a1', 'a2'])
    expect(units[0]!.split.finalTextIndex).toBe(1) // 相对 workRows（a1,a2）
    expect(units[1]!.split.finalTextIndex).toBe(0)
  })
})

describe('rowsFromParts（work-parts 消费面：保序 1:1）', () => {
  it('reasoning 映射 thinking；行下标 = 部件下标', () => {
    const rows = rowsFromParts(
      [
        { type: 'reasoning', text: '想', rowId: 'e:0' },
        { type: 'tool-call' },
        { type: 'text', text: '答' },
        { type: 'file' },
      ],
      'message-1',
    )
    expect(rows.map((r) => r.kind)).toEqual(['thinking', 'tool', 'text', 'image'])
    expect(rows[0]!.rowId).toBe('e:0')
    expect(rows[1]!.rowId).toBe('message-1:1')
    const split = splitTurnRows(rows)
    expect(split.finalTextIndex).toBe(2)
    expect(split.history).toEqual([0, 1])
    expect(split.following).toEqual([3])
  })
})

describe('assistantBlocksToRows（RUN_CONTENT 块 → 行，保持原始块下标）', () => {
  it('text/thinking/toolCall 依原始下标编号；toolCall 参数进 args', () => {
    const rows = assistantBlocksToRows(
      [
        { type: 'thinking', thinking: '想' },
        { type: 'text', text: '答' },
        { type: 'toolCall', id: 'c1', name: 'bash', arguments: { cmd: 'ls' } },
      ],
      'entry-1',
      'run-1',
    )
    expect(rows.map((r) => r.rowId)).toEqual(['entry-1:0', 'entry-1:1', 'entry-1:2'])
    expect(rows.map((r) => r.kind)).toEqual(['thinking', 'text', 'tool'])
    expect(rows[2]!.args).toEqual({ cmd: 'ls' })
  })

  it('空 thinking 也保留行（身份对齐实时 START 行）', () => {
    const rows = assistantBlocksToRows([{ type: 'thinking', thinking: '' }], 'e', 'r')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.kind).toBe('thinking')
  })
})
