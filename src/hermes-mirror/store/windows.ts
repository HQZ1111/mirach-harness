import { notifyError } from './notifications'

// Window flag set by the Electron main process when it opens a standalone
// session window (see electron/main.ts buildSessionWindowUrl). It rides in the
// query string BEFORE the HashRouter '#', so we read it from location.search,
// never from the router. A "secondary" window renders a single chat without the
// global session sidebar or the install / onboarding overlays.
const SECONDARY_WINDOW_FLAG = 'secondary'

let secondaryWindowCache: boolean | null = null

export function isSecondaryWindow(): boolean {
  if (secondaryWindowCache !== null) {
    return secondaryWindowCache
  }

  let result = false

  try {
    result = new URLSearchParams(window.location.search).get('win') === SECONDARY_WINDOW_FLAG
  } catch {
    result = false
  }

  secondaryWindowCache = result

  return result
}
// A "hud" window is HUD mode: the chrome-free floating chat. Unlike the pet
// overlay / quick entry it is a FULL app renderer with its own gateway — the
// flag only tells the shell to render the slim floating layout (composer +
// scrollback) instead of the pane tree, so the composer it shows is the real
// one. Read from location.search for the same reason as the flag above.
let hudWindowCache: boolean | null = null

export function isHudWindow(): boolean {
  if (hudWindowCache !== null) {
    return hudWindowCache
  }

  let result = false

  try {
    result = new URLSearchParams(window.location.search).get('win') === 'hud'
  } catch {
    result = false
  }

  hudWindowCache = result

  return result
}
// A "browser" window is a popped-out in-app Browser: the same webview +
// address bar as the docked tab, in its own OS window. The tab id rides
// `?tab=` next to `win=browser` (before the hash, same contract as secondary).
let browserWindowCache: boolean | null = null

export function isBrowserWindow(): boolean {
  if (browserWindowCache !== null) {
    return browserWindowCache
  }

  let result = false

  try {
    result = new URLSearchParams(window.location.search).get('win') === 'browser'
  } catch {
    result = false
  }

  browserWindowCache = result

  return result
}
// True when running inside the Electron desktop shell (the preload bridge is
// present). The "open in new window" affordance is desktop-only.
export function canOpenSessionWindow(): boolean {
  return typeof window !== 'undefined' && typeof window.hermesDesktop?.openSessionWindow === 'function'
}
type WindowOpenResult = { ok: boolean; error?: string } | undefined

// Run a window-open bridge call, surfacing any failure as a toast. Shared by the
// session pop-out and the new-window opener.
async function runWindowOpen(call: () => Promise<WindowOpenResult>, failMessage: string): Promise<boolean> {
  try {
    const result = await call()

    if (!result?.ok) {
      notifyError(new Error(result?.error || 'unknown error'), failMessage)

      return false
    }

    return true
  } catch (err) {
    // A failure that may yet be undone names its toast so it can take it down (the Webapp's
    // blocked pop-out, whose window can still open late).
    const id = (err as { notificationId?: unknown } | null)?.notificationId
    notifyError(err, failMessage, typeof id === 'string' ? { id } : {})

    return false
  }
}

// Open (or focus) a standalone OS window for a single chat session. No-ops
// gracefully outside Electron so callers can wire it unconditionally.
// `watch: true` opens a spectator window (lazy resume, live-mirror stream).
// The window is a full renderer that adopts the PRIMARY backend unless told
// otherwise, so the session's exact owner route (connectionId + profile) rides
// along: a bare profile is not enough on a remote registry — the new window
// would dial the local pool and 4007 on the remote-owned id (#120213). An
// unlisted subagent child is routed via its parent surface
// (`parentSessionId`), because a child lives on the backend that spawned it;
// with no owner anywhere it inherits the profile the user is looking at
// (#82768, #61286).
export async function openSessionInNewWindow(
  sessionId: string,
  opts?: { watch?: boolean; parentSessionId?: null | string }
): Promise<void> {
  if (!sessionId || !canOpenSessionWindow()) {
    return
  }

  // Lazy imports: `./profile` subscribes to the API client on load, so a
  // static import here would drag it into every page that opens windows.
  const [{ $activeGatewayProfile, normalizeProfileKey }, { resolveSessionOwner }, { isSessionOwnerRoute }] =
    await Promise.all([
      import('./profile'),
      import('@/hermes-mirror/app/session/hooks/use-session-actions/utils'),
      import('./session-request-router')
    ])

  await runWindowOpen(async () => {
    const owner = await resolveSessionOwner(opts?.parentSessionId || sessionId)

    const profile = normalizeProfileKey(
      isSessionOwnerRoute(owner) ? owner.profile : (owner ?? $activeGatewayProfile.get())
    )

    const connectionId = isSessionOwnerRoute(owner) ? owner.connectionId : null

    return window.hermesDesktop.openSessionWindow?.(sessionId, { watch: opts?.watch, profile, connectionId })
  }, 'Could not open chat in a new window')
}
