/**
 * 会话域投影隔离（2026-12-03 用户："不同会话显示一样"）：
 * 桶互不覆盖、切走首帧为空、切回立即恢复缓存。
 */
import { describe, expect, it } from 'vitest'

import { todoBridge } from './todo-store'
import { jobsBridge } from './jobs-store'
import { dispatchToolDetails } from './tool-sidecar'
import { scopedActivate, scopedCommit, scopedInit } from './session-scoped-store'

describe('session-scoped helper', () => {
  it('提交写桶，只有焦点同步 value；切走立即空、切回恢复', () => {
    const empty = null
    let s = scopedInit<string | null>(empty)
    s = { ...s, ...scopedActivate(s, 'a', empty) }
    s = { ...s, ...scopedCommit(s, 'a', 'A 的待办') }
    expect(s.value).toBe('A 的待办')

    s = { ...s, ...scopedActivate(s, 'b', empty) }
    expect(s.value).toBeNull()
    expect(s.bySession.b).toBeUndefined()

    s = { ...s, ...scopedActivate(s, 'a', empty) }
    expect(s.value).toBe('A 的待办')
  })

  it('未聚焦写桶不污染当前 value；桶上限 20 淘汰最旧', () => {
    const empty = null
    let s = scopedInit<string | null>(empty)
    s = { ...s, ...scopedActivate(s, 'focus', empty) }
    s = { ...s, ...scopedCommit(s, 'bg', '后台') }
    expect(s.value).toBeNull()
    expect(s.bySession.bg).toBe('后台')

    for (let i = 0; i < 25; i += 1) {
      s = { ...s, ...scopedCommit(s, `s${i}`, `v${i}`) }
    }
    expect(Object.keys(s.bySession)).toHaveLength(20)
    expect(s.bySession.s0).toBeUndefined()
    expect(s.bySession.s24).toBe('v24')
  })
})

describe('dispatchToolDetails 带会话键', () => {
  const todoEvent = (content: string) => ({
    phase: 'end',
    result: {
      details: {
        schema: 'todo_list.v1',
        list: { phases: [{ tasks: [{ content, state: 'open' }] }] },
      },
    },
  })

  it('todo 事件按 threadKey 落各自会话桶，不互相覆盖', () => {
    todoBridge.getState().resetProjection()
    dispatchToolDetails('tool_execution', todoEvent('A 的任务'), 'main:a')
    dispatchToolDetails('tool_execution', todoEvent('B 的任务'), 'main:b')
    expect(todoBridge.getState().bySession.a?.phases[0].tasks[0].content).toBe('A 的任务')
    expect(todoBridge.getState().bySession.b?.phases[0].tasks[0].content).toBe('B 的任务')
  })

  it('后台作业事件同样按会话隔离', () => {
    jobsBridge.getState().resetProjection()
    const job = (id: string) => ({
      phase: 'update',
      partial: {
        details: {
          schema: 'pi.bash_job.v1', id, command: id, startedAtMs: 1,
          status: 'running', exitCode: null, pid: null, artifactPath: null,
          artifactTruncated: false, artifactError: null, outputTail: '', outputComplete: false,
        },
      },
    })
    dispatchToolDetails('tool_execution', job('ja'), 'main:a')
    dispatchToolDetails('tool_execution', job('jb'), 'main:b')
    expect(jobsBridge.getState().bySession.a?.map((j) => j.id)).toEqual(['ja'])
    expect(jobsBridge.getState().bySession.b?.map((j) => j.id)).toEqual(['jb'])
  })
})
