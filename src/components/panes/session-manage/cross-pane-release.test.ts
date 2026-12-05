/**
 * 会话行双机器的松手仲裁：跨面提交后的短窗口内，排序侧放弃同一次松手。
 */
import { describe, expect, it } from 'vitest'

import { isCrossPaneRelease, markCrossPaneCommit } from './cross-pane-release'

describe('cross-pane release arbitration', () => {
  it('默认不认领；跨面提交后窗口内认领，窗口外过期（后续合法排序不受影响）', () => {
    expect(isCrossPaneRelease(10_000)).toBe(false)

    markCrossPaneCommit(10_000)
    // 同一次 pointerup 里稍后派发到的 dnd-kit onDragEnd
    expect(isCrossPaneRelease(10_000)).toBe(true)
    expect(isCrossPaneRelease(10_499)).toBe(true)

    // 之后的一次全新拖拽
    expect(isCrossPaneRelease(10_501)).toBe(false)
    expect(isCrossPaneRelease(60_000)).toBe(false)
  })
})
