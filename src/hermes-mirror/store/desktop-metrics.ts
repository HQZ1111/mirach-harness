/**
 * Desktop love/hate telemetry: which areas get used, which buttons get
 * pressed, what gets in the way, what gets turned off, and where first run
 * stops. No UI of its own — every fact is a counter wired into an existing
 * interaction, reported over the shared-metrics RPCs (`shared_metrics.desktop_*`).
 *
 * Opt-in only. Everything here is gated on `$desktopMetricsGate`, the focused
 * profile's `telemetry.shared_metrics.enabled` as last read from the backend
 * (the same switch the consent strip and Settings › Privacy write). While it is
 * not `on` no measurements are persisted or sent; turning it off purges payloads,
 * revokes sleeping peer collectors, and drops main's pending renderer-crash record. Binding
 * another (connection, profile) forgets the gate until that profile's switch is
 * read, so nothing of one profile is ever kept or sent under another's.
 *
 * Before the first-run consent answer, onboarding transitions are held in memory
 * only (never persisted or sent) and replayed if the user opts in during that
 * app session; a known "no" drops them.
 *
 * Every value is a code-defined id from the closed sets below (mirrored by
 * hermes_cli/observability/shared_metrics_contract.py, which collapses any
 * stranger to `other`). Never a session id, path, message, bot name or setting
 * value.
 *
 * Local state (localStorage `hermes.desktop.metrics.v1:<hash of connection|profile>`,
 * written only while on): the UTC day, areas already reported today, per-day
 * caps, today's aggregated action counts and per-mode activity, finished days
 * awaiting the backend's ack, and the onboarding latch (steps sent / still open).
 * Every change re-reads the record, so peer windows of one profile add to it
 * instead of overwriting each other; the backend latches each day and area once.
 * Frame histograms and visible time use single-writer journals under the same scope's `:frames`
 * family. A finished day waits for peer visible tails to checkpoint or exceed the suspend limit.
 * Off retains only a payload-free revocation token; no local owner id crosses the RPC boundary.
 */

import { randomUuid } from '@hermes/shared'
import { atom } from 'nanostores'

import { $workspaceMode } from '@/hermes-mirror/components/pane-shell/workspace-scope'
import { KEYBIND_ACTION_IDS, KEYBIND_READONLY } from '@/hermes-mirror/lib/keybinds/actions'
import { readJson, writeJson } from '@/hermes-mirror/lib/storage'

import { DesktopFrameMetrics } from './desktop-metrics-frames'
import type { SharedMetricsRequester } from './shared-metrics'
export type DesktopFeatureArea =
  | 'agents'
  | 'artifacts'
  | 'bot_mode'
  | 'browser_pane'
  | 'capabilities'
  | 'command_center'
  | 'command_palette'
  | 'cron'
  | 'extension_page'
  | 'file_pane'
  | 'find_in_page'
  | 'kanban'
  | 'messaging'
  | 'model_picker'
  | 'other'
  | 'profiles'
  | 'projects'
  | 'review_pane'
  | 'session_import'
  | 'session_picker'
  | 'session_search'
  | 'session_switcher'
  | 'settings_about'
  | 'settings_billing'
  | 'settings_config_advanced'
  | 'settings_config_appearance'
  | 'settings_config_browser'
  | 'settings_config_chat'
  | 'settings_config_memory'
  | 'settings_config_model'
  | 'settings_config_safety'
  | 'settings_config_voice'
  | 'settings_config_workspace'
  | 'settings_gateway'
  | 'settings_keybinds'
  | 'settings_keys'
  | 'settings_notifications'
  | 'settings_other'
  | 'settings_providers'
  | 'settings_sessions'
  | 'settings_vault'
  | 'skins'
  | 'starmap'
  | 'terminal_pane'
  | 'voice_conversation'
  | 'voice_dictation'
  | 'webhooks'
export type DesktopFrictionKind =
  'backend_disconnect' | 'error_toast' | 'notice_dismissed' | 'renderer_crash' | 'slow_frame'

/** notifyError's summary rules (store/notifications.ts) → category. */
export type ErrorToastCategory =
  | 'api_key_missing'
  | 'api_key_rejected'
  | 'disk_full'
  | 'gateway_auth_failed'
  | 'method_not_allowed'
  | 'microphone_permission'
  | 'other'
  | 'pool_slot_timeout'
  | 'restart_required'
  | 'rpc_out_of_sync'
  | 'storage_failure'
  | 'timeout'
  | 'unclassified'

export type DesktopNoticeId =
  | 'artifacts_partial_load'
  | 'background_queue_stuck'
  | 'backend_skew'
  | 'billing_banner'
  | 'billing_block'
  | 'build_discontinued'
  | 'client_behind'
  | 'composer_queue_stuck'
  | 'credits'
  | 'free_tier_notice'
  | 'gateway_error'
  | 'gui_skew'
  | 'install_method'
  | 'mcp_health'
  | 'model_warning'
  | 'other'
  | 'restored_draft'
  | 'runtime_not_ready'
  | 'session_compress'
  | 'terminal_backend'
  | 'tip'
  | 'update_available'
  | 'voice_live_unavailable'
  | 'voice_stop_hint'

export type RendererCrashDetail = 'crash' | 'killed' | 'oom' | 'other'
export type BackendDisconnectDetail = 'backend_exit' | 'network' | 'other' | 'timeout'
export type SlowFrameBucket = '100ms_to_250ms' | '1s_to_5s' | '250ms_to_1s' | 'gte_5s'
/** Long-animation-frame histogram buckets: the browser reports frames of 50 ms and up, so the first
 *  band sits below the 100 ms slow_frame threshold; the rest match slowFrameBucket. */
export type LongFrameBucket = '50ms_to_100ms' | SlowFrameBucket
export type DesktopFrictionDetail =
  BackendDisconnectDetail | DesktopNoticeId | ErrorToastCategory | RendererCrashDetail | SlowFrameBucket

export type DesktopOnboardingStep =
  | 'choose_later'
  | 'consent'
  | 'first_message'
  | 'free_tier_ready'
  | 'guide'
  | 'guide_skip'
  | 'model_pick'
  | 'provider_api_key'
  | 'provider_local'
  | 'provider_oauth'
  | 'provider_setup'
  | 'sign_in'

export type DesktopOnboardingEvent = 'abandoned' | 'completed' | 'reached'

/** Button presses that dispatch no keybinding action get a stable id here (and
 *  in DESKTOP_BUTTON_ACTION_IDS on the backend). Everything else uses its
 *  KEYBIND_ACTIONS id (lib/keybinds/actions.ts). */
export const DESKTOP_BUTTON_ACTIONS = {
  composerAttach: 'composer.attach',
  messageCopy: 'message.copy',
  messageRetry: 'message.retry'
} as const

export type DesktopActionVia = 'click' | 'menu' | 'palette' | 'shortcut'

/** Built-in action ids (DESKTOP_ACTION_IDS on the backend); anything else — a plugin's palette
 *  command or keybinding, a numbered slot (`profile.switch.3`) — is `other`. */
const ACTION_IDS: ReadonlySet<string> = new Set(
  [
    ...KEYBIND_ACTION_IDS,
    ...KEYBIND_READONLY.map(action => action.id),
    ...Object.values(DESKTOP_BUTTON_ACTIONS)
  ].filter(id => !/\.\d+$/.test(id))
)

export type DesktopDislikeSignal =
  'cancelled' | 'feature_disabled' | 'quick_close' | 'rage_click' | 'setting_off_default' | 'undo'

export type DesktopFlowId =
  | 'command_palette'
  | 'free_tier_sign_in'
  | 'keybind_capture'
  | 'model_picker'
  | 'project_create'
  | 'provider_oauth'
  | 'session_picker'
  | 'session_switcher'

export type DesktopFeatureToggle =
  | 'backdrop'
  | 'bot_activity_toasts'
  | 'composer_popout_gestures'
  | 'intro_splash'
  | 'native_notifications'
  | 'notification_kind'
  | 'reactions'
  | 'thread_timeline'
  | 'tips'
  | 'tours'
  | 'vibe_hearts'

export type DesktopUndoTarget = 'closed_tab' | 'restored_draft'

export type DesktopMode = 'bots' | 'sessions'

// ── limits ────────────────────────────────────────────────────────────────────

const STATE_KEY = 'hermes.desktop.metrics.v1'
/** Friction per (kind, detail) per day; slow frames per bucket per day. */
const FRICTION_DAILY_CAP = 20
const SLOW_FRAME_DAILY_CAP = 5
const DISLIKE_DAILY_CAP = 20
const QUICK_CLOSE_MS = 5000

const PENDING_DAYS_MAX = 7

const LONG_FRAME_BUCKETS: readonly LongFrameBucket[] = [
  '50ms_to_100ms',
  '100ms_to_250ms',
  '250ms_to_1s',
  '1s_to_5s',
  'gte_5s'
]

const QUEUE_MAX = 50
// ── state ─────────────────────────────────────────────────────────────────────

interface ModeDay {
  activeMs: number
  messages: number
}

interface DayAggregate {
  actions: Record<string, number>
  botCount: number
  day: string
  /** Pre-journal payload, retained only until its deterministic copy is durably observed. */
  frames?: Partial<Record<LongFrameBucket, number>>
  visibleMs?: number
  modes: Partial<Record<DesktopMode, ModeDay>>
}

interface MetricsState {
  areas: string[]
  caps: Record<string, number>
  onboarding: { open: Record<string, string>; sent: string[] }
  pending: DayAggregate[]
  today: DayAggregate
  v: 1
}

/** `on`/`off` = the focused profile's collection switch as last read; `null` = not known yet. */
export type DesktopMetricsGate = 'off' | 'on' | null

export const $desktopMetricsGate = atom<DesktopMetricsGate>(null)

/** One id per renderer load: an onboarding step still open from another load was abandoned. */
const LAUNCH_ID = randomUuid()

/** Hash of the bound `connection|profile`: names the local record and main's crash consent. */
let scope = scopeKey('|default')
let request: SharedMetricsRequester | null = null
let queue: [string, Record<string, unknown>][] = []
let botCount = 0
const areaOpenedAt = new Map<string, number>()
const openFlows = new Map<DesktopFlowId, boolean>()
let pendingDrop: { detail: BackendDisconnectDetail; timer: ReturnType<typeof setTimeout> } | null = null
const recentClicks = new Map<string, number[]>()
let frameMetrics: DesktopFrameMetrics | null = null
let gateOwner = 0

/** FNV-1a: the local key never carries a profile name. */
function scopeKey(value: string): string {
  let hash = 0x811c9dc5

  for (let i = 0; i < value.length; i++) {
    hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193)
  }

  return (hash >>> 0).toString(16).padStart(8, '0')
}

function stateKey(): string {
  return `${STATE_KEY}:${scope}`
}

function utcDay(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10)
}

function emptyDay(day: string, botCount: number): DayAggregate {
  return { actions: {}, botCount, day, modes: {} }
}

/** Anything for `shared_metrics.desktop_daily` (button presses, mode use). */
function dayHasDailyUse(day: DayAggregate): boolean {
  return (
    Object.values(day.actions).some(n => n > 0) ||
    Object.values(day.modes).some(mode => (mode?.activeMs ?? 0) > 0 || (mode?.messages ?? 0) > 0)
  )
}

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

function readDay(raw: unknown, collector: DesktopFrameMetrics): DayAggregate | null {
  if (!raw || typeof raw !== 'object' || typeof (raw as DayAggregate).day !== 'string') {
    return null
  }

  const source = raw as Partial<DayAggregate>
  const actions: Record<string, number> = {}

  for (const [key, count] of Object.entries(source.actions ?? {})) {
    actions[key] = finite(count)
  }

  const modes: DayAggregate['modes'] = {}

  for (const mode of ['bots', 'sessions'] as const) {
    const entry = source.modes?.[mode]

    if (entry) {
      modes[mode] = { activeMs: finite(entry.activeMs), messages: finite(entry.messages) }
    }
  }

  const frames: Partial<Record<LongFrameBucket, number>> = {}

  for (const bucket of LONG_FRAME_BUCKETS) {
    const count = finite(source.frames?.[bucket])

    if (count > 0) {
      frames[bucket] = count
    }
  }

  const visibleMs = finite(source.visibleMs)

  const legacy = visibleMs > 0 || Object.keys(frames).length > 0
    ? { frames, visibleMs }
    : null

  const adopted = legacy ? collector.adopt(source.day as string, legacy) : true

  return {
    actions,
    botCount: finite(source.botCount),
    day: source.day as string,
    ...(!adopted && legacy ? legacy : {}),
    modes
  }
}

function readState(key: string, collector: DesktopFrameMetrics, observedBotCount: number): MetricsState {
  const raw = readJson<Partial<MetricsState>>(key)
  const today = (raw && readDay(raw.today, collector)) || emptyDay(utcDay(), observedBotCount)

  return {
    areas: Array.isArray(raw?.areas) ? raw.areas.filter(a => typeof a === 'string') : [],
    caps: raw?.caps && typeof raw.caps === 'object' ? { ...raw.caps } : {},
    onboarding: {
      open: raw?.onboarding?.open && typeof raw.onboarding.open === 'object' ? { ...raw.onboarding.open } : {},
      sent: Array.isArray(raw?.onboarding?.sent) ? raw.onboarding.sent.filter(s => typeof s === 'string') : []
    },
    pending: Array.isArray(raw?.pending)
      ? raw.pending.map(day => readDay(day, collector)).filter((day): day is DayAggregate => day !== null)
      : [],
    today,
    v: 1
  }
}

/** Close out a finished day (into `pending`) when the UTC date moved; true when it did. */
function rollDay(current: MetricsState, now: number, observedBotCount: number): boolean {
  const day = utcDay(now)

  if (current.today.day === day) {
    return false
  }

  if (dayHasDailyUse(current.today) || current.today.frames || current.today.visibleMs) {
    current.pending = [...current.pending, current.today].slice(-PENDING_DAYS_MAX)
  }

  current.today = emptyDay(day, observedBotCount)
  current.areas = []
  current.caps = {}

  return true
}

/** Serialize the complete read/modify/write with profile retirement. Callbacks are synchronous;
 * effects run after ownership is released. Network receipts must pass their original collector. */
function withState<T = void>(
  fn?: (current: MetricsState) => T,
  after?: (result: T) => void,
  collector = frameMetrics
): Promise<T | undefined> | undefined {
  if ($desktopMetricsGate.get() !== 'on' || !collector?.isCurrent() || frameMetrics !== collector) {
    return undefined
  }

  const owner = scope
  const key = stateKey()
  const observedBotCount = botCount
  const currentOwner = () => scope === owner && frameMetrics === collector && $desktopMetricsGate.get() === 'on'

  // One phase publishes both the observed visible-time boundary and its aggregate mutation.
  // A later view switch does not discard already queued observations from this valid cohort.
  return collector.checkpoint(Date.now(), () => {
    const current = readState(key, collector, observedBotCount)

    rollDay(current, Date.now(), observedBotCount)
    const result = fn?.(current)

    writeJson(key, current)

    return result
  })?.then(result => {
    if (!currentOwner() || !collector.isCurrent()) {
      return undefined
    }

    if (result !== undefined) {
      after?.(result)
    }

    return result
  })
}

function send(method: string, params: Record<string, unknown>): void {
  if ($desktopMetricsGate.get() !== 'on') {
    return
  }

  if (!request) {
    queue = [...queue, [method, params] as [string, Record<string, unknown>]].slice(-QUEUE_MAX)

    return
  }

  void request(method, params).catch(() => undefined)
}

/** Take one slot of a per-day cap; false once it is spent. */
function takeCap(current: MetricsState, key: string, cap: number): boolean {
  const used = current.caps[key] ?? 0

  if (used >= cap) {
    return false
  }

  current.caps[key] = used + 1

  return true
}

// ── recording API (every entry point is a silent no-op unless on) ───────────

/** An area opened. Reported once per UTC day; the open time also arms quick_close. */
export function recordFeatureUse(area: DesktopFeatureArea, now = Date.now()): void {
  if ($desktopMetricsGate.get() !== 'on' || !frameMetrics?.isCurrent()) {
    return
  }

  areaOpenedAt.set(area, now)
  void withState(current => {
    if (current.areas.includes(area)) {
      return false
    }

    current.areas = [...current.areas, area]

    return true
  }, fresh => {
    if (fresh) {
      send('shared_metrics.desktop_feature_use', { area })
    }
  })
}

/** An area closed: within QUICK_CLOSE_MS of opening it is a quick_close dislike. */
function noteAreaClosed(area: DesktopFeatureArea, now = Date.now()): void {
  const openedAt = areaOpenedAt.get(area)

  areaOpenedAt.delete(area)

  if (openedAt !== undefined && now - openedAt < QUICK_CLOSE_MS) {
    recordDislike('quick_close', area)
  }
}

/** Track a boolean open-state for an area: false→true counts use, true→false may be a quick close. */
export function trackArea(area: DesktopFeatureArea, open: boolean, now = Date.now()): void {
  if (open) {
    recordFeatureUse(area, now)
  } else {
    noteAreaClosed(area, now)
  }
}
/** The open flow did what it was opened for (a palette command ran, a model was picked). */
export function completeFlow(flow: DesktopFlowId): void {
  if (openFlows.has(flow)) {
    openFlows.set(flow, true)
  }
}

/** A deliberate gateway switch began: a drop still settling was part of it. */
function cancelPendingBackendDrop(): void {
  if (pendingDrop) {
    clearTimeout(pendingDrop.timer)
    pendingDrop = null
  }
}

export function recordFriction(kind: DesktopFrictionKind, detail: DesktopFrictionDetail): void {
  void withState(
    current => takeCap(current, `friction:${kind}:${detail}`, kind === 'slow_frame' ? SLOW_FRAME_DAILY_CAP : FRICTION_DAILY_CAP),
    fresh => {
      if (fresh) {
        send('shared_metrics.desktop_friction', { detail, kind })
      }
    }
  )
}

export function recordDislike(
  signal: DesktopDislikeSignal,
  target: DesktopFeatureArea | DesktopFeatureToggle | DesktopFlowId | DesktopUndoTarget | string,
  setting?: string,
  profile?: null | string
): void {
  void withState(current => takeCap(current, `dislike:${signal}`, DISLIKE_DAILY_CAP), fresh => {
    if (fresh) {
      send('shared_metrics.desktop_dislike', {
        ...(setting ? { setting, signal, target: 'setting' } : { signal, target }),
        ...(profile ? { profile } : {})
      })
    }
  })
}


function forgetInMemory(): void {
  gateOwner += 1
  queue = []
  areaOpenedAt.clear()
  openFlows.clear()
  recentClicks.clear()
  cancelPendingBackendDrop()

  frameMetrics?.stop()
  frameMetrics = null
}

/** Profile deletion also revokes sleeping windows before their next frame checkpoint. */
export function dropDesktopMetricsForProfile(profile: string, connectionId = 'local'): void {
  for (const connection of connectionId === 'local' ? ['', 'local'] : [connectionId]) {
    const key = `${STATE_KEY}:${scopeKey(`${connection}|${profile}`)}`

    if (key === stateKey()) {
      forgetInMemory()
      $desktopMetricsGate.set(null)
    }

    void DesktopFrameMetrics.purge(key)
  }
}

/** Renames are local, like migrateTilesForProfile. Move the whole family without retaining names. */
export async function migrateDesktopMetricsForProfile(from: string, to: string): Promise<void> {
  if (from === to) {
    return
  }

  for (const connection of ['', 'local']) {
    const oldKey = `${STATE_KEY}:${scopeKey(`${connection}|${from}`)}`
    const newKey = `${STATE_KEY}:${scopeKey(`${connection}|${to}`)}`

    if (oldKey === stateKey() || newKey === stateKey()) {
      forgetInMemory()
      $desktopMetricsGate.set(null)
    }

    await DesktopFrameMetrics.migrate(oldKey, newKey)
  }
}


