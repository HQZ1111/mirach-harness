/**
 * Layout picker — the preset card grid inside the edit palette. Thumbnails
 * are a miniature render of each preset's layout tree; clicking a card
 * applies it, and "Save current arrangement" captures the live tree as a
 * user preset. The "New grid layout" button opens the zone editor. Above the
 * templates sits the interface mode — Simple / Advanced — because mode and
 * arrangement are the two axes of "what does this window look like", and
 * this palette is where the user comes to answer that.
 */

import { useStore } from '@nanostores/react'
import { type ReactNode, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Input } from '@/components/ui/input'
import { useContributions } from '@/contrib/react/use-contributions'
import type { Contribution } from '@/contrib/types'
import { useI18n } from '@/i18n'
import { selectableCardClass } from '@/lib/selectable-card'
import { cn } from '@/lib/utils'
import {
  $interfaceMode,
  INTERFACE_MODES,
  type InterfaceMode,
  setInterfaceMode,
  shownInMode
} from '@/store/interface-mode'

import type { LayoutNode } from '../model'
import { isLayoutNode } from '../model'
import {
  applyLayoutPreset,
  deleteUserPreset,
  isUserPreset,
  layoutPresetResting,
  layoutPresetTier,
  LAYOUTS_AREA,
  saveCurrentLayoutAs
} from '../presets'
import { $activePresetId } from '../store'
import { $zoneEditorOpen } from '../zone-editor'

/** Miniature render of a layout tree — the preset card thumbnail. A zone whose
 *  every pane the preset leaves resting is drawn as a ghost: the slot is there,
 *  nothing is in it yet. */
export function TreeThumbnail({ node, resting }: { node: LayoutNode; resting: ReadonlySet<string> }) {
  if (node.type === 'group') {
    const ghost = node.panes.every(id => resting.has(id))

    return (
      // currentColor-derived fill: light zones on dark themes, dark zones on
      // light — legible everywhere without leaning on the accent. A ghost is
      // an outlined empty slot, not a fainter block.
      <div
        className="min-h-0 min-w-0 flex-1 rounded-[2px]"
        style={
          ghost
            ? { border: '1px dashed color-mix(in srgb, currentColor 30%, transparent)' }
            : { background: 'color-mix(in srgb, currentColor 16%, transparent)' }
        }
      />
    )
  }

  return (
    <div className={cn('flex min-h-0 min-w-0 flex-1 gap-px', node.orientation === 'row' ? 'flex-row' : 'flex-col')}>
      {node.children.map((child, i) => (
        <div
          className="flex min-h-0 min-w-0"
          key={child.id}
          style={{ flex: `${node.weights[i]} ${node.weights[i]} 0px` }}
        >
          <TreeThumbnail node={child} resting={resting} />
        </div>
      ))}
    </div>
  )
}

/** Small-caps section heading — the app's SidebarPanelLabel voice. */
function PickerSectionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-(--ui-text-quaternary)">
      {children}
    </span>
  )
}

function PresetCard({ preset }: { preset: Contribution }) {
  const { t } = useI18n()
  const activeId = useStore($activePresetId)
  const tree = isLayoutNode(preset.data) ? preset.data : null

  if (!tree) {
    return null
  }

  const active = preset.id === activeId

  return (
    <div className="group/preset relative">
      <button
        className={cn(selectableCardClass({ active, prominent: true }), 'flex w-full flex-col gap-1.5 p-1.5 text-left')}
        onClick={() => applyLayoutPreset(preset.id, tree)}
        type="button"
      >
        <div className="flex h-12 w-full">
          <TreeThumbnail node={tree} resting={layoutPresetResting(preset.id)} />
        </div>
        <span
          className={cn('truncate text-[0.68rem] font-medium', active ? 'text-foreground' : 'text-muted-foreground/80')}
        >
          {preset.title ?? preset.id}
        </span>
      </button>
      {isUserPreset(preset.id) && (
        <button
          aria-label={t.zones.deletePreset(preset.title ?? preset.id)}
          // Hover-reveal (opacity, not display) — stays laid out + clickable,
          // appears on card hover or keyboard focus.
          className="absolute right-1 top-1 z-10 grid size-5 place-items-center rounded-md bg-(--ui-bg-elevated) text-(--ui-text-tertiary) opacity-0 transition-opacity hover:bg-(--ui-control-hover-background) hover:text-foreground focus-visible:opacity-100 group-hover/preset:opacity-100"
          onClick={() => deleteUserPreset(preset.id)}
          onPointerDown={e => e.stopPropagation()}
          type="button"
        >
          <Codicon name="close" size="0.7rem" />
        </button>
      )}
    </div>
  )
}

// No thumbnail on purpose: the grey-block miniature is the templates' language
// for ARRANGEMENT, and a mode is not an arrangement — it is what rests on top
// of whichever one is picked. Words carry it; the card chrome ties the rows.
function ModeCard({ mode }: { mode: InterfaceMode }) {
  const { t } = useI18n()
  const current = useStore($interfaceMode)
  const active = mode === current
  const copy = t.interfaceMode[mode]

  return (
    <button
      aria-pressed={active}
      className={cn(
        selectableCardClass({ active, prominent: true }),
        'flex w-full flex-col gap-0.5 px-2.5 py-2 text-left'
      )}
      onClick={() => setInterfaceMode(mode)}
      type="button"
    >
      <span className={cn('text-[0.68rem] font-medium', active ? 'text-foreground' : 'text-muted-foreground/80')}>
        {copy.label}
      </span>
      <span className="text-[0.62rem] leading-snug text-(--ui-text-tertiary)">{copy.description}</span>
    </button>
  )
}


