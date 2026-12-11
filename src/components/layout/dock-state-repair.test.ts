/**
 * dock-state-repair 单测：固定面板补齐、DFS 去重、坏引用摘除、
 * 未引用页签救回主栏、空 leaf 收起/单枝提升、activeGroup/activeView 归位、
 * 失败返回 null。
 */
import { describe, expect, it, vi } from 'vitest'
import type { SerializedDockview } from 'dockview-react'

import {
  DockRepairError,
  repairDockState,
  repairDockStateOrNull,
} from './dock-state-repair'

type Leaf = { type: 'leaf'; data: { id: string; views: string[]; activeView?: string } }
type Branch = { type: 'branch'; data: Array<Leaf | Branch>; size?: number }

const leaf = (id: string, views: string[], activeView?: string): Leaf => ({
  type: 'leaf',
  data: { id, views, ...(activeView ? { activeView } : {}) },
})

const panel = (id: string, contentComponent = 'session') => ({
  id,
  contentComponent,
  params: { threadId: 's' },
})

const dock = (root: Leaf | Branch, panels: Record<string, unknown> = {}): SerializedDockview =>
  ({
    grid: { root, height: 600, width: 1200, orientation: 'HORIZONTAL' },
    panels,
  }) as unknown as SerializedDockview

describe('repairDockState', () => {
  it('合法布局原样返回（repaired=false）', () => {
    const state = dock(
      { type: 'branch', data: [leaf('g1', ['leftrail'], 'leftrail'), leaf('g2', ['workspace'], 'workspace')] },
      { leftrail: panel('leftrail', 'leftrail'), workspace: panel('workspace', 'workspace') },
    )
    const result = repairDockState(state)
    expect(result.repaired).toBe(false)
    expect(result.state.panels.workspace).toBeTruthy()
  })

  it('缺固定面板就补，并放进侧栏/主栏', () => {
    const state = dock({ type: 'branch', data: [leaf('g1', []), leaf('g2', [])] }, {})
    const result = repairDockState(state)
    expect(result.repaired).toBe(true)
    expect(result.state.panels.leftrail).toBeTruthy()
    expect(result.state.panels.workspace).toBeTruthy()
    const views = (result.state.grid.root as Branch).data.flatMap(
      (node) => (node as Leaf).data.views,
    )
    expect(views).toContain('leftrail')
    expect(views).toContain('workspace')
  })

  it('DFS 去重：后出现的重复引用被摘掉', () => {
    const state = dock(
      {
        type: 'branch',
        data: [
          leaf('g1', ['leftrail', 'dup'], 'dup'),
          leaf('g2', ['workspace', 'dup'], 'workspace'),
        ],
      },
      {
        leftrail: panel('leftrail', 'leftrail'),
        workspace: panel('workspace', 'workspace'),
        dup: panel('dup'),
      },
    )
    const result = repairDockState(state)
    expect(result.repaired).toBe(true)
    expect((result.state.grid.root as Branch).data[1] as Leaf).toMatchObject({
      data: { views: ['workspace'] },
    })
  })

  it('坏引用（panels 里没有）被摘掉', () => {
    const state = dock(
      { type: 'branch', data: [leaf('g1', ['leftrail']), leaf('g2', ['workspace', 'ghost'])] },
      { leftrail: panel('leftrail', 'leftrail'), workspace: panel('workspace', 'workspace') },
    )
    const result = repairDockState(state)
    expect(result.repaired).toBe(true)
    expect((result.state.grid.root as Branch).data[1] as Leaf).toMatchObject({
      data: { views: ['workspace'] },
    })
  })

  it('未被引用的页签救回主栏；没有渲染身份的孤儿记录丢弃', () => {
    const state = dock(
      { type: 'branch', data: [leaf('g1', ['leftrail']), leaf('g2', ['workspace'])] },
      {
        leftrail: panel('leftrail', 'leftrail'),
        workspace: panel('workspace', 'workspace'),
        saved: panel('saved'),
        orphan: { id: 'orphan' },
      },
    )
    const result = repairDockState(state)
    const main = (result.state.grid.root as Branch).data[1] as Leaf
    expect(main.data.views).toContain('saved')
    expect(result.state.panels.orphan).toBeUndefined()
  })

  it('空 leaf 收起，单枝提升保尺寸', () => {
    const state = dock(
      {
        type: 'branch',
        data: [
          { type: 'branch', data: [leaf('g1', ['leftrail'])], size: 300 },
          leaf('g2', ['workspace']),
          leaf('g3', []),
        ],
      },
      { leftrail: panel('leftrail', 'leftrail'), workspace: panel('workspace', 'workspace') },
    )
    const result = repairDockState(state)
    const root = result.state.grid.root as Branch | Leaf
    expect(root.type).toBe('branch')
    expect((root as Branch).data).toHaveLength(2)
    expect(result.state.panels.orphan).toBeUndefined()
  })

  it('activeView 失衡归位，activeGroup 指向存在的主栏', () => {
    const state = dock(
      { type: 'branch', data: [leaf('g1', ['leftrail'], 'ghost'), leaf('g2', ['workspace'])] },
      { leftrail: panel('leftrail', 'leftrail'), workspace: panel('workspace', 'workspace') },
    )
    state.activeGroup = 'gone'
    const result = repairDockState(state)
    expect((result.state.grid.root as Branch).data[0] as Leaf).toMatchObject({
      data: { activeView: 'leftrail' },
    })
    expect(result.state.activeGroup).toBe('g2')
  })

  it('root 形状非法判失败；orNull 返回 null', () => {
    const bad = { grid: { root: { type: 'leaf', data: 3 } }, panels: {} } as unknown as SerializedDockview
    expect(() => repairDockState(bad)).toThrow(DockRepairError)
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(repairDockStateOrNull(bad)).toBeNull()
      expect(err).toHaveBeenCalled()
    } finally {
      err.mockRestore()
    }
    expect(repairDockStateOrNull(null)).toBeNull()
  })
})
