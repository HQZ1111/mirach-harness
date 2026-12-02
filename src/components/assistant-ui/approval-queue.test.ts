/**
 * 审批队列（2026-12-02）：按会话分桶、后端对账、busy 宽限。
 */
import { beforeEach, describe, expect, it } from 'vitest'

import { approvalQueue, type ApprovalItem } from '@/components/assistant-ui/approval-queue'

const item = (id: string, sessionId: string, createdAt = 1): ApprovalItem => ({
  id,
  sessionId,
  tool: 'bash',
  args: { cmd: id },
  createdAt,
})

const bucket = (sessionId: string) => approvalQueue.getState().bySession[sessionId] ?? []

describe('approvalQueue', () => {
  beforeEach(() => {
    approvalQueue.setState({ bySession: {} })
  })

  it('按会话分桶且保序，重复 id 幂等', () => {
    approvalQueue.getState().enqueue(item('a', 's1', 1))
    approvalQueue.getState().enqueue(item('b', 's1', 2))
    approvalQueue.getState().enqueue(item('c', 's2', 3))
    approvalQueue.getState().enqueue(item('a', 's1', 1))

    expect(bucket('s1').map((row) => row.id)).toEqual(['a', 'b'])
    expect(bucket('s2').map((row) => row.id)).toEqual(['c'])
  })

  it('remove 只删该条，空桶消失', () => {
    approvalQueue.getState().enqueue(item('a', 's1'))
    approvalQueue.getState().enqueue(item('b', 's1'))
    approvalQueue.getState().remove('a')

    expect(bucket('s1').map((row) => row.id)).toEqual(['b'])

    approvalQueue.getState().remove('b')
    expect('s1' in approvalQueue.getState().bySession).toBe(false)
  })

  it('reconcile 以后端为准剪掉残留，busy 行保留', () => {
    approvalQueue.getState().enqueue(item('stale', 's1', 1))
    approvalQueue.getState().enqueue(item('busy', 's1', 2))
    approvalQueue.getState().enqueue(item('fresh', 's2', 3))

    approvalQueue.getState().reconcile([item('busy', 's1', 2), item('fresh', 's2', 3)], new Set(['busy']))

    expect(bucket('s1').map((row) => row.id)).toEqual(['busy'])
    expect(bucket('s2').map((row) => row.id)).toEqual(['fresh'])
  })

  it('reconcile 追加后端新行并按 createdAt 排序', () => {
    approvalQueue.getState().enqueue(item('old', 's1', 10))

    approvalQueue.getState().reconcile([item('old', 's1', 10), item('new', 's1', 5)], new Set(['old']))

    expect(bucket('s1').map((row) => row.id)).toEqual(['new', 'old'])
  })

  it('clearSession 只清该会话', () => {
    approvalQueue.getState().enqueue(item('a', 's1'))
    approvalQueue.getState().enqueue(item('b', 's2'))

    approvalQueue.getState().clearSession('s1')

    expect(bucket('s1')).toEqual([])
    expect(bucket('s2').map((row) => row.id)).toEqual(['b'])
  })
})
