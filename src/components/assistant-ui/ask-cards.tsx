/**
 * ask 工具交互卡（docs/pi-coverage.md：ask 交互卡）。
 *
 * 形态 = hermes clarify 卡（2026-12-02 施工图）：问题块 + 选项字母快捷键 +
 * 自由文本 + 单一确认条。**交互件逐字复用镜像**（`clarify/core/*`：
 * QuestionBlock / ChoiceButton / ClarifyConfirmBar / useClarifyKeys /
 * submit-shortcut），本文件只是宿主薄壳：只负责把 `askBridge` 的
 * `PendingAsk` 投影成 `ClarifyQuestion`、保留原有状态机（selected/other
 * 两栏、取消 = dismissed）并应答。
 *
 * 数据面：`askBridge`（`pi_ask_pending` 拉取，Rust AskRegistry 为真相）。
 * 应答：`pi_ask_response` → pi `AskTool::respond_ui`。
 *
 * **未用官方 `ElicitationForm`**：它的 `fields` 是静态展示（value 是字符串，
 * 没有选择交互），无法承载真实作答——用它只能看不能答（等于假 UI）。
 */
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'

import { I18nProvider } from '@/hermes-mirror/i18n'

import { ClarifyConfirmBar } from '@/hermes-mirror/components/assistant-ui/clarify/core/confirm-bar'
import { emptyStage, QuestionBlock } from '@/hermes-mirror/components/assistant-ui/clarify/core/question-block'
import { CLARIFY_ICON_CLASS, ClarifyShell } from '@/hermes-mirror/components/assistant-ui/clarify/core/shell'
import { useClarifyKeys } from '@/hermes-mirror/components/assistant-ui/clarify/core/use-clarify-keys'
import { handleClarifySubmitShortcut } from '@/hermes-mirror/components/assistant-ui/clarify/submit-shortcut'
import { type ClarifyQuestion } from '@/hermes-mirror/store/clarify'
import { useI18n } from '@/i18n'
import { MessageQuestion } from '@/lib/icons'
import { dispatchNativeNotification } from '@/lib/native-notify'

import { mapQuestions } from './ask-map'
import { askBridge, useAskBridge, type PendingAsk } from './ask-bridge'

/** 语言偏好与 plugin-pane / cron-pane 同一份判定（宿主 `mirach:locale`）。 */
function hostLocale(): 'en' | 'zh' {
  try {
    return new URLSearchParams(window.location.search).get('lang') === 'en' ||
      localStorage.getItem('mirach:locale') === 'en'
      ? 'en'
      : 'zh'
  } catch {
    return 'zh'
  }
}
function AskCard({ item }: { item: PendingAsk }) {
  const { t } = useI18n()
  const copy = t.assistant.clarify

  const mapped = useMemo(() => mapQuestions(item.request.questions), [item])
  const questions = useMemo(() => mapped.map((m) => m.question), [mapped])

  const [staged, setStaged] = useState<Record<string, { choices: string[]; draft: string }>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement | null>(null)

  const stageFor = (qid: string) => staged[qid] ?? emptyStage

  const stagedAnswer = (question: ClarifyQuestion): string | null => {
    const stage = staged[question.qid] ?? emptyStage
    const draft = stage.draft.trim()

    // 与原有状态机一致：选项与自由文本各自独立（pi 的 AskAnswer 同时带
    // selected 与 other 两个字段）。
    return stage.choices.length > 0 || draft !== '' ? (draft !== '' ? draft : stage.choices.join('\n')) : null
  }

  const answeredCount = questions.filter((q) => stagedAnswer(q) !== null).length
  const answered = answeredCount === questions.length && questions.length > 0

  const toggleChoice = (question: ClarifyQuestion, choice: string) => {
    setStaged((current) => {
      const stage = current[question.qid] ?? emptyStage
      const next = question.multiSelect
        ? stage.choices.includes(choice)
          ? stage.choices.filter((value) => value !== choice)
          : [...stage.choices, choice]
        : stage.choices.includes(choice)
          ? []
          : [choice]
      // 单选的自由文本也保留（与原先一致，两者一起提交）。
      return { ...current, [question.qid]: { choices: next, draft: stage.draft } }
    })
  }

  const draftFor = (question: ClarifyQuestion, value: string) => {
    setStaged((current) => {
      const stage = current[question.qid] ?? emptyStage
      return { ...current, [question.qid]: { choices: stage.choices, draft: value } }
    })
  }

  const clearStage = (question: ClarifyQuestion) => {
    setStaged((current) => ({ ...current, [question.qid]: emptyStage }))
  }

  const isStaged = (question: ClarifyQuestion) => stagedAnswer(question) !== null

  const submit = async () => {
    if (!answered || busy) return
    setBusy(true)
    setError(null)
    try {
      const answers = item.request.questions.map((q, i) => {
        const entry = mapped[i]!
        const stage = staged[entry.question.qid] ?? emptyStage
        const other = stage.draft.trim()
        return {
          questionId: q.id ?? String(i),
          selected: stage.choices.map((display) => entry.labelByDisplay.get(display) ?? display),
          ...(other !== '' ? { other } : {}),
        }
      })
      await askBridge.getState().respond(item.id, answers, false)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const dismiss = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await askBridge.getState().respond(item.id, [], true)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const keys = useClarifyKeys({
    enabled: !busy,
    formRef,
    isStaged,
    onClear: clearStage,
    onConfirm: () => void submit(),
    onToggle: toggleChoice,
    questions,
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (answered && !busy) void submit()
  }

  return (
    <form
      aria-busy={busy || undefined}
      aria-label={copy.oneQuestion}
      className="grid gap-4"
      data-clarify-batch={questions.length}
      data-clarify-choices={questions[keys.activeQuestion]?.choices?.length ?? 0}
      onKeyDownCapture={handleClarifySubmitShortcut}
      onSubmit={handleSubmit}
      ref={formRef}
    >
      {/* footer 里的卡片与 ApprovalCards 同底（shell 默认的 --ui-bg-card
          在输入框上方偏透，这里换成宿主卡面）。内距取上游 widget shell 的
          px-3.5/py-3；圆角用宿主 composer 半径（与旁边审批卡一致）。 */}
      <ClarifyShell className="grid gap-3 rounded-(--composer-radius) bg-(--surface) px-3.5 py-3 shadow-sm">
        <div className="flex items-start gap-2">
          <span className="flex-1 text-[0.6875rem] leading-4 text-(--ui-text-tertiary)">
            {questions.length === 1 ? copy.oneQuestion : copy.questionProgress(answeredCount, questions.length)}
          </span>
          <MessageQuestion aria-hidden className={CLARIFY_ICON_CLASS} />
        </div>
        {questions.map((question, index) => (
          <div className="grid gap-1" key={question.qid}>
            {mapped[index]!.header !== undefined && (
              <div className="flex items-baseline gap-2 text-xs text-(--text-3)">
                <span className="font-medium tracking-wide uppercase">{mapped[index]!.header}</span>
              </div>
            )}
            <QuestionBlock
              cursor={keys.activeQuestion === index ? keys.cursorRow : null}
              disabled={busy}
              onActivate={() => keys.focusQuestion(index)}
              onDraft={(value) => draftFor(question, value)}
              onOtherFocus={() => keys.onOtherFocus(index)}
              onOther={() => {
                keys.focusQuestion(index)
                requestAnimationFrame(() => {
                  document
                    .querySelector<HTMLTextAreaElement>(
                      `[data-clarify-batch-question="${question.qid}"] textarea`
                    )
                    ?.focus()
                })
              }}
              otherTyping={Boolean(stageFor(question.qid).draft.trim())}
              onPick={(choiceIndex) => keys.pick(index, choiceIndex)}
              question={question}
              staged={stageFor(question.qid)}
            />
          </div>
        ))}
      </ClarifyShell>
      {error !== null && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
      <ClarifyConfirmBar
        canConfirm={answered}
        disabled={busy}
        onSkip={() => void dismiss()}
        submitting={busy}
      />
    </form>
  )
}

export function AskCards() {
  const { pending } = useAskBridge()
  const notifiedRef = useRef<Set<string>>(new Set())
  // rpi 的 ask_user 是插件 runtime action（不进 AgentEvent 流），SSE 上没有
  // ask_request 信号——卡片数据以 Rust 邮箱投影为真相，挂载即拉一次 +
  // 轮询（run 被工具调用卡住时用户必须看到问题卡）。无会话时命令返回
  // 空数组，轮询成本 = 锁内查表。
  useEffect(() => {
    void askBridge.getState().refresh()
    const timer = window.setInterval(() => {
      void askBridge.getState().refresh()
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])
  // 新提问 = 需要人：窗口失焦时弹 OS 通知（同一条提问只提醒一次）。
  useEffect(() => {
    const fresh = pending.filter((item) => !notifiedRef.current.has(item.id))
    if (fresh.length === 0) return
    for (const item of fresh) notifiedRef.current.add(item.id)
    const first = fresh[0]!.request.questions[0]?.question ?? '助手需要你的回答'
    dispatchNativeNotification({
      kind: 'input',
      title: '助手需要你的回答',
      body: first.slice(0, 160),
      tag: fresh[0]!.id,
    })
  }, [pending])
  if (pending.length === 0) return null
  return (
    <I18nProvider configClient={null} initialLocale={hostLocale()}>
      <div className="mb-3 flex flex-col gap-4">
        {pending.map((item) => (
          <AskCard key={item.id} item={item} />
        ))}
      </div>
    </I18nProvider>
  )
}
