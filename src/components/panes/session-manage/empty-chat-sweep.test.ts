import { describe, expect, it } from 'vitest'

import { emptySessionVictims, type SweepSession } from './empty-chat-sweep'

const row = (id: string, overrides: Partial<SweepSession> = {}): SweepSession => ({
  id,
  path: `C:\\s\\${id}.jsonl`,
  messageCount: 0,
  ...overrides,
})

describe('emptySessionVictims', () => {
  it('清掉 0 消息空壳，不论名字（Bot Chat / 空 / New Chat）', () => {
    const victims = emptySessionVictims(
      [
        row('a', { name: 'Bot Chat' }),
        row('b', { name: '' }),
        row('c', { name: 'New Chat' }),
      ],
      new Set(),
    )
    expect(victims.map((v) => v.id)).toEqual(['a', 'b', 'c'])
  })

  it('有消息不清', () => {
    const victims = emptySessionVictims(
      [row('a', { messageCount: 2 }), row('b', { messageCount: undefined })],
      new Set(),
    )
    expect(victims).toEqual([])
  })

  it('受保护 id（活动 / live / 发件箱 / 队列）不动', () => {
    const victims = emptySessionVictims(
      [row('a'), row('b'), row('c'), row('d')],
      new Set(['a', 'b', 'c']),
    )
    expect(victims.map((v) => v.id)).toEqual(['d'])
  })
})
