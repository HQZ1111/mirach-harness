/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Feature store for backend (agent) plugins — the native Hermes plugins plus
 * portable Agent Plugins v1 packages the backend discovers on disk. Settings
 * renders this next to the desktop (renderer) plugin inventory so every plugin
 * the user has is discoverable and toggleable from one page, whatever process
 * it runs in.
 *
 * Backed by the gateway's `plugins.manage` RPC — the same list/toggle
 * primitives `hermes plugins` and the dashboard use, so all surfaces agree on
 * what's installed and what's enabled. Works against every backend topology
 * (local spawn, SSH, URL+token) because it rides the session's own transport.
 */
export type AgentPluginServerState = 'connected' | 'app_not_running' | 'hermes_not_connected' | 'endpoint_unavailable' | 'no_interactive_session' | 'version_too_old' | 'missing_app' | 'unsupported_gpu' | 'unknown';
export interface AgentPluginServer {
    name: string;
    state: AgentPluginServerState;
    sentence: string;
}
export interface AgentPluginRow {
    name: string;
    /** Canonical registry key (e.g. `image_gen/fal`) — absent on legacy backends. */
    key?: string;
    version: string;
    description: string;
    /** 'bundled' | 'user' | 'git' | 'project' | 'entrypoint' */
    source: string;
    status: 'enabled' | 'disabled' | 'not enabled';
    /** Agent Plugins v1 package (portable skills/MCP format) vs native Hermes. */
    portable?: boolean;
    /** Curated-catalog provenance (from the install sidecar), when present. */
    catalog_name?: string;
    catalog_tier?: string;
    installed_sha?: string;
    /** Current catalog pin for this entry (backend-computed). */
    catalog_sha?: string;
    /** Human label the catalog attaches to that pin ("1.4.0"); shown on the Update button when present. */
    catalog_version?: string | null;
    /** An update is available: the catalog pin moved past the installed SHA, or (git installs) the last
     *  update check found a newer remote commit. */
    update_available?: boolean;
    /** Git installs: what the last update check found to move to (a commit or a feed version). */
    update_target?: string;
    /** Full commit SHA a `--ref` install is pinned to (custom sources; refuses `update`). */
    pinned_sha?: string;
    /** The package folder also ships `desktop/plugin.js` (unified agent+desktop package). */
    has_desktop_half?: boolean;
    /** Absolute install dir on the backend (informational). */
    install_dir?: string;
    /** Manifest `config_schema` rendered as a settings form (with current values). */
    settings_schema?: PluginSettingField[];
    /** Full snapshot of declared application-backed MCP servers. */
    servers?: AgentPluginServer[];
}
export type PluginSettingFieldType = 'boolean' | 'enum' | 'json' | 'number' | 'secret' | 'string';
/** One `config_schema` key of a plugin manifest. Secrets never carry a value:
 *  `env` names the `.env` variable, `has_value` whether it is set. */
export interface PluginSettingField {
    key: string;
    type: PluginSettingFieldType;
    label: string;
    description: string;
    required: boolean;
    value?: unknown;
    default?: unknown;
    choices?: string[];
    env?: string;
    has_value?: boolean;
}
export declare const normalizeAgentPluginRow: (row: AgentPluginRow) => AgentPluginRow;
/** A `--ref` pin is a full 40-hex commit SHA; branches and tags are refused server-side. */
export declare const COMMIT_SHA_RE: RegExp;
export type AgentPluginsStatus = 'idle' | 'loading' | 'ready' | 'error';
/** The recovering `requestGateway` from `useGatewayRequest`. */
export type GatewayRequest = <T>(method: string, params?: Record<string, unknown>, timeoutMs?: number) => Promise<T>;
export declare const $agentPlugins: import("nanostores").PreinitializedWritableAtom<AgentPluginRow[]> & object;
export declare const $agentPluginsStatus: import("nanostores").PreinitializedWritableAtom<AgentPluginsStatus> & object;
export declare const $agentPluginsError: import("nanostores").PreinitializedWritableAtom<string | null> & object;
/** The profile `$agentPlugins` was loaded for (`null` = the backend's launch
 *  profile; `undefined` = nothing loaded yet). Surfaces that write a row's
 *  settings must check it: the list is shared, and a scope switch keeps the
 *  previous profile's rows on screen until the new list lands. */
export declare const $agentPluginsProfile: import("nanostores").PreinitializedWritableAtom<string | null | undefined> & object;
/** Best available address of the row whose toggle RPC is in flight. */
export declare const $agentPluginBusy: import("nanostores").PreinitializedWritableAtom<string | null> & object;
export declare const isDesktopRelevantPlugin: (row: AgentPluginRow) => boolean;
/** Fetch the backend plugin list, optionally scoped to another profile's
 *  HERMES_HOME. Always refetches (it's a cheap local disk scan on the
 *  backend); concurrent callers for the SAME profile share one in-flight
 *  request — a different profile starts fresh so a scope switch can't get a
 *  stale list. */
export declare function loadAgentPlugins(request: GatewayRequest, profile?: string | null): Promise<void>;
/** Flip a backend plugin on/off and patch the row from the RPC's refreshed
 *  copy. Addressed by canonical key ONLY — bare names collide across category
 *  dirs (image_gen/fal vs video_gen/fal), which is exactly why the backend
 *  moved to key-addressed toggles. Rows without a key (pre-contract-v6
 *  backends) render read-only instead of falling back to the collision-prone
 *  name protocol; the backend-contract skew toast points the user at the
 *  update. Returns whether the toggle stuck. */
export declare function toggleAgentPlugin(request: GatewayRequest, key: string, enable: boolean, failMessage: string, profile?: string | null): Promise<boolean>;
export interface AgentPluginInstallResult {
    ok: boolean;
    /** The client stopped waiting; the backend may still finish the install. */
    timedOut?: boolean;
    /** Refused: the source moved off the reviewed commit (`isSourceMovedRefusal`). */
    sourceMoved?: boolean;
    /** Refused at admission by a backend that predates `inspected_sha`: nothing was installed, and an install
     *  there cannot be held to the reviewed commit. Only the user may choose to install without it. */
    inspectedShaUnsupported?: boolean;
    pluginName?: string;
    warnings?: string[];
    missingEnv?: string[];
    /** Whether the install turned the plugin on (`enabled` in the backend result). */
    enabled?: boolean;
    /** The `<namespace>:<skill>` names the model can now load (`activation.live_now.skills`). */
    skillIds?: string[];
    error?: string;
    /** What became usable in open chats of the profile (`activation.live_now`). */
    live: AgentPluginLiveNow;
    /** Python tools or prompt sections that wait for the next chat (`activation.deferred`). */
    nextChat: boolean;
}
export interface AgentPluginLiveServer {
    name: string;
    connected: boolean;
    tools: string[];
    error?: string | null;
}
export interface AgentPluginLiveNow {
    mcpServers: AgentPluginLiveServer[];
    skills: string[];
}
export declare function isSourceMovedRefusal(error: unknown): boolean;
export declare function installAgentPlugin(request: GatewayRequest, opts: {
    identifier: string;
    force?: boolean;
    enable?: boolean;
    /** Curated-catalog install: the backend resolves repo + pinned SHA from
     *  its own plugin-catalog and records provenance in the sidecar. */
    catalogName?: string;
    /** Pin a custom source to one full commit SHA (team-wide reproducible install). */
    ref?: string;
    /** The commit the install dialog inspected: a custom source with no `ref` whose branch moved since is
     *  refused by the backend, never installed at the new tip. */
    inspectedSha?: string;
    /** Target profile's HERMES_HOME (null/undefined = backend launch profile). */
    profile?: string | null;
}): Promise<AgentPluginInstallResult>;
/** What a repository holds, the shape native Desktop's `probePluginRepo` answers. `unavailable`: the
 *  backend cannot inspect at all (it predates `plugins.manage inspect`), which no retry changes. */
export interface AgentPluginInspection {
    ok: boolean;
    agent: boolean;
    desktop: boolean;
    agentName?: string | null;
    desktopName?: string | null;
    warnings: string[];
    insecure?: boolean;
    /** The commit the backend read; absent when it reported none or not a full SHA. */
    sha?: string;
    /** Read at the catalog entry's pin, as a catalog install checks it out: `sha` is what that install must be. */
    catalogPin?: boolean;
    unavailable?: boolean;
    error?: string;
}
/** Inspect a source through the backend (`plugins.manage inspect`): it clones into a temp folder and
 *  reports which halves ship, installing and running nothing. For a renderer with no Git of its own
 *  (the browser-hosted app); native Desktop inspects in Electron. Never rejects. */
export declare function inspectAgentPlugin(request: GatewayRequest, opts: {
    identifier: string;
    catalogName?: string;
    profile?: string | null;
}): Promise<AgentPluginInspection>;
/** Install a repository's desktop half onto the host that serves this client (`plugins.manage
 *  install_desktop`). Native Desktop clones one itself; a browser-hosted renderer has no disk of its
 *  own, so it asks the backend that serves the tab and the plugin appears in the folder the Webapp
 *  already loads. Never rejects. */
/** A desktop half's install answer, from Electron's installer or the backend's (`installDesktopPluginHalf`). */
export interface DesktopHalfInstallResult {
    ok: boolean;
    pluginName?: string;
    /** The backend predates the action: no retry changes that (a build older than this one). */
    unsupported?: boolean;
    /** Refused: the source moved off the reviewed commit (`isSourceMovedRefusal`). */
    sourceMoved?: boolean;
    /** Refused: a plugin of that name is installed there. Force replaces it. */
    exists?: boolean;
    error?: string;
}
export declare function installDesktopPluginHalf(request: GatewayRequest, opts: {
    identifier: string;
    catalogName?: string;
    force?: boolean;
    profile?: string | null;
    ref?: string;
}): Promise<DesktopHalfInstallResult & {
    pairedWithAgent?: boolean;
    warnings: string[];
}>;
/** Remove one installed desktop plugin folder from the host that serves this client
 *  (`plugins.manage remove_desktop`); a package's own half is refused by the backend unless forced.
 *  Never rejects. */
export declare function removeDesktopPluginHalf(request: GatewayRequest, opts: {
    force?: boolean;
    name: string;
    profile?: string | null;
}): Promise<{
    ok: boolean;
    error?: string;
}>;
/** One security-scan finding on an update the scan blocked. */
export interface AgentPluginScanFinding {
    severity: string;
    category: string;
    file: string;
    line: number;
    description: string;
}
/** Outcome of `updateAgentPlugin`: `applied` when the update landed, `unchanged`
 *  when already current, `consent` when a new catalog pin widens the plugin
 *  (retry with `acceptCapabilities`), `scan` when the security scan blocked the
 *  new code (a `caution` verdict can be retried with `force`). The backend
 *  changed nothing for `consent` and `scan`. */
export type AgentPluginUpdateOutcome = {
    kind: 'applied' | 'unchanged' | 'failed';
} | {
    kind: 'consent';
    sha: string;
    deltaLines: string[];
} | {
    kind: 'scan';
    verdict: string;
    findings: AgentPluginScanFinding[];
};
export interface AgentPluginUpdateOptions {
    /** Apply a catalog re-pin the user confirmed after a `consent` outcome. */
    acceptCapabilities?: boolean;
    /** Apply an update whose scan returned caution, after the user saw the findings. */
    force?: boolean;
}
/** Update an installed plugin (backend `plugins.manage update`): a catalog install
 *  re-pins to the current catalog SHA, a git install pulls. Refreshes the list on
 *  success. */
export declare function updateAgentPlugin(request: GatewayRequest, name: string, failMessage: string, profile?: string | null, options?: AgentPluginUpdateOptions): Promise<AgentPluginUpdateOutcome>;
/** Uninstall a user-installed agent plugin (backend `plugins.manage remove`;
 *  deletes `<HERMES_HOME>/plugins/<name>` and its install metadata). Drops the
 *  row locally on success — callers rescan so a unified package's desktop half
 *  is pruned too. Returns whether the plugin was removed. */
export declare function removeAgentPlugin(request: GatewayRequest, name: string, failMessage: string, profile?: string | null): Promise<boolean>;
export interface SaveAgentPluginSettingsOptions {
    /** Canonical plugin key (`plugins.entries.<key>`). */
    key: string;
    /** Non-secret `config_schema` values, already coerced to their wire types. */
    values: Record<string, unknown>;
    /** Secret fields: `.env` variable name → new value (blank = unchanged, never sent). */
    secrets: Record<string, string>;
    /** Writes ONE secret through the credential route (`PUT /api/env`, profile-scoped
     *  by the caller) — secrets never ride the config.yaml RPC. */
    writeSecret: (env: string, value: string) => Promise<unknown>;
    failMessage: string;
    profile?: string | null;
}
/** Persist a plugin's manifest-declared settings: values through
 *  `plugins.manage settings` (the backend writes `plugins.entries.<key>.settings`
 *  with the same writer `ctx.set_config` uses), secrets through `writeSecret`.
 *  Patches the row from the RPC's refreshed copy so the form re-reads what
 *  landed. Returns whether everything saved. */
export declare function saveAgentPluginSettings(request: GatewayRequest, opts: SaveAgentPluginSettingsOptions): Promise<boolean>;
