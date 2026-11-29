import type {
  DesktopBootstrapEvent,
  DesktopBootstrapStageDescriptor,
  DesktopBootstrapStageResult,
  DesktopBootstrapState
} from '@/types/hermes-bootstrap'

/**
 * 安装浮层的**开发假数据桥**（2026-11-29）。
 *
 * 浮层（`components/desktop-install-overlay.tsx`，hermes 逐字移植）只认
 * `window.hermesDesktop` 上的四个成员：`getBootstrapState` / `onBootstrapEvent` /
 * `continueBootstrapLocal` / `cancelBootstrap`（+ 可选 `resetBootstrap`、
 * `revealLogs`）。hermes 里这些由 electron 主进程实现；宿主现在没有 bootstrap
 * 后端，所以预览期先用这里的内存实现喂同一套事件协议：
 *
 *   `?install=1`         → 首屏显示「本机 / 远程」选择卡
 *   `?install=progress`  → 直接跑一遍假进度（4 个与真机一致的 stage）
 *   `?install=failed`    → 直接显示失败页
 *
 * 只在 `import.meta.env.DEV` 下安装，且**不覆盖**宿主已有的桥成员
 * （translucency-host 等）；正式包没有这个文件的效果（参数不生效）。
 * 真实数据面（Rust IPC，读 `.mirach-setup.json` / 跑 seed_home stage）是下一步。
 */

type Mode = 'choice' | 'progress' | 'failed'

const STAGES: DesktopBootstrapStageDescriptor[] = [
  { name: 'payload', title: '安装应用文件', category: 'install' },
  { name: 'shortcuts', title: '创建快捷方式', category: 'install' },
  { name: 'data-dir', title: '准备数据目录', category: 'config' },
  { name: 'done', title: '完成', category: 'verify' }
]

const ACTIVE_ROOT = 'C:\\Users\\<user>\\AppData\\Local\\MirachHarness'

function baseState(): DesktopBootstrapState {
  return {
    active: false,
    manifest: null,
    stages: {},
    error: null,
    log: [],
    startedAt: null,
    completedAt: null,
    setupChoice: null,
    unsupportedPlatform: null,
    bundled: false
  }
}

function choiceState(): DesktopBootstrapState {
  return {
    ...baseState(),
    setupChoice: {
      platform: 'win32',
      activeRoot: ACTIVE_ROOT,
      local: 'none',
      bundled: false
    }
  }
}

function stageResult(state: DesktopBootstrapStageResult['state'], extra?: Partial<DesktopBootstrapStageResult>): DesktopBootstrapStageResult {
  return { state, durationMs: null, startedAt: null, json: null, error: null, ...extra }
}

let snapshot: DesktopBootstrapState = baseState()
const listeners = new Set<(ev: DesktopBootstrapEvent) => void>()
let timers: number[] = []

function emit(ev: DesktopBootstrapEvent): void {
  apply(ev)
  for (const cb of listeners) {
    try {
      cb(ev)
    } catch {
      // 预览桥不吞调用方异常：只是不让一个订阅者打断其余订阅者
    }
  }
}

/** 与 hermes main.ts 的 broadcastBootstrapEvent 同语义（简单归约，日志上限 500）。 */
function apply(ev: DesktopBootstrapEvent): void {
  switch (ev.type) {
    case 'dismissed':
      snapshot = { ...snapshot, active: false, setupChoice: null, unsupportedPlatform: null, error: null }
      return
    case 'setup-choice':
      snapshot = ev.active
        ? {
            ...snapshot,
            setupChoice: {
              platform: ev.platform ?? 'win32',
              activeRoot: ev.activeRoot ?? ACTIVE_ROOT,
              local: ev.local ?? 'none',
              bundled: ev.bundled ?? false
            }
          }
        : { ...snapshot, setupChoice: null }
      return
    case 'manifest':
      snapshot = {
        ...snapshot,
        manifest: { type: 'manifest', stages: ev.stages, protocolVersion: ev.protocolVersion }
      }
      return
    case 'stage':
      snapshot = {
        ...snapshot,
        stages: {
          ...snapshot.stages,
          [ev.name]: {
            ...(snapshot.stages[ev.name] ?? stageResult('pending')),
            state: ev.state,
            durationMs: ev.durationMs ?? snapshot.stages[ev.name]?.durationMs ?? null,
            startedAt: ev.state === 'running' ? Date.now() : snapshot.stages[ev.name]?.startedAt ?? null,
            json: ev.json ?? snapshot.stages[ev.name]?.json ?? null,
            error: ev.error ?? null
          }
        }
      }
      return
    case 'log':
      snapshot = {
        ...snapshot,
        log: [...snapshot.log, { ts: Date.now(), stage: ev.stage ?? null, line: ev.line, stream: ev.stream }].slice(-500)
      }
      return
    case 'complete':
      snapshot = {
        ...snapshot,
        active: false,
        completedAt: Date.now(),
        setupChoice: null,
        error: null
      }
      return
    case 'failed':
      snapshot = { ...snapshot, active: false, error: ev.error, setupChoice: null }
      return
    case 'unsupported-platform':
      snapshot = {
        ...snapshot,
        active: false,
        setupChoice: null,
        unsupportedPlatform: {
          platform: ev.platform,
          activeRoot: ev.activeRoot,
          installCommand: ev.installCommand,
          docsUrl: ev.docsUrl
        }
      }
      return
  }
}

function clearTimers(): void {
  for (const id of timers) window.clearTimeout(id)
  timers = []
}

function later(ms: number, fn: () => void): void {
  timers.push(window.setTimeout(fn, ms))
}

/** 假的三段式 bootstrap：manifest → 每 stage running/log/succeeded → complete。 */
function runFakeBootstrap(): void {
  clearTimers()
  snapshot = { ...baseState(), active: true, startedAt: Date.now(), setupChoice: null }

  emit({ type: 'manifest', stages: STAGES, protocolVersion: 1 })
  emit({ type: 'log', stage: null, line: '[bootstrap] 预览模式：假进度，不写任何文件' })

  let t = 0
  const durations = [1200, 900, 350, 200]
  STAGES.forEach((stage, i) => {
    const dur = durations[i] ?? 400
    later(t, () => {
      emit({ type: 'stage', name: stage.name, state: 'running' })
      emit({ type: 'log', stage: stage.name, line: `[${stage.name}] ${stage.title}…` })
    })
    t += dur
    later(t, () => {
      emit({
        type: 'stage',
        name: stage.name,
        state: 'succeeded',
        durationMs: dur,
        json: { ok: true, stage: stage.name }
      })
      emit({ type: 'log', stage: stage.name, line: `[${stage.name}] 完成` })
    })
    t += 120
  })
  later(t, () => {
    emit({ type: 'complete', marker: { install_root: ACTIVE_ROOT, version: '0.1.13' } })
  })
}

function modeFromUrl(): Mode | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null
  let raw: string | null = null
  try {
    raw = new URLSearchParams(window.location.search).get('install')
  } catch {
    return null
  }
  if (!raw) return null
  if (raw === '1' || raw === 'choice') return 'choice'
  if (raw === 'progress') return 'progress'
  if (raw === 'failed') return 'failed'
  return 'choice'
}

type BootstrapBridge = {
  getBootstrapState?: () => Promise<DesktopBootstrapState>
  onBootstrapEvent?: (cb: (ev: DesktopBootstrapEvent) => void) => (() => void) | undefined
  continueBootstrapLocal?: () => Promise<{ ok: boolean }>
  cancelBootstrap?: () => Promise<{ ok: boolean; cancelled: boolean }>
  resetBootstrap?: () => Promise<{ ok: boolean }>
  revealLogs?: () => Promise<void>
}

/**
 * 幂等：在 `?install=` 存在时装上假桥；其它情况什么都不做。
 *
 * 返回 true = 预览桥已接管 bootstrap 成员。调用方（`install-overlay-mount`）
 * 据此**跳过真实桥**（`lib/bootstrap-host.ts`）——真实实现"不覆盖已有成员"，
 * 先装它会让预览失效。
 */
export function installInstallOverlayDevBridge(): boolean {
  const mode = modeFromUrl()
  if (!mode) return false
  if (typeof window === 'undefined') return false

  const host = window as unknown as { hermesDesktop?: BootstrapBridge }
  const bridge: BootstrapBridge = host.hermesDesktop ?? {}

  if (typeof bridge.getBootstrapState !== 'function') {
    bridge.getBootstrapState = async () => snapshot
  }
  if (typeof bridge.onBootstrapEvent !== 'function') {
    bridge.onBootstrapEvent = cb => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    }
  }
  if (typeof bridge.continueBootstrapLocal !== 'function') {
    bridge.continueBootstrapLocal = async () => {
      runFakeBootstrap()
      return { ok: true }
    }
  }
  if (typeof bridge.cancelBootstrap !== 'function') {
    bridge.cancelBootstrap = async () => {
      clearTimers()
      emit({ type: 'failed', stage: null, error: '已取消（预览模式）' })
      return { ok: true, cancelled: true }
    }
  }
  if (typeof bridge.resetBootstrap !== 'function') {
    bridge.resetBootstrap = async () => {
      clearTimers()
      snapshot = choiceState()
      emit({ type: 'setup-choice', active: true, platform: 'win32', activeRoot: ACTIVE_ROOT, local: 'none' })
      return { ok: true }
    }
  }
  if (typeof bridge.revealLogs !== 'function') {
    bridge.revealLogs = async () => undefined
  }

  host.hermesDesktop = bridge

  if (mode === 'choice') {
    snapshot = choiceState()
  } else if (mode === 'failed') {
    snapshot = { ...baseState(), error: '示例错误：payload 解包失败（预览模式，未真实执行）' }
  } else {
    runFakeBootstrap()
  }

  return true
}
