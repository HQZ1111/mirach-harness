import { LOCAL_CONNECTION_ID } from '@hermes/shared'

import { connectionScopeSuffix } from '@/hermes-mirror/lib/connection-scoped'
import { persistString, storedString } from '@/hermes-mirror/lib/storage'

import { $connection, composerScopeForOwner } from './session'

const QUEUED_PICK_KEY = 'hermes.desktop.composer.queued-pick'
// The newest pick (ledger order) that answered for each owner's session in this run: replies can arrive out of
// order, and another owner can hold a session with the same id (imports).
const newestAnswerBySession = new Map<string, number>()

/** Rename counterpart (local connection only, like the tiles it joins). A rename never lands on a live profile's
 *  name, so whatever the new name holds was left by a deleted one and is replaced. */
export function migrateQueuedLaunchPicksForProfile(from: string, to: string): void {
  const key = (profile: string) => `${QUEUED_PICK_KEY}${composerScopeForOwner(LOCAL_CONNECTION_ID, profile)}`

  persistString(key(to), storedString(key(from)))
  persistString(key(from), null)
}

/** The deleted profile's record on the connection it was deleted from: `connectionId` names it ('' is local);
 *  without one, the active connection (the bare local scope names no profile). */
export function dropQueuedLaunchPicksForProfile(profile: string, connectionId?: string): void {
  const connection = $connection.get()

  if (connectionId === undefined && connection?.mode === 'remote' && !connection.connectionId) {
    persistString(`${QUEUED_PICK_KEY}${connectionScopeSuffix({ ...connection, profile })}`, null)

    return
  }

  const owner = (connectionId ?? connection?.connectionId ?? '').trim() || LOCAL_CONNECTION_ID
  persistString(`${QUEUED_PICK_KEY}${composerScopeForOwner(owner, profile)}`, null)
}
