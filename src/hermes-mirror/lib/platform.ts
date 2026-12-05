/**
 * Platform detection for the renderer.
 *
 * The renderer has no `process.platform`, and several surfaces need to know
 * which OS they're on — keybind glyphs, terminal shortcuts, and glass. One
 * definition so they can't disagree.
 *
 * Win10 vs Win11 is not visible here (both report NT 10.0). The real glass
 * gate is `hermesDesktop.glassSupported`, which main/preload compute from
 * `os.release()`.
 */

export const isMacPlatform = (): boolean =>
  typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '')

// Not `/win/i` — that matches the substring inside `darwin`, which is jsdom's
// default userAgent. Win32 / Windows NT are the real tokens.
export const isWindowsPlatform = (): boolean =>
  typeof navigator !== 'undefined' && /win32|windows/i.test(navigator.platform || navigator.userAgent || '')
/** Globals the Hermes web server injects into the page it serves. */
export interface BrowserHostGlobals {
  __HERMES_AUTH_REQUIRED__?: boolean
  __HERMES_BASE_PATH__?: string
  __HERMES_DASHBOARD_PROFILE__?: string
  __HERMES_UI_SURFACE__?: string
}

/**
 * The profile the server that served this page runs as: its gateway socket and its REST answer for
 * this profile when a request names none. Empty when the server cannot name its own home (a custom
 * HERMES_HOME), which the browser host reads as `default`.
 */
export function browserLaunchProfile(): string {
  return String((window as Window & BrowserHostGlobals).__HERMES_DASHBOARD_PROFILE__ ?? '').trim()
}

/** The profile a request that names none reaches: the one the server runs as, else `default`. */
export function browserLaunchProfileOrDefault(): string {
  return browserLaunchProfile() || 'default'
}


