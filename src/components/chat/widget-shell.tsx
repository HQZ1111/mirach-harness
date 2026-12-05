/**
 * 小组件外壳（hermes `components/chat/widget-shell.tsx` 的宿主对偶）。
 *
 * 上游是 chat 里内嵌卡片的外框（标题 + 内容 + 可选页脚）。同形最小实现。
 */
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export interface WidgetShellProps {
  /** 卡片标题（可省略）。 */
  title?: ReactNode
  /** 右上角动作。 */
  actions?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  className?: string
}
/** 上游 `WIDGET_SHELL_CLASS`：卡片外壳样式类。 */
export const WIDGET_SHELL_CLASS = 'rounded-lg bg-[var(--ui-bg-card)] shadow-sm'
