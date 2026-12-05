import { atom } from 'nanostores'

import { previewName } from '@/hermes-mirror/lib/preview-targets'
import { readJson, writeJson } from '@/hermes-mirror/lib/storage'

import { normalizeProfileKey } from './profile'
import { type SessionOwnerRoute } from './session-request-router'
/**
 * Session-scoped feed of previewable artifacts (HTML files, localhost dev URLs)
 * a tool produced. Surfaced as compact links in the composer status stack —
 * NOT auto-opened and NOT a bulky inline card. Click opens the rail preview or
 * the browser; both are manual.
 *
 * Fed from the tool row itself (see tool-fallback.tsx) using the same detected
 * target the inline card used, so detection parity is exact.
 */
export interface PreviewArtifact {
  /** cwd captured at detection so a relative path still resolves on click. */
  cwd: string
  /** Canonical target identity, independent of its display label. */
  id: string
  label: string
  target: string
  /** Captured owner; foreground switches must not retarget a later dismiss. */
  dismissalScope?: string
}
const DISMISSED_PREVIEWS_KEY = 'hermes.desktop.previewDismissals.v1'
const MAX_DISMISSED_SESSIONS = 128
const MAX_DISMISSED_TARGETS = 64

export const $previewStatusBySession = atom<Record<string, PreviewArtifact[]>>({})

/** Durable owner of a dismissal. `connectionId: null` is the legacy bare-profile
 *  pool (a profile name without a connection tag), not the foreground connection. */
interface DismissalScope {
  connectionId: string | null
  profile: string
  targetProfile: string
  sessionId: string
}

interface DismissedPreviewIds {
  [scope: string]: string[]
}

/** Dismissals that could not (yet) be persisted: runtime-only scopes and
 *  storage-write failures. Keeps a close effective for this renderer. */
const volatileDismissals = new Map<string, string[]>()
const scopeByRuntime = new Map<string, string>()

/** Not JSON on purpose: it can never collide with an encoded owner scope. */
const RUNTIME_SCOPE_PREFIX = 'runtime:'
function isRuntimeScopeKey(key: string): boolean {
  return key.startsWith(RUNTIME_SCOPE_PREFIX)
}

function encodeScope(scope: DismissalScope): string {
  return JSON.stringify([scope.connectionId, scope.profile, scope.targetProfile, scope.sessionId])
}

function decodeScope(key: string): DismissalScope | null {
  try {
    const value: unknown = JSON.parse(key)

    if (
      !Array.isArray(value) ||
      value.length !== 4 ||
      (value[0] !== null && typeof value[0] !== 'string') ||
      !value.slice(1).every(item => typeof item === 'string')
    ) {
      return null
    }

    const [connectionId, profile, targetProfile, sessionId] = value as [string | null, string, string, string]

    return { connectionId, profile, sessionId, targetProfile }
  } catch {
    return null
  }
}
function readDismissedPreviewIds(): DismissedPreviewIds {
  const value = readJson<unknown>(DISMISSED_PREVIEWS_KEY)

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(value)
      .slice(-MAX_DISMISSED_SESSIONS)
      .flatMap(([scope, ids]) => {
        if (!Array.isArray(ids) || scope.length > 4096 || !decodeScope(scope)) {
          return []
        }

        const strings = ids
          .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 8192)
          .slice(-MAX_DISMISSED_TARGETS)

        return strings.length > 0 ? [[scope, strings]] : []
      })
  )
}

function rewriteDismissalScopes(rewrite: (scope: string) => string | null): void {
  const current = { ...readDismissedPreviewIds(), ...Object.fromEntries(volatileDismissals) }
  const next: DismissedPreviewIds = Object.create(null)

  for (const [scope, ids] of Object.entries(current)) {
    const target = rewrite(scope)

    if (target) {
      next[target] = [...new Set([...(next[target] ?? []), ...ids])].slice(-MAX_DISMISSED_TARGETS)
    }
  }

  volatileDismissals.clear()

  for (const [scope, ids] of Object.entries(next).slice(-MAX_DISMISSED_SESSIONS)) {
    volatileDismissals.set(scope, ids)
  }

  writeJson(DISMISSED_PREVIEWS_KEY, Object.fromEntries(Object.entries(next).filter(([key]) => !isRuntimeScopeKey(key))))

  for (const [sid, items] of Object.entries($previewStatusBySession.get())) {
    writePreviews(
      sid,
      items.flatMap(item => {
        const scope = item.dismissalScope ? rewrite(item.dismissalScope) : undefined

        return scope === null ? [] : [{ ...item, dismissalScope: scope }]
      })
    )
  }
}

export function migratePreviewArtifactsForProfile(from: string, to: string): void {
  rewriteDismissalScopes(key => {
    const scope = decodeScope(key)

    if (!scope || (scope.connectionId && scope.connectionId !== 'local')) {
      return key
    }

    return encodeScope({
      ...scope,
      profile: scope.profile === from ? to : scope.profile,
      targetProfile: scope.targetProfile === from ? to : scope.targetProfile
    })
  })
}

export function dropPreviewArtifactsForProfile(profile: string, route?: Partial<SessionOwnerRoute>): void {
  const routeProfile = normalizeProfileKey(route?.profile)
  const routeTarget = route?.targetProfile ? normalizeProfileKey(route.targetProfile) : ''
  const routeConnection = (route?.connectionId ?? '').trim()

  rewriteDismissalScopes(key => {
    const scope = decodeScope(key)

    if (!scope) {
      return key
    }

    const matches = route
      ? scope.profile === routeProfile &&
        (!routeConnection || scope.connectionId === routeConnection) &&
        (!routeTarget || scope.targetProfile === routeTarget)
      : (!scope.connectionId || scope.connectionId === 'local') &&
        (scope.profile === profile || scope.targetProfile === profile)

    return matches ? null : key
  })
}

const writePreviews = (sid: string, items: PreviewArtifact[]) => {
  const current = $previewStatusBySession.get()

  if (items.length === 0) {
    if (!current[sid]) {
      return
    }

    const next = { ...current }
    delete next[sid]
    $previewStatusBySession.set(next)

    return
  }

  const labelled = items.map(item => {
    const name = previewName(item.target)
    const peers = items.filter(other => previewName(other.target) === name)
    let label = name

    if (peers.length > 1) {
      const parts = item.id.split('/')

      for (let depth = 2; depth <= parts.length; depth += 1) {
        label = parts.slice(-depth).join('/')

        if (peers.every(other => other.id === item.id || other.id.split('/').slice(-depth).join('/') !== label)) {
          break
        }
      }
    }

    return item.label === label ? item : { ...item, label }
  })

  $previewStatusBySession.set({ ...current, [sid]: labelled })
}
