import { useStore } from '@nanostores/react'
import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useEffect, useId } from 'react'

import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { CAPABILITIES_ROUTE } from '@/app/routes'
import type { ModelSelection } from '@/app/shell/model-menu-panel'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  preventCloseButtonAutoFocus
} from '@/components/ui/dialog'
import { getGlobalModelOptions } from '@/hermes-shim/hermes'
import { type Translations, useI18n } from '@/i18n'
import { CheckCircle2, Loader2 } from '@/hermes-shim/lib/icons'
import {
  $freeTierStatus,
  FREE_TIER_MODEL,
  friendlyWait,
  NOUS_PROVIDER_ID,
  refreshFreeTierStatus
} from '@/store/free-tier'
import {
  $freeTierSignIn,
  $freeTierTurnCompleted,
  $openAppWindows,
  beginFreeTierSignIn,
  claimFreeTierSignIn,
  closeFreeTierSignIn,
  freeTierSignInClaim,
  type FreeTierSignInFailure,
  type FreeTierSignInState,
  handoffStillMoving,
  releaseFreeTierSignIn,
  reopenFreeTierSignInPage,
  sameGatewayRoute,
  stopFreeTierOffer,
  syncFreeTierOffer
} from '@/store/free-tier-sign-in'
import { $localModelOfferPending } from '@/store/local-model-offer'
import { refreshOnboardingProviders } from '@/store/onboarding'
import { $onboardingSurfaceClear } from '@/store/onboarding-presence'
import { $currentModel, setModelPickerOpen } from '@/store/session'
import type { AppHandoffStatus } from '@/types/hermes'

interface FreeTierSignInDialogProps {
  /** The app's model-assignment path. Used only to re-home a live session that
   *  is still pointed at the free-tier model once a real default arrives. */
  onSelectModel?: (selection: ModelSelection) => Promise<boolean> | void
}

/**
 * The one sign-in surface for the free tier. Every entry point (Settings ›
 * Billing, the statusbar chip, the first-launch intro) calls
 * `openFreeTierSignIn()`; this host owns the gateway requester, drives the
 * transfer, and paints one screen per state.
 *
 * Mounted once at the shell. A second mount claims nothing and renders null, so
 * two hosts can never stack two dialogs over one flow.
 */

type FreeTierCopy = Translations['freeTier']

function failureHeading(kind: FreeTierSignInFailure, copy: FreeTierCopy): string {
  switch (kind) {
    case 'busy':
      return copy.busyHeading

    case 'timed_out':
      return copy.timedOutHeading

    default:
      return copy.didNotComplete
  }
}

function failureBody(
  kind: FreeTierSignInFailure,
  message: null | string,
  retryAfter: number,
  copy: FreeTierCopy
): string {
  switch (kind) {
    case 'busy':
      // The backend's sentence already names the wait it was given; ours fills
      // in when an older backend sent none.
      return message ?? copy.busyBody(friendlyWait(retryAfter || 60))

    case 'timed_out':
      return copy.timedOutBody

    case 'unreachable':
      return message ?? copy.unreachableBody

    default:
      // The backend's own wording when it sent one — it names the specific
      // refusal (this version, a locked session) better than we can.
      return message ?? copy.errorBody
  }
}

function Screen({ body, children, heading }: { body?: string; children: ReactNode; heading: string }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{heading}</DialogTitle>
        {body ? <DialogDescription>{body}</DialogDescription> : null}
      </DialogHeader>
      {children}
    </>
  )
}

function Spinner({ children }: { children: ReactNode }) {
  return (
    <span
      className="flex items-center gap-2 text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)"
      role="status"
    >
      <Loader2 className="size-3 animate-spin" />
      {children}
    </span>
  )
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-end gap-2">{children}</div>
}

/** The result screen: who is signed in, set large, then what the free tier's apps did. */
function SignedInScreen({
  copy,
  finish,
  state
}: {
  copy: FreeTierCopy
  finish: (model: null | string, after?: () => void) => void
  state: Extract<FreeTierSignInState, { status: 'completed' }>
}) {
  const { email, handoff, model } = state

  return (
    <>
      <DialogHeader>
        <DialogTitle icon={CheckCircle2}>{email ? copy.signedInAsLabel : copy.signedIn}</DialogTitle>
        {email ? (
          <p className="min-w-0 truncate text-xl font-semibold tracking-tight text-foreground">{email}</p>
        ) : null}
        {handoff?.lines.length ? null : <DialogDescription>{copy.completedBody}</DialogDescription>}
      </DialogHeader>
      {handoff ? <HandoffResult handoff={handoff} /> : null}
      {model && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="font-mono text-[0.625rem] uppercase tracking-[0.2em] text-muted-foreground">
            {copy.defaultModel}
          </span>
          <span className="min-w-0 truncate font-mono text-[length:var(--conversation-text-font-size)]">{model}</span>
          <Button
            onClick={() => finish(model, () => setModelPickerOpen(true))}
            size="inline"
            type="button"
            variant="text"
          >
            {copy.change}
          </Button>
        </div>
      )}
      <Actions>
        {connectorsTarget(handoff) ? (
          <Button onClick={() => finish(model, () => openConnectors(handoff))} size="sm" type="button" variant="text">
            {handoff?.state === 'claimed' ? copy.reconnect : copy.openConnectors}
          </Button>
        ) : null}
        <Button onClick={() => finish(model)} type="button">
          {copy.done}
        </Button>
      </Actions>
    </>
  )
}

/** What the free tier's apps did, in the backend's own lines. While the move
 *  is still retried the line is a small note that updates itself. */
export function HandoffResult({ handoff }: { handoff: AppHandoffStatus }) {
  if (!handoff.lines.length) {
    return null
  }

  if (handoffStillMoving(handoff)) {
    return <Spinner>{handoff.lines.join(' ')}</Spinner>
  }

  return (
    <div className="grid gap-1 text-[length:var(--conversation-text-font-size)] text-foreground">
      {handoff.lines.map(line => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
}

/** Where the completed screen's connectors button goes: the one app to
 *  reconnect, the whole list for several, or the list to check when the apps
 *  probably moved already. Null when there is nothing to do there. */
export function connectorsTarget(handoff: AppHandoffStatus | null): null | string {
  const dropped = handoff?.state === 'claimed' ? (handoff.dropped_toolkits ?? []) : []
  const checkMoved = handoff?.state === 'gone' && handoff.probably_moved === true

  if (!dropped.length && !checkMoved) {
    return null
  }

  const params = new URLSearchParams({ tab: 'connectors' })

  if (dropped.length === 1) {
    params.set('connector', dropped[0])
  }

  return `${CAPABILITIES_ROUTE}?${params.toString()}`
}

function openConnectors(handoff: AppHandoffStatus | null) {
  const target = connectorsTarget(handoff)

  if (target) {
    window.location.hash = `#${target}`
  }
}
