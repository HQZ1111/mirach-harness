/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * hermes `@/global`（global.d.ts）里镜像需要的类型桶（2026-12-01，全量移植；
 * 本文件由 scripts 一次性再生成，声明逐字取自上游 global.d.ts）。
 *
 * - 宿主对偶已有的 7 个名字：re-export 宿主实现（src/types/hermes-connections.ts /
 *   src/hermes-shim/global.ts——单一类型宇宙）。
 * - 其余：上游声明逐字（含传递引用的闭包）。
 * window.hermesDesktop 的 electron 主进程桥声明不在此（宿主无 electron，见 AGENTS）。
 */
export type { DesktopConnectionKind, DesktopConnectionsRegistry, DesktopOauthLoginOptions, DesktopOauthLoginResult, DesktopRegistryConnection } from '@/types/hermes-connections';
export type { MirachApiRequest, MirachConnection } from '@/hermes-shim/global';
import type { DesktopConnectionKind } from '@/types/hermes-connections';
export interface HermesGitBranch {
    name: string;
    checkedOut: boolean;
    isDefault: boolean;
    isRemote: boolean;
    worktreePath: null | string;
}
export interface HermesBranchPullRequest {
    branch: string;
    draft: boolean;
    number: number;
    /** `open` | `closed` | `merged`, lowercased from gh. */
    state: string;
    title: string;
    url: string;
}
export interface DesktopAgentRoster {
    agents: DesktopRosterAgent[];
    /** Registry source whose agents are already represented by the active
     * gateway's rich profiles.list rows; mergers annotate instead of duplicate. */
    primaryConnectionId?: string;
    sources: {
        connectionId: string;
        label: string;
        kind: DesktopConnectionKind;
        reachable: boolean;
        error?: string;
        needsSignIn?: boolean;
        installId?: string;
    }[];
}
export interface DesktopProfileRoute {
    connectionId: null | string;
    profile: string;
}
export interface HermesGitBaseBranch {
    name: string;
    isRemote: boolean;
    isDefault: boolean;
}
export interface HermesGitWorktree {
    path: string;
    branch: null | string;
    isMain: boolean;
    detached: boolean;
    locked: boolean;
}
export interface DesktopConnectionConfigInput {
    mode: 'local' | 'remote' | 'cloud' | 'ssh';
    profile?: null | string;
    remoteAuthMode?: 'oauth' | 'token';
    remoteToken?: string;
    allowPlainTextToken?: boolean;
    remoteUrl?: string;
    cloudOrg?: string;
    cloudName?: string;
    sshHost?: string;
    sshUser?: string;
    sshPort?: number | null;
    sshKeyPath?: string;
    sshRemoteHermesPath?: string;
    sshRemoteProfile?: string;
    remoteProfile?: string;
}
export interface DesktopConnectionProbeResult {
    baseUrl: string;
    reachable: boolean;
    authMode: 'oauth' | 'token' | 'unknown';
    providers: DesktopAuthProvider[];
    version: string | null;
    error: string | null;
}
export interface DesktopRosterAgent {
    connectionId: string;
    connectionKind: DesktopConnectionKind;
    connectionLabel: string;
    profile: string;
    targetProfile?: string;
    handle: string;
    reachable?: boolean;
}
export interface HermesReadDirResult {
    entries: HermesReadDirEntry[];
    error?: string;
}
export interface HermesReadFileErrorResult {
    ok: false;
    error: string;
    message: string;
    path?: string;
}
export interface HermesReadFileTextResult {
    binary?: boolean;
    byteSize?: number;
    language?: string;
    mimeType?: string;
    path: string;
    text: string;
    truncated?: boolean;
}
export interface HermesSelectPathsOptions {
    title?: string;
    defaultPath?: string;
    directories?: boolean;
    multiple?: boolean;
    /** Backend profile that produced defaultPath; Electron uses it for WSL gating. */
    profile?: string;
    filters?: Array<{
        name: string;
        extensions: string[];
    }>;
}
export interface HermesRepoPullRequests {
    ghReady: boolean;
    prs: HermesBranchPullRequest[];
}
export interface HermesRepoStatus {
    branch: null | string;
    defaultBranch: null | string;
    detached: boolean;
    ahead: number;
    behind: number;
    staged: number;
    unstaged: number;
    untracked: number;
    conflicted: number;
    changed: number;
    added: number;
    removed: number;
    files: HermesRepoStatusFile[];
}
export interface HermesReviewList {
    files: HermesReviewFile[];
    base: null | string;
}
export interface HermesReviewShipInfo {
    ghReady: boolean;
    pr: HermesReviewPr | null;
}
export interface DesktopBootProgress {
    error: string | null;
    fakeMode: boolean;
    /** True when the boot failure is a Nous Cloud agent that is down (HTTP 502/503/504). */
    isCloudBackendDown?: boolean;
    message: string;
    phase: string;
    progress: number;
    /**
     * True when the boot failure carried by `error` was a TRANSIENT remote
     * failure (dropped SSH/HTTP registered connection, mint timeout) that the
     * renderer may retry automatically. Absent/false on success updates,
     * local failures, and confirmed reauth rejections.
     */
    retryable?: boolean;
    running: boolean;
    /** Structured HTTP status when the boot failure carried one (e.g. 503). */
    statusCode?: number | null;
    timestamp: number;
    /** Set while an earlier update's hold keeps the local backend from starting (blocked boot screen). */
    updateHold?: UpdateHoldWire | null;
}
export interface UpdateHoldWire {
    holdId: string;
    /** `held`: a leftover process holds the checkout lock; `busy`/`error`: ownership could not be verified. */
    verdict: 'held' | 'busy' | 'error';
    /** The update process that wrote the marker (exited), when known. */
    ownerPid: number | null;
    /** Epoch ms the hold was first seen. */
    since: number;
    /** Epoch ms of the latest check. */
    checkedAt: number;
    logPath: string;
}
export interface HermesStagedUpload {
    install_id: string;
    path: string;
    profile_home: string;
}
export interface HermesReviewFile {
    path: string;
    added: number;
    removed: number;
    status: string;
    staged: boolean;
}
export type HermesReviewScope = 'branch' | 'lastTurn' | 'uncommitted';
export interface DesktopUpdateApplyOptions {
    dirtyStrategy?: DesktopUpdateDirtyStrategy;
}
export interface DesktopUpdateApplyResult {
    ok: boolean;
    /** False when the apply-time check found nothing to install. */
    updateAvailable?: boolean;
    branch?: string;
    error?: string;
    message?: string;
    /** True when no staged updater exists (CLI install) and the user should run
     *  `hermes update` themselves. `command` is the exact line to run. */
    manual?: boolean;
    command?: string;
    hermesRoot?: string;
    /** True when the backend was updated but the GUI couldn't be relaunched in
     *  place (AppImage / dev run): the new version loads on next launch. */
    backendUpdated?: boolean;
    /** False when the running GUI package was NOT replaced by this update
     *  (Linux GUI/backend skew, or a sandbox-blocked relaunch). Distinguishes
     *  "backend only" outcomes from a real in-place GUI relaunch. (#45205) */
    guiUpdated?: boolean;
    /** True for the Linux GUI/backend-skew terminal state: backend updated but
     *  the running AppImage/.deb/.rpm shell is unchanged and must be
     *  reinstalled. Renders a closeable "update the desktop app" message. */
    guiSkew?: boolean;
    /** True when the update finished but the app must be quit + reopened by hand
     *  (e.g. the rebuilt sandbox helper isn't launchable): keep a working
     *  window, don't auto-quit into a dead app. (#45205) */
    manualRestart?: boolean;
    /** True when the auto-relaunch was skipped specifically because the rebuilt
     *  chrome-sandbox helper is not launchable (not root:root + setuid). */
    sandboxBlocked?: boolean;
    /** True when a detached relauncher took over (macOS bundle swap / Linux
     *  re-exec): the app is about to quit and reopen itself. */
    handedOff?: boolean;
}
export interface DesktopUpdateProgress {
    stage: DesktopUpdateStage;
    message: string;
    percent: number | null;
    error: string | null;
    at: number;
}
export type DesktopUpdateStage = 'idle' | 'prepare' | 'fetch' | 'pull' | 'pydeps' | 'update' | 'rebuild' | 'restart' | 'done' | 'manual'
/** Backend updated but the running GUI package (AppImage/.deb/.rpm) was NOT
 *  changed — the user must update/reinstall the desktop app. Terminal,
 *  closeable; never claims the GUI was updated. (#45205) */
 | 'guiSkew' | 'error';
export interface DesktopUpdateStatus {
    supported: boolean;
    retirement?: {
        state: 'discontinued';
        destination: string;
        version: string;
        message?: string;
    };
    /** Which mechanism owns updates for this install (see electron/updater). */
    mechanism?: UpdaterMechanismClient;
    updateAvailable?: boolean;
    branch?: string;
    currentBranch?: string;
    reason?: string;
    message?: string;
    error?: string;
    /** Exact commits behind. null = update available, but the count is
     *  unknowable (shallow clone without a merge-base) — never render it as a
     *  literal number. */
    behind?: number | null;
    currentSha?: string;
    /** Backend only: the version string the backend reports for itself. */
    currentVersion?: string;
    /** The R2 channel name; independent of source branch and package version. */
    channel?: string;
    /** The install's source_check can persist a channel (older runtimes cannot). */
    channelSelectable?: boolean;
    /** The latest release tag on a release-feed channel, e.g. `v0.18.0`. */
    latestTag?: string | null;
    /** Source stable: the release version the channel resolves to, e.g. `0.21.6`. */
    sourceVersion?: string;
    /** Source stable: true when forward-only (newer than the release); absent from older checkers. */
    aheadOfRelease?: boolean;
    /** Source stable: the checkout already contains the release, so installing it moves back. */
    rollback?: boolean;
    /** Source stable: `hermes update` would refuse the release (it predates the gateway runtime these
     *  session stores use), so it is held instead of offered. */
    held?: 'downgrade';
    targetSha?: string;
    commits?: DesktopUpdateCommit[];
    dirty?: boolean;
    fetchedAt?: number;
}
export interface DesktopVersionInfo {
    /** Packaged client version, or the runtime version for source installs. */
    appVersion: string;
    /** The active connection's backend runtime version ('' when unreachable). */
    backendVersion?: string;
    /** This machine's install: the stamp for packages, `hermes --version` for source installs. */
    clientVersion?: string;
    /** Fixed release identity. Commit builds have no update channel. */
    channel?: string | null;
    electronVersion: string;
    nodeVersion: string;
    platform: string;
    hermesRoot: string;
    /** True when the running renderer bundle predates desktop changes in the
     *  installed source tree (runtime updated, app binary not rebuilt/swapped). */
    bundleOutOfSync?: boolean;
    /** Commits under apps/desktop/ the running bundle is missing (null unknown). */
    bundleCommitsBehind?: null | number;
    /** Build provenance from the install stamp (empty for packaged builds with
     *  no stamp / a bare `app.getVersion()` fallback). */
    baseVersion?: string;
    branch?: string | null;
    commit?: string | null;
    distance?: number;
    dirty?: boolean;
    source?: 'build' | 'commit-build' | 'ci' | 'docker' | 'fallback' | 'git' | 'local' | 'nix' | 'unknown';
    distribution?: 'desktop-app' | 'docker' | 'nix';
    /** Who applies the next update (from the stamp). Names the Store on a
     *  Store-identity build — the Settings label keys off this, never
     *  process.windowsStore (which also matches sideloaded MSIX). */
    updateMechanism?: 'self' | 'app-installer' | 'electron-updater' | 'external' | 'microsoft-store';
    /** The artifact kind of the desktop app carrying this info ('bootstrap' |
     *  'bundled' | 'light'). 'bootstrap' is the old-style installer shell over
     *  a managed checkout; the Distribution label keys on it. */
    payload?: 'bootstrap' | 'bundled' | 'light';
    /** True when the runtime checkout carries the bootstrap installers'
     *  `.hermes-bootstrap-complete` receipt — install.sh / install.ps1 (or the
     *  desktop first-launch bootstrap) created it, a manual clone did not. */
    installedByScript?: boolean;
    /** sha16 of the canonical install-root path — the per-install channel key and
     *  the shape `hermes update --install-id` prints. */
    installId?: string;
    /** What this build carries (embedded / light / external) and where an
     *  external backend resolved from. Bundled artifacts run their payload; light
     *  artifacts have no runtime and only reach remote backends. */
    hermesRuntime?: {
        type: 'embedded';
    } | {
        type: 'light';
    } | {
        type: 'external';
        source?: RuntimeSource;
    };
    /** True when the bundle on disk is newer than the running process — a plain
     *  app restart (no rebuild, no installer) is enough to load it. */
    bundleSwapPending?: boolean;
}
export type ChallengeOutcome = 'done' | 'failed' | 'closed' | 'timeout' | 'refused' | 'error';
export interface DesktopActiveProfile {
    profile: string | null;
}
export interface DesktopAuthProvider {
    name: string;
    displayName: string;
    supportsPassword?: boolean;
}
export interface DesktopProfileBackendConfirm {
    confirmed: boolean;
    /** One-time: stands for this answer in the set or clear that follows. */
    grant?: string;
}
export interface DesktopProfileBackendInput extends DesktopProfileBackendTarget {
    grant?: string;
    token: string;
    /** A loopback base URL (http://127.0.0.1:<port>). */
    url: string;
}
export interface DesktopProfileBackendTarget {
    /** The plugin that runs the profile's backend; the confirm names it. */
    plugin: string;
    profile: string;
    /** The plugin's own one-line reason, shown in the confirm as its words. */
    purpose?: string;
}
export interface HermesTerminalExit {
    code: number | null;
    signal: string | null;
}
export type HermesTerminalState = 'open' | 'reconnecting' | 'disconnected';
export interface HermesWindowState {
    customWindowControls?: boolean;
    darwinMajor?: number;
    isFullscreen: boolean;
    isMaximized?: boolean;
    isMinimized?: boolean;
    isVisible?: boolean;
    nativeOverlayWidth: number;
    windowButtonPosition: {
        x: number;
        y: number;
    } | null;
}
export type WindowSizeMode = 'normal' | 'onboarding';
export interface DesktopCloudAgentSignInResult {
    baseUrl: string;
    connected: boolean;
    connectionId?: string;
}
export type DesktopCloudDiscoverResult = {
    agents: DesktopCloudAgent[];
    org?: DesktopCloudOrg | null;
    needsOrgSelection?: false;
} | {
    needsOrgSelection: true;
    orgs: DesktopCloudOrg[];
};
export interface DesktopPluginProfileRoute {
    connectionId: string;
    mode: 'local' | 'remote';
    primary?: true;
    profile: string;
    targetProfile: string;
}
export interface DesktopUpdateCommit {
    sha: string;
    summary: string;
    author: string;
    at: number;
}
export type DesktopUpdateDirtyStrategy = 'abort' | 'stash' | 'force';
export interface HermesNotification {
    title?: string;
    body?: string;
    silent?: boolean;
    kind?: string;
    sessionId?: string;
    /** Durable click target captured before runtime bindings can be recycled. */
    focusSessionId?: string;
    /** Dedupe discriminator for session-less notifications (e.g. plugin id). */
    tag?: string;
    /** Absolute icon path for Electron `Notification`. */
    icon?: string;
    /** Resolved hash-router path opened on body click (plugin / deeplink-compatible). */
    activate?: string;
    /** Renderer handle for onActivate / onAction callbacks. */
    notifyId?: string;
    actions?: {
        id: string;
        text: string;
        activate?: string;
    }[];
}
export type HermesPluginFilesResult<T extends object = Record<string, unknown>> = ({
    ok: true;
} & T) | {
    ok: false;
    error: string;
    message: string;
};
export interface HermesPluginFolderGrant {
    id: string;
    name: string;
    path: string;
    grantedAt: string;
}
export interface HermesPreviewTarget {
    binary?: boolean;
    byteSize?: number;
    kind: 'file' | 'url';
    label: string;
    large?: boolean;
    language?: string;
    mimeType?: string;
    path?: string;
    previewKind?: 'binary' | 'directory' | 'html' | 'image' | 'missing' | 'pdf' | 'text';
    renderMode?: 'preview' | 'source';
    source: string;
    url: string;
}
export interface HermesTitleBarTheme {
    background: string;
    foreground: string;
}
export type RuntimeSource = {
    type: 'hermes-root';
    root: string;
} | {
    type: 'git';
    root: string;
} | {
    type: 'source';
    root: string;
} | {
    type: 'docker';
    root: string | null;
} | {
    type: 'nix';
    root: string | null;
} | {
    type: 'desktop-app';
    root: string | null;
} | {
    type: 'desktop-bootstrap';
    root: string;
} | {
    type: 'unknown';
} | {
    type: 'path';
    command: string;
} | {
    type: 'system-python';
    command: string;
} | {
    type: 'bootstrap';
};
export interface UpdateRunReport {
    outcome: UpdateRunOutcome;
    mechanism: string;
    duration_ms: number;
    failed_stage?: UpdateFailedStage;
    from_commit_date?: number;
}
export type UpdaterMechanismClient = 'app-installer' | 'electron-updater' | 'external' | 'microsoft-store' | 'windows-handoff' | 'posix-handoff' | 'manual';
export interface HermesReadDirEntry {
    name: string;
    path: string;
    isDirectory: boolean;
}
export interface HermesRepoStatusFile {
    path: string;
    staged: boolean;
    unstaged: boolean;
    untracked: boolean;
    conflicted: boolean;
}
export interface HermesReviewPr {
    url: string;
    state: string;
    number: number;
}
export interface DesktopCloudAgent {
    id: string;
    name: string;
    status: string;
    dashboardUrl: string | null;
    dashboardGatewayState: string;
}
export interface DesktopCloudOrg {
    id: string;
    slug: string | null;
    name: string;
    isPersonal: boolean;
    role: string;
}
export type UpdateRunOutcome = 'success' | 'failed' | 'noop' | 'refused';
export type UpdateFailedStage = 'download' | 'verify' | 'apply' | 'restart' | 'other';
