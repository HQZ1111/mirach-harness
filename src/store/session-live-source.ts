import { backendScopePrefix, LOCAL_CONNECTION_ID, registryBackendScopeKey } from '@hermes/shared'

import { $sessions, lineageAliases } from './session'
import { isSessionOwnerRoute } from './session-request-router'
import { $sessionStates, knownOwnerForSession, sessionEventScopeFor } from './session-states'

// The backend a submit sent each runtime's turn on, read only until that
// turn's first event proves its source. Sidebar-only on purpose: the event
// ledger also feeds owner routing and reconnect retirement, which this must
// not move.
const submitScopeByRuntimeId = new Map<string, string>()

/** Record the registry backend a submit sends `runtimeId`'s turn on, so the
 *  turn is that backend's from the moment it shows busy, not only once its
 *  first event lands. A route a create just published outranks `sent` (the
 *  destination captured before that create). Only a registry route is
 *  recorded: the local primary's events are untagged, so its turns already
 *  read as local. */
export function recordSessionSubmitScope(runtimeId: string, sent: { connectionId: string; profile: string }): void {
  const owner = knownOwnerForSession(runtimeId)
  const source = isSessionOwnerRoute(owner) ? owner : sent
  const connectionId = source.connectionId.trim()
  const states = $sessionStates.get()

  for (const id of submitScopeByRuntimeId.keys()) {
    if (!states[id]) {
      submitScopeByRuntimeId.delete(id)
    }
  }

  if (!connectionId || connectionId === LOCAL_CONNECTION_ID) {
    submitScopeByRuntimeId.delete(runtimeId)

    return
  }

  submitScopeByRuntimeId.set(runtimeId, registryBackendScopeKey(connectionId, source.profile))
}
