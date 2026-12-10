/**
 * 页面骨架原语（`styles/page-frame.css` + `tokens.css`「页面骨架」段）。
 *
 * **新页面规则（2026-12-09 用户定稿）**：整页替换对话的页面只允许用本文件
 * 的组件和 `--page-*` 令牌排版——页头第一行落在顶带标签中线（48），横向
 * 留白继承左栏内容线（--rail-gutter），列宽上限 --page-column-max。
 * 不要再在页面里写 `px-4` / `pt-[21px]` / `max-w-3xl` 这类一次性值。
 *
 * 上游自带 PageHeader 的页面（Library）用 `bare`：只套顶部与内容线，
 * 内部仍走上游页面骨架。
 */
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

interface HostPageProps {
  children: ReactNode
  className?: string
  /** 顶带 chrome（关闭钮等）；在标签中线一行、右对齐。 */
  band?: ReactNode
  /** 上游自带页面骨架时置 true（不再套 head/tabs/scroll）。 */
  bare?: boolean
}

export function HostPage({ band, bare, children, className }: HostPageProps) {
  return (
    <div className={cn('host-page', bare && 'host-page--bare', className)} data-slot="host-page">
      {band !== undefined && <div className="host-page__band">{band}</div>}
      {children}
    </div>
  )
}

export function HostPageHead({
  actions,
  description,
  title,
}: {
  actions?: ReactNode
  description?: ReactNode
  title: ReactNode
}) {
  return (
    <header className="host-page__head">
      <div className="host-page__heading">
        <h1 className="host-page__title">{title}</h1>
        {description !== undefined && <div className="host-page__description">{description}</div>}
      </div>
      {actions !== undefined && <div className="host-page__actions">{actions}</div>}
    </header>
  )
}

export interface HostPageTab<T extends string> {
  id: T
  label: ReactNode
  meta?: ReactNode
}

export function HostPageTabs<T extends string>({
  onChange,
  tabs,
  value,
}: {
  onChange: (id: T) => void
  tabs: HostPageTab<T>[]
  value: T
}) {
  return (
    <div className="host-page__tabs" role="tablist">
      <div className="host-page__tabs-row">
      {tabs.map((tab) => (
        <button
          aria-selected={tab.id === value}
          className="host-page__tab"
          data-active={tab.id === value ? '' : undefined}
          key={tab.id}
          onClick={() => onChange(tab.id)}
          role="tab"
          type="button"
        >
          {tab.label}
          {tab.meta !== undefined && <span className="host-page__tab-meta">{tab.meta}</span>}
        </button>
      ))}
      </div>
    </div>
  )
}

export function HostPageScroll({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('host-page__scroll', className)}>
      <div className="host-page__inner host-page__sections">{children}</div>
    </div>
  )
}
