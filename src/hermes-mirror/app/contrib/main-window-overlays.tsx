import type { ComponentProps } from 'react'

import { DesktopInstallOverlay } from '@/hermes-mirror/components/desktop-install-overlay'
import { FreeTierSignInDialog } from '@/hermes-mirror/components/free-tier/sign-in-dialog'
import { DesktopOnboardingOverlay } from '@/hermes-mirror/components/onboarding'
import { OnboardingEnd } from '@/hermes-mirror/components/onboarding/onboarding-end'
import { SharedMetricsConsentDialog } from '@/hermes-mirror/components/shared-metrics/consent-dialog'
import { isAuxiliaryWindow } from '@/hermes-mirror/store/windows'

type MainWindowOverlaysProps = Pick<
  ComponentProps<typeof DesktopOnboardingOverlay>,
  'enabled' | 'profile' | 'requestGateway' | 'onCompleted'
> &
  Pick<ComponentProps<typeof FreeTierSignInDialog>, 'onSelectModel'>

/** App-level prompts stay available even when the user hides all shell chrome. */
export function MainWindowOverlays({
  enabled,
  profile,
  requestGateway,
  onSelectModel,
  onCompleted
}: MainWindowOverlaysProps) {
  if (isAuxiliaryWindow()) {
    return null
  }

  return (
    <>
      <DesktopInstallOverlay />
      <DesktopOnboardingOverlay
        enabled={enabled}
        onCompleted={onCompleted}
        profile={profile}
        requestGateway={requestGateway}
      />
      <OnboardingEnd />
      <SharedMetricsConsentDialog enabled={enabled} profile={profile} />
      <FreeTierSignInDialog onSelectModel={onSelectModel} />
    </>
  )
}
