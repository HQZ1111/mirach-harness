/**
 * 宿主壳 i18n（host.ts）：语言键、兜底、字典覆盖。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { hostT } from '@/i18n/host'

describe('hostT', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('中文环境返回原键（字典 zh = 原文）', () => {
    localStorage.setItem('mirach:locale', 'zh-CN')
    expect(hostT('网关')).toBe('网关')
    expect(hostT('新建会话')).toBe('新建会话')
  })

  it('英文环境返回英文，未收录的键原样返回', () => {
    localStorage.setItem('mirach:locale', 'en')
    expect(hostT('网关')).toBe('Gateway')
    expect(hostT('未收录的文案')).toBe('未收录的文案')
  })

  it('未设置时按系统语言推断（zh* → 中文）', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('zh-CN')
    expect(hostT('产物')).toBe('产物')
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US')
    expect(hostT('产物')).toBe('Artifacts')
  })
})
