import { useStore } from '@nanostores/react'

import { ModelVisibilityDialog } from '@/hermes-mirror/components/model-visibility-dialog'
import type { HermesGateway } from '@/hermes-shim/hermes'
import { $modelVisibilityOpen, setModelVisibilityOpen } from '@/hermes-mirror/store/model-visibility'
import { $activeSessionId, $gatewayState } from '@/hermes-mirror/store/session'

interface ModelVisibilityOverlayProps {
  gateway?: HermesGateway
  onOpenProviders: () => void
  ownerConnectionId?: string
  profile: string
}

export function ModelVisibilityOverlay({
  gateway,
  onOpenProviders,
  ownerConnectionId,
  profile
}: ModelVisibilityOverlayProps) {
  const activeSessionId = useStore($activeSessionId)
  const gatewayOpen = useStore($gatewayState) === 'open'
  const open = useStore($modelVisibilityOpen)

  if (!gatewayOpen) {
    return null
  }

  return (
    <ModelVisibilityDialog
      gw={gateway}
      onOpenChange={setModelVisibilityOpen}
      onOpenProviders={onOpenProviders}
      open={open}
      ownerConnectionId={ownerConnectionId}
      profile={profile}
      sessionId={activeSessionId}
    />
  )
}
