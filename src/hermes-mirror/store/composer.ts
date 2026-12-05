import { randomUuid } from '@hermes/shared'
import { atom } from 'nanostores'

import type { HermesStagedUpload } from '@/hermes-mirror/global'
import { deriveDraftTitle } from '@/hermes-mirror/lib/draft-title'
import { triggerHaptic } from '@/lib/haptics'
import { storedString } from '@/hermes-mirror/lib/storage'

import {
  adoptLegacyEdits,
  compactDraftStash,
  DRAFT_STASH_STORAGE_KEY,
  hasDraftStash,
  healLegacyMirror,
  newerEntry,
  nextStashStamp,
  readDraftStash,
  readLegacyDrafts,
  type StashEntries,
  type StashEntry,
  writeDraftStash
} from './composer-draft-stash'
/** Release blob: chip previews created for OS image drops (see #63682). */
export function revokeAttachmentPreviewUrl(url?: string | null) {
  if (url?.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url)
    } catch {
      // Best-effort — a revoked/invalid URL must not break chip removal.
    }
  }
}

/** Revoke blob: previews for attachments whose consumer was discarded. */
export function revokeAttachmentPreviewUrls(attachments: readonly ComposerAttachment[]) {
  for (const attachment of attachments) {
    revokeAttachmentPreviewUrl(attachment.previewUrl)
  }
}
export interface ClearAttachmentsOptions {
  /**
   * When true, leave blob: preview URLs alive for a submitted/queued snapshot
   * that still references them. Caller must revoke when that consumer is
   * discarded or replaced (see #63682 / PR review on #66546).
   */
  retainPreviewUrls?: boolean
}

export interface ComposerAttachment {
  id: string
  /** Renderer-lifetime identity for one attachment occurrence. Unlike `id`,
   * which is content/path-derived, this survives draft cloning but changes
   * when the user removes and re-adds the same attachment. */
  occurrenceId?: string
  kind: 'file' | 'folder' | 'image' | 'terminal' | 'url'
  label: string
  detail?: string
  refText?: string
  /** Legacy/on-demand full source. New local image chips omit this and read
   * `path` only when the lightbox opens, avoiding retained multi-MB base64. */
  previewUrl?: string
  /** Downscaled data URL for the attachment card and optimistic bubble only. */
  thumbnailUrl?: string
  path?: string
  /** Ownership of browser-staged bytes; survives failed uploads and draft clones. */
  stagedUpload?: HermesStagedUpload
  /** Validated MIME returned by canonical owner staging. */
  mime?: string
  /** Bounded source text from a Hermes-generated large paste, sent only to the title path. */
  titlePreview?: string
  attachedSessionId?: string
  /** Set while the file/image bytes are being staged into the session
   * workspace (remote upload or local stage), and 'error' if that failed.
   * Drives the spinner / error state on the composer attachment card. */
  uploadState?: 'uploading' | 'error'
}

export type ComposerAttachmentPatch = Partial<Omit<ComposerAttachment, 'id' | 'occurrenceId'>>
export const $composerAttachments = atom<ComposerAttachment[]>([])
const $composerTerminalSelections = atom<Record<string, string>>({})
// ---------------------------------------------------------------------------
// Composer scopes — one live attachment set PER MOUNTED COMPOSER. The main
// chat's scope wraps the module-level atom above (all existing readers keep
// working); each session tile creates its own so two composers on screen
// never share chips. Draft text needs no scope: it lives in each ChatBar's
// DOM + draftRef and stashes per session key already.
// ---------------------------------------------------------------------------

export interface ComposerAttachmentScope {
  $attachments: ReturnType<typeof atom<ComposerAttachment[]>>
  add(attachment: ComposerAttachment): void
  clear(options?: ClearAttachmentsOptions): void
  remove(id: string): ComposerAttachment | null
  removeOccurrences(attachments: readonly ComposerAttachment[]): void
  setUploadState(id: string, uploadState?: ComposerAttachment['uploadState']): void
  update(attachment: ComposerAttachment): boolean
  updateIfCurrent(expected: ComposerAttachment, patch: ComposerAttachmentPatch): boolean
}

function attachmentOccurrenceIndex(attachments: ComposerAttachment[], expected: ComposerAttachment): number {
  return attachments.findIndex(item =>
    expected.occurrenceId === undefined
      ? item === expected
      : item.id === expected.id && item.occurrenceId === expected.occurrenceId
  )
}

export function createComposerAttachmentScope($attachments = atom<ComposerAttachment[]>([])): ComposerAttachmentScope {
  return {
    $attachments,
    add(attachment) {
      const previous = $attachments.get()
      const next = upsertAttachment(previous, attachment)
      $attachments.set(next)

      if (next.length > previous.length && attachment.kind !== 'url') {
        triggerHaptic('selection')
      }
    },
    clear(options) {
      if (!options?.retainPreviewUrls) {
        revokeAttachmentPreviewUrls($attachments.get())
      }

      $attachments.set([])
    },
    remove(id) {
      const current = $attachments.get()
      const removed = current.find(attachment => attachment.id === id) || null
      $attachments.set(current.filter(attachment => attachment.id !== id))
      revokeAttachmentPreviewUrl(removed?.previewUrl)

      return removed
    },
    removeOccurrences(attachments) {
      const current = $attachments.get()

      const submittedOccurrences = new Set(
        attachments
          .filter(attachment => attachment.occurrenceId !== undefined)
          .map(attachment => `${attachment.id}\u0000${attachment.occurrenceId}`)
      )

      const submittedLegacy = new Set(attachments.filter(attachment => attachment.occurrenceId === undefined))

      const next = current.filter(attachment =>
        attachment.occurrenceId === undefined
          ? !submittedLegacy.has(attachment)
          : !submittedOccurrences.has(`${attachment.id}\u0000${attachment.occurrenceId}`)
      )

      // Preserve clear()'s notification semantics even when no captured
      // occurrence remains. Some composer consumers settle local state on the
      // successful-submit store emission.
      $attachments.set(next)
    },
    setUploadState(id, uploadState) {
      const current = $attachments.get()
      const index = current.findIndex(attachment => attachment.id === id)

      if (index < 0) {
        return
      }

      const next = [...current]
      next[index] = { ...next[index]!, uploadState }
      $attachments.set(next)
    },
    update(attachment) {
      const current = $attachments.get()
      const index = current.findIndex(item => item.id === attachment.id)

      if (index < 0) {
        return false
      }

      const previous = current[index]
      const next = [...current]
      next[index] = attachment
      $attachments.set(next)

      if (previous?.previewUrl && previous.previewUrl !== attachment.previewUrl) {
        revokeAttachmentPreviewUrl(previous.previewUrl)
      }

      return true
    },
    updateIfCurrent(expected, patch) {
      const current = $attachments.get()
      const index = attachmentOccurrenceIndex(current, expected)

      if (index < 0) {
        return false
      }

      const next = [...current]
      next[index] = { ...next[index]!, ...patch }
      $attachments.set(next)

      return true
    }
  }
}

/** The main chat's scope — the module-level atom, so every existing
 *  `$composerAttachments` reader/writer IS this scope. */
export const mainComposerScope = createComposerAttachmentScope($composerAttachments)

// Per-thread draft stash for the decoupled composer. Session lifecycle never
// touches this — only ChatBar's scope swap reads/writes it. Text mirrors to
// localStorage; attachments are memory-only (blobs, upload state).
export const SESSION_DRAFTS_STORAGE_KEY = 'hermes:composer-drafts:v3'

export const NEW_SESSION_DRAFT_KEY = '__new__'
const MAX_PERSISTED_DRAFTS = 50
export interface SessionDraft {
  attachments: ComposerAttachment[]
  text: string
}

// Stable only for the lifetime of the current sessionless chat (#66662). The
// legacy behavior mapped every unsaved chat onto the single NEW_SESSION_DRAFT_KEY
// bucket, so a second New Chat inherited the first one's unsent text. Persisting
// the key (rather than just its text) lets a reload restore that exact fresh
// draft; starting another new chat rotates the key so abandoned unsent drafts
// cannot bleed into the next lifecycle.
const FRESH_DRAFT_STORAGE_KEY = 'hermes.desktop.freshDraftKey'

const createFreshDraftKey = (): string => `__new__:${randomUuid()}`

const $freshDraftKey = atom<string>(storedString(FRESH_DRAFT_STORAGE_KEY) ?? NEW_SESSION_DRAFT_KEY)

const freshDraftScope = (): string => $freshDraftKey.get()
// A draft key belongs to a fresh-chat lifecycle when it is the legacy shared
// bucket or one of its per-instance successors (`__new__:<uuid>`, #66662).
const isFreshDraftScope = (key: string | null | undefined): boolean =>
  typeof key === 'string' &&
  (key === NEW_SESSION_DRAFT_KEY ||
    (key.startsWith(NEW_SESSION_DRAFT_KEY) && key.length > NEW_SESSION_DRAFT_KEY.length))

// A null/empty scope IS the current fresh-chat lifecycle — resolve it to that
// lifecycle's own key so every stash/read/migrate consumer below addresses the
// active fresh bucket instead of the shared legacy one.
const draftKey = (scope: string | null | undefined) => scope?.trim() || freshDraftScope()

/** Inline "Restored your unsent message" notice for the fresh draft (see
 *  `adoptGoneSessionDraft`). `null` = nothing to show. */
export interface RestoredDraftNotice {
  /** The dead stored-session key the text came from. */
  fromKey: string
  /** The text as restored — Undo only applies while the draft still equals it. */
  text: string
}

const $restoredDraftNotice = atom<RestoredDraftNotice | null>(null)

const cloneDraft = (draft: SessionDraft): SessionDraft => ({
  attachments: draft.attachments.map(attachment => ({ ...attachment })),
  text: draft.text
})

// What this window last read from or wrote to the shared stash, cleared
// markers included. A reload applies only entries newer than this, and a write
// puts back any entry here that storage has since lost to a stale writer.
// The pre-v4 list seeds it before any window has written v4; after that only
// what an older build changed in that list since this build wrote it counts.
let persistedDrafts: StashEntries = hasDraftStash() ? readDraftStash() : readLegacyDrafts(SESSION_DRAFTS_STORAGE_KEY)

if (typeof window !== 'undefined' && hasDraftStash()) {
  const adopted = adoptLegacyEdits(persistedDrafts, SESSION_DRAFTS_STORAGE_KEY, Date.now())

  if (adopted) {
    persistedDrafts = compactDraftStash(adopted, MAX_PERSISTED_DRAFTS, Date.now())
    writeDraftStash(persistedDrafts, SESSION_DRAFTS_STORAGE_KEY)
  } else {
    // A list another window left one write behind: rewrite it before its receipt expires.
    healLegacyMirror(SESSION_DRAFTS_STORAGE_KEY)
  }
}

const draftsBySession = new Map<string, SessionDraft>(
  [...persistedDrafts]
    .filter((entry): entry is [string, StashEntry & { text: string }] => entry[1].text !== null)
    .map(([key, { text }]) => [key, { attachments: [], text }])
)
/**
 * What each unsent draft would be called, keyed the same way its text is.
 *
 * A draft has no session to carry a title, so the tab showing it reads this
 * instead of the "New session" placeholder. Written from `stashSessionDraft`,
 * the one funnel every composer's text already flows through — the debounce
 * that persists a draft is the same beat that renames its tab, so typing costs
 * nothing extra. Only tabs showing a draft subscribe, and each selects its own
 * key, so a rename repaints one label rather than the strip.
 *
 * Seeded from the persisted texts: a draft left open across a restart comes
 * back already named.
 */
export const $draftTitles = atom<Record<string, string>>(
  Object.fromEntries(
    [...draftsBySession].map(([key, draft]) => [key, deriveDraftTitle(draft.text)]).filter(([, title]) => title)
  )
)

function publishDraftTitle(key: string, title: string): void {
  const current = $draftTitles.get()

  if ((current[key] ?? '') === title) {
    return
  }

  const next = { ...current }

  if (title) {
    next[key] = title
  } else {
    delete next[key]
  }

  $draftTitles.set(next)
}
function applyStoredDraft(key: string, entry: StashEntry): void {
  const attachments = draftsBySession.get(key)?.attachments ?? []

  if (entry.text !== null) {
    draftsBySession.set(key, { attachments, text: entry.text })
  } else if (attachments.length > 0) {
    draftsBySession.set(key, { attachments, text: '' })
  } else {
    draftsBySession.delete(key)
  }

  publishDraftTitle(key, deriveDraftTitle(entry.text ?? ''))
}

/** Merge storage with this window's copy (plus `local`, this window's new save) and write back what storage lacks. */
function syncPersistedDrafts(local?: { key: string; text: string | null }): void {
  const stored = readDraftStash()
  const merged: StashEntries = new Map()
  let rewrite = Boolean(local)

  for (const key of new Set([...stored.keys(), ...persistedDrafts.keys()])) {
    const theirs = stored.get(key)
    const mine = persistedDrafts.get(key)

    if (newerEntry(theirs, mine)) {
      applyStoredDraft(key, theirs!)
      merged.set(key, theirs!)
    } else if (newerEntry(mine, theirs) && !(mine!.text === null && !theirs)) {
      merged.set(key, mine!)
      rewrite = true
    } else if (theirs) {
      merged.set(key, theirs)
    }
  }

  if (local) {
    // Later than every entry any window has saved, whatever the wall clock
    // says, so the save wins the merge everywhere and the cap never evicts it.
    merged.set(local.key, { at: nextStashStamp(merged, Date.now()), text: local.text })
  }

  persistedDrafts = rewrite ? compactDraftStash(merged, MAX_PERSISTED_DRAFTS, Date.now()) : merged

  if (rewrite) {
    // Best-effort only — quota/private-mode must never break typing. A failed
    // write stays in persistedDrafts, so the next sync retries it.
    writeDraftStash(persistedDrafts, SESSION_DRAFTS_STORAGE_KEY)
  }
}

// localStorage `storage` events fire across Electron BrowserWindows of the
// same origin, so the other window's write is the sync signal.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === DRAFT_STASH_STORAGE_KEY || event.key === null) {
      syncPersistedDrafts()
      healLegacyMirror(SESSION_DRAFTS_STORAGE_KEY)
    }
  })
}
export type ComposerDraftSyncMode = 'flush' | 'reload'


export interface ComposerTransportPayload {
  /** Model-facing text: fenced selection blocks with `@terminal:` chips stripped. */
  transportText: string
  /** UI-facing text: original chip form, when it differs from transport. */
  displayText: string
  /** Chip labels whose selection text is missing from the in-memory map. */
  missingLabels: string[]
}


function upsertAttachment(attachments: ComposerAttachment[], attachment: ComposerAttachment) {
  const index = attachments.findIndex(item => item.id === attachment.id)

  if (index < 0) {
    return [...attachments, attachment]
  }

  const previous = attachments[index]
  const next = [...attachments]
  next[index] = attachment

  if (previous?.previewUrl && previous.previewUrl !== attachment.previewUrl) {
    revokeAttachmentPreviewUrl(previous.previewUrl)
  }

  return next
}
