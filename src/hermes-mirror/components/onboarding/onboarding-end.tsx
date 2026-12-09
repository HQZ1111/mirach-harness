import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { SETTINGS_ROUTE } from '@/hermes-mirror/app/routes'
import { appIsQuiet, SETTLE_MIN_MS, SETTLE_SPREAD_MS, TICK_MS } from '@/hermes-mirror/components/tips/use-tip-rotation'
import { Button } from '@/hermes-mirror/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  preventCloseButtonAutoFocus
} from '@/hermes-mirror/components/ui/dialog'
import { useI18n } from '@/hermes-mirror/i18n'
import { readKey, writeKey } from '@/hermes-mirror/lib/storage'
import { $localModelOfferPending, LOCAL_MODEL_OFFERED_KEY, LOCAL_MODEL_PENDING_KEY } from '@/hermes-mirror/store/local-model-offer'
import { readConnectedLocalSetupEligibility, readLocalSetupEligibility } from '@/hermes-mirror/store/local-setup-offer'
import { $onboardingSettleFrom } from '@/hermes-mirror/store/onboarding-run'
import { requestRoute } from '@/hermes-mirror/store/recovery-requests'
import { $guideSettleFrom } from '@/hermes-mirror/store/setup-guide'
import { $setupGuideOnboarding } from '@/hermes-mirror/store/shell-policy'
import type { LocalCatalogModel } from '@/hermes-mirror/types/hermes'

function settleStart(settleFrom: null | number): null | number {
  if (settleFrom !== null) {
    writeKey(LOCAL_MODEL_PENDING_KEY, readKey(LOCAL_MODEL_PENDING_KEY) ?? String(settleFrom))
  }

  const pending = Number(readKey(LOCAL_MODEL_PENDING_KEY))

  return Number.isFinite(pending) && pending > 0 ? pending : null
}

/**
 * The local-model offer after first-run onboarding: armed when a run ends or the user first leaves
 * the onboarding chat, then shown at the first quiet moment once a settle window has passed.
 */
export function OnboardingEnd() {
  const { t } = useI18n()
  const setupGuide = useStore($setupGuideOnboarding)
  const classicSettle = useStore($onboardingSettleFrom)
  const guideSettle = useStore($guideSettleFrom)
  const settleFrom = setupGuide ? guideSettle : classicSettle
  const [offer, setOffer] = useState<LocalCatalogModel | null>(null)

  useEffect(() => {
    const from = settleStart(settleFrom)

    if (from === null || readKey(LOCAL_MODEL_OFFERED_KEY)) {
      return
    }

    $localModelOfferPending.set(true)
    // A machine that cannot run a local model (or cannot be read) gets no offer, so the sign-in offer
    // stops waiting. Before the connection is up nothing is known yet, so it keeps waiting until it is.
    void readConnectedLocalSetupEligibility().then(
      ({ fit }) => !fit && $localModelOfferPending.set(false),
      () => $localModelOfferPending.set(false)
    )

    const settledAt = from + SETTLE_MIN_MS + Math.random() * SETTLE_SPREAD_MS
    let lastTypedAt = 0
    let checking = false
    let cancelled = false

    const noteTyping = () => {
      lastTypedAt = Date.now()
    }

    const tick = async () => {
      if (checking || Date.now() < settledAt || readKey(LOCAL_MODEL_OFFERED_KEY) || !appIsQuiet(lastTypedAt)) {
        return
      }

      checking = true
      const { fit } = await readLocalSetupEligibility()
      checking = false

      // The read is async: the moment may have stopped being quiet while it ran.
      if (cancelled || !fit || readKey(LOCAL_MODEL_OFFERED_KEY) || !appIsQuiet(lastTypedAt)) {
        return
      }

      writeKey(LOCAL_MODEL_OFFERED_KEY, '1')
      window.clearInterval(timer)
      setOffer(fit.model)
    }

    const timer = window.setInterval(() => void tick(), TICK_MS)
    window.addEventListener('keydown', noteTyping, true)

    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('keydown', noteTyping, true)
    }
  }, [settleFrom])

  const copy = t.firstRun.localModel

  const close = () => {
    setOffer(null)
    $localModelOfferPending.set(false)
  }

  return (
    <Dialog onOpenChange={open => !open && close()} open={offer !== null}>
      {offer && (
        <DialogContent onOpenAutoFocus={preventCloseButtonAutoFocus}>
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.text(offer.display_name, offer.size_label)}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={close} size="sm" type="button" variant="text">
              {copy.notNow}
            </Button>
            <Button
              onClick={() => {
                close()
                requestRoute(`${SETTINGS_ROUTE}?tab=providers&pview=local`)
              }}
              type="button"
            >
              {copy.setUp}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  )
}
