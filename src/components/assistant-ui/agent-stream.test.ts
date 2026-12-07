import { describe, expect, it } from 'vitest'

import { shouldSkipReplayFrame } from './agent-stream'

const dedupe = (until: number, ids: string[]) => ({ until, ids: new Set(ids) })

describe('shouldSkipReplayFrame（断档重水合水位裁剪）', () => {
  it('范围内 + messageId 已在快照 → 丢', () => {
    expect(shouldSkipReplayFrame(dedupe(10, ['m1']), 5, 'm1')).toBe(true)
  })

  it('范围外 / 无 messageId / 无范围 → 不丢', () => {
    expect(shouldSkipReplayFrame(dedupe(10, ['m1']), 11, 'm1')).toBe(false)
    expect(shouldSkipReplayFrame(dedupe(10, ['m1']), 5, undefined)).toBe(false)
    expect(shouldSkipReplayFrame(dedupe(10, ['m1']), 5, 'other')).toBe(false)
    expect(shouldSkipReplayFrame(null, 5, 'm1')).toBe(false)
  })
})
