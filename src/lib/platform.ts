/**
 * 平台判定（2026-10-23，为设置入口的两形态分叉而建）。
 *
 * ## 为什么不用 `@tauri-apps/plugin-os` 的 `platform()`
 *
 * 那个是**异步**的（`await platform()`），而调用点在同步的
 * `openSettingsOverlay()` 里；为了一个同步分叉去引一个新插件（还要加
 * capabilities 权限）不划算。
 *
 * 这里读 `navigator.userAgent`——判断"是不是移动端"这个粗粒度足够：
 *   · 只用于**选 UI 形态**（窗口 vs 浮层），不用于任何能力/权限判定；
 *   · 判错的后果 = 在平板上用了浮层（可接受），不是安全或数据问题。
 *
 * 精确的"能不能开多窗口"由 tauri 的 `supportsMultipleWindows()` 回答
 * （运行时探测，Android 12L+/iPad 才 true），本函数只用来**省掉桌面端那次
 * IPC 往返**。
 */

/** 是否移动端（Android / iOS / iPadOS）。桌面与浏览器直开都返回 false。 */
export function isMobilePlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  // Android：手机与平板都是 "Android"；iOS：iPhone/iPad/iPod。
  // iPadOS 13+ 默认伪装成 macOS 桌面 UA，靠触摸点数补判（同 tauri 官方
  // 文档里的常见做法）。
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true
  const touchPoints =
    typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0
  return /Macintosh/.test(ua) && touchPoints > 1
}

// ── hermes `lib/platform.ts` 全量并入（2026-12-01）──────────────────────
// 镜像图里的 sandboxed-frame / client-identity / initialGatewayProfile 等
// 消费这些函数；逐字移植（不是壳）。宿主桥 window.hermesDesktop 由
// lib/translucency-host.ts 安装；browser-host 判定在 Tauri 下恒 false。
// 宿主自有的 isMobilePlatform 保留在上面（上游没有这个函数）。
export const isMacPlatform = (): boolean =>
  typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '')

// Not `/win/i` — that matches the substring inside `darwin`, which is jsdom's
// default userAgent. Win32 / Windows NT are the real tokens.
export const isWindowsPlatform = (): boolean =>
  typeof navigator !== 'undefined' && /win32|windows/i.test(navigator.platform || navigator.userAgent || '')

export const isLinuxPlatform = (): boolean =>
  typeof navigator !== 'undefined' && /linux/i.test(navigator.platform || navigator.userAgent || '')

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

/**
 * The server served this page as the browser-hosted Desktop: a gated host
 * (cookie auth) or the Webapp surface (its session arrives by launch link).
 * The browser bridge installs on exactly this predicate. An injected session
 * token alone is not one: nothing serves this renderer that way, and the only
 * gateway route it could use is the Webapp's.
 */
export function hasBrowserHostBootstrap(): boolean {
  const win = window as Window & BrowserHostGlobals

  return win.__HERMES_AUTH_REQUIRED__ === true || win.__HERMES_UI_SURFACE__ === 'webapp'
}

/** Renderer host, independent of the OS or the gateway's connection mode. */
export function isBrowserHostedDesktop() {
  if (typeof document === 'undefined') {
    return false
  }

  // The bridge writes the marker once it installs. During static module
  // evaluation, use the browser bootstrap globals too; otherwise an OS check
  // can classify a browser page as native before the marker is written.
  return document.documentElement.dataset.hermesDesktopHost === 'browser' ||
    (!window.hermesDesktop && hasBrowserHostBootstrap())
}

/**
 * The profile the renderer's gateway route starts on, before boot adopts its primary. A browser
 * host's boot adopts the profile its server runs as, and requests that name the tab's profile can
 * go out before that: on `default` they would name a profile a gateway launched as another one may
 * not serve, and it refuses them (`profile_mismatch`). Native Desktop starts on `default`.
 */
export function initialGatewayProfile(): string {
  return isBrowserHostedDesktop() ? browserLaunchProfileOrDefault() : 'default'
}
