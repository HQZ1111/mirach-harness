/**
 * `@/store/connections` shim — 多网关连接注册表（宿主投影）。
 *
 * 旧版注释说"pi 是进程内单引擎、没有注册表"——那是 `pi_connections.rs` 出现之前的
 * 事实；宿主现在有真注册表（`~/.rpi/agent/connections.json` + keyring token），
 * 所以这里改成对 `pi_connections_*` 的薄投影，供 hermes 移植的连接设置页
 * （gateway-settings / connections-registry）与启动连接页共用。
 *
 * 与上游 864 行 store 的差异：上游串联 8 个 store（fleet roster、cloud、managed
 * updates…）；宿主没有云/舰队，这里只保留注册表最小面 + 选中项。
 */

import { invoke } from '@tauri-apps/api/core'
import { atom } from 'nanostores'

import type { DesktopConnectionsRegistry, DesktopRegistryConnectionInput } from '@/types/hermes-connections'

/** 注册表快照（`pi_connections_list/save/remove/set_primary` 的返回值）。 */
export const $connectionsRegistry = atom<null | DesktopConnectionsRegistry>(null)

/** 活动连接 id；本体（local）用 null 表示——所有调用点都按 'local' 兜底。 */
export const $activeConnectionId = atom<null | string>(null)

const LOCAL_CONNECTION_ID = 'local'

function broadcast(detail: Record<string, unknown>): void {
  window.dispatchEvent(new CustomEvent('mirach:connections-changed', { detail }))
}

function publish(registry: DesktopConnectionsRegistry): DesktopConnectionsRegistry {
  $connectionsRegistry.set(registry)
  $activeConnectionId.set(registry.primary === LOCAL_CONNECTION_ID ? null : registry.primary)
  return registry
}

/** 读注册表并广播（`connections.onChanged` 订阅者据此刷新）。 */
export async function refreshConnectionsRegistry(): Promise<DesktopConnectionsRegistry> {
  const registry = await invoke<DesktopConnectionsRegistry>('pi_connections_list')
  publish(registry)
  broadcast({})
  return registry
}

export async function selectConnection(id: string): Promise<DesktopConnectionsRegistry> {
  const registry = await invoke<DesktopConnectionsRegistry>('pi_connections_set_primary', { id })
  publish(registry)
  broadcast({ connectionId: id })
  return registry
}

export async function saveConnection(
  payload: DesktopRegistryConnectionInput
): Promise<DesktopConnectionsRegistry> {
  const registry = await invoke<DesktopConnectionsRegistry>('pi_connections_save', {
    // Rust `RegistryConnection.id` 必填：新建时空串（save 端会重新发号）。
    connection: { ...payload, id: payload.id ?? '' }
  })
  publish(registry)
  broadcast({})
  return registry
}

export async function removeConnection(id: string): Promise<DesktopConnectionsRegistry> {
  const registry = await invoke<DesktopConnectionsRegistry>('pi_connections_remove', { id })
  publish(registry)
  broadcast({ connectionId: id, reason: 'removed' })
  return registry
}

export function setConnectionsRegistry(registry: null | DesktopConnectionsRegistry): void {
  if (registry) {
    publish(registry)
  } else {
    $connectionsRegistry.set(null)
  }
}

/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  _resetConnectionsForTests,
  initializeConnectionsRegistry
} from '@/hermes-mirror/store/connections'
export type {
  SelectConnectionOptions
} from '@/hermes-mirror/store/connections'
