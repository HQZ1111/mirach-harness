/**
 * The host bridge — the one place that answers `window.hermesDesktop.api(...)`.
 *
 * Upstream the Electron main proxies that call to the hermes backend over HTTP,
 * so the renderer never learns where data comes from. Here the only backend is
 * pi, reached through Tauri IPC. Rather than rewrite every api/*.ts helper, this
 * routes the paths they actually request:
 *
 *   /api/skills*            → pi_capabilities / pi_read_skill / pi_set_skill_enabled
 *   /api/learning/node      → pi_read_skill / pi_write_skill / pi_delete_skill
 *   /api/tools/toolsets*    → pi_capabilities / pi_set_toolset_enabled
 *   /api/mcp/*              → pi_mcp_servers / upsert / remove / test
 *   /api/profiles           → the single local profile
 *   /api/analytics/usage    → pi_usage_snapshot
 *
 * A path with no pi counterpart REJECTS with the reason (rule 12): the mirrored
 * UI has real error states for a failed read, and an empty-but-successful
 * response would read as "no skills installed" instead of "this backend does not
 * implement it".
 *
 * Also installed: the bridge members the mirrored tree calls through optional
 * chaining. Anything the host cannot do stays absent — call sites treat absence
 * as "not available", which is true here.
 */

import { invoke } from '@tauri-apps/api/core'

import { invokeOnce } from '@/lib/ipc'
import type {
  DesktopConnectionConfig,
  DesktopConnectionConfigInput,
  DesktopConnectionProbeResult,
  DesktopConnectionTestResult,
  DesktopConnectionsRegistry,
  DesktopRegistryConnectionInput
} from '@/types/hermes-connections'

import { installBridge } from './routes'
import { notify } from './store/notifications'
import {
  refreshConnectionsRegistry,
  removeConnection,
  saveConnection,
  selectConnection
} from './store/connections'

// ── Route table ─────────────────────────────────────────────────────────────

interface RouteContext {
  body: unknown
  method: string
  query: URLSearchParams
}

type RouteHandler = (ctx: RouteContext) => Promise<unknown>

interface PiSkillRow {
  category: string
  description: string
  enabled: boolean
  name: string
  source: string
}

interface PiToolsetRow {
  configured: boolean
  description: string
  enabled: boolean
  key: string
  label: string
  name: string
  tools: string[]
}

/** pi's skill source → hermes' provenance (see hermes.ts for the rationale). */
function provenanceOf(source: string): 'agent' | 'bundled' | 'external' | 'hub' {
  if (source === 'project' || source === 'user') return 'agent'
  if (source.startsWith('package:')) return 'hub'
  return 'external'
}

const ROUTES: { pattern: RegExp; handle: RouteHandler }[] = [
  {
    // bots 插件的名册源（hermes gateway `profiles.list`）。bot = 本地 profile；
    // ui_meta['hermes-bots'] 是插件的展示元数据（host 的 BotPreset 字段直译）。
    pattern: new RegExp('^/api/profiles/list$'),
    handle: async () => {
      const { botsStore } = await import('@/components/panes/hub/bots-store')
      const bots = botsStore.getState().bots
      return {
        primaryConnectionId: 'local',
        profiles: bots.map(bot => ({
          name: bot.name,
          title: bot.title,
          description: bot.description,
          has_avatar: Boolean(bot.image),
          canonical_session: bot.chatSessionId ? { session_id: bot.chatSessionId } : null,
          ui_meta: {
            'hermes-bots': {
              title: bot.title,
              description: bot.description,
              color: bot.color,
              shape: bot.shape,
              image: bot.image,
              imageKind: bot.imageKind,
              custom: bot.custom,
              pinned: bot.pinned,
              hidden: bot.hidden,
              sectionId: bot.sectionId,
              sectionName: bot.sectionName
            }
          }
        }))
      }
    }
  },
  {
    pattern: /^\/api\/skills$/,
    handle: async () => {
      const caps = await invokeOnce<{ skills: PiSkillRow[] }>('pi_capabilities')
      return caps.skills.map(skill => ({
        category: skill.category || 'general',
        description: skill.description,
        enabled: skill.enabled,
        name: skill.name,
        provenance: provenanceOf(skill.source)
      }))
    }
  },
  {
    pattern: /^\/api\/skills\/content$/,
    handle: async ctx => {
      const name = required(ctx.query, 'name')
      const skill = await invokeOnce<{ contents: string; name: string; path: string }>('pi_read_skill', { name })
      return { content: skill.contents, name: skill.name, path: skill.path }
    }
  },
  {
    pattern: /^\/api\/skills\/toggle$/,
    handle: async ctx => {
      const body = ctx.body as { enabled?: boolean; name?: string }
      const name = String(body.name ?? '')
      if (!name) throw new Error('技能名为空')
      await invokeOnce<null>('pi_set_skill_enabled', { enabled: Boolean(body.enabled), name })
      return { enabled: Boolean(body.enabled), name, ok: true }
    }
  },
  {
    pattern: /^\/api\/learning\/node$/,
    handle: async ctx => {
      if (ctx.method === 'DELETE') {
        const body = ctx.body as { id?: string }
        await invokeOnce<null>('pi_delete_skill', { name: String(body.id ?? '') })
        return { message: 'deleted', ok: true }
      }
      if (ctx.method === 'PUT') {
        const body = ctx.body as { content?: string; id?: string }
        const content = String(body.content ?? '')
        const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content)
        const description = frontmatter ? (/^description:\s*(.+)$/m.exec(frontmatter[1])?.[1] ?? '').trim() : ''
        if (!description) {
          return { message: 'SKILL.md 的 frontmatter 缺少 description —— pi 的技能装载器要求它', ok: false }
        }
        await invokeOnce<null>('pi_write_skill', {
          body: frontmatter ? frontmatter[2] : content,
          description,
          name: String(body.id ?? '')
        })
        return { message: 'saved', ok: true }
      }
      const id = required(ctx.query, 'id')
      const skill = await invokeOnce<{ contents: string; name: string }>('pi_read_skill', { name: id })
      return { content: skill.contents, kind: 'skill', label: skill.name, ok: true }
    }
  },
  {
    pattern: /^\/api\/tools\/toolsets$/,
    handle: async () => {
      const caps = await invokeOnce<{ toolsets: PiToolsetRow[] }>('pi_capabilities')
      return caps.toolsets.map(row => ({
        configured: row.configured,
        description: row.description,
        enabled: row.enabled,
        label: row.label,
        name: row.name,
        tools: row.tools
      }))
    }
  },
  {
    // `/api/tools/toolsets/<name>` PUT = the enable toggle.
    pattern: /^\/api\/tools\/toolsets\/([^/]+)$/,
    handle: async ctx => {
      const name = decodeURIComponent(ctx.query.get('__name') ?? '')
      const body = ctx.body as { enabled?: boolean }
      await invokeOnce<null>('pi_set_toolset_enabled', { enabled: Boolean(body.enabled), key: name })
      return { enabled: Boolean(body.enabled), name, ok: true }
    }
  },
  {
    pattern: /^\/api\/mcp\/servers$/,
    handle: async ctx => {
      const workspace = workspaceCwd()
      if (ctx.method === 'PUT') {
        if (!workspace) throw new Error('没有活动工作区：MCP 服务器只能写进某个项目的 .pi/mcp.json')
        const body = ctx.body as { servers?: Record<string, Record<string, unknown>> }
        const servers = body.servers ?? {}
        const snapshot = await invokeOnce<Record<string, unknown>>('pi_mcp_servers', {
          cwd: workspace,
          projectTrusted: false
        })
        const current = serversFromSnapshot(snapshot)
        for (const name of Object.keys(current)) {
          if (!(name in servers)) await invokeOnce<boolean>('pi_mcp_remove_server', { cwd: workspace, name })
        }
        for (const [name, spec] of Object.entries(servers)) {
          const { env_keys, type, ...rest } = spec as Record<string, unknown>
          const normalized: Record<string, unknown> = { ...rest }
          if (type !== undefined && normalized.transport === undefined) normalized.transport = type
          if (env_keys !== undefined) normalized.env = env_keys
          await invokeOnce<null>('pi_mcp_upsert_server', { cwd: workspace, name, spec: normalized })
        }
        return { ok: true }
      }
      const snapshot = await invokeOnce<Record<string, unknown>>('pi_mcp_servers', {
        cwd: workspace,
        projectTrusted: false
      })
      return { servers: snapshot.servers }
    }
  },
  {
    pattern: /^\/api\/mcp\/servers\/([^/]+)\/test$/,
    handle: async ctx => {
      const name = decodeURIComponent(ctx.query.get('__name') ?? '')
      const workspace = workspaceCwd()
      if (!workspace) return { error: '没有活动工作区：项目级 MCP 服务器需要 cwd 才能测试', ok: false, tools: [] }
      const result = await invokeOnce<{ error?: string; ok: boolean; tools: { description: string; name: string }[] }>(
        'pi_mcp_test_server',
        { cwd: workspace, name, projectTrusted: false }
      )
      // keep the backend's explanation: a bare `ok:false` would hide why the
      // probe could not connect.
      return {
        ...(result.error === undefined ? {} : { error: result.error }),
        ok: result.ok,
        tools: result.tools
      }
    }
  },
  {
    pattern: /^\/api\/mcp\/servers\/([^/]+)\/enabled$/,
    handle: async ctx => {
      const name = decodeURIComponent(ctx.query.get('__name') ?? '')
      const workspace = workspaceCwd()
      if (!workspace) throw new Error('没有活动工作区：项目级 MCP 配置需要 cwd')
      const body = ctx.body as { enabled?: boolean }
      const snapshot = await invokeOnce<Record<string, unknown>>('pi_mcp_servers', {
        cwd: workspace,
        projectTrusted: false
      })
      const entry = serversFromSnapshot(snapshot)[name]
      if (!entry) throw new Error(`找不到 MCP 服务器：${name}`)
      const next = { ...entry }
      if (body.enabled) delete next.enabled
      else next.enabled = false
      await invokeOnce<null>('pi_mcp_upsert_server', { cwd: workspace, name, spec: next })
      return { ok: true }
    }
  },
  {
    pattern: /^\/api\/analytics\/usage$/,
    handle: async ctx => {
      const days = Number(ctx.query.get('days') ?? '30')
      return invokeOnce<Record<string, unknown>>('pi_usage_snapshot', { range: days > 0 ? `${days}d` : 'all' })
    }
  },
  {
    pattern: /^\/api\/profiles$/,
    handle: async () => {
      const caps = await invokeOnce<{ agentDir: string }>('pi_capabilities')
      const name = caps.agentDir.split(/[\\/]/).filter(Boolean).pop() ?? 'default'
      return { profiles: [{ is_default: true, name }] }
    }
  },
  {
    pattern: /^\/api\/profiles\/active$/,
    handle: async () => {
      const caps = await invokeOnce<{ agentDir: string }>('pi_capabilities')
      return { profile: caps.agentDir.split(/[\\/]/).filter(Boolean).pop() ?? 'default' }
    }
  },
  // ── 链式语音（chained）：hermes 网关 /api/audio/* 的宿主对偶 ────────────
  {
    pattern: /^\/api\/audio\/voice-config$/,
    handle: async () => ({
      // 宿主把两个方向都放在本机 Rust 里完成（OpenAI 音频 API）；如实报
      // relay——voice-client-direct 会因此回落到下面对 relay 的直连端点。
      stt: { mode: 'relay' as const },
      tts: { mode: 'relay' as const }
    })
  },
  {
    pattern: /^\/api\/audio\/speak$/,
    handle: async ctx => {
      const body = ctx.body as { text?: string }
      const result = await invokeOnce<{ data_url: string; mime_type: string; provider?: string }>(
        'pi_voice_chained_speak',
        { text: String(body?.text ?? '') }
      )
      return { ok: true, ...result }
    }
  },
  {
    pattern: /^\/api\/audio\/tts-lease$/,
    handle: async ctx => {
      // 宿主 TTS 是远端 OpenAI（无本地模型加载/卸载）——如实 noop：
      // 不假装有驻留表（leases null）。租约信号本身照收。
      const body = ctx.body as { active?: boolean; lease?: string }
      return {
        ok: true,
        lease: String(body?.lease ?? ''),
        active: Boolean(body?.active),
        leases: null,
        action: 'noop',
        provider: 'openai'
      }
    }
  },
  {
    pattern: /^\/api\/audio\/transcribe$/,
    handle: async ctx => {
      const body = ctx.body as { data_url?: string; mime_type?: string }
      const result = await invokeOnce<{ transcript: string; provider?: string }>(
        'pi_voice_chained_transcribe',
        { dataUrl: String(body?.data_url ?? '') }
      )
      return { ok: true, ...result }
    }
  }
]


function required(query: URLSearchParams, key: string): string {
  const value = query.get(key)
  if (!value) throw new Error(`缺少查询参数：${key}`)
  return value
}

function serversFromSnapshot(snapshot: Record<string, unknown>): Record<string, Record<string, unknown>> {
  const rows = Array.isArray(snapshot.servers) ? snapshot.servers : []
  const out: Record<string, Record<string, unknown>> = {}
  for (const row of rows) {
    const r = row as {
      args?: string[]
      command?: null | string
      name?: string
      transport?: string
      url?: null | string
    }
    if (typeof r.name !== 'string') continue
    const entry: Record<string, unknown> = { transport: r.transport ?? 'stdio' }
    if (r.command != null) entry.command = r.command
    if (Array.isArray(r.args) && r.args.length > 0) entry.args = r.args
    if (r.url != null) entry.url = r.url
    out[r.name] = entry
  }
  return out
}

/** The active workspace, needed by every project-scoped pi call. Wired by the
 *  host shell (runtime.tsx) so the capabilities page never guesses a cwd. */
let workspaceCwd: () => null | string = () => null

export function setBridgeWorkspaceCwd(read: () => null | string): void {
  workspaceCwd = read
}

/** Match a request against the table. `null` = no pi counterpart. */
function route(method: string, rawPath: string, body: unknown): Promise<unknown> | null {
  const [path, search = ''] = rawPath.split('?')
  const query = new URLSearchParams(search)

  for (const { pattern, handle } of ROUTES) {
    const match = pattern.exec(path)
    if (!match) continue

    // Capture groups become `__name` so handlers can read the id segment.
    for (const group of match.slice(1)) {
      if (group !== undefined) query.set('__name', group)
    }

    return handle({ body, method, query })
  }

  return null
}

/** `pi_connections_save` / `pi_connections_list` 返回的注册表快照（宿主形状）。 */
interface RegistryAfterSave {
  connections: { id: string; kind: string; label: string; url?: string; host?: string; user?: string }[]
  primary: string
}

export function installHostBridge(): void {
  installBridge({
    // The route handler returns `unknown` (each route knows its own shape); the
    // generic is re-typed here once, at the boundary — the same cast upstream's
    // `window.hermesDesktop.api<T>` performs over IPC.
    api: async <T,>(request: import('./global').MirachApiRequest): Promise<T> => {
      const handled = route(request.method ?? 'GET', request.path, request.body)
      if (!handled) {
        throw new Error(`端点「${request.path}」在本宿主不存在：pi 没有这个后端实现`)
      }
      return (await handled) as T
    },

    // Upstream Electron main calls shell.openExternal. The host's fs_open_url is
    // the same thing (and it is the ONLY one: it accepts http/https only, which
    // is exactly the set these call sites pass — provider auth pages, portal
    // links, docs).
    openExternal: async (url: string) => {
      await invoke<void>('fs_open_url', { url })
    },

    // Upstream Electron main reads the directory. fs_list is the host's own
    // directory reader (same shape: entries + an error CODE rather than a throw),
    // so the code is translated here — a failed read must not look like an empty
    // directory (rule 12).
    readDir: async (path: string) => {
      const result = await invoke<{ entries: { isDirectory: boolean; name: string; path: string }[]; error?: string }>(
        'fs_list',
        { path }
      )
      if (result.error) {
        throw new Error(`fs_list(${path}) 失败：${result.error}`)
      }
      return { entries: result.entries }
    },

    // Upstream Electron main reads these from Node (os / app.getLocale). The
    // renderer can read the same facts through the standard web APIs, so this is
    // a real implementation rather than an absence: `navigator.language` is the
    // OS/UI locale WebView2 reports, which is what upstream's `app.getLocale()`
    // returns on the same machine.
    getMachineProfile: async () => ({
      ageDays: null,
      arch: navigator.userAgent.includes('ARM64') ? 'arm64' : 'x64',
      locale: navigator.language ?? '',
      platform: navigator.userAgent.includes('Mac') ? 'darwin' : 'win32',
      release: '',
      username: ''
    }),

    // ── 2026-12-01 桥面补齐（上游 global.d.ts ↔ 宿主真实现）────────────────
    // 逐条原则：宿主有真话可说才提供（规矩 11），没有的成员**不加**
    // （插件 feature-detect；未提供的保留可见 tsc 错误，见 AGENTS 残余分类）。

    // 上游由 electron/feature-flags.ts 判"本平台是否带本地模型运行时"；宿主
    // 没有 hermes 的本地模型栈（引擎走云端 provider）——false 是事实。
    localModelsEnabled: false,

    // "是否在用电池"：上游主进程读 powerMonitor，渲染进程用 Battery Status API
    // 得到同一事实（WebView2 = Chromium，`getBattery` 可用）。API 不可用 =
    // 抛错（"未知"不能假装 "否"）。
    getOnBattery: async () => {
      const nav = navigator as Navigator & {
        getBattery?: () => Promise<{ charging: boolean }>
      }
      if (!nav.getBattery) {
        throw new Error('Battery Status API 不可用（无法判定是否在用电池）')
      }
      const battery = await nav.getBattery()
      return battery.charging === false
    },
    onBatteryChanged: (callback: (onBattery: boolean) => void) => {
      const nav = navigator as Navigator & {
        getBattery?: () => Promise<{ charging: boolean; addEventListener: (t: string, cb: () => void) => void; removeEventListener: (t: string, cb: () => void) => void }>
      }
      if (!nav.getBattery) {
        throw new Error('Battery Status API 不可用（无法订阅电量变化）')
      }
      let manager: Awaited<ReturnType<NonNullable<typeof nav.getBattery>>> | null = null
      let disposed = false
      const emit = () => {
        if (manager) callback(manager.charging === false)
      }
      void nav.getBattery().then((m) => {
        if (disposed) return
        manager = m
        m.addEventListener('chargingchange', emit)
        emit()
      })
      return () => {
        disposed = true
        manager?.removeEventListener('chargingchange', emit)
      }
    },

    // 麦克风权限：WebView2 下 getUserMedia 自己弹授权；拿到流即成功（立刻停掉轨道）。
    // 上游主进程剪贴板写入：WebView2 的 navigator.clipboard 是同一语义。
    writeClipboard: async (text: string) => {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        return false
      }
    },

    // 上游主进程给出当前后端 REST 连接。宿主没有 REST 网关连接面：本机引擎是
    // 进程内 AG-UI，远程网关走宿主自己的路由（pi_gateway_call）。这里如实抛错。
    getConnection: async () => {
      throw new Error('宿主没有 REST 网关连接面（本机引擎为进程内 AG-UI）')
    },

    requestMicrophoneAccess: async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        stream.getTracks().forEach(track => track.stop())
        return true
      } catch {
        return false
      }
    },

    // 上游主进程 notify（Electron `Notification` + 应用内 toast 面，返回
    // "是否已展示"）。宿主真实现 = hermes-shim 通知 store：上游 kind 是松
    // 字符串（electron/notification-types.ts），这里映射到宿主 toast 的四档；
    // 宿主 toast 无失败模式（恒展示并返回 id），`true` 是如实的"已展示"。
    notify: async (payload: import('@/hermes-mirror/global').HermesNotification) => {
      const rawKind = typeof payload?.kind === 'string' ? payload.kind : ''
      const kind: 'error' | 'info' | 'success' | 'warning' =
        rawKind === 'error' ? 'error' : rawKind === 'warn' || rawKind === 'warning' ? 'warning' : rawKind === 'success' ? 'success' : 'info'
      notify({
        detail: payload?.body,
        icon: payload?.icon,
        kind,
        message: payload?.body ?? payload?.title ?? payload?.tag ?? '',
        title: payload?.title
      })
      return true
    },

    // 群聊发送日志：文件 + 进程级锁（pi_journal.rs）。上游要主进程原子性的
    // 原因（多窗口做不到原子读改写）在这里同样成立——宿主多窗口共用这个进程，
    // Rust 侧一把 Mutex 就是真正的串行点。
    preparedSubmissions: {
      read: () => invoke<string>('pi_prepared_submissions_read'),
      update: (key: string, entry: string | null) =>
        invoke<void>('pi_prepared_submissions_update', { key, entry }),
      compareAndSet: (key: string, expected: string | null, entry: string | null) =>
        invoke<{ applied: boolean; current: string | null }>('pi_prepared_submissions_cas', {
          key,
          expected,
          entry
        })
    },

    // ── 远程连接设置（hermes `probeConnectionConfig` / `testConnectionConfig` /
    //    `applyConnectionConfig` / `oauth*` 的宿主对偶）───────────────────────
    // 安装浮层「连接已有 Mirach」表单与设置页的网关连接共用这几个成员：
    //   · probe/test = `pi_connections_probe`（未保存 draft 直接探网关，等
    //     gateway.ready；不写注册表、不碰 keyring）；
    //   · apply = `pi_connections_save`（token 只写 keyring）+ 设为主要；
    //   · OAuth 宿主没有（pi 网关是 token 鉴权）—— 如实抛错，不假装登录。
    probeConnectionConfig: async (url: string) => probeConnection(url, null),
    testConnectionConfig: async (payload: DesktopConnectionConfigInput) => {
      // SSH draft 不能直接探测：宿主探活按注册表 id 走 `pi_connections_test`
      //（SSH 行先起 `ssh -N -L` 隧道再 probe），未保存的 draft 没有 id。
      // 上游这里能拿表单字段直接探远端；宿主如实拦下并给出下一步，不伪造可达。
      if (payload.mode === 'ssh') {
        throw new Error(
          'SSH 连接需要先保存再测试：先点「保存并重连」把该 SSH 连接写入注册表，再用注册表行的「测试」按钮探测（宿主未实现未保存 SSH draft 的直接探测）'
        )
      }

      return probeConnection(payload.remoteUrl ?? '', payload.remoteToken ?? null)
    },
    applyConnectionConfig: async (payload: DesktopConnectionConfigInput) => {
      const mode = payload.mode
      if (mode === 'local') {
        // 「本机」不需要写注册表（local 恒存在且是兜底）。
        return { ok: true }
      }

      // SSH（用户 2026-11-29 追问："ssh连接呢？"）：hermes 的首次运行表单没有
      // SSH 字段（SSH 在设置页注册表里），但 payload 类型里有 ssh* 字段，宿主
      // 注册表也支持 kind='ssh'（`pi_ssh::ensure_tunnel` 起 `ssh -N -L`）。
      // 这里按她的字段如实落表，别把 ssh 误存成 remote。
      if (mode === 'ssh') {
        const host = (payload.sshHost ?? '').trim()
        if (!host) {
          throw new Error('SSH 连接缺少主机地址')
        }
        const user = (payload.sshUser ?? '').trim()
        const label = user ? `${user}@${host}` : host
        const registry = await invoke<RegistryAfterSave>('pi_connections_save', {
          connection: {
            id: '',
            kind: 'ssh',
            label,
            host,
            user: user || undefined,
            port: payload.sshPort ?? undefined,
            keyPath: (payload.sshKeyPath ?? '').trim() || undefined,
            remoteProfile: (payload.sshRemoteProfile ?? '').trim() || undefined
          }
        })
        const saved = registry.connections.find(c => c.kind === 'ssh' && c.host === host && (c.user ?? '') === user)
        if (!saved) {
          throw new Error('保存后未在连接注册表里找到该 SSH 连接')
        }
        await invoke('pi_connections_set_primary', { id: saved.id })
        return { ok: true, connectionId: saved.id }
      }

      const url = (payload.remoteUrl ?? '').trim()
      if (!url) {
        throw new Error('缺少 Gateway URL')
      }
      const kind = mode === 'cloud' ? 'cloud' : 'remote'
      let label = url
      try {
        label = new URL(url).host || url
      } catch {
        // 非标准 URL 就用原文当 label（保存端还会做查重）
      }
      const registry = await invoke<RegistryAfterSave>('pi_connections_save', {
        connection: {
          id: '',
          kind,
          label,
          url,
          authMode: payload.remoteAuthMode ?? 'token',
          token: payload.remoteToken ?? ''
        }
      })
      const saved = registry.connections.find(c => c.kind === kind && c.url === url)
      if (!saved) {
        throw new Error('保存后未在连接注册表里找到该连接')
      }
      await invoke('pi_connections_set_primary', { id: saved.id })
      return { ok: true, connectionId: saved.id }
    },
    oauthLoginConnectionConfig: async () => {
      throw new Error('宿主暂不支持网关 OAuth 登录：请用会话令牌（token）方式连接')
    },
    oauthLogoutConnectionConfig: async () => ({
      ok: false,
      error: '宿主暂不支持网关 OAuth 登录'
    }),

    // ── 连接注册表（hermes `window.hermesDesktop.connections`）───────────────
    // hermes 连接设置页（gateway-settings / connections-registry 的宿主移植）
    // 的数据面：Rust `pi_connections_*` 全都有，这里只做形状映射。
    // setLaunchMode / updateAll 宿主没有对应 IPC（hermes 的启动模式/舰队更新），
    // 不实现 —— 上游调用点都是可选的（`bridge?.updateAll`），缺了就不渲染。
    connections: {
      list: async () => refreshConnectionsRegistry(),
      save: async (payload: DesktopRegistryConnectionInput) => ({
        registry: await saveConnection(payload)
      }),
      remove: async (id: string) => ({ registry: await removeConnection(id) }),
      setPrimary: async (id: string) => ({ registry: await selectConnection(id) }),
      test: async (id: string) => testRegistryConnection(id),
      onChanged: (cb: (payload: { connectionId?: string; reason?: string }) => void) => {
        const handler = (event: Event) => {
          const detail = (event as CustomEvent<{ connectionId?: string; reason?: string }>).detail ?? {}
          cb(detail)
        }
        window.addEventListener('mirach:connections-changed', handler)
        return () => window.removeEventListener('mirach:connections-changed', handler)
      }
    },

    // ── 单连接配置读写（「核心连接」页 / 注册表编辑器共用）───────────────
    getConnectionConfig: async () => getConnectionConfigFromRegistry(),
    saveConnectionConfig: async (payload: DesktopConnectionConfigInput) => {
      await saveConnection(connectionConfigToRegistryInput(payload))
      return getConnectionConfigFromRegistry()
    },
    // SSH 建议/解析：宿主暂未解析 ~/.ssh/config（下一步），如实返回空表；
    // SSH 表单会自动回落到手填 host/user/port/key（上游同分支）。
    sshConfigHosts: async () => ({ hosts: [] }),
    sshResolveHost: async () => ({ hostname: null, identityFile: null, port: null, user: null }),

    // 媒体读取（Library 缩略图 / 预览、富围栏）：Rust `fs_read_data_url` 的桥。
    readFileDataUrl: (filePath: string) => invoke<string>('fs_read_data_url', { path: filePath }),
    readFileDataUrlForAttach: (filePath: string) => invoke<string>('fs_read_data_url', { path: filePath }),

    // 机器人名册（bots 插件的 `host.agents()`）：bot = 本地 profile。宿主只有
    // 本机一种持有方；远端连接作为 sources 列出（bot 行按 connectionKind 过滤）。
    getAgentRoster: async () => {
      const { botsStore } = await import('@/components/panes/hub/bots-store')
      const registry = await invoke<{ connections: { id: string; kind: string; label: string }[] }>('pi_connections_list')
      const connections = registry?.connections ?? []
      const sources = connections.map(c => ({
        connectionId: c.id,
        kind: c.kind,
        label: c.label,
        reachable: true
      }))
      const labelOf = (id: string) => connections.find(c => c.id === id)?.label ?? ''
      return {
        // profiles.list（= 同一份 botsStore）已代表本机来源，roster 合并据此
        // 去重；缺这行 Agents 页会出现同一个人两份。
        primaryConnectionId: 'local',
        // 单一真相：本机行只由 profiles.list 出（同读 botsStore）；roster 只补
        // 远程连接的 agent，避免同一列表映射两遍。
        agents: botsStore.getState().bots.filter(bot => bot.connectionId && bot.connectionId !== 'local').map(bot => {
          const connectionId = bot.connectionId || 'local'
          return {
            connectionId,
            connectionKind: connections.find(c => c.id === connectionId)?.kind ?? 'local',
            connectionLabel: labelOf(connectionId),
            handle: bot.name,
            profile: bot.name
          }
        }),
        sources
      }
    },

    logLine: line => console.log(line)
  } as unknown as NonNullable<Window["hermesDesktop"]>)
}

/** 未保存 draft 的探测 → hermes `DesktopConnectionProbeResult` 形状。 */
async function probeConnection(
  url: string,
  token: string | null
): Promise<DesktopConnectionProbeResult> {
  const trimmed = url.trim()
  if (!trimmed) {
    return {
      baseUrl: '',
      reachable: false,
      authMode: 'unknown',
      providers: [],
      version: null,
      error: '请先填写 Gateway 地址'
    }
  }
  const result = await invoke<{ ok: boolean; baseUrl: string; detail?: unknown; error?: string }>(
    'pi_connections_probe',
    { url: trimmed, token }
  )
  const detail = result.detail
  const version =
    detail && typeof detail === 'object' && 'version' in detail && typeof detail.version === 'string'
      ? detail.version
      : null
  return {
    baseUrl: result.baseUrl || trimmed,
    reachable: result.ok,
    // pi 网关是 token 鉴权，没有 OAuth provider 目录 —— 如实报 unknown。
    authMode: 'unknown',
    providers: [],
    version,
    error: result.ok ? null : result.error ?? '探测失败'
  }
}

/** 注册表连接的 Test（`pi_connections_test`）→ `DesktopConnectionTestResult`。 */
async function testRegistryConnection(id: string): Promise<DesktopConnectionTestResult> {
  const result = await invoke<{
    ok: boolean
    baseUrl?: string
    detail?: unknown
    error?: string
  }>('pi_connections_test', { id })
  const version =
    result.detail && typeof result.detail === 'object' && 'version' in result.detail && typeof result.detail.version === 'string'
      ? result.detail.version
      : null
  return {
    ok: result.ok,
    reachable: result.ok,
    baseUrl: result.baseUrl,
    version,
    error: result.ok ? null : result.error ?? '连接测试失败'
  }
}

const EMPTY_CONNECTION_CONFIG: DesktopConnectionConfig = {
  envOverride: false,
  mode: 'local',
  profile: null,
  remoteAuthMode: 'token',
  remoteOauthConnected: false,
  remoteTokenPreview: null,
  remoteTokenSet: false,
  secureTokenStorage: true,
  remoteTokenPlainText: false,
  remoteUrl: '',
  cloudOrg: '',
  sshHost: '',
  sshUser: '',
  sshPort: null,
  sshKeyPath: '',
  sshRemoteHermesPath: '',
  sshRemoteProfile: ''
}

/** 注册表 → `DesktopConnectionConfig`（「核心连接」页展示用，取 primary）。 */
async function getConnectionConfigFromRegistry(): Promise<DesktopConnectionConfig> {
  const registry = await invoke<DesktopConnectionsRegistry>('pi_connections_list')
  const primary = registry.connections.find(c => c.id === registry.primary) ?? registry.connections[0]
  if (!primary) {
    return { ...EMPTY_CONNECTION_CONFIG, secureTokenStorage: registry.secureTokenStorage }
  }
  return {
    ...EMPTY_CONNECTION_CONFIG,
    mode: primary.kind,
    remoteAuthMode: primary.authMode ?? 'token',
    remoteTokenPreview: primary.tokenPreview,
    remoteTokenSet: primary.tokenSet,
    secureTokenStorage: registry.secureTokenStorage,
    remoteUrl: primary.url ?? '',
    cloudOrg: primary.org ?? '',
    sshHost: primary.host ?? '',
    sshUser: primary.user ?? '',
    sshPort: primary.port ?? null,
    sshKeyPath: primary.keyPath ?? '',
    sshRemoteHermesPath: primary.remoteHermesPath ?? '',
    sshRemoteProfile: primary.remoteProfile ?? ''
  }
}

/** `DesktopConnectionConfigInput` → 注册表输入（新建/覆盖 primary 那条）。 */
function connectionConfigToRegistryInput(payload: DesktopConnectionConfigInput): DesktopRegistryConnectionInput {
  const kind = payload.mode
  const url = (payload.remoteUrl ?? '').trim()
  const host = (payload.sshHost ?? '').trim()
  const label =
    kind === 'ssh'
      ? (payload.sshUser ?? '').trim()
        ? `${(payload.sshUser ?? '').trim()}@${host}`
        : host
      : (() => {
          try {
            return new URL(url).host || url
          } catch {
            return url || 'Mirach'
          }
        })()
  return {
    kind,
    label,
    url: url || undefined,
    authMode: payload.remoteAuthMode ?? 'token',
    token: payload.remoteToken || undefined,
    host: host || undefined,
    user: (payload.sshUser ?? '').trim() || undefined,
    port: payload.sshPort ?? undefined,
    keyPath: (payload.sshKeyPath ?? '').trim() || undefined,
    remoteHermesPath: (payload.sshRemoteHermesPath ?? '').trim() || undefined,
    remoteProfile: (payload.sshRemoteProfile ?? '').trim() || undefined
  }
}
