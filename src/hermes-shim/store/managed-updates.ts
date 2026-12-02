/**
 * 托管 SSH 更新（上游 `apps/desktop/src/store/managed-updates.ts` 的宿主移植，
 * 2026-12-02）。
 *
 * 上游主进程提供一条事务式更新通道 `connections.updateManaged(id)`（排空
 * 会话 → 更新远端检出 → 恢复每个 profile → 关联回执）。宿主尚未接该引擎：
 * `window.hermesDesktop.connections.updateManaged` 缺席时
 * `managedUpdatesSupported()` = false，页面如实显示"不可用"空态；引擎就位后
 * 本 store 直接可用（调用点零改动）。
 */
import { atom } from 'nanostores'

import type {
  DesktopManagedConnectionUpdateResult,
  DesktopManagedUpdateReceipt,
} from '@/types/hermes-connections'

export type ManagedUpdateStatus = 'failed' | 'idle' | 'partial' | 'refused' | 'updated' | 'updating'

export interface ManagedUpdateState {
  /** 拒绝原因是忙门（另一个更新已占该连接：`managed-update-in-progress`）。 */
  alreadyRunning: boolean
  connectionId: string
  finishedAt: number | null
  message: string | null
  receipt: DesktopManagedUpdateReceipt | null
  scopes: DesktopManagedConnectionUpdateResult['scopes']
  status: ManagedUpdateStatus
}

export const $managedUpdates = atom<Record<string, ManagedUpdateState>>({})

const inFlight = new Map<string, Promise<ManagedUpdateState>>()

const IN_PROGRESS_PATTERN =
  /managed[\s-]update[\s\w]*\bin[\s-]progress|managed-update-in-progress|already in progress/i

function managedUpdater(): ((id: string) => Promise<DesktopManagedConnectionUpdateResult>) | null {
  if (typeof window === 'undefined') {
    return null
  }
  return window.hermesDesktop?.connections?.updateManaged ?? null
}

/** 宿主是否提供事务式 SSH 更新通道（fail closed：没有就隐藏按钮，不造假）。 */
export function managedUpdatesSupported(): boolean {
  return Boolean(managedUpdater())
}

export function isManagedUpdateBusyMessage(message: null | string | undefined): boolean {
  return Boolean(message && IN_PROGRESS_PATTERN.test(message))
}

function publish(state: ManagedUpdateState): void {
  $managedUpdates.set({ ...$managedUpdates.get(), [state.connectionId]: state })
}

function blankState(connectionId: string): ManagedUpdateState {
  return {
    alreadyRunning: false,
    connectionId,
    finishedAt: null,
    message: null,
    receipt: null,
    scopes: [],
    status: 'idle',
  }
}

function terminalState(
  connectionId: string,
  result: DesktopManagedConnectionUpdateResult,
): ManagedUpdateState {
  const message = result.message || result.error || result.receipt?.stopReason || null
  const alreadyRunning = result.outcome === 'refused' && isManagedUpdateBusyMessage(message)
  const status: ManagedUpdateStatus = result.ok
    ? 'updated'
    : result.outcome === 'refused'
      ? 'refused'
      : result.updateOk && !result.restoreOk
        ? 'partial'
        : 'failed'

  return {
    alreadyRunning,
    connectionId,
    finishedAt: Date.now(),
    message,
    receipt: result.receipt ?? null,
    scopes: result.scopes ?? [],
    status,
  }
}

/** 跑一次托管更新。在途重复点击并入同一 promise（主进程的忙门会拒绝第二次）。 */
export function runManagedUpdate(connectionId: string): Promise<ManagedUpdateState> {
  const existing = inFlight.get(connectionId)
  if (existing) return existing

  const updateManaged = managedUpdater()
  if (!updateManaged) {
    const state: ManagedUpdateState = {
      ...blankState(connectionId),
      finishedAt: Date.now(),
      status: 'failed',
    }
    publish(state)
    return Promise.resolve(state)
  }

  publish({ ...blankState(connectionId), status: 'updating' })

  const run = (async (): Promise<ManagedUpdateState> => {
    try {
      const result = await updateManaged(connectionId)
      const state = terminalState(connectionId, result)
      publish(state)
      return state
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const alreadyRunning =
        (error as { code?: unknown } | null)?.code === 'managed-update-in-progress' ||
        isManagedUpdateBusyMessage(message)
      const state: ManagedUpdateState = {
        ...blankState(connectionId),
        alreadyRunning,
        finishedAt: Date.now(),
        message,
        status: alreadyRunning ? 'refused' : 'failed',
      }
      publish(state)
      return state
    } finally {
      inFlight.delete(connectionId)
    }
  })()

  inFlight.set(connectionId, run)
  return run
}

/** @internal */
export function _resetManagedUpdatesForTests(): void {
  inFlight.clear()
  $managedUpdates.set({})
}
