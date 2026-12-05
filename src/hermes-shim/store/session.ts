/**
 * `@/store/session` shim — the session/connection state the capabilities page
 * reads.
 *
 * Upstream: a 1,884-line store holding every session's runtime state, the gateway
 * connection descriptor, and the connection state machine's status.
 *
 * Host: sessions live in pi (JSONL on disk) and are surfaced through the
 * assistant-ui runtime and `sessionCatalog`. The capabilities page needs three
 * values:
 *   - `$activeSessionId` — so the MCP tab can name the chat whose servers would
 *     reload (pi applies MCP config at session creation, so this is display-only).
 *   - `$connection` — the resolved backend descriptor; the host has one engine.
 *   - `$gatewayState` — always `ready`: pi is in-process, nothing to connect to.
 *
 * The setters are kept because the upstream gateway adapter's callers name them;
 * they write the same atoms so a future real connection layer has one landing.
 */

import { atom } from 'nanostores'

import type { MirachConnection } from '@/hermes-shim/global'

// 会话目录（宿主真相源）：`ownerLookupSessionRows` / `sessionMatchesStoredId`
// 是镜像 cron 页与侧栏区读取"哪些会话存在"的唯一入口。
import { sessionCatalog } from '@/components/panes/session-manage/session-catalog'

/** Upstream's connection state comes from the shared package
 *  (`ConnectionState`: 'check' | 'connecting' | 'error' | 'idle' | 'open' …).
 *  pi is in-process, so the honest value is 'open' — nothing to dial. */
type ConnectionState = import('@hermes/shared').ConnectionState

/** The active chat's id, mirrored from the host's session catalog. */
export const $activeSessionId = atom<null | string>(null)

/** The backend descriptor. One engine, so `null` until something asks. */
export const $connection = atom<MirachConnection & { registryScoped?: boolean } | null>(null)

/** pi is in-process: the connection is always open. */
export const $gatewayState = atom<ConnectionState>('open')


/**
 * 当前打开的**已存会话** id（上游 `store/session.ts` 的同名 atom）。
 *
 * 上游区分「活动 runtime 会话」与「打开的已存会话行」；宿主这两者是同一个
 * （`sessionCatalog` 里的会话文件路径即 id）。镜像来的侧栏 cron 区用它判断
 * 「哪一行运行记录正在被查看」——`open-cron-run.ts` 也用它做归属匹配。
 * 与 `$activeSessionId` 指向同一份真相，避免两个 atom 各自漂移。
 */
export const $selectedStoredSessionId = $activeSessionId

