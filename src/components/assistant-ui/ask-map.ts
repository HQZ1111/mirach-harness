/**
 * pi `ask_user` 问题 → clarify `ClarifyQuestion` 的纯映射（2026-12-02
 * Clarify 施工图）。与组件分开，便于 node 环境直测（ask-cards 是 tsx）。
 *
 * 关键约束：回给插件 `ask_user` 的 selected 必须是**原始 option label**——
 * pi 的选项是 `{label, description?}`，clarify 的 choice 是字符串（允许换行
 * 承载理由），所以展示串把 description 拼在 label 后，`labelByDisplay`
 * 负责提交时映射回 label。
 */
import { type ClarifyQuestion, RECOMMENDED_LABEL } from '@/hermes-mirror/store/clarify'

import type { AskQuestion } from './ask-bridge'

export interface MappedQuestion {
  question: ClarifyQuestion
  header?: string
  /** 展示文案（label + 描述 + 建议后缀）→ wire label，应答原样回 plugin。 */
  labelByDisplay: Map<string, string>
}

/** 单题映射。`recommended` 按上游约定追加 `RECOMMENDED_LABEL` 后缀。 */
export function mapQuestion(q: AskQuestion, index: number): MappedQuestion {
  const labelByDisplay = new Map<string, string>()
  const choices = q.options.map((o, optionIndex) => {
    const display = `${o.label}${o.description ? `\n${o.description}` : ''}${
      q.recommended === optionIndex ? ` ${RECOMMENDED_LABEL}` : ''
    }`
    labelByDisplay.set(display, o.label)
    return display
  })
  return {
    question: {
      qid: q.id ?? `q${index}`,
      question: q.question,
      choices: choices.length > 0 ? choices : null,
      multiSelect: q.multi && choices.length > 0,
    },
    ...(q.header !== undefined ? { header: q.header } : {}),
    labelByDisplay,
  }
}

export function mapQuestions(questions: AskQuestion[]): MappedQuestion[] {
  return questions.map((q, i) => mapQuestion(q, i))
}
