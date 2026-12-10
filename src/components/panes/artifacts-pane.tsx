/**
 * 「产物」页 = hermes 新版 Library（`hermes-mirror/app/library/library-page.tsx`
 * 逐字复制，2026-12-09 对齐）+ 宿主保留的「生成物」页签（code/html/svg 预览）。
 *
 * 数据真相只有一份：镜像 `$artifactRegistry`（transcript 卡片注册）。旧的宿主
 * `artifact-store` 已删。页签 / 页头 / 内容线全部走 `HostPage` 骨架令牌。
 */
import { useStore } from '@nanostores/react'
import { useStore as useZustandStore } from 'zustand'
import { X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { CodePreview } from '@/components/preview/code-preview'
import { HostPage, HostPageTabs } from '@/components/layout/host-page'
import { ensureCapabilitiesWiring } from '@/components/panes/capabilities-pane'
import { installLibraryHostBridge } from '@/components/panes/library-host-bridge'
import { mainViewStore } from '@/components/panes/main-view-store'
import { $artifactsPage, type ArtifactsTab } from '@/components/panes/artifacts-code-store'
import { sessionCatalog, sessionDisplayName } from '@/components/panes/session-manage/session-catalog'
import '@/hermes-mirror/app/redesign/tokens/index.css'
import '@/hermes-mirror/app/redesign/portal-pages.css'
import { LibraryPage } from '@/hermes-mirror/app/library/library-page'
import SvgRenderer from '@/hermes-mirror/components/assistant-ui/embeds/svg-embed'
import { I18nProvider } from '@/hermes-mirror/i18n'
import { $artifactRegistry, type ArtifactRecord } from '@/hermes-mirror/store/artifacts'
import { cn } from '@/lib/utils'

/** Library 页固定中文（用户 2026-12-09：“翻译成中文”）；configClient 挡住
 *  全局设置里的 en 覆盖，页内页签/空态/按钮全走 zh bundle。 */
const zhConfigClient = {
  getConfig: async () => ({ display: { language: 'zh' } }) as never,
  saveConfig: async () => ({ ok: true }),
}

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

function CodeArtifactsView() {
  const registry = useStore($artifactRegistry)
  const page = useStore($artifactsPage)
  const entries = useZustandStore(sessionCatalog, (s) => s.entries)
  const [personaFilter, setPersonaFilter] = useState<null | string>(null)
  const [sessionFilter, setSessionFilter] = useState<null | string>(null)

  const rows = useMemo(() => {
    let all = Object.entries(registry).flatMap(([sessionId, records]) =>
      records.map((record) => ({ sessionId, record }))
    )
    if (personaFilter) {
      all = all.filter((row) => (entries[row.sessionId]?.profile ?? 'default') === personaFilter)
    }
    if (sessionFilter) {
      all = all.filter((row) => row.sessionId === sessionFilter)
    }
    return all.sort((a, b) => b.record.updatedAt - a.record.updatedAt)
  }, [registry, entries, personaFilter, sessionFilter])

  const selected = (page.id ? rows.find((row) => row.record.id === page.id) : undefined) ?? rows[0]

  const sessionOptions = useMemo(
    () =>
      Object.values(entries)
        .filter((entry) => !personaFilter || (entry.profile ?? 'default') === personaFilter)
        .sort((a, b) => (b.lastModifiedMs ?? 0) - (a.lastModifiedMs ?? 0))
        .slice(0, 50),
    [entries, personaFilter]
  )

  const selectClass =
    'h-7 max-w-44 rounded-md border border-(--ui-stroke-tertiary) bg-(--surface) px-2 text-xs'

  return (
    <div className="host-page__scroll">
      <div className="host-page__inner flex min-h-full gap-3">
        <div className="flex w-[280px] shrink-0 flex-col gap-3">
          <div className="flex items-center gap-1.5">
            <select
              aria-label="按人格筛选"
              className={selectClass}
              onChange={(e) => setPersonaFilter(e.target.value || null)}
              value={personaFilter ?? ''}
            >
              <option value="">全部人格</option>
              {[...new Set(Object.values(entries).map((entry) => entry.profile ?? 'default'))].map((profile) => (
                <option key={profile} value={profile}>
                  {profile === 'default' ? 'Mirach' : profile}
                </option>
              ))}
            </select>
            <select
              aria-label="按会话筛选"
              className={selectClass}
              onChange={(e) => setSessionFilter(e.target.value || null)}
              value={sessionFilter ?? ''}
            >
              <option value="">全部会话</option>
              {sessionOptions.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {sessionDisplayName(entry) || '未命名会话'}
                </option>
              ))}
            </select>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-auto rounded-xl border border-(--ui-stroke-tertiary) bg-(--surface) p-1.5">
            {rows.length === 0 ? (
              <div className="text-muted-foreground p-4 text-xs leading-relaxed">
                还没有生成物。对话里生成较长的 HTML / SVG / 代码块后会自动出现在这里。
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
                    onClick={() => $artifactsPage.set({ id: record.id, tab: 'code' })}
                    type="button"
                  >
                    <span className="truncate text-xs font-medium">{record.title}</span>
                    <span className="text-muted-foreground truncate text-[10px]">
                      {kindLabel(record.kind)} · {sessionName} · v{record.versions.length}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl border border-(--ui-stroke-tertiary) bg-(--surface)">
          {selected ? (
            <ArtifactPreview record={selected.record} />
          ) : (
            <div className="text-muted-foreground grid h-full place-items-center text-xs">
              选择一个生成物以预览
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function ArtifactsPane() {
  ensureCapabilitiesWiring()
  useEffect(() => {
    // Library 的上游页面骨架全靠 `[data-shell='portal']` 门控的 CSS；本页挂载期
    // 在根上开门，卸载即撤（聊天壳其余部分不受影响）。
    const root = document.documentElement
    const had = root.dataset.shell
    root.dataset.shell = 'portal'
    const dispose = installLibraryHostBridge()
    return () => {
      dispose()
      if (had === undefined) delete root.dataset.shell
      else root.dataset.shell = had
    }
  }, [])
  const page = useStore($artifactsPage)

  return (
    <HostPage
      band={
        <button
          aria-label="关闭产物"
          className="inline-flex size-7 items-center justify-center rounded-md text-(--ui-text-secondary) hover:bg-(--hover-wash) hover:text-(--ui-text-primary)"
          onClick={() => mainViewStore.getState().showChat()}
          type="button"
        >
          <X className="size-[var(--size-icon-sm)]" />
        </button>
      }
      bare
      className="host-page--library"
    >
      <HostPageTabs<ArtifactsTab>
        onChange={(tab) => $artifactsPage.set({ ...$artifactsPage.get(), tab })}
        tabs={[
          { id: 'library', label: '资料库' },
          { id: 'code', label: '生成物' },
        ]}
        value={page.tab}
      />
      {page.tab === 'code' ? (
        <CodeArtifactsView />
      ) : (
        <div className="host-page__scroll host-page--library">
          <I18nProvider configClient={zhConfigClient} initialLocale={hostLocale()}>
            <LibraryPage />
          </I18nProvider>
        </div>
      )}
    </HostPage>
  )
}
