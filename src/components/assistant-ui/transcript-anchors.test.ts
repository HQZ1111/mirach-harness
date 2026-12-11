/**
 * transcript-anchors 单测：scroll_anchors.rs 移植的关键纪律——
 * capture 只收视口内的非零高度轮、refind 三处搜索、页副本丢弃、
 * 保序子序列、pin 跳过布局变了的锚、targetScrollTop 数学。
 */
import { describe, expect, it } from 'vitest'

import {
  TranscriptAnchors,
  type AnchorItem,
  type AnchorsSource,
  type ScrollAnchor,
} from './transcript-anchors'

interface FakeItem extends AnchorItem {
  rect: { top: number; height: number }
}

const makeEl = (key: string, top: number, height: number, layout = 'true'): FakeItem => ({
  key,
  layout,
  rect: { top, height },
  el: {
    getBoundingClientRect: () => ({
      top,
      height,
      bottom: top + height,
    }),
  } as unknown as HTMLElement,
})

const source = (items: FakeItem[], scrollTop = 0): AnchorsSource => ({
  items: () => items,
  scrollTop: () => scrollTop,
  viewportRect: () => ({ top: 0, height: 400, bottom: 400 }) as DOMRect,
})

/** 直接造一个已捕获的锚集（避免测试全走 DOM）。 */
const anchorsOf = (pairs: Array<[key: string, index: number, offset: number, layout?: string]>): TranscriptAnchors => {
  const anchors: ScrollAnchor[] = pairs.map(([key, index, offset, layout]) => ({
    key,
    index,
    scrollOffset: offset,
    hadNonzeroHeight: true,
    layout: layout ?? 'true',
  }))
  // 私有字段：用 capture 造一个再替换（结构体同形）。
  const viewport: ScrollAnchor[] = anchors
  const fake = Object.create(TranscriptAnchors.prototype) as {
    anchors: ScrollAnchor[]
    listPosition: [number, number]
  }
  fake.anchors = viewport
  fake.listPosition = [pairs[0]?.[1] ?? 0, 0]
  return fake as unknown as TranscriptAnchors
}

describe('capture', () => {
  it('只在视口内取非零高度锚，完全在视口外的轮不计入', () => {
    const els = [
      makeEl('a', -100, 100), // bottom = 0：不可见
      makeEl('b', 50, 100),
      makeEl('c', 300, 100),
      makeEl('d', 600, 100), // 视口下方
    ]
    const keys = els.map((el) => el.key)
    const captured = TranscriptAnchors.capture(source(els), keys)
    const anchors = (captured as unknown as { anchors: ScrollAnchor[] }).anchors
    expect(anchors.map((a) => a.key)).toEqual(['b', 'c'])
    expect(anchors[0]).toMatchObject({ index: 1, scrollOffset: 50, layout: 'true' })
  })

  it('全零高度时仍留一个离屏兜底锚', () => {
    const els = [makeEl('a', 10, 0), makeEl('b', 20, 0)]
    const keys = els.map((el) => el.key)
    const captured = TranscriptAnchors.capture(source(els), keys)
    const anchors = (captured as unknown as { anchors: ScrollAnchor[] }).anchors
    expect(anchors.map((a) => a.key)).toEqual(['a'])
  })
})

describe('refind', () => {
  it('prepend 后锚整体下移（等量位移找回）', () => {
    const anchors = anchorsOf([
      ['b', 0, 50],
      ['c', 1, 150],
    ])
    const moved = anchors.refind(['b', 'c'], ['a', 'b', 'c'], true, () => true)
    const out = (anchors as unknown as { anchors: ScrollAnchor[] }).anchors
    expect(out.map((a) => [a.key, a.index])).toEqual([
      ['b', 1],
      ['c', 2],
    ])
    expect(moved).toBe(true)
  })

  it('找不到的锚被丢弃', () => {
    const anchors = anchorsOf([
      ['b', 0, 0],
      ['gone', 1, 10],
    ])
    anchors.refind(['b', 'gone'], ['b', 'c'], false, () => true)
    expect(
      (anchors as unknown as { anchors: ScrollAnchor[] }).anchors.map((a) => a.key),
    ).toEqual(['b'])
  })

  it('prepend 页里被换成副本的锚（还有别的锚时）被丢掉', () => {
    // 新页在 index 0 放了 b 的副本（同 key、不同对象、后面接的不是原 c）
    const anchors = anchorsOf([
      ['b', 0, 50],
      ['c', 1, 120],
    ])
    const sameObject = (oldIndex: number, newIndex: number) => !(oldIndex === 0 && newIndex === 0)
    anchors.refind(['b', 'c'], ['b', 'b', 'c'], true, sameObject)
    const out = (anchors as unknown as { anchors: ScrollAnchor[] }).anchors
    expect(out.map((a) => a.key)).toEqual(['c'])
  })

  it('互相越过的锚只保留保序子序列（移动更小的那个）', () => {
    const anchors = anchorsOf([
      ['b', 0, 0],
      ['c', 1, 0],
    ])
    // 新序把 c 放到 b 前面：b 0→1（动 1），c 1→0（动 1），先保 b
    anchors.refind(['b', 'c'], ['c', 'b'], false, () => true)
    const out = (anchors as unknown as { anchors: ScrollAnchor[] }).anchors
    expect(out.map((a) => a.key)).toEqual(['b'])
  })
})

describe('pin', () => {
  it('优先返回布局仍一致的锚；全不一致才退第一个', () => {
    const anchors = anchorsOf([
      ['b', 0, 50, 'true'],
      ['c', 1, 150, 'false'],
    ])
    // pin 用新 keys 的下标，先按真实流程 refind
    const newKeys = ['x', 'b', 'c']
    expect(anchors.refind(['b', 'c'], newKeys, false, () => true)).toBe(true)
    // b 的布局从 true 变成 false（c 保持 false）→ 跳过 b，钉 c
    expect(anchors.pin(newKeys, () => 'false')).toEqual([2, 150])
    // 全都变 → 退第一个锚（b@1）
    expect(anchors.pin(newKeys, () => 'x')).toEqual([1, 50])
    // b 仍一致 → 用 b
    expect(anchors.pin(newKeys, (key) => (key === 'b' ? 'true' : 'x'))).toEqual([1, 50])
  })

  it('锚在视口上方时改钉其下方第一个可见锚（向下展开不拖阅读位）', () => {
    const anchors = anchorsOf([
      ['above', 0, -200, 'true'],
      ['below', 1, 120, 'true'],
    ])
    expect(anchors.pin(['above', 'below'], () => 'true')).toEqual([1, 120])
  })

  it('没有锚时返回 null', () => {
    const empty = anchorsOf([])
    expect(empty.pin(['a'], () => 'true')).toBeNull()
  })
})

describe('targetScrollTop', () => {
  it('按锚的屏幕偏移钉回（滚动量 = 锚轮相对位移）', () => {
    const el = makeEl('b', 240, 100).el
    const viewport = { top: 200 } as DOMRect
    expect(TranscriptAnchors.targetScrollTop([1, 40], el, viewport, 1500, 1600)).toBe(1500)
  })

  it('prepend 后锚下移 300 → scrollTop 同步 +300', () => {
    const el = makeEl('b', 540, 100).el
    const viewport = { top: 200 } as DOMRect
    expect(TranscriptAnchors.targetScrollTop([1, 40], el, viewport, 1500, 1900)).toBe(1800)
  })

  it('钳在 [0, max]', () => {
    const above = makeEl('b', 100, 100).el
    const below = makeEl('b', 5000, 100).el
    const viewport = { top: 200 } as DOMRect
    expect(TranscriptAnchors.targetScrollTop([1, 40], above, viewport, 1500, 1600)).toBe(1360)
    expect(TranscriptAnchors.targetScrollTop([1, 40], below, viewport, 1500, 1600)).toBe(1600)
  })
})
