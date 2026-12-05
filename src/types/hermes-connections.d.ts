/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * 远程连接设置的宿主类型（hermes `apps/desktop/src/global.d.ts` +
 * `src/store/notifications.ts` 的**逐字复制**片段）。
 *
 * 为什么单独成文件：hermes 里这些挂在 `@/global`（77 KB 的 window.hermesDesktop
 * 环境声明）与 `@/store/notifications`（436 行通知 store）。宿主没有那两个模块，
 * 而安装浮层的「连接已有 Mirach」表单只用到这几个类型 —— 单列出来，避免为了
 * 几个类型去造整个 global.d.ts / 通知 store。
 */
export type DesktopConnectionKind = 'cloud' | 'local' | 'remote' | 'ssh';
export interface DesktopRegistryConnection {
    id: string;
    kind: DesktopConnectionKind;
    label: string;
    url?: string;
    authMode?: 'oauth' | 'token';
    org?: string;
    host?: string;
    user?: string;
    port?: number;
    keyPath?: string;
    remoteHermesPath?: string;
    remoteProfile?: string;
    tokenSet: boolean;
    tokenPreview: null | string;
    headerNames?: string[];
    installId?: string;
}
export interface DesktopConnectionProbeResult {
    baseUrl: string;
    reachable: boolean;
    authMode: 'oauth' | 'token' | 'unknown';
    providers: DesktopAuthProvider[];
    version: string | null;
    error: string | null;
}
export interface DesktopOauthLoginOptions {
    /**
     * Registry-draft identity for a sign-in that runs before the draft is
     * saved. The main process derives the login window's cookie partition from
     * the settled connection id; without it an unsaved draft's session lands in
     * the legacy shared jar the saved connection never reads.
     */
    connectionId?: null | string;
    /** Draft label — used to mint the id when `connectionId` is absent. */
    label?: string;
    /**
     * Draft entry kind — the kind the save will persist. Together with
     * `authMode` it gates the pre-save cookie jar: only a cookie-auth remote
     * draft gets its own jar; cloud and token drafts sign in on the legacy
     * shared jar, which is what they read after the save.
     */
    kind?: DesktopConnectionKind;
    /** Draft auth mode ('oauth' | 'token') the save will persist. */
    authMode?: 'oauth' | 'token';
}
export interface DesktopOauthLoginResult {
    ok: boolean;
    baseUrl: string;
    connected: boolean;
    error?: string;
    /**
     * The connection id the session was written for. A pre-save sign-in should
     * pin this into the draft so the later save reuses the same id (and jar).
     */
    connectionId?: string;
}
export interface DesktopOauthLogoutResult {
    ok: boolean;
    error?: string;
}
export type NotificationKind = 'error' | 'warning' | 'info' | 'success';
export interface NotificationAction {
    label: string;
    onClick: () => void;
}
export type NotificationPlacement = 'default' | 'bottom-right';
export interface NotificationInput {
    id?: string;
    kind?: NotificationKind;
    icon?: string;
    accentColor?: string;
    meta?: string;
    title?: string;
    message: string;
    detail?: string;
    action?: NotificationAction;
    secondaryAction?: NotificationAction;
    onDismiss?: () => void;
    durationMs?: number;
    placement?: NotificationPlacement;
    persistent?: boolean;
}
export interface DesktopConnectionConfig {
    envOverride: boolean;
    mode: 'local' | 'remote' | 'cloud' | 'ssh';
    profile: null | string;
    remoteAuthMode: 'oauth' | 'token';
    remoteOauthConnected: boolean;
    remoteTokenPreview: string | null;
    remoteTokenSet: boolean;
    secureTokenStorage: boolean;
    remoteTokenPlainText: boolean;
    remoteUrl: string;
    cloudOrg: string;
    sshHost: string;
    sshUser: string;
    sshPort: number | null;
    sshKeyPath: string;
    sshRemoteHermesPath: string;
    sshRemoteProfile: string;
    launcher?: null | {
        plugin: string;
    };
}
export interface DesktopConnectionTestResult {
    baseUrl?: string;
    ok?: boolean;
    version?: string | null;
    reachable?: boolean;
    sshError?: 'auth-failed' | 'hermes-not-found' | 'host-key-changed' | 'interactive-auth' | 'timeout' | 'unreachable' | 'unsupported-platform' | 'update-required' | 'unknown' | null;
    error?: string | null;
    host?: string;
    remoteHermesPath?: string;
    remoteHermesVersion?: string;
    remotePlatform?: string;
}
export interface DesktopSshResolveResult {
    hostname: string | null;
    identityFile: string | null;
    port: number | null;
    user: string | null;
}
export interface DesktopSshHostsResult {
    hosts: string[];
}
export interface DesktopRegistryConnection {
    id: string;
    kind: DesktopConnectionKind;
    label: string;
    url?: string;
    authMode?: 'oauth' | 'token';
    org?: string;
    host?: string;
    user?: string;
    port?: number;
    keyPath?: string;
    remoteHermesPath?: string;
    remoteProfile?: string;
    tokenSet: boolean;
    tokenPreview: null | string;
    headerNames?: string[];
    installId?: string;
}
export interface DesktopConnectionsRegistry {
    version: number;
    primary: string;
    launchMode?: 'last-used' | 'primary';
    lastUsed?: string;
    secureTokenStorage: boolean;
    connections: DesktopRegistryConnection[];
}
export interface DesktopRegistryConnectionInput {
    id?: string;
    kind: DesktopConnectionKind;
    label: string;
    url?: string;
    authMode?: 'oauth' | 'token';
    token?: string;
    allowPlainTextToken?: boolean;
    headers?: Record<string, null | string>;
    org?: string;
    host?: string;
    user?: string;
    port?: null | number;
    keyPath?: string;
    remoteHermesPath?: string;
    remoteProfile?: string;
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
/** 上游 global.d.ts 的 DesktopAuthProvider（登录页 provider 行）。 */
export interface DesktopAuthProvider {
    name: string;
    displayName: string;
    supportsPassword?: boolean;
}
