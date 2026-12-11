import { atom } from 'nanostores'

// Routes Desktop keeps connected for the window's lifetime (store/gateway-persistence).
// A leaf module, so store/gateway can consult it without importing its consumer.
// Counted per route: a route stays kept until every holder has released it.
const kept = new Map<string, number>()
const openedListeners = new Set<() => void>()
const secondaryOpenedListeners = new Set<(connectionId: string) => void>()

/** Secondary connectionIds whose post-connect session refresh is currently in flight (HADESK-234).
 *  Sidebar agent cards use this to show "Loading…" instead of flashing "No chats yet". */
const $hydratingSecondaryConnections = atom<ReadonlySet<string>>(new Set())

const routeKey = (connectionId: null | string, profile: string) => `${connectionId ?? ''}\u0000${profile}`

export function isKeptRoute(connectionId: null | string, profile: string): boolean {
  return kept.has(routeKey(connectionId, profile))
}

export function keptRouteOpened(connectionId: null | string, profile: string): void {
  secondaryRouteOpened(connectionId)

  if (isKeptRoute(connectionId, profile)) {
    openedListeners.forEach(handler => handler())
  }
}

export function secondaryRouteOpened(connectionId: null | string): void {
  const id = connectionId?.trim()

  if (!id) {
    return
  }

  secondaryOpenedListeners.forEach(handler => handler(id))
}
