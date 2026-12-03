/**
 * Bot 编辑/创建里的技能选择器（2026-12-03 改为**本地清单**）。
 *
 * 旧实现嵌远端 docs 的 skills picker（iframe）+ 搜索回退——主区「技能与工具」
 * 早已换成本地仓库（AGENTS 2026-11-25 三），编辑框还留着旧货。现在直接列宿主
 * 随包技能目录（`pi_skills_search`，与主区同源），按目标 bot 的 profile 读已装
 * 状态；安装/移除写该 bot 自己的 home（`pi_skill_install` / `pi_skill_remove`
 * 的 `profile` 参数）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

import type { RosterRow } from './types'

interface LocalSkillRow {
  name: string
  description?: string
  category?: string
  installed?: boolean
}

interface HubSkillsSectionProps {
  /** 已有的 bot（按它的 profile 读写）；省略 = 启动档案。 */
  bot?: RosterRow
  onInstalled?: (name: string) => void
}

export function HubSkillsSection({ bot, onInstalled }: HubSkillsSectionProps) {
  const profile = bot?.name
  const [rows, setRows] = useState<LocalSkillRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const result = await invoke<{ entries?: LocalSkillRow[] }>('pi_skills_search', {
        query: '',
        profile: profile ?? null,
      })
      setRows(result.entries ?? [])
      setError(null)
    } catch (e) {
      console.error('[skills-hub] 本地技能清单读取失败', e)
      setRows([])
      setError(String(e))
    }
  }, [profile])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const list = rows ?? []
    if (needle === '') return list
    return list.filter(
      (row) =>
        row.name.toLowerCase().includes(needle) ||
        (row.description ?? '').toLowerCase().includes(needle),
    )
  }, [query, rows])

  const installedCount = useMemo(
    () => (rows ?? []).filter((row) => row.installed === true).length,
    [rows],
  )

  const toggle = async (row: LocalSkillRow) => {
    if (busy !== null) return
    setBusy(row.name)
    setError(null)
    try {
      if (row.installed === true) {
        await invoke('pi_skill_remove', { name: row.name, profile: profile ?? null })
      } else {
        await invoke('pi_skill_install', { name: row.name, profile: profile ?? null })
        onInstalled?.(row.name)
      }
      await refresh()
    } catch (e) {
      console.error('[skills-hub] 技能开关失败', e)
      setError(String(e))
    } finally {
      setBusy(null)
    }
  }

  if (rows === null) {
    return <p className="m-0 text-[13px] text-(--ui-text-tertiary)">读取本地技能…</p>
  }

  return (
    <div className="flex min-h-0 flex-col gap-2" data-slot="bots-skills-local">
      <div className="flex items-center gap-2">
        <input
          className="h-8 min-w-0 flex-1 rounded-md border border-(--ui-stroke-secondary) bg-transparent px-2 text-[13px]"
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索本地技能…"
          value={query}
        />
        <span className="shrink-0 text-[12px] text-(--ui-text-tertiary)">
          {installedCount}/{rows.length}
        </span>
      </div>
      {error !== null && (
        <p className="m-0 text-[12px] wrap-anywhere text-(--ui-red)">{error}</p>
      )}
      <div className="max-h-64 overflow-y-auto overscroll-y-contain rounded-md border border-(--ui-stroke-tertiary)">
        {visible.length === 0 ? (
          <p className="m-0 px-2 py-2 text-[13px] text-(--ui-text-tertiary)">没有匹配的技能。</p>
        ) : (
          visible.map((row) => (
            <div
              className="flex items-center gap-2 border-b border-(--ui-stroke-tertiary) px-2 py-1.5 last:border-b-0"
              key={row.name}
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] text-(--ui-text-primary)">{row.name}</div>
                {row.description ? (
                  <div className="line-clamp-2 text-[12px] text-(--ui-text-tertiary)">
                    {row.description}
                  </div>
                ) : null}
              </div>
              <button
                className="shrink-0 rounded-md px-2 py-1 text-[12px] text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) disabled:opacity-50"
                disabled={busy !== null}
                onClick={() => void toggle(row)}
                type="button"
              >
                {row.installed === true ? '移除' : '安装'}
              </button>
            </div>
          ))
        )}
      </div>
      <p className="m-0 text-[11px] text-(--ui-text-tertiary)">
        技能装进该机器人自己的目录（~/.rpi/agent/profiles/&lt;名字&gt;/skills），不影响其它机器人。
      </p>
    </div>
  )
}
