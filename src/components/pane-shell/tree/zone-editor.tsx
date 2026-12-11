/**
 * Zone editor — the FancyZones grid editor experience, ported from PowerToys'
 * `GridEditor.xaml.cs` interactions onto the verbatim model port (grid-model.ts):
 *
 *  - A full-screen canvas of numbered translucent zones.
 *  - A splitter line follows the cursor inside the hovered zone; CLICK splits
 *    at that position. Hold SHIFT to flip the line horizontal (row split).
 *  - DRAG across zones to rubber-band select; the selection expands to its
 *    rectangular closure (ComputeClosure) and a Merge button appears.
 *  - Shared zone edges are draggable resizer thumbs (multi-zone edges move
 *    together, min-size clamped) — GridData.Drag semantics.
 *  - Templates: Columns / Rows / Grid / Priority with a zone-count stepper.
 *
 * Saving converts the grid to our runtime layout tree (guillotine cuts) and
 * registers it as a user preset; non-guillotine arrangements (pinwheels)
 * disable Save with an explanation.
 */

import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { registry } from '@/contrib/registry'
import { useI18n } from '@/i18n'
import { ESCAPE_PRIORITY, isTopEscapeLayer, pushEscapeLayer } from '@/lib/escape-layers'
import { startPointerDrag } from '@/lib/pointer-drag'
import { rafCoalesce } from '@/lib/raf-coalesce'
import { cn } from '@/lib/utils'

import {
  canSplit,
  doMerge,
  dragResizer,
  type GridLayout,
  type GridResizer,
  type GridZone,
  initColumns,
  initGrid,
  initPriorityGrid,
  initRows,
  mergeClosureIndices,
  modelToResizers,
  modelToZones,
  MULTIPLIER,
  splitZone
} from './grid-model'
import { gridIsTreeExpressible, gridToTree, type PanePlacementHint } from './grid-to-tree'
import { allPaneIds } from './model'
import { applyLayoutPreset, saveLayoutPresetTree } from './presets'
import { $layoutTree } from './store'

export const $zoneEditorOpen = atom(false)

const SPLIT_SNAP = 50 // model units (0.5%)

const pct = (v: number) => `${(v / MULTIPLIER) * 100}%`

interface SplitPreview {
  zoneIndex: number
  orientation: 'horizontal' | 'vertical'
  position: number
}

function sameSplitPreview(a: SplitPreview | null, b: SplitPreview | null) {
  if (a === b) {
    return true
  }

  if (!a || !b) {
    return false
  }

  return a.zoneIndex === b.zoneIndex && a.orientation === b.orientation && a.position === b.position
}

interface SelectBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** Resizer screen geometry derived from its zones (model units). */
function resizerGeometry(resizer: GridResizer, zones: GridZone[]) {
  const all = [...resizer.negativeSideIndices, ...resizer.positiveSideIndices].map(i => zones[i])

  if (resizer.orientation === 'horizontal') {
    return {
      at: zones[resizer.positiveSideIndices[0]].top,
      from: Math.min(...all.map(z => z.left)),
      to: Math.max(...all.map(z => z.right))
    }
  }

  return {
    at: zones[resizer.positiveSideIndices[0]].left,
    from: Math.min(...all.map(z => z.top)),
    to: Math.max(...all.map(z => z.bottom))
  }
}


