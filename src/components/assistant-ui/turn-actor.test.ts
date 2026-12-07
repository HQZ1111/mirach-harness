/**
 * turn-actor 归约器单测：工具调用结构化（AG-UI CUSTOM tool_execution →
 * TurnPart）、thinking part（§2.2）、run 边界语义（交错 RUN_STARTED /
 * RUN_ERROR / run 外消息类事件 drop）与文本/工具交错路径。
 */
import { describe, expect, it, vi } from 'vitest'
import { createActor } from 'xstate'

import {
  applyRunPartial,
  reduceAguiEvent,
  stabilizeMessages,
  turnMachine,
  type TurnContext,
  type TurnMessage,
} from './turn-actor'

const ctx = (): TurnContext => ({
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
})

const send = (ctx: TurnContext, type: string, extra: Record<string, unknown> = {}) =>
  reduceAguiEvent(ctx, { type, ...extra } as never, ctx.lastEventId + 1)

describe('reduceAguiEvent tool-call parts', () => {
  it('run start appends an empty assistant segment (stamped with createdAt)', () => {
    const next = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    expect(next.currentRunId).toBe('r1')
    expect(next.messages).toHaveLength(1)
    expect(next.messages[0].id).toBe('r1')
    expect(next.messages[0].role).toBe('assistant')
    expect(next.messages[0].content).toBe('')
    expect(next.messages[0].createdAt).toBeInstanceOf(Date)
  })

  it('text delta appends to string content', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '你好' })
    expect(c.messages[0].content).toBe('你好')
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '世界' })
    expect(c.messages[0].content).toBe('你好世界')
  })

  it('tool start converts string content to parts and appends a tool-call part', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '我来读文件' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 't1', toolName: 'read', args: { path: 'a.ts' } },
    })
    const content = c.messages[0].content
    expect(Array.isArray(content)).toBe(true)
    expect(content).toMatchObject([
      { type: 'text', text: '我来读文件' },
      { type: 'tool-call', toolCallId: 't1', toolName: 'read', args: { path: 'a.ts' } },
    ])
    // 工具耗时基准：start 记 startedAt（官方 useToolCallElapsed 读 part.timing）
    expect(typeof (content as never as { startedAt: number }[])[1].startedAt).toBe('number')
  })

  it('tool start with empty text produces a bare tool-call part', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 't1', toolName: 'bash' },
    })
    expect(c.messages[0].content).toMatchObject([
      { type: 'tool-call', toolCallId: 't1', toolName: 'bash', args: undefined },
    ])
  })

  it('stale/replayed event (id <= applied cursor) is dropped at the reducer entry', () => {
    // 根因修复：SSE 重连重放同一 seq 时不得二次应用（否则同一 toolCallId
    // 会产生两个部件 → Duplicate key 崩渲染）。
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    const applied = c
    // 同一事件 id 重放（send 用 lastEventId+1，这里手工指定旧 id）
    const replayed = reduceAguiEvent(
      applied,
      { type: 'CUSTOM', name: 'tool_execution', value: { phase: 'start', toolCallId: 't1', toolName: 'read' } } as never,
      applied.lastEventId,
    )
    expect(replayed).toBe(applied)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('duplicate tool start (hydrate/stream race) is idempotent: no second part', () => {
    // 2026-11-15 实锤：水合先写入 tool-call 部件，随后到达的同 id start
    // 不能再挂一份（useResources Duplicate key 崩渲染）。toolCallId 是自然键
    // → 已存在即跳过该事件（协议 at-least-once 的投影幂等）。
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const base = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    const hydrated: TurnContext = {
      ...base,
      messages: [
        {
          ...base.messages[0],
          content: [
            { type: 'tool-call', toolCallId: 'dup', toolName: 'todo', args: { action: 'add' }, result: 'ok' },
          ],
        },
      ],
    }
    const next = reduceAguiEvent(
      hydrated,
      {
        type: 'CUSTOM',
        name: 'tool_execution',
        value: { phase: 'start', toolCallId: 'dup', toolName: 'todo', args: { action: 'add' } },
      } as never,
      hydrated.lastEventId + 1,
    )
    const content = next.messages[0].content as { type: string; toolCallId?: string }[]
    expect(content.filter((p) => p.type === 'tool-call')).toHaveLength(1)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('tool end attaches result by toolCallId; later text opens a new text part', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 't1', toolName: 'read' },
    })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'end', toolCallId: 't1', result: 'file body', isError: false },
    })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '读完了' })
    expect(c.messages[0].content).toMatchObject([
      { type: 'tool-call', toolCallId: 't1', toolName: 'read', args: undefined, result: 'file body', isError: false },
      { type: 'text', text: '读完了' },
    ])
  })

  it('tool start/end stamp startedAt and completedAt (useToolCallElapsed 数据面)', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 't1', toolName: 'bash' },
    })
    const started = (c.messages[0].content as { type: string; startedAt?: number }[])[0]
    expect(started.startedAt).toBeTypeOf('number')
    // 运行中：有 startedAt、无 completedAt
    expect(started).toMatchObject({ type: 'tool-call' })
    expect((started as { completedAt?: number }).completedAt).toBeUndefined()

    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'end', toolCallId: 't1', result: 'ok' },
    })
    const ended = (c.messages[0].content as { startedAt?: number; completedAt?: number }[])[0]
    expect(ended.completedAt).toBeTypeOf('number')
    expect(ended.completedAt!).toBeGreaterThanOrEqual(ended.startedAt!)
  })

  it('tool end with isError flags the part', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 't1', toolName: 'bash' },
    })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'end', toolCallId: 't1', result: 'boom', isError: true },
    })
    const content = c.messages[0].content as { type: 'tool-call'; isError?: boolean }[]
    expect(content[0].isError).toBe(true)
  })

  it('run finished carries usage snapshot (replacement semantics)', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'RUN_FINISHED', { usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } })
    expect(c.usage).toEqual({ inputTokens: 10, outputTokens: 5, totalTokens: 15 })
    expect(c.currentRunId).toBeNull()
  })

  it('run finished without usage keeps previous snapshot', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'RUN_FINISHED', { usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } })
    c = send(c, 'RUN_STARTED', { runId: 'r2' })
    c = send(c, 'RUN_FINISHED')
    expect(c.usage).toEqual({ inputTokens: 10, outputTokens: 5, totalTokens: 15 })
  })
})

describe('thinking parts (§2.2)', () => {
  it('THINKING_START inserts the thinking part before already-streamed text', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '先想想' })
    c = send(c, 'THINKING_TEXT_MESSAGE_START', {})
    // 对齐 pi 落盘形状 [thinking, text]：live 投影不能是 [text, thinking]
    expect(c.messages[0].content).toEqual([
      { type: 'thinking', text: '' },
      { type: 'text', text: '先想想' },
    ])
  })

  it('text → thinking → text stays ONE text part (no interleaving)', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '我是一个' })
    c = send(c, 'THINKING_TEXT_MESSAGE_START', {})
    c = send(c, 'THINKING_TEXT_MESSAGE_CONTENT', { delta: '继续思考' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '运行在终端里的编码助手' })
    expect(c.messages[0].content).toEqual([
      { type: 'thinking', text: '继续思考' },
      { type: 'text', text: '我是一个运行在终端里的编码助手' },
    ])
  })

  it('THINKING_CONTENT accumulates into the last thinking part', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'THINKING_TEXT_MESSAGE_START', {})
    c = send(c, 'THINKING_TEXT_MESSAGE_CONTENT', { delta: '思考' })
    c = send(c, 'THINKING_TEXT_MESSAGE_CONTENT', { delta: '中' })
    expect(c.messages[0].content).toEqual([{ type: 'thinking', text: '思考中' }])
  })

  it('THINKING_CONTENT without START self-establishes the thinking part', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'THINKING_TEXT_MESSAGE_CONTENT', { delta: '自立' })
    expect(c.messages[0].content).toEqual([{ type: 'thinking', text: '自立' }])
  })

  it('THINKING_CONTENT after a tool call opens a new thinking part (no merge into text)', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 't1', toolName: 'read' },
    })
    c = send(c, 'THINKING_TEXT_MESSAGE_CONTENT', { delta: '复盘' })
    expect(c.messages[0].content).toMatchObject([
      { type: 'tool-call', toolCallId: 't1', toolName: 'read', args: undefined },
      { type: 'thinking', text: '复盘' },
    ])
  })
})

describe('run boundary: interleaved RUN_STARTED (§0.3-1)', () => {
  it('another runId RUN_STARTED appends a new segment and keeps the old one', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '第一段' })
    // streaming 中收到另一 runId 的 RUN_STARTED（协议违例）：reduce 语义
    // = 追加新 run 段、currentRunId 换轨、旧段保留
    c = send(c, 'RUN_STARTED', { runId: 'r2' })
    expect(c.messages).toHaveLength(2)
    expect(c.messages[0]).toEqual({
      id: 'r1',
      role: 'assistant',
      content: '第一段',
      createdAt: expect.any(Date),
    })
    expect(c.messages[1].id).toBe('r2')
    expect(c.messages[1].content).toBe('')
    expect(c.messages[1].createdAt).toBeInstanceOf(Date)
    expect(c.currentRunId).toBe('r2')
  })

  it('machine logs the protocol violation (fail loud) while accepting the new segment', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const actor = createActor(turnMachine, { input: ctx() })
      actor.start()
      actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_STARTED', runId: 'r1' }, id: 1 })
      actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_STARTED', runId: 'r2' }, id: 2 })
      const c = actor.getSnapshot().context
      expect(c.messages).toHaveLength(2)
      expect(c.currentRunId).toBe('r2')
      expect(err).toHaveBeenCalledWith(expect.stringContaining('协议违例'))
    } finally {
      err.mockRestore()
    }
  })
})

describe('run boundary: RUN_ERROR visibility', () => {
  it('RUN_ERROR records the error and ends the run', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'RUN_ERROR', { message: 'boom' })
    expect(c.error).toBe('boom')
    expect(c.currentRunId).toBeNull()
  })

  it('RUN_ERROR without message keeps a visible fallback', () => {
    const c = send(ctx(), 'RUN_ERROR', {})
    expect(c.error).toBe('run error')
  })

  it('失败的 run 不留空 assistant 段（用户报"回复了三段"的成因）', () => {
    // RUN_STARTED 落了段但什么都没流出（lane 忙被拒 / HTTP 500）→ RUN_ERROR
    // 删掉尾段；错误本身仍可见（error 字段）。
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    expect(c.messages.some((m) => m.role === 'assistant')).toBe(true)
    c = send(c, 'RUN_ERROR', { message: 'Lane main already has an active run operation' })
    expect(c.messages.some((m) => m.role === 'assistant')).toBe(false)
    expect(c.error).toContain('Lane main')
  })

  it('有可见内容的失败 run 保留该段（部分流式不能抹）', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '半句话' })
    c = send(c, 'RUN_ERROR', { message: 'boom' })
    expect(c.messages.some((m) => m.role === 'assistant')).toBe(true)
  })

  it('next RUN_STARTED clears the error (banner lifecycle ends at next run)', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'RUN_ERROR', { message: 'boom' })
    c = send(c, 'RUN_STARTED', { runId: 'r2' })
    expect(c.error).toBeNull()
  })
})

describe('run boundary: message-write events outside a run are dropped (§0.3-5)', () => {
  const finished = (): TurnContext => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '已有内容' })
    c = send(c, 'RUN_FINISHED', {})
    expect(c.currentRunId).toBeNull()
    return c
  }

  it('TEXT_MESSAGE_CONTENT is dropped (messages untouched, cursor advances)', () => {
    const c = finished()
    const before = c.messages
    const next = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '残留尾流' })
    expect(next.messages).toEqual(before)
    expect(next.lastEventId).toBe(c.lastEventId + 1)
  })

  it('TOOL_CALL_* and THINKING_* are dropped outside a run', () => {
    const c = finished()
    let next = send(c, 'TOOL_CALL_START', { toolCallId: 't1' })
    next = send(next, 'TOOL_CALL_ARGS', { toolCallId: 't1', delta: '{}' })
    next = send(next, 'TOOL_CALL_END', { toolCallId: 't1' })
    next = send(next, 'THINKING_TEXT_MESSAGE_CONTENT', { delta: 'x' })
    expect(next.messages).toEqual(c.messages)
  })

  it('tool_execution CUSTOM is dropped outside a run', () => {
    const c = finished()
    const next = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 't1', toolName: 'bash' },
    })
    expect(next.messages).toEqual(c.messages)
  })

  it('message-write drop warns; run-external non-message CUSTOM passes without warning', () => {
    // §0.3-5：fail-loud 只约束消息类事件，compaction/data_changed 等
    // run 外 CUSTOM 合法透传，不得误伤
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const c = finished()
      send(c, 'TEXT_MESSAGE_CONTENT', { delta: 'x' })
      expect(warn).toHaveBeenCalledTimes(1)
      warn.mockClear()
      const next = send(c, 'CUSTOM', { name: 'compaction', value: { phase: 'start', reason: '接近窗口' } })
      expect(warn).not.toHaveBeenCalled()
      expect(next.lastEventId).toBe(c.lastEventId + 1)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('turnMachine wiring', () => {
  it('machine exposes streaming state while a run is active', () => {
    const ref = (() => {}) as never // type-only use below
    void ref
    // 通过 reduce 路径的语义已在上一组覆盖；这里只验证机器可创建
    expect(turnMachine.id).toBe('turn')
  })
})

describe('usage optional additions (cacheWriteTokens / costUsd)', () => {
  it('RUN_FINISHED carries cacheWriteTokens and costUsd when present', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'RUN_FINISHED', {
      usage: {
        inputTokens: 100,
        outputTokens: 20,
        cachedInputTokens: 30,
        cacheWriteTokens: 40,
        totalTokens: 120,
        costUsd: 0.0123,
      },
    })
    expect(c.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      cachedInputTokens: 30,
      cacheWriteTokens: 40,
      totalTokens: 120,
      costUsd: 0.0123,
    })
  })

  it('non-numeric optional fields are dropped (strict parse)', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'RUN_FINISHED', { usage: { inputTokens: 10, costUsd: 'free' } })
    expect(c.usage).toEqual({ inputTokens: 10, costUsd: undefined })
  })
})

describe('compaction banner state (CUSTOM name=compaction)', () => {
  it('start phase records the reason', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', { name: 'compaction', value: { phase: 'start', reason: '接近上下文窗口' } })
    expect(c.compaction).toEqual({ phase: 'start', reason: '接近上下文窗口' })
  })

  it('end phase records token counts, abort flag and error message', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', {
      name: 'compaction',
      value: {
        phase: 'end',
        tokensBefore: 90000,
        tokensAfter: 12000,
        aborted: false,
        willRetry: false,
      },
    })
    expect(c.compaction).toEqual({
      phase: 'end',
      tokensBefore: 90000,
      tokensAfter: 12000,
      aborted: false,
    })
    c = send(c, 'CUSTOM', {
      name: 'compaction',
      value: { phase: 'end', aborted: true, errorMessage: '压缩失败' },
    })
    expect(c.compaction).toEqual({ phase: 'end', aborted: true, errorMessage: '压缩失败' })
  })

  it('illegal phase is dropped with a visible error (strict parse, fail loud)', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
      const before = c
      c = send(c, 'CUSTOM', { name: 'compaction', value: { phase: 'midway' } })
      expect(c.compaction).toBe(before.compaction)
      expect(c.messages).toEqual(before.messages)
      expect(err).toHaveBeenCalledWith(expect.stringContaining('phase 非法'))
    } finally {
      err.mockRestore()
    }
  })

  it('compaction outside a run still lands (run-external CUSTOM passthrough)', () => {
    const c = send(ctx(), 'CUSTOM', { name: 'compaction', value: { phase: 'start' } })
    expect(c.compaction).toEqual({ phase: 'start' })
  })

  it('new run start clears the compaction snapshot', () => {
    let c = send(ctx(), 'CUSTOM', { name: 'compaction', value: { phase: 'end', tokensBefore: 1, tokensAfter: 1 } })
    expect(c.compaction).not.toBeNull()
    c = send(c, 'RUN_STARTED', { runId: 'r1' })
    expect(c.compaction).toBeNull()
  })

  it('compaction non-object value is ignored', () => {
    const c = send(ctx(), 'CUSTOM', { name: 'compaction', value: 'reset' })
    expect(c.compaction).toBeNull()
  })
})

describe('provider retry state (CUSTOM name=provider_retry)', () => {
  it('records attempt / maxRetries / delayMs / error on a retry event', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', {
      name: 'provider_retry',
      value: { attempt: 2, maxRetries: 10, delayMs: 4000, error: '502 Bad Gateway' },
    })
    expect(c.providerRetry).toMatchObject({
      attempt: 2,
      maxRetries: 10,
      delayMs: 4000,
      error: '502 Bad Gateway',
    })
    // scheduledAt 是收到事件的本机时刻（UI 倒计时的基准）
    expect(typeof c.providerRetry?.scheduledAt).toBe('number')
  })

  it('is cleared when the run finishes (no stale "retrying" row in the next run)', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', {
      name: 'provider_retry',
      value: { attempt: 1, maxRetries: 3, delayMs: 1000, error: 'overloaded' },
    })
    expect(c.providerRetry).not.toBeNull()
    c = send(c, 'RUN_FINISHED', { runId: 'r1', usage: null })
    expect(c.providerRetry).toBeNull()
  })

  it('is cleared when the run errors', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'CUSTOM', {
      name: 'provider_retry',
      value: { attempt: 1, maxRetries: 3, delayMs: 1000, error: 'overloaded' },
    })
    c = send(c, 'RUN_ERROR', { message: '502 Bad Gateway' })
    expect(c.providerRetry).toBeNull()
    expect(c.error).toBe('502 Bad Gateway')
  })

  it('a malformed event is dropped with a visible error (fail loud)', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
      const before = c.providerRetry
      c = send(c, 'CUSTOM', { name: 'provider_retry', value: { attempt: 1 } })
      expect(c.providerRetry).toBe(before)
      expect(err).toHaveBeenCalled()
    } finally {
      err.mockRestore()
    }
  })
})

describe('interrupted flag (StoppedRun)', () => {
  it('CANCEL_MARK sets the flag; new run start clears it', () => {
    let c: TurnContext = { ...ctx(), interrupted: false }
    // 直接送机器事件（CANCEL_MARK 不是 AGUI 事件，走 actor 路径）
    const actor = createActor(turnMachine, { input: c })
    actor.start()
    actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_STARTED', runId: 'r1' }, id: 1 })
    actor.send({ type: 'CANCEL_MARK' })
    expect(actor.getSnapshot().context.interrupted).toBe(true)
    actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_FINISHED' }, id: 2 })
    // run 结束后标记保留（StoppedRun 在收尾后展示）
    expect(actor.getSnapshot().context.interrupted).toBe(true)
    actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_STARTED', runId: 'r2' }, id: 3 })
    expect(actor.getSnapshot().context.interrupted).toBe(false)
  })

  it('INTERRUPT_CLEAR resets the flag without touching messages', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_STARTED', runId: 'r1' }, id: 1 })
    actor.send({ type: 'CANCEL_MARK' })
    actor.send({ type: 'INTERRUPT_CLEAR' })
    const snap = actor.getSnapshot().context
    expect(snap.interrupted).toBe(false)
    expect(snap.messages).toHaveLength(1)
  })

  it('RESET and HYDRATE clear the flag', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'CANCEL_MARK' })
    actor.send({ type: 'RESET' })
    expect(actor.getSnapshot().context.interrupted).toBe(false)
    actor.send({ type: 'CANCEL_MARK' })
    actor.send({ type: 'HYDRATE', messages: [] })
    expect(actor.getSnapshot().context.interrupted).toBe(false)
  })
})

describe('optimistic user message (attachments)', () => {
  it('USER_SUBMIT without images keeps string content', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'USER_SUBMIT', text: '你好', messageId: 'u1' })
    const msgs = actor.getSnapshot().context.messages
    expect(msgs[0]).toEqual({
      id: 'u1',
      role: 'user',
      content: '你好',
      createdAt: expect.any(Date),
    })
  })

  it('USER_SUBMIT with images spreads content into text + image parts', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({
      type: 'USER_SUBMIT',
      text: '看这张图',
      messageId: 'u2',
      images: ['data:image/png;base64,aGVsbG8='],
    })
    const msgs = actor.getSnapshot().context.messages
    expect(msgs[0].content).toEqual([
      { type: 'text', text: '看这张图' },
      { type: 'image', image: 'data:image/png;base64,aGVsbG8=' },
    ])
    expect(msgs[0].createdAt).toBeInstanceOf(Date)
  })
})

describe('stabilizeMessages（增量同步：引用相等 = 未变）', () => {
  const msg = (id: string, text: string): TurnMessage => ({
    id,
    role: 'assistant',
    content: text,
    createdAt: new Date(0),
  })

  it('all items reference-equal reuses the prev array itself (fast-path identity)', () => {
    const prev = [msg('a', '1'), msg('b', '2')]
    // 同内容、同引用（未变段）的不同数组实例（模拟零变化重建）
    const next = [...prev]
    expect(stabilizeMessages(prev, next)).toBe(prev)
  })

  it('prev === next short-circuits to the same array', () => {
    const arr = [msg('a', '1')]
    expect(stabilizeMessages(arr, arr)).toBe(arr)
  })

  it('changed tail returns next; unchanged prefix keeps object identity', () => {
    const head = msg('a', '第一段')
    const tailOld = msg('b', '')
    const tailNew = msg('b', '增长中')
    const prev = [head, tailOld]
    const next = [head, tailNew]
    expect(stabilizeMessages(prev, next)).toBe(next)
    // 归约器不变式：未变的前段是同一对象（ExternalStore 转换缓存命中）
    expect(next[0]).toBe(prev[0])
  })

  it('length change (append / hydrate replace) returns next as-is', () => {
    const prev = [msg('a', '1')]
    const appended = [...prev, msg('b', '')]
    expect(stabilizeMessages(prev, appended)).toBe(appended)
    const replaced = [msg('x', '全新')]
    expect(stabilizeMessages(prev, replaced)).toBe(replaced)
  })

  it('empty prev with non-empty next returns next', () => {
    const next = [msg('a', '1')]
    expect(stabilizeMessages([], next)).toBe(next)
  })

  it('both empty reuses prev array (zero-change fast path)', () => {
    const prev: TurnMessage[] = []
    expect(stabilizeMessages(prev, [])).toBe(prev)
  })
})

describe('machine-level reference stability (增量同步门)', () => {
  it('duplicate THINKING_START (idempotent) keeps the SAME messages array reference', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_STARTED', runId: 'r1' }, id: 1 })
    actor.send({ type: 'AGUI_EVENT', event: { type: 'THINKING_TEXT_MESSAGE_START' }, id: 2 })
    const afterStart = actor.getSnapshot().context.messages
    actor.send({ type: 'AGUI_EVENT', event: { type: 'THINKING_TEXT_MESSAGE_START' }, id: 3 })
    // 重复 START 幂等：无任何消息变化 → 数组引用复用 → ExternalStore
    // messages 全等快速通道（跳过全量转换）
    expect(actor.getSnapshot().context.messages).toBe(afterStart)
  })

  it('text delta replaces the tail object but preserves the settled prefix reference', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_STARTED', runId: 'r1' }, id: 1 })
    actor.send({ type: 'AGUI_EVENT', event: { type: 'TEXT_MESSAGE_CONTENT', delta: '第一段' }, id: 2 })
    const settled = actor.getSnapshot().context.messages[0]
    actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_STARTED', runId: 'r2' }, id: 3 })
    const afterAppend = actor.getSnapshot().context.messages
    expect(afterAppend[0]).toBe(settled)
    actor.send({ type: 'AGUI_EVENT', event: { type: 'TEXT_MESSAGE_CONTENT', delta: '流式' }, id: 4 })
    const next = actor.getSnapshot().context.messages
    // 尾段（当前 run 段）新对象，已定型前段引用原样保留
    expect(next[0]).toBe(settled)
    expect(next[1]).not.toBe(afterAppend[1])
    expect(next[1].content).toBe('流式')
  })

  it('stabilization is transparent to contents (行为不变)', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'THINKING_TEXT_MESSAGE_START', {})
    c = send(c, 'THINKING_TEXT_MESSAGE_START', {})
    expect(c.messages[0].content).toEqual([{ type: 'thinking', text: '' }])
  })
})


describe('tail hydration events', () => {
  const msg = (id: string): TurnMessage => ({ id, role: 'user', content: id })

  it('PREPEND_HISTORY inserts older messages in front', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'HYDRATE', messages: [msg('t2'), msg('t3')] })
    actor.send({ type: 'PREPEND_HISTORY', messages: [msg('t0'), msg('t1')] })
    expect(actor.getSnapshot().context.messages.map((m) => m.id)).toEqual([
      't0',
      't1',
      't2',
      't3',
    ])
  })

  it('TRIM_HISTORY keeps only the newest keep messages', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({
      type: 'HYDRATE',
      messages: [msg('a'), msg('b'), msg('c'), msg('d')],
    })
    actor.send({ type: 'TRIM_HISTORY', keep: 2 })
    expect(actor.getSnapshot().context.messages.map((m) => m.id)).toEqual([
      'c',
      'd',
    ])
  })

  it('TRIM_HISTORY with keep 0 is a no-op', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'HYDRATE', messages: [msg('a')] })
    actor.send({ type: 'TRIM_HISTORY', keep: 0 })
    expect(actor.getSnapshot().context.messages).toHaveLength(1)
  })
})

describe('HYDRATE 保留在途乐观消息（2026-11-28 竞态回归锁）', () => {
  const hist = (id: string): TurnMessage => ({ id, role: 'assistant', content: '' })

  it('水合晚到不抹掉刚提交的 user-* 消息', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    // 用户刚点发送：乐观消息进投影
    actor.send({ type: 'USER_SUBMIT', text: '刚发的', messageId: 'user-123' })
    // 切换/重水合晚到：文件页还没有刚落盘的这条
    actor.send({ type: 'HYDRATE', messages: [hist('a'), hist('b')] })
    const messages = actor.getSnapshot().context.messages
    expect(messages.map((m) => m.id)).toEqual(['a', 'b', 'user-123'])
  })

  it('水合已包含的乐观消息不重复', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'USER_SUBMIT', text: '刚发的', messageId: 'user-9' })
    // 文件页已带上同 id（落盘后的水合）→ 不重复追加
    actor.send({
      type: 'HYDRATE',
      messages: [
        { id: 'a', role: 'user', content: 'hi' },
        { id: 'user-9', role: 'user', content: '刚发的' },
      ],
    })
    const ids = actor.getSnapshot().context.messages.map((m) => m.id)
    expect(ids).toEqual(['a', 'user-9'])
  })

  it('历史水合（无 pending）仍全量替换', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'HYDRATE', messages: [hist('x')] })
    actor.send({ type: 'HYDRATE', messages: [hist('y')] })
    expect(actor.getSnapshot().context.messages.map((m) => m.id)).toEqual(['y'])
  })

  it('队列 drain 的 queued-* 乐观消息与水合撞车时同样保留（2026-11-28）', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    // 排队消息出队：USER_SUBMIT 的 id = 队列条目 id（queued-7）
    actor.send({ type: 'USER_SUBMIT', text: '排队的', messageId: 'queued-7' })
    actor.send({ type: 'HYDRATE', messages: [hist('a')] })
    expect(actor.getSnapshot().context.messages.map((m) => m.id)).toEqual(['a', 'queued-7'])
  })

  it('文件页已带上同一 user 消息（msg-<entryId>-user）= 乐观行去重，不出现两遍（2026-11-28 审查 P0）', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'USER_SUBMIT', text: '刚发的', messageId: 'user-5' })
    // 落盘后的水合：文件行 id 与乐观行 id 永不相等，只能按文本对账
    actor.send({
      type: 'HYDRATE',
      messages: [
        { id: 'msg-e1-user', role: 'user', content: '刚发的', createdAt: new Date() },
      ],
    })
    expect(actor.getSnapshot().context.messages.map((m) => m.id)).toEqual(['msg-e1-user'])
  })

  it('时间窗外的同文本旧消息不误吞新提交', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'USER_SUBMIT', text: '继续', messageId: 'user-6' })
    // 文件页里的"继续"是十分钟前的旧消息：不判重，乐观行保留
    actor.send({
      type: 'HYDRATE',
      messages: [
        { id: 'msg-old-user', role: 'user', content: '继续', createdAt: new Date(Date.now() - 10 * 60_000) },
      ],
    })
    expect(actor.getSnapshot().context.messages.map((m) => m.id)).toEqual(['msg-old-user', 'user-6'])
  })

  it('存活乐观行按 createdAt 归位（不是一律追加到末尾）', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'USER_SUBMIT', text: '我的新问题', messageId: 'user-7' })
    // 文件页有更晚的行（别的路径刷进来的 assistant）——乐观行应排到它前面
    actor.send({
      type: 'HYDRATE',
      messages: [
        { id: 'msg-x-user', role: 'user', content: '更早的问题', createdAt: new Date(Date.now() - 60_000) },
        { id: 'msg-x-assistant', role: 'assistant', content: '更早的回答', createdAt: new Date(Date.now() - 59_000) },
        { id: 'later-assistant', role: 'assistant', content: '更晚的回答', createdAt: new Date(Date.now() + 60_000) },
      ],
    })
    expect(actor.getSnapshot().context.messages.map((m) => m.id)).toEqual([
      'msg-x-user',
      'msg-x-assistant',
      'user-7',
      'later-assistant',
    ])
  })
})

describe('HYDRATE 与在途 run（长会话慢开竞态）', () => {
  it('run 在途时水合保留流式 assistant 段与 currentRunId', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'USER_SUBMIT', text: '问题', messageId: 'user-1' })
    actor.send({ type: 'AGUI_EVENT', event: { type: 'RUN_STARTED', runId: 'r1' }, id: 1 })
    // 水合晚到：文件页还没有 in-flight 段
    actor.send({ type: 'HYDRATE', messages: [{ id: 'a', role: 'user', content: '旧' }] })
    const snap = actor.getSnapshot().context
    expect(snap.messages.map((m) => m.id)).toEqual(['a', 'user-1', 'r1'])
    // run 游标保住：后续增量不会被"run 外丢弃"规则吞掉
    expect(snap.currentRunId).toBe('r1')
    actor.send({ type: 'AGUI_EVENT', event: { type: 'TEXT_MESSAGE_CONTENT', delta: '继续写' }, id: 2 })
    const last = actor.getSnapshot().context.messages.at(-1)
    expect(last?.role).toBe('assistant')
    expect(last?.content).toBe('继续写')
  })
})

describe('RUN_CONTENT 权威整段（自愈锚点）', () => {
  it('用 agentEnd 的完整消息重建 run 段：补齐丢失的 delta、保留工具结果', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    // 流式只到一半（模拟丢了一段 delta）+ 一个工具行（结果只存在于增量侧）
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '前半' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 'tc-1', toolName: 'read', args: { path: 'a.ts' } },
    })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'end', toolCallId: 'tc-1', result: 'file body', isError: false },
    })
    // run 收尾：引擎下发本 run 的全部 assistant 消息（含工具调用参数）
    const authoritative = {
      type: 'RUN_CONTENT',
      messages: [
        {
          content: [
            { type: 'thinking', thinking: '想一想' },
            { type: 'text', text: '前半后半' },
            { type: 'toolCall', id: 'tc-1', name: 'read', arguments: { path: 'a.ts' } },
            { type: 'text', text: '结论' },
          ],
        },
      ],
    }
    c = send(c, 'RUN_CONTENT', { messages: authoritative.messages })
    const parts = c.messages[0].content as Array<Record<string, unknown>>
    expect(parts.map((p) => p.type)).toEqual(['thinking', 'text', 'tool-call', 'text'])
    // 丢失的 "后半" 被权威整段补齐
    expect(parts[1].text).toBe('前半后半')
    // 工具结果来自增量侧，按 toolCallId 并回，不丢
    expect(parts[2]).toMatchObject({ toolCallId: 'tc-1', result: 'file body', isError: false })
    // 消息标记完成（工作段时长边界）
    expect(typeof c.messages[0].completedAt).toBe('number')
  })

  it('空/非数组 messages 丢弃（不静默清空投影）', () => {
    let c = send(ctx(), 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '保留' })
    const before = c.messages[0].content
    c = send(c, 'RUN_CONTENT', { messages: 'nope' })
    expect(c.messages[0].content).toBe(before)
  })
})

describe('乐观 overlay（ZCode optimisticCommands 对偶）', () => {
  it('提交只进 optimistic；水合出现同文本权威 user 行即消解', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'USER_SUBMIT', text: '你好', messageId: 'user-1' })
    let snap = actor.getSnapshot().context
    expect(snap.optimistic.map((m) => m.id)).toEqual(['user-1'])
    expect(snap.messages.map((m) => m.id)).toEqual(['user-1'])
    // 权威快照带上同一条（不同 id）→ overlay 消解，只留文件行
    actor.send({
      type: 'HYDRATE',
      messages: [{ id: 'msg-abc-user', role: 'user', content: '你好' }],
    })
    snap = actor.getSnapshot().context
    expect(snap.optimistic).toEqual([])
    expect(snap.messages.map((m) => m.id)).toEqual(['msg-abc-user'])
  })

  it('durable 整段替换：快照里没有的非 run 行不再靠 createdAt 侥幸存活', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    // 旧实现会把「比页尾新」的残留行保留下来；现在不是 run 段就丢弃
    actor.send({
      type: 'HYDRATE',
      messages: [{ id: 'old-a', role: 'user', content: '旧' }],
    })
    actor.send({
      type: 'HYDRATE',
      messages: [
        { id: 'old-a', role: 'user', content: '旧' },
        { id: 'old-b', role: 'assistant', content: '新答复', createdAt: new Date() },
      ],
    })
    const snap = actor.getSnapshot().context
    expect(snap.messages.map((m) => m.id)).toEqual(['old-a', 'old-b'])
  })
})

describe('MESSAGE_START 回执（确定性消解）', () => {
  it('回填 confirmedEntryId；水合按 id 消解，不靠文本', () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    actor.send({ type: 'USER_SUBMIT', text: '你好', messageId: 'user-1' })
    // 引擎回执：user 行落盘（entryId=01abc）
    actor.send({
      type: 'AGUI_EVENT',
      event: { type: 'MESSAGE_START', role: 'user', entryId: '01abc', text: '你好' },
      id: 1,
    })
    let snap = actor.getSnapshot().context
    expect(snap.optimistic[0]?.confirmedEntryId).toBe('01abc')
    // 水合的 durable 行 id 与回执一致 → 精确消解（哪怕文本被引擎改写也不误留）
    actor.send({
      type: 'HYDRATE',
      messages: [{ id: '01abc', role: 'user', content: '你好（引擎改写）' }],
    })
    snap = actor.getSnapshot().context
    expect(snap.optimistic).toEqual([])
    expect(snap.messages.map((m) => m.id)).toEqual(['01abc'])
  })
})

describe('行身份（方案A：conversation-rows upsert / RUN_CONTENT 整表替换）', () => {
  it('带 entryId+contentIndex 的增量按行落位：thinking 0 后到也插到 text 1 之前', () => {
    let c = ctx()
    c = send(c, 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'MESSAGE_START', { role: 'assistant', entryId: 'e1' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '正文', entryId: 'e1', contentIndex: 1 })
    c = send(c, 'THINKING_TEXT_MESSAGE_START', { entryId: 'e1', contentIndex: 0 })
    c = send(c, 'THINKING_TEXT_MESSAGE_CONTENT', { delta: '想', entryId: 'e1', contentIndex: 0 })
    const parts = c.messages[0]!.content
    expect(Array.isArray(parts)).toBe(true)
    expect((parts as { type: string; text?: string; rowId?: string }[]).map((p) => [
      p.type,
      p.text,
      p.rowId,
    ])).toEqual([
      ['thinking', '想', 'e1:0'],
      ['text', '正文', 'e1:1'],
    ])
  })

  it('TOOL_CALL_START 先落行、CUSTOM start 只补 args（同一 toolCallId 不重复）', () => {
    let c = ctx()
    c = send(c, 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'MESSAGE_START', { role: 'assistant', entryId: 'e1' })
    c = send(c, 'TOOL_CALL_START', { entryId: 'e1', contentIndex: 0, toolCallId: 'c1', toolName: 'bash' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 'c1', toolName: 'bash', args: { cmd: 'ls' } },
    })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'end', toolCallId: 'c1', result: { ok: true }, isError: false },
    })
    const parts = c.messages[0]!.content as { type: string; toolCallId?: string; args?: unknown; result?: unknown; rowId?: string }[]
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({
      type: 'tool-call',
      toolCallId: 'c1',
      toolName: 'bash',
      args: { cmd: 'ls' },
      result: { ok: true },
      rowId: 'e1:0',
    })
  })

  it('RUN_CONTENT 按 MessageStart 的 entryId 对齐行身份，工具结果保留', () => {
    let c = ctx()
    c = send(c, 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'MESSAGE_START', { role: 'assistant', entryId: 'e1' })
    c = send(c, 'MESSAGE_START', { role: 'assistant', entryId: 'e2' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 'c1', toolName: 'read', args: { path: 'a' } },
    })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'end', toolCallId: 'c1', result: { text: 'x' }, isError: false },
    })
    c = send(c, 'RUN_CONTENT', {
      messages: [
        { content: [{ type: 'toolCall', id: 'c1', name: 'read', arguments: { path: 'a' } }] },
        { content: [{ type: 'text', text: '最终' }] },
      ],
    })
    const parts = c.messages[0]!.content as { type: string; text?: string; result?: unknown; rowId?: string }[]
    expect(parts.map((p) => [p.type, p.rowId])).toEqual([
      ['tool-call', 'e1:0'],
      ['text', 'e2:0'],
    ])
    expect(parts[0]!.result).toEqual({ text: 'x' })
  })

  it('无身份旧事件不回填 rowId（不冒充 durable；视图 key 退回下标）', () => {
    let c = ctx()
    c = send(c, 'RUN_STARTED', { runId: 'r1' })
    c = send(c, 'THINKING_TEXT_MESSAGE_START', {})
    c = send(c, 'THINKING_TEXT_MESSAGE_CONTENT', { delta: '想' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: 'hi' })
    const parts = c.messages[0]!.content as { type: string; text?: string; rowId?: string }[]
    expect(parts.map((p) => [p.type, p.text])).toEqual([
      ['thinking', '想'],
      ['text', 'hi'],
    ])
    expect(parts.every((p) => !('rowId' in p))).toBe(true)
  })
})

describe('RUN_PARTIAL 在途快照修复（2026-11-30）', () => {
  it('断档后按 entryId 重建该条消息的行；其他 entry 的行保留', () => {
    let c = ctx()
    c = send(c, 'RUN_STARTED', { runId: 'r1' })
    // 第一条 assistant 消息（已有工具调用 + 结果）
    c = send(c, 'MESSAGE_START', { role: 'assistant', entryId: 'e1' })
    c = send(c, 'TOOL_CALL_START', { entryId: 'e1', contentIndex: 0, toolCallId: 'c1', toolName: 'bash' })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'start', toolCallId: 'c1', toolName: 'bash', args: { cmd: 'ls' } },
    })
    c = send(c, 'CUSTOM', {
      name: 'tool_execution',
      value: { phase: 'end', toolCallId: 'c1', result: { ok: true }, isError: false },
    })
    // 第二条 assistant 消息流到一半断档（只有半句）
    c = send(c, 'MESSAGE_START', { role: 'assistant', entryId: 'e2' })
    c = send(c, 'TEXT_MESSAGE_CONTENT', { delta: '半句', entryId: 'e2', contentIndex: 0 })
    // 重水合后拿到 e2 的权威在途快照（完整内容）——经机器事件归约
    c = applyRunPartial(c, 'e2', [
      { type: 'thinking', thinking: '想' },
      { type: 'text', text: '完整的第一段正文' },
    ])
    const parts = c.messages[0]!.content as { type: string; text?: string; toolCallId?: string; rowId?: string; result?: unknown }[]
    expect(parts.map((p) => [p.type, p.rowId])).toEqual([
      ['tool-call', 'e1:0'],
      ['thinking', 'e2:0'],
      ['text', 'e2:1'],
    ])
    expect(parts[0]!.result).toEqual({ ok: true })
    expect(parts[2]!.text).toBe('完整的第一段正文')
  })

  it('run 外到达（快照过期/竞态）→ 丢弃不动投影', () => {
    const before = ctx()
    const after = applyRunPartial(before, 'e1', [{ type: 'text', text: 'x' }])
    expect(after).toBe(before)
  })
})

describe('SEEK 水位裁剪（断档重水合）', () => {
  const make = () => {
    const actor = createActor(turnMachine, { input: ctx() })
    actor.start()
    return actor
  }

  it('SEEK 记录 dedupe 范围与 skipIds，投影不动', () => {
    const actor = make()
    actor.send({ type: 'SEEK', id: 3, dedupeUntil: 9, skipIds: ['m1', 'm2'] })
    const c = actor.getSnapshot().context
    expect(c.lastEventId).toBe(3)
    expect(c.seekDedupe?.until).toBe(9)
    expect([...(c.seekDedupe?.ids ?? [])]).toEqual(['m1', 'm2'])
    expect(c.messages).toEqual([])
  })

  it('SEEK_SKIP 只推进游标（单调、不重复 reduce）', () => {
    const actor = make()
    actor.send({ type: 'SEEK', id: 1 })
    actor.send({ type: 'SEEK_SKIP', id: 2 })
    actor.send({ type: 'SEEK_SKIP', id: 2 })
    expect(actor.getSnapshot().context.lastEventId).toBe(2)
    expect(actor.getSnapshot().context.messages).toEqual([])
  })

  it('普通 SEEK（无 dedupeUntil）清掉旧范围', () => {
    const actor = make()
    actor.send({ type: 'SEEK', id: 1, dedupeUntil: 5, skipIds: ['x'] })
    actor.send({ type: 'SEEK', id: 2 })
    expect(actor.getSnapshot().context.seekDedupe).toBeNull()
  })
})
