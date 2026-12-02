import type { TranslucencyState, GatewayWsUrlResult } from '@/shared'
import type { PetOverlayBounds, PetOverlayControl, PetOverlayOpenRequest, PetOverlayStatePayload } from '@/hermes-mirror/store/pet-overlay'
import type { ScreenshotApi } from './screenshot-api'
import type { WakeIndicatorState } from '@/hermes-mirror/lib/wake-indicator'
import type { ChallengeOutcome, DesktopActiveProfile, DesktopAgentRoster, DesktopAuthProvider, DesktopBootProgress, DesktopProfileBackendConfirm, DesktopProfileBackendInput, DesktopProfileBackendTarget, HermesTerminalExit, HermesTerminalState, HermesWindowState, UpdateHoldWire, WindowSizeMode, DesktopCloudAgentSignInResult, DesktopCloudDiscoverResult, DesktopConnectionKind, DesktopPluginProfileRoute, DesktopProfileRoute, DesktopUpdateApplyOptions, DesktopUpdateApplyResult, DesktopUpdateCommit, DesktopUpdateDirtyStrategy, DesktopUpdateProgress, DesktopUpdateStatus, DesktopVersionInfo, HermesGitBaseBranch, HermesGitBranch, HermesGitWorktree, HermesNotification, HermesPluginFilesResult, HermesPluginFolderGrant, HermesPreviewTarget, HermesReadFileErrorResult, HermesReadFileTextResult, HermesRepoPullRequests, HermesRepoStatus, HermesReviewList, HermesReviewScope, HermesReviewShipInfo, HermesSelectPathsOptions, HermesStagedUpload, HermesTitleBarTheme, RuntimeSource, UpdateRunReport, UpdaterMechanismClient } from '@/hermes-mirror/global'
/**
 * `@/global` shim — the desktop types the capabilities tree imports.
 *
 * Upstream's `src/global.d.ts` is a 77 KB declaration of the whole Electron
 * preload bridge (`window.hermesDesktop`) plus 60+ payload types, importing from
 * `../electron/*` — the main-process source, which the host does not have and
 * must not copy (that tree is Electron; this host is Tauri/wry).
 *
 * The capabilities page touches the bridge in two ways:
 *   1. two types (`DesktopRosterAgent`, `HermesConnection`), declared below with
 *      upstream's field lists;
 *   2. a handful of methods, always through optional chaining
 *      (`window.hermesDesktop?.revealPath?.(…)`), because every call site must
 *      already tolerate an older Electron main. Those are declared optional with
 *      the same signatures; where the member is absent at runtime the call is a
 *      no-op, and the methods the page can use are installed by `bridge.ts`.
 */

/** Upstream's skin payload type (`apps/shared/src/skin.ts`), imported so
 *  `localSkin` keeps upstream's exact shape instead of an unknown-ish stand-in. */
import type { HermesSkin } from '@hermes/shared/skin'
import type {
  DesktopConnectionConfig,
  DesktopConnectionConfigInput,
  DesktopConnectionProbeResult,
  DesktopConnectionTestResult,
  DesktopConnectionsRegistry,
  DesktopOauthLoginOptions,
  DesktopOauthLoginResult,
  DesktopOauthLogoutResult,
  DesktopManagedConnectionUpdateResult,
  DesktopRegistryConnectionInput,
  DesktopSshHostsResult,
  DesktopSshResolveResult
} from '@/types/hermes-connections'
import type { DesktopBootstrapEvent, DesktopBootstrapState } from '@/types/hermes-bootstrap'

/** One agent in the union roster: a profile on a registered source, with the
 *  pre-computed @name-device handle for duplicate profile names. */
export interface DesktopRosterAgent {
  connectionId: string
  connectionKind: string
  connectionLabel: string
  profile: string
  targetProfile?: string
  handle: string
}

/** Upstream `electron/machine-profile.ts::MachineProfile` — the facts the first-run
 *  guide and the locale probe read. Declared with upstream's exact fields; the
 *  host installs NO `getMachineProfile` member (there is no machine-profile IPC),
 *  so every call site takes its documented "unknown" path. */
export interface DesktopMachineProfile {
  ageDays: number | null
  arch: string
  locale: string
  platform: string
  release: string
  username: string
}

/** Upstream `global.d.ts::DesktopCloudStatus` — the portal the desktop talks to.
 *  The host has no cloud/portal (no subscription), so `cloud` is not installed;
 *  the type exists because `connectors/data/portal.ts` reads it off the member. */
export interface DesktopCloudStatus {
  portalBaseUrl: string
  signedIn: boolean
}

/** Upstream `global.d.ts::HermesReadDirEntry` / `HermesReadDirResult`. */
export interface HermesReadDirEntry {
  name: string
  path: string
  isDirectory: boolean
}

export interface HermesReadDirResult {
  entries: HermesReadDirEntry[]
  error?: string
}

/** The renderer's resolved backend descriptor. The host has exactly one backend
 *  (the pi engine); the remote fields are declared because copied shim modules
 *  read them when describing a backend. */
export interface HermesConnection {
  baseUrl: string
  customWindowControls?: boolean
  darwinMajor?: number
  isFullscreen: boolean
  isMaximized?: boolean
  // The live, RESOLVED connection mode. Only ever 'local' or 'remote' — a
  // 'cloud' saved-config entry resolves to a 'remote' connection under the hood
  // (cloud-auto-discovery Q3/Q6), so this never carries 'cloud'.
  mode?: 'local' | 'remote'
  // 'native': this machine's gateway; no static token, per-call private grants.
  authMode?: 'native' | 'oauth' | 'token'
  remoteHost?: string
  remoteIdentity?: string
  remoteKind?: 'cloud' | 'ssh' | 'url'
  remoteHermesVersion?: string
  nativeOverlayWidth: number
  source?: 'env' | 'local' | 'settings'
  token: string
  wsUrl: string
  logs: string[]
  // Set for pool (non-primary) backends so the renderer knows which profile a
  // connection belongs to.
  profile?: string
  // The registry connection this descriptor resolves to. Registry-scoped
  // secondaries carry it directly; legacy primary remotes preserve it from
  // their selected stored route before dialing.
  connectionId?: string
  // A desktop plugin runs this profile's backend on this computer
  // (host.setProfileBackend). It lists this host's profiles, not its own.
  launcher?: { plugin: string }
  // True only when getConnectionFor explicitly resolved a v2 registry route.
  // An inferred connectionId identifies the visible source but its v1 profile
  // name may still be a client-side routing alias rather than a backend profile.
  registryScoped?: boolean
  // True only when `profile` is a request scope on the shared primary backend.
  // A pooled backend also carries `profile`, so presence alone cannot identify
  // the shared-primary routing case.
  sharedPrimary?: boolean
  // True when `profile` is a request scope on a SHARED registry remote/cloud
  // backend (one host, many profiles) — the registry analogue of sharedPrimary.
  sharedRemote?: boolean
  windowButtonPosition: { x: number; y: number } | null
}

/** A REST-shaped request. Upstream the Electron main proxies it to the hermes
 *  backend; `bridge.ts` routes the routes pi can serve and rejects the rest. */
export interface HermesApiRequest {
  path: string
  method?: string
  body?: unknown
  // Single-file multipart upload (FastAPI UploadFile endpoints). Mutually
  // exclusive with `body`; bytes transfer over IPC as a structured-clone
  // ArrayBuffer. Token-mode backends only.
  upload?: { filename: string; contentType?: string; bytes: ArrayBuffer }
  timeoutMs?: number
  // Route this REST call to a specific profile's backend. Omit for the primary
  // (window) backend. Read-only cross-profile data is served by the primary, so
  // this is only needed for profile-scoped live/settings calls.
  profile?: string | null
  // Route this REST call to a specific REGISTERED gateway connection (v2
  // registry). Data owned by a remote gateway — cron jobs and their run
  // sessions — lives in that host's state.db, so requests for it must resolve
  // through the owning connection, not the local profile pool. Omit / '' to
  // keep the legacy profile-routed path; explicit 'local' forces this device.
  connectionId?: string | null
  // Passive background read that must never cold-start a pooled backend (#103375).
  // When true and the target profile has no warm pool entry, the main process
  // fails fast without spawning a child or consuming a pool slot, so background
  // tile reconciles cannot starve interactive opens.
  passive?: boolean
  // An interactive Settings scope selection may cold-start a profile backend.
  // Keep that intent separate from passive hydration so the pool can reserve a
  // slot for the user's visible request.
  priority?: 'foreground'
}

/** Bridge members the mirrored tree touches. `api` is required — `bridge.ts`
 *  installs it before the capabilities page mounts. The rest are optional:
 *  absence is a real state (this host does not implement the Electron main), and
 *  every copied call site guards with `?.`. */
export interface HermesDesktopBridge {
  api: <T>(request: HermesApiRequest) => Promise<T>
  /**
   * 首次安装（bootstrap）事件面 —— 应用内安装浮层（hermes
   * `desktop-install-overlay` 逐字移植）读的成员。
   *
   * 宿主目前只有 dev 假桥实现它们（`lib/install-overlay-dev.ts`，`?install=`
   * 时安装）；真实 IPC（读 `.mirach-setup.json` / 跑 seed_home stage）是下一步。
   * 浮层对缺失成员是静默不渲染的（上游同样如此）。
   */
  getBootstrapState?: () => Promise<DesktopBootstrapState>
  onBootstrapEvent?: (cb: (ev: DesktopBootstrapEvent) => void) => (() => void) | undefined
  continueBootstrapLocal?: () => Promise<{ ok: boolean }>
  cancelBootstrap?: () => Promise<{ ok: boolean; cancelled: boolean }>
  resetBootstrap?: () => Promise<{ ok: boolean }>
  repairBootstrap?: () => Promise<{ ok: boolean; bundled?: boolean; error?: string }>
  /**
   * 远程连接设置（hermes 同名桥成员）——安装浮层「连接已有 Mirach」表单与
   * 设置页「网关连接」共用。宿主实现见 `bridge.ts`（probe/test →
   * `pi_connections_probe`，SSH draft 无 id 不可直接探测 → 如实抛错引导先保存；
   * apply → `pi_connections_save` + 设为主要；OAuth 如实抛错——pi 网关是
   * token 鉴权）。
   *
   * `testConnectionConfig` 的返回形状按上游 `global.d.ts` 是
   * `DesktopConnectionTestResult`（可选带 sshError / 远端平台等分类字段），
   * 不是 probe 形状——宿主桥只填其中 reachable/baseUrl/version/error。
   */
  probeConnectionConfig: (url: string) => Promise<DesktopConnectionProbeResult>
  testConnectionConfig: (payload: DesktopConnectionConfigInput) => Promise<DesktopConnectionTestResult>
  applyConnectionConfig: (payload: DesktopConnectionConfigInput) => Promise<{ ok: boolean; connectionId?: string }>
  oauthLoginConnectionConfig: (
    url: string,
    options?: DesktopOauthLoginOptions
  ) => Promise<DesktopOauthLoginResult>
  oauthLogoutConnectionConfig: (url: string) => Promise<DesktopOauthLogoutResult>
  /** 单连接配置读取/保存（「核心连接」页；宿主 = 注册表 primary 的投影）。 */
  getConnectionConfig?: (profile?: null | string) => Promise<DesktopConnectionConfig>
  saveConnectionConfig?: (payload: DesktopConnectionConfigInput) => Promise<DesktopConnectionConfig>
  /** SSH 建议与解析：宿主暂未解析 ~/.ssh/config，返回空表（UI 自动回落手填）。 */
  sshConfigHosts?: () => Promise<DesktopSshHostsResult>
  sshResolveHost?: (host: string) => Promise<DesktopSshResolveResult>
  /**
   * 连接注册表（宿主对应 `pi_connections_*`）。
   *
   * `id` 是 bots 用来判断「成员所属连接是否已被删除」的键（见 `plugin.tsx:330`
   * 的 `annotateOrphanedGroupChatMembers`）。`onChanged` 是注册表生命周期推送
   * （`reason: 'removed'` 时 bots 会清扫孤儿成员）。
   *
   * 宿主 `onChanged` 实现见 `bridge.ts`（订阅 `mirach:connections-changed` 事件）。
   */
  connections?: {
    list: () => Promise<DesktopConnectionsRegistry>
    /** 保存（新增/编辑）→ 返回整份注册表。宿主实现：`pi_connections_save`。 */
    save: (payload: DesktopRegistryConnectionInput) => Promise<{ registry: DesktopConnectionsRegistry }>
    remove: (id: string) => Promise<{ registry: DesktopConnectionsRegistry }>
    setPrimary: (id: string) => Promise<{ registry: DesktopConnectionsRegistry }>
    /** 上游：记录某连接的"最后使用"档案（启动模式 last-used 用）。宿主消费方
     *  = 镜像 store/connections；宿主 Rust 侧暂无对应写口，运行时缺席。 */
    setLastUsed?: (id: string) => Promise<{ ok: boolean; registry: DesktopConnectionsRegistry }>
    test: (id: string) => Promise<DesktopConnectionTestResult>
    /** 启动模式 / 舰队更新：宿主无对应 IPC，不实现（上游调用点皆为可选）。 */
    setLaunchMode?: (mode: 'last-used' | 'primary') => Promise<{ registry: DesktopConnectionsRegistry }>
    updateAll?: (options?: { excludeIds?: string[] }) => Promise<{
      results: { detail?: string; error?: string; label: string; ok: boolean; reason?: string; skipped?: boolean }[]
    }>
    /** 上游：Electron 主进程的事务式 SSH 托管更新（排空 → 更新 → 恢复
     *  profile，回执关联一次运行）。宿主尚未接该引擎，调用点 feature-detect
     *  （managed-updates store 的 supported() 即据此判 false）。 */
    updateManaged?: (id: string) => Promise<DesktopManagedConnectionUpdateResult>
    onChanged?: (handler: (payload: { connectionId?: string; reason?: string }) => void) => () => void
  }
  desktopPluginsRoot?: () => Promise<string>
  getAgentRoster?: () => Promise<DesktopAgentRoster>
  getConnection: (profile?: null | string) => Promise<HermesConnection>
  getConnectionFor?: (payload: { connectionId?: null | string; profile?: null | string }) => Promise<HermesConnection>
  cloud?: {
    status: () => Promise<DesktopCloudStatus>
    login: () => Promise<DesktopCloudStatus & { ok: boolean }>
    logout: () => Promise<DesktopCloudStatus & { ok: boolean }>
    discover: (org?: string) => Promise<DesktopCloudDiscoverResult>
    agentSignIn: (dashboardUrl: string) => Promise<DesktopCloudAgentSignInResult>
  }
  fetchLinkTitle?: (url: string) => Promise<string>
  getMachineProfile?: () => Promise<DesktopMachineProfile>
  glassSupported?: () => boolean
  localSkin?: { profile: string; skin: HermesSkin } | null
  logLine?: (line: string) => void
  mcpOauth?: {
    cancel: (id: string) => Promise<boolean>
    listen: () => Promise<{ id: string; redirectUri: string }>
    start: (payload: Record<string, unknown>) => Promise<unknown>
    wait: (id: string, timeoutMs?: number) => Promise<{ code: null | string; error: null | string; iss: null | string; state: null | string }>
  }
  openBrowserWindow?: (tabId: string) => Promise<{ ok: boolean; error?: string }>
  openSessionInTerminal?: (
    sessionId: string,
    opts?: { cwd?: string; profile?: string }
  ) => Promise<{ ok: boolean; error?: string }>
  openSessionWindow?: (
    sessionId: string,
    opts?: { connectionId?: null | string; profile?: null | string; watch?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>
  openWindow?: (options?: DesktopProfileRoute) => Promise<{ ok: boolean; error?: string }>
  resolveFavicon?: (url: string) => Promise<string>
  revealLogs?: () => Promise<{ ok: boolean; path: string; error?: string }>
  saveImageFromUrl?: (url: string, name?: string) => Promise<{ error?: string; ok: boolean }>
  setNativeTheme?: (theme: 'dark' | 'light' | 'system') => void
  setTitleBarTheme?: (payload: HermesTitleBarTheme) => void
  setTranslucency?: (payload: TranslucencyState) => void
  settings?: {
    getDefaultProjectDir: () => Promise<{ defaultLabel: string; dir: null | string; resolvedCwd: string }>
    pickDefaultProjectDir: () => Promise<{ canceled: boolean; dir: null | string }>
    setDefaultProjectDir: (dir: null | string) => Promise<{ dir: null | string }>
  }
  stopPreviewFileWatch?: (id: string) => Promise<boolean>
  translucencySupported?: () => boolean
  updates?: {
    check: (opts?: { force?: boolean }) => Promise<DesktopUpdateStatus>
    apply: (opts?: DesktopUpdateApplyOptions) => Promise<DesktopUpdateApplyResult>
    /** Persist this source install's update channel and return the fresh check. */
    setChannel?: (name: 'main' | 'stable') => Promise<DesktopUpdateStatus>
    onProgress: (callback: (payload: DesktopUpdateProgress) => void) => () => void
    /** Claim the pending packaged self-update run (null when none or already claimed). */
    takePendingRun?: () => Promise<UpdateRunReport | null>
    /** `sent` deletes the claimed record; false keeps it for the next attach. */
    ackPendingRun?: (sent: boolean) => Promise<void>
    onPendingRun?: (callback: () => void) => () => void
  }
  writeClipboard: (text: string) => Promise<boolean>
  openDir?: (path: string) => Promise<{ error?: string; ok: boolean }>
  openExternal: (url: string) => Promise<void>
  reconcileDesktopPlugins?: () => Promise<string[]>
  /** 本地 <rpi home>/logs 目录（错误卡「打开日志」用）。运行时缺席：宿主日志面在引擎侧。 */
  /** 弹出生动的宠物浮窗（上游主进程 IPC）：宿主无独立宠物窗口，运行时不实现。 */
  petOverlay?: {
    open: (request: PetOverlayOpenRequest) => Promise<{ ok: boolean; bounds?: PetOverlayBounds }>
    close: () => Promise<{ ok: boolean }>
    setBounds: (bounds: PetOverlayBounds) => void
    setIgnoreMouse: (ignore: boolean) => void
    setFocusable: (focusable: boolean) => void
    pushState: (payload: PetOverlayStatePayload) => void
    control: (payload: PetOverlayControl) => void
    onState: (callback: (payload: PetOverlayStatePayload) => void) => () => void
    onControl: (callback: (payload: PetOverlayControl) => void) => () => void
  }
  /** 聊天首启引导（上游 chatOnboarding IPC）：宿主直接进聊天，运行时缺席。 */
  chatOnboarding?: {
    size: (mode: WindowSizeMode) => void
  }
  /** 连接应用事件（跨窗口通知）：宿主无该广播面，运行时缺席。 */
  onConnectionApplied?: (callback: (detail?: { profile?: string }) => void) => () => void
  /** 系统电源恢复事件（终端断线重连用）：宿主监听面未建，运行时缺席。 */
  onPowerResume?: (callback: () => void) => () => void
  /** 麦克风权限请求（上游 Electron 主进程）：宿主 = WebView2 getUserMedia 真请求。 */
  requestMicrophoneAccess: () => Promise<boolean>
  /** 嵌入内容的宿主 origin（YouTube 等）：宿主无不透明嵌入面，运行时缺席。 */
  getEmbedHostOrigin?: () => Promise<string>
  /** 「另存为」文本文件（上游主进程 dialog）。宿主暂未接，调用点 feature-detect。 */
  saveTextFileAs?: (request: {
    content: string
    defaultPath?: string
    filters?: Array<{ extensions: string[]; name: string }>
    title?: string
  }) => Promise<{ canceled?: boolean; path?: string; saved: boolean }>
  /** 本地后端探测（上游主进程）：宿主引擎常驻，返回 bootstrapNeeded:false。 */
  probeLocalBackend?: () => Promise<{ bootstrapNeeded: boolean }>
  /** 首次安装假设（上游 preload 布尔）：宿主恒 false（正常启动）。 */
  assumeFreshInstall?: boolean
  /** 连接重新校验（上游主进程）：宿主无重建路径，运行时缺席。 */
  revalidateConnection?: () => Promise<{ ok: boolean; rebuilt: boolean }>
  /** 环境提示（ambient cue）认领：宿主无该提示面，运行时缺席。 */
  claimAmbientCue?: (key: string) => Promise<boolean>
  /** 窗口状态变化（聚焦/最小化，上游主进程广播）：宿主监听面未建，运行时缺席。 */
  onWindowStateChanged?: (callback: (payload: HermesWindowState) => void) => () => void
  /** 唤醒指示器（上游主进程）：宿主无该徽标，运行时缺席。 */
  wakeIndicator?: {
    getState: () => Promise<WakeIndicatorState>
    setState: (state: WakeIndicatorState) => void
    onState: (callback: (state: WakeIndicatorState) => void) => () => void
  }
  /** macOS 原生截图手势（上游主进程 IPC）：宿主无该手势，运行时缺席。 */
  screenshot?: ScreenshotApi
  /** 终端 PTY 桥（上游主进程 node-pty）。宿主终端走自身 Rust PTY，此成员不实现。 */
  terminal?: {
    attach: (id: string) => Promise<boolean>
    cwd: (id: string) => Promise<string | null>
    dispose: (id: string) => Promise<boolean>
    detach?: (id: string) => Promise<boolean>
    closeSaved?: (restoreKey: string) => Promise<boolean>
    onState?: (id: string, callback: (state: HermesTerminalState) => void) => () => void
    onData: (id: string, callback: (payload: string, options?: { replay: boolean }) => void) => () => void
    onExit: (id: string, callback: (payload: HermesTerminalExit) => void) => () => void
    resize: (id: string, size: { cols: number; rows: number }) => Promise<boolean>
    start: (options?: {
      cols?: number
      connectionId?: null | string
      cwd?: string
      profile?: string
      rows?: number
      restoreKey?: string
      resumeOnly?: boolean
    }) => Promise<{ ok: boolean; id?: string; error?: string }>
    write: (id: string, data: string) => Promise<boolean>
  }
  /** Plugin SDK host.setProfileBackend / clearProfileBackend（主进程原生确认）。 */
  setProfileBackend?: (payload: DesktopProfileBackendInput) => Promise<{ applied: boolean }>
  confirmSetProfileBackend?: (payload: DesktopProfileBackendTarget) => Promise<DesktopProfileBackendConfirm>
  clearProfileBackend?: (payload: DesktopProfileBackendTarget & { grant?: string }) => Promise<{ applied: boolean }>
  confirmClearProfileBackend?: (payload: DesktopProfileBackendTarget) => Promise<DesktopProfileBackendConfirm>

  logsRoot?: (profile?: string) => Promise<string>
  removeDesktopPlugin?: (id: string) => Promise<{ error?: string; ok: boolean }>
  revealPath?: (path: string) => Promise<boolean>
  sanitizeWorkspaceCwd?: (cwd?: null | string) => Promise<{ cwd: string; sanitized: boolean }>

  // ── Members the copied shim modules reference ────────────────────────────
  // Upstream these are Electron-main IPC (fs/git/terminal). pi exposes its own
  // IPC surface, so these stay UNTYPED-IMPLEMENTED here: declared as unknown
  // payloads with the signatures the copied modules call, and left undefined at
  // runtime (every copied call site guards with `?.` — absence is the honest
  // "this host does not implement it"). Wiring them to real pi IPC is per-feature
  // work, done where a feature actually lands.
  freeTierChallenge?: {
    run: (request: {
      url: string
      required: boolean
      expiresIn?: number
      attempt?: number
    }) => Promise<ChallengeOutcome>
  }
  getRecentLogs?: () => Promise<{ lines: string[]; path: string }>
  git?: HermesDesktopGit
  gitRoot?: (path: string) => Promise<null | string>
  readDir: (path: string) => Promise<HermesReadDirResult>
  readFileDataUrl?: (filePath: string) => Promise<string | HermesReadFileErrorResult>
  readFileDataUrlForAttach?: (filePath: string) => Promise<string | HermesReadFileErrorResult>
  readFileText?: (filePath: string) => Promise<HermesReadFileTextResult | HermesReadFileErrorResult>
  renamePath?: (path: string, newName: string) => Promise<{ path: string }>
  reportRendererError?: (report: { boundary: string; componentStack: string; label: string; message: string }) => void
  saveGatewayFile?: (payload: {
    connectionId?: null | string
    /** A route that serves this file from the host that wrote it (an allow-listed
     *  `/api/ops/...` download), read instead of the workspace's `/api/fs/download`. */
    downloadPath?: string
    path: string
    profile?: null | string
    sessionId?: string
    suggestedName?: string
  }) => Promise<{
    canceled?: boolean
    path?: string
    saved: boolean
  }>
  selectPaths?: (options?: HermesSelectPathsOptions) => Promise<string[]>
  trashPath?: (path: string) => Promise<boolean>
  windowRelay?: {
    send: (payload: unknown) => void
    onMessage: (callback: (payload: unknown) => void) => () => void
  }
  writeTextFile?: (path: string, content: string) => Promise<{ path: string }>

  // ── 2026-12-01 桥面补齐：宿主**真实现**（见 bridge.ts 同名成员）──────────
  /** 上游 electron/feature-flags.ts 判"本平台是否带本地模型运行时"；宿主没有
   *  hermes 的本地模型栈（引擎走云端 provider）→ false 是事实。 */
  localModelsEnabled?: boolean
  /** 是否在用电池：上游主进程读 powerMonitor，宿主用渲染进程 Battery Status
   *  API（WebView2 = Chromium）取同一事实；API 不可用抛错，不假装"否"。 */
  getOnBattery?: () => Promise<boolean>
  onBatteryChanged?: (callback: (onBattery: boolean) => void) => () => void
  /** 系统/应用内通知（上游主进程 `hermes:notify` → Electron `Notification`；
   *  返回"是否已展示"）。宿主真实现 = 通知 store（应用内 toast + 权限允许时
   *  系统通知），kind 词表经 bridge 映射到宿主四档。 */
  notify: (payload: HermesNotification) => Promise<boolean>
  notifySupported?: () => Promise<boolean>
  /** 群聊发送日志：上游主进程原子读改写（多窗口排序的唯一串行点）。宿主对偶 =
   *  Rust `pi_journal.rs`（进程级 Mutex + 临时文件 rename），语义一致。 */
  preparedSubmissions?: {
    read: () => Promise<string>
    update: (key: string, entry: null | string) => Promise<void>
    compareAndSet?: (
      key: string,
      expected: null | string,
      entry: null | string
    ) => Promise<{ applied: boolean; current: null | string }>
  }
  // ── 2026-12-01 批量补声明：镜像调用但宿主未实现的成员 ──────────────────
  // 类型逐字取自上游 global.d.ts；运行时**留 undefined**（本文件既有约定：
  // 调用点全部 `?.` feature-detect，absence 是诚实的"本宿主不实现它"）。
  // 有活体面真正用到时按 AGENTS 的配方做真实现（并移出本段）。
  desktopMetrics?: {
    /** Mirror this window's focused profile and its opt-in; false deletes that profile's pending crashes. */
    setEnabled?: (on: boolean, profile: string) => Promise<void>
    /** Claim this window's profile's pending renderer-crash reasons (null when off, none, or claimed). */
    takeRendererCrashes?: () => Promise<{ reasons: Array<'crash' | 'killed' | 'oom' | 'other'> } | null>
    /** `sent` drops the claimed reasons; false keeps them for the next attach. */
    ackRendererCrashes?: (sent: boolean) => Promise<void>
  }
  dropPreviewSigninsForProfile?: (request: { profile: string }) => Promise<{ ok: boolean }>
  getGatewayFileStreamUrl?: (payload: {
    connectionId?: null | string
    path: string
    profile?: null | string
    /** The chat the clip belongs to: its `/workspace` is that session's sandbox. */
    sessionId?: string
  }) => Promise<string>
  getPathForFile?: (file: File) => string
  getPluginWsUrl?: (payload: {
    connectionId?: null | string
    path: string
    pluginId: string
    profile?: null | string
  }) => Promise<null | string | { refused: 'permission' }>
  getProfileRoutes?: (profiles: string[]) => Promise<DesktopPluginProfileRoute[]>
  getStagedFileDisplayName?: (path: string) => string | undefined
  getStagedFileForAttach?: (path: string) => HermesStagedUpload | undefined
  getVersion?: (scope?: { connectionId?: string; profile?: string }) => Promise<DesktopVersionInfo>
  hud?: {
    nativeDrag: boolean
    windowing?: {
      clientPlacement: boolean
      controlDrag: boolean
      nativeDrag: boolean
      solid: boolean
      workspaceTransfer: boolean
    }
    open: (request?: { sessionId?: null | string; profile?: null | string }) => Promise<{ ok: boolean }>
    close: () => Promise<{ ok: boolean }>
    setIgnoreMouse: (ignore: boolean) => void
    beginMove: () => void
    endMove: () => void
    moveBy: (delta: { width: number; height: number }) => void
    setWorkspaceTransfer?: (transferring: boolean) => void
    setBounds: (bounds: { x: number; y: number; width: number; height: number }) => void
    resetLayout: () => Promise<{ ok: boolean }>
    setFrost: (showing: boolean) => Promise<{ ok: boolean }>
    setSession: (sessionId: null | string) => void
    onGoto: (callback: (sessionId: string) => void) => () => void
    onChanged: (callback: (state: { open: boolean; sessionId: null | string }) => void) => () => void
    onCursor: (callback: (point: { x: number; y: number } | null) => void) => () => void
    onGameOverlay: (callback: (state: { active: boolean; app: string }) => void) => () => void
  }
  migratePreviewSigninsForProfile?: (request: { oldProfile: string; newProfile: string }) => Promise<{ ok: boolean }>
  normalizePreviewTarget?: (target: string, baseDir?: string) => Promise<HermesPreviewTarget | null>
  pluginFiles?: {
    request: (
      pluginId: string,
      labels: { buttonLabel: string; title: string }
    ) => Promise<HermesPluginFilesResult<{ folder: HermesPluginFolderGrant | null }>>
    grants: (pluginId: string) => Promise<HermesPluginFolderGrant[]>
    revoke: (pluginId: string, folderId?: string) => Promise<{ ok: true; removed: number }>
    op: (pluginId: string, request: Record<string, unknown>) => Promise<HermesPluginFilesResult>
    /** A grant was added or revoked in any window; returns an unsubscribe. */
    onChanged?: (callback: (change: { pluginId: string }) => void) => () => void
  }
  refreshServedProfile?: (profile: string) => Promise<void>
  saveClipboardImage?: () => Promise<string>
  saveImageBuffer?: (data: ArrayBuffer | Uint8Array, ext: string, name?: string) => Promise<string>
  savePastedText?: (text: string) => Promise<string>
  stageFileForAttach?: (file: File) => Promise<string>

  // ── 2026-12-01 补声明（第二批：命名空间/网关 ws 类）──────────────────
  selectSavePath?: (options?: {
    defaultPath?: string
    filters?: Array<{ extensions: string[]; name: string }>
    title?: string
  }) => Promise<null | string>
  getGatewayWsUrl?: (profile?: null | string, options?: { signal?: AbortSignal }) => Promise<GatewayWsUrlResult>
  getGatewayWsUrlFor?: (
    payload: {
      connectionId?: null | string
      profile?: null | string
    },
    options?: { signal?: AbortSignal }
  ) => Promise<GatewayWsUrlResult>
  openPreviewInBrowser?: (url: string) => Promise<void>
  getAudioWsUrl?: (payload: {
    connectionId?: null | string
    path: '/api/audio/speak-stream' | '/api/audio/transcribe-stream'
    profile?: null | string
  }) => Promise<string>
  /** 上游 global.d.ts 的默认档案 IPC 块（宿主无此面：运行时成员缺席，
   *  调用点全部 `?.` feature-detect——default-profile.ts / connections.ts /
   *  profile.ts 的镜像消费方按"本宿主不实现"走诚实分支）。 */
  profile?: {
    getDefault: () => Promise<DesktopProfileRoute | null>
    setDefault: (route: DesktopProfileRoute) => Promise<DesktopProfileRoute>
    onDefaultChanged: (callback: (route: DesktopProfileRoute | null) => void) => () => void
    get: () => Promise<DesktopActiveProfile>
    // Remembers last use without interrupting a live workspace switch or
    // replacing an explicit default route.
    remember: (name: string | null) => Promise<DesktopActiveProfile>
    // Main keeps each connection's last-used profile so it boots a remote primary on it:
    // one-time import of this window's earlier record, then one change at a time.
    importConnections?: (record: Record<string, string>) => Promise<void>
    rememberConnection?: (connectionId: string, profile: string) => Promise<void>
    // Persists the desktop's profile choice and relaunches the local
    // backend under the new HERMES_HOME (reloads the window). Pass null to
    // clear the preference.
    set: (name: string | null) => Promise<DesktopActiveProfile>
  }
  spellcheckDictionary?: (op: 'add' | 'remove', word: string) => Promise<boolean>
}

declare global {
  interface Window {
    hermesDesktop: HermesDesktopBridge
  }
}

export {}

export interface HermesDesktopGit {
  worktreeList: (repoPath: string) => Promise<HermesGitWorktree[]>
  worktreeAdd: (
    repoPath: string,
    options?: { name?: string; branch?: string; base?: string; existingBranch?: string }
  ) => Promise<{ path: string; branch: string; repoRoot: string }>
  worktreeRemove: (
    repoPath: string,
    worktreePath: string,
    options?: { force?: boolean }
  ) => Promise<{ removed: string }>
  branchSwitch: (repoPath: string, branch: string) => Promise<{ branch: string }>
  // The local branches, plus the remote-tracking refs that have no local
  // branch, for the "convert a branch into a worktree" picker.
  branchList: (repoPath: string) => Promise<HermesGitBranch[]>
  // Local + remote-tracking branches for the "base branch" picker in the
  // new-worktree dialog. The remote default (origin/HEAD) is flagged so
  // the UI can preselect it.
  baseBranchList: (repoPath: string) => Promise<HermesGitBaseBranch[]>
  // Compact working-tree status for the composer coding rail. Null on a
  // non-repo / remote backend (where the Electron probe can't run).
  repoStatus: (repoPath: string) => Promise<HermesRepoStatus | null>
  // Working-tree-vs-HEAD unified diff for one file (the preview's diff
  // view). Empty string when the file is unchanged or not in a repo.
  fileDiff: (repoPath: string, filePath: string) => Promise<string>
  // Codex-style review pane: changed files per scope, per-file diff, and
  // stage / unstage / revert.
  review: {
    list: (repoPath: string, scope: HermesReviewScope, baseRef?: null | string) => Promise<HermesReviewList>
    diff: (
      repoPath: string,
      filePath: string,
      scope: HermesReviewScope,
      baseRef?: null | string,
      staged?: boolean
    ) => Promise<string>
    stage: (repoPath: string, filePath?: null | string) => Promise<{ ok: boolean }>
    unstage: (repoPath: string, filePath?: null | string) => Promise<{ ok: boolean }>
    revert: (repoPath: string, filePath?: null | string) => Promise<{ ok: boolean }>
    revParse: (repoPath: string, ref?: null | string) => Promise<null | string>
    commit: (repoPath: string, message: string, push: boolean) => Promise<{ ok: boolean }>
    // Diff (staged-or-all) + recent commit subjects for drafting a
    // commit message. Reads only; empty strings off-repo.
    commitContext: (repoPath: string) => Promise<{ diff: string; recent: string }>
    push: (repoPath: string) => Promise<{ ok: boolean }>
    shipInfo: (repoPath: string) => Promise<HermesReviewShipInfo>
    // The PR on each of the given branches — plus any known only by
    // number — for badging a list of sessions in one request instead of
    // one `pr view` per checkout.
    prList: (repoPath: string, branches: string[], numbers?: number[]) => Promise<HermesRepoPullRequests>
    createPr: (repoPath: string) => Promise<{ url: string }>
  }
  // Repo-first discovery: scan bounded roots for git repos (depth-capped).
  scanRepos: (
    roots: string[],
    options?: { maxDepth?: number; enabled?: boolean; excludePaths?: string[] }
  ) => Promise<{ root: string; label: string }[]>
}