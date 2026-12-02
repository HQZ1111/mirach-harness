/**
 * ask 卡的问题映射（2026-12-02 Clarify 施工图）：pi `ask_user` 的选项是
 * `{label, description?}`，clarify 的 choice 是展示字符串。这里锁住三件事：
 *
 * 1. 展示串 = label + 换行 + description +（建议项）`(Recommended)` 后缀；
 * 2. `labelByDisplay` 能把展示串映射回**原始 label**（回给插件的 selected
 *    必须是标题，不能带描述/后缀）；
 * 3. 无选项 = `choices: null`；`multi` 只在有选项时成立（clarify 的
 *    multiSelect 语义）；缺 id 时合成稳定 qid。
 */
import { describe, expect, it } from 'vitest'

import { RECOMMENDED_LABEL } from '@/hermes-mirror/store/clarify'

import { mapQuestion, mapQuestions } from '@/components/assistant-ui/ask-map'

describe('mapQuestion', () => {
  it('展示串带描述与建议后缀，labelByDisplay 回转原始 label', () => {
    const mapped = mapQuestion(
      {
        id: 'q-1',
        question: '选哪个？',
        options: [
          { label: '方案 A', description: '更快' },
          { label: '方案 B' },
        ],
        recommended: 0,
        multi: false,
      },
      0,
    )

    expect(mapped.question.qid).toBe('q-1')
    expect(mapped.question.question).toBe('选哪个？')
    expect(mapped.question.choices).toEqual([
      `方案 A\n更快 ${RECOMMENDED_LABEL}`,
      '方案 B',
    ])
    expect(mapped.question.multiSelect).toBe(false)
    expect(mapped.labelByDisplay.get(mapped.question.choices![0]!)).toBe('方案 A')
    expect(mapped.labelByDisplay.get(mapped.question.choices![1]!)).toBe('方案 B')
  })

  it('无选项 = choices null，multi 不成立', () => {
    const mapped = mapQuestion({ question: '补充说明？', options: [], multi: true }, 2)

    expect(mapped.question.choices).toBeNull()
    expect(mapped.question.multiSelect).toBe(false)
    expect(mapped.question.qid).toBe('q2')
  })

  it('有选项且 multi = 多选；header 透传', () => {
    const mapped = mapQuestion(
      { question: '哪些？', header: '范围', options: [{ label: 'A' }, { label: 'B' }], multi: true },
      0,
    )

    expect(mapped.question.multiSelect).toBe(true)
    expect(mapped.header).toBe('范围')
  })

  it('mapQuestions 保序映射', () => {
    const mapped = mapQuestions([
      { question: '一', options: [{ label: 'A' }], multi: false },
      { question: '二', options: [], multi: false },
    ])

    expect(mapped.map((m) => m.question.question)).toEqual(['一', '二'])
    expect(mapped.map((m) => m.question.qid)).toEqual(['q0', 'q1'])
  })
})
