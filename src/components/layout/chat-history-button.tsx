/**
 * 聊天记录钮（对话区标题栏右上角，语音通话钮右侧；2026-11-15 用户定稿
 * "右边再加个聊天记录的图标，和微信一样"）。
 *
 * 2026-12-02 二改（用户口径）：**会话级产物列表**——与左侧栏「产物」全局页
 * 同款列表，但锁定当前会话、无筛选（"两个样子一样的，但是全局的有人格和
 * 会话可以筛选"）。数据 = 镜像 $artifactRegistry 的当前会话切片（transcript 是耐久
 * 副本，卡片渲染时重新注册）。点行 → 打开「产物」视图（会话模式）并选中。
 */
import { HistoryIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FC } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from 'zustand'

import { mainViewStore } from '@/components/panes/main-view-store'
import { sessionCatalog } from '@/components/panes/session-manage/session-catalog'
import { useStore as useNanoStore } from '@nanostores/react'
import { showArtifact } from '@/components/panes/artifacts-code-store'
import { $artifactRegistry } from '@/hermes-mirror/store/artifacts'

const KIND_LABEL = (kind: string): string =>
  kind === 'html' ? 'HTML 页' : kind === 'svg' ? 'SVG 图' : '代码'

const TIME_FMT = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
})

export const ChatHistoryButton: FC = () => {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)

  const registry = useNanoStore($artifactRegistry)
  const activeSessionId = useStore(sessionCatalog, (s) => s.activeId)

  const rows = useMemo(() => {
    if (!activeSessionId) return []
    return [...(registry[activeSessionId] ?? [])].sort((a, b) => b.updatedAt - a.updatedAt)
  }, [registry, activeSessionId])

  // 浮层必须 **portal 到 body**：列头 `.chat-tab-label` 有 overflow:hidden
  // （75px 顶带的裁切语义），挂在里面会被裁成只剩标题行（2026-11-15 实测）。
  const openAt = () => {
    const el = rootRef.current?.querySelector('[data-slot="chat-history-button"]')
    const r = el?.getBoundingClientRect()
    if (!r) return
    setPos({ top: r.bottom + 6, right: window.innerWidth - r.right })
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (rootRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    const onScroll = () => setOpen(false)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [open])

  const openArtifact = (id: string) => {
    showArtifact(id)
    mainViewStore.getState().setView('artifacts')
    setOpen(false)
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        aria-expanded={open}
        aria-label="聊天记录"
        title="聊天记录"
        className="pointer-events-auto flex size-8 shrink-0 items-center justify-center rounded-[4px] text-muted-foreground transition-colors hover:text-foreground"
        data-slot="chat-history-button"
        onClick={() => (open ? setOpen(false) : openAt())}
        type="button"
      >
        <HistoryIcon className="size-[20px]" />
      </button>
      {open &&
        pos !== null &&
        createPortal(
          <div
            className="absolute z-50 max-h-[min(60vh,420px)] w-72 overflow-y-auto rounded-xl border border-(--stroke) bg-(--surface) p-1.5 shadow-(--shadow-pop)"
            data-slot="chat-history-popover"
            ref={popoverRef}
            style={{ position: 'fixed', top: pos.top, right: pos.right }}
          >
            <div className="px-2 py-1.5 text-[11px] font-medium tracking-wide text-(--text-3)">
              聊天记录
            </div>
            {rows.length === 0 && (
              <div className="px-2 py-3 text-xs text-(--text-3)">当前会话还没有产物。</div>
            )}
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {rows.map((row) => (
                <li key={row.id}>
                  <button
                    className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-foreground/[0.04]"
                    data-slot="chat-history-row"
                    onClick={() => openArtifact(row.id)}
                    type="button"
                  >
                    <div className="flex items-center gap-2 text-[10px] text-(--text-3)">
                      <span>{KIND_LABEL(row.kind)}</span>
                      <span className="tabular-nums">v{row.versions.length}</span>
                      <span className="tabular-nums">
                        {TIME_FMT.format(new Date(row.updatedAt))}
                      </span>
                    </div>
                    <div className="truncate text-xs text-(--text)" title={row.title}>
                      {row.title}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  )
}
