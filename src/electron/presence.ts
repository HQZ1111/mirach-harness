import type { IpcMain } from 'electron'

/** What main knows about the user being at this computer, pushed on `hermes:presence`. */
export interface PresenceSnapshot {
  /** The OS idle clock answered for this sample; without it the renderer falls back to its own page input. */
  system: boolean
  /** Seconds since the last input in any app; null without a system clock. */
  idleSeconds: null | number
  locked: boolean
  suspended: boolean
  /** Grows with every sample, so the renderer can drop one that arrives after a newer one. */
  seq: number
  /** Wall time (ms) of the sample, so a late delivery does not read as fresher than it is. */
  sampledAt: number
}

// Renderer timers are throttled in hidden windows, so main drives the cadence: the poll notices the
// user coming back, and a push (an IPC event still wakes a throttled renderer) lets it report.
export const PRESENCE_POLL_MS = 15_000
export const PRESENCE_ACTIVE_SECONDS = 60
export const PRESENCE_PUSH_MS = 45_000

// Electron answers `'locked'` from `getSystemIdleState`, and emits `lock-screen`/`unlock-screen`, only
// on macOS and Windows. A lock is not reported on Linux: no input reaches the window under a screen
// locker, so the page-input fallback reads as away a minute after the last input.
const LOCK_STATE_PLATFORMS = new Set<NodeJS.Platform>(['darwin', 'win32'])

/**
 * Whether the OS idle clock counts only the user's input in every app. True on macOS and Windows.
 * Not on Linux: Wayland hides it, and under X11 Hermes itself resets it after every reply (releasing
 * its keep-awake blocker, and when the completion sound ends), which would read as the user coming back.
 */
export function presenceIdleClockSupported(platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'darwin' || platform === 'win32'
}

export interface PresenceWebContents {
  isDestroyed(): boolean
  send(channel: string, ...args: unknown[]): void
}

// Method syntax (bivariant) so Electron's overloaded `on`/`once` satisfy these seams and tests can
// pass tiny fakes.
export interface PresenceWindow {
  webContents: PresenceWebContents
  once(event: 'closed', listener: () => void): unknown
}

export interface PresencePowerMonitor {
  getSystemIdleTime(): number
  getSystemIdleState(idleThreshold: number): string
  on(event: 'lock-screen' | 'resume' | 'suspend' | 'unlock-screen', listener: () => void): unknown
}

export interface AttachPresenceSourceOptions {
  app: { on(event: 'browser-window-created', listener: (event: unknown, window: PresenceWindow) => void): unknown }
  ipc: Pick<IpcMain, 'handle'>
  monitor: PresencePowerMonitor
  /** Windows that already exist when this attaches. */
  windows: PresenceWindow[]
  /** Whether to sample the OS idle clock; defaults to `presenceIdleClockSupported(platform)`. */
  supported?: boolean
  platform?: NodeJS.Platform
  now?: () => number
}

/** Send one IPC event to every live window. */
export function sendToEveryWindow(windows: Iterable<{ webContents?: PresenceWebContents }>, channel: string, payload: unknown) {
  for (const { webContents } of windows) {
    if (webContents && !webContents.isDestroyed()) {
      webContents.send(channel, payload)
    }
  }
}

/** The OS idle time, or null when the clock throws or answers anything but a finite time >= 0. */
function readIdleSeconds(monitor: PresencePowerMonitor): null | number {
  try {
    const seconds = monitor.getSystemIdleTime()

    return Number.isFinite(seconds) && seconds >= 0 ? seconds : null
  } catch {
    return null
  }
}

/** Whether the OS says the screen is locked; null where it cannot say. */
function readLocked(monitor: PresencePowerMonitor, platform: NodeJS.Platform): boolean | null {
  if (!LOCK_STATE_PLATFORMS.has(platform)) {
    return null
  }

  try {
    const state = monitor.getSystemIdleState(PRESENCE_ACTIVE_SECONDS)

    return state === 'locked' ? true : state === 'active' || state === 'idle' ? false : null
  } catch {
    return null
  }
}

/**
 * The main-process half of presence: answers `hermes:presence:get` and pushes `hermes:presence` on
 * lock/unlock/suspend/resume (and on a poll that sees the lock or suspend state change) whatever the
 * idle state, and whether or not an idle clock exists; where the OS idle clock is trustworthy, also
 * when the user comes back (idle drops under a minute) and every 45 seconds while they stay. The
 * idle clock alone pushes nothing while the user is idle, and nothing polls while no window exists.
 */

