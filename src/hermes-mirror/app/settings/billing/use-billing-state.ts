import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'

import type { Translations } from '@/hermes-mirror/i18n'
import { en } from '@/hermes-mirror/i18n/en'
import { fmtDate } from '@/hermes-shim/lib/time'
import { FREE_TIER_MODEL } from '@/hermes-shim/store/free-tier'
import { openFreeTierSignIn } from '@/hermes-shim/store/free-tier-sign-in'
import { useBillingApi } from './api'
import { resolveRefusal } from './errors'
import { $stepUpInFlight } from './use-step-up'
export const FALLBACK_PORTAL_URL = 'https://portal.nousresearch.com'
export interface BillingSummaryItemView {
  label: string
  tone?: 'muted' | 'primary'
  value: string
}

export interface BillingNoticeView {
  /** Either an external portal hop (`url`) or an in-app action (`onSelect`) —
   *  a discriminated pair, so a consumer never has to guard for "both" or
   *  "neither". */
  action?:
    { label: string; onSelect: () => void; url?: undefined } | { label: string; onSelect?: undefined; url: string }
  message: string
  title: string
  /** `warn` = an actionable blocker (e.g. no card); `info` = neutral guidance. */
  tone?: 'info' | 'warn'
}

export interface BillingRowActionView {
  disabled?: boolean
  label: string
  url?: string
}

export interface BillingChipView {
  disabled: boolean
  label: string
  /** When set, clicking the chip opens this URL externally. */
  url?: string
}

export interface BillingAccountRowView {
  action?: BillingRowActionView
  caption?: string
  chips?: BillingChipView[]
  description: string
  id: 'auto_reload' | 'buy_credits' | 'payment_method'
  /** The auto-refill row that edits its amounts in place (canonical-card enabled). */
  manageInApp?: true
  pill?: {
    label: string
    tone: 'muted' | 'primary'
  }
  secondaryPill?: string
  title: string
  value?: string
}

/**
 * A change scheduled at period end that `subscription.resume` can undo. A downgrade
 * names its target tier (and marks it in the grid); a cancellation has no target
 * (the whole plan lapses), so the grid shows no marker for it.
 */
export type PendingPlanTransition =
  { kind: 'cancellation'; when: string } | { kind: 'downgrade'; tierName: string; when: string }

/**
 * The current-plan summary that replaces the old subscription row. Carries EITHER
 * one in-app `action` (View plans / Change plan) OR a portal `link` ("Adjust plan
 * ↗"), never both — a discriminated pair so consumers don't guard for the impossible
 * "both present" / "neither present" cases.
 */
export type BillingPlanCardView = {
  caption: string
  /** A scheduled downgrade / cancellation waiting at period end (drives the undo). */
  pending?: PendingPlanTransition
  price?: string
  tierName: string
} & (
  | {
      // `onSelect` overrides the card's default "open the plans grid" action —
      // the free-tier card signs in instead. Absent = the plans grid.
      action: { label: string; onSelect?: () => void }
      link?: undefined
    }
  | { action?: undefined; link: { label: string; url: string } }
  // The free-tier card is the "what you get" text alone: the page's one Sign in lives on the
  // notice above it, so the card carries neither an action nor a link.
  | { action?: undefined; link?: undefined }
)

interface BillingPlanTierBase {
  creditsDisplay?: string
  name: string
  priceDisplay: string
  tierId: string
}

/**
 * One card in the `bview=plans` grid, discriminated by `state`: `upgrade` carries its
 * portal `action`; `downgrade` is actionable IN-APP (the flow keys off `tierId`, so it
 * needs no url/caption); `scheduled` is the inert pending-downgrade target; `current`
 * is inert. The union lets consumers read `action` without defensive `?.`.
 */
export type BillingPlanTierView =
  | (BillingPlanTierBase & { state: 'current' })
  | (BillingPlanTierBase & { state: 'downgrade' })
  | (BillingPlanTierBase & { state: 'scheduled' })
  | (BillingPlanTierBase & { action: { label: string; url: string }; state: 'upgrade' })

export interface BillingUsageRowView {
  bar?: {
    label: string
    state: 'danger' | 'neutral' | 'ok' | 'warn'
    tone: 'cap' | 'subscription' | 'topup' | 'window'
    track?: 'danger'
    value: number
  }
  caption: string
  /** `window_<server id>` for a usage-window allowance. */
  id: 'monthly_cap' | 'subscription_credits' | 'topup_credits' | `window_${string}`
  title: string
  value: string
}

export interface BillingView {
  notice?: BillingNoticeView
  /** Payment section row. Absent outside the normal (logged-in) state. */
  paymentRow?: BillingAccountRowView
  /** Current-plan card (Plan section). Absent until billing.state resolves. */
  plan?: BillingPlanCardView
  /** Small print under the Plan section. Only the free-tier view sets it. */
  planFootnote?: string
  /** Automatic-refill section row. */
  refillRow?: BillingAccountRowView
  status: 'free_tier' | 'loading' | 'logged_out' | 'normal' | 'refusal'
  summary: BillingSummaryItemView[]
  /** Live tier catalog for the plans sub-view (empty when unavailable). */
  tiers: BillingPlanTierView[]
  /** One-time top-up section row. */
  topupRow?: BillingAccountRowView
  /** Usage-window plan name for the Usage section; absent on every other plan. */
  usagePlanName?: string
  usageRows: BillingUsageRowView[]
}
