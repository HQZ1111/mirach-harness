import { compactNumber } from '@hermes/shared'
import { useStore } from '@nanostores/react'
import type * as React from 'react'
import { Button } from '@/hermes-mirror/components/ui/button'
import { Codicon } from '@/hermes-mirror/components/ui/codicon'
import { DisclosureCaret } from '@/hermes-mirror/components/ui/disclosure-caret'
import { RowButton } from '@/hermes-mirror/components/ui/row-button'
import { Tip } from '@/hermes-mirror/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { $sidebarRowMeta } from '@/hermes-mirror/store/layout'
import type { TileDock } from '@/hermes-mirror/store/session-states'

import {
  SIDEBAR_ROW_INSET,
  SIDEBAR_ROW_LABEL,
  SIDEBAR_ROW_LEAD,
  SIDEBAR_ROW_MIN_H,
  SIDEBAR_ROW_PAD_TRAIL
} from './row-geometry'
// Row geometry lives in `row-geometry.ts` — see that file for why each class
// belongs to the box it belongs to. Re-exported here because this module is
// where callers already look for row chrome.
export { SIDEBAR_TRUNCATED_LEADING } from './row-geometry'

export const SIDEBAR_FOCUS_VISIBLE =
  'focus-visible:bg-(--ui-control-hover-background) focus-visible:text-foreground focus-visible:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-inset'
/** Outer grid — sole owner of row height and of the trailing inset. The
 *  `actions` slot is marked `data-row-actions` so a row-wide drag gesture can
 *  exclude it with one selector: it holds real controls, never grab surface.
 *  It stretches so that exclusion covers the column, not just its tallest
 *  control. */
export function SidebarRowShell({
  actions,
  actionsClassName,
  children,
  className,
  ...props
}: React.ComponentProps<'div'> & { actions?: React.ReactNode; actionsClassName?: string }) {
  return (
    <div
      className={cn(
        SIDEBAR_ROW_MIN_H,
        SIDEBAR_ROW_PAD_TRAIL,
        'grid grid-cols-[minmax(0,1fr)_auto] items-stretch rounded-md',
        className
      )}
      {...props}
    >
      {children}
      {actions ? (
        <div className={cn('flex shrink-0 items-center self-stretch', actionsClassName)} data-row-actions>
          {actions}
        </div>
      ) : null}
    </div>
  )
}
/** Session row main tap target. */
export function SidebarRowBody({ className, ...props }: React.ComponentProps<'button'>) {
  return <RowButton className={cn(SIDEBAR_ROW_INSET, 'bg-transparent text-left', SIDEBAR_FOCUS_VISIBLE, className)} {...props} />
}
/** Fixed leading column (dot, icon, drag handle). */
export function SidebarRowLead({ className, ...props }: React.ComponentProps<'span'>) {
  return <span className={cn(SIDEBAR_ROW_LEAD, className)} {...props} />
}

/** Standard row label typography. */
export function SidebarRowLabel({ className, ...props }: React.ComponentProps<'span'>) {
  return <span className={cn(SIDEBAR_ROW_LABEL, className)} {...props} />
}

/** What a group's sessions add up to, for the Show options that count something. */
export interface SidebarGroupTotals {
  costUsd: number
  tokens: number
}


