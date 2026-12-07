import { describe, expect, it } from 'vitest'

import { pendingForSession, type PendingUiRequest } from './approval-bridge'

const req = (id: string, sessionPath?: string): PendingUiRequest => ({
  id,
  method: 'confirm',
  payload: null,
  extensionId: null,
  sessionPath,
})

describe('pendingForSession', () => {
  it('只留当前会话的审批（路径分隔符/大小写不敏感）', () => {
    const out = pendingForSession(
      [req('a', 'C:\\Work\\S1.jsonl'), req('b', 'C:/work/s2.jsonl')],
      'c:/WORK/s1.jsonl',
    )
    expect(out.map((r) => r.id)).toEqual(['a'])
  })

  it('没有 sessionPath 的旧形状保留', () => {
    const out = pendingForSession([req('legacy')], 'C:/w/s.jsonl')
    expect(out.map((r) => r.id)).toEqual(['legacy'])
  })

  it('当前路径未知（启动/目录未就绪）不过滤', () => {
    const out = pendingForSession([req('a', 'C:/w/s.jsonl'), req('b')], undefined)
    expect(out.map((r) => r.id)).toEqual(['a', 'b'])
  })
})
