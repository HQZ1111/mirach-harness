import { beforeEach, describe, expect, it } from 'vitest'

import { messageReactions } from './message-reactions-store'

const KEY = 'mirach:message-reactions.v1'

describe('messageReactions', () => {
  beforeEach(() => {
    localStorage.clear()
    messageReactions.setState({ byMessage: {} })
  })

  it('toggle 写入一条，再点同 emoji 撤回', () => {
    messageReactions.getState().toggle('m1', '👍')
    expect(messageReactions.getState().byMessage.m1?.map((r) => r.emoji)).toEqual(['👍'])
    messageReactions.getState().toggle('m1', '👍')
    expect(messageReactions.getState().byMessage.m1).toBeUndefined()
  })

  it('换 emoji = 替换（一条消息只留一个用户反应）', () => {
    messageReactions.getState().toggle('m1', '👍')
    messageReactions.getState().toggle('m1', '❤️')
    expect(messageReactions.getState().byMessage.m1?.map((r) => r.emoji)).toEqual(['❤️'])
  })

  it('持久化到 localStorage，clear 删除', () => {
    messageReactions.getState().toggle('m1', '😂')
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    expect(raw.byMessage.m1[0].emoji).toBe('😂')
    messageReactions.getState().clear('m1')
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}').byMessage.m1).toBeUndefined()
  })
})
