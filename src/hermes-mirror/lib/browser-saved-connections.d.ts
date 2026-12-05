/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { DesktopConnectionsRegistry, DesktopRegistryConnection, DesktopRosterAgent, MirachApiRequest, MirachConnection } from '@/hermes-mirror/global';
import { type BrowserBootstrap } from '@/hermes-mirror/lib/browser-transport';
/**
 * This machine's saved gateway connections, browser side: the ONE list native Desktop keeps
 * (`hermes_cli/gateway_connections.py`), read and written over `/api/gateway-connections`, so the
 * Webapp's Settings → Gateways is Desktop's own Saved connections page and both see every change.
 *
 * Every request to a saved gateway goes to this same origin under `/api/relay/<connection id>`; the
 * serving gateway sends it on with the credential saved for that connection, as Desktop sends it
 * (`hermes_cli/webapp_relay_target.py`). So a saved connection is a bootstrap with that base path:
 * REST, file links and uploads reuse the serving gateway's transport unchanged. A relayed socket
 * carries only this gateway's one-use `relay_ticket`; the serving gateway mints the other gateway's
 * credential for each dial. The ids are the registry's own, the ones native Desktop routes by, so
 * profile routes, Bot Mode and group-chat records name the same gateway on both hosts.
 */
type Api = <T>(request: MirachApiRequest) => Promise<T>;
type ChangeReason = 'removed' | 'saved' | 'updated';
type Bridge = NonNullable<Window['hermesDesktop']['connections']>;
/** The sockets a relayed connection opens; each is admitted here by this gateway's relay ticket. */
export type RelayedSocketPath = '/api/audio/speak-stream' | '/api/audio/transcribe-stream' | '/api/host-terminal' | '/api/ws';
export declare function relayBasePath(bootstrap: BrowserBootstrap, connectionId: string): string;
/** *bootstrap* aimed at a saved gateway: same origin and sign-in, the relay's base path. */
export declare function relayBootstrap(bootstrap: BrowserBootstrap, connectionId: string): BrowserBootstrap;
/** Which connections changed between two snapshots, and how (the native `connections:changed` reasons). */
export declare function registryChanges(before: DesktopConnectionsRegistry | null, after: DesktopConnectionsRegistry): {
    connectionId: string;
    reason: ChangeReason;
}[];
export interface BrowserSavedConnections {
    /** A saved connection this page reaches through its gateway, or undefined (`local` included). */
    gateway: (connectionId: null | string | undefined) => DesktopRegistryConnection | undefined;
    /** The saved connections other than this machine's own, read fresh. */
    gateways: () => Promise<DesktopRegistryConnection[]>;
    /** The bootstrap a request for *connectionId* rides: the serving gateway's, or its relay's. */
    bootstrapFor: (connectionId: null | string | undefined) => BrowserBootstrap;
    /** A fresh socket URL on *connectionId* for *path*, admitted by a relay ticket minted for this dial. */
    socketUrl: (connectionId: string, path: RelayedSocketPath, profile?: null | string) => Promise<string>;
    connection: (connectionId: string, profile?: null | string) => MirachConnection;
    rosterAgents: (connectionId: string) => Promise<DesktopRosterAgent[]>;
    /** Whether *connectionId* serves *profile*, from the set its last inventory read reported. */
    serves: (connectionId: string, profile?: null | string) => boolean;
    /** Re-read *connectionId*'s inventory and, if it changed or went stale, its served set. Never throws. */
    refreshServed: (connectionId: string) => Promise<void>;
    /** The label this machine's own entry (`local`) carries in the list, once read. */
    localLabel: () => string | undefined;
    connections: Bridge;
}
/**
 * How long the roster waits for a saved gateway's profiles before listing it unreachable. One that
 * takes the connection and never answers would otherwise hold the switcher for a whole request timeout.
 */
export declare const RELAYED_ROSTER_TIMEOUT_MS = 8000;
export declare function createBrowserSavedConnections({ api, bootstrap }: {
    api: Api;
    bootstrap: BrowserBootstrap;
}): BrowserSavedConnections;
export {};
