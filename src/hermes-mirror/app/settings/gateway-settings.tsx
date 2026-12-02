/**
 * hermes `apps/desktop/src/app/settings/gateway-settings.tsx` 的宿主移植
 * （2026-11-29 逐字拷进 mirror、import 改写）。数据面全部由宿主桥提供：
 * `window.hermesDesktop.{getConnectionConfig,saveConnectionConfig,
 * applyConnectionConfig,testConnectionConfig,sshConfigHosts,sshResolveHost}`
 * + 连接注册表 store（`@/hermes-shim/store/connections`，Rust `pi_connections_*`）。
 *
 * ── 本轮裁剪（宿主没有对应服务/特性，删处都留了中文注释）───────────────
 *   · Hermes Cloud 整个模式：云模式卡、云面板（已保存云连接列表 / 门户登录 /
 *     组织选择 / 代理列表 / `cloud.*` 桥调用 / `reestablishCloudAgentSession`
 *     / `cloudTeamChanged` / `reconnectMovedCloudAgent` / `./cloud-team-change`）
 *     —— 宿主是本地单机，没有 Hermes Cloud 门户与云代理目录；注册表里如残留
 *     kind='cloud' 的条目，按 remote 形状编辑（调用点注释见 hostMode）。
 *   · 托管更新（`ManagedUpdatesSection` / `managedUpdatesSupported` /
 *     `GatewayManagedUpdates` / subpage 'managed-updates'）—— 宿主没有
 *     Electron 主进程的托管 SSH 更新引擎（`connections.updateManaged`）。
 *   · 钥匙串加密开关（`KeychainEncryptionSetting` / `useKeychainEncryption`）
 *     —— 宿主凭据链由 Rust keyring 承担，桌面端没有这个开关。
 *   · 设置深链（`SETTING_IDS` / `settingElementId` / `useSettingDeepLink`）
 *     —— 宿主设置浮层没有 hermes 的 settings-manifest 深链体系，改成普通
 *     元素 id（`gateway-connection-mode` / `gateway-diagnostics`）。
 *   · `WebappGatewaySettings` 回退 —— 宿主只有 Tauri 桌面
 *     （`hostHas('gatewayManagement')` 恒 true），上游的 Webapp 页不在镜像树。
 *   · hermes 的 settings 子页路由（'devices' 恢复页）—— 宿主浮层按
 *     `activeSection` 挂整页，没有子页。
 */

import { useEffect, useRef, useState } from 'react'

import { RemoteSetupFields } from '@/components/install-overlay/remote-setup/fields'
import { useRemoteSetup } from '@/components/install-overlay/remote-setup/use-remote-setup'
import { Button } from '@/hermes-mirror/components/ui/button'
import { ConfirmDialog } from '@/hermes-mirror/components/ui/confirm-dialog'
import { Input } from '@/hermes-mirror/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/hermes-mirror/components/ui/select'
import { Tip } from '@/hermes-mirror/components/ui/tooltip'
import type { DesktopConnectionConfig, DesktopConnectionConfigInput } from '@/types/hermes-connections'
import { useI18n } from '@/hermes-mirror/i18n'
import { selectableCardClass } from '@/hermes-mirror/lib/selectable-card'
import {
  AlertCircle,
  Check,
  FileText,
  Globe,
  HelpCircle,
  Loader2,
  Monitor,
  Terminal
} from '@/lib/icons'
import { coerceRemoteUrlScheme } from '@/lib/remote-url'
import { cn } from '@/lib/utils'
import { refreshConnectionsRegistry } from '@/hermes-shim/store/connections'
import { notify, notifyError, readableError } from '@/hermes-shim/store/notifications'

import { ConnectionsRegistrySection } from './connections-registry'
import { CONTROL_TEXT } from './constants'
import { EmptyState, ListRow, Pill, SettingsContent, SettingsSkeleton } from './primitives'
import { enrichSelectedSshHost, selectSshHost } from './ssh-host-selection'

// 宿主没有 Hermes Cloud（云模式已在本次移植中裁剪）→ Mode 去掉 'cloud'。
type Mode = 'local' | 'remote' | 'ssh'
type AuthMode = 'oauth' | 'token'

export interface GatewaySettingsState {
  envOverride: boolean
  mode: Mode
  remoteAuthMode: AuthMode
  remoteOauthConnected: boolean
  remoteTokenPreview: string | null
  remoteTokenSet: boolean
  // Whether OS-keychain-backed encryption (Electron safeStorage) is available.
  // Default true so we never gate on a value we haven't hydrated yet.
  // 宿主：值来自注册表 `secureTokenStorage`（Rust keyring 探测），只驱动
  // 明文 token 的确认对话框。
  secureTokenStorage: boolean
  // Whether the currently-persisted remote token is stored as plain text on
  // disk (opted-in on a machine without secure storage). Drives the warning banner.
  remoteTokenPlainText: boolean
  remoteUrl: string
  sshHost: string
  sshUser: string
  sshPort: number | null
  sshKeyPath: string
  sshRemoteHermesPath: string
  sshRemoteProfile: string
}

const SSH_HOST_CUSTOM = '__custom__'

const EMPTY_STATE: GatewaySettingsState = {
  envOverride: false,
  mode: 'local',
  remoteAuthMode: 'token',
  remoteOauthConnected: false,
  remoteTokenPreview: null,
  remoteTokenSet: false,
  secureTokenStorage: true,
  remoteTokenPlainText: false,
  remoteUrl: '',
  sshHost: '',
  sshUser: '',
  sshPort: null,
  sshKeyPath: '',
  sshRemoteHermesPath: '',
  sshRemoteProfile: ''
}

export function normalizeGatewaySettingsState(
  config: Partial<GatewaySettingsState> | null | undefined
): GatewaySettingsState {
  if (!config || typeof config !== 'object') {
    return { ...EMPTY_STATE }
  }

  const defined = Object.fromEntries(Object.entries(config).filter(([, value]) => value != null))

  return { ...EMPTY_STATE, ...defined }
}

/**
 * 宿主模式归一：宿主没有 Hermes Cloud（云模式卡与云面板已裁剪）。但注册表
 * （`pi_connections.rs`）仍接受 kind='cloud' 的条目，`getConnectionConfig`
 * 会把它当 mode='cloud' 回读——上游对 cloud 的解析与 remote 完全一致（同样
 * 是 url + authMode 的远程形状），所以这里按 remote 呈现，避免落到"没有面板"
 * 的空状态。保存时按 remote 落表（kind 创建后不可改，改 kind 属于注册表
 * 编辑器的职责）。
 */
function hostMode(mode: DesktopConnectionConfig['mode']): Mode {
  return mode === 'cloud' ? 'remote' : mode
}

function ModeCard({
  active,
  description,
  disabled,
  hint,
  icon: Icon,
  onSelect,
  title
}: {
  active: boolean
  description: string
  disabled?: boolean
  hint?: string
  icon: typeof Monitor
  onSelect: () => void
  title: string
}) {
  return (
    <button
      className={cn(
        'flex h-full min-h-0 w-full flex-col p-3 text-left disabled:cursor-not-allowed disabled:opacity-50',
        selectableCardClass({ active, prominent: true })
      )}
      disabled={disabled}
      onClick={onSelect}
      type="button"
    >
      <div className="flex items-center gap-1.5">
        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 text-[length:var(--conversation-text-font-size)] font-medium">{title}</span>
        {hint ? (
          <Tip label={hint}>
            <span
              className="grid size-3.5 shrink-0 cursor-help place-items-center text-(--ui-text-tertiary) hover:text-(--ui-text-secondary)"
              onClick={event => event.stopPropagation()}
            >
              <HelpCircle className="size-3.5" />
            </span>
          </Tip>
        ) : null}
        {active ? <Check className="ml-auto size-3.5 shrink-0 text-primary" /> : null}
      </div>
      <p className="mt-1.5 flex-1 text-[length:var(--conversation-caption-font-size)] leading-(--conversation-caption-line-height) text-(--ui-text-tertiary)">
        {description}
      </p>
    </button>
  )
}

interface GatewaySettingsProps {
  embedded?: boolean
  subpage?: string
}

export function GatewaySettings({ embedded = false, subpage }: GatewaySettingsProps = {}) {
  // 上游这里先 `useSettingDeepLink('gateway', …)`、再按 subpage 分流
  // （'devices' 恢复页 / 'managed-updates' 托管更新页）以及 Webapp 回退——
  // 三者宿主都不存在（见文件头裁剪清单），任何入口都渲染完整连接表单。
  return <GatewayConnectionSettings embedded={embedded} standalone={subpage !== undefined} />
}

// `embedded` trims the page chrome for reuse inside the boot-failure recovery
// card: the outer title/intro, the "Save for next restart" action, and the
// Diagnostics row are redundant there (the card owns its header + a single
// reconnect action), so only the connection controls render.
function GatewayConnectionSettings({ embedded, standalone }: { embedded: boolean; standalone: boolean }) {
  const { t } = useI18n()
  const g = t.settings.gateway
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [state, setState] = useState<GatewaySettingsState>(EMPTY_STATE)

  const remote = useRemoteSetup({
    host: 'settings',
    enabled: !loading && state.mode === 'remote',
    beforeOAuthLogin: async (payload: DesktopConnectionConfigInput): Promise<void> => {
      const saveConfig = window.hermesDesktop.saveConnectionConfig
      if (!saveConfig) {
        // 铁律 11：桥缺成员如实抛错（OAuth 登录在宿主本就不支持，见桥实现），
        // 不做静默跳过。
        throw new Error('宿主未实现 saveConnectionConfig')
      }

      await saveConfig(payload)
    },
    onNotice: notify
  })

  const [lastTest, setLastTest] = useState<null | string>(null)
  const [sshHostSuggestions, setSshHostSuggestions] = useState<string[]>([])
  const [sshCustomHost, setSshCustomHost] = useState(false)
  const sshResolveSeq = useRef(0)
  const sshTestSeq = useRef(0)
  const saveSeq = useRef(0)
  const saveOwner = useRef<number | null>(null)

  useEffect(() => {
    void refreshConnectionsRegistry().catch(err => notifyError(err, g.failedLoad))
  }, [g.failedLoad])

  const acceptSavedConfig = (config: DesktopConnectionConfig): void => {
    // mode 里的 'cloud' 归一成 'remote'（见 hostMode 注释）。
    const normalized = normalizeGatewaySettingsState({ ...config, mode: hostMode(config.mode) })

    setState(normalized)
    remote.reset({
      url: normalized.remoteUrl,
      authMode: normalized.remoteAuthMode,
      oauthConnected: normalized.remoteOauthConnected,
      tokenSet: normalized.remoteTokenSet,
      tokenPreview: normalized.remoteTokenPreview
    })
  }

  // When set, the plain-text opt-in dialog is open; `apply` remembers whether
  // the gated action was Save-for-restart (false) or Save-and-reconnect (true)
  // so confirm resumes the right one.
  const [plainTextConfirm, setPlainTextConfirm] = useState<null | { apply: boolean }>(null)

  useEffect(() => {
    let cancelled = false
    const desktop = window.hermesDesktop

    if (!desktop?.getConnectionConfig) {
      setLoading(false)

      return () => void (cancelled = true)
    }

    setLoading(true)

    desktop
      .getConnectionConfig(null)
      .then(config => {
        if (cancelled) {
          return
        }

        acceptSavedConfig(config)
      })
      .catch(err => notifyError(err, g.failedLoad))
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => void (cancelled = true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount; copy is stable
  }, [])

  useEffect(() => {
    // One-directional: a saved host that isn't in the suggestions must render
    // the free-text input (rehydration). Never force custom OFF here — that
    // instantly snapped the just-clicked-Custom (empty-host) input back to the
    // dropdown, making a raw-IP host impossible to type. The way back to the
    // dropdown is the input's onBlur (empty host + suggestions).
    if (state.sshHost && !sshHostSuggestions.includes(state.sshHost)) {
      setSshCustomHost(true)
    }
  }, [state.sshHost, sshHostSuggestions])

  useEffect(() => {
    if (state.mode !== 'ssh' || !window.hermesDesktop?.sshConfigHosts) {
      return
    }

    let cancelled = false
    void window.hermesDesktop
      .sshConfigHosts()
      .then(result => {
        if (!cancelled) {
          setSshHostSuggestions(result.hosts)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSshHostSuggestions([])
        }
      })

    return () => void (cancelled = true)
  }, [state.mode])

  // eslint-disable-next-line no-restricted-syntax -- monotonic request-sequence counters, not an atom mirror
  useEffect(() => {
    sshTestSeq.current += 1
    saveSeq.current += 1
    setLastTest(null)
  }, [
    state.mode,
    remote.credentials.url,
    remote.credentials.token,
    remote.credentials.authMode,
    state.sshHost,
    state.sshUser,
    state.sshPort,
    state.sshKeyPath,
    state.sshRemoteHermesPath,
    state.sshRemoteProfile
  ])

  const payload = (allowPlainTextToken?: boolean): DesktopConnectionConfigInput => ({
    ...(state.mode === 'remote'
      ? remote.payload
      : {
          mode: state.mode,
          remoteAuthMode: state.remoteAuthMode,
          remoteUrl: coerceRemoteUrlScheme(state.remoteUrl),
          sshHost: state.sshHost.trim(),
          // Send an explicit '' for cleared fields. Main merges with `??`, so
          // `undefined` means "inherit the saved value" and a cleared Identity
          // file (or User) could never be removed once saved: the form kept
          // refilling the stale path, and the stale key path made the v1 SSH
          // route's identity differ from the registered gateway's, leaving
          // the window unscoped.
          sshUser: state.sshUser.trim(),
          sshPort: state.sshPort,
          sshKeyPath: state.sshKeyPath.trim(),
          sshRemoteHermesPath: state.sshRemoteHermesPath.trim(),
          // A blank clears an existing remote-profile mapping.
          sshRemoteProfile: state.sshRemoteProfile.trim()
        }),
    ...(allowPlainTextToken ? { allowPlainTextToken: true } : {})
  })

  // A pending Save/Apply would write a NEW token to disk in plain text when
  // we're on a remote-like connection using token auth, the user typed a token,
  // and this machine has no OS keyring (safeStorage unavailable). In that case
  // we must get an explicit opt-in before persisting.
  const wouldPersistPlainTextToken =
    state.mode === 'remote' &&
    remote.credentials.authMode === 'token' &&
    Boolean(remote.credentials.token.trim()) &&
    state.secureTokenStorage === false

  const performSave = async (apply: boolean, allowPlainTextToken: boolean): Promise<void> => {
    const seq = ++saveSeq.current
    saveOwner.current = seq
    setSaving(true)

    try {
      if (apply) {
        const applyConfig = window.hermesDesktop.applyConnectionConfig
        if (!applyConfig) {
          throw new Error('宿主未实现 applyConnectionConfig')
        }

        // 宿主桥的 apply 返回 `{ ok, connectionId? }`（上游 Electron 主进程
        // 返回新的配置投影）→ 应用后回读 getConnectionConfig 拿服务端规范化
        // 后的状态；回读成员缺失时如实抛错，不假装保存成功。
        await applyConfig(payload(allowPlainTextToken))

        const readConfig = window.hermesDesktop.getConnectionConfig
        if (!readConfig) {
          throw new Error('宿主未实现 getConnectionConfig，无法回读应用后的连接配置')
        }

        const next = await readConfig(null)

        if (seq !== saveSeq.current) {
          return
        }

        acceptSavedConfig(next)
      } else {
        const saveConfig = window.hermesDesktop.saveConnectionConfig
        if (!saveConfig) {
          throw new Error('宿主未实现 saveConnectionConfig')
        }

        const next = await saveConfig(payload(allowPlainTextToken))

        if (seq !== saveSeq.current) {
          return
        }

        acceptSavedConfig(next)
      }

      notify({
        kind: 'success',
        title: apply ? g.restartingTitle : g.savedTitle,
        message: apply ? g.restartingMessage : g.savedMessage
      })
    } catch (err) {
      if (seq !== saveSeq.current) {
        return
      }

      // The plain-text opt-in path runs inside ConfirmDialog's onConfirm, which
      // keeps the dialog open with an inline error when it throws — rethrow a
      // readable message there so a failed save can't play the success beat.
      if (allowPlainTextToken) {
        throw new Error(readableError(err, apply ? g.applyFailed : g.saveFailed).message)
      }

      const sshError = err && typeof err === 'object' && 'sshError' in err ? String(err.sshError) : ''

      const errors = {
        'auth-failed': g.sshErrAuth,
        'hermes-not-found': g.sshErrNotInstalled,
        'host-key-changed': g.sshErrHostKey,
        'interactive-auth': g.sshErrInteractiveAuth,
        timeout: g.sshErrTimeout,
        unreachable: g.sshErrUnreachable,
        'unsupported-platform': g.sshErrPlatform,
        'update-required': g.sshErrUpdateRequired
      }

      if (state.mode === 'ssh' && sshError) {
        notify({
          kind: 'error',
          title: apply ? g.applyFailed : g.saveFailed,
          message: (errors as Record<string, string>)[sshError] || readableError(err, g.sshErrUnknown).message
        })
      } else {
        notifyError(err, apply ? g.applyFailed : g.saveFailed)
      }
    } finally {
      // A stale response cannot replace the draft, but its request must release busy state.
      if (seq === saveOwner.current) {
        saveOwner.current = null
        setSaving(false)
      }
    }
  }

  const save = async (apply: boolean): Promise<void> => {
    if (state.mode === 'remote' && !remote.canCommit) {
      notify({
        kind: 'warning',
        title: g.incompleteTitle,
        message: remote.credentials.authMode === 'oauth' ? g.incompleteSignIn : g.incompleteToken
      })

      return
    }

    // Defer to the opt-in dialog; confirm resumes with allowPlainTextToken.
    if (wouldPersistPlainTextToken) {
      setPlainTextConfirm({ apply })

      return
    }

    await performSave(apply, false)
  }

  const resolveSshHost = async (host: string) => {
    if (!host || !window.hermesDesktop?.sshResolveHost) {
      return
    }

    const seq = ++sshResolveSeq.current

    try {
      const resolved = await window.hermesDesktop.sshResolveHost(host)

      if (seq !== sshResolveSeq.current) {
        return
      }

      setState(current => enrichSelectedSshHost(current, host, resolved))
    } catch {
      return
    }
  }

  const selectHost = (value: string) => {
    if (value === SSH_HOST_CUSTOM) {
      setSshCustomHost(true)
      setState(current => selectSshHost(current, ''))

      return
    }

    setSshCustomHost(false)
    setState(current => selectSshHost(current, value))
    void resolveSshHost(value)
  }

  const testSsh = async () => {
    const seq = ++sshTestSeq.current

    if (!state.sshHost.trim()) {
      notify({ kind: 'warning', title: g.incompleteTitle, message: g.sshIncompleteHost })

      return
    }

    setTesting(true)
    setLastTest(null)

    try {
      const test = window.hermesDesktop.testConnectionConfig
      if (!test) {
        throw new Error('宿主未实现 testConnectionConfig')
      }

      const result = await test(payload())

      if (seq !== sshTestSeq.current) {
        return
      }

      if (!result.reachable) {
        const errors = {
          'auth-failed': g.sshErrAuth,
          'hermes-not-found': g.sshErrNotInstalled,
          'host-key-changed': g.sshErrHostKey,
          'interactive-auth': g.sshErrInteractiveAuth,
          timeout: g.sshErrTimeout,
          unreachable: g.sshErrUnreachable,
          'unsupported-platform': g.sshErrPlatform,
          'update-required': g.sshErrUpdateRequired,
          unknown: g.sshErrUnknown
        }

        // An unclassified failure carries its own cause (the remote probe's error); the generic copy would hide it.
        throw new Error(
          (result.sshError && result.sshError !== 'unknown' && errors[result.sshError]) ||
            result.error ||
            g.sshErrUnknown
        )
      }

      const message = g.sshReachable(result.host || state.sshHost, result.remotePlatform || '?')
      setLastTest(message)
      notify({ kind: 'success', title: g.reachableTitle, message })
    } catch (err) {
      if (seq === sshTestSeq.current) {
        notifyError(err, g.testFailed)
      }
    } finally {
      if (seq === sshTestSeq.current) {
        setTesting(false)
      }
    }
  }

  /**
   * 打开日志：上游 = Electron 主进程 `revealLogs()`。宿主桥把它声明为可选
   * 成员（真实桥未实现）→ 缺成员时如实提示，不做 `.revealLogs?.()` 式静默
   * 空操作（铁律 11：失败必须可见）。
   */
  const openLogs = (): void => {
    const reveal = window.hermesDesktop?.revealLogs
    if (!reveal) {
      notifyError(new Error('宿主未实现「打开日志」（revealLogs）：日志随 stdout 输出'), g.diagnostics)

      return
    }

    void reveal().catch(err => notifyError(err, g.diagnostics))
  }

  if (loading) {
    return (
      <SettingsSkeleton
        sections={[
          { heading: true, rows: 3 },
          { heading: true, rows: 3 }
        ]}
      />
    )
  }

  if (!window.hermesDesktop?.getConnectionConfig) {
    return <EmptyState description={g.unavailableDesc} title={g.unavailableTitle} />
  }

  return (
    // 宿主适配（2026-11-29 用户："设置 →「核心连接」里现在有两个页面叠加"）：
    // 宿主的 embedded 用法是设置页的**流式滚动列**（没有定高父级），必须用
    // `flow` 形态——上游定高卡片里的 `h-full` 会在这里塌成 35px 内滚动，内容
    // 被裁在 AG-UI 卡片后面，看着像两页叠在一起。
    <SettingsContent bare={embedded} flow={embedded}>
      {embedded || standalone ? null : (
        <div className="mb-5">
          <div className="flex items-center gap-2 text-[length:var(--conversation-text-font-size)] font-medium">
            <Globe className="size-4 text-muted-foreground" />
            {g.title}
            {state.envOverride ? <Pill tone="primary">{g.envOverride}</Pill> : null}
          </div>
          <p className="mt-2 max-w-2xl text-[length:var(--conversation-caption-font-size)] leading-(--conversation-caption-line-height) text-(--ui-text-tertiary)">
            {g.intro}
          </p>
        </div>
      )}

      {state.envOverride ? (
        <div className="mb-5 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-[length:var(--conversation-caption-font-size)] text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div>
            <div className="font-medium">{g.envOverrideTitle}</div>
            <div className="mt-1 leading-5">{g.envOverrideDesc}</div>
          </div>
        </div>
      ) : null}

      {/* 元素 id = 上游 `settingElementId(SETTING_IDS.gateway.connectionMode)`；
          宿主没有 settings-manifest 深链体系，这里用普通 id。宽屏列数 4→3：
          云模式卡已裁剪，三张卡（本机 / 远程 / SSH）铺满一行。 */}
      <div className="mb-5 grid gap-2" id="gateway-connection-mode">
        <div className="text-[length:var(--conversation-caption-font-size)] font-medium text-(--ui-text-secondary)">
          {g.modeTitle}
        </div>
        <div className="grid auto-rows-fr grid-cols-1 gap-2 sm:grid-cols-2 min-[72rem]:grid-cols-3">
          <ModeCard
            active={state.mode === 'local'}
            description={g.localDesc}
            disabled={state.envOverride}
            icon={Monitor}
            onSelect={() => setState(current => ({ ...current, mode: 'local' }))}
            title={g.localTitle}
          />
          <ModeCard
            active={state.mode === 'remote'}
            description={g.remoteDesc}
            disabled={state.envOverride}
            hint={g.remoteAuthHint}
            icon={Globe}
            onSelect={() => setState(current => ({ ...current, mode: 'remote' }))}
            title={g.remoteTitle}
          />
          <ModeCard
            active={state.mode === 'ssh'}
            description={g.sshDesc}
            disabled={state.envOverride}
            hint={g.sshTrustHint}
            icon={Terminal}
            onSelect={() => setState(current => ({ ...current, mode: 'ssh' }))}
            title={g.sshTitle}
          />
        </div>
      </div>

      {/* Hermes Cloud 面板（门户登录 / 组织选择 / 云代理列表 / cloud.* 调用）
          已整体删除：宿主没有 Hermes Cloud 服务。注册表里残留的 cloud 条目
          按 remote 形状编辑（hostMode 注释）。 */}

      {/* An env-pinned remote (HERMES_DESKTOP_REMOTE_URL) still renders this
          block: the override pins the URL/mode, but the browser SESSION is not
          env-owned — docs promise "you still sign in from the Gateway settings
          panel" (user-guide/desktop.md). Hiding it left a lapsed session with
          no sign-in anywhere in Settings, and the boot-recovery card routes
          every remote failure here, so "Use local gateway" became the only way
          back in (#114856). The URL input and Save/Test stay env-gated. */}
      {state.mode === 'remote' ? (
        <div className="mt-5">
          <RemoteSetupFields disabled={saving} setup={remote} urlDisabled={state.envOverride} />
          {remote.credentials.authMode === 'token' && state.remoteTokenPlainText ? (
            <div className="mt-2 text-sm text-destructive">
              <div className="font-medium">{g.plainTextStoredTitle}</div>
              <div>{g.plainTextStoredDesc}</div>
            </div>
          ) : null}
        </div>
      ) : null}

      {state.mode === 'ssh' && !state.envOverride ? (
        <div className="mt-5 grid gap-1">
          {sshHostSuggestions.length > 0 && !sshCustomHost ? (
            <ListRow
              action={
                <Select
                  onValueChange={selectHost}
                  // Only report an actual host here. Leaving the value at the
                  // empty string shows the placeholder; using SSH_HOST_CUSTOM
                  // while the dropdown is still rendered would make the FIRST
                  // "Custom" click a no-op (Radix suppresses onValueChange when
                  // a controlled value doesn't change), so the custom-host
                  // input would never mount without a round-trip through
                  // another option.
                  value={sshHostSuggestions.includes(state.sshHost) ? state.sshHost : ''}
                >
                  <SelectTrigger className={cn('h-8', CONTROL_TEXT)}>
                    <SelectValue placeholder={g.sshHostPick} />
                  </SelectTrigger>
                  <SelectContent>
                    {sshHostSuggestions.map(host => (
                      <SelectItem key={host} value={host}>
                        {host}
                      </SelectItem>
                    ))}
                    <SelectItem value={SSH_HOST_CUSTOM}>{g.sshHostCustom}</SelectItem>
                  </SelectContent>
                </Select>
              }
              description={g.sshHostPickDesc}
              title={g.sshHostPickTitle}
            />
          ) : (
            <ListRow
              action={
                <Input
                  autoFocus={sshCustomHost}
                  className={cn('h-8', CONTROL_TEXT)}
                  onBlur={() => {
                    // Empty host on blur with suggestions available = the user backed
                    // out of Custom; return to the dropdown.
                    if (!state.sshHost.trim() && sshHostSuggestions.length > 0) {
                      setSshCustomHost(false)

                      return
                    }

                    void resolveSshHost(state.sshHost)
                  }}
                  onChange={event => setState(current => selectSshHost(current, event.target.value))}
                  value={state.sshHost}
                />
              }
              description={g.sshHostDesc}
              title={g.sshHostTitle}
            />
          )}
          <ListRow
            action={
              <Input
                className={cn('h-8', CONTROL_TEXT)}
                onChange={event => setState(current => ({ ...current, sshUser: event.target.value }))}
                placeholder={g.sshUserPlaceholder}
                value={state.sshUser}
              />
            }
            description={g.sshUserDesc}
            title={g.sshUserTitle}
          />
          <ListRow
            action={
              <Input
                className={cn('h-8', CONTROL_TEXT)}
                inputMode="numeric"
                onChange={event =>
                  setState(current => ({ ...current, sshPort: event.target.value ? Number(event.target.value) : null }))
                }
                placeholder="22"
                value={state.sshPort ?? ''}
              />
            }
            description={g.sshPortDesc}
            title={g.sshPortTitle}
          />
          <ListRow
            action={
              <Input
                className={cn('h-8 font-mono', CONTROL_TEXT)}
                onChange={event => setState(current => ({ ...current, sshKeyPath: event.target.value }))}
                value={state.sshKeyPath}
              />
            }
            description={g.sshKeyDesc}
            title={g.sshKeyTitle}
          />
          <ListRow
            action={
              <Input
                className={cn('h-8 font-mono', CONTROL_TEXT)}
                onChange={event => setState(current => ({ ...current, sshRemoteHermesPath: event.target.value }))}
                placeholder={g.sshMirachPathPlaceholder}
                value={state.sshRemoteHermesPath}
              />
            }
            description={g.sshMirachPathDesc}
            title={g.sshMirachPathTitle}
          />
        </div>
      ) : null}

      {lastTest ? <div className="mt-4 text-xs text-primary">{lastTest}</div> : null}

      {/* Test/Save apply to local + remote + ssh. 上游这里为云模式隐藏整排按钮
          （云通过代理选择器连接）；云已裁剪，按钮恒渲染。 */}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-4">
        {state.mode === 'remote' ? (
          <Button
            className="mr-auto"
            disabled={state.envOverride || saving || remote.testing || !remote.canTest}
            onClick={() => void remote.test()}
            size="sm"
            variant="text"
          >
            {remote.testing ? <Loader2 className="animate-spin" /> : null}
            {g.testRemote}
          </Button>
        ) : state.mode === 'ssh' ? (
          <Button
            className="mr-auto"
            disabled={testing || !state.sshHost.trim()}
            onClick={() => void testSsh()}
            size="sm"
            variant="text"
          >
            {testing ? <Loader2 className="animate-spin" /> : null}
            {g.sshTestConnection}
          </Button>
        ) : null}
        {embedded ? null : (
          <Button
            disabled={state.envOverride || saving}
            onClick={() => void save(false)}
            size="sm"
            variant="textStrong"
          >
            {g.saveForRestart}
          </Button>
        )}
        <Button disabled={state.envOverride || saving} onClick={() => void save(true)} size="sm">
          {saving ? <Loader2 className="animate-spin" /> : null}
          {g.saveAndReconnect}
        </Button>
      </div>

      {embedded ? null : (
        <div className="mt-6 grid gap-1">
          {/* 钥匙串加密开关（上游 KeychainEncryptionSetting）已删除：宿主凭据
              链由 Rust keyring 承担，桌面端没有这个开关。 */}
          <ListRow
            action={
              <Button onClick={openLogs} size="sm" variant="textStrong">
                <FileText />
                {g.openLogs}
              </Button>
            }
            description={g.diagnosticsDesc}
            id="gateway-diagnostics"
            title={g.diagnostics}
          />
        </div>
      )}

      {/* Preserve the full legacy page outside subpage navigation, without
          mounting registry editors in connection-only or recovery views.
          宿主页「管理连接」按下面的 id 滚动到这里（上游按子页路由直达）。 */}
      {embedded || standalone ? null : (
        <div id="gateway-connections-registry">
          <ConnectionsRegistrySection />
        </div>
      )}

      {/* Plain-text token opt-in: gated when secure storage is unavailable and a
          new token would be persisted. Confirm resumes the remembered save/apply. */}
      <ConfirmDialog
        confirmLabel={g.plainTextConfirmAction}
        description={g.plainTextConfirmDesc}
        destructive
        onClose={() => setPlainTextConfirm(null)}
        onConfirm={async () => {
          if (!plainTextConfirm) {
            return
          }

          await performSave(plainTextConfirm.apply, true)
        }}
        open={plainTextConfirm !== null}
        title={g.plainTextConfirmTitle}
      />
    </SettingsContent>
  )
}
