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

// A registered agent source as the renderer sees it: token bytes never cross
// the IPC boundary (preview + set flag instead, like DesktopConnectionConfig).
export interface DesktopRegistryConnection {
  id: string
  kind: DesktopConnectionKind
  // Required, registry-unique device name ("Homelab", "Work laptop").
  label: string
  url?: string
  authMode?: 'oauth' | 'token'
  org?: string
  host?: string
  user?: string
  port?: number
  keyPath?: string
  remoteHermesPath?: string
  remoteProfile?: string
  tokenSet: boolean
  tokenPreview: null | string
  // Names of the stored extra gateway headers (Cloudflare Access etc.);
  // header VALUES are secrets and never cross the IPC boundary. Optional so
  // fixtures/older payloads without the field remain valid.
  headerNames?: string[]
  // Last-known stable backend identity (the /api/status `install_id`).
  // Present once a roster enumeration or connection test has seen it; two
  // connections sharing it are one physical backend registered under two
  // addresses (display-only "Same backend as …" hint in Settings).
  installId?: string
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

// ── 连接配置 / 测试 / 注册表（hermes `global.d.ts` 逐字片段，2026-11-29）──────
// 供「核心连接」设置页（hermes gateway-settings 移植）与连接注册表
// （connections-registry 移植）使用。字段语义注释保留上游原文。

export interface DesktopConnectionConfig {
  envOverride: boolean
  // The saved connection mode. 'cloud' is a Hermes Cloud connection: it carries
  // a remote-shaped block (remoteUrl = the selected agent's dashboardUrl,
  // remoteAuthMode 'oauth') but is remembered as cloud so settings reopens into
  // the cloud picker. Resolution treats cloud exactly as remote
  // (cloud-auto-discovery Q3/Q6).
  mode: 'local' | 'remote' | 'cloud' | 'ssh'
  // The profile this config describes, or null for the global/default
  // connection. Per-profile entries let a profile point at its own backend.
  profile: null | string
  remoteAuthMode: 'oauth' | 'token'
  remoteOauthConnected: boolean
  remoteTokenPreview: string | null
  remoteTokenSet: boolean
  // Whether OS-keychain-backed encryption (Electron safeStorage) is currently
  // available on this machine. When false, a persisted remote token can only be
  // stored as plain text on disk (with an explicit opt-in).
  secureTokenStorage: boolean
  // Whether the currently-persisted remote token is stored with encoding
  // 'plain' AND this machine cannot secure it (plain text on disk in
  // connection.json on a keyring-less machine). Stays false while keychain
  // encryption is opted out — plain text is the chosen mode there.
  remoteTokenPlainText: boolean
  remoteUrl: string
  // For a 'cloud' connection: the persisted Hermes Cloud org (slug or id) the
  // connected instance was discovered under, so Settings → Gateway can reopen
  // into that org. Empty string for remote/local.
  cloudOrg: string
  sshHost: string
  sshUser: string
  sshPort: number | null
  sshKeyPath: string
  sshRemoteHermesPath: string
  sshRemoteProfile: string
  // Per-profile scope only: the plugin that runs this profile's backend, or null.
  launcher?: null | { plugin: string }
}

export interface DesktopConnectionTestResult {
  baseUrl?: string
  ok?: boolean
  version?: string | null
  reachable?: boolean
  sshError?:
    | 'auth-failed'
    | 'hermes-not-found'
    | 'host-key-changed'
    | 'interactive-auth'
    | 'timeout'
    | 'unreachable'
    | 'unsupported-platform'
    | 'update-required'
    | 'unknown'
    | null
  error?: string | null
  host?: string
  remoteHermesPath?: string
  remoteHermesVersion?: string
  remotePlatform?: string
}

export interface DesktopSshResolveResult {
  hostname: string | null
  identityFile: string | null
  port: number | null
  user: string | null
}

export interface DesktopSshHostsResult {
  hosts: string[]
}

// ── v2 multi-connection registry（具名 agent source）────────────────────────

// A registered agent source as the renderer sees it: token bytes never cross
// the IPC boundary (preview + set flag instead, like DesktopConnectionConfig).
export interface DesktopRegistryConnection {
  id: string
  kind: DesktopConnectionKind
  // Required, registry-unique device name ("Homelab", "Work laptop").
  label: string
  url?: string
  authMode?: 'oauth' | 'token'
  org?: string
  host?: string
  user?: string
  port?: number
  keyPath?: string
  remoteHermesPath?: string
  remoteProfile?: string
  tokenSet: boolean
  tokenPreview: null | string
  // Names of the stored extra gateway headers (Cloudflare Access etc.);
  // header VALUES are secrets and never cross the IPC boundary.
  headerNames?: string[]
  // Last-known stable backend identity (the /api/status `install_id`).
  installId?: string
}

export interface DesktopConnectionsRegistry {
  version: number
  // id of the connection that owns the window/primary backend.
  primary: string
  // Preserve old installs by defaulting to the explicit primary; users may
  // instead resume the last successfully opened source.
  launchMode?: 'last-used' | 'primary'
  // Last source the Sessions workspace opened successfully. Optional for
  // compatibility with an older Electron main during a rolling app update.
  lastUsed?: string
  // Whether OS-keychain-backed encryption (Electron safeStorage) is available;
  // false drives the plain-text token opt-in on keyring-less Linux.
  secureTokenStorage: boolean
  connections: DesktopRegistryConnection[]
}

export interface DesktopRegistryConnectionInput {
  // Present for edits; omitted on create (the main process mints the id).
  id?: string
  kind: DesktopConnectionKind
  label: string
  url?: string
  authMode?: 'oauth' | 'token'
  // Plaintext token to store (encrypted at rest); omit to keep the saved one.
  token?: string
  allowPlainTextToken?: boolean
  // Extra gateway headers for remote/cloud entries (access proxies such as
  // Cloudflare Access). The map is authoritative when present: name → new
  // plaintext value (encrypted at rest), or null to keep the stored secret
  // for that name. Omit the field entirely to keep the saved set unchanged.
  headers?: Record<string, null | string>
  org?: string
  host?: string
  user?: string
  port?: null | number
  keyPath?: string
  remoteHermesPath?: string
  remoteProfile?: string
}

// ── hermes `global.d.ts` 类型逐字并入（2026-12-01，全量移植）───────────
// 镜像文件（lib/desktop-git、browser-saved-connections、store/updates 等）从
// 上游 `@/global` barrel 取这些型；宿主没有那个文件，对偶面就是本文件。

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

/** 上游 global.d.ts 的 DesktopAuthProvider（登录页 provider 行）。 */
export interface DesktopAuthProvider {
  name: string
  displayName: string
  supportsPassword?: boolean
}

/** 上游 `DesktopManagedUpdateReceipt`（托管 SSH 更新的回执；宿主暂未产出）。 */
export interface DesktopManagedUpdateReceipt {
  correlationId: string
  outcome: string
  startedAt?: string
  finishedAt?: string
  preSha?: string
  postSha?: string
  preVersion?: string
  postVersion?: string
  stopReason?: string
  followups?: Array<{ step: string; reason: string }>
  userAction?: { step: string; reason: string } | null
}

/** 上游 `DesktopManagedConnectionUpdateResult`（`connections.updateManaged` 的返回）。 */
export interface DesktopManagedConnectionUpdateResult {
  connectionId: string
  correlationId: string
  ok: boolean
  updateOk: boolean
  restoreOk: boolean
  outcome: 'failed' | 'partial' | 'refused' | 'updated'
  exitCode: number | null
  receipt: DesktopManagedUpdateReceipt | null
  scopes: Array<{ profile: string; restored: boolean; error?: string }>
  owed?: Array<{ step: string; reason: string }>
  error?: string
  message?: string
}
