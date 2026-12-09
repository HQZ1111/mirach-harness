import { ambientOwnerConnectionId } from '@/hermes-mirror/api/client'
import { activeGatewayConnectionId } from '@/hermes-mirror/store/gateway'
import { $pinnedSessionIds } from '@/hermes-mirror/store/pinned-sessions'
import { $connection } from '@/hermes-mirror/store/session'

function normalizePinConnectionId(id: null | string | undefined): string {
  return !id || id === 'local' ? 'local' : id.trim()
}

/** Return local `$pinnedSessionIds` hints only when `$connection` descriptor scope,
 *  the active gateway socket, and `targetConnectionId` all agree on the same owner.
 *  Omits hints whenever the descriptor is null (e.g. reconnect retaining prior storage
 *  scope) or points at another gateway so pin IDs never cross-leak. */
export function scopedPinnedIdsForConnection(targetConnectionId: null | string): string[] {
  const descriptor = $connection.get()

  if (!descriptor) {
    return []
  }

  const activeSocket = normalizePinConnectionId(activeGatewayConnectionId())
  const descriptorOwner = normalizePinConnectionId(
    descriptor.connectionId?.trim() ||
      (descriptor.mode === 'remote' ? descriptor.baseUrl : ambientOwnerConnectionId())
  )

  if (descriptorOwner !== activeSocket || normalizePinConnectionId(targetConnectionId) !== descriptorOwner) {
    return []
  }

  const raw = $pinnedSessionIds.get()

  return Array.isArray(raw) ? Array.from(new Set(raw.filter(id => typeof id === 'string' && id.trim()))) : []
}
