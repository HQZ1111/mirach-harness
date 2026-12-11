/**
 * PREVIEW SCRIPT RUNNER REGISTRY — the one way anything in the app reaches into
 * the preview pane's guest page, the script analog of preview-nav's handle
 * registry.
 *
 * A live browser pane registers its webview's `executeJavaScript` here, keyed
 * by tab id; `activePreviewScriptRunner` resolves the ACTIVE tab among the
 * requesting session's tabs. Both guest-page features ride it — the tour tool (preview-tour.ts)
 * and the interaction tool (preview-act.ts) — so their heavy payloads stay out
 * of the pane component's static import graph and only load when used.
 *
 * Each registration also tracks its guest DOCUMENT (generation, ready): vault
 * fills (preview-vault.ts) pin one document and refuse once it is replaced.
 */

import type { PreviewOwner } from '@/store/preview-ownership'

import { activePreviewTabFor } from './preview-active-tab'

/** Runs JS source in the pane's guest page, resolving its completion value. */
export interface PreviewScriptRunner {
  (code: string, signal?: AbortSignal): Promise<unknown>
  /** Keep the same guest awake between a driven action's script/input trips. */
  withActivity?: <T>(operation: () => Promise<T>, signal?: AbortSignal) => Promise<T>
}

export interface ActivePreviewScriptRunner {
  generation: number
  runner: PreviewScriptRunner
  tabId: string
}

interface RegisteredRunner {
  generation: number
  ready: boolean
  runner: PreviewScriptRunner
}

const runners = new Map<string, RegisteredRunner>()
let nextDocumentGeneration = 0

/** The script runner of the ACTIVE tab among those `owner` (the requesting
 *  session's stored id; omitted = the focused session) may see. Null = no live
 *  page behind it. */
export function activePreviewScriptRunner(owner?: PreviewOwner): PreviewScriptRunner | null {
  const tab = activePreviewTabFor(owner)

  return (tab && runners.get(tab.id)?.runner) || null
}

/** Retire bindings to the current guest document before its replacement loads. */
function invalidatePreviewScriptRunner(tabId: string): void {
  const registration = runners.get(tabId)

  if (registration) {
    registration.ready = false
    registration.generation = ++nextDocumentGeneration
  }
}

/** Mark the live renderer as ready after Electron created its new document. */
function markPreviewDocumentReady(tabId: string): void {
  const registration = runners.get(tabId)

  if (registration) {
    registration.ready = true
    registration.generation = ++nextDocumentGeneration
  }
}

/** The live document of `tabId`, or null while it is loading / not registered. */
function previewScriptRunnerFor(tabId: string): ActivePreviewScriptRunner | null {
  const registration = runners.get(tabId)

  return registration?.ready ? { generation: registration.generation, runner: registration.runner, tabId } : null
}
