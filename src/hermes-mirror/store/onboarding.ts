import type { ModelOptionProvider } from '@hermes/shared'
import { atom } from 'nanostores'

import { invalidateAllConnectors } from '@/hermes-mirror/app/capabilities/connectors/data/keys'
import {
  cancelOAuthSession,
  listOAuthProviders,
  type ProfileScope,
} from '@/hermes-mirror/hermes'
import { translateNow } from '@/i18n'
import { writeClipboardText } from '@/lib/clipboard'
import { restOfLongPollGap } from '@/hermes-mirror/lib/long-poll'
import { isProviderSetupErrorMessage } from '@/hermes-mirror/lib/provider-setup-errors'
import { readKey } from '@/hermes-mirror/lib/storage'
import { $gatewayBootGeneration } from '@/hermes-mirror/store/live-sync'
import { $localModelsEnabled } from '@/hermes-mirror/store/local-models-flag'
import { setMainModelAssignment } from '@/hermes-mirror/store/model-assignment'
import { onboardingSurfaceOpen } from '@/hermes-mirror/store/onboarding-presence'
import { captureOnboardingScope, type OnboardingScope } from '@/hermes-mirror/store/onboarding-scope'
import { requestRoute } from '@/hermes-mirror/store/recovery-requests'
import { setModelPickerOpen } from '@/hermes-mirror/store/session'
import type { AppHandoffStatus, OAuthProvider, OAuthStartResponse } from '@/hermes-mirror/types/hermes'

type PkceStart = Extract<OAuthStartResponse, { flow: 'pkce' }>
type DeviceStart = Extract<OAuthStartResponse, { flow: 'device_code' }>

export type OnboardingMode = 'apikey' | 'oauth'

export interface OnboardingSignedIn {
  email: null | string
  handoff: AppHandoffStatus | null
}
export type OnboardingFlow =
  | { status: 'idle' }
  | { provider: OAuthProvider; status: 'starting' }
  | { code: string; provider: OAuthProvider; start: PkceStart; status: 'awaiting_user' }
  | { copied: boolean; provider: OAuthProvider; start: DeviceStart; status: 'polling' }
  | { provider: OAuthProvider; start: OAuthStartResponse; status: 'submitting' }
  | { copied: boolean; provider: OAuthProvider; status: 'external_pending' }
  | { provider: OAuthProvider; status: 'success' }
  | {
      // After successful credential acquisition, before completing
      // onboarding: show the user which model they're getting and let
      // them change it. providerSlug is the model.options slug for the
      // just-authenticated provider (used to persist the chosen model
      // via /api/model/set). The change-model UI uses the existing
      // ModelPickerDialog, which fetches its own model list from
      // /api/model/options — no need to cache the list here.
      currentModel: string
      label: string
      providerSlug: string
      saving: boolean
      // A Nous sign-in's account and what the free tier's apps did, shown on the screen it happened on.
      signedIn?: OnboardingSignedIn
      status: 'confirming_model'
    }
  | { detail?: string; message: string; provider?: OAuthProvider; start?: OAuthStartResponse; status: 'error' }

export interface DesktopOnboardingState {
  /** null until the first runtime check resolves. Seeded from localStorage so
   *  returning users skip the boot overlay entirely instead of flashing it
   *  every reload. */
  configured: boolean | null
  flow: OnboardingFlow
  mode: OnboardingMode
  providers: null | OAuthProvider[]
  reason: null | string
  requested: boolean
  /** True when the user explicitly chose "I'll choose a provider later" on the
   *  first-run picker. Persisted to localStorage so the blocking overlay never
   *  re-nags on subsequent launches — the user can connect a provider any time
   *  from Settings → Providers (or the model picker's "Add provider"). Distinct
   *  from `configured`: the app still has no usable provider, so chat won't work
   *  until one is connected; we just stop forcing the choice up front. */
  firstRunSkipped: boolean
  /** True when the user explicitly opened the provider selector to add /
   *  switch providers from an already-configured app (e.g. via the model
   *  picker's "Add provider" button). Forces the overlay to show the picker
   *  even when configured === true, and adds a close affordance. */
  manual: boolean
  targetScope?: OnboardingScope
  /** True when the overlay was opened specifically to configure a local /
   *  custom OpenAI-compatible endpoint (e.g. from Settings → Model's "Set up
   *  custom endpoint"). Forces the API-key form with the local option
   *  preselected instead of the OAuth picker. */
  localEndpoint: boolean
  /** True when the backend still owes this user the one-time free-tier
   *  introduction AND the free tier is what carries inference. It makes the
   *  overlay show its "Hermes is ready" screen once even though the app is
   *  configured. The backend's `notice_pending` flag is the only source of
   *  truth — there is no renderer latch — so an ack clears it everywhere. */
  freeTierReady: boolean
}

export interface OnboardingContext {
  onCompleted?: () => void
  profile?: string
  scope?: OnboardingScope
  requestGateway: <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>
}

const CONFIGURED_CACHE_KEY = 'hermes-desktop-onboarded-v1'
const SKIP_CACHE_KEY = 'hermes-onboarding-skipped-v1'
const DEFAULT_ONBOARDING_REASON = 'No inference provider is configured.'
const DEFAULT_MANUAL_ONBOARDING_REASON = 'Add or switch inference provider.'

function readCachedConfigured(): boolean | null {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    return window.localStorage.getItem(CONFIGURED_CACHE_KEY) === '1' ? true : null
  } catch {
    return null
  }
}
// Through the storage choke point: the skip is a machine-level preference,
// so every browser and origin of this machine honours it (#145600).
function readCachedSkipped(): boolean {
  return typeof window !== 'undefined' && readKey(SKIP_CACHE_KEY) === '1'
}
const INITIAL: DesktopOnboardingState = {
  configured: readCachedConfigured(),
  flow: { status: 'idle' },
  mode: 'oauth',
  providers: null,
  reason: null,
  requested: false,
  firstRunSkipped: readCachedSkipped(),
  manual: false,
  localEndpoint: false,
  freeTierReady: false
}

const $desktopOnboarding = atom<DesktopOnboardingState>(INITIAL)

let flowGeneration = 0
let flowScope: OnboardingScope | undefined
let providersRefreshPromise: null | Promise<void> = null

const errMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))
const patch = (update: Partial<DesktopOnboardingState>) =>
  $desktopOnboarding.set({ ...$desktopOnboarding.get(), ...update })

const setFlow = (flow: OnboardingFlow) => patch(flow.status === 'idle' ? { flow } : { flow, reason: null })

const sessionIdFor = (flow: OnboardingFlow) => ('start' in flow && flow.start ? flow.start.session_id : undefined)

// The poll loop itself ends with its flow (see `pollSession`); only the expiry floor is a timer.
function clearPoll() {
  clearPollExpiry()
}

let pollExpiryTimer: number | null = null

function clearPollExpiry() {
  if (pollExpiryTimer !== null) {
    window.clearTimeout(pollExpiryTimer)
    pollExpiryTimer = null
  }
}

// Timestamp of the last `$gatewayBootGeneration` bump (setup.ready from the
// active source, or a gateway switch/wipe). Null until the first bump, so a
// steady-state session long after boot never treats an ok:false as a race.
let lastBootGenerationAt: number | null = null

$gatewayBootGeneration.listen(() => {
  lastBootGenerationAt = Date.now()
})

async function refreshProviders() {
  if (providersRefreshPromise) {
    await providersRefreshPromise

    return
  }

  const generation = flowGeneration
  providersRefreshPromise = (async () => {
    try {
      const { providers } = await listOAuthProviders($desktopOnboarding.get().targetScope)

      if (generation !== flowGeneration) {
        return
      }

      patch({ mode: providers.length > 0 ? 'oauth' : 'apikey', providers })
    } catch {
      if (generation !== flowGeneration) {
        return
      }

      patch({ mode: 'apikey', providers: [] })
    } finally {
      if (generation === flowGeneration) {
        providersRefreshPromise = null
      }
    }
  })()

  await providersRefreshPromise
}
/** Credential warning delivered passively (session create/activate/resume
 *  runtime info, stream heartbeats) — e.g. right after switching to a
 *  profile that has no provider configured. Popping the blocking onboarding
 *  overlay here punishes merely LOOKING at an unconfigured profile, so the
 *  warning is deferred instead: stashed until the user actually tries to
 *  chat, where the submit path consumes it and opens onboarding before the
 *  doomed send. The latest warning wins; a session event without a warning
 *  clears the stash (the profile became configured, or the user switched
 *  back to a healthy one). */
let pendingCredentialWarning: null | string = null

export function requestDesktopOnboardingForCredentialWarning(reason: null | string | undefined) {
  const warning = reason?.trim()

  // Stash while the due check is still undecided: submit consumes it later. Drop only under an open onboarding.
  if (!warning || !isProviderSetupErrorMessage(warning) || onboardingSurfaceOpen()) {
    pendingCredentialWarning = null

    return
  }

  pendingCredentialWarning = warning
}
// Open the onboarding provider selector on demand from an already-configured
// app — e.g. the model picker's "Add provider" button. Reuses the entire
// onboarding flow (OAuth rows, API-key form, model-confirm) instead of
// duplicating provider UI. Sets manual=true so the overlay shows the picker
// even though configured===true, and refreshes the provider list.
export function startManualOnboarding(
  reason: null | string = DEFAULT_MANUAL_ONBOARDING_REASON,
  profile?: ProfileScope
) {
  cancelOnboardingFlow()
  providersRefreshPromise = null
  patch({
    manual: true,
    targetScope: captureOnboardingScope(profile),
    providers: null,
    requested: true,
    localEndpoint: false,
    // The picker replaces the free-tier ready screen when the user asked for it.
    freeTierReady: false,
    // `null` opts out of the prompt banner entirely (e.g. when the user already
    // picked a specific provider and we auto-start its sign-in).
    reason: reason ? reason.trim() || DEFAULT_ONBOARDING_REASON : null,
    flow: { status: 'idle' }
  })
  void refreshProviders()
}
function cancelOnboardingFlow() {
  flowGeneration++
  clearPoll()
  const sessionId = sessionIdFor($desktopOnboarding.get().flow)

  if (sessionId) {
    cancelOAuthSession(sessionId, flowScope ?? $desktopOnboarding.get().targetScope).catch(() => undefined)
  }

  flowScope = undefined
  setFlow({ status: 'idle' })
}
