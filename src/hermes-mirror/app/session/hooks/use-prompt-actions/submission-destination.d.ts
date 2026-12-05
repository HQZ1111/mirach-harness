/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type SessionOwnerScope } from '@/hermes-mirror/store/session-request-router';
import type { GatewayRequest } from './utils';
export interface SubmissionDestination {
    readonly scopeKey: string;
    readonly owner: SessionOwnerScope;
    readonly requestGateway: GatewayRequest;
}
/** Capture before preprocessing, not when the prepared payload finally sends.
 * Unknown legacy owners may use the existing dispatcher only while its ambient
 * connection/profile is unchanged; a write must never fall to a new socket. */
export declare function captureSubmissionDestination(sessionId: string | null | undefined, request: GatewayRequest, restoredOwner?: {
    owner: SessionOwnerScope;
}): SubmissionDestination;
/** A fresh draft had no owner at entry, so it held the ambient socket. The
 * create it performed published the chat's exact owner; a profile activation
 * settling during that create moves the ambient authority, not this session.
 * Without a published owner the entry guard still decides. */
export declare function destinationAfterCreate(destination: SubmissionDestination, sessionId: string, request: GatewayRequest): SubmissionDestination;
/** A draft created outside this submit (slash kickoff) had no owner at entry.
 * Journal its published route only if it is the SAME captured authority. */
export declare function sameAuthorityPublishedOwner(destination: SubmissionDestination, sessionId: null | string | undefined, request: GatewayRequest): SessionOwnerScope;
