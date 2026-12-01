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
import type { HermesSkin } from '@/hermes-mirror/shared/skin'
import type {
  DesktopConnectionConfig,
  DesktopConnectionConfigInput,
  DesktopConnectionProbeResult,
  DesktopConnectionTestResult,
  DesktopConnectionsRegistry,
  DesktopOauthLoginOptions,
  DesktopOauthLoginResult,
  DesktopOauthLogoutResult,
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
  probeConnectionConfig?: (url: string) => Promise<DesktopConnectionProbeResult>
  testConnectionConfig?: (payload: DesktopConnectionConfigInput) => Promise<DesktopConnectionTestResult>
  applyConnectionConfig?: (payload: DesktopConnectionConfigInput) => Promise<{ ok: boolean; connectionId?: string }>
  oauthLoginConnectionConfig?: (
    url: string,
    options?: DesktopOauthLoginOptions
  ) => Promise<DesktopOauthLoginResult>
  oauthLogoutConnectionConfig?: (url: string) => Promise<DesktopOauthLogoutResult>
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
    test: (id: string) => Promise<DesktopConnectionTestResult>
    /** 启动模式 / 舰队更新：宿主无对应 IPC，不实现（上游调用点皆为可选）。 */
    setLaunchMode?: (mode: 'last-used' | 'primary') => Promise<{ registry: DesktopConnectionsRegistry }>
    updateAll?: () => Promise<{
      results: { detail?: string; error?: string; label: string; ok: boolean; reason?: string; skipped?: boolean }[]
    }>
    onChanged?: (handler: (payload: { connectionId?: string; reason?: string }) => void) => () => void
  }
  desktopPluginsRoot?: () => Promise<string>
  getAgentRoster?: () => Promise<{ agents: DesktopRosterAgent[] }>
  getConnection?: (profile?: null | string) => Promise<HermesConnection>
  getConnectionFor?: (payload: { connectionId?: null | string; profile?: null | string }) => Promise<HermesConnection>
  cloud?: { status: (payload?: Record<string, unknown>) => Promise<DesktopCloudStatus> }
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
  openBrowserWindow?: (url: string) => Promise<void>
  openSessionInTerminal?: (payload: Record<string, unknown>) => Promise<void>
  openSessionWindow?: (payload: Record<string, unknown>) => Promise<void>
  openWindow?: (payload: Record<string, unknown>) => Promise<void>
  resolveFavicon?: (url: string) => Promise<string>
  revealLogs?: () => Promise<void>
  saveImageFromUrl?: (url: string, name?: string) => Promise<{ error?: string; ok: boolean }>
  setNativeTheme?: (theme: 'dark' | 'light' | 'system') => void
  setTitleBarTheme?: (theme: unknown) => void
  setTranslucency?: (state: unknown) => Promise<void>
  settings?: unknown
  stopPreviewFileWatch?: (payload: Record<string, unknown>) => Promise<void>
  translucencySupported?: () => boolean
  updates?: unknown
  writeClipboard?: (text: string) => Promise<{ error?: string; ok: boolean }>
  openDir?: (path: string) => Promise<{ error?: string; ok: boolean }>
  openExternal: (url: string) => Promise<void>
  reconcileDesktopPlugins?: () => Promise<void>
  removeDesktopPlugin?: (id: string) => Promise<{ error?: string; ok: boolean }>
  revealPath?: (path: string) => Promise<void>
  sanitizeWorkspaceCwd?: (cwd: string) => Promise<string>

  // ── Members the copied shim modules reference ────────────────────────────
  // Upstream these are Electron-main IPC (fs/git/terminal). pi exposes its own
  // IPC surface, so these stay UNTYPED-IMPLEMENTED here: declared as unknown
  // payloads with the signatures the copied modules call, and left undefined at
  // runtime (every copied call site guards with `?.` — absence is the honest
  // "this host does not implement it"). Wiring them to real pi IPC is per-feature
  // work, done where a feature actually lands.
  freeTierChallenge?: unknown
  getRecentLogs?: () => Promise<{ lines: string[]; path: string }>
  git?: unknown
  gitRoot?: (path: string) => Promise<null | string>
  readDir: (path: string) => Promise<HermesReadDirResult>
  readFileDataUrl?: (path: string, maxBytes?: number) => Promise<unknown>
  readFileDataUrlForAttach?: (path: string) => Promise<unknown>
  readFileText?: (path: string) => Promise<unknown>
  renamePath?: (path: string, newName: string) => Promise<{ path: string }>
  reportRendererError?: (report: { boundary: string; componentStack: string; label: string; message: string }) => void
  saveGatewayFile?: (payload: Record<string, unknown>) => Promise<unknown>
  selectPaths?: (options: Record<string, unknown>) => Promise<unknown>
  trashPath?: (path: string) => Promise<boolean>
  windowRelay?: unknown
  writeTextFile?: (path: string, content: string) => Promise<{ path: string }>

  // ── 2026-12-01 桥面补齐：宿主**真实现**（见 bridge.ts 同名成员）──────────
  /** 上游 electron/feature-flags.ts 判"本平台是否带本地模型运行时"；宿主没有
   *  hermes 的本地模型栈（引擎走云端 provider）→ false 是事实。 */
  localModelsEnabled?: boolean
  /** 是否在用电池：上游主进程读 powerMonitor，宿主用渲染进程 Battery Status
   *  API（WebView2 = Chromium）取同一事实；API 不可用抛错，不假装"否"。 */
  getOnBattery?: () => Promise<boolean>
  onBatteryChanged?: (callback: (onBattery: boolean) => void) => () => void
  /** 系统/应用内通知：宿主通知 store（应用内 toast + 权限允许时系统通知）。 */
  notify?: (input: import('./store/notifications').NotificationInput) => void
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
}

declare global {
  interface Window {
    hermesDesktop: HermesDesktopBridge
  }
}

export {}
