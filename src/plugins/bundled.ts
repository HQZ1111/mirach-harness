/**
 * 插件启动配套（2026-12-11 起插件本体都走磁盘门 runtime-loader）。
 *
 * bots/截图/radio 的 plugin.js 由扫描加载；本文件只保留两件宿主侧联动：
 * MCP OAuth 启动刷新，以及 `$pluginRecords` 里 bots 状态 → 面板/群聊驱动。
 * 历史 bundled 注册器（registerBundled/createContext）保留给将来确实无法
 * 单文件化的插件，当前无调用方。
 */

import type { PluginContext } from '@/sdk/types'

import { createContext } from '@/hermes-shim/contrib/runtime-loader'
import {
  patchPlugin,
  pluginActive,
  $pluginRecords,
  type PluginStatus,
  publishPlugin,
} from '@/hermes-shim/contrib/plugins-store'
import { setBotsRuntimeLoaded } from '@/plugins/bots-gate'

/** 与上游 `HermesPlugin` 的结构子集（只取内置启动需要的字段）。 */
interface BundledPlugin {
  id: string
  name?: string
  description?: string
  defaultEnabled?: boolean
  register: (ctx: PluginContext) => Promise<void> | void
}

interface LoadedBundled {
  disposers: (() => void)[]
  plugin: BundledPlugin
}

const loaded = new Map<string, LoadedBundled>()
const started = new Set<string>()

function disposeOf(entry: LoadedBundled): void {
  for (const fn of [...entry.disposers].reverse()) {
    try {
      fn()
    } catch (e) {
      console.error(`[plugins] ${entry.plugin.id} disposer 抛错（继续清理）`, e)
    }
  }
  entry.disposers.length = 0
}

/** 插件停用时的宿主配套清理（bots：停掉群聊后台驱动）。 */
function deactivateExtras(id: string): void {
  if (id !== 'hermes-bots') return
  setBotsRuntimeLoaded(false)
  void import('@/components/panes/hub/bots-panel-actions')
    .then((actions) => actions.closeBotsPanel())
    .catch((e) => console.error('[plugins] 关闭机器人栏失败', e))
  void import('@/components/panes/hub/canonical-group-driver')
    .then((driver) => driver.stopCanonicalGroupDriver())
    .catch((e) => console.error('[plugins] 停止 canonical 群聊驱动失败', e))
}

/** bots 插件启用后的宿主配套启动（群聊恢复扫描）。 */
function activateExtras(id: string): void {
  if (id !== 'hermes-bots') return
  setBotsRuntimeLoaded(true)
  void import('@/components/panes/hub/canonical-group-driver')
    .then((driver) => driver.startCanonicalGroupDriver())
    .catch((e) => console.error('[canonical-driver] 启动失败', e))
}

async function registerBundled(plugin: BundledPlugin): Promise<boolean> {
  const existing = loaded.get(plugin.id)
  if (existing) disposeOf(existing)

  const disposers: (() => void)[] = []
  const entry: LoadedBundled = { disposers, plugin }
  loaded.set(plugin.id, entry)

  if (!pluginActive(plugin.id, plugin.defaultEnabled !== false)) {
    publishPlugin(
      {
        id: plugin.id,
        name: plugin.name ?? plugin.id,
        kind: 'bundled',
        status: 'disabled',
        ...(plugin.description !== undefined ? { description: plugin.description } : {}),
      },
      {
        activate: () => {
          void registerBundled(plugin).then((ok) => {
            if (ok) activateExtras(plugin.id)
          })
        },
        deactivate: () => {
          disposeOf(loaded.get(plugin.id) ?? entry)
          patchPlugin(plugin.id, { status: 'disabled' })
          deactivateExtras(plugin.id)
        },
      },
    )
    return false
  }

  try {
    const ctx = createContext(plugin.id, disposers) as unknown as PluginContext
    await plugin.register(ctx)
    publishPlugin(
      {
        id: plugin.id,
        name: plugin.name ?? plugin.id,
        kind: 'bundled',
        status: 'loaded',
        ...(plugin.description !== undefined ? { description: plugin.description } : {}),
      },
      {
        activate: () => {
          void registerBundled(plugin).then((ok) => {
            if (ok) activateExtras(plugin.id)
          })
        },
        deactivate: () => {
          disposeOf(loaded.get(plugin.id) ?? entry)
          patchPlugin(plugin.id, { status: 'disabled' })
          deactivateExtras(plugin.id)
        },
      },
    )
    return true
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error(`[plugins] 内置插件 ${plugin.id} 注册失败`, e)
    publishPlugin({
      id: plugin.id,
      name: plugin.name ?? plugin.id,
      kind: 'bundled',
      status: 'error',
      error: message,
      ...(plugin.description !== undefined ? { description: plugin.description } : {}),
    })
    return false
  }
}

/** 启动内置插件。幂等（重复调用只注册一次）。 */
export async function startBundledPlugins(): Promise<void> {
  // 插件本体已改为磁盘门（runtime-loader）；这里只做两件宿主配套：
  // 启动 MCP OAuth 刷新，以及 bots 记录状态 → 面板/群聊驱动的联动。
  void import('@tauri-apps/api/core')
    .then(({ invoke }) => invoke<{ failed?: { name?: string; error?: string }[] }>('pi_mcp_oauth_refresh_all'))
    .then((res) => {
      for (const failure of res?.failed ?? []) {
        console.error(`[mcp-oauth] ${failure.name} 刷新失败`, failure.error)
      }
    })
    .catch((e) => console.error('[mcp-oauth] 启动刷新失败', e))

  let previous: PluginStatus | undefined
  $pluginRecords.subscribe((records) => {
    const status = records['hermes-bots']?.status
    if (status === previous) return
    previous = status
    if (status === 'loaded') {
      activateExtras('hermes-bots')
    } else {
      deactivateExtras('hermes-bots')
    }
  })
}
