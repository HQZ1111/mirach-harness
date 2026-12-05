// Routes Desktop keeps connected for the window's lifetime (store/gateway-persistence).
// A leaf module, so store/gateway can consult it without importing its consumer.
// Counted per route: a route stays kept until every holder has released it.
const kept = new Map<string, number>()
const openedListeners = new Set<() => void>()

const routeKey = (connectionId: null | string, profile: string) => `${connectionId ?? ''}\u0000${profile}`
export function isKeptRoute(connectionId: null | string, profile: string): boolean {
  return kept.has(routeKey(connectionId, profile))
}
export function keptRouteOpened(connectionId: null | string, profile: string): void {
  if (isKeptRoute(connectionId, profile)) {
    openedListeners.forEach(handler => handler())
  }
}
