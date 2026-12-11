import type { DesktopProfileRoute } from '@/global'

import { requireBrowserConnection } from './browser-connection'
import { browserStartupProfileKey, readBrowserStartupProfile, requireProfileRoute } from './browser-startup-profile'
import { type BrowserBootstrap, browserFetchBlobResponse } from './browser-transport'
import { downloadBlob } from './download'

/** Raised when `/api/profiles/{name}/export/download` returns an HTML SPA fallback
 *  (e.g. an older gateway/proxy that does not implement the download endpoint). */
export class UnsupportedProfileExportRouteError extends Error {
  constructor(path: string) {
    super(`Hermes API returned HTML for ${path}`)
    this.name = 'UnsupportedProfileExportRouteError'
  }
}

interface BrowserProfileOptions {
  basePath: string
  bootstrap?: BrowserBootstrap
  bootstrapFor?: (connectionId?: null | string) => BrowserBootstrap
  currentProfile: () => string | null
  openWindow: (target: URL) => Promise<{ ok: true }>
}

function parseDispositionFilename(header: null | string, fallback: string): string {
  if (!header) {
    return fallback
  }

  const extended = header.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/)
  const quoted = header.match(/filename\s*=\s*"([^"\r\n]+)"/)
  const bare = header.match(/filename\s*=\s*([^;\r\n]+)/)
  let raw = quoted?.[1] || bare?.[1]?.trim() || ''

  if (extended?.[1]) {
    try {
      raw = decodeURIComponent(extended[1].trim())
    } catch {
      raw = extended[1].trim()
    }
  }

  const basename = raw.split(/[\\/]/).filter(Boolean).pop()?.trim() || ''

  return basename || fallback
}

// A tab without `?profile=` boots on this origin's saved default, so a named
// profile — Default included — is always written out; only null clears it.
function setUrlProfile(url: URL, profile: string | null): void {
  if (profile) {
    url.searchParams.set('profile', profile)
  } else {
    url.searchParams.delete('profile')
  }
}


