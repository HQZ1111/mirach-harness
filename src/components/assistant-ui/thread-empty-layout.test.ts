import { describe, expect, it } from 'vitest'

import {
  isEmptyLayout,
  showAttachSkeleton,
  showHistorySkeleton,
  showWelcome,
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
})
