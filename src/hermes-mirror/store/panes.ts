import { type ReadableAtom } from 'nanostores'

import { LAYOUT_KEYS } from '@/hermes-mirror/lib/layout-persistence'
import { Codecs } from '@/hermes-mirror/lib/persisted'
import { modeLayout } from '@/hermes-mirror/store/interface-mode'

export interface PaneStateSnapshot {
  open: boolean
  widthOverride?: number
  /** Vertical size override (px) for panes that resize on the Y axis (e.g. the bottom-row terminal). */
  heightOverride?: number
}

export interface PaneRegisterDefaults {
  open: boolean
  widthOverride?: number
}

function isSnapshot(value: unknown): value is PaneStateSnapshot {
  if (!value || typeof value !== 'object') {
    return false
  }

  const r = value as Record<string, unknown>

  if (typeof r.open !== 'boolean') {
    return false
  }

  const widthOk =
    r.widthOverride === undefined || (typeof r.widthOverride === 'number' && Number.isFinite(r.widthOverride))

  const heightOk =
    r.heightOverride === undefined || (typeof r.heightOverride === 'number' && Number.isFinite(r.heightOverride))

  return widthOk && heightOk
}

const paneDefaults: Record<string, PaneStateSnapshot> = {}

export const $paneStates = modeLayout.atom<Record<string, PaneStateSnapshot>>(
  LAYOUT_KEYS.panes,
  () => ({ ...paneDefaults }),
  Codecs.json(parsed => {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...paneDefaults }
    }

    return { ...paneDefaults, ...Object.fromEntries(Object.entries(parsed).filter(([, value]) => isSnapshot(value))) }
  })
)
const openCache = new Map<string, ReadableAtom<boolean>>()
const stateCache = new Map<string, ReadableAtom<PaneStateSnapshot | undefined>>()
const widthCache = new Map<string, ReadableAtom<number | undefined>>()
const heightCache = new Map<string, ReadableAtom<number | undefined>>()



export function ensurePaneRegistered(id: string, defaults: PaneRegisterDefaults) {
  paneDefaults[id] = { ...defaults }
  const current = $paneStates.get()

  if (current[id] !== undefined) {
    return
  }

  $paneStates.set({ ...current, [id]: { open: defaults.open, widthOverride: defaults.widthOverride } })
}

export function setPaneOpen(id: string, open: boolean) {
  const current = $paneStates.get()
  const existing = current[id]

  if (existing?.open === open) {
    return
  }

  $paneStates.set({ ...current, [id]: { ...existing, open } })
}
