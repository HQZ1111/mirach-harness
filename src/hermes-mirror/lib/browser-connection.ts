import { LOCAL_CONNECTION_ID } from '@hermes/shared'
import { webappSignInRequired } from '@/hermes-mirror/lib/browser-launch-session'
import type { BrowserSavedConnections } from '@/hermes-mirror/lib/browser-saved-connections'
import { browserLaunchProfileOrDefault } from '@/lib/platform'
import { withTimeout } from '@/hermes-mirror/lib/with-timeout'

/** The serving origin is the only connection a browser-hosted Desktop has. */
export function requireBrowserConnection(connectionId?: null | string): void {
  const requested = connectionId?.trim() || LOCAL_CONNECTION_ID

  if (requested !== LOCAL_CONNECTION_ID) {
    throw new Error(`No connection with id "${requested}"`)
  }
}
