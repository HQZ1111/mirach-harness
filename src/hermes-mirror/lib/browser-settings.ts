import { LOCAL_CONNECTION_ID, normalizeBasePath } from '@hermes/shared'

import { type BrowserHostGlobals, browserLaunchProfileOrDefault } from './platform'
import { readKey, writeKey } from './storage'
/** This page's hosted gateway, the same scope `createBrowserSettings` keys on. */
export function browserPageBasePath(): string {
  return normalizeBasePath((window as Window & BrowserHostGlobals).__HERMES_BASE_PATH__)
}

/**
 * The gateway a default folder names a path on: this page's own, or another one its gateway relays
 * to (keyed by that relay's path), so a folder chosen on another machine never lands on this one.
 */
export function browserFolderBasePath(connectionId?: null | string): string {
  const page = browserPageBasePath()

  return connectionId && connectionId !== LOCAL_CONNECTION_ID
    ? `${page}/api/relay/${encodeURIComponent(connectionId)}`
    : page
}

/** A profile not named is the one the serving gateway runs as, the profile its
 * REST answers for when a request names none. */
export function browserDefaultProjectDirKey(basePath: string, profile: string): string {
  const owner = profile.trim() || browserLaunchProfileOrDefault()

  return `hermes:browser:default-project-dir:${JSON.stringify([basePath || '/', owner])}`
}

/**
 * An older build keyed the folder on the profile the tab named, else 'default'.
 * A tab opened without `?profile=` names none, so on a gateway served as
 * another profile the folder that profile's tab chose sits under 'default';
 * so does one a `?profile=default` tab chose. Whose it is stays unknown, so
 * the first read on this build copies it to the served profile, unless that
 * profile already has its own, and default keeps it. The marker is written
 * once the copy reads back, so a refused write retries on the next read, and
 * keeps a later launch as another profile from taking default's own folder.
 */
function adoptLegacyLaunchFolder(basePath: string): void {
  const marker = `hermes:browser:default-project-dir-adopted:${JSON.stringify([basePath || '/'])}`

  if (readKey(marker)) {
    return
  }

  const launch = browserLaunchProfileOrDefault()

  if (launch !== 'default') {
    const ownKey = browserDefaultProjectDirKey(basePath, launch)
    const legacy = readKey(browserDefaultProjectDirKey(basePath, 'default'))?.trim()

    if (legacy && !readKey(ownKey)?.trim()) {
      writeKey(ownKey, legacy)

      if (readKey(ownKey) !== legacy) {
        return
      }
    }
  }

  writeKey(marker, '1')
}

function folderKey(basePath: string, profile: string): string {
  adoptLegacyLaunchFolder(basePath)

  return browserDefaultProjectDirKey(basePath, profile)
}
/** Rename moves the folder with the profile, or the lack of one. */
export function migrateBrowserFolderPref(basePath: string, from: string, to: string): void {
  const sourceKey = folderKey(basePath, from)
  const destKey = folderKey(basePath, to)

  if (sourceKey === destKey) {
    return
  }

  writeKey(destKey, readKey(sourceKey)?.trim() || null)
  writeKey(sourceKey, null)
}

export function dropBrowserFolderPref(basePath: string, profile: string): void {
  writeKey(folderKey(basePath, profile), null)
}
