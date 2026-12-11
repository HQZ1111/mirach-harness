/**
 * Tell the backend when the user is at this window's session (`client.activity`), so a phone
 * notification plugin can stay quiet for a reply the user is here to see.
 *
 * A report is a claim that the user is at this computer AND this window can show them this
 * session's reply. A false claim silences a phone for a reply nobody sees, so whatever the reporter
 * last told a connection is corrected the moment it stops being true, and whenever it is not sure
 * (which backend, which session, whether it can alert) it claims nothing: the backend ages a record
 * by itself, so silence is always safe.
 *
 * Evidence, not focus: with the OS idle clock from main (`electron/presence.ts`) the evidence is
 * input anywhere on the computer; without it (the Webapp, Desktop on Linux) it is pointer/key/
 * wheel/touch input inside this document while it is visible. Focus and visibility gate reporting
 * but never count as input. Nothing here renders: the reporter lives in timers and listeners.
 */

import type { ClientActivityParams } from '@hermes/shared'

import type { PresenceSnapshot } from '@/electron/presence'

import { $browserNotificationPermission } from './browser-notification-permission'
import { $gateway } from './gateway'
import { $nativeNotifyPrefs, readHostNotifySupport, turnDoneNotificationWouldFire } from './native-notifications'
import { mainChatShowing, mainChatShowingStores, presenceView } from './presence-view'
import { $activeSessionId, $gatewayState, $selectedStoredSessionId } from './session'
import { $sessionStates } from './session-states'

/** Evidence younger than this counts as the user being here. */
export const PRESENCE_ACTIVE_SECONDS = 60
/** How often the renderer re-reads its evidence; main's pushes also wake a throttled hidden window. */
const PRESENCE_TICK_MS = 15_000

/** Input here that ends an idle spell on the OS clock: let the OS count it, then ask main again. */
const PRESENCE_WAKE_MS = 250
/** At most one such question per this interval, for input the OS clock does not count. */
const PRESENCE_WAKE_GAP_MS = 1000

const PAGE_INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

export interface PresenceInputs {
  system: boolean
  /** OS idle seconds as of `now`; null without a system clock. */
  systemIdleSeconds: null | number
  locked: boolean
  suspended: boolean
  /** Last input inside this document, recorded only while it was visible (same clock as `now`). */
  lastPageInputAt: null | number
  visible: boolean
  focused: boolean
  now: number
}

export interface PresenceEvidence {
  active: boolean
  basis: ClientActivityParams['basis']
  /** Seconds since the newest input evidence; null when there is none. */
  idleSeconds: null | number
}

export interface PresenceChannel {
  readonly clientActivity: boolean
  /** `'open'` only once the connection is negotiated; a report never waits for it. */
  readonly connectionState: string
  request<T>(method: string, params: Record<string, unknown>): Promise<T>
}

/** What this window presents, with the connection a submit for it would use (`presence-view.ts`). */
export type PresenceView =
  /** Nothing in view; `channel` is the window's own connection, for the readout only. */
  | { kind: 'none'; channel: PresenceChannel | null }
  /** In view, but the backend could not tell it from another session on the same socket. */
  | { kind: 'unroutable' }
  /** `channel` is null while the owning connection is not open. */
  | { kind: 'session'; channel: PresenceChannel | null; sessionId: string }

export interface PresenceSystemSource {
  get: () => Promise<PresenceSnapshot>
  onChange: (callback: (snapshot: PresenceSnapshot) => void) => () => void
}

export interface PresenceReporterDeps {
  view: () => PresenceView
  /** This client can get the user's attention for the session in view itself. */
  canAlert: (sessionId: string) => boolean
  visible: () => boolean
  focused: () => boolean
  /** Where page input is listened for (the document). */
  inputTarget: EventTarget
  system?: PresenceSystemSource
  /** Monotonic milliseconds: a wall-clock change must not make old input look fresh. */
  now?: () => number
}

/** The evidence the settings readout shows: its basis and how long ago the newest input was; null
 *  when none was seen yet. */
export interface PresenceInputAge {
  basis: PresenceEvidence['basis']
  idleSeconds: null | number
}

export interface PresenceReporter {
  /** Re-read the evidence (asking main for a fresh idle time when it has one) and report if due. */
  refresh: () => void
  evidence: () => PresenceEvidence
  inputAge: () => PresenceInputAge
  /** A connection reopened: whatever it was told is gone, so the next claim goes out at once. */
  reconnected: () => void
  stop: () => void
}

/** What the reporter last told one connection: a claim for `sessionId`, or nothing (null). */
interface Statement {
  at: number
  canAlert: boolean
  sessionId: null | string
}

const usable = (channel: null | PresenceChannel | undefined): channel is PresenceChannel =>
  channel?.connectionState === 'open' && channel.clientActivity === true
const documentVisible = () => document.visibilityState === 'visible'
const documentFocused = () => document.hasFocus()

let windowReporter: PresenceReporter | null = null

/** This window's reporter, for the settings readout; null until the gateway boot starts it. */
export function windowPresenceReporter(): PresenceReporter | null {
  return windowReporter
}

/** Re-read what is in view now: for a view change no store or DOM event announces (a router move). */

/** Start this window's reporter; called once by the hook that owns the gateway connection. */

