import { atom } from 'nanostores'

import type { DesktopProfileRoute } from '@/hermes-mirror/global'
import { withTimeout } from '@/hermes-mirror/lib/with-timeout'

// Electron owns persistence and cross-window changes. This atom is only a
// mirror: changing the preference must not re-home an existing conversation.
export const $defaultProfileRoute = atom<DesktopProfileRoute | null>(null)
let revision = 0

function publish(route: DesktopProfileRoute | null): void {
  const current = $defaultProfileRoute.get()

  if (current?.connectionId !== route?.connectionId || current?.profile !== route?.profile) {
    $defaultProfileRoute.set(route)
  }
}
/** This window rewrote the startup route (profile rename or delete). */
export function noteDefaultProfileRoute(route: DesktopProfileRoute | null): void {
  revision += 1
  publish(route)
}
