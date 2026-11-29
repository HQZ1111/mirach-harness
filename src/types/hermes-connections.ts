/**
 * 远程连接设置的宿主类型（hermes `apps/desktop/src/global.d.ts` +
 * `src/store/notifications.ts` 的**逐字复制**片段）。
 *
 * 为什么单独成文件：hermes 里这些挂在 `@/global`（77 KB 的 window.hermesDesktop
 * 环境声明）与 `@/store/notifications`（436 行通知 store）。宿主没有那两个模块，
 * 而安装浮层的「连接已有 Mirach」表单只用到这几个类型 —— 单列出来，避免为了
 * 几个类型去造整个 global.d.ts / 通知 store。
 */

export type DesktopConnectionKind = 'cloud' | 'local' | 'remote' | 'ssh'

export interface DesktopConnectionConfigInput {
  mode: 'local' | 'remote' | 'cloud' | 'ssh'
  // When set, the save/apply/test targets this profile's per-profile remote
  // override instead of the global connection.
  profile?: null | string
  remoteAuthMode?: 'oauth' | 'token'
  remoteToken?: string
  // When true and secure (OS-keychain) storage is unavailable, persist the
  // remote token as plain text on disk instead of failing. Requires an explicit
  // user opt-in from the renderer.
  allowPlainTextToken?: boolean
  remoteUrl?: string
  // For a 'cloud' connection: the selected Hermes Cloud org (slug or id) to
  // persist so Settings can reopen into it. Ignored for remote/local modes.
  cloudOrg?: string
  cloudName?: string
  sshHost?: string
  sshUser?: string
  sshPort?: number | null
  sshKeyPath?: string
  sshRemoteHermesPath?: string
  sshRemoteProfile?: string
  // For a URL-remote/cloud per-profile override: the profile name on the remote
  // host when it differs from this Desktop routing label.
  remoteProfile?: string
}

export interface DesktopAuthProvider {
  name: string
  displayName: string
  // True when this provider authenticates with a username + password
  // (the gateway's /login page renders a credential form) rather than an
  // OAuth redirect. The session/cookie/ws-ticket machinery is identical;
  // only the login-page form and the desktop's button copy differ.
  supportsPassword?: boolean
}

export interface DesktopConnectionProbeResult {
  baseUrl: string
  reachable: boolean
  authMode: 'oauth' | 'token' | 'unknown'
  providers: DesktopAuthProvider[]
  version: string | null
  error: string | null
}

export interface DesktopOauthLoginOptions {
  /**
   * Registry-draft identity for a sign-in that runs before the draft is
   * saved. The main process derives the login window's cookie partition from
   * the settled connection id; without it an unsaved draft's session lands in
   * the legacy shared jar the saved connection never reads.
   */
  connectionId?: null | string
  /** Draft label — used to mint the id when `connectionId` is absent. */
  label?: string
  /**
   * Draft entry kind — the kind the save will persist. Together with
   * `authMode` it gates the pre-save cookie jar: only a cookie-auth remote
   * draft gets its own jar; cloud and token drafts sign in on the legacy
   * shared jar, which is what they read after the save.
   */
  kind?: DesktopConnectionKind
  /** Draft auth mode ('oauth' | 'token') the save will persist. */
  authMode?: 'oauth' | 'token'
}

export interface DesktopOauthLoginResult {
  ok: boolean
  baseUrl: string
  connected: boolean
  error?: string
  /**
   * The connection id the session was written for. A pre-save sign-in should
   * pin this into the draft so the later save reuses the same id (and jar).
   */
  connectionId?: string
}

export interface DesktopOauthLogoutResult {
  ok: boolean
  error?: string
}

// ── 通知（`store/notifications.ts` 的类型片段）──────────────────────────────

export type NotificationKind = 'error' | 'warning' | 'info' | 'success'

export interface NotificationAction {
  label: string
  onClick: () => void
}

export type NotificationPlacement = 'default' | 'bottom-right'

export interface NotificationInput {
  id?: string
  kind?: NotificationKind
  icon?: string
  accentColor?: string
  meta?: string
  title?: string
  message: string
  detail?: string
  action?: NotificationAction
  secondaryAction?: NotificationAction
  onDismiss?: () => void
  durationMs?: number
  placement?: NotificationPlacement
  persistent?: boolean
}
