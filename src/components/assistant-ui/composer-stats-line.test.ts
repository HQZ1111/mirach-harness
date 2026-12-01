/**
 * 输入框下方统计条的两块纯逻辑（2026-11-29 按 DSH 上游 master 重写）：
 *   · `deriveStats` —— 投影缺席时的屏幕折叠兜底（字段名与投影同名，
 *     屏幕折叠给不出 TTFT/解码速度就返回 null，不拿解码时长冒充 TTFT）；
 *   · 格式化 —— DSH `token-format.ts` / `message-chrome.ts` 的等价实现
 *     （K/M 口径、缓存命中绝不把部分命中舍成 100）。
 */
import { describe, expect, it } from 'vitest'

import {
  deriveStats,
  formatCacheHitPercent,
  formatDuration,
  formatExactTokens,
  formatTokens,
  formatTokensPerSecond,
} from './composer-stats-line'

const assistant = (content: unknown, extra?: Record<string, unknown>) => ({
  role: 'assistant',
  content,
  ...extra,
})
const user = (content: unknown) => ({ role: 'user', content })

describe('deriveStats（屏幕折叠兜底）', () => {
  it('只数 assistant 消息为轮/步', () => {
    const s = deriveStats([
      user('hi'),
      assistant([{ type: 'text', text: 'a' }]),
      assistant([{ type: 'text', text: 'b' }]),
    ])
    expect(s.turns).toBe(2)
    expect(s.steps).toBe(2)
  })

  it('屏幕折叠给不出 TTFT / 解码速度（不拿解码段冒充 TTFT）', () => {
    const s = deriveStats([
      assistant([
        { type: 'reasoning', startedAt: 1000, completedAt: 1400 },
        { type: 'text', startedAt: 1400, completedAt: 3000 },
      ]),
    ])
    expect(s.ttftMs).toBeNull()
    expect(s.decodeMs).toBe(0)
    expect(s.decodeTokens).toBe(0)
  })

  it('模型用时 = assistant 消息 createdAt→completedAt 合计', () => {
    const s = deriveStats([
      assistant([{ type: 'text', text: 'a' }], {
        createdAt: new Date(500),
        completedAt: 3000,
      }),
      assistant([{ type: 'text', text: 'b' }], {
        createdAt: new Date(4000),
        completedAt: 4500,
      }),
    ])
    expect(s.llmMs).toBe(3000)
  })

  it('工具用时 = tool-call 部件 startedAt→completedAt 合计', () => {
    const s = deriveStats([
      assistant([
        { type: 'tool-call', startedAt: 1000, completedAt: 1500 },
        { type: 'tool-call', startedAt: 2000, completedAt: 2600 },
        { type: 'text', startedAt: 2600, completedAt: 3000 },
      ]),
    ])
    expect(s.toolMs).toBe(1100)
  })

  it('时间戳倒挂（completedAt < startedAt）不计入样本', () => {
    const s = deriveStats([assistant([{ type: 'tool-call', startedAt: 900, completedAt: 100 }])])
    expect(s.toolMs).toBe(0)
  })

  it('content 不是数组（历史字符串消息）不崩', () => {
    const s = deriveStats([assistant('plain string'), user('x')])
    expect(s.turns).toBe(1)
    expect(s.ttftMs).toBeNull()
  })

  it('空列表返回全零', () => {
    expect(deriveStats([])).toMatchObject({ turns: 0, steps: 0, llmMs: 0, toolMs: 0, ttftMs: null })
  })
})

describe('formatTokens（DSH token-format）', () => {
  it('K/M 口径：≥100 取整，<100 保留一位', () => {
    expect(formatTokens(517)).toBe('517')
    expect(formatTokens(1_000)).toBe('1K')
    expect(formatTokens(12_200)).toBe('12.2K')
    expect(formatTokens(516_700)).toBe('517K')
    expect(formatTokens(1_200_000)).toBe('1.2M')
    expect(formatTokens(18_500_000)).toBe('18.5M')
  })

  it('精确值千位分隔、不取整', () => {
    expect(formatExactTokens(18_500_000)).toBe('18,500,000')
    expect(formatExactTokens(517)).toBe('517')
  })
})

describe('formatTokensPerSecond（DSH message-chrome）', () => {
  it('≥10 取整，<10 保留一位', () => {
    expect(formatTokensPerSecond(126.4)).toBe('126')
    expect(formatTokensPerSecond(9.44)).toBe('9.4')
    expect(formatTokensPerSecond(-1)).toBe('0')
  })
})

describe('formatCacheHitPercent（DSH token-format）', () => {
  it('普通比例按整数位四舍五入', () => {
    expect(formatCacheHitPercent(94, 100)).toBe('94')
    expect(formatCacheHitPercent(0, 0)).toBeNull()
  })

  it('全命中 = 100；没有计费输入 = null', () => {
    expect(formatCacheHitPercent(500, 500)).toBe('100')
    expect(formatCacheHitPercent(0, 100)).toBe('0')
  })

  it('部分命中绝不舍成 100（加精度保留差额）', () => {
    expect(formatCacheHitPercent(999, 1000)).toBe('99.9')
    expect(formatCacheHitPercent(9_999, 10_000)).toBe('99.99')
  })
})

describe('formatDuration（DSH 紧凑时长）', () => {
  it('<60s 一位小数秒，否则 分秒', () => {
    expect(formatDuration(45_200)).toBe('45.2秒')
    expect(formatDuration(162_000)).toBe('2分42秒')
    expect(formatDuration(59_400)).toBe('59.4秒')
  })
})
