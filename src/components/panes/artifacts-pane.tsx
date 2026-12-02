/**
 * 「产物」面板（hermes 制品浏览页的宿主对偶，2026-12-02）。
 *
 * 两个作用域（用户点名"一个全局，一个会话级"）：
 * - **全局**：所有会话里检测到的产物，按更新时间倒序；
 * - **本会话**：当前活动会话的产物。
 *
 * 数据源 = `artifact-store`（记忆-only，transcript 是耐久副本；卡片每次
 * 渲染重新注册）。点击行 → 右侧预览：code → CodePreview（shiki），
 * html → sandbox iframe，svg → 上游 SvgRenderer（带清洗）。
 */
import { useMemo, useState } from 'react'
import { PackageIcon, X } from 'lucide-react'
import { useStore } from 'zustand'

import { CodePreview } from '@/components/preview/code-preview'
import { mainViewStore } from '@/components/panes/main-view-store'
import { sessionCatalog, sessionDisplayName } from '@/components/panes/session-manage/session-catalog'
import { artifactStore, useArtifactStore, type ArtifactRecord } from '@/store/artifact-store'
import { cn } from '@/lib/utils'
import SvgRenderer from '@/hermes-mirror/components/assistant-ui/embeds/svg-embed'

type Scope = 'all' | 'session'

function kindLabel(kind: ArtifactRecord['kind']): string {
  return kind === 'html' ? 'HTML 页' : kind === 'svg' ? 'SVG 图' : '代码'
}

function ArtifactPreview({ record }: { record: ArtifactRecord }) {
  const version = record.versions.at(-1)

  if (!version) {
    return <div className="text-muted-foreground p-6 text-sm">该产物没有内容版本。</div>
  }

  if (record.kind === 'html') {
    return (
      <iframe
        className="h-full w-full rounded-lg border-0 bg-white"
        sandbox="allow-scripts allow-forms allow-modals"
        srcDoc={version.content}
        title={record.title}
      />
    )
  }

  if (record.kind === 'svg') {
    return (
      <div className="h-full overflow-auto rounded-lg border border-(--ui-stroke-tertiary) bg-white p-4">
        <SvgRenderer code={version.content} />
      </div>
    )
  }

  return (
    <div className="h-full overflow-auto">
      <CodePreview language={record.language || 'text'} text={version.content} />
    </div>
  )
}

export function ArtifactsPane() {
  const registry = useArtifactStore((s) => s.registry)
  const activeId = useArtifactStore((s) => s.activeId)
  const [scope, setScope] = useState<Scope>('all')

  const entries = useStore(sessionCatalog, (s) => s.entries)
  const activeSessionId = useStore(sessionCatalog, (s) => s.activeId)

  const rows = useMemo(() => {
    const all = Object.entries(registry).flatMap(([sessionId, records]) =>
      records.map((record) => ({ sessionId, record }))
    )
    const scoped =
      scope === 'session' && activeSessionId
        ? all.filter((row) => row.sessionId === activeSessionId)
        : all

    return scoped.sort((a, b) => b.record.updatedAt - a.record.updatedAt)
  }, [registry, scope, activeSessionId])

  const selected =
    (activeId ? rows.find((row) => row.record.id === activeId) : undefined) ?? rows[0]

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3 p-4">
      <header className="flex shrink-0 items-center gap-2">
        <PackageIcon className="text-muted-foreground size-[var(--size-icon-md)]" aria-hidden />
        <h2 className="text-sm font-semibold">产物</h2>
        <div className="text-muted-foreground text-xs">
          {rows.length} 项 · {scope === 'all' ? '全部会话' : '本会话'}
        </div>
        <button
          aria-label="关闭产物"
          className="ml-auto inline-flex size-7 items-center justify-center rounded-md hover:bg-(--hover-wash)"
          onClick={() => mainViewStore.getState().showChat()}
          type="button"
        >
          <X className="size-[var(--size-icon-sm)]" />
        </button>
      </header>

      <div className="flex shrink-0 items-center gap-1 text-xs">
        {(['all', 'session'] as const).map((value) => (
          <button
            className={cn(
              'rounded-md px-2.5 py-1 transition-colors',
              scope === value
                ? 'bg-(--select-wash) text-foreground'
                : 'text-muted-foreground hover:bg-(--hover-wash)'
            )}
            key={value}
            onClick={() => setScope(value)}
            type="button"
          >
            {value === 'all' ? '全局' : '本会话'}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex w-[280px] shrink-0 flex-col gap-1 overflow-auto rounded-xl border border-(--ui-stroke-tertiary) bg-(--surface) p-1.5">
          {rows.length === 0 ? (
            <div className="text-muted-foreground p-4 text-xs leading-relaxed">
              还没有产物。对话里生成较长的 HTML / SVG / 代码块后会自动出现在这里。
            </div>
          ) : (
            rows.map(({ sessionId, record }) => {
              const sessionName = sessionDisplayName(entries[sessionId]) || '未命名会话'
              const isActive = selected?.record.id === record.id

              return (
                <button
                  className={cn(
                    'flex flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                    isActive ? 'bg-(--select-wash)' : 'hover:bg-(--hover-wash)'
                  )}
                  key={record.id}
                  onClick={() => artifactStore.getState().select(record.id)}
                  type="button"
                >
                  <span className="truncate text-xs font-medium">{record.title}</span>
                  <span className="text-muted-foreground truncate text-[10px]">
                    {kindLabel(record.kind)} · {sessionName} · v{record.versions.length} ·{' '}
                    {new Date(record.updatedAt).toLocaleString()}
                  </span>
                </button>
              )
            })
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-(--ui-stroke-tertiary) bg-(--surface)">
          {selected ? (
            <ArtifactPreview record={selected.record} />
          ) : (
            <div className="text-muted-foreground grid h-full place-items-center text-xs">
              选择一个产物以预览
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
