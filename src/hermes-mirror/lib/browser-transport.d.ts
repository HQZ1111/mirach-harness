/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { MirachApiRequest } from '@/hermes-mirror/global';
export interface BrowserBootstrap {
    authRequired: boolean;
    basePath: string;
    /** Webapp on an unauthenticated bind: the operator's launch link is the only credential source. */
    privateSession: boolean;
    token: string;
}
export declare const GATEWAY_TICKET_MINT_TIMEOUT_MS = 20000;
export declare class BrowserApiError extends Error {
    readonly body: string;
    readonly status: number;
    readonly statusText: string;
    constructor(status: number, body: string, statusText?: string);
}
export declare class BrowserTimeoutError extends Error {
    readonly timeoutMs: number;
    constructor(path: string, timeoutMs: number, options?: {
        cause?: unknown;
    });
}
export declare class BrowserNetworkError extends Error {
    constructor(path: string, options?: {
        cause?: unknown;
    });
}
export declare class BrowserReauthRequiredError extends Error {
    readonly loginUrl: string;
    readonly needsOauthLogin = true;
    constructor(message: string, loginUrl: string);
}
export declare function browserBootstrap(): BrowserBootstrap | null;
export declare function endpointUrl(path: string, basePath: string, profile?: null | string): URL;
/** A socket URL on this origin; its only credential is a one-use ticket, never the session token. */
export declare function websocketUrl(basePath: string, path: string, credential: {
    ticket?: string;
}, profile?: null | string): string;
export declare function navigateToBrowserLogin(error: BrowserReauthRequiredError): void;
interface BrowserFetchRequest {
    body?: BodyInit;
    headers?: HeadersInit;
    method?: string;
    path: string;
    profile?: null | string;
    signal?: AbortSignal;
    timeoutMs?: number;
}
export declare function browserFetch(bootstrap: BrowserBootstrap, request: BrowserFetchRequest): Promise<{
    response: Response;
    text: string;
}>;
/** A gateway route's body as a Blob, for a download a ticketed link cannot reach. */
export declare function browserFetchBlob(bootstrap: BrowserBootstrap, request: {
    path: string;
    profile?: null | string;
}): Promise<Blob>;
export declare function browserApi<T>(bootstrap: BrowserBootstrap, request: MirachApiRequest, options?: {
    signal?: AbortSignal;
}): Promise<T>;
export interface FileEndpointQuery {
    path: string;
    profile?: null | string;
    session_id?: string;
}
/**
 * Where each ticketed file URL reads. A download uses the workspace route native Desktop downloads
 * with, which reads an SSH-backed profile's files on that machine, like the file tree that lists
 * them; media plays through the managed stream route.
 */
export declare const FILE_ENDPOINTS: {
    readonly download: "/api/fs/download";
    readonly stream: "/api/files/stream";
};
/**
 * URL for a download link or media element, which cannot send the session
 * header. Gated hosts authenticate it with the same-origin cookie. A token
 * session mints a ticket bound to this exact route and query: the session
 * token grants host shells, so it must never reach download history or a
 * copyable media address.
 */
export declare function fileEndpointUrl(bootstrap: BrowserBootstrap, route: 'download' | 'stream', query: FileEndpointQuery): Promise<URL>;
/**
 * The sockets a Webapp page dials, each with a one-use ticket minted for that socket alone by an
 * authenticated request on this same origin (the session header on a loopback Webapp, the sign-in
 * cookie on a gated host), so the session token never rides a socket URL that logs, history and
 * proxies keep. Each maps to its name in `POST /api/webapp/socket-ticket?socket=`.
 */
declare const TICKET_SOCKETS: {
    readonly '/api/audio/speak-stream': "speak-stream";
    readonly '/api/audio/transcribe-stream': "transcribe-stream";
    readonly '/api/host-terminal': "host-terminal";
    readonly '/api/ws': "gateway";
};
export type TicketSocketPath = keyof typeof TICKET_SOCKETS;
export type AudioSocketPath = '/api/audio/speak-stream' | '/api/audio/transcribe-stream';
/**
 * Socket *path*'s URL for one dial, carrying a ticket minted for it alone; a failed mint is the
 * reason to show. The gateway socket's mint also checks *profile*, and its `native_dial` makes the
 * client speak the gateway's canonical contract and move the ticket into the socket's subprotocol.
 */
export interface TicketedWebsocketUrlOptions {
    signal?: AbortSignal;
    timeoutMs?: number;
}
export declare function ticketedWebsocketUrl(bootstrap: BrowserBootstrap, path: TicketSocketPath, profile?: null | string, options?: TicketedWebsocketUrlOptions): Promise<string>;
/** The credential-free canonical socket URL a browser connection descriptor reports. */
export declare function gatewaySocketUrl(bootstrap: BrowserBootstrap, profile?: null | string): string;
export {};
