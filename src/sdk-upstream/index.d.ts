/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * @hermes/plugin-sdk — THE plugin language. The vscode-module model: plugin
 * authors import exactly one module and get everything — they never touch
 * `@/…` internals (lint-fenced) and never need codebase access.
 *
 * Two delivery modes, one surface:
 *  - bundled (`src/plugins/<name>/`): the import resolves here via alias;
 *  - runtime-fetched (plugin host, next phase): the loader injects this same
 *    object as `window.__HERMES_PLUGIN_SDK__` and maps the import to it, so a
 *    published plugin builds against the types with the SDK marked external.
 *
 * Capability tiers (WoW-style):
 *  - `host.state.*` — READONLY app state (nanostore atoms; `.get()` or
 *    subscribe; `useValue` in React).
 *  - `host.*` actions — curated, safe verbs (toast, haptic).
 *  - `host.request` — the gateway JSON-RPC door; the plugin's real power,
 *    and the future seam for per-plugin capability grants.
 *  - `ui.*` — the design language, so plugin UI looks native by default.
 */
import { type ReadableAtom } from 'nanostores';
import type { ReactNode } from 'react';
import { type OpenSessionIntent } from '@/hermes-mirror/app/open-session';
import { setWorkspaceOwnerLabel, type WorkspaceNewSessionTarget } from '@/hermes-mirror/components/pane-shell/workspace-scope';
import { onGatewayEvent } from '@/hermes-mirror/contrib/events';
import type { WorkspaceMode } from '@/hermes-mirror/contrib/types';
import { type MirachGateway } from '@/hermes-mirror/hermes';
import { traceIdentityChange } from '@/hermes-mirror/lib/identity-trace';
import { completeMcpDesktopOAuth } from '@/hermes-mirror/lib/mcp-dashboard-oauth';
import { notify, notifyError } from '@/hermes-mirror/store/notifications';
import type { PaginatedSessions, UsageStats } from '@/hermes-mirror/types/hermes';
import { dropLeftoverProfilePrefs, warmProfile } from './profile-local';
import { type PluginProfileRequestOptions, type PluginProfileRoute } from './profile-request';
import { type ViewportRect } from './viewport';
/** Pane, status bar and titlebar slots; see `./areas` for the mount rules. */
export * from './areas';
/** The plugin authoring contract (`HermesPlugin`, `PluginContext`, `ctx.*` door types). */
export type * from './plugin-contract';
export type { PluginProfileRequestOptions, PluginProfileRoute } from './profile-request';
export interface PluginFocusedSessionOwner {
    connectionId: string;
    profile: string;
}
/** Ordinary session opens fail fast when their gateway or socket is dead. */
export declare const DEFAULT_SESSION_HYDRATION_TIMEOUT_MS = 20000;
/** Cold Bot profiles get a larger per-attempt budget to start their backend
 *  and paint durable history. Bot Mode opts into one retry, so its effective
 *  ceiling is two bounded attempts rather than an unbounded wait. */
export declare const BOT_CHAT_SESSION_HYDRATION_TIMEOUT_MS = 60000;
/** Ceiling on the paint-first "Syncing…" badge. The profile gate it waits on is
 *  not guaranteed to ever fire (see beginHydrationBackgroundSync), so the badge
 *  needs a bound of its own or it outlives the wake it describes. */
export declare const HYDRATION_SYNC_BADGE_TIMEOUT_MS = 30000;
export interface PluginOpenSessionOptions {
    awaitHydration?: boolean;
    expectHistory?: boolean;
    /** Always request a sequenced session.resume after the open, even when the
     *  surface already looks healthy. The healthy check trusts any non-empty
     *  cached transcript, so an explicit bot-switch re-open can paint a STALE
     *  snapshot kept by the session-states cache and skip the refresh entirely
     *  (#93604 — Bot Chat shows old messages until app restart). Resume is
     *  cheap and idempotent (the route-resume effect consumes redundant
     *  requests as no-ops), so callers who know the user explicitly navigated
     *  here set this to guarantee freshness. Only honored with awaitHydration. */
    forceResume?: boolean;
    hydrationTimeoutMs?: number;
    intent?: OpenSessionIntent;
    keepAllProfilesScope?: boolean;
    /** Refresh an already-on-screen surface IN PLACE — no navigation, no
     *  tile-minting, no focus steal. The canonical-chats re-resume
     *  (session.reclaimed, roster activity) is a BACKGROUND refresh: the user
     *  may be reading the Kanban board, a settings page, or another chat, and
     *  a background event must never take the route or the foreground away
     *  (issue 121874). The session is re-resolved (registry consultation,
     *  backend dial, transcript pull) and the transcript of whichever surface
     *  already holds it — its tile, or main when the route points at it — is
     *  refreshed exactly like the SDK's own hydration probe
     *  (`resumeTile(refreshTranscript)` / armed `requestSessionResume`). A
     *  session that is NOT on screen resolves silently with nothing re-opened;
     *  the next explicit open handles it. */
    refreshInPlace?: boolean;
    profile?: null | string;
    route?: PluginProfileRoute;
    workspaceMode?: WorkspaceMode;
    workspaceOwnerKey?: string;
    /** A cold profile backend can lose the hydration-timeout race once and still
     *  be fine on a second try. When set, a hydration timeout is retried
     *  internally before it reaches the caller or arms the core stranded-session
     *  overlay ($resumeExhaustedSessionId) — a caller-side retry can't do this
     *  itself because only this SDK layer sees $resumeExhaustedSessionId. */
    retryHydrationTimeoutOnce?: boolean;
    tabTitle?: string;
}
export interface PluginNewChatOptions {
    workspaceMode?: WorkspaceMode;
    workspaceOwnerKey?: string;
}
export declare const host: {
    state: {
        /** Runtime id of the active chat session (null on a fresh draft). */
        activeSessionId: ReadableAtom<string | null>;
        /** True from send until the first assistant payload on the focused chat. */
        awaitingResponse: ReadableAtom<boolean>;
        /**
         * True while the focused chat is working after a send. Covers the wait
         * for the first token and the stream that follows. Follows tile focus —
         * same signal the statusbar's busy pulse reads. A draft with no runtime
         * id uses the global flag.
         */
        busy: ReadableAtom<boolean>;
        /** Runtime session id → mid-turn. Not socket state; see `gateway`. */
        busyBySession: ReadableAtom<Record<string, boolean>>;
        /** Registry source that owns the active gateway, when source-scoped. */
        connectionId: ReadableAtom<string | null>;
        /** Active workspace cwd ('' when detached). */
        cwd: ReadableAtom<string>;
        /** Runtime id of the FOCUSED chat session — the interacted tile, else the
         *  primary. Prefer this over `activeSessionId` for any readout that
         *  should follow the user between tiles (context, tokens, cost). */
        focusedSessionId: ReadableAtom<string | null>;
        /** Connection-qualified owner of the focused chat. Prefer this for any
         *  readout or mutation where separate sources can share a profile name. */
        focusedSessionOwner: ReadableAtom<PluginFocusedSessionOwner | null>;
        /** Owner profile of the focused chat (session-row stamp, falling back to
         *  the gateway profile for drafts/uncached ids). Compatibility projection
         *  of `focusedSessionOwner`; use the complete owner for source routing. */
        focusedSessionProfile: ReadableAtom<string>;
        /** Stored (durable) id of the focused session — for navigation and
         *  session-list matching, where runtime ids don't survive reloads. */
        focusedStoredSessionId: ReadableAtom<string | null>;
        /** Live usage snapshot of the focused session (`context_used` /
         *  `context_max` / `context_percent`, token counts, `cost_usd`) —
         *  streamed by the backend, no RPC needed. Null while unresolved.
         *  The UsageStats-optional fields (context_*, cost_usd) arrive as the
         *  backend reports them, so read them with a fallback. */
        focusedUsage: ReadableAtom<UsageStats | null>;
        /** Gateway socket state: 'idle' | 'connecting' | 'open' | …. Not turn-busy. */
        gateway: ReadableAtom<string>;
        /** Current main model slug. */
        model: ReadableAtom<string>;
        /** Profile the live gateway is routed to. */
        profile: ReadableAtom<string>;
        /** Window geometry ({ width, height, narrow }). */
        viewport: ReadableAtom<ViewportRect>;
    };
    /** Read, update, and observe the allowlisted Desktop appearance preferences. */
    settings: {
        get<Key extends import("./settings").DesktopSettingKey>(key: Key): import("./settings").DesktopSettingValues[Key];
        set<Key extends import("./settings").DesktopSettingKey>(key: Key, value: import("./settings").DesktopSettingValues[Key]): void;
        subscribe<Key extends import("./settings").DesktopSettingKey>(key: Key, listener: (value: import("./settings").DesktopSettingValues[Key]) => void): () => void;
    };
    /** Toast into the app's notification stack. */
    notify: typeof notify;
    notifyError: typeof notifyError;
    /** Tail an app log file (`agent` / `errors` / `gateway` / `gui` / …). */
    logs: (params: {
        component?: string;
        file?: string;
        level?: string;
        lines?: number;
        search?: string;
    }) => Promise<import("@/hermes-mirror/hermes").LogsResponse>;
    /** Complete client-local MCP sign-in for a pinned bot profile, optionally
     *  installing its catalog entry first. Uses the same OAuth flow as Settings. */
    completeMcpOAuth: (options: Parameters<typeof completeMcpDesktopOAuth>[0] & {
        catalogPreset?: string;
    }) => Promise<import("../hermes-shim/api/mcp").McpOAuthFlow>;
    /** Navigate the app router (hash routes, e.g. '/command-center?section=system'). */
    navigate: (path: string) => void;
    warmProfile: typeof warmProfile;
    dropLeftoverProfilePrefs: typeof dropLeftoverProfilePrefs;
    /** Delete a profile THROUGH the desktop's teardown-routed REST path — the
     *  same door core surfaces use (DeleteProfileDialog). Electron intercepts
     *  the DELETE, tears down that profile's pool/primary backend first, and
     *  routes the follow-up request away from it, so a live (or hover-warmed)
     *  backend can't hold the profile dir open or respawn mid-delete and
     *  resurrect the directory (issue #52279). Plugins must prefer this over
     *  `cli.exec ['profile','delete',…]`, which bypasses that interception
     *  entirely. When the deleted profile was the live gateway's, the app is
     *  re-homed to the default profile — same semantics as the core dialog.
     *  Rejects with the backend's error when the delete fails. */
    deleteProfile: (profile: string | PluginProfileRoute) => Promise<void>;
    /** Registry connection id serving the gateway `host.request` currently hits
     *  — null for the local/legacy primary path. Roster UIs need this to tell
     *  "a row from the backend I'm already showing" apart from "a row from
     *  another source": two connections can both expose a 'default' profile,
     *  and matching by profile name alone duplicates every agent when the
     *  active gateway is a registered remote. Re-read per use — it changes on
     *  profile/agent swaps. */
    activeConnectionId: () => null | string;
    /** The registered connection list (labels, kinds, primary) — token bytes
     *  never included. Rejects on Desktop builds without the registry. */
    connections: () => Promise<{
        primary: boolean;
        id: string;
        kind: import("../types/hermes-connections").DesktopConnectionKind;
        label: string;
        url?: string;
        authMode?: "oauth" | "token";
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
    }[]>;
    /** The union agent roster across every registered connection: one row per
     *  (source, profile) with the pre-computed @name-device handle for
     *  duplicates. Sources that are unreachable (or ssh connect-on-demand)
     *  appear in `sources` with an error instead of failing the call. */
    agents: () => Promise<import("../hermes-mirror/global").DesktopAgentRoster>;
    /** Pre-dial an agent's socket on ITS source — the (connection, profile)
     *  analogue of warmProfile. Fire-and-forget, same semantics, same guarded
     *  resolver (prewarmProfileBackend): a pointer sweep across a
     *  multi-source roster must not spawn past the pool cap either.
     *  `undefined` is accepted alongside `null` because a roster row's
     *  `connectionId` is optional; both mean "no explicit source". */
    warmAgent: (connectionId: null | string | undefined, profile: string) => void;
    /** Activate an agent's gateway (dialing it if needed) so subsequent
     *  host.request calls hit that agent's backend. Goes through the store's
     *  serialized activation path so $connection / $activeGatewayProfile follow
     *  and rapid switches can't land out of order. The local source falls
     *  through to the profile path — single-source plugins keep working
     *  against older behavior unchanged. */
    ensureAgent: (connectionId: null | string | undefined, profile: string) => Promise<void>;
    /** Session-list mutations (pin, reorder, colour) — see `./sessions`. */
    sessions: {
        pin: (storedSessionId: string, pinned?: boolean, index?: number) => void;
        reorder: (ids: string[]) => void;
        reorderPinned: (ids: string[]) => void;
        setColor: (storedSessionId: string, color: null | string) => void;
    };
    /** Typed capabilities bridge — see `./bridge.ts`. `pluginDecisions` is
     *  read-only: plugin toggling stays in the app's Plugins tab. */
    skills: {
        list: (profile?: import("@/hermes-mirror/hermes").ProfileScope) => Promise<import("@/hermes-mirror/hermes").SkillInfo[]>;
        setEnabled: (name: string, enabled: boolean, profile?: import("@/hermes-mirror/hermes").ProfileScope) => Promise<{
            ok: boolean;
            name: string;
            enabled: boolean;
        }>;
    };
    toolsets: {
        list: (profile?: import("@/hermes-mirror/hermes").ProfileScope) => Promise<import("@/hermes-mirror/hermes").ToolsetInfo[]>;
        setEnabled: (name: string, enabled: boolean, profile?: import("@/hermes-mirror/hermes").ProfileScope) => Promise<{
            ok: boolean;
            name: string;
            enabled: boolean;
        }>;
    };
    profiles: {
        list: (scope?: import("@/hermes-mirror/hermes").ProfileScope) => Promise<import("@/hermes-mirror/hermes").ProfilesResponse>;
    };
    pluginDecisions: ReadableAtom<Record<string, boolean>>;
    /** Open a stored session the way core surfaces do. A plugin/Bot Mode open
     *  is navigation, not a workspace or chrome API-home switch —
     *  keepAllProfilesScope defaults true so `$activeGatewayProfile` /
     *  Sessions REST stay on the previous (usually launch) backend while the
     *  bot backend is dialed in the background. The bot forever-chat is hidden
     *  and would otherwise look like every session disappeared. Pass false to
     *  also scope chrome onto that profile and collapse the sidebar. */
    openSession: (storedSessionId: string, options?: PluginOpenSessionOptions) => Promise<void>;
    /** Open (or re-front) a plugin-rendered MAIN-AREA workspace tile — the same
     *  surface a session tile or a preview occupies: a closeable tab docked
     *  beside the main workspace, taking over the chat area when active. This is
     *  the generic main-view door for plugins whose surface is not a stored
     *  session (`openSession` stays the door for those). Re-opening the same
     *  `id` refreshes `render`/`title` in place and fronts the existing tab
     *  instead of stacking a duplicate. Returns a disposer that closes the tab;
     *  the tab's own Close (⌘W / strip ✕) routes through the same teardown and
     *  fires `onClose`. Feature-detect on older desktops
     *  (`typeof host.openWorkspace === 'function'`) and keep an in-panel
     *  fallback. */
    openWorkspace: (id: string, options: {
        dock?: {
            before?: null | string;
            pane: string;
            pos: "bottom" | "center" | "left" | "right" | "top";
        };
        headerVeto?: boolean;
        minWidth?: string;
        onClose?: () => void;
        render: () => ReactNode;
        title?: string;
        uncloseable?: boolean;
    }) => (() => void);
    /** Name a workspace owner on its tabs (a bot's display name). A canonical
     *  chat's STORED title is an identity the backend resolves by name; this is
     *  the caption shown for it. Feature-detect on older desktops. */
    setWorkspaceOwnerLabel: typeof setWorkspaceOwnerLabel;
    /** Switch the visible main-pane workspace without unregistering retained panes. */
    setWorkspaceScope: (mode: WorkspaceMode, ownerKey?: null | string, newSessionTarget?: WorkspaceNewSessionTarget | null) => boolean;
    /** Start a fresh chat draft, optionally pointed at another profile (its
     *  backend spins up in the background — same door the sidebar's per-profile
     *  "+" uses). */
    newChat: (profile?: null | string | PluginProfileRoute, options?: PluginNewChatOptions) => void;
    /** Front the tab a Bot Mode owner already has open — the tile that owner's
     *  zone last had active, else its most recent — and return that stored id;
     *  `null` when the owner has nothing open. A roster click asks this before
     *  resolving the canonical chat, so the tabs the user left (and the ones
     *  they closed) are respected. Presentation only: no gateway activation,
     *  no session create. Feature-detect on older desktops.
     *
     *  `isStaleTile` (hermes-agent#90102): the caller's reconciliation probe
     *  against backend truth. The tile bucket is a Local Storage cache — a
     *  persisted bot tile can name a session the backend has since superseded,
     *  and fronting it pinned the roster click to a stale finished session
     *  forever. Tiles the probe rejects are discarded (never fronted), so the
     *  caller falls through to its authoritative open path. */
    focusOpenWorkspaceSession: (workspaceOwnerKey: string, isStaleTile?: (tile: {
        storedSessionId: string;
        workspaceTabTitle?: string;
    }) => boolean, onlyStoredIds?: readonly string[]) => null | string;
    /** Reactive on-screen visibility of a contributed pane: true while it is in
     *  the layout tree, not dismissed/hidden, its zone un-minimized, AND holding
     *  its zone's active tab slot (a lone pane in its own zone counts). The
     *  contribution-scoped pane id is `<pluginId>:<paneId>`. Memoized per id —
     *  safe to call in render. Feature-detect on older desktops
     *  (`typeof host.paneVisibility === 'function'`). */
    paneVisibility: (paneId: string) => ReadableAtom<boolean>;
    /** Forget a persisted Close for a contributed pane so adoption puts it back
     *  where its dock hint says — WITHOUT fronting it or un-collapsing its zone
     *  (that is `revealPane`, for an explicit user action). For a pane a plugin
     *  registers conditionally (Bot Mode's Scheduled jobs pane exists only while
     *  Bot Mode is on screen), its re-registration is the only "show" the user
     *  ever performs, so a remembered Close would otherwise strand the pane until
     *  a full layout reset (#102224). Feature-detect on older desktops. */
    undismissPane: (paneId: string) => void;
    /** Reveal a contributed pane and its zone from an explicit user action. */
    revealPane: (paneId: string) => void;
    /** HEAR the gateway stream (message deltas, session lifecycle, tool
     *  activity, …) by event type — `'*'` for everything. Returns a disposer.
     *  Listeners are isolated; a throw can't affect app dispatch. A subscription
     *  made while your plugin's `register()` runs is retired with the plugin on
     *  unload/reload/disable; one made later (a timer, a socket callback) is
     *  yours to wire to `ctx.onDispose` — or use `ctx.onEvent`, which is
     *  tracked wherever it is called. */
    onEvent: typeof onGatewayEvent;
    /** Restart the backend gateway (progress surfaces in the core statusbar). */
    restartGateway: () => Promise<boolean>;
    /** One-shot system status snapshot (platforms, versions, …). */
    status: () => Promise<import("@/hermes-mirror/hermes").StatusResponse>;
    /** Credential-free routes across every current registry source. Identity is
     *  the (connectionId, profile) pair; endpoint/auth details stay in Electron. */
    profileRoutes: () => Promise<import("../hermes-mirror/global").DesktopPluginProfileRoute[]>;
    /** Gateway JSON-RPC through a credential-free route descriptor without
     *  foregrounding it. Passing a bare profile is the v1/local compatibility
     *  overload; registry callers must pass the descriptor so duplicate names
     *  remain unambiguous.
     *
     *  `timeoutMs` opts one call out of the pool's generic deadline (#93911: a
     *  method whose backend contract is minutes long, such as `bot_relay.deliver`,
     *  otherwise dies at 30s and reports an unclassified failure). Leave it unset
     *  to keep the default.
     *
     *  `options.spawnPriority: 'foreground'` marks the call as an explicit user
     *  action (a roster click opening a Bot Chat) so the dial that may cold-spawn
     *  the route's backend takes the pool's reserved interactive slot instead of
     *  queuing behind background roster hydration (#105104). `timeoutMs` stays
     *  the fourth positional argument so existing callers keep their shape; pass
     *  `undefined` there to set options alone. Default is 'background'. */
    requestProfile: <T>(route: PluginProfileRoute | string, method: string, params?: Record<string, unknown>, timeoutMs?: number, options?: PluginProfileRequestOptions) => Promise<T>;
    /** Pin a route's gateway socket open across repeated `requestProfile`
     *  calls (#93594: the bot-relay drain loop was dialing and tearing down a
     *  fresh WebSocket per registered connection per tick). Returns a once-only
     *  release. Local routes are exempt (no-op release): the host gateway's
     *  lifetime does not depend on renderer pins. Feature-detect on older desktops
     *  (`typeof host.retainProfileSocket === 'function'`). */
    retainProfileSocket: (route: PluginProfileRoute | string) => (() => void);
    /** Hold a route's pooled socket open across a multi-RPC, session-scoped
     *  sequence (#93602). Each requestProfile call is its own request lease, so
     *  a non-retained secondary socket closes at refcount 0 between calls — and
     *  the gateway reaps any runtime session that socket minted, failing the
     *  next RPC with 4001. Acquire before the first session-scoped RPC, release
     *  (idempotent) in a `finally`. An explicit user action can mark the retain
     *  foreground so a retired route takes the pool's reserved interactive
     *  slot. Feature-detect: older hosts lack this. */
    retainProfile: (route: PluginProfileRoute | string, options?: PluginProfileRequestOptions) => Promise<() => void>;
    /** Read persisted sessions from a profile's owning source without dialing
     *  that profile's gateway. The source primary opens state.db directly. */
    listPersistedSessions: (route: PluginProfileRoute | null, options: {
        profile: string;
        limit?: number;
    }) => Promise<PaginatedSessions>;
    /** Mutate the durable hidden flag through the source primary. Keeping the
     *  owner profile in the body (not request.profile) prevents Electron from
     *  starting a profile backend merely to reconcile persisted visibility. */
    setPersistedSessionHidden: (route: PluginProfileRoute | null, options: {
        sessionId: string;
        profile: string;
        hidden: boolean;
    }) => Promise<{
        ok: boolean;
        hidden: boolean;
    }>;
    /** Gateway JSON-RPC — sessions, config, skills, cron, kanban, everything
     *  the app itself uses. Lazy: resolves the LIVE socket per call. `timeoutMs`
     *  overrides the socket's 30 s default for RPCs that legitimately run longer
     *  (session.compress); unset keeps the default. */
    request: <T>(method: string, params?: Record<string, unknown>, timeoutMs?: number) => Promise<T>;
    /** The LIVE gateway instance for the active profile (null before the first
     *  socket opens). Most plugins want `host.request`; this exists for SDK
     *  components that take a `MirachGateway` prop directly (e.g. `ConnectorsTab`),
     *  which need the instance, not just a JSON-RPC door. Re-read per use — the
     *  active instance changes on a profile swap. */
    getGateway: () => MirachGateway | null;
    /** Change-only desktop.log line for multi-connection identity diagnostics
     *  (`[category win=…] tag detail`). Call as `host.traceIdentityChange?.(…)`. */
    traceIdentityChange: typeof traceIdentityChange;
    composer: {
        getDraft: (sessionId?: null | string) => Promise<null | string>;
        setDraft: (sessionId: null | string, text: string) => Promise<boolean>;
        insertText: (sessionId: null | string, text: string, opts?: {
            mode?: import("../hermes-mirror/app/chat/composer/focus").ComposerInsertMode;
        }) => Promise<boolean>;
        submit: (sessionId: null | string, text: string) => boolean;
        focus: (sessionId?: null | string) => void;
    };
    /** Chromium's custom spell-check dictionary, one validated word per call. */
    spellcheck: {
        addWord: (word: string) => Promise<boolean>;
        removeWord: (word: string) => Promise<boolean>;
    };
    /** Language packs: `host.i18n.registerAppLocale(id, { endonym, rtl?,
     *  translations })` adds a whole UI language at runtime (see `sdk/i18n.ts`);
     *  `host.i18n.languageOptions()` lists what the switcher shows. */
    i18n: {
        registerAppLocale: (id: string, registration: import("@/i18n").AppLocaleRegistration) => (() => void);
        languageOptions: () => import("@/i18n").LanguageOption[];
    };
};
export type { DesktopSettingKey, DesktopSettingValues } from './settings';
export type { ViewportRect } from './viewport';
/** THE whole Capabilities surface (Skills / Tools / MCP tabs, installed
 *  lists, full-skill detail pane, embedded hub picker with one-click
 *  installs). For plugin dialogs pass `embedded` (tab state stays local —
 *  never touches the page router) and `fixedProfile` to pin every tab to one
 *  bot's backend; the internal profile selector hides itself. Add
 *  `fixedConnection` (registry connection id) to pin a bot living on another
 *  registered gateway — probe `CapabilitiesView.supportsFixedConnection` first;
 *  builds without it would route the pin to the ACTIVE gateway. Bot Mode's
 *  Advanced section is the reference consumer. */
export { CapabilitiesView } from '@/hermes-mirror/app/capabilities';
/** THE Connectors tab core Capabilities renders — managed apps, the user's
 *  own MCP servers, plugin servers and the catalog, with per-server enable,
 *  sign-in and live probes. Renders anywhere under the app router (a plugin
 *  dialog); pass a live `gateway` (see `host.getGateway()`) and the `profile`
 *  to scope it to one bot. */
export { ConnectorsTab } from '@/hermes-mirror/app/capabilities/connectors/connectors-tab';
export { COMPOSER_AREAS, type ComposerAtCompletionItem, type ComposerAtCompletionSource, type ComposerAttachmentProvider, type ComposerContextMenuAction, type ComposerContextMenuContext, type ComposerContextMenuItem, type ComposerContextMenuProvider, type ComposerMiddleware, type ComposerModelPillContext, type ComposerModelPillProvider } from '@/hermes-mirror/app/chat/composer/contrib';
/** The main composer's surface pieces, so a plugin composer (Bot Mode rooms) reads as the
 *  same input: the ring, the fill layer behind the editor, and the ghost / primary icon buttons. */
export { GHOST_ICON_BTN, PRIMARY_ICON_BTN } from '@/hermes-mirror/app/chat/composer/control-classes';
/** THE session status dot — the one primitive the sidebar row, the pane tabs
 *  and the session switcher render, so a session's status can never disagree
 *  between surfaces. Pass the STORED session id and it resolves the rest
 *  itself: the live state (needs-input / working / stalled / background /
 *  unread / draft / idle) and the project color. Never hand-roll a status
 *  circle beside it — a plugin's own dot inverts core's color vocabulary the
 *  moment either side moves. */
export { SessionStatusDot, type SessionStatusDotProps } from '@/hermes-mirror/app/chat/session-status-dot';
/** The sidebar row's leading cell — the fixed box a dot, icon or handle sits in.
 *  Reserve it and your label starts on the same left edge as every session row
 *  above you; spell the classes yourself and the row drifts. The session row is
 *  canonical; `row-geometry.ts` explains what each measurement belongs to. */
export { SidebarRowLead } from '@/hermes-mirror/app/chat/sidebar/chrome';
/** One glyph per gateway kind — device, cloud, terminal, network. The statusbar
 *  switcher, the fleet profile rail and any plugin rail listing gateways share
 *  it, so a connection looks the same wherever it is named. */
export { ConnectionGlyph } from '@/hermes-mirror/app/chat/sidebar/connection-glyph';
export { SIDEBAR_ROW_LEAD, SIDEBAR_TRUNCATED_LEADING } from '@/hermes-mirror/app/chat/sidebar/row-geometry';
export { PALETTE_AREA, type PaletteContribution } from '@/hermes-mirror/app/command-palette/contrib';
/** Page-owned header control (the kanban board switcher): projected into the
 *  workspace page header when the page renders in the workspace pane, and
 *  rendered inline, in place, anywhere else (a split route tile). Prefer it
 *  over a raw `<Contribute area={WORKSPACE_PAGE_HEADER_AREA}>`, which nothing
 *  paints outside the workspace pane. */
export { WorkspacePageHeaderControl } from '@/hermes-mirror/app/contrib/workspace-page-header';
/** THE overdue test for a cron job's `next_run_at`: non-null once the stored slot
 *  sits past the scheduler grace and the job is expected to fire. Every surface
 *  that prints a next run switches its label on this (`t.cron.next` →
 *  `t.cron.overdueSince`) so a dead scheduler never reads as "Next: 7 hr ago". */
export { nextRunOverdueMs } from '@/hermes-mirror/app/cron/job-state';
/** Master-detail components for pane content; the overlay-bound Panel root is deliberately private. */
export { PanelAction, PanelAddButton, PanelBlock, PanelBody, PanelDetail, PanelEmpty, PanelHeader, PanelList, PanelListRow, type PanelMenuItem, PanelMeta, type PanelMetaRow, PanelPill, type PanelPillTone, PanelRowMenu, PanelSectionLabel } from '@/hermes-mirror/app/overlays/panel';
export { type ProfileGroupHeaderContribution, type ProfileGroupRoute, type RouteContribution, ROUTES_AREA, type SidebarNavContribution, WORKSPACE_PAGE_HEADER_AREA, } from '@/hermes-mirror/app/routes';
/** Appearance settings' plugin seam: register a render contribution at
 *  `APPEARANCE_AREAS.extra` to add controls at the end of the Appearance page.
 *  `ColorSwatches` is the app's own swatch grid (profile rail / project dialog
 *  look) — use it for colour picking instead of driving app widgets through
 *  React internals; pair it with `host.sessions.setColor` for session colours. */
export { APPEARANCE_AREAS } from '@/hermes-mirror/app/settings/appearance-contrib';
/** THE settings rows: `ListRow` is label + description with the control beside
 *  it (wide) or under it (narrow); `ToggleRow` is the one on/off row — a Switch,
 *  never an Off/On pill pair. Use them for preference rows in plugin panes and
 *  dialogs so they line up with core Settings. */
export { ListRow, ToggleRow } from '@/hermes-mirror/app/settings/primitives';
/** THE full per-toolset config panel core Settings renders — provider picker,
 *  env vars / API keys, model catalog picker, and post-setup runners. Route-
 *  decoupled (the "manage keys" deep link is a no-op outside the router); pass
 *  `toolset`, optional `onConfiguredChange`, and an optional `profile`. */
export { ToolsetConfigPanel } from '@/hermes-mirror/app/settings/toolset-config-panel';
/** THE model catalog menu — the same searchable, provider-grouped, family-
 *  collapsing picker the chat composer uses, including the per-row
 *  thinking/effort/fast submenu. Drive it with a `ModelMenuController`: the
 *  menu renders and navigates, your controller decides what a selection MEANS
 *  (write to a session, hold a per-task override, …). Never fork it — a copy
 *  drifts from the composer the first time either side changes. */
export { ModelCatalogMenu, type ModelChoice, ModelMenuCloseContext, type ModelMenuController } from '@/hermes-mirror/app/shell/model-catalog-menu';
/** Per-model marks inside that same menu: register a `MODEL_MENU_ROW_AREA`
 *  data contribution whose `decorate({ provider, model, label })` returns
 *  `{ icon?, badge? }` (or `null`). Core paints the leading icon slot and a
 *  trailing badge chip; per slot the first usable answer wins, and a throwing
 *  decorator is skipped. Never patch the menu's rows yourself. */
export { MODEL_MENU_ROW_AREA, type ModelMenuRowContext, type ModelMenuRowContribution, type ModelMenuRowDecoration } from '@/hermes-mirror/app/shell/model-menu-row-decorations';
export type { StatusbarItem } from '@/hermes-mirror/app/shell/statusbar-controls';
export type { TitlebarTool } from '@/hermes-mirror/app/shell/titlebar-controls';
/** Canonical raw message renderer: applies Desktop message transforms (including
 * `MEDIA:` delivery directives) and the same rich Markdown/media components as
 * core chat. Prefer this over raw Streamdown for transcript-style messages. */
export { MessageTextContent } from '@/hermes-mirror/components/assistant-ui/markdown-text';
export { composerInputBacking, composerSurfaceRing } from '@/hermes-mirror/components/chat/composer-dock';
/** The oversized Collapse lettering an empty chat is titled with — core writes
 *  "HERMES AGENT" with it, a `chat.empty` contribution writes its own name. */
export { Wordmark } from '@/hermes-mirror/components/chat/wordmark';
/** Pane placement roles. `'floating'` is the one NON-tiling value: the pane is
 *  excluded from the layout tree and rendered as a fixed, draggable card above
 *  it — it takes no width from any zone, has no tab, and can't be docked.
 *  Pair it with `anchor` (spawn corner, default `'top-right'`) plus
 *  `width`/`height`. */
export type { FloatingAnchor } from '@/hermes-mirror/components/pane-shell/tree/renderer/floating-rect';
export { StatusDot, type StatusTone } from '@/hermes-mirror/components/status-dot';
export { Badge } from '@/hermes-mirror/components/ui/badge';
export { Button } from '@/hermes-mirror/components/ui/button';
export { Checkbox } from '@/hermes-mirror/components/ui/checkbox';
export { Codicon } from '@/hermes-mirror/components/ui/codicon';
/** THE color picker — swatch grid plus a clear row that means "back to the
 *  deterministic color". Feed it `PROFILE_SWATCHES` so a hand-picked color
 *  shares the generated palette's saturation and lightness; a bespoke grid of
 *  literal hex drifts off-theme the moment the palette moves. */
export { ColorSwatches } from '@/hermes-mirror/components/ui/color-swatches';
export { ConfirmDialog } from '@/hermes-mirror/components/ui/confirm-dialog';
export { ContextMenu, ContextMenuCheckboxItem, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from '@/hermes-mirror/components/ui/context-menu';
export { CopyButton } from '@/hermes-mirror/components/ui/copy-button';
export { DecodeText } from '@/hermes-mirror/components/ui/decode-text';
export { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/hermes-mirror/components/ui/dialog';
/** The caret every collapsible section in core uses — points right when closed
 *  and rotates down when open, so the motion matches the rest of the app. Swap
 *  a hand-written `chevron-down`/`chevron-right` ternary for this. */
export { DisclosureCaret } from '@/hermes-mirror/components/ui/disclosure-caret';
export { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/hermes-mirror/components/ui/dropdown-menu';
export { EmptyState } from '@/hermes-mirror/components/ui/empty-state';
export { ErrorState } from '@/hermes-mirror/components/ui/error-state';
export { FadeScroll } from '@/hermes-mirror/components/ui/fade-scroll';
export { GlyphSpinner } from '@/hermes-mirror/components/ui/glyph-spinner';
export { Input } from '@/hermes-mirror/components/ui/input';
export { Kbd } from '@/hermes-mirror/components/ui/kbd';
/** The app's canonical loader (animated curves; `lemniscate-bloom` for long
 *  page loads) — the same one every core page uses. */
export { Loader, type LoaderType } from '@/hermes-mirror/components/ui/loader';
export { LogView } from '@/hermes-mirror/components/ui/log-view';
export { Popover, PopoverContent, PopoverTrigger } from '@/hermes-mirror/components/ui/popover';
/** Full-row / region click target. Imposes NO styling — the caller keeps its own
 *  layout classes — it just bakes in `type="button"` and a stable `data-slot`.
 *  Use it for rows and regions; `Button` is for ordinary compact actions. */
export { RowButton } from '@/hermes-mirror/components/ui/row-button';
/** The sanctioned embed primitive for external web content: a sandboxed
 *  iframe (opaque origin, `allow-scripts` by default) — never a raw
 *  `<webview>`, which would land on the app's own preview partition. */
export { SandboxedFrame, type SandboxedFrameProps } from '@/hermes-mirror/components/ui/sandboxed-frame';
export { ScrollArea } from '@/hermes-mirror/components/ui/scroll-area';
export { SearchField } from '@/hermes-mirror/components/ui/search-field';
export { SegmentedControl } from '@/hermes-mirror/components/ui/segmented-control';
export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/hermes-mirror/components/ui/select';
export { Separator } from '@/hermes-mirror/components/ui/separator';
export { Skeleton } from '@/hermes-mirror/components/ui/skeleton';
export { Switch } from '@/hermes-mirror/components/ui/switch';
export { Tabs, TabsList, TabsTrigger } from '@/hermes-mirror/components/ui/tabs';
export { Textarea } from '@/hermes-mirror/components/ui/textarea';
export { Tip, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/hermes-mirror/components/ui/tooltip';
export type { GatewayEventListener } from '@/hermes-mirror/contrib/events';
/** Mount-scoped contribution: while the rendering component is mounted, its
 *  children render in the target area's slot; unmount disposes it. Use for
 *  page-owned chrome (a page's titlebar control leaves with the page) —
 *  `ctx.register` stays the door for permanent contributions. Namespace the
 *  id with your plugin slug (`kanban:board-switcher`). */
export { Contribute, type ContributeProps } from '@/hermes-mirror/contrib/react/contribute';
/** Settings ▸ Plugins entries (`ctx.registerSettingsPage`); `pluginSettingsHref` deep-links one. */
export { pluginSettingsHref, SETTINGS_PLUGINS_AREA } from '@/hermes-mirror/contrib/settings-pages';
export type { Contribution } from '@/hermes-mirror/contrib/types';
/** The live gateway instance type — for typing the `gateway` prop `ConnectorsTab`
 *  takes; obtain the instance from `host.getGateway()`. */
export type { MirachGateway } from '@/hermes-mirror/hermes';
/** Grab-to-pan for overflow containers (boards, timelines, wide tables) —
 *  the shared scrub primitive; don't hand-roll drag-to-scroll. */
export { type GrabScroll, useGrabScroll } from '@/hermes-mirror/hooks/use-grab-scroll';
/** Localized copy. `useI18n` reuses the app's strings; `usePluginI18n(id)` +
 *  `ctx.i18n.register` let a plugin ship its OWN locale bundles, scoped like
 *  `ctx.storage` and resolved against the app's active locale — no core edit.
 *  `translateNow` is the one-shot form for the places a hook can't reach —
 *  notably a `ctx.register` pane `title`, which is read at registration time
 *  and is why plugin pane titles otherwise strand as hardcoded English. It
 *  samples the locale at call time, so React should still use the hooks. A
 *  pane whose label must track the locale pairs that `title` with
 *  `data.tabTitle: () => <LocalizedTabTitle select={t => ...} />`. */
export { type AppLocaleRegistration, type BundledLocale, type LanguageOption, type Locale, LocalizedTabTitle, type PluginI18n, type PluginLocaleBundles, type PluginMessages, type PluginMessageValue, type PluginTranslate, translateNow, useI18n, usePluginI18n } from '@/i18n';
/** THE way to run a decorative rAF animation (avatars, shimmer, sprites):
 *  fps budget + hidden/minimized/unfocused pause + idle dormancy + teardown.
 *  Plugins must route animation clocks through this instead of raw rAF loops
 *  so a disabled plugin or an empty roster costs zero frames. */
export { type BudgetedLoop, type BudgetedLoopOptions, createBudgetedLoop } from '@/hermes-mirror/lib/budgeted-loop';
/** The blank transcript as a contribution area: claim the sessions you own and
 *  render what stands in the gap. Core's own splash keeps a fresh draft. */
export { CHAT_EMPTY_AREA, type ChatEmptyContribution, type ChatEmptyProps } from '@/hermes-mirror/lib/chat-empty';
/** Whose chat is open, as a contribution area (bot chats claim "Bot Chat" and
 *  replace it with the bot's name + face). First claim wins. */
export { CHAT_HEADER_IDENTITY_AREA, type ChatHeaderIdentity, type ChatHeaderIdentityContribution, type ChatHeaderIdentityProps } from '@/hermes-mirror/lib/chat-header-identity';
/** THE copy-to-clipboard path (CopyButton's): Electron's IPC first, the Clipboard API, and a
 *  selection copy where an insecure origin has no Clipboard API. Never call
 *  `navigator.clipboard.writeText` directly. */
export { writeClipboardText } from '@/lib/clipboard';
/** THE confirm flow for guarded model switches — when a gateway model-switch
 *  RPC answers `confirm_required` (data-policy / expensive-model guard),
 *  route it through this shared applier instead of forking a per-surface
 *  dialog: it asks through the app's ConfirmDialog (Switch anyway / Keep
 *  current model) and only a confirmed answer resends with
 *  `confirm_expensive_model: true` (#95293, #112458). */
export { type GuardedModelSwitchResult, surfaceModelSwitchConfirm, type SurfaceModelSwitchConfirmOptions } from '@/hermes-mirror/lib/guarded-model-switch';
export { triggerHaptic as haptic } from '@/lib/haptics';
export type { HermesOpenTarget } from '@/hermes-mirror/lib/hermes-open-target';
/** The app's lucide icon set (RefreshCw, LayoutDashboard, Activity, …). */
export * as icons from '@/lib/icons';
/** IME-aware Enter: true only for a real submit Enter, never a CJK composition
 *  commit (`isComposing` or the legacy keyCode 229). Use it on every plugin
 *  text field whose bare Enter performs an action. */
export { isSubmitEnter } from '@/hermes-mirror/lib/ime';
export { type KeybindContribution, KEYBINDS_AREA, PLUGIN_APP_ACTIONS } from '@/hermes-mirror/lib/keybinds/actions';
export { formatModifierToken } from '@/hermes-mirror/lib/keybinds/combo';
/** A `Map` with a ceiling, for the module-level caches a plugin keeps across
 *  a renderer that stays open for days. Only for values that can be
 *  regenerated — eviction costs a recompute or a refetch, never correctness. */
export { LruCache } from '@/hermes-mirror/lib/lru-cache';
/** Capture a gateway file download alongside a REST read (see the SDK guide). */
export { captureGatewayFileDownload } from '@/hermes-mirror/lib/media';
/** True when a saved provider id names this `model.options` row: its slug,
 *  display name, or a custom-provider alias (`custom:<key>` vs the bare key). */
export { catalogProviderMatches } from '@/hermes-mirror/lib/model-options';
/** The app's deterministic identity color for a name (profiles, assignees,
 *  authors), its translucent tag fill, and the curated picker swatches — so
 *  plugin-rendered identities read the same hue as everywhere else. The
 *  swatches share the deterministic palette's saturation/lightness, so a
 *  hand-picked color still sits with the generated ones; reach for them
 *  instead of literal hex, which can't follow the theme. */
export { PROFILE_SWATCHES, profileColor, profileColorSoft } from '@/lib/profile-color';
/** The shared client itself, for invalidation OUTSIDE React (e.g. a
 *  `ctx.socket` frame invalidating a query). Inside components keep using
 *  `useQueryClient`. */
export { queryClient } from '@/hermes-mirror/lib/query-client';
/** Compact labels for the reasoning levels exported from @hermes/shared, so a
 *  plugin surfacing a thinking depth uses the same spelling as the app. */
export { reasoningEffortLabel } from '@/hermes-mirror/lib/reasoning-effort';
/** The app's own gateway-readiness evaluation (setup.status +
 *  setup.runtime_check, reconciled) — pass `host.request`. Don't hand-roll
 *  readiness from raw RPC shapes. */
export { evaluateRuntimeReadiness, type RuntimeReadinessResult } from '@/hermes-mirror/lib/runtime-readiness';
/** Row-decoration slots: register a `data` contribution with a `render` for
 *  `SESSION_ROW_AREAS.leading` / `.trailing` to decorate sidebar session rows
 *  (the props carry the row's stored session id). */
export { SESSION_ROW_AREAS, type SessionRowSlotContribution, type SessionRowSlotProps } from '@/hermes-mirror/lib/session-row-slots';
/** A sibling WebSocket beside the route's `/api/ws` (voice PCM, Bot Screen RFB):
 *  same origin, same auth resolution as chat. */
export { resolveSiblingWsUrl, type SiblingWsRoute } from '@/hermes-mirror/lib/sibling-ws-url';
/** Canonical time formatting — every surface pulls from here so timestamps read
 *  the same app-wide. For a row's AGE, bucket with `coarseElapsed` and render
 *  the compact suffixes (`t.sidebar.row.ageMin` → "52m"), which is what the
 *  session rows beside you do; `formatAgo` is the same buckets with an " ago"
 *  suffix. `relativeTime` is the bidirectional Intl form ("in 14 hr") — use it
 *  for a scheduled next-run, not for an age. */
export { type AgoLabels, coarseElapsed, fmtDateTime, fmtDayTime, formatAgo, relativeTime } from '@/hermes-mirror/lib/time';
/** The transcript as a contribution area: register a named `::directive{...}`
 *  and the model can render your component inline in assistant messages. */
export { TRANSCRIPT_DIRECTIVE_AREA, type TranscriptDirectiveContribution, type TranscriptDirectiveProps } from '@/hermes-mirror/lib/transcript-directives';
export { cn } from '@/lib/utils';
export { gatewayActivationEpoch } from '@/hermes-mirror/store/gateway';
/** THE unread store behind `SessionStatusDot`'s emerald dot. A plugin that
 *  learns out-of-band that a session produced something the user hasn't seen
 *  (a roster poll's activity watermark, say) writes HERE rather than keeping
 *  its own unread map — core's dot only paints what this store claims, and a
 *  parallel map means a second badge that drifts. Works for sessions core
 *  cannot see: a hidden session is never in the session list, so the backend
 *  watermark can never claim it, but the transient marker resolves to the id
 *  you pass. Key every call by the SAME stored id you hand the dot.
 *  `markSessionUnreadFinished` lights it, `ackStoredSessionId` clears it when
 *  the user opens the session, `forgetSessionUnread` drops it when the session
 *  is gone. Pass the owning profile — a hidden session has no row to read it
 *  from, and the persisted half is bucketed per profile. */
export { ackStoredSessionId, markSessionUnreadFinished } from '@/hermes-mirror/store/session-unread';
/** `sidebarNav.prefs`: hide / re-order the sidebar's nav rows by CONTRIBUTING a
 *  preference (union of hides, `capabilities` never hidden; the first order
 *  in registry area order — lowest `order`, then registration — wins). A
 *  contribution, not a `host.sidebar` verb, so it is attributed and dropped
 *  on disable. */
export { SIDEBAR_NAV_PREFS_AREA, type SidebarNavPrefsContribution } from '@/hermes-mirror/store/sidebar-nav';
/** Live accent override — set a hex and the ACTIVE theme repaints with its
 *  accent family re-seeded from it (see `retintTheme`); `null` restores the
 *  authored palette. Deliberately not persisted: it is an authoring knob, not
 *  a setting, so a plugin that sets it must clear it on dispose. */
export { $accentOverride } from '@/hermes-mirror/themes/accent-override';
/** OKLCH colour maths, for anything deriving a palette rather than hardcoding
 *  one: perceptual conversion, the sRGB gamut boundary, and hue-stable
 *  blending. `readableOn` is the SDK's public name for the desktop's ink pick
 *  (`#161616` or `#ffffff`, whichever measures better on the background). */
export { hexToOklch, hueDelta, maxChroma, mixOklab, normalizeHex, type Oklch, oklchToHex, readableInk as readableOn, } from '@/hermes-mirror/themes/color';
/** The painted theme, its name, and the appearance it resolved to — plus
 *  `setTheme` / `setMode` to change it from a component. */
export { useTheme } from '@/hermes-mirror/themes/context';
export { retintTheme } from '@/hermes-mirror/themes/retint';
export type { DesktopTheme, DesktopThemeColors } from '@/hermes-mirror/themes/types';
export { THEMES_AREA } from '@/hermes-mirror/themes/user-themes';
export type { StatusResponse } from '@/hermes-mirror/types/hermes';
/** Public SDK name for the shared gateway wire event; kept stable for plugins. */
export type { GatewayEvent as RpcEvent } from '@hermes/shared';
/** Bot Screen wire shapes, generated from `tui_gateway/contracts/display.py`. */
export type { DisplayLease, DisplayObserveResult, DisplayStatus, DisplayThumbnailResult } from '@hermes/shared';
/** Profile creation and session rows, generated from `tui_gateway/contracts`. */
export type { ProfilesCreateResult, ProfileSessionPreview, SessionListRow } from '@hermes/shared';
/** THE compact-number formatter — every user-facing count/token figure goes
 *  through here (1230 → "1.2k", 1_500_000 → "1.5M"). Don't hand-roll `/1000`. */
export { compactNumber } from '@hermes/shared';
/** THE id minter: a v4 UUID on every origin. `crypto.randomUUID` exists only in secure contexts,
 *  so a Webapp opened over plain HTTP from another machine has none. */
export { randomUuid } from '@hermes/shared';
/** Hermes' reasoning levels, so a plugin surfacing a thinking depth uses the
 *  same scale as the rest of the app (labels: `reasoningEffortLabel`). */
export { DEFAULT_REASONING_EFFORT, REASONING_EFFORTS, type ReasoningEffort, } from '@hermes/shared';
/** WCAG contrast, from the sRGB primitives shared with the TUI (`null` for
 *  an unparseable colour, never a fake 0). */
export { contrastRatio } from '@hermes/shared/color';
/** Subscribe a component to a `host.state` atom. */
export { useStore as useValue } from '@nanostores/react';
/** The app's data-fetching layer. Plugins share the ONE QueryClient mounted at
 *  the app root, so their queries cache, dedupe, poll (`refetchInterval`), and
 *  invalidate exactly like core screens — no hand-rolled atoms or polls. */
export { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
/** Deterministic soft-body avatars from any string (name → face). String
 *  renderer for rasterization; React component for live rendering. */
export { blobatar as blobatarSvg } from 'blobatar/blob';
export { Blobatar } from 'blobatar/react';
/** Plugin-local reactive state (share between a trigger and its panel, poll
 *  loops, cross-component signals) — the same primitive `host.state` uses. */
export { atom, computed } from 'nanostores';
/** Markdown renderer (same pipeline core chat surfaces use) so plugins render
 *  message text as a preview instead of raw Markdown source. */
export { Streamdown } from 'streamdown';
