/**
 * 输入框下方的会话统计 dock（DSH `conversation.composer.dock` 的宿主对偶，
 * 2026-11-29 按上游 master 重写）。
 *
 * 来源（上游 master@841f76d，与安装版 DSH 实拍一致）：
 *   · `packages/client/ui-chat/src/client/chat/StatsPills.tsx` —— 两个药丸：
 *     activity（轮/步 + tok/s → 时间弹层）与 usage（总 token + 缓存命中 →
 *     token 弹层）；每个药丸是独立 dock 条目（插件可按 id 替换）。
 *   · `packages/client/ui-conversation/src/client/skeleton/ContextMeter.tsx`
 *     —— 上下文占用：**stats 行里的环 + 百分比**（14px 环 / 2px 描边 /
 *     12px 文字药丸），点击开占用明细面板。旧版把它挂在输入框动作组里，
 *     2026-11-29 用户实拍对比后要求归位到统计行（"上下文的环都大的出去了"）。
 *   · `InputBar.module.css` 的 `.dock`：`display:flex; align-items:center;
 *     justify-content:center; gap:12px; padding-top:4px; min-height:22px`。
 *   · `StatsPills.module.css` / `ContextMeter.module.css`：药丸 = 12px 文字、
 *     20px 行高、`padding:1px 8px`、`border-radius: var(--dsw-radius-sm)=8px`、
 *     14px 图标、透明底 + tertiary 文字，hover/展开 = interactive-bg-hover。
 *
 * 与上游的差异（都有因，且不改变读数口径）：
 *   · 弹层用宿主 motion Popover（视口钳位/翻转/关闭语义已具备），不引入
 *     CSS `position-anchor`（WebView2 支持面不确定）；皮肤按
 *     `stat-dialog.module.css`（16px 内距 / 12px 文字 / 标题带右侧读数 /
 *     标题下 0.5px 分隔线 / dl 两列右对齐）。
 *   · DSH 的 Compact/Detailed 显示档位来自其 dock 注入（宿主没有该设置），
 *     宿主恒为 Detailed。
 *   · 上下文明细面板：DSH 的启发式三段分布（系统/工具/消息）宿主没有数据
 *     面，按其"breakdown 缺席"分支渲染（单色总占用条 + `~已用 / 窗口`），
 *     不编造分布；窗口未知（models.json 没写 contextWindow）时给一个
 *     窗口设置入口——宿主 pi 的目录经常缺这个字段，没有别的入口。
 *
 * 数据源与降级：
 *   · 优先 `pi_session_stats`（Rust 折叠整条 JSONL：轮次/步数/模型用时/
 *     工具用时/TTFT/解码速度/token 桶），整会话口径、跨分页正确；
 *   · 投影缺席（无会话/读取失败）→ 屏幕折叠（严格对偶 DSH deriveStats 的
 *     兜底语义：只报屏幕内能看到的时间；屏幕折叠给不出 TTFT/解码速度就
 *     不显示，不拿解码时长冒充 TTFT）。
 */
import { FC, useEffect, useMemo, useState, type ReactNode } from 'react'
import { GaugeIcon, DatabaseIcon } from 'lucide-react'
import { useAuiState } from '@assistant-ui/react'
import { invoke } from '@tauri-apps/api/core'
import { useStore } from 'zustand'

import { sessionCatalog } from '@/components/panes/session-manage/session-catalog'
import { useUsageBridge } from '@/components/assistant-ui/usage-bridge'
import { useModelCatalog } from '@/components/assistant-ui/model-catalog-store'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/motion/popover'
import { cn } from '@/lib/utils'

/** `pi_session_stats` 的 wire 形状（Rust `session_stats_projection`）。 */
export interface SessionStatsProjection {
  path: string
  turns: number
  steps: number
  toolCalls: number
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  cacheWriteTokens: number
  reasoningTokens: number
  /** 计费口径总量 = 未缓存输入 + 缓存读取 + 缓存写入 + 输出（DSH
   *  billedInputTokens + outputTokens 同式；pi 的 total_tokens 同式）。 */
  totalTokens: number
  costTotal: number
  /** 首 token 平均（ms）：帧首 − 步骤起点，跨步骤平均；无样本 = null。 */
  ttftMs: number | null
  wallMs: number | null
  /** 模型用时（ms）：每步 步骤起点→末帧 求和（DSH stats.dialog.llmTime 口径）。 */
  llmMs?: number
  /** 工具调用用时（ms）：工具结果 − 发起该工具调用的步骤结束（DSH toolTime 口径）。 */
  toolMs?: number
  /** 解码段（帧首→帧尾）与对应输出 token：DSH SessionStats.decode 口径。 */
  decodeMs?: number
  decodeTokens?: number
}

// ── 纯格式化（逐字移植 DSH `token-format.ts` / `message-chrome.ts`） ──

/**
 * 紧凑 token 数：517 / 12.2K / 517K / 1.2M（≥100 取整，<100 保留一位）。
 */
export function formatTokens(value: number): string {
  const scaled = (candidate: number): string =>
    candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10)
  if (value < 1_000) return String(value)
  if (value < 1_000_000) return `${scaled(value / 1_000)}K`
  return `${scaled(value / 1_000_000)}M`
}

/** 精确 token 数（千位分隔，不取整）。 */
export function formatExactTokens(value: number): string {
  return value.toLocaleString('en-US')
}

/** tok/s：≥10 取整，<10 保留一位（DSH formatTokensPerSecond 同式）。 */
export function formatTokensPerSecond(tps: number): string {
  const clamped = Math.max(0, tps)
  return clamped >= 10
    ? String(Math.round(clamped))
    : String(Math.round(clamped * 10) / 10)
}

/**
 * 缓存命中率（DSH `formatCacheHitPercent` 的等价实现）：普通比例按整数位
 * 四舍五入，但**绝不把部分命中舍成 100**——一旦整数位会到 100，就加足够
 * 精度保留差额（99.9…）。全命中 = 100；没有计费输入 = null。
 */
export function formatCacheHitPercent(cacheReadTokens: number, promptTokens: number): string | null {
  if (promptTokens <= 0) return null
  const missed = promptTokens - cacheReadTokens
  if (missed === 0) return '100'
  const exact = (cacheReadTokens / promptTokens) * 100
  const rounded = Math.round(exact)
  if (rounded < 100) return String(rounded)
  for (let digits = 1; digits <= 6; digits += 1) {
    const fixed = exact.toFixed(digits)
    if (Number(fixed) < 100) return fixed
  }
  return '99.999999'
}

/** 紧凑时长（DSH zh 文案：45.2秒 / 2分42秒）。 */
export function formatDuration(ms: number): string {
  const seconds = ms / 1_000
  if (seconds < 60) return `${Math.round(seconds * 10) / 10}秒`
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}分${whole % 60}秒`
}

// ── 屏幕折叠兜底（DSH deriveStats 的窗口口径对偶） ──

type Part = {
  type: string
  startedAt?: number
  completedAt?: number
}

export interface WindowStats {
  turns: number
  steps: number
  /** 模型用时合计（ms）：assistant 消息 createdAt→completedAt；无样本 = 0。 */
  llmMs: number
  /** 工具调用用时合计（ms）：tool-call 部件 startedAt→completedAt；无样本 = 0。 */
  toolMs: number
  /** 屏幕折叠给不出 TTFT / 解码速度（部件只有解码段时长），恒 null。 */
  ttftMs: number | null
  decodeMs: number
  decodeTokens: number
}

/**
 * 从当前消息列表现场折叠统计（只有投影缺席时兜底）。字段名与投影刻意保持
 * 同名（DSH 同款：两种来源整体替换）。
 */
export function deriveStats(
  messages: readonly {
    role: string
    content: unknown
    createdAt?: unknown
    completedAt?: unknown
  }[],
): WindowStats {
  let turns = 0
  let steps = 0
  let llmMs = 0
  let toolMs = 0
  for (const m of messages) {
    if (m.role !== 'assistant') continue
    steps += 1
    turns += 1
    if (m.createdAt instanceof Date && typeof m.completedAt === 'number') {
      llmMs += Math.max(0, m.completedAt - m.createdAt.getTime())
    }
    if (!Array.isArray(m.content)) continue
    for (const raw of m.content as Part[]) {
      if (raw?.type !== 'tool-call') continue
      if (typeof raw.startedAt === 'number' && typeof raw.completedAt === 'number') {
        toolMs += Math.max(0, raw.completedAt - raw.startedAt)
      }
    }
  }
  return { turns, steps, llmMs, toolMs, ttftMs: null, decodeMs: 0, decodeTokens: 0 }
}

// ── 药丸 ──

const SEP = <span className="text-(--stroke) mx-[6px]" aria-hidden>·</span>

/** 明细弹层的一行（label 左、值右、等宽数字；DSH stat-dialog 的 dl 网格）。 */
const StatRow: FC<{ label: string; value: ReactNode }> = ({ label, value }) => (
  <>
    <dt className="text-(--text-3) min-w-0">{label}</dt>
    <dd className="text-(--text-2) m-0 text-right tabular-nums">{value}</dd>
  </>
)

const DIALOG_DETAILS =
  'grid grid-cols-[minmax(76px,auto)_minmax(0,1fr)] gap-x-[16px] gap-y-[6px] text-[12px] leading-[18px]'

/** 弹层皮肤（DSH stat-dialog.module.css：16px 内距 / 12px 文字 / prominent）。 */
const DIALOG_PANEL =
  'text-[12px] leading-[18px] min-w-[min(300px,calc(100vw-24px))] max-w-[min(440px,calc(100vw-24px))] p-[16px]'

/** 弹层标题行（图标 + 标题 + 右侧读数；下列 0.5px 分隔线）。 */
const DialogTitle: FC<{ icon: ReactNode; title: string; value?: ReactNode }> = ({
  icon,
  title,
  value,
}) => (
  <>
    <div className="text-(--text-1) mb-[8px] flex items-center justify-between gap-[16px] font-medium">
      <span className="inline-flex min-w-0 items-center gap-[6px]">
        {icon}
        {title}
      </span>
      {value !== undefined && <span className="tabular-nums">{value}</span>}
    </div>
    <div className="border-(--stroke-soft) mb-[10px] border-t" aria-hidden />
  </>
)

/** 一个统计药丸：静态读数（无明细）或按钮 + 弹层（DSH PlainPill / DialogPill）。 */
const StatPill: FC<{
  icon: ReactNode
  /** 完整读数纯文本（aria-label / title）。 */
  text: string
  /** pill 内容（分隔线由调用方拼）。 */
  label: ReactNode
  /** 有明细行才给：标题 / 标题右读数 / 内容。 */
  dialog?: { title: string; titleValue?: ReactNode; children: ReactNode }
}> = ({ icon, text, label, dialog }) => {
  const [open, setOpen] = useState(false)
  if (!dialog) {
    return (
      <span className="inline-flex min-w-0 text-current" title={text}>
        <span className="inline-flex max-w-full items-center gap-[6px] rounded-[8px] px-[8px] py-[1px] tabular-nums">
          <span className="inline-flex size-[14px] shrink-0 items-center justify-center">{icon}</span>
          <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{label}</span>
        </span>
      </span>
    )
  }
  return (
    <Popover align="center" onOpenChange={setOpen} open={open} side="top" sideOffset={8}>
      <PopoverTrigger>
        <button
          type="button"
          title={text}
          aria-label={text}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-slot="composer-stats-pill"
          className="hover:bg-(--hover-wash) hover:text-(--text-2) aria-expanded:bg-(--hover-wash) aria-expanded:text-(--text-2) text-(--text-3) inline-flex max-w-full cursor-pointer items-center gap-[6px] rounded-[8px] px-[8px] py-[1px] tabular-nums"
        >
          <span className="inline-flex size-[14px] shrink-0 items-center justify-center">{icon}</span>
          <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className={DIALOG_PANEL}>
        <DialogTitle icon={icon} title={dialog.title} value={dialog.titleValue} />
        <dl className={DIALOG_DETAILS}>{dialog.children}</dl>
      </PopoverContent>
    </Popover>
  )
}

// ── 上下文占用（DSH ContextMeter 的宿主形态） ──

/** 环几何（DSH：14px viewBox / 2px 描边）。 */
const RING_VIEWBOX = 14
const RING_RADIUS = 5.5
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

const ContextMeter: FC<{
  percent: number
  usedTokens: number
  contextWindow: number
  /** 窗口未知时唯一入口：写 models.json（宿主需要，DSH 无此面）。 */
  onSetContextWindow?: (tokens: number) => Promise<void>
}> = ({ percent, usedTokens, contextWindow, onSetContextWindow }) => {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const windowKnown = contextWindow > 0
  const reading = `${Math.round(percent)}%`
  const submit = () => {
    if (!onSetContextWindow) return
    const tokens = Number.parseInt(draft.replace(/[,_\s]/g, ''), 10)
    if (!Number.isFinite(tokens) || tokens <= 0) {
      setSaveError('请输入正整数 tokens')
      return
    }
    setSaving(true)
    setSaveError(null)
    onSetContextWindow(tokens)
      .catch((e) => setSaveError(e instanceof Error ? e.message : String(e)))
      .finally(() => setSaving(false))
  }
  return (
    <Popover align="center" onOpenChange={setOpen} open={open} side="top" sideOffset={8}>
      <PopoverTrigger>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={windowKnown ? `上下文已用 ${reading}` : '上下文窗口未知'}
          data-slot="composer-stats-context"
          className="hover:bg-(--hover-wash) hover:text-(--text-2) aria-expanded:bg-(--hover-wash) aria-expanded:text-(--text-2) text-(--text-3) inline-flex cursor-pointer items-center gap-[6px] rounded-[8px] px-[8px] py-[1px] tabular-nums"
        >
          <svg
            viewBox={`0 0 ${RING_VIEWBOX} ${RING_VIEWBOX}`}
            width="14"
            height="14"
            aria-hidden
            className="shrink-0"
          >
            <circle cx="7" cy="7" r={RING_RADIUS} fill="none" strokeWidth="2" className="stroke-(--stroke)" />
            <circle
              cx="7"
              cy="7"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={`${(RING_CIRCUMFERENCE * percent) / 100} ${RING_CIRCUMFERENCE}`}
              transform="rotate(-90 7 7)"
              className="stroke-(--text-3)"
            />
          </svg>
          <span>{windowKnown ? reading : '窗口未知'}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className={DIALOG_PANEL}>
        <div className="flex items-center gap-[6px]">
          <span className="text-(--text-3)">上下文已用</span>
          {windowKnown && <span className="text-(--text-1) font-medium tabular-nums">{reading}</span>}
          {windowKnown && (
            <span className="text-(--text-1) ml-auto font-medium tabular-nums">
              {`~${formatTokens(usedTokens)} / ${formatTokens(contextWindow)}`}
            </span>
          )}
        </div>
        <div className="bg-(--hover-wash) mt-[10px] mb-[12px] flex h-[4px] gap-px overflow-hidden rounded-full">
          {windowKnown && percent > 0 && (
            <div className="bg-(--text-3) h-full rounded-[1px]" style={{ width: `${percent}%` }} />
          )}
        </div>
        {!windowKnown && (
          <div className="flex flex-col gap-[8px]">
            <p className="text-(--text-3) m-0">
              {`当前模型未声明上下文窗口（models.json 缺 contextWindow）。已用 ${formatExactTokens(usedTokens)} tok。`}
            </p>
            <div className="flex items-center gap-[8px]">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submit()
                }}
                placeholder="例如 128000"
                className="border-(--stroke) bg-(--surface) text-(--text-1) h-[28px] min-w-0 flex-1 rounded-[6px] border px-[8px] text-[12px] outline-none"
              />
              <button
                type="button"
                onClick={submit}
                disabled={saving}
                className="border-(--stroke) hover:bg-(--hover-wash) h-[28px] shrink-0 rounded-[6px] border px-[8px] text-[12px] disabled:opacity-60"
              >
                {saving ? '保存中…' : '设置窗口'}
              </button>
            </div>
            {saveError !== null && <p className="text-(--danger) m-0">{saveError}</p>}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

// ── 组件本体 ──

export const ComposerStatsLine: FC<{ className?: string }> = ({ className }) => {
  const { usage } = useUsageBridge()
  const messages = useAuiState((s) => s.thread.messages)
  const isRunning = useAuiState((s) => s.thread.isRunning)
  const activeId = useStore(sessionCatalog, (s) => s.activeId)
  const catalog = useModelCatalog()
  const [projection, setProjection] = useState<SessionStatsProjection | null>(null)

  // 上下文环分母 = 当前模型的 models.json contextWindow。
  const contextWindow = catalog.currentModel
    ? (catalog.entries.find((e) => `${e.provider}/${e.id}` === catalog.currentModel)?.contextWindow ?? 0)
    : 0

  // 持久投影拉取：会话变化 / 消息数变化 / run 收尾都重拉（Rust 侧 stat 缓存，
  // append-only 文件不变即复用）。失败 = console 可见并退回屏幕口径（不编造）。
  const messageCount = messages.length
  useEffect(() => {
    let cancelled = false
    const path = activeId ? sessionCatalog.getState().entries[activeId]?.path : undefined
    if (activeId && !path) {
      // 目录还没就绪（行缺 path）：等下一次 catalog/messages 变化再拉。
      setProjection(null)
      return
    }
    invoke<SessionStatsProjection | null>('pi_session_stats', path ? { path } : {})
      .then((value) => {
        if (!cancelled) setProjection(value ?? null)
      })
      .catch((e) => {
        if (cancelled) return
        setProjection(null)
        console.error('[stats] 会话统计投影读取失败——退回屏幕折叠口径', e)
      })
    return () => {
      cancelled = true
    }
  }, [activeId, messageCount, isRunning])

  const screen = useMemo(() => deriveStats(messages), [messages])
  // 投影优先（整会话持久口径）；缺席退回屏幕折叠（DSH deriveStats 兜底）。
  // 时间面两者字段同名（DSH 刻意如此）；token 面投影缺席时用 run 级 usage
  // 桥（provider 本轮上报值），两者都不为 0 才显示 usage 药丸。
  const stats = projection ?? screen
  const tokens = projection
    ? {
        input: projection.inputTokens,
        cached: projection.cachedTokens,
        cacheWrite: projection.cacheWriteTokens,
        output: projection.outputTokens,
        total: projection.totalTokens,
      }
    : {
        input: usage?.inputTokens ?? 0,
        cached: usage?.cachedInputTokens ?? 0,
        cacheWrite: 0,
        output: usage?.outputTokens ?? 0,
        total: usage?.totalTokens ?? 0,
      }

  const billedInput = tokens.input + tokens.cached + tokens.cacheWrite
  const total = projection ? tokens.total : (usage?.totalTokens ?? billedInput + tokens.output)
  const cacheHit = formatCacheHitPercent(tokens.cached, billedInput)
  const decodeMs = projection?.decodeMs ?? 0
  const decodeTokens = projection?.decodeTokens ?? 0
  const speed = decodeMs > 0 ? formatTokensPerSecond(decodeTokens / (decodeMs / 1_000)) : null

  const turnsText = `${stats.turns} 轮 ${stats.steps} 步`
  const totalText = `${formatTokens(total)} tok`
  const cacheHitText = cacheHit !== null ? `缓存命中 ${cacheHit}%` : null
  const hasUsage = billedInput > 0 || tokens.output > 0

  // 活动药丸的明细行（DSH：0 值行不显示；一条都没有 = 静态读数）。
  const activityRows: ReactNode[] = []
  if ((stats.llmMs ?? 0) > 0)
    activityRows.push(<StatRow key="llm" label="模型用时" value={formatDuration(stats.llmMs ?? 0)} />)
  if ((stats.toolMs ?? 0) > 0)
    activityRows.push(<StatRow key="tool" label="工具调用用时" value={formatDuration(stats.toolMs ?? 0)} />)
  if (stats.ttftMs !== null)
    activityRows.push(<StatRow key="ttft" label="首 token 平均（TTFT）" value={formatDuration(stats.ttftMs)} />)
  if (speed !== null)
    activityRows.push(<StatRow key="speed" label="输出速度（TPS）" value={`${speed} tok/s`} />)

  // 上下文占用：用量存在才显示（DSH 同门控；宿主在窗口未知时给出设置入口）。
  const usedTokens = usage?.totalTokens ?? 0
  const contextPercent =
    contextWindow > 0 && usedTokens > 0 ? Math.min(100, (usedTokens / contextWindow) * 100) : 0
  const showContext = usedTokens > 0

  // 一条读数都没有时也不抽掉这一行：会话切换/统计加载中空着占位
  // （min-h 22 + pt 4），输入框不会因为统计条消失/出现上下跳。只有
  // New Chat（无活动会话）才真正不渲染这一行。
  const activeSession = useStore(sessionCatalog, (s) => s.activeId)
  if (stats.steps === 0 && !hasUsage && !showContext && !activeSession) return null

  return (
    <div
      data-slot="composer-stats-line"
      className={cn(
        // DSH InputBar `.dock`：居中、gap 12px、上间距 4px、预留 22px 行高
        // （读数到达时不改输入框高度）。
        'text-(--text-3) flex min-h-[22px] w-full items-center justify-center gap-[12px] pt-[4px] text-[12px] leading-[20px] tabular-nums',
        className,
      )}
    >
      {stats.steps > 0 && (
        <StatPill
          icon={<GaugeIcon className="size-[14px]" />}
          text={speed !== null ? `${turnsText} · ${speed} tok/s` : turnsText}
          label={
            <>
              {turnsText}
              {speed !== null && (
                <>
                  {SEP}
                  {`${speed} tok/s`}
                </>
              )}
            </>
          }
          dialog={
            activityRows.length > 0
              ? { title: '会话统计', titleValue: turnsText, children: activityRows }
              : undefined
          }
        />
      )}
      {hasUsage && (
        <StatPill
          icon={<DatabaseIcon className="size-[14px]" />}
          text={cacheHitText !== null ? `${totalText} · ${cacheHitText}` : totalText}
          label={
            <>
              {totalText}
              {cacheHitText !== null && (
                <>
                  {SEP}
                  {cacheHitText}
                </>
              )}
            </>
          }
          dialog={{
            title: 'Token 用量',
            titleValue: `${formatExactTokens(total)} tok`,
            children: (
              <>
                {cacheHit !== null && <StatRow label="缓存命中" value={`${cacheHit}%`} />}
                <StatRow label="未缓存输入" value={formatExactTokens(tokens.input)} />
                <StatRow label="缓存读取" value={formatExactTokens(tokens.cached)} />
                {tokens.cacheWrite !== 0 && (
                  <StatRow label="缓存写入" value={formatExactTokens(tokens.cacheWrite)} />
                )}
                <StatRow label="输出" value={formatExactTokens(tokens.output)} />
              </>
            ),
          }}
        />
      )}
      {showContext && (
        <ContextMeter
          percent={contextPercent}
          usedTokens={usedTokens}
          contextWindow={contextWindow}
          onSetContextWindow={catalog.setContextWindow}
        />
      )}
    </div>
  )
}
