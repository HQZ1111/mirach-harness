import { randomUuid } from '@hermes/shared'
import { atom } from 'nanostores'

import { isMissingRpcMethod } from '@/lib/gateway-rpc'
import { persistBoolean, persistString, storedBoolean, storedString } from '@/lib/storage'
import { capitalize } from '@/lib/text'
import { $gateway } from '@/store/gateway'
import { dispatchNativeNotification } from '@/store/native-notifications'
import { notify } from '@/hermes-shim/store/notifications'
import { type PetInfo } from '@/store/pet'
import { applyAdoptedPet, type GatewayRequest } from '@/store/pet-gallery'
/**
 * Feature store for the "generate a pet" flow (Cmd-K → Pets → Generate).
 *
 * Three backend steps, mirrored as state here:
 *  - `pet.generate` produces N cheap base-look *drafts* keyed by a `token`.
 *  - `pet.hatch` turns the chosen draft into a full animated pet — installed but
 *    NOT active — and returns its renderer payload so we can preview all frames.
 *  - the user then *adopts* (`pet.select`) or *discards* (`pet.remove`) it.
 *
 * The store owns the draft set, the selected variant, the hatched preview, and
 * the busy/error status so the page is a thin view. Retry == regenerate (new
 * token). Kept separate from `pet-gallery` because its lifecycle (ephemeral
 * drafts + an unadopted preview) is unrelated to the long-lived gallery cache.
 */

// Generation is many grounded image calls — far longer than the default 30s RPC
// timeout. Drafts fan out 4 base looks; hatch fans out ~8 animation rows. The
// quality-first default (OpenAI image via OpenRouter) is slow, and each hatch
// row can retry up to 3x (300s/call) across 2 parallel waves, so the absolute
// backend worst case is ~30 min. The hatch ceiling sits above that (1h) so the
// frontend never throws "request timed out" before the backend has actually
// exhausted its own retries — the background-resumable notify path is the real
// UX safety net (the user can close the modal and get pinged on completion).
const GENERATE_TIMEOUT_MS = 420_000
const HATCH_TIMEOUT_MS = 3_600_000

// Filler words to drop when deriving a default name from a free-text prompt.
const NAME_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'by',
  'cute',
  'for',
  'from',
  'in',
  'of',
  'on',
  'style',
  'the',
  'to',
  'with'
])
export interface PetDraft {
  index: number
  /** Downscaled PNG data URI preview from the gateway. */
  dataUri: string
}

export type PetGenStatus = 'idle' | 'generating' | 'ready' | 'hatching' | 'preview' | 'adopting' | 'error' | 'stale'

/** Live hatch step for the egg screen — which row is being drawn, then compose/save. */
export interface PetHatchStage {
  phase: 'row' | 'compose' | 'save'
  state?: string
  done?: number
  total?: number
}

export const $petGenStatus = atom<PetGenStatus>('idle')
export const $petGenStage = atom<PetHatchStage | null>(null)
export const $petGenError = atom<string | null>(null)

// Whether a reference-capable image backend is configured. `null` = not yet
// probed (treat as available so the prompt shows optimistically); the overlay
// re-probes on open and on return from settings.
export const $petGenAvailable = atom<boolean | null>(null)

/** A reference-capable image backend the user can pick for generation. */
export interface PetGenProvider {
  name: string
  label: string
  /** Whether this is the backend's default pick (no override needed). */
  default: boolean
}

const PROVIDER_KEY = 'hermes.desktop.petgen.provider'
const REMIX_CONFIRMED_KEY = 'hermes.desktop.petgen.remixConfirmed'

/** Reference-capable providers available to pick (from `pet.generate.status`). */
export const $petGenProviders = atom<PetGenProvider[]>([])
/** The picked provider name; `''` means "use the backend default". Persisted. */
export const $petGenProvider = atom(storedString(PROVIDER_KEY) ?? '')
/** Whether the user has acknowledged the one-time "remix regenerates" notice. */
export const $petGenRemixConfirmed = atom(storedBoolean(REMIX_CONFIRMED_KEY, false))
/** Whether the dedicated "Generate a pet" Pokédex overlay is open. */
export const $petGenerateOpen = atom(false)

export function openPetGenerate(): void {
  // Resume an in-flight or finished-but-unadopted run (so a Stop-free close, or
  // a "done" notification click, lands back on the right step); only start on a
  // clean slate when nothing is going on.
  if ($petGenStatus.get() === 'idle') {
    resetPetGen()
  }

  $petGenerateOpen.set(true)
}
export const $petGenToken = atom<string | null>(null)
/** Prompt that produced the current draft token; hatch uses this for consistency. */
export const $petGenPrompt = atom<string>('')
export const $petGenDrafts = atom<PetDraft[]>([])
export const $petGenSelected = atom<number | null>(null)
/** The hatched-but-unadopted pet: its renderer payload, played in the preview. */
export const $petGenPreview = atom<PetInfo | null>(null)

// Live composer inputs live in atoms (not component state) so closing the
// overlay mid-flow — or letting it run in the background — and reopening (or
// clicking the "done" notification) restores exactly what you had.
export const $petGenInput = atom('')
export const $petGenRefImage = atom<string | null>(null)
export const $petGenRefName = atom('')

/** Clear all generation state (before a fresh run). */
export function resetPetGen(): void {
  $petGenStatus.set('idle')
  $petGenStage.set(null)
  $petGenError.set(null)
  $petGenToken.set(null)
  $petGenPrompt.set('')
  $petGenDrafts.set([])
  $petGenSelected.set(null)
  $petGenPreview.set(null)
  $petGenInput.set('')
  $petGenRefImage.set(null)
  $petGenRefName.set('')
}
// A finished background run (overlay closed) nudges the user back: an in-app
// toast with a View action always, plus an OS notification when enabled and the
// app is in the background. Clicking either reopens the overlay to its state.
function notifyPetGenDone(title: string, message: string, kind: 'error' | 'success'): void {
  if ($petGenerateOpen.get()) {
    return
  }

  notify({ kind, title, message, action: { label: 'View', onClick: openPetGenerate } })
  // Pet generation isn't tied to a chat session — mark it global so the OS
  // notification fires whenever the user is away, even with no active session
  // (the common case: generating from the command center with no conversation).
  dispatchNativeNotification({ kind: 'backgroundDone', title, body: message, global: true })
}

interface GenerateOptions {
  prompt: string
  style?: string
  count?: number
  /** Optional data-URL reference image — every draft is grounded on it. */
  referenceImage?: string
}

// A Stop (or a fresh round) must invalidate the in-flight call. This primitive
// pairs a monotonic run id with the current run's cancel fn; `begin` opens a
// run, `isCurrent` gates stale callbacks/events, `arm` registers the aborter,
// `stop` supersedes + fires it. Drives both the draft and hatch flows.
interface Run {
  begin: () => number
  isCurrent: (id: number) => boolean
  arm: (cancel: () => void) => void
  stop: () => void
  disarmIf: (id: number) => void
}

function cancelableRun(): Run {
  let id = 0
  let cancel: (() => void) | null = null

  return {
    begin: () => (id += 1),
    isCurrent: n => n === id,
    arm: fn => {
      cancel = fn
    },
    stop: () => {
      id += 1
      cancel?.()
      cancel = null
    },
    disarmIf: n => {
      if (n === id) {
        cancel = null
      }
    }
  }
}

const gen = cancelableRun()
const hatch = cancelableRun()
interface HatchOptions {
  name: string
  description?: string
  prompt?: string
  style?: string
}
export interface AdoptOutcome {
  ok: boolean
  slug?: string
  displayName?: string
}
