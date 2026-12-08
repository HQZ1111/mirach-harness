import { describe, expect, it } from 'vitest'

import {
  isEmptyLayout,
  showAttachSkeleton,
  showHistorySkeleton,
  showWelcome,
  showWelcomeSuggestions,
} from './thread-empty-layout'

describe('thread empty layout', () => {
  it('switching with no messages keeps the docked (non-empty) layout', () => {
    // attaching 或 historyLoading 任一在场都不是空对话布局。
    expect(isEmptyLayout(true, true, false)).toBe(false)
    expect(isEmptyLayout(true, false, true)).toBe(false)
    // 真正的新建空会话才是空布局。
    expect(isEmptyLayout(true, false, false)).toBe(true)
    // 有消息永远不是空布局。
    expect(isEmptyLayout(false, false, false)).toBe(false)
  })

  it('only one skeleton at a time, and welcome yields to both', () => {
    expect(showAttachSkeleton(true, true)).toBe(true)
    expect(showAttachSkeleton(true, false)).toBe(false)
    expect(showHistorySkeleton(true, true)).toBe(false)
    expect(showHistorySkeleton(false, true)).toBe(true)
    expect(showWelcome(true, false)).toBe(false)
    expect(showWelcome(false, true)).toBe(false)
    expect(showWelcome(false, false)).toBe(true)
  })

  it('welcome suggestions only in the real empty layout (never in attach window)', () => {
    // 冷切换装配窗口：newChat=true 但不是空布局 → 不挂（否则 0 高度容器
    // 吃掉 footer gap-4，输入框上弹）。
    expect(showWelcomeSuggestions(isEmptyLayout(true, true, false), true)).toBe(false)
    // 真正的新对话 + 空输入才显示。
    expect(showWelcomeSuggestions(isEmptyLayout(true, false, false), true)).toBe(true)
    // 有内容（composer 非空）不显示。
    expect(showWelcomeSuggestions(isEmptyLayout(true, false, false), false)).toBe(false)
  })
})
