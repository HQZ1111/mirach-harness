import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

import type { DesktopBootstrapEvent, DesktopBootstrapState } from '@/types/hermes-bootstrap'

/**
 * 安装浮层的**真实数据面**（2026-11-29；hermes electron 主进程
 * `hermes:bootstrap:*` 桥的宿主对偶）。
 *
 * 浮层（`components/desktop-install-overlay.tsx`，hermes 逐字移植）只认
 * `window.hermesDesktop` 上的这几个成员，宿主用 Tauri IPC 顶上来：
 *
 * | 浮层调用 | 宿主实现 |
 * |---|---|
 * | `getBootstrapState()` | `pi_bootstrap_state`（读 `<agent_dir>/bootstrap.json`） |
 * | `onBootstrapEvent(cb)` | `listen('mirach:bootstrap-event')` |
 * | `continueBootstrapLocal()` | `pi_bootstrap_continue_local`（真准备数据目录 + 记标记） |
 * | `cancelBootstrap()` | `pi_bootstrap_cancel`（本次收起，不记标记） |
 * | `resetBootstrap()` | `pi_bootstrap_reset`（设置页「启动与连接」入口） |
 * | `revealLogs()` | `pi_bootstrap_reveal_logs` |
 *
 * Rust 侧语义见 `src-tauri/src/pi_bootstrap.rs` 头注（= hermes
 * `first-run-setup-gate`：只在本机还没记录过启动选择时显示选择屏）。
 *
 * **不覆盖已有成员**：`?install=` 预览（`lib/install-overlay-dev.ts`）已装过
 * 桥时直接让位，预览照旧走假数据。
 */

type BootstrapBridge = {
  getBootstrapState?: () => Promise<DesktopBootstrapState>
  onBootstrapEvent?: (cb: (ev: DesktopBootstrapEvent) => void) => (() => void) | undefined
  continueBootstrapLocal?: () => Promise<{ ok: boolean }>
  cancelBootstrap?: () => Promise<{ ok: boolean; cancelled: boolean }>
  resetBootstrap?: () => Promise<{ ok: boolean }>
  revealLogs?: () => Promise<void>
  applyConnectionConfig?: (payload: unknown) => Promise<{ ok: boolean; connectionId?: string }>
}

/** 幂等：只在缺成员时补齐，绝不覆盖已存在的实现。 */
export function installBootstrapHostBridge(): void {
  if (typeof window === 'undefined') return

  const host = window as unknown as { hermesDesktop?: BootstrapBridge }
  const bridge: BootstrapBridge = host.hermesDesktop ?? {}

  if (typeof bridge.getBootstrapState !== 'function') {
    bridge.getBootstrapState = () => invoke<DesktopBootstrapState>('pi_bootstrap_state')
  }

  if (typeof bridge.onBootstrapEvent !== 'function') {
    // 浮层的 `onBootstrapEvent` 契约是**同步返回退订函数**，而 Tauri 的
    // `listen` 是异步的：这里自己维护订阅者集合，只装一条真实监听（首个
    // 订阅者到达时建立），退订 = 从集合里删人。
    const listeners = new Set<(ev: DesktopBootstrapEvent) => void>()
    let started = false

    bridge.onBootstrapEvent = (cb) => {
      listeners.add(cb)
      if (!started) {
        started = true
        void listen<DesktopBootstrapEvent>('mirach:bootstrap-event', (event) => {
          for (const fn of [...listeners]) {
            try {
              fn(event.payload)
            } catch (e) {
              // 一个订阅者抛错不能吞掉别的事件投递（规矩 12：可见）。
              console.error('[bootstrap] 事件处理器抛错', e)
            }
          }
        }).catch((e) => {
          started = false
          console.error('[bootstrap] 订阅 mirach:bootstrap-event 失败', e)
        })
      }
      return () => {
        listeners.delete(cb)
      }
    }
  }

  if (typeof bridge.continueBootstrapLocal !== 'function') {
    bridge.continueBootstrapLocal = async () => {
      await invoke('pi_bootstrap_continue_local')
      return { ok: true }
    }
  }

  if (typeof bridge.cancelBootstrap !== 'function') {
    bridge.cancelBootstrap = async () => {
      const cancelled = await invoke<boolean>('pi_bootstrap_cancel')
      return { ok: true, cancelled }
    }
  }

  if (typeof bridge.resetBootstrap !== 'function') {
    bridge.resetBootstrap = async () => {
      await invoke('pi_bootstrap_reset')
      return { ok: true }
    }
  }

  if (typeof bridge.revealLogs !== 'function') {
    bridge.revealLogs = async () => {
      await invoke('pi_bootstrap_reveal_logs')
    }
  }

  // 「连接到现有 Mirach」成功（`applyConnectionConfig` 已写注册表 + 设为主）
  // 之后要把首启选择记成 remote 并关掉浮层 —— hermes 是主进程在
  // `abandonForRemoteApply` 里做的，宿主没有主进程，就在这把桥包一层。
  // `pi_bootstrap_mark_remote` 幂等：已经有记录（例如用户在设置页加第二条
  // 连接）时什么都不做。
  const prevApply = bridge.applyConnectionConfig
  if (typeof prevApply === 'function') {
    bridge.applyConnectionConfig = async (payload) => {
      const result = await prevApply(payload)
      try {
        await invoke('pi_bootstrap_mark_remote')
      } catch (e) {
        console.error('[bootstrap] 记录远程启动选择失败', e)
      }
      return result
    }
  }

  host.hermesDesktop = bridge
}
