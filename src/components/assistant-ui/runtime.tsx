/**
 * assistant-ui 运行时接入（L1，docs/pi-integration.md §7-3）：
 * ExternalStore 纯渲染 + XState 轮次机唯一真相（§0.2-5 定稿）。
 *
 * 数据流：常驻 EventSource（GET /ag-ui/stream，断线自动带 Last-Event-ID
 * 重连）→ AGUI_EVENT → 轮次机归约 → messages/isRunning 喂 ExternalStore；
 * 发送：POST /ag-ui 起 run（RUN_STARTED 经 SSE 到达后进 streaming 态）。
 * 会话列表（§7-4）：threadListAdapter 接 pi SessionIndex——threadId =
 * pi 会话 id，切换 = pi_open_session + HYDRATE 注入历史（真相在 pi）。
 */
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AssistantRuntimeProvider,
  MessageNotSentError,
  useExternalStoreRuntime,
  type AppendMessage,
  type SpeechSynthesisAdapter,
} from '@assistant-ui/react'
import { invoke } from '@tauri-apps/api/core'
import { useSelector } from '@xstate/react'
import { useStore } from 'zustand'

import { type TurnMessage, type TurnUsage } from './turn-actor'
import {
  $hostActiveSessionId,
  $hostFocusedSessionOwner,
  $hostFocusedSessionProfile,
  $hostFocusedStoredSessionId,
  $hostBusy,
} from '@/sdk/host'
import {
  collectAttachmentPlan,
  composePrompt,
  piAttachmentAdapter,
  type PiImagePayload,
} from './attachments'
import { convertTurnMessage } from './pi-hydrate'
import { sessionPreviewBridge } from './session-preview-bridge'
import {
  applyTranscriptPeek,
  hydrateTranscriptTail,
  peekTranscriptTail,
  registerTranscriptActor,
  resetTranscriptTail,
  setEngineAttaching,
  transcriptTailStore,
} from './transcript-paging'
import { approvalBridge } from './approval-bridge'
import {
  branchBridge,
  parseForkPoints,
  type ForkRequest,
  type OpenParentRequest,
  type SwitchRequest,
} from './branch-store'
import { connectionBridge } from './connection-store'
import { bootBridge } from '@/lib/boot-store'
import { errorBridge } from './error-bridge'
import { clearThreadScroll, threadScrollBridge } from './thread-scroll-store'
import { deleteSessionPanels } from '@/components/layout/session-panel-layout'
import { deriveTitle, firstUserMessageText, nextTitleInLineage } from './session-title'
import {
  backfillSessionTitles,
  nameFocusedSessionIfUnnamed,
  upgradeSessionTitleWithLlm,
  withBackfillBudget,
} from './session-title-backfill'
import { usageBridge, type UsageState } from './usage-bridge'
import { checkpointBridge, type RewindRequest } from './checkpoint-store'
import { costBridge } from './cost-bridge'
import { isQueueParked, sessionQueue } from './session-queue-store'
import { setQueueBridge } from './queue-bridge'
import { sendOutbox } from './send-outbox'
import { noteStallIfAny, sessionWork } from './session-work-store'
import { resumeBackoffMs, sessionResume } from './session-resume-state'
import { clearComposerDraft } from './composer-draft-store'
import { conversationDisplayStore } from './conversation-display-store'
import { timelineMarkerBridge } from './timeline-marker-store'
import { dispatchToolDetails } from './tool-sidecar'
import { askBridge } from './ask-bridge'
import { approvalQueue } from './approval-queue'
import { runComposerMiddleware } from '@/hermes-shim/contrib/composer-middleware'

import { sessionWorkspaceStore } from '@/components/panes/session-manage/session-workspace'
import {
  hydrateSessionMeta,
  mergeSessionRows,
  sessionCatalog,
  sessionDisplayName,
  type SessionsIndexResult,
} from '@/components/panes/session-manage/session-catalog'
import { cachedAppPrefs, loadAppPrefs, setRunActive, updateAppPrefs } from '@/lib/app-prefs'
import { dispatchNativeNotification, markNativeNotifyBaseline } from '@/lib/native-notify'
import {
  filterConfirmedRegistryRecords,
  mergeWorkspaceSessionRows,
  resolveSessionPath,
  unconfirmedRegistryIds,
  workspaceSessionIndex,
  type SessionPathResolution,
} from '@/components/panes/session-manage/workspace-session-registry'
import { emptySessionVictims } from '@/components/panes/session-manage/empty-chat-sweep'
import {
  ensureProjectForWorkspace,
  ensureWorkspaceProjects,
} from '@/components/panes/session-manage/workspace-projects'

/** 启动补登记「工作区 = 项目」只跑一次（新工作区在建会话前同步登记）。 */
let workspaceProjectsBackfilled = false
import { sidebarViewStore } from '@/components/panes/session-manage/sidebar-view'
import { mainViewStore } from '@/components/panes/main-view-store'
import { fsList } from '@/lib/fs'
import { pendingBotChatStore } from '@/lib/pending-bot-chat'
import {
  activeSessionCwd,
  reviewStore,
  scheduleReviewRefresh,
} from '@/components/panes/review-store'
import {
  setSessionThreadSwitcher,
  setStoredSessionOpener,
} from '@/components/panes/session-manage/session-tab-bridge'
import { setSessionListRefresher } from '@/components/panes/session-manage/session-refresh-bridge'
import { botsStore } from '@/components/panes/hub/bots-store'
import { isBotModePlumbingTitle } from '@/components/panes/hub/hidden-sessions'
import { selectBotsRoster } from '@/plugins/bots-selection-bridge'
import {
  followProfileBridge,
  profileStore,
  setActiveProfileLocal,
  setNewChatDraftRequester,
  setProfileFollower,
  setProfileSwitcher,
  useActiveProfile,
} from '@/components/panes/session-manage/active-profile-bridge'
import { useBotsFeatureDesired } from '@/plugins/bots-gate'

import {
  BoundarySpeechSynthesisAdapter,
  ensureSpeechSupportLogged,
} from './speech-adapter'
import { useAutoSpeakReplies } from './auto-speak'
import { sessionThreadKey, NEW_CHAT_THREAD_KEY } from './session-thread-key'

import {
  actorLastUsed,
  actorRegistry,
  armAcceptedInputGrace,
  closeMuxStream,
  dropActor,
  getOrCreateActor,
  hydratedKeys,
  muxState,
  resyncThread,
  shouldSkipReplayFrame,
} from './agent-stream'

/**
 * 焦点会话的 bot owner（插件 `host.state.focusedSessionOwner` 的对偶）。
 *
 * 机器人会话由 host-rpc 的 `session.create` 记双锚（`chatSessionId`）——只有
 * 命中锚的会话才报 owner（`{connectionId, profile: botName}`，与
 * `profiles.list` 的 RosterRow key 同源）。普通会话必须报 **null**：上游 SDK
 * 契约是无唯一 owner 时 fail closed，例程窗格（RoutinesPane）会退回花名册
 * 点选的 scope；伪造 `'local'` owner 会被当成 authoritative，匹配不到任何
 * 行 → 死锁在「这个机器人需要先出现在名单中」。
 */
let hostFocusBotsLoaded = false
function botOwnerForSession(sessionId: null | string): null | { connectionId: string; profile: string } {
  if (!sessionId) return null
  if (!hostFocusBotsLoaded) {
    hostFocusBotsLoaded = true
    botsStore.getState().load()
  }
  const bot = botsStore.getState().bots.find((b) => b.chatSessionId === sessionId)
  if (!bot) return null
  // connectionId 留空 = 本机（未 source-scoped）行。上游对 local 行的身份是
  // **裸名字**（botSelectionKey 只对 sourceScoped/remoteSource 行加
  // `connectionId::` 前缀）；带上 'local' 会让 bindProfileSync 把 $selectedBot
  // 写成 'local::name'——与 roster 行的选择键不匹配，例程窗格在"无焦点 bot"
  // 时也会退回空态。BotPreset.connectionId 是旧版远端占位标记，不能当
  // roster 身份用。
  return { connectionId: '', profile: bot.name }
}

/** 打开某个会话应当进入的环境（undefined = 该会话还未进目录且不是 bot
 *  会话，无法判定——不跟随）。bot 双锚优先（插件刚 mint 的 Bot Chat 还没
 *  进 pi_list_sessions，此时只有锚知道它属于哪个环境）。 */
function profileForSession(sessionId: string): string | null | undefined {
  const owner = botOwnerForSession(sessionId)
  if (owner) return owner.profile
  const entry = sessionCatalog.getState().entries[sessionId]
  return entry ? entry.profile ?? null : undefined
}

/** 自动命名已尝试过的会话（每会话只做一次——含失败，失败 console 可见、
 * 不静默重试；跨重启由 pi 持久的 name 字段 + 默认态判定兜住重名） */
const autoNamedSessions = new Set<string>()

/** 0 消息 Bot Chat 启动清扫只跑一次（跨重连不重复扫） */
let emptyBotChatSwept = false

/** 朗读适配器（read-aloud）：speechSynthesis 不存在的环境不注册（核心
 * capabilities.speech=false → UI 钮隐藏），console.info 一次 */
export const speechAdapter: SpeechSynthesisAdapter | undefined =
  ensureSpeechSupportLogged() ? new BoundarySpeechSynthesisAdapter() : undefined

/** 排队消息 id 序列（同毫秒双提交不得撞 id） */
let queuedSeq = 0
/** resume 自动重试定时器（按会话 id；用户手动切换会清掉）。 */
const resumeRetryTimers = new Map<string, number>()

/** 会话内容加载防抖窗口（peek+open+hydrate 每次 300-500ms；连点只跑最后一次）。 */
const SWITCH_DEBOUNCE_MS = 250

/** 首屏预览条数：只够铺满一屏（比整页 128 小，首帧解码/渲染少 60%），
 *  水合会把缺失的头部前插回来。 */
const PEEK_PAGE_SIZE = 48

/** titling.auto_title 配置门（pi Config TitlingSettings，config.rs:434-440；
 * settings.json 落盘 snake_case `auto_title`，读取侧 pi 另收 autoTitle/auto
 * 别名——门保持同款别名集）。显式 false = 用户关掉自动命名；缺省（无
 * settings 文件 / titling 键缺 / auto_title 缺 / true）= 开（上游默认 true）。 */
const isAutoTitleEnabled = async (): Promise<boolean> => {
  const settings = await invoke<unknown>('pi_get_settings')
  if (settings === null || settings === undefined) return true // 无配置文件 = 上游默认
  if (typeof settings !== 'object') {
    console.error('[pi] 自动命名：pi_get_settings 返回形状非法——跳过', settings)
    return false
  }
  const titling = (settings as Record<string, unknown>).titling
  if (!titling || typeof titling !== 'object') return true
  const t = titling as Record<string, unknown>
  return (t.auto_title ?? t.autoTitle ?? t.auto) !== false
}

/** POST /ag-ui 图片契约白名单（png/jpeg/webp/gif）——实现与解析在
 * attachments.ts（附件通道单一来源：类型分类 / 提示词 / adapter） */
export {
  NATIVE_IMAGE_MIMES,
  parseImageDataUrl,
  piAttachmentAdapter,
  type PiImagePayload,
} from './attachments'

/** pi SessionIndex 行（pi_list_sessions 返回，字段对齐上游 SessionMeta） */
interface PiSessionMeta {
  path: string
  id: string
  cwd: string
  timestamp: string
  messageCount: number
  lastModifiedMs: number
  sizeBytes: number
  name: string | null
}

interface ThreadListRow {
  status: 'regular'
  id: string
  title?: string
  custom?: Record<string, unknown>
}

/** fs_list 错误码 → 用户可见的工作区错误（ZCode 对不存在/非目录的
 * `project.directory-required` 同语义：选择即建会话前先证伪目标目录；
 * 空目录是合法工作区，只有读不了/不存在/不是目录才是错误）。 */
function describeWorkspaceDirectoryError(code: string, cwd: string): string {
  switch (code) {
    case 'ENOENT':
      return `文件夹不存在：${cwd}`
    case 'EACCES':
      return `没有访问权限：${cwd}`
    case 'ENOTDIR':
      return `不是文件夹：${cwd}`
    case 'invalid-path':
      return `文件夹路径无效：${cwd}`
    default:
      return `无法读取文件夹（${code}）：${cwd}`
  }
}

/** 会话文件路径比较（Windows：分隔符统一、去 `\\?\` 前缀、去尾分隔符、
 *  大小写不敏感）。lastSessionPath 与目录行的 path 可能一个来自 pi（`\`）
 *  一个来自前端登记表（`/`）——直接 `===` 会漏清"已删空会话"的启动恢复
 *  记录，下次启动对已删文件报「会话文件无法打开」（2026-11-26 实报）。 */
function sameStoredSessionPath(a: null | string | undefined, b: null | string | undefined): boolean {
  if (!a || !b) return false
  const key = (path: string) => {
    const raw = path.replace(/\//g, '\\').replace(/^\\\\\?\\/, '')
    const trimmed = raw.length > 3 ? raw.replace(/\\+$/, '') : raw
    return trimmed.toLowerCase()
  }
  return key(a) === key(b)
}

/** 渲染错误兜底：归约链路的任何意外不得白屏整个应用（只隔离聊天树）。 */
class RuntimeBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (this.state.error) {
      return (
        <div className="p-4 text-sm text-(--text-3)">
          聊天渲染出错：{String(this.state.error.message ?? this.state.error)}
        </div>
      )
    }
    return this.props.children
  }
}

export function AssistantRuntime({ children }: { children: ReactNode }) {
  // ── 焦点会话（多会话并存，2026-11-28 用户："切换会话时要不中断对话，
  // 像 hermes 那样多标签并存、后台继续跑"）——**每个会话一份轮次机投影**
  //（actorRegistry，键 = sessionThreadKey），切换 = 换焦点 actor：投影
  // 原样保留（在跑 run 的增量继续累积），不重水合、不重置、不打断。
  // hermes `useSessionStateCache` + "only the viewed session may stage into
  // the shared view" 的宿主对偶。
  const [currentThreadId, setCurrentThreadId] = useState<string | null>(null)
  const currentThreadIdRef = useRef<string | null>(null)
  currentThreadIdRef.current = currentThreadId
  const focusedThreadKey = sessionThreadKey(currentThreadId)
  const actorRef = getOrCreateActor(focusedThreadKey, focusedThreadKey)
  const messages = useSelector(actorRef, (s) => s.context.messages)
  const isRunning = useSelector(actorRef, (s) => s.matches('streaming'))
  const usage = useSelector(actorRef, (s) => s.context.usage)
  /** 在途的引擎打开（peek-first 会先画，但发送必须等引擎真就绪——
   *  prompt 持锁，打在旧会话上/撞 no active session 都是错误投递）。 */
  const pendingOpenRef = useRef<Promise<void> | null>(null)
  /** 切换落定闸（2026-11-28 实锤）：从**乐观选中那一帧**开始（不等防抖
   *  定时器），到 pi_open_session + 文件水合都完成才 resolve。
   *  用户实报"发出去的消息不显示、无报错，切换会话又出来了"的根因就是
   *  send 撞进这个窗口：currentThreadId 已指向新会话、引擎句柄/水合没就绪，
   *  POST 成功后随后的水合把投影按文件覆盖 → 乐观消息消失；切走再切回
   *  （重新水合）又出现。send 路径先等它。 */
  const switchSettledRef = useRef<{
    key: string
    promise: Promise<void>
    done: () => void
  } | null>(null)
  /** 每会话提交闸（hermes `acquireSubmitInFlight` 对偶，2026-11-28）：
   *  同一会话同一时刻只允许一个 POST 在飞——用户 Enter 与队列 drain 共用。
   *  没有它时两侧都能看到"空闲"并各发一次，引擎 lane 拒掉一个，留下一条
   *  空 assistant 段（用户实报"回复了三段，是错误的"）。TTL = hermes 的
   *  30s（POST 挂死不能永久锁死会话）。 */
  const submitInFlightRef = useRef(new Map<string, number>())
  const SUBMIT_IN_FLIGHT_TTL_MS = 30_000
  /** POST 在飞的心跳计数（闸续期用；见 postRun 的 gateHeartbeat）。 */
  const submitHeartbeats = useRef(new Map<string, number>())
  const acquireSubmit = useCallback((key: string): boolean => {
    const map = submitInFlightRef.current
    const at = map.get(key)
    const now = Date.now()
    if (at !== undefined && now - at < SUBMIT_IN_FLIGHT_TTL_MS) return false
    map.set(key, now)
    return true
  }, [])
  const releaseSubmit = useCallback((key: string) => {
    submitInFlightRef.current.delete(key)
  }, [])
  const isSubmitInFlight = useCallback((key: string): boolean => {
    const at = submitInFlightRef.current.get(key)
    return at !== undefined && Date.now() - at < SUBMIT_IN_FLIGHT_TTL_MS
  }, [])

  /** 等切换落定（有界：超时也放行，错误/超时由后续路径可见）。 */
  const waitForSwitchSettled = useCallback(async (timeoutMs: number) => {
    const current = switchSettledRef.current
    if (!current) return
    let timer: number | null = null
    try {
      await Promise.race([
        current.promise,
        new Promise<void>((resolve) => {
          timer = window.setTimeout(() => {
            console.error(
              `[pi] 会话切换 ${current.key} 未在 ${timeoutMs}ms 内落定——发送先继续（可能撞水合）`,
            )
            resolve()
          }, timeoutMs)
        }),
      ])
    } finally {
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [])
  /** 内容加载防抖（快速连点会话 → 取消上一次的 pending 加载，只执行最后一次） */
  const switchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** 上一次真正开跑的时间：单击走**前沿**（立即开跑，不再白等一个防抖窗）。 */
  const switchStartedAtRef = useRef(0)
  // 转录补页通道（thread.aui 的「显示更早」→ PREPEND_HISTORY）：模块级注册，
  // actor 随 runtime 生命周期更替。
  useEffect(() => {
    registerTranscriptActor(actorRef as unknown as Parameters<typeof registerTranscriptActor>[0])
  }, [actorRef])
  // 会话管理元数据水合（Rust session-meta.json → catalog 管理维度；旧
  // localStorage 键一次性迁移）。挂载即拉一次——早于任何管理动作。
  useEffect(() => {
    void hydrateSessionMeta().catch((e) =>
      console.error('[session-catalog] 元数据水合失败——管理维度空态', e),
    )
    // 启动静默窗：重连回放不弹通知（hermes markNativeNotifyBaseline 同语义）。
    markNativeNotifyBaseline()
  }, [])
  useEffect(() => {
    usageBridge.getState().setUsage(usage as UsageState | null)
  }, [usage])
  // RUN_ERROR 用户可见面（§0.3 错误即错误）：轮次机 context.error 经桥
  // 传给 thread.aui 的错误条——机器在下一个 run 的 RUN_STARTED 归约里
  // 清 error，错误条随之消失。桥不持真相（真相在轮次机 context）。
  const runError = useSelector(actorRef, (s) => s.context.error)
  useEffect(() => {
    errorBridge.getState().setError(runError)
  }, [runError])
  // OS 通知：回合收尾（成功/失败）各派发一条，窗口失焦才亮。
  const notifyWasRunningRef = useRef(false)
  useEffect(() => {
    const wasRunning = notifyWasRunningRef.current
    notifyWasRunningRef.current = isRunning
    if (!wasRunning || isRunning) return
    const threadId = sessionCatalog.getState().activeId
    const entry = threadId ? sessionCatalog.getState().entries[threadId] : undefined
    dispatchNativeNotification({
      kind: runError === null ? 'turnDone' : 'turnError',
      title: (entry && sessionDisplayName(entry)) || 'Mirach',
      body: runError === null ? '本轮已完成' : '本轮执行失败',
      sessionId: threadId,
      activeSessionId: sessionCatalog.getState().activeId,
    })
  }, [isRunning, runError])
  // thread.state 透传（s.thread.state）：压缩横幅 / 中断态的机器投影——
  // 与 usageBridge/errorBridge 不同，这两个只在 thread.aui 消费，直接走
  // adapter 的 state 通道，不再加桥（真相仍在轮次机 context）
  const compaction = useSelector(actorRef, (s) => s.context.compaction)
  const interrupted = useSelector(actorRef, (s) => s.context.interrupted)
  // 提供方自动重试投影（同上：真相在轮次机 context，UI 直接读 state 通道）
  const providerRetry = useSelector(actorRef, (s) => s.context.providerRetry)
  // 焦点 actor 的 streaming 状态同步进工作态 store（后台 actor 由 2s 对账同步）
  useEffect(() => {
    sessionWork.getState().setActorStreaming(focusedThreadKey, isRunning)
    if (isRunning) noteStallIfAny(focusedThreadKey)
  }, [focusedThreadKey, isRunning])

  // 自动朗读回复（hermes use-auto-speak-replies 宿主对偶，2026-11-28）：
  // 主 runtime = 焦点会话；分栏在 session-runtime.ts 各自挂载，同一会话
  // 两处挂载由模块级去重表（先到先读）兜住。
  useAutoSpeakReplies({ messages, isRunning })

  // ── 审查面板的自动刷新触发（hermes store/review.ts 的模块级订阅对偶）──
  //
  // 上游挂在 `$busy`（活动会话的忙标志）与 `$workspaceChangeTick` 上：
  //  - busy **上升沿** → 记本轮基线（`git rev-parse HEAD`），供 lastTurn scope；
  //  - busy **下降沿**（一轮结束）→ 防抖刷新变更列表 + 过期就重查 gh/PR。
  // 宿主没有 `$workspaceChangeTick` 事件源（pi 的工具事件在轮次机里），
  // 用"轮次起止"这一条边覆盖同一个需求（工具改动都在轮内发生）；文件外部
  // 改动由面板的刷新钮与窗口 focus 兜底。
  //
  // 边沿变量复用下方收尾段的 `reviewWasRunningRef`（同一 render 作用域）。
  useEffect(() => {
    if (isRunning === reviewWasRunningRef.current) return
    reviewWasRunningRef.current = isRunning
    if (isRunning) {
      const cwd = activeSessionCwd()
      if (cwd) void reviewStore.getState().captureTurnBase(cwd)
      return
    }
    scheduleReviewRefresh()
  }, [isRunning])

  const [endpoint, setEndpoint] = useState<{ port: number; token: string } | null>(null)
  const endpointRef = useRef(endpoint)
  endpointRef.current = endpoint

  // ── 会话列表（§7-4 侧栏 sessions）——threadId = pi 会话 id（与
  // pi_get_state.sessionId 同源），path 存 custom 供打开/删除使用。
  // **真相源 = sessionCatalog**（用户定稿：会话名/项目名单一存储，所有
  // 消费方——侧栏/双行块/workspace 页签名——只读 catalog）；本组件是
  // 唯一写入者（pi_list_sessions 灌入 + 消息流派生标题）。assistant-ui
  // 的 threads 数组从 catalog 派生（title = 统一显示名）。
  // 必须声明在挂载 effect 之前（effect 依赖数组 render 期求值，TDZ）。
  // （currentThreadId/currentThreadIdRef 上移到组件头——焦点 actor 依赖它，
  // 多会话并存 2026-11-28。）
  // 【bisect】threads 暂回本地 state（title=统一显示名）；catalog 并行灌入。
  const [threads, setThreads] = useState<ThreadListRow[]>([])
  const threadsRef = useRef<ThreadListRow[]>([])
  threadsRef.current = threads

  // 活动会话切换 → catalog（消费方经 activeId 取显示名/项目名）。
  useEffect(() => {
    sessionCatalog.getState().setActive(currentThreadId)
    // 插件 host.state：活动会话（草稿态 null）——花名册高亮/屏幕门户读它。
    $hostActiveSessionId.set(currentThreadId)
    $hostFocusedStoredSessionId.set(currentThreadId)
    // 焦点 owner：只有机器人会话（双锚命中）报真名，普通会话报 null
    // （见 botOwnerForSession 注释——伪造 owner 会让例程窗格死锁）。
    const owner = botOwnerForSession(currentThreadId)
    $hostFocusedSessionOwner.set(owner)
    $hostFocusedSessionProfile.set(owner?.profile ?? 'local')
  }, [currentThreadId])

  // 花名册加载完成后**重算一次 owner**（2026-11-28 审查 P1-5）：首次
  // botOwnerForSession 调用时 bots 还是空数组，owner 恒为 null；而上面那个
  // effect 只在 currentThreadId 变化时跑——启动时恢复的 bot 会话会一直报
  // null（例程窗格据此退回名册 scope，看起来"这个机器人需要先出现在名单中"）
  // 直到用户手动切一次会话。订阅 botsStore：行一出现就纠正。
  useEffect(() => {
    const apply = (): void => {
      const owner = botOwnerForSession(currentThreadIdRef.current)
      $hostFocusedSessionOwner.set(owner)
      $hostFocusedSessionProfile.set(owner?.profile ?? 'local')
    }
    apply()
    return botsStore.subscribe(apply)
  }, [])

  // 插件 host.state.busy：轮次机 streaming 态就是"在跑"（turn 机只有
  // idle/streaming 两态，工具执行发生在 streaming 内，不是独立状态）。
  useEffect(() => {
    const sub = actorRef.subscribe((snap) => {
      $hostBusy.set(snap.matches('streaming'))
    })
    return () => sub.unsubscribe()
  }, [actorRef])

  // 「运行期间」保持唤醒（设置 → 常规）：run 开始/结束把活动信号发给 Rust
  // 的 keep-awake 线程。其它模式（关闭/始终）下该信号无效果。
  useEffect(() => {
    void setRunActive(isRunning).catch((e) =>
      console.error('[app-prefs] run 活动信号发送失败（保持唤醒可能未按预期工作）', e),
    )
  }, [isRunning])

  // 记录「上次打开的会话」（设置 → 常规 → 启动时恢复上次会话）。
  // 目录/登记表可能晚于 currentThreadId 就绪，故订阅 catalog 变化再试；
  // 写盘只在值变化时发生（cached 比对），避免每个会话切换都落一次文件。
  useEffect(() => {
    const persist = (): void => {
      if (!currentThreadId) return
      const entry = sessionCatalog.getState().entries[currentThreadId]
      const path = entry?.path
      if (typeof path !== 'string' || path.length === 0) return
      // 管道会话（Router / Bot Chat / Group 成员）不是用户的「上次会话」：
      // 记进去会让下次启动直接打开内部提示（2026-11-27 打包版实机）。
      if (isBotModePlumbingTitle(entry.piName)) return
      if (sameStoredSessionPath(cachedAppPrefs()?.lastSessionPath, path)) return
      void updateAppPrefs({ lastSessionPath: path }).catch((e) =>
        console.error('[app-prefs] 记录上次会话失败（启动恢复将使用旧路径）', e),
      )
    }
    persist()
    return sessionCatalog.subscribe(persist)
  }, [currentThreadId])

  // 派生标题（首条用户消息——侧栏/双行块/页签名同源的"自动命名"）：pi
  // 无名时前端即时显示，消息流变化即重算写入 catalog。**新建会话的首条
  // user 只进 actor 的 optimistic 显示层**（durable 投影要等下一次 HYDRATE）
  // ——只读 durable 会把最常见的命名时机整体漏掉（2026-12-01 实机：新会话
  // 跑完首轮后 pi 名仍为空且命名被跳过）。
  const firstUserText = useSelector(
    actorRef,
    (s) => firstUserMessageText(s.context.messages) ?? firstUserMessageText(s.context.optimistic),
  )
  const derivedTitle = currentThreadId && firstUserText ? deriveTitle(firstUserText) : undefined
  useEffect(() => {
    if (!currentThreadId || !derivedTitle) return
    sessionCatalog.getState().setDerivedTitle(currentThreadId, derivedTitle)
    // 选择文件夹新建的会话不在 pi_list_sessions（会话根按 cwd 分裂），
    // 派生标题必须进登记表才能跨重启保住侧栏行名。
    workspaceSessionIndex.getState().setTitle(currentThreadId, derivedTitle)
  }, [currentThreadId, derivedTitle])

  const refreshThreads = useCallback(async () => {
    // 花名册先加载（会话显示名的降级判据要用 bot 名/显示名——旧
    // session.create 把档案名写进 pi name 的历史行按未命名显示）。
    if (botsStore.getState().bots.length === 0) botsStore.getState().load()
    // 项目注册表（侧栏 project 分组 / 行菜单归属标签的数据面）：只成功拉
    // 一次；失败置 projectsError（设置页可见、可手动重试），不自动循环重试。
    // includeDeleted=true：软删项目的名字仍要能解析（归属映射保留）。
    const before = sessionCatalog.getState()
    if (!before.projectsLoaded && before.projectsError === null) {
      try {
        await before.loadProjects(true)
      } catch (e) {
        console.error('[pi] 项目注册表读取失败（pi_projects_list）', e)
      }
    }
    // 双源并行：pi_list_sessions（旧形状，启动 cwd 的会话根，侧栏既有基线）
    // + pi_sessions_index（跨工作区/项目根，带 projectId 与诊断）。
    // 失败策略：索引失败 → 基线 + workspaceSessionIndex 补行照常（跨工作区
    // 会话暂不可见，错误 console 可见 + store.sessionsIndexError）；基线
    // 失败 → 用索引；两者都失败 → 保持现有列表不动（不把失败画成空态）。
    const [baseResult, indexResult] = await Promise.allSettled([
      invoke<PiSessionMeta[]>('pi_list_sessions'),
      invoke<SessionsIndexResult>('pi_sessions_index'),
    ])
    let index: SessionsIndexResult | null = null
    let indexError: string | null = null
    if (indexResult.status === 'fulfilled') {
      index = indexResult.value
    } else {
      indexError = String(indexResult.reason)
      console.error(
        '[pi] 跨根会话索引读取失败（pi_sessions_index）——跨工作区会话暂不可见',
        indexResult.reason,
      )
    }
    // 工作区 = 项目：首次刷新时把历史会话的 cwd 补登记到项目注册表，再
    // 重跑一次索引拿到 projectId（否则侧栏分组/项目页仍按「无项目」显示）。
    if (index !== null && !workspaceProjectsBackfilled) {
      workspaceProjectsBackfilled = true
      try {
        const created = await ensureWorkspaceProjects(index.sessions)
        if (created > 0) {
          await sessionCatalog.getState().loadProjects(true)
          index = await invoke<SessionsIndexResult>('pi_sessions_index')
          indexError = null
        }
      } catch (e) {
        console.error('[pi] 工作区项目补登记失败（项目页可能仍为空）', e)
      }
    }
    sessionCatalog.getState().applySessionIndex(index, indexError)
    if (baseResult.status === 'rejected') {
      console.error('[pi] 会话列表读取失败（pi_list_sessions）', baseResult.reason)
      if (index === null) return
    }
    const baseRows: ThreadListRow[] =
      baseResult.status === 'fulfilled'
        ? (baseResult.value ?? []).map((m) => ({
            status: 'regular' as const,
            id: m.id,
            title: m.name ?? undefined,
            // custom = SessionMeta 的前端投影面：path（打开/删除/导出）、
            // messageCount（未读水位）、lastModifiedMs（行龄）、cwd（工作区
            // 分组）、timestamp（created 排序）。
            custom: {
              path: m.path,
              messageCount: m.messageCount,
              lastModifiedMs: m.lastModifiedMs,
              cwd: m.cwd,
              timestamp: m.timestamp,
              // 基线 = 引擎活动环境自己的会话（跨环境聚合的标签；具名环境 =
              // 环境名，本体 = null——与 pi_sessions_index.profile 同形）。
              profile: profileStore.getState().profile,
            },
          }))
        : []
    // 选择文件夹建的会话在别的会话根里（pi_list_sessions 只扫启动目录）——
    // 登记表补行；活动登记会话的 messageCount 以 pi 真值回填（行尾"N 条
    // 消息"不长期停在 0）。这是 pi_sessions_index 就绪前的兜底面，索引
    // 成功时两边同一批会话由 mergeSessionRows 去重（索引覆盖同 id）。
    const activeId = currentThreadIdRef.current
    if (activeId && workspaceSessionIndex.getState().entries[activeId]) {
      try {
        // 返回后校验会话（2026-11-28 审查 P1-6）：await 期间用户可能已切走，
        // pi_get_state 给的是**新会话**的计数——不能写进旧会话的 stats。
        const st = await invoke<{ sessionId?: string | null; messageCount?: unknown }>(
          'pi_get_state',
        )
        if (st?.sessionId && st.sessionId !== activeId) {
          // 切走了：跳过本次回填（**不能 return**——后面还有登记表合并/项目补登记）
          console.error(
            `[pi] 会话状态回填跳过（活动会话已换）：want=${activeId} got=${st.sessionId}`,
          )
        } else if (typeof st?.messageCount === 'number' && Number.isFinite(st.messageCount)) {
          workspaceSessionIndex
            .getState()
            .updateStats(activeId, st.messageCount, Date.now())
        }
      } catch (e) {
        // 行仍可见（登记表的旧统计），但错误必须可见——不冒充已刷新。
        console.error('[pi] 工作区会话状态读取失败（行统计保持登记值）', e)
      }
    }
    // 登记表行的存在性闸门（2026-12-07 用户："会话不是只有一个真相源吗，
    // 会话没有了，列表从哪映射的？"）：登记表是 localStorage 的第二份
    // 持久化，删除失败/存储键消失时不会自行退场。索引成功时只并入
    // **存储里真实存在** 的 id（base + index），否则"会话没了、行还在"
    // 会留下点开就报"会话库缺少"的幽灵行；索引拉不到时保留全部
    // （失败面已可见，不把失败伪装成空列表）。
    const confirmedRegistryIds =
      index === null
        ? null
        : new Set<string>([
            ...baseRows.map((row) => row.id),
            ...index.sessions.map((row) => row.id),
          ])
    const withWorkspace = mergeWorkspaceSessionRows(
      baseRows,
      // 环境隔离：登记表按创建时的活动 profile 归属——具名环境只并入
      // 自己名下的跨工作区会话，本体环境只并入 profile 为空的旧记录。
      filterConfirmedRegistryRecords(
        Object.values(workspaceSessionIndex.getState().entries).filter(
          (record) => (record.profile ?? null) === profileStore.getState().profile,
        ),
        confirmedRegistryIds,
      ),
    )
    // 跨根合并：同 id 由索引覆盖（含 projectId/谱系），索引独有行追加。
    // custom 断言回 aui 的行形状（SessionCatalogRow.custom 是结构化子集，
    // 没有 string 索引签名；值本身仍是 JSON 对象，运行时同一份）。
    const rows: ThreadListRow[] = mergeSessionRows(withWorkspace, index?.sessions ?? []).map(
      (row) => ({
        status: 'regular' as const,
        id: row.id,
        ...(row.title === undefined ? {} : { title: row.title }),
        ...(row.custom === undefined
          ? {}
          : { custom: row.custom as Record<string, unknown> }),
      }),
    )
    // 单一真相源灌入：未读播种已并入 ingest（hermes ingestRows 语义）；
    // 侧栏 threads（assistant-ui）title 用统一显示名。会话真名保持 pi 原值
    // ——Bot Chat / 档案名污染由 sessionDisplayName 统一降级（2026-11-25
    // 用户："切换 bot 后会话名显示的是 bot 的名字"；此前的显示名覆写会把
    // bot 名当 piName 灌回 catalog，见 session-catalog 的降级判据注释）。
    sessionCatalog.getState().ingest(rows, currentThreadIdRef.current)
    setThreads(
      rows.map((r) => ({
        ...r,
        title: sessionDisplayName(sessionCatalog.getState().entries[r.id]),
      })),
    )
  }, [])

  /**
   * 启动清扫：0 消息空壳不留在磁盘上（2026-11-26 用户："没有消息的会话
   * 不要落盘啊"）。判据见 `emptySessionVictims`：0 消息 + 受保护 id 之外
   * （活动 / live / 发件箱 / 队列里还压着消息）。**不再按名字过滤**——
   * 2026-11-25 起新建会话无标题，旧判据只认 "Bot Chat" 漏掉全部未命名
   * 空壳；锚被清掉后也无从认。进程内只跑一次（跨重启执行）。
   */
  const sweepEmptyBotChats = useCallback(async (): Promise<void> => {
    if (emptyBotChatSwept) return
    emptyBotChatSwept = true
    try {
      const index = await invoke<{
        sessions?: { id: string; messageCount?: number; name?: string; path: string }[]
        roots?: { path: string; exists: boolean; error: string | null }[]
      }>('pi_sessions_index')
      const active = currentThreadIdRef.current
      let liveId: string | null = null
      try {
        liveId = (await invoke<{ sessionId?: null | string }>('pi_get_state')).sessionId ?? null
      } catch (e) {
        // **失败 ≠ 无 live 会话**（2026-11-28 审查 P2）：吞掉真错误时，若实际
        // 有 live 且恰为 0 消息的 Bot Chat，会被误当"可清"删掉。现在真错误
        // 可见（无 live 会话时 pi_get_state 正常返回 {sessionId:null}，不会进
        // 这里）。cleanup 仍继续：失败只影响"哪个不能删"的保护强度。
        console.error('[pi] Bot Chat 清理：活动会话查询失败（保护集可能不全）', e)
      }
      const protectedIds = new Set<string>(
        [active, liveId].filter((id): id is string => typeof id === 'string'),
      )
      // 发件箱 / 会话队列里还有**未退场条目**的 id：会话虽 0 条消息，但删了
      // 会丢待发词。两者键都是 `main:<id>`；空数组不算（outbox 的 retire
      // 会留下空桶，按 key 存在保护会把所有发过言的会话都算进去）。
      for (const [key, entries] of Object.entries(sendOutbox.getState().bySession)) {
        if (entries.length > 0 && key.startsWith('main:')) {
          protectedIds.add(key.slice('main:'.length))
        }
      }
      for (const [key, entries] of Object.entries(sessionQueue.getState().bySession)) {
        if (entries.length > 0 && key.startsWith('main:')) {
          protectedIds.add(key.slice('main:'.length))
        }
      }
      const lastPath = cachedAppPrefs()?.lastSessionPath
      const victims = emptySessionVictims(index.sessions ?? [], protectedIds)
      for (const victim of victims) {
        try {
          await invoke('pi_delete_session', { path: victim.path })
          for (const bot of botsStore.getState().bots) {
            if (bot.chatSessionId === victim.id) {
              botsStore.getState().patchMeta(bot.name, {
                chatSessionId: null,
                chatSessionPath: null,
              })
            }
          }
          // 恢复目标本身是空壳：删掉后同步清记录，否则下一次启动恢复报
          // "文件不存在"（本函数在恢复之前跑）。
          if (sameStoredSessionPath(lastPath, victim.path)) {
            void updateAppPrefs({ lastSessionPath: null }).catch((e) =>
              console.error('[app-prefs] 清除空会话的上次会话记录失败', e),
            )
          }
        } catch (e) {
          console.error(`[pi] 清理 0 消息会话失败（${victim.path}）`, e)
        }
      }
      if (victims.length > 0) {
        console.info(`[pi] 已清理 ${victims.length} 条 0 消息会话（不落盘规则）`)
      }
      // 失效登记行修剪：登记表是 localStorage 的第二份持久化，索引已成功
      // 列出该根（exists 且无 error）却仍不存在的 id = 真没了。只修 path
      // 落在成功扫描根里的记录（未扫描根的记录保留，别把"没扫到"当"没有"）。
      const indexedIds = new Set((index.sessions ?? []).map((s) => s.id));
      const scannedRoots = (index.roots ?? [])
        .filter((root) => root.exists && !root.error)
        .map((root) => root.path);
      const staleIds = unconfirmedRegistryIds(
        Object.values(workspaceSessionIndex.getState().entries),
        indexedIds,
        scannedRoots,
      );
      for (const id of staleIds) workspaceSessionIndex.getState().remove(id);
      const pruned = staleIds.length;
      // bot 双锚指向已不存在的会话 = 悬空，清掉（下次点击重新铸造）。
      for (const bot of botsStore.getState().bots) {
        if (bot.chatSessionId && !indexedIds.has(bot.chatSessionId)) {
          botsStore.getState().patchMeta(bot.name, {
            chatSessionId: null,
            chatSessionPath: null,
          });
        }
      }
      if (pruned > 0) {
        console.info(`[pi] 已修剪 ${pruned} 条失效登记行`)
      }
      try {
        localStorage.setItem(
          'mirach:last-empty-sweep',
          JSON.stringify({
            at: Date.now(),
            index: index.sessions?.length ?? 0,
            protected: [...protectedIds],
            victims: victims.map((v) => v.id),
            pruned,
          }),
        )
      } catch {
        // 诊断键，写不进不影响清扫
      }
    } catch (e) {
      console.error('[pi] 0 消息会话清扫失败', e)
    }
  }, [])


  // ── 启动链（端点发现 + 环境/目录/上次会话恢复）──
  // 多会话并存（2026-11-28）：SSE 订阅移到**焦点效果**（下方）——每个会话
  // 一条流，thread = `main:<id>`（与 POST 事件路由键同源）；切换会话 =
  // 换订焦点流，从焦点 actor 的 lastEventId 续放（在跑 run 的增量不丢，
  // 切换永不打断）。
  // EventSource 断线时浏览器自动带 Last-Event-ID 重连 = 免费续放。
  // dropped 相（浏览器放弃自动重连）的手动 Reconnect：connectionBridge
  // requestReconnect 递增 reconnectSeq → 两个 effect 都重跑（幂等）。
  const reconnectSeq = useStore(connectionBridge, (s) => s.reconnectSeq)
  // 启动页「重试」序号：启动失败后用户点重试 → 本 effect 重跑端点发现链。
  const bootRetrySeq = useStore(bootBridge, (s) => s.retrySeq)
  useEffect(() => {
    let cancelled = false
    void (async () => {
      bootBridge.getState().setBooting()
      // 端点发现带自动重试（2026-11-25 启动页全链路）：Rust setup 里引擎是
      // 异步起步的，WebView 首帧可能早于 `agui endpoint ready`——旧实现一次
      // invoke 失败就只 console.error，SSE 永不连接（聊天假死）。这里在
      // 20s 窗口内退避重试；耗尽才把失败交给启动页（可重试）。
      let ep: { port: number; token: string } | null = null
      let endpointError: unknown = null
      for (let attempt = 0; attempt < 40 && !cancelled && ep === null; attempt++) {
        try {
          ep = await invoke<{ port: number; token: string }>('get_agui_endpoint')
        } catch (e) {
          endpointError = e
          await new Promise((resolve) =>
            window.setTimeout(resolve, attempt < 5 ? 300 : 700),
          )
        }
      }
      if (cancelled) return
      if (ep === null) {
        console.error('[agui] endpoint 获取失败（自动重试耗尽）', endpointError)
        bootBridge
          .getState()
          .setFailed(
            endpointError instanceof Error ? endpointError.message : String(endpointError),
          )
        return
      }
      try {
        setEndpoint(ep)
        // 挂载水合（§7-4 多会话）：历史真相在 pi；**事件流的订阅在焦点效果**
        // （下方）——thread = 焦点会话键 `main:<id>`，游标 = 焦点 actor 的
        // lastEventId。多会话并存：每会话独立缓冲（引擎按会话路由），SSE
        // 按 Key 续放；会话内的 Last-Event-ID 断线重连照常免费续放。
        // 会话列表 + 当前线程 id（threadId 与 pi sessionId 同源）。
        // 环境隔离（hermes profile 对偶）：先把上次活动环境应用到引擎，再
        // 首刷目录——否则具名环境的会话（独立 home/sessions）一条都列不到。
        try {
          const applied = await invoke<null | string>('pi_profile_set_active', {
            profile: profileStore.getState().profile,
          })
          setActiveProfileLocal(applied ?? null)
        } catch (e) {
          console.error('[profile] 启动环境恢复失败——按本体环境列出会话', e)
          // UI 真相跟随引擎：按钮/菜单口径与列表同源，不装作已切过去。
          setActiveProfileLocal(null)
        }
        if (cancelled) return
        await refreshThreads()
        if (cancelled) return
        // 先 await：清扫里的删除命令跑完再走恢复/刷新，否则启动那一轮的
        // refreshThreads 会先把将被删的空行灌进列表（实机 2026-12-07：
        // 行在清扫后要等下一次刷新才消失）。
        await sweepEmptyBotChats()
        // 启动恢复到的会话 id（标题回填的排除项；try 外还要用，故放这里）
        let restoredSessionId: string | null = null
        try {
          let st: { sessionId: string | null } | null = null
          try {
            st = await invoke<{ sessionId: string | null }>('pi_get_state')
          } catch (e) {
            // 区分"正常无会话"（pi_get_state 报 no active session——首启预期
            // 域状态：threadId 置空 = ThreadList 高亮 New Chat）与真错误
            // （mutex 中毒/pi 内部错误）：真错误交给外层 catch 可见，不伪装
            // "无会话"（禁止兜底）。
            if (!String(e).includes('no active session')) throw e
          }
          if (cancelled) return
          // 冷启动恢复（设置 → 常规 → 启动时恢复上次会话）：**仅当引擎当前
          // 没有活动会话时**才恢复——页面 reload / HMR 时 live 会话优先，
          // 不能被上次记录覆盖。打开失败保持空态，错误必须可见。
          if (!st?.sessionId) {
            try {
              const prefs = await loadAppPrefs()
              if (cancelled) return
              if (prefs.restoreLastSession && prefs.lastSessionPath) {
                // 上次记录若是管道会话（Router: / Bot Chat / Group:），不是
                // 用户的阅读现场：清掉记录并停在 New Chat（2026-11-27 实机：
                // 打包版启动打开了 Router 的内部英文提示）。
                const lastPath = prefs.lastSessionPath
                const plumbing = Object.values(sessionCatalog.getState().entries).find(
                  (entry) =>
                    sameStoredSessionPath(entry.path, lastPath) &&
                    isBotModePlumbingTitle(entry.piName),
                )
                if (plumbing) {
                  void updateAppPrefs({ lastSessionPath: null }).catch((err) =>
                    console.error('[app-prefs] 清理管道会话的上次会话记录失败', err),
                  )
                } else {
                  // 大会话秒开：先读文件尾把尾部画出来（不依赖引擎），
                  // 引擎 open 在后台继续；下方统一的水合会在引擎就绪后对齐。
                  // 画到**该会话自己的 actor**（多会话并存：注册表按键持有）。
                  const peek = await peekTranscriptTail(lastPath)
                  if (cancelled) return
                  if (peek) {
                    const peekKey = sessionThreadKey(peek.sessionId)
                    applyTranscriptPeek(getOrCreateActor(peekKey, peekKey), peek, peek.sessionId)
                    setCurrentThreadId(peek.sessionId)
                    mainViewStore.getState().showChat()
                  }
                  const restoreOpen = invoke('pi_open_session', {
                    path: lastPath,
                  }).then(() => undefined)
                  pendingOpenRef.current = restoreOpen
                  // 装配提示保留到水合完成（见下方 hydrate 之后的 clear）——
                  // open 后立刻撤会露出空态开场一帧。失败路径在 catch 里撤
                  // （2026-11-26 用户："引擎还在准备中这是为什么"——不能残留）。
                  setEngineAttaching(true)
                  await restoreOpen
                  if (cancelled) return
                  st = await invoke<{ sessionId: string | null }>('pi_get_state')
                }
              }
            } catch (e) {
              const message = e instanceof Error ? e.message : String(e)
              setEngineAttaching(false)
              console.error(
                '[runtime] 恢复上次会话失败（文件被删 / 锁冲突？）——保持新会话空态',
                e,
              )
              // 启动恢复失败必须可见（规矩 12：不静默降级）。文件已不存在
              // 时清掉记录，避免每次启动重复对同一个已删文件报错；锁冲突等
              // 瞬时错误保留记录，下次启动还可以恢复。
              errorBridge.getState().setError(`恢复上次会话失败：${message}`, false)
              if (/os error 2|找不到指定的文件|not found|no such file/i.test(message)) {
                void updateAppPrefs({ lastSessionPath: null }).catch((err) =>
                  console.error('[app-prefs] 清理失效的上次会话记录失败', err),
                )
              }
            }
          }
          if (st?.sessionId) {
            restoredSessionId = st.sessionId
            const restoreKey = sessionThreadKey(st.sessionId)
            const restoreActor = getOrCreateActor(restoreKey, restoreKey)
            // 首屏只拉分支尾部一页（hermes tail hydration），「显示更早」按需补页
            // **水合 + SEEK 先于 setCurrentThreadId**：焦点效果据此从正确的
            // 游标开流（顺序反了会先从 0 开流，与文件水合竞态）。
            try {
              await hydrateTranscriptTail(restoreActor, st.sessionId)
            } finally {
              // 水合完成/失败都撤装配提示（失败由外层 catch 报错）。
              setEngineAttaching(false)
            }
            // 多会话并存：文件水合后把游标拨到该会话缓冲的当前头（缓冲里的
            // 历史已由文件覆盖，只收之后的增量）——焦点效果的 SSE 从这里续放。
            try {
              const cursor = await invoke<number>('pi_stream_cursor', {
                thread: restoreKey,
              })
              restoreActor.send({ type: 'SEEK', id: cursor })
              hydratedKeys.add(restoreKey)
            } catch (e) {
              console.error('[pi] 流游标获取失败（不 seek，直接续放）', e)
            }
            // **标题回填在启动页阶段完成**（用户 2026-11-28："会话名显示
            // 新会话这个为什么不在启动页加载完，再进主页"）。hermes 的会话
            // 标题来自网关会话列表（建会话即有名），宿主没有这个服务端面，
            // 等效做法 = 启动链里先补名、再开前台流（流 onopen 才让启动页
            // 退场）——进主页时侧栏已经是真名。带预算：超时放行走后台续跑。
            await withBackfillBudget(nameFocusedSessionIfUnnamed(st.sessionId), 3000).catch(
              (e) => console.error('[session-title] 焦点会话标题补齐失败', e),
            )
            await withBackfillBudget(
              backfillSessionTitles({ excludeIds: [st.sessionId] }),
              4000,
            ).catch((e) => console.error('[session-title] 历史会话标题回填失败', e))
            await refreshThreads()
            setCurrentThreadId(st.sessionId)
            // 滚动位置恢复请求（挂载水合成功路径）：视口（thread.aui 侧）
            // 消费后按持久化位置恢复阅读位
            threadScrollBridge.getState().requestRestore(st.sessionId)
            // 时间线标记（模型切换/压缩分隔线）：与消息同源、同索引，水合
            // 后必须一起重拉——否则刷新页面后分隔线整批消失。
            void timelineMarkerBridge.getState().refresh(st.sessionId)
          } else {
            // 无恢复会话（New Chat 启动）没有 ES onopen 信号：启动页在这里
            // 退场（端点 + 目录都就绪 = 引擎可用；恢复会话的 ready 由焦点流
            // onopen 补）。补名先跑一轮（带预算）——新主页第一帧就应该是
            // 历史会话的真名，不是成片 "New Chat"。
            await withBackfillBudget(backfillSessionTitles(), 4000).catch((e) =>
              console.error('[session-title] 历史会话标题回填失败', e),
            )
            await refreshThreads()
            setEngineAttaching(false)
            bootBridge.getState().setReady()
          }
        } catch (e) {
          // 真错误（pi_get_state 非"无会话"失败 / 水合失败）：保持当前状态并
          // console 可见，不伪装成功。泄漏路径的 es 由 cleanup close。
          console.error('[runtime] hydrate 失败', e)
        }
        // 审批挂起列表（§4.4 挂载拉取）
        approvalBridge
          .getState()
          .refresh()
          .catch((err) => console.error('[pi] 审批列表拉取失败', err))
        // 历史会话标题回填已上移到启动页阶段（恢复分支/New Chat 分支各自
        // await 带预算）——进主页前侧栏已是真名，这里不再补第二轮。
      } catch (e) {
        // 端点已发现、后续水合/列表失败：可见但不谎报启动失败（引擎可用，
        // 只是首屏数据没齐）——启动页由 SSE onopen 决定退场。
        console.error('[agui] 启动水合失败', e)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    refreshThreads,
    hydrateTranscriptTail,
    reconnectSeq,
    bootRetrySeq,
    sweepEmptyBotChats,
  ])

  // ── 多会话流（**单条多路 SSE**，2026-11-30 起）──────────────────────
  // 旧实现 = 每会话一条 EventSource（焦点 + 全部后台 streaming 会话，上限
  // ACTOR_CAP=12）。Chromium 同源 HTTP/1.1 只有 6 条连接：第 7 条起永远
  // CONNECTING，用户看到的就是"后台会话老是断开/不更新"。现在全窗口一条
  // `/ag-ui/stream/all`，帧 = `{thread, seq, event}`，按 thread 分发；
  // 后台会话不再需要单独保流，也不需要"空闲关流"。
  //
  // 断档纪律（ZCode `conversationProjectionStore` 规则 2 的宿主对偶）：
  // 只接受 `seq == lastEventId + 1` 的增量；**seq 跳号 = 断档 → 丢弃该帧并
  // 重水合（snapshot），不猜、不缓存补偿**。旧实现无条件把游标推进到新
  // seq，缓冲淘汰/半开连接造成的丢事件永远不可见（对话"少字/少段"的根因）。
  /** lane_busy 查询失败过的键（每键只 console 一次，避免 2s 轮询刷屏）。 */
  const busyWarnedRef = useRef(new Set<string>())
  const endpointRefForStreams = useRef(endpoint)
  endpointRefForStreams.current = endpoint

  const openMux = useCallback(() => {
    if (muxState.es) return
    const ep = endpointRefForStreams.current
    if (!ep) return
    let url = `http://127.0.0.1:${ep.port}/ag-ui/stream/all?token=${encodeURIComponent(ep.token)}`
    if (muxState.cursor > 0) url += `&lastEventId=${muxState.cursor}`
    const es = new EventSource(url)
    es.onmessage = (e: MessageEvent) => {
      try {
        muxState.cursor = Number(e.lastEventId || muxState.cursor)
        const envelope = JSON.parse(e.data) as {
          thread?: string
          seq?: number
          event?: { type: string } & Record<string, unknown>
        }
        const key = envelope?.thread
        const parsed = envelope?.event
        if (!key || !parsed) return
        // 工作态心跳（单一真相源）：任何事件到达都刷新 lastEventAt
        sessionWork.getState().markEvent(key)
        if (parsed.type === 'CUSTOM' && parsed.name === 'extension_ui_request') {
          approvalBridge
            .getState()
            .refresh()
            .catch((err) => console.error('[pi] 审批列表拉取失败', err))
        }
        if (parsed.type === 'CUSTOM' && parsed.name === 'ask_request') {
          askBridge
            .getState()
            .refresh()
            .catch((err) => console.error('[pi] 问题列表拉取失败', err))
        }
        if (parsed.type === 'CUSTOM' && parsed.name === 'tool_execution') {
          dispatchToolDetails(parsed.name, parsed.value, key)
        }
        const actor = actorRegistry.get(key)
        if (!actor) return
        const seq = Number(envelope.seq ?? 0)
        const ctx = actor.getSnapshot().context
        // 断档重水合的水位裁剪：重放区间（≤ dedupeUntil）里、水合快照已有
        // 的 messageId 事件只推游标不再 reduce（否则气泡重复）。快照之后的
        // 事件 seq > until 照常走下面的缺口检查。
        const dedupe = ctx?.seekDedupe
        const messageId =
          typeof parsed.messageId === 'string' ? parsed.messageId : undefined
        if (shouldSkipReplayFrame(dedupe, seq, messageId)) {
          actor.send({ type: 'SEEK_SKIP', id: seq })
          return
        }
        const cursor = actor.getSnapshot().context.lastEventId
        if (seq > 0 && cursor > 0 && seq > cursor + 1) {
          console.warn(`[mux] 断档 thread=${key} got=${seq} have=${cursor} —— 丢弃该帧并重水合`)
          void resyncThread(key)
          return
        }
        // 事件到达 = 该 actor 刚被使用（驱逐排序键；见 actorLastUsed）
        actorLastUsed.set(key, Date.now())
        actor.send({ type: 'AGUI_EVENT', event: parsed, id: seq })
      } catch (err) {
        console.error('[agui] 事件解析失败', err)
      }
    }
    es.onopen = () => {
      connectionBridge.getState().setConnected(true)
      bootBridge.getState().setReady()
    }
    es.onerror = (e) => {
      // EventSource 自动重连（Last-Event-ID 续放）；CLOSED = 浏览器放弃
      const source = e.target as EventSource
      if (source.readyState === EventSource.CLOSED) {
        muxState.es = null
        connectionBridge.getState().setDisconnected(true)
      }
    }
    muxState.es = es
  }, [])

  // 流对账：确保多路流在场；后台/焦点会话的 busy 投影照常维护（不再开流）。
  const focusedThreadKeyForStream = sessionThreadKey(currentThreadId)
  const reconcileStreams = useCallback(() => {
    const ep = endpointRefForStreams.current
    if (!ep) return
    openMux()
    for (const [key, actor] of actorRegistry.entries()) {
      const streaming = actor.getSnapshot().matches('streaming')
      sessionWork.getState().setActorStreaming(key, streaming)
      if (streaming) noteStallIfAny(key)
    }
  }, [openMux])

  /** postRun 的 ref 转发（后台 drain 的定时器 effect 定义在 postRun 之前；
   *  2026-11-28 审查 P1-10：两条 drain 共用同一实现，避免精简复制漂移）。 */
  const postRunRef = useRef<
    | null
    | ((
    message: string,
    images?: PiImagePayload[],
    submissionId?: string,
    keyAtSend?: string,
    gateHeldByCaller?: boolean,
  ) => void)
  >(null)

  // 焦点变化 → 立即对账（保证焦点流立刻开）
  useEffect(() => {
    reconcileStreams()
  }, [focusedThreadKeyForStream, endpoint, reconcileStreams])

  // **手动 Reconnect：先关掉多路流再重开**（2026-11-28 审查 P1）。EventSource
  // 在 readyState 仍为 CONNECTING/OPEN 时也可能已经死了（网络切换/引擎重启前的
  // 半开连接）——只靠 reconcile 会因"已有流"直接返回，「重连」按钮实际什么都
  // 不做。关掉后下面这轮 reconcile 会按新游标重开。
  useEffect(() => {
    if (reconnectSeq === 0) return
    closeMuxStream()
    reconcileStreams()
  }, [reconnectSeq, endpoint, reconcileStreams])

  // 周期对账（2s）：捕获后台 run 起跑（run start 时 actor 可能不在焦点）
  // 与收尾（idle → 关流 + drain 该会话的队列）。
  useEffect(() => {
    if (!endpoint) return
    const timer = window.setInterval(() => {
      reconcileStreams()
      // 引擎 lane 忙闲（**每会话**，2026-11-28 起引擎每会话独立句柄）：
      // busy 判据的第二源（hermes session.info 对偶）。键 = 焦点会话 +
      // 所有在册 actor（后台 streaming 的会话也要有自己的忙闲位）。
      const pollKeys = new Set<string>(actorRegistry.keys())
      const focusId = currentThreadIdRef.current
      pollKeys.delete(NEW_CHAT_THREAD_KEY) // 哨兵键没有引擎句柄（查询必失败）
      pollKeys.add(focusId ? sessionThreadKey(focusId) : 'main')
      for (const key of pollKeys) {
        invoke<boolean>('pi_lane_busy', { thread: key })
          .then((busy) => sessionWork.getState().setLaneBusy(key, busy))
          .catch((e) => {
            // 句柄被驱逐/从未打开（冷 actor、`main:__new__` 哨兵）——不是
            // 错误路径；每键只记一次，状态按"不忙"回落（真正的忙由 RUN_ERROR
            // 与 actor 状态可见）。
            if (!busyWarnedRef.current.has(key)) {
              busyWarnedRef.current.add(key)
              console.error(`[pi] lane_busy(${key}) 查询失败——该会话按 actor 状态判断`, e)
            }
            sessionWork.getState().setLaneBusy(key, false)
          })
      }

  // 后台 drain：所有空闲且有排队消息的会话都续发（hermes background
      // drain 同语义——"drains even when no composer is mounted"）。
      const state = sessionQueue.getState()
      for (const [key, items] of Object.entries(state.bySession)) {
        if (items.length === 0) continue
        if (isQueueParked(key)) continue // 失败预算耗尽：停放，不自动重试
        if (key === state.activeKey) continue // 焦点 drain 由收尾边沿触发
        const actor = actorRegistry.get(key)
        if (!actor || actor.getSnapshot().matches('streaming')) continue
        // 空闲 + 有排队 → 逐条发出（**走 postRun 同一条路**，2026-11-28
        // 审查 P1-10：此前这里是 postRun 的"精简复制"——缺提交闸、缺自动
        // 命名、缺 413 文案、失败只有 console（用户完全不可见），与焦点路径
        // 漂移是必然的）。先拿提交闸再出队（同 drainQueue 的 P0-2 修复）。
        if (isSubmitInFlight(key)) continue
        if (!acquireSubmit(key)) continue
        const next = sessionQueue.getState().takeFirst(key)
        if (!next) {
          releaseSubmit(key)
          continue
        }
        actor.send({
          type: 'USER_SUBMIT',
          text: next.text,
          // 稳定提交 id = 队列条目 id（重试沿用同 id → appendUser 幂等门挡重复）
          messageId: next.id,
          ...(next.imageDataUrls && next.imageDataUrls.length > 0
            ? { images: next.imageDataUrls }
            : {}),
          ...(next.files && next.files.length > 0 ? { files: next.files } : {}),
        })
        sendOutbox.getState().journalSend(key, {
          id: next.id,
          text: next.text,
          submission: next.submission ?? next.text,
          createdAt: Date.now(),
        })
        // 键即会话身份：postRun 从 keyAtSend 解出 sessionId 取 sessionPath，
        // 焦点与后台共用同一实现。闸所有权移交 postRun（它 finally 释放）。
        postRunRef.current?.(next.submission ?? next.text, next.images, next.id, key, true)
      }
    }, 2000)
    return () => window.clearInterval(timer)
  }, [endpoint, reconcileStreams, refreshThreads, acquireSubmit, releaseSubmit, isSubmitInFlight])

  /** 自动会话命名（规则段，hermes title_generator 两段式的即时段）：
   * POST 成功后对「默认态名」（pi SessionIndex 的 name 为 null/空 = 用户
   * 未命名）的会话，从首条 user 消息派生标题（deriveTitle——首个非空行、
   * 词边界截 48 字符+…），撞名走谱系编号追加 #N（nextTitleInLineage——
   * 既有最大号+1），pi_rename_session 落名后刷新线程列表。受
   * titling.auto_title 配置门约束（isAutoTitleEnabled）；每会话只尝试
   * 一次（autoNamedSessions 内存 Set，含失败——失败可见不重试）；LLM
   * 总结升级段不做（无凭据面）。全程独立 try/catch：命名失败不影响
   * 消息发送/run 流。 */
  const maybeAutoNameSession = useCallback(async (expectedSessionId?: string | null) => {
    let sessionId: string | null
    try {
      sessionId = (await invoke<{ sessionId: string | null }>('pi_get_state')).sessionId
    } catch (e) {
      console.error('[pi] 自动命名：pi_get_state 失败——跳过', e)
      return
    }
    if (!sessionId) {
      console.error('[pi] 自动命名：POST 成功但无活动会话（域异常）——跳过')
      return
    }
    // 只命名"发出这条 POST 的会话"（2026-11-28 审查 P1-4）：POST 完成后用户
    // 可能已切走，pi_get_state 返回的是**别的会话**——直接改名会把标题写到错
    // 的会话上（多会话并存下这是真能发生的一类串台）。
    if (expectedSessionId && sessionId !== expectedSessionId) {
      console.error(
        `[pi] 自动命名：活动会话与发送会话不符——跳过（want=${expectedSessionId} got=${sessionId}）`,
      )
      return
    }
    if (autoNamedSessions.has(sessionId)) return
    // 配置门（titling.auto_title）：显式 false = 用户关掉自动命名——
    // 不占命名名额（同一 run 内改回 true，下次 POST 即恢复触发）；
    // settings 读取失败 = 错误可见并跳过本次（同样不占名额）。
    try {
      if (!(await isAutoTitleEnabled())) return
    } catch (e) {
      console.error('[pi] 自动命名：pi_get_settings 读取失败——跳过', e)
      return
    }
    // 先占位再执行：并发 POST 不得重复触发同一会话的命名
    autoNamedSessions.add(sessionId)
    try {
      const metas = await invoke<PiSessionMeta[]>('pi_list_sessions')
      const self = (metas ?? []).find((m) => m.id === sessionId)
      if (!self) {
        console.error('[pi] 自动命名：会话不在索引中——跳过', sessionId)
        return
      }
      // 默认态判定：已有自定义名（用户命名/历史命名）→ 不动
      if (self.name) return
      // 历史被尾页截断时 store 里只有尾部消息——从尾部首条 user 派生标题
      // 会给出错误标题（不是会话开头那句话）。宁可留默认名，不造假。
      if (transcriptTailStore.getState().hasMore && transcriptTailStore.getState().sessionId === sessionId) {
        console.info('[pi] 自动命名：历史未全量水合（尾页模式）——跳过，可手动重命名')
        return
      }
      // 命名原料 = **按 sessionId 从注册表取 actor** 的投影 + optimistic 显示层。
      // 不读闭包捕获的 actorRef：new chat 流程里发送用的 actor（sendKey 派生）
      // 与渲染期 actorRef 可能不是同一绑定，闭包拿到旧键 actor 会让新会话的
      // 命名恒跳过（2026-12-01 实机：pi 名永远为空，直到下次 reload 由文件
      // 回填路径补名字）。新建会话跑首轮时首条 user 只进 overlay（durable 要
      // 等下一次 HYDRATE），所以 messages 与 optimistic 都要看。
      const namedActor = actorRegistry.get(sessionThreadKey(sessionId)) ?? actorRef
      const namingCtx = namedActor.getSnapshot().context
      const firstUser =
        firstUserMessageText(namingCtx.messages) ?? firstUserMessageText(namingCtx.optimistic)
      if (!firstUser) {
        console.error('[pi] 自动命名：没有可派生文本的首条 user 消息——跳过', sessionId)
        return
      }
      const derived = deriveTitle(firstUser)
      if (!derived) {
        console.error('[pi] 自动命名：首行派生标题为空——跳过', sessionId)
        return
      }
      // 谱系编号：与其它会话撞名时追加 #N（N = 既有最大号+1）
      const others = (metas ?? [])
        .filter((m) => m.id !== sessionId && m.name)
        .map((m) => m.name!)
      const title = nextTitleInLineage(derived, others)
      await invoke('pi_rename_session', { name: title })
      await refreshThreads()
      // **LLM 段**（hermes `title_generator` 两段式的第二段，2026-11-30）：
      // 共享 helper（文件首条 user 的命名链同样触发；llmAttempted 去重）——
      // 旁路不 await：写标题不得占提交闸，也不得拖慢 POST 收尾。
      void upgradeSessionTitleWithLlm(sessionId, title)
    } catch (e) {
      console.error('[pi] 自动命名失败（会话保持默认名，可手动重命名）', e)
    }
  }, [actorRef, refreshThreads])

  const postRun = useCallback(
    (
      message: string,
      images?: PiImagePayload[],
      submissionId?: string,
      keyAtSend?: string,
      /** 调用方（drainQueue）已持有提交闸并把所有权交给这里——不再 acquire，
       *  但 finally 里统一 release（2026-11-28 审查 P0-2）。 */
      gateHeldByCaller = false,
    ) => {
    const ep = endpointRef.current
    if (!ep) {
      // 非 onNew 入口（重发/队列 drain）走到这里时草稿未必还在——放回队列
      // 并给可见错误；端点恢复后 2s 对账会续发。
      const sendKeyNoEp = keyAtSend ?? sessionThreadKey(currentThreadIdRef.current)
      const itemId =
        submissionId ?? `queued-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const alreadyQueued = (sessionQueue.getState().bySession[sendKeyNoEp] ?? []).some(
        (q) => q.id === itemId,
      )
      if (!alreadyQueued) {
        sessionQueue.getState().enqueue(sendKeyNoEp, {
          id: itemId,
          text: message,
          ...(images && images.length > 0
            ? { images: images.map((img) => ({ data: img.data, mimeType: img.mimeType })) }
            : {}),
        })
      }
      errorBridge
        .getState()
        .setError('消息未发送：引擎端点未就绪（启动失败或重连中）——已留在队列等待续发', false)
      return
    }
    // **发送落点的会话键在发起点同步捕获**（2026-11-28 实锤）：此前
    // 闭包里三处 `sessionThreadKey(currentThreadIdRef.current)` 都在 await
    // 之后求值——POST/POST 成功后的发件箱退场/drain 预算归零会落到**切换后的
    // 另一个会话**上（用户实报"消息不知道去哪了、这个会话里什么都不显示"）。
    const sendKey = keyAtSend ?? sessionThreadKey(currentThreadIdRef.current)
    // 会话 id 从**键**取（键本身就是 `main:<id>`）——后台 drain 给的是非焦点键，
    // 用 currentThreadIdRef 会取到焦点会话的 sessionPath（审查 P1-10 的漂移）。
    const sessionIdAtSend = sendKey.startsWith('main:') ? sendKey.slice(5) : currentThreadIdRef.current
    // 提交闸：本会话已有 POST 在飞时**不重复发**（调用方已经按"忙"入队；
    // 这里再兜一层，防别处直接调 postRun 造成两个 run）。
    // 调用方已持有（drainQueue 先 acquire 再 takeFirst，防"出队后又被挡"丢
    // 消息，审查 P0-2）时跳过 acquire，release 仍由下面 finally 统一做。
    if (!gateHeldByCaller && !acquireSubmit(sendKey)) {
      // **2026-11-28 审查 P0-1**：不能只打日志——那条消息就凭空消失了。
      // 放回该会话的队列（队列是唯一的可见面），由 drain / 2s 后台对账续发。
      // 幂等：同 submissionId 已在队列里就不重复入队。
      const itemId = submissionId ?? `queued-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const alreadyQueued = (sessionQueue.getState().bySession[sendKey] ?? []).some(
        (q) => q.id === itemId,
      )
      if (!alreadyQueued) {
        sessionQueue.getState().enqueue(sendKey, {
          id: itemId,
          text: message,
          ...(images && images.length > 0
            ? { images: images.map((img) => ({ data: img.data, mimeType: img.mimeType })) }
            : {}),
        })
      }
      console.error(
        `[agui] ${sendKey} 已有提交在飞——本次 POST 转回队列（${itemId}），由 drain 续发`,
      )
      return
    }
    /** 提交闸心跳：POST 在飞期间每 5s 续期（引擎的 run 可以跑几十分钟，
     *  agui POST 直到 run 结束才返回——不能按固定 TTL 判"挂死"，否则长 run
     *  跑到 30s 后闸失效、同会话可再发一条（审查 P1-11）。上限 60 分钟。 */
    const gateHeartbeat = window.setInterval(() => {
      const beats = (submitHeartbeats.current.get(sendKey) ?? 0) + 1
      if (beats > 720) {
        console.error(`[agui] ${sendKey} 提交在飞超过 60 分钟——停止续期（闸按 TTL 失效）`)
        window.clearInterval(gateHeartbeat)
        return
      }
      submitHeartbeats.current.set(sendKey, beats)
      submitInFlightRef.current.set(sendKey, Date.now())
    }, 5_000)
    void (async () => {
      // **等切换落定**（所有调用方共用；onNew 在决策前已等过一次，这里是
      // 其余入口——drain/onReload/onEdit——的兜底，审查 P0-1 的完整接线）。
      await waitForSwitchSettled(20_000)
      // peek-first 打开期间发送：先等引擎打开完成（打开失败在切换路径
      // 已可见；这里照常走 POST，让错误收敛到同一条可见路径）。
      if (pendingOpenRef.current) {
        try {
          await pendingOpenRef.current
        } catch {
          /* 已由切换路径报错 */
        }
      }
      const res = await fetch(
        `http://127.0.0.1:${ep.port}/ag-ui?token=${encodeURIComponent(ep.token)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          // 契约：{threadId, message, images?: [{data: 纯base64, mimeType}]}；
          // 无图片不带 images 键。**threadId = 本会话的路由键**
          // `main:<id>`（多会话并存：引擎把本 run 的事件路由到该会话专属
          // 缓冲——与 SSE 订阅键同源，切换会话互不串台）。
          body: JSON.stringify({
            threadId: sendKey,
            message,
            // v7.4 双对话分栏：会话分栏发送会把引擎切到它自己的会话——工作区
            // 的每次发送都带上自己会话的 path，引擎切回工作区会话再跑（缺
            // path = 尚未落盘的新会话，ensure 按需创建不变）
            ...(sessionCatalog.getState().entries[sessionIdAtSend ?? '']?.path
              ? { sessionPath: sessionCatalog.getState().entries[sessionIdAtSend ?? '']!.path }
              : {}),
            ...(images && images.length > 0 ? { images } : {}),
          }),
        },
      )
      // 错误即错误：非 2xx 不装作已发送——状态码 + 服务端错误原文可见
      // （引擎 500 带 {error: 原文}；413 是图片链路的典型失败）。
      if (!res.ok) {
        let detail = `POST /ag-ui 返回 ${res.status}`
        try {
          const body = (await res.json()) as { error?: unknown }
          if (typeof body?.error === 'string' && body.error.trim()) {
            detail = `${detail}：${body.error.trim()}`
          }
        } catch {
          /* 响应体非 JSON——保留状态码文案 */
        }
        const msg =
          res.status === 413
            ? '消息发送失败：请求体过大（HTTP 413）——图片/附件总大小超过服务端上限'
            : `消息发送失败：${detail}`
        errorBridge.getState().setError(msg, false)
        throw new Error(msg)
      }
      // POST 成功 = 发送落定：发件箱条目退场 + drain 失败预算归零。
      // 一律用**发起点捕获的 sendKey**（切走了也不能把退场记到别的会话）。
      sessionQueue.getState().resetDrainFailures(sendKey)
      if (submissionId) {
        sendOutbox.getState().retireSend(sendKey, submissionId)
      }
      // POST 成功即触发自动命名（maybeAutoNameSession 内部全 try/catch，
      // 不向外抛——外层 catch 仍只服务 POST 本身的失败）。同时清掉上一次
      // 发送失败的本地错误（新 run 已上路，旧错误条不该继续挂着）。
      errorBridge.getState().setError(null)
      // accepted-input 宽限自愈（ZCode 2s 对偶）：受理后无权威反馈 → 重订阅；
      // 8s 仍无反馈且无别的会话在跑 → 可见错误（见 armAcceptedInputGrace）。
      armAcceptedInputGrace(sendKey)
      await maybeAutoNameSession(sessionIdAtSend)
    })().catch((e) => {
      console.error('[agui] POST 失败', e)
      // drain 失败预算（hermes 同款）：连续失败达上限则该会话停放自动重试
      sessionQueue.getState().noteDrainFailure(sendKey, e)
      // 网络层失败（fetch 直接 reject）也要可见——错误条是用户唯一的
      // 反馈面（乐观消息已经进投影，不能让用户以为消息在跑）。
      if (!errorBridge.getState().error) {
        errorBridge.getState().setError(
          `消息发送失败：${e instanceof Error ? e.message : String(e)}`,
          false,
          )
        }
      }).finally(() => {
        // 提交闸释放：POST 落定（成功/失败）后本会话可再发下一条。
        // 持闸来源不论（自己 acquire 或调用方移交）都在这里统一释放。
        window.clearInterval(gateHeartbeat)
        submitHeartbeats.current.delete(sendKey)
        releaseSubmit(sendKey)
      })
  }, [maybeAutoNameSession, acquireSubmit, releaseSubmit])
  postRunRef.current = postRun

  /** 最后一条 user 消息（TurnMessage 形）——onReload 重发文本的来源 */
  const lastUserMessage = useCallback((): TurnMessage | null => {
    const msgs = actorRef.getSnapshot().context.messages
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i]!.role === 'user') return msgs[i]!
    }
    return null
  }, [actorRef])

  // ── 会话预览请求桥（peek-first 通用入口）─────────────────────────────
  // runtime 之外的调用方（bots-pane 打开既有 bot 会话）投递请求：先尾读
  // 预览把会话画出来，真正的 pi_open_session 由调用方继续（完成后
  // reconnect 效果统一走 hydrateTranscriptTail 对齐）。
  const sessionPreviewRequest = useStore(sessionPreviewBridge, (s) => s.request)
  useEffect(() => {
    if (!sessionPreviewRequest) return
    const { seq, path, sessionId } = sessionPreviewRequest
    sessionPreviewBridge.getState().clear(seq)
    // 已是当前会话 / 引擎已完成该会话水合 → 无需预览
    if (currentThreadIdRef.current === sessionId) return
    if (
      transcriptTailStore.getState().sessionId === sessionId &&
      transcriptTailStore.getState().oldestEntryId !== null
    ) {
      return
    }
    const priorActive = sessionCatalog.getState().activeId
    void (async () => {
      const peek = await peekTranscriptTail(path)
      if (!peek) return
      // 身份守卫：header id 与双锚不符（文件被换）→ 不预览
      if (peek.sessionId && peek.sessionId !== sessionId) return
      // 等待期间用户已切走（activeId 被别的流程改写）→ 不抢
      if (sessionCatalog.getState().activeId !== priorActive) return
      sessionCatalog.getState().setActive(sessionId)
      setCurrentThreadId(sessionId)
      mainViewStore.getState().showChat()
      // 预览画到**目标会话自己的 actor**（多会话并存：键按会话隔离）
      applyTranscriptPeek(getOrCreateActor(sessionThreadKey(sessionId), sessionThreadKey(sessionId)), peek, sessionId)
      threadScrollBridge.getState().requestRestore(sessionId)
    })()
  }, [sessionPreviewRequest])

  /** run 进行中先中断（照抄 switchToThread 守卫）：prompt 持锁跨整个 run，
   * 不先 pi_interrupt 重发会撞锁失败；中断失败返回 false，调用方不动状态 */
  const interruptIfRunning = useCallback(async (): Promise<boolean> => {
    if (!actorRef.getSnapshot().matches('streaming')) return true
    try {
      // 目标 = **焦点会话自己的** run（多会话并存：后台会话在跑时不会误停）
      await invoke('pi_interrupt', {
        thread: sessionThreadKey(currentThreadIdRef.current),
      })
      console.info('[pi] run 进行中：已中断当前 run 后继续（prompt 持锁跨整个 run）')
      return true
    } catch (e) {
      console.error('[pi] 中断当前 run 失败——取消本次操作', e)
      return false
    }
  }, [actorRef])

  // ── 分支桥请求执行器（fork / 兄弟分支切换）──────────────────────────
  // UI（thread.aui）经 branch-store 投递请求，这里订阅串行执行——fork/switch
  // 都要动活动会话（重水合走 actorRef + hydratePiMessages，currentThreadId/
  // 线程列表只在 runtime 手里）。branchBusy 串行锁：进行中收到新请求
  // drop + console.error（可见，不排队装作已受理）；handledBranchSeq 防
  // StrictMode 双 effect 对同一请求重复执行。

  /** 会话更换（切换 / New Chat / fork / 回父会话 / 删除当前 / 回退）成功后
   * 清会话域桥投影：排队消息属于原会话轨迹（clear）、检查点投影与
   * currentId 同属会话（resetProjection）、成本显示切到新会话（lastRun
   * 清；累计按 sessionId 键隔离保留）。时间线标记（模型切换/压缩分隔线）
   * 同属会话域——重拉该会话的条目投影。 */
  const resetSessionScopedBridges = useCallback((sessionId: string | null) => {
    // 排队消息**不再 clear**（多会话并存：排队意图按会话分桶持久化，切换
    // 会话 = 各归各键，切回继续按序发出——2026-11-28 用户："排队消息切换
    // 会话后都没了"）。会话删除时经 clearSession 单点清理。
    checkpointBridge.getState().resetProjection()
    costBridge.getState().resetSession(sessionId)
    void timelineMarkerBridge.getState().refresh(sessionId)
  }, [])

  /**
   * 「没有消息的会话不要落盘」（2026-11-26 用户）。
   *
   * 离开一个**从未发过消息**的会话（典型：点 bot 行刚铸出来还没说话的
   * canonical Bot Chat、空的工作区会话）时，把它的文件删掉并清掉指向它的
   * bot 双锚——不留 0 消息空壳。判据以引擎 `pi_get_state.messageCount`
   * 为准（当前 live 会话才可信）；有消息 / 无法确认一律不动。
   *
   * 只在“离开当前会话”的入口调用（切会话 / New Chat / 切环境）；打开中的
   * 空会话不会凭空消失。
   */
  /** 删除已确认无消息的会话（discard + 删文件 + 清索引/滚动/双锚）。
   *  调用方负责确认「确实 0 消息且当前 live 就是它」。 */
  const discardPrunedSession = useCallback(
    async (sessionId: string, path: string | undefined): Promise<void> => {
      try {
        await invoke('pi_discard_session')
      } catch (e) {
        console.error('[pi] 丢弃空会话失败——保留文件', e)
        return
      }
      if (typeof path === 'string' && path.length > 0) {
        try {
          await invoke('pi_delete_session', { path })
        } catch (e) {
          console.error('[pi] 删除空会话文件失败（文件保留）', e)
          return
        }
      }
      workspaceSessionIndex.getState().remove(sessionId)
      clearThreadScroll(sessionId)
      // 删掉的会话若是「上次打开的会话」，清记录——否则下次启动恢复它
      // 会报文件不存在（错误循环）。
      if (path && sameStoredSessionPath(cachedAppPrefs()?.lastSessionPath, path)) {
        void updateAppPrefs({ lastSessionPath: null }).catch((e) =>
          console.error('[app-prefs] 清理已删空会话的 lastSessionPath 失败', e),
        )
      }
      // 双锚指向已删会话 = 悬空身份：清掉，下次点击重新铸造并记新锚。
      for (const bot of botsStore.getState().bots) {
        if (bot.chatSessionId === sessionId) {
          botsStore.getState().patchMeta(bot.name, {
            chatSessionId: null,
            chatSessionPath: null,
          })
        }
      }
    },
    [],
  )

  const pruneEmptyCurrentSession = useCallback(
    async (sessionId: string | null): Promise<void> => {
      if (!sessionId) return
      let path: string | undefined
      try {
        const st = await invoke<{ messageCount?: unknown; sessionId?: null | string }>(
          'pi_get_state',
        )
        if (st?.sessionId !== sessionId) return
        if (typeof st.messageCount !== 'number' || st.messageCount !== 0) return
        path = sessionCatalog.getState().entries[sessionId]?.path
      } catch (e) {
        console.error('[pi] 读取空会话状态失败——不清理（避免误删有内容的会话）', e)
        return
      }
      await discardPrunedSession(sessionId, path)
    },
    [discardPrunedSession],
  )

  /**
   * 切换路径的廉价版判空：用本端投影（`hydratedKeys` + actor 消息数）代替
   * `pi_get_state`。后者在引擎忙时要 0.1–0.3s，且占着引擎锁，会把紧跟着的
   * 尾部预览 IPC 一起压后（实测切会话第一屏多等 ~200ms）。
   *
   * 只剪**已热**会话：投影完整，0 条就是真空会话；在途水合的（冷切走）下次
   * 离开再剪，宁可留个空壳也不误删。
   */
  const pruneEmptyWarmSession = useCallback(
    (sessionId: string | null): void => {
      if (!sessionId) return
      const key = sessionThreadKey(sessionId)
      if (!hydratedKeys.has(key)) return
      const actor = actorRegistry.get(key)
      if ((actor?.getSnapshot().context.messages.length ?? -1) !== 0) return
      void discardPrunedSession(sessionId, sessionCatalog.getState().entries[sessionId]?.path)
    },
    [discardPrunedSession],
  )

  /**
   * 首个消息发送时把「待落点草稿」落成真会话（2026-11-26 用户：
   * "没有消息的会话不要落盘"——选择工作区文件夹只进入草稿态，不再
   * 立即 `pi_new_session`）。返回新会话 id；无 pendingCwd（普通 New Chat）
   * 返回 null（由 agui ensure 按当前环境懒创建，既有路径不变）。
   */
  /** 草稿会话建会话的**单飞**句柄（2026-11-28 审查 P0-2）：连点两次发送 /
   *  队列 drain 与用户首发同时到达时，旧实现会各建一个 pi 会话（第二条消息
   *  落在孤儿会话里）。同一时刻只允许一个建会话请求在飞，双方共享同一 Promise。 */
  const draftSessionInFlightRef = useRef<Promise<string | null> | null>(null)
  const ensureDraftSessionInner = useCallback(async (): Promise<string | null> => {
    if (currentThreadIdRef.current) return currentThreadIdRef.current
    const pendingCwd = sessionCatalog.getState().pendingCwd
    const pendingBot = pendingBotChatStore.getState().pending
    if (!pendingCwd && !pendingBot) {
      // 普通 New Chat 首发（多会话并存 2026-11-28）：**显式建会话**——
      // pi_ensure_main_session 引擎上台 + pi 分配 session id；拿到 id 后
      // 事件路由键 `main:<id>` 从第一条消息就正确（不再依赖懒创建后的
      // 收养补偿）。
      try {
        const ensured = await invoke<{ id: string; path: string | null }>(
          'pi_ensure_main_session',
        )
        if (!ensured?.id) throw new Error('pi 没有返回新会话 id')
        const now = Date.now()
        workspaceSessionIndex.getState().register({
          id: ensured.id,
          cwd: '',
          ...(ensured.path ? { path: ensured.path } : {}),
          profile: profileStore.getState().profile,
          messageCount: 0,
          createdAtMs: now,
          lastModifiedMs: now,
        })
        setCurrentThreadId(ensured.id)
        sessionCatalog.getState().setActive(ensured.id)
        await refreshThreads()
        // 会话级桥重置 + 分支刷新（2026-11-28 审查 P1-9）：pendingBot /
        // pendingCwd 两条路径末尾都有，普通 New Chat 这条此前漏了——新会话的
        // checkpoint / cost / timeline 投影会带着上一个会话的数据（costBridge
        // 的累计尤其明显）。
        resetSessionScopedBridges(ensured.id)
        branchBridge.getState().requestRefresh()
        return ensured.id
      } catch (e) {
        throw new MessageNotSentError(
          `新会话创建失败：${e instanceof Error ? e.message : String(e)}`,
        )
      }
    }
    try {
      let sessionId: string
      let createdPath: string | null = null
      let draftCwd: string | null = pendingCwd
      if (pendingBot) {
        // bot 草稿（host.newChat 的 bots 路径）：第一条消息才建会话，
        // SOUL/模型/工具集由 createBotDraftSession 施加；cwd = 用户选的
        // 文件夹优先，否则 bot.cwd / 引擎默认。
        const { createBotDraftSession } = await import('@/sdk/host-rpc')
        const created = await createBotDraftSession(pendingBot.profile, pendingCwd)
        sessionId = created.stored_session_id
        createdPath = created.path ?? null
        draftCwd = created.cwd ?? pendingCwd
        pendingBotChatStore.getState().set(null)
        // 草稿成为该 bot 的 canonical「Bot Chat」：补标题 + 双锚，之后点机器人
        // 行走既有 lookup，不会再次铸新会话。
        try {
          await invoke('pi_rename_session', { name: 'Bot Chat' })
          if (created.path) {
            botsStore.getState().patchMeta(pendingBot.profile, {
              chatSessionPath: created.path,
              chatSessionId: sessionId,
            })
          }
        } catch (e) {
          console.error('[pi] bot 草稿补 Bot Chat 锚失败', e)
        }
      } else {
        await invoke('pi_new_session', { cwd: pendingCwd })
        const st = await invoke<{ messageCount?: unknown; sessionId?: null | string }>(
          'pi_get_state',
        )
        if (typeof st?.sessionId !== 'string' || st.sessionId.length === 0) {
          throw new Error('pi 没有返回新会话 id')
        }
        sessionId = st.sessionId
      }
      let resolution: SessionPathResolution = { root: '', path: null, reason: '未定位' }
      if (createdPath) {
        resolution = { root: '', path: createdPath, reason: '宿主创建回传' }
      } else {
        try {
          const sessions = await invoke<{ id: string; path: string }[]>('pi_list_sessions')
          const hit = (sessions ?? []).find((s) => s.id === sessionId)
          resolution = hit
            ? { root: '', path: hit.path }
            : await resolveSessionPath(draftCwd ?? '', sessionId)
        } catch (e) {
          console.error(`[pi] 工作区会话文件定位失败（${draftCwd ?? ''} / ${sessionId}）`, e)
        }
      }
      const now = Date.now()
      workspaceSessionIndex.getState().register({
        id: sessionId,
        cwd: draftCwd ?? '',
        ...(resolution.path ? { path: resolution.path } : {}),
        profile: profileStore.getState().profile,
        messageCount: 0,
        createdAtMs: now,
        lastModifiedMs: now,
      })
      sessionCatalog.getState().setPendingCwd(null)
      setCurrentThreadId(sessionId)
      sessionCatalog.getState().setActive(sessionId)
      await refreshThreads()
      resetSessionScopedBridges(sessionId)
      branchBridge.getState().requestRefresh()
      return sessionId
    } catch (e) {
      // 让 assistant-ui 把草稿/附件回填（MessageNotSentError 语义）
      throw new MessageNotSentError(
        `在所选工作区创建会话失败：${e instanceof Error ? e.message : String(e)}`,
      )
    }
  }, [refreshThreads, resetSessionScopedBridges])

  /** `ensureDraftSessionInner` 的单飞包装（New Chat 首发 / bot 草稿共用）。 */
  const ensureDraftSession = useCallback(async (): Promise<string | null> => {
    if (currentThreadIdRef.current) return currentThreadIdRef.current
    const inFlight = draftSessionInFlightRef.current
    if (inFlight) return inFlight
    const job = ensureDraftSessionInner()
    draftSessionInFlightRef.current = job
    try {
      return await job
    } finally {
      if (draftSessionInFlightRef.current === job) draftSessionInFlightRef.current = null
    }
  }, [ensureDraftSessionInner])

  /** 离开当前前台会话 → New Chat 草稿（不切环境）。切环境与 host.newChat
   *  的 bot 草稿共用同一条拆除链。 */
  const teardownToNewChat = useCallback(async (): Promise<void> => {
    const leavingEmpty = currentThreadIdRef.current
    try {
      // **不打断在跑 run**（多会话并存 2026-11-28）：pi_discard_session 把
      // 活动柄退入 retired（run 在后台继续，事件落自己的桶）；New Chat =
      // 焦点换到哨兵 actor，旧会话原样保留。
      // 空会话（bot 行刚铸出来还没说话）不留在磁盘上
      await pruneEmptyCurrentSession(leavingEmpty)
      await invoke('pi_discard_session')
    } catch (e) {
      // 会话拆除失败不阻断落点切换（环境/草稿真相已定），但必须可见。
      console.error('[profile] 离开当前会话失败（侧栏仍会按新落点重扫）', e)
    }
    // New Chat 草稿 = 全新哨兵 actor（旧会话投影留在注册表里，切回即恢复）
    dropActor(NEW_CHAT_THREAD_KEY)
    resetTranscriptTail()
    setCurrentThreadId(null)
    sessionCatalog.getState().setActive(null)
    sessionCatalog.getState().setPendingCwd(null)
    resetSessionScopedBridges(null)
    // **装配提示不在 New Chat 挂**（2026-11-28 审查 P1）：冷切换的 open 在飞时
    // 用户点了 New Chat / 删会话，冷切换路径的 finally 因 activeId 已换而不撤旗标
    // ——「引擎还在准备中」会永久挂在输入区上方。这里无条件撤。
    setEngineAttaching(false)
    // 会话恢复重试定时器同批作废（旧会话的重试在新落点上没有意义）
    for (const timer of resumeRetryTimers.values()) window.clearTimeout(timer)
    resumeRetryTimers.clear()
    try {
      await refreshThreads()
    } catch (e) {
      console.error('[profile] 落点切换后会话目录刷新失败（侧栏保持旧列表）', e)
    }
    branchBridge.getState().requestRefresh()
  }, [pruneEmptyCurrentSession, refreshThreads, resetSessionScopedBridges])

  /** 切换活动环境（hermes Desktop「配置档案」选择的对偶；2026-11-22）。
   *
   *  引擎侧 `pi_profile_set_active` 只改活动 home/会话根；「离开当前会话、
   *  按新环境重扫目录」属于 UI 面，在这里做：停掉在途 run（prompt 持锁）
   *  → 丢活动会话柄（flush 落盘，不删文件）→ 轮次机 RESET → 侧栏与
   *  会话域桥重扫。重复选择当前环境 = 无操作（hermes selectProfile
   *  同语义：re-tap 不打断正在看的会话）。失败向上返回 false。 */
  const switchProfile = useCallback(
    async (profile: null | string): Promise<boolean> => {
      const target = profile === '' ? null : (profile ?? null)
      if (profileStore.getState().profile === target) return true
      try {
        const applied = await invoke<null | string>('pi_profile_set_active', { profile: target })
        setActiveProfileLocal(applied ?? null)
      } catch (e) {
        console.error('[profile] 环境切换失败——保持原环境', e)
        return false
      }
      // hermes `selectProfile`：切档案（或从"全部配置档案"浏览态回来）一律
      // **退出聚合视图**——侧栏回到「只看当前环境」（$showAllProfiles=false
      // 的对偶）。复位放这里，任何切换入口（设置页/菜单/插件）都走同一条。
      sidebarViewStore.getState().setShowAllProfiles(false)
      // 环境切换 = 旧环境的会话投影/流/工作态整体作废（hermes
      // wipeSessionListsForGatewaySwitch 的最小对偶）：**所有** actor 停掉并
      // 从注册表删除（键是旧 home 的会话 id，新环境里不会再出现）——包括焦点
      // actor（2026-11-28 审查 P1-7/P1-8：此前 `key === focusedThreadKey` 直接
      // continue，焦点 actor 从不停 → 变成纯占位泄漏，且键取自闭包里的旧值，
      // 用户在切会话后再切环境时该跳过的被停、该停的被留）。焦点键改用 ref
      // 现取，且不再跳过任何键；停 actor 的同时关掉它的流（模块级注册表）。
      for (const [key, actor] of [...actorRegistry.entries()]) {
        actor.stop()
        actorRegistry.delete(key)
        actorLastUsed.delete(key)
        hydratedKeys.delete(key)
        sessionWork.getState().clearKey(key)
      }
      // 多路流是跨会话共享的传输层——切环境不关它（关掉会断掉新环境刚开的
      // 订阅）；旧环境的会话事件因 actor 已删而被分发层丢弃。
      sessionResume.getState().byId = {}
      setEngineAttaching(false)
      // 显式切环境 = 作废上一份 bot 新聊天草稿归属。
      pendingBotChatStore.getState().set(null)
      await teardownToNewChat()
      return true
    },
    [teardownToNewChat],
  )

  /** host.newChat 的 bot 草稿入口：丢当前会话但不改活动环境。 */
  const requestNewChatDraft = useCallback(async (): Promise<boolean> => {
    await teardownToNewChat()
    return true
  }, [teardownToNewChat])

  useEffect(() => {
    setProfileSwitcher(switchProfile)
    setNewChatDraftRequester(requestNewChatDraft)
    return () => {
      setProfileSwitcher(null)
      setNewChatDraftRequester(null)
    }
  }, [switchProfile, requestNewChatDraft])

  // bots 插件关闭 = 回到本体 Mirach 环境（用户 2026-11-26："bots关闭后不是
  // 要回到默认的mirach配置吗？"）。插件关掉后具名环境没有管理面了，留在
  // 具名 home 会让新建会话继续落一个看不见的 bot 配置；这里走正式环境
  // 切换（discard 当前会话 + 重扫侧栏），不是只改 UI 投影。
  const activeProfileForBotsGate = useActiveProfile()
  const botsFeatureDesired = useBotsFeatureDesired()
  const botsEnabledRef = useRef(botsFeatureDesired)
  // boot 时插件已经关着也要回落一次（设置里关掉后重启，活动环境仍可能
  // 持久化成具名 home）；true→false 的直播切换同样置位。只回落一次——
  // 之后用户在「环境」菜单显式选别的档案不再强行拉回，否则永远离不开默认。
  const pendingDefaultResetRef = useRef(!botsFeatureDesired)
  useEffect(() => {
    const wasEnabled = botsEnabledRef.current
    botsEnabledRef.current = botsFeatureDesired
    if (botsFeatureDesired) {
      pendingDefaultResetRef.current = false
      return
    }
    if (wasEnabled) pendingDefaultResetRef.current = true
    if (!pendingDefaultResetRef.current || activeProfileForBotsGate === null) return
    pendingDefaultResetRef.current = false
    void switchProfile(null).then((ok) => {
      if (!ok) {
        console.error('[bots] 插件关闭后回到默认环境失败——保持原环境')
      }
    })
  }, [activeProfileForBotsGate, botsFeatureDesired, switchProfile])

  /** 轻量跟随活动环境（打开会话 / 点机器人 / bot 新聊天调用）。
   *
   *  「三个入口一个真相」（2026-11-25 用户："左下角头像、会话选项的环境、
   *  机器人页的选中，三个不统一"）：打开哪个环境的会话就把哪个环境设为
   *  活动环境——侧栏换源、底栏头像、环境菜单、机器人页高亮随之一致。
   *  与 `switchProfile`（显式切换，hermes selectProfile 语义）的区别 =
   *  **不打断当前会话**（不 interrupt/discard/RESET），打开动作自己会把
   *  前台切到目标会话。失败原样返回 false（调用方可见）。 */
  const followProfile = useCallback(
    async (profile: null | string): Promise<boolean> => {
      const target = profile === '' ? null : (profile ?? null)
      if (profileStore.getState().profile === target) return true
      try {
        const applied = await invoke<null | string>('pi_profile_set_active', { profile: target })
        setActiveProfileLocal(applied ?? null)
      } catch (e) {
        console.error('[profile] 跟随环境失败——保持原环境', e)
        return false
      }
      sidebarViewStore.getState().setShowAllProfiles(false)
      // 机器人页跟随（用户："选择环境，机器人页没跟"）：打开某环境的会话/
      // 点 bot 行时，花名册选中同步到该环境（插件经 window 事件接收）。
      selectBotsRoster(target)
      void refreshThreads().catch((e) =>
        console.error('[profile] 跟随环境后会话目录刷新失败', e),
      )
      return true
    },
    [refreshThreads],
  )

  useEffect(() => {
    setProfileFollower(followProfile)
    return () => setProfileFollower(null)
  }, [followProfile])

  /** fork 执行（「从此分支探索」）：守卫 → fork 点 index 映射 →
   * pi_fork_session → 采纳新会话（HYDRATE 重水合——switchToThread 同款
   * 通道，messages/currentRunId/error/usage/compaction/interrupted 随
   * HYDRATE 整体重置；lastEventId 是流游标不属会话态，照旧不动）→
   * currentThreadId 切新会话 + 线程列表刷新 → composer 预填 selectedText
   * → 分支条刷新。任一步失败 console.error 并中止（不动本地状态）。 */
  const runFork = useCallback(
    async (req: ForkRequest) => {
      // 守卫：run 进行中先中断（照抄 switchToThread/onEdit——fork 与
      // prompt 同抢会话锁）
      if (!(await interruptIfRunning())) return
      // **id 锚定优先**（ZCode/hermes 的 entry-id 语义）：UI 传了该 user
      // 消息的 durable entry id 就直接按 id fork——序号锚定会被投影里多出
      // 来的乐观/重复 user 行顶偏（用户实报"fork 分叉的位置也是错误的"）。
      // 没有 id（乐观行）才退回"清单下标 + 文本比对"。
      let forkEntryId = req.entryId
      if (!forkEntryId) {
      // fork 点清单 + index 映射：thread 第 N 条 user 消息 = 清单第 N 项
      // （同源水合+流式追加按序对应）。清单解析失败/越界 = 该消息尚未
      // 落盘（fork 点只在已水合历史上有）；text 不匹配 = 投影与 pi 路径
      // 漂移。二者都 fail loud 中止。
      let points: ReturnType<typeof parseForkPoints>
      try {
        points = parseForkPoints(await invoke<unknown>('pi_get_fork_points'))
      } catch (e) {
        console.error('[pi] fork 点清单获取失败——fork 取消', e)
        return
      }
      const point = points[req.userOrdinal]
      if (!point) {
        console.error(
          `[pi] fork：第 ${req.userOrdinal} 条 user 消息没有对应 fork 点（越界——该消息尚未落盘或清单形状非法）——fork 取消`,
        )
        return
      }
      if (point.text !== req.expectText) {
        console.error(
          `[pi] fork：fork 点文本与 thread 投影不匹配（index=${req.userOrdinal}）——fork 取消`,
        )
        return
      }
      forkEntryId = point.entryId
      }
      let forked: { path: string; sessionId: string; selectedText: string }
      try {
        forked = await invoke<{ path: string; sessionId: string; selectedText: string }>(
          'pi_fork_session',
          { entryId: forkEntryId },
        )
      } catch (e) {
        console.error('[pi] fork 失败（保持当前会话）', e)
        return
      }
      if (
        typeof forked?.sessionId !== 'string' ||
        typeof forked?.selectedText !== 'string'
      ) {
        console.error('[pi] fork 返回形状非法——不采纳新会话', forked)
        return
      }
      // 采纳新会话：新会话自己的 actor 水合（多会话并存：fork 是新键，旧
      // 会话的 actor 原样保留）+ currentThreadId 切换 + 线程列表刷新
      try {
        const forkedKey = sessionThreadKey(forked.sessionId)
        const forkedActor = getOrCreateActor(forkedKey, forkedKey)
        await hydrateTranscriptTail(forkedActor, forked.sessionId)
        try {
          const cursor = await invoke<number>('pi_stream_cursor', { thread: forkedKey })
          forkedActor.send({ type: 'SEEK', id: cursor })
          hydratedKeys.add(forkedKey)
        } catch (e) {
          console.error('[pi] 流游标获取失败（不 seek，直接续放）', e)
        }
        setCurrentThreadId(forked.sessionId)
        await refreshThreads()
        resetSessionScopedBridges(forked.sessionId)
      } catch (e) {
        console.error('[pi] fork 后重水合失败（新会话未采纳，可从侧栏手动打开）', e)
        void refreshThreads()
        return
      }
      // composer 预填 selectedText：上游语义——选中的 user 消息不进新文件，
      // 用户重新提交即开新分支。重水合成功才预填。
      branchBridge.getState().setComposerPrefill(forked.selectedText)
      // 分支条刷新（新会话的分支态）
      branchBridge.getState().requestRefresh()
    },
      [hydrateTranscriptTail, interruptIfRunning, refreshThreads, resetSessionScopedBridges],
  )

  /** 分支切换执行：守卫 → pi_switch_branch（服务端切叶）→ 重拉
   * pi_get_messages 重水合（契约：切叶后必须重水合）→ 分支条刷新。
   * threadId 不变（同一会话文件内换叶）。失败 console.error 不动本地态。 */
  const runSwitch = useCallback(
    async (req: SwitchRequest) => {
      if (!(await interruptIfRunning())) return
      try {
        await invoke('pi_switch_branch', { leafId: req.leafId })
      } catch (e) {
        console.error('[pi] 分支切换失败（保持当前分支）', e)
        return
      }
      try {
        await hydrateTranscriptTail(actorRef, currentThreadIdRef.current)
      } catch (e) {
        console.error('[pi] 分支切换后重水合失败（服务端已切叶，可重试切换恢复）', e)
        return
      }
      branchBridge.getState().requestRefresh()
    },
    [actorRef, interruptIfRunning],
  )

  /** 会话线「回到父会话」执行：守卫 → pi_open_session(路径)（**返回的是
   * 模型条目串不是会话 id**——实测 "amazon-bedrock/…"；sessionId 从
   * pi_get_state 取）→ 重水合 + currentThreadId + 线程列表刷新 → 分支条
   * 刷新。失败 console.error 不动本地态。 */
  const runOpenParent = useCallback(
    async (req: OpenParentRequest) => {
      if (!(await interruptIfRunning())) return
      try {
        await invoke('pi_open_session', { path: req.path })
      } catch (e) {
        console.error('[pi] 回到父会话失败（保持当前会话）', e)
        return
      }
      let sessionId: string
      try {
        const st = await invoke<{ sessionId?: unknown }>('pi_get_state')
        if (typeof st?.sessionId !== 'string' || st.sessionId.length === 0) {
          console.error('[pi] 回到父会话后 pi_get_state 无 sessionId——不采纳', st)
          return
        }
        sessionId = st.sessionId
      } catch (e) {
        console.error('[pi] 回到父会话后读取会话 id 失败', e)
        return
      }
      try {
        // 回到父会话 = 打开另一个既有会话：水合到**父会话自己的 actor**
        // （多会话并存：键按会话隔离，旧 actor 原样保留）
        const parentKey = sessionThreadKey(sessionId)
        const parentActor = getOrCreateActor(parentKey, parentKey)
        await hydrateTranscriptTail(parentActor, sessionId)
        try {
          const cursor = await invoke<number>('pi_stream_cursor', { thread: parentKey })
          parentActor.send({ type: 'SEEK', id: cursor })
          hydratedKeys.add(parentKey)
        } catch (e) {
          console.error('[pi] 流游标获取失败（不 seek，直接续放）', e)
        }
        setCurrentThreadId(sessionId)
        await refreshThreads()
        resetSessionScopedBridges(sessionId)
        // 滚动位置恢复请求（回到父会话 = 打开既有历史会话，与
        // switchToThread 同语义）
        threadScrollBridge.getState().requestRestore(sessionId)
      } catch (e) {
        console.error('[pi] 回到父会话后重水合失败（服务端已切换，可从侧栏手动打开）', e)
        void refreshThreads()
        // 分支条照刷：切回失败也要让 fork 点/兄弟分支跟上当前会话
        branchBridge.getState().requestRefresh()
        return
      }
      branchBridge.getState().requestRefresh()
    },
    [interruptIfRunning, refreshThreads, resetSessionScopedBridges],
  )

  const forkRequest = useStore(branchBridge, (s) => s.forkRequest)
  const switchRequest = useStore(branchBridge, (s) => s.switchRequest)
  const openParentRequest = useStore(branchBridge, (s) => s.openParentRequest)
  const branchBusyRef = useRef(false)
  const handledBranchSeqRef = useRef(0)

  useEffect(() => {
    if (!forkRequest || forkRequest.seq <= handledBranchSeqRef.current) return
    if (branchBusyRef.current) {
      console.error('[pi] fork/分支操作进行中——忽略新 fork 请求', forkRequest)
      branchBridge.getState().clearForkRequest(forkRequest.seq)
      return
    }
    handledBranchSeqRef.current = forkRequest.seq
    branchBusyRef.current = true
    void runFork(forkRequest).finally(() => {
      branchBusyRef.current = false
      branchBridge.getState().clearForkRequest(forkRequest.seq)
    })
  }, [forkRequest, runFork])

  useEffect(() => {
    if (!switchRequest || switchRequest.seq <= handledBranchSeqRef.current) return
    if (branchBusyRef.current) {
      console.error('[pi] fork/分支操作进行中——忽略新分支切换请求', switchRequest)
      branchBridge.getState().clearSwitchRequest(switchRequest.seq)
      return
    }
    handledBranchSeqRef.current = switchRequest.seq
    branchBusyRef.current = true
    void runSwitch(switchRequest).finally(() => {
      branchBusyRef.current = false
      branchBridge.getState().clearSwitchRequest(switchRequest.seq)
    })
  }, [switchRequest, runSwitch])

  useEffect(() => {
    if (
      !openParentRequest ||
      openParentRequest.seq <= handledBranchSeqRef.current
    )
      return
    if (branchBusyRef.current) {
      console.error(
        '[pi] fork/分支操作进行中——忽略新「回到父会话」请求',
        openParentRequest,
      )
      branchBridge.getState().clearOpenParentRequest(openParentRequest.seq)
      return
    }
    handledBranchSeqRef.current = openParentRequest.seq
    branchBusyRef.current = true
    void runOpenParent(openParentRequest).finally(() => {
      branchBusyRef.current = false
      branchBridge.getState().clearOpenParentRequest(openParentRequest.seq)
    })
  }, [openParentRequest, runOpenParent])

  // ── checkpoint 回退执行器（checkpoint-store 请求通道，branch 同款）──
  /** 回退执行：守卫（照抄 switchToThread——prompt 持锁跨整个 run）→
   * pi_rewind（checkpointId = 检查点**名称**，pi find_checkpoint 的匹配
   * 键——不是 entryId）→ 重拉 pi_get_messages HYDRATE 重水合（活动上下文
   * 已截断到检查点，其后 span 折叠为一条摘要——重水合后的投影即回退后的
   * 真相）→ currentId 标记 + 检查点清单/分支点刷新。任一步失败
   * console.error 不动本地态。 */
  const runRewind = useCallback(
    async (req: RewindRequest) => {
      if (!(await interruptIfRunning())) return
      try {
        await invoke('pi_rewind', { checkpointId: req.name })
      } catch (e) {
        console.error(`[pi] 回退到检查点「${req.name}」失败（保持当前上下文）`, e)
        return
      }
      try {
        await hydrateTranscriptTail(actorRef, currentThreadIdRef.current)
      } catch (e) {
        console.error('[pi] 回退后重水合失败（服务端已截断，可重开检查点面板查看）', e)
        return
      }
      checkpointBridge.setState({ currentId: req.name })
      void checkpointBridge.getState().refresh()
      branchBridge.getState().requestRefresh()
    },
    [actorRef, hydrateTranscriptTail, interruptIfRunning],
  )

  const rewindRequest = useStore(checkpointBridge, (s) => s.rewindRequest)
  const handledRewindSeqRef = useRef(0)
  const rewindBusyRef = useRef(false)

  useEffect(() => {
    if (!rewindRequest || rewindRequest.seq <= handledRewindSeqRef.current) return
    if (rewindBusyRef.current) {
      console.error('[pi] 回退进行中——忽略新回退请求', rewindRequest)
      checkpointBridge.getState().clearRewindRequest(rewindRequest.seq)
      return
    }
    handledRewindSeqRef.current = rewindRequest.seq
    rewindBusyRef.current = true
    void runRewind(rewindRequest).finally(() => {
      rewindBusyRef.current = false
      checkpointBridge.getState().clearRewindRequest(rewindRequest.seq)
    })
  }, [rewindRequest, runRewind])

  // ── 「选择工作区新建会话」执行器（session-workspace 请求桥，branch/
  //    checkpoint 同款请求-执行形态）──
  // **2026-11-26 用户定稿："没有消息的会话不要落盘"**：选目录只进入
  // **草稿态**（pendingCwd + 空白对话），不再立即 `pi_new_session`；
  // 第一条消息发送时由 `ensureDraftSession` 建会话（cwd 随创建传入）。
  // 顺序 = ① fs_list 校验目录（ZCode project.directory-required，空目录合法）
  // ② 项目注册表登记（同根复用/回收站恢复；失败则整个请求失败）
  // ③ 丢弃旧会话 + RESET → 草稿（tab/chip 立即显示待落 cwd）
  // 失败一律写 sessionWorkspaceStore.error（composer 工作区行可见），
  // 不排队假装成功。
  const workspaceRequest = useStore(sessionWorkspaceStore, (s) => s.request)
  const handledWorkspaceSeqRef = useRef(0)
  const workspaceBusyRef = useRef(false)

  useEffect(() => {
    if (!workspaceRequest || workspaceRequest.seq <= handledWorkspaceSeqRef.current) return
    if (workspaceBusyRef.current) {
      console.error('[pi] 会话操作进行中——忽略新工作区请求', workspaceRequest)
      sessionWorkspaceStore.getState().clearRequest(workspaceRequest.seq)
      return
    }
    handledWorkspaceSeqRef.current = workspaceRequest.seq
    workspaceBusyRef.current = true
    const { seq, cwd } = workspaceRequest
    // 先亮出将落到的目录（草稿态 tab/chip 立即有反馈），失败回滚。
    sessionCatalog.getState().setPendingCwd(cwd)
    void (async () => {
      const fail = (message: string): void => {
        sessionWorkspaceStore.getState().failRequest(seq, message)
        sessionCatalog.getState().setPendingCwd(null)
      }
      try {
        const listing = await fsList(cwd)
        if (listing.error) {
          const message = describeWorkspaceDirectoryError(listing.error, cwd)
          console.error(`[pi] 工作区不可用（${listing.error}）：${cwd}`)
          fail(message)
          return
        }
        // （多会话并存：在跑 run 后台继续，不再 gate 在"能中断"上）
        // ZCode 选文件夹 = 新建项目：先落项目注册表（同根复用/回收站恢复），
        // 再进入草稿；失败则整个请求失败（不留下「有会话无项目」）。
        await ensureProjectForWorkspace(cwd)
        await sessionCatalog.getState().loadProjects(true)
        // 草稿态：旧会话（若为 0 消息空壳）删掉，其余只 flush 不删文件。
        // **不打断在跑 run**（多会话并存）：discard 把柄退入 retired，run
        // 后台继续；焦点换到全新哨兵 actor。
        await pruneEmptyCurrentSession(currentThreadIdRef.current)
        try {
          await invoke('pi_discard_session')
        } catch (e) {
          console.error('[pi] 丢弃旧会话失败（仍进入工作区草稿）', e)
        }
        dropActor(NEW_CHAT_THREAD_KEY)
        resetTranscriptTail()
        setCurrentThreadId(null)
        sessionCatalog.getState().setActive(null)
        // ZCode 侧栏按项目分组；mirach 默认"更新时间"分组下新工作区没有
        // 可见的组头。仅在默认分组时切到"项目"（用户显式选过 status
        // 等自定义分组时不覆盖）。
        if (sidebarViewStore.getState().grouping === 'date') {
          sidebarViewStore.getState().setGrouping('project')
        }
        await refreshThreads()
        resetSessionScopedBridges(null)
        // 新会话——分支条/fork 点投影清空（同 New Chat 语义）
        branchBridge.getState().requestRefresh()
      } catch (e) {
        console.error(`[pi] 进入工作区草稿失败（${cwd}）——保持当前会话`, e)
        fail(`新建文件夹会话失败：${e instanceof Error ? e.message : String(e)}`)
      } finally {
        sessionWorkspaceStore.getState().clearRequest(seq)
      }
    })().finally(() => {
      workspaceBusyRef.current = false
    })
  }, [
    workspaceRequest,
    // 2026-11-28 审查 P2：body 里不用 interruptIfRunning / actorRef（多会话并存
    // 后切草稿不再中断在跑 run）——留在依赖里只会让 effect 无谓重建。
    pruneEmptyCurrentSession,
    refreshThreads,
    resetSessionScopedBridges,
  ])

  // ── run 收尾（streaming → idle 迁移，RUN_FINISHED 与 RUN_ERROR 都走
  // 此迁移）三件事 ─────────────────────────────────────────────────────
  // ① 分支数据刷新：user 消息落盘后才成为 fork 点（「从此分支探索」钮
  //    可用性依赖 forkPoints 新鲜）。挂载跳过（SessionLineBar 挂载已拉）。
  // ② 队列 drain（message-queue）：按序发出下一条排队消息——出队即
  //    USER_SUBMIT 乐观进投影 + postRun；本 run 收尾后只发一条，发完等
  //    下一次收尾（one-at-a-time）。用户取消（pi_interrupt）同样算收尾
  //    ——排队意图仍然兑现（队列面板全程可见可删）。
  // ③ 成本入账（cost-meter）：pi_get_state 是 sessionId 的权威源（首条
  //    消息创建的会话 currentThreadId 可能仍为 null），把本 run 的
  //    costUsd 累进该会话的进程内账本（历史会话不回算）。
  const wasRunningRef = useRef(false)
  /** 审查刷新用的轮次边沿（与上面的收尾边沿分开：两者消费时机不同，
   *  共用一个变量会互相覆盖，见审查段注释）。 */
  const reviewWasRunningRef = useRef(false)
  const usageRef = useRef<TurnUsage | null>(null)
  usageRef.current = usage

  /** 队列 drain：endpoint 未就绪时保留队列（出队即丢 = 兜底，禁止）。
   *  **lane 收尾窗口**：RUN_FINISHED 到达 ≠ prompt 返回；引擎落盘/广播排空
   *  期间 lane 仍 busy，此时 POST 会得到 "Lane main already has an active
   *  run operation"（用户实报）。drain 前轮询 `pi_lane_busy`，busy 就等，
   *  队列保留在原处；超时仍 busy 则 2s 后自动重试（不硬发、不丢消息）。 */
  const drainRetryRef = useRef<number | null>(null)
  /** 并发闸：一次只允许一个 drain（effect 边沿 + 重试定时器可能同时到） */
  const drainInFlightRef = useRef(false)
  /** 在飞 drain 的目标会话键（"忙"的判据要按会话——别的会话在 drain 不能把
   *  本会话的提交塞进队列，尤其不能塞进 New Chat 哨兵桶）。 */
  const drainKeyRef = useRef<string | null>(null)
  const drainQueue = useCallback(async () => {
    if (drainInFlightRef.current) return
    drainInFlightRef.current = true
    let drainKey = sessionThreadKey(currentThreadIdRef.current)
    drainKeyRef.current = drainKey
    /** 闸是否已移交 postRun（见下）；finally 据此决定要不要自己释放。 */
    let gateHandedOff = false
    try {
      if (!endpointRef.current) {
        console.error('[queue] endpoint 未就绪——排队消息保留，待下次 run 收尾再发')
        return
      }
      // 排队消息按**焦点会话**分桶（多会话并存）：drain 只发焦点会话的
      // 队列（后台会话的队列在切回焦点且空闲时续发）。drainKey 在函数顶部
      // 求值（finally 也要用它释放提交闸）。
      if ((sessionQueue.getState().bySession[drainKey] ?? []).length === 0) return
      if (isQueueParked(drainKey)) {
        // 失败预算耗尽：停放（不自动重试）；用户新发一条成功即重新武装。
        console.error(`[queue] ${drainKey} 已停放（drain 连续失败达上限）——发一条新消息或删除该会话`)
        return
      }
      // **提交闸先拿，再出队**（2026-11-28 审查 P0-2）：旧顺序是 takeFirst →
      // USER_SUBMIT/journalSend → postRun，而 postRun 的 acquireSubmit 被挡时
      // 直接 return——消息已出队、已乐观进投影、已落发件箱，但 POST 没发
      // （"看起来发出去了，实际没跑"）。拿不到闸 = 焦点侧正有 POST 在飞：
      // 队列保持原样，500ms 后再试（不丢、不并发）。
      if (!acquireSubmit(drainKey)) {
        if (drainRetryRef.current === null) {
          drainRetryRef.current = window.setTimeout(() => {
            drainRetryRef.current = null
            void drainQueue()
          }, 500)
        }
        return
      }
      let busy = true
      for (let attempt = 0; attempt < 60; attempt += 1) {
        busy = false
        try {
          busy = await invoke<boolean>('pi_lane_busy', { thread: drainKey })
        } catch (e) {
          // 查询失败不阻止发送：真正的 busy 会以 RUN_ERROR 可见（不静默）
          console.error('[queue] lane_busy 查询失败——按空闲继续', e)
        }
        if (!busy) break
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
      if (busy) {
        // 30s 仍 busy：不硬发（会撞 lane 拒绝）。消息保留在队列，2s 后再试
        // ——流断开的 run 可能仍在引擎里，用户也可点停止释放。
        console.error('[queue] lane 仍 busy——排队消息保留，2s 后重试')
        if (drainRetryRef.current === null) {
          drainRetryRef.current = window.setTimeout(() => {
            drainRetryRef.current = null
            void drainQueue()
          }, 2000)
        }
        return
      }
      const next = sessionQueue.getState().takeFirst(drainKey)
      if (!next) return
      actorRef.send({
        type: 'USER_SUBMIT',
        text: next.text,
        // 稳定提交 id = 队列条目 id（重试沿用同 id → appendUser 幂等门挡重复）
        messageId: next.id,
        ...(next.imageDataUrls && next.imageDataUrls.length > 0
          ? { images: next.imageDataUrls }
          : {}),
        ...(next.files && next.files.length > 0 ? { files: next.files } : {}),
      })
      // 发件箱：出队即落盘，POST 成功才 retire（postRun 内按 submissionId 收口）
      sendOutbox.getState().journalSend(drainKey, {
        id: next.id,
        text: next.text,
        submission: next.submission ?? next.text,
        createdAt: Date.now(),
      })
      postRun(next.submission ?? next.text, next.images, next.id, drainKey, true)
      gateHandedOff = true
      void refreshThreads()
    } finally {
      if (!gateHandedOff) releaseSubmit(drainKey)
      drainInFlightRef.current = false
      drainKeyRef.current = null
    }
  }, [actorRef, postRun, refreshThreads, acquireSubmit, releaseSubmit])

  /** 成本入账：失败 console.error 可见，本 run 不入账（不估算） */
  const recordRunCost = useCallback(() => {
    const u = usageRef.current
    void (async () => {
      try {
        const st = await invoke<{
          sessionId: string | null
          provider: string
          modelId: string
        }>('pi_get_state')
        costBridge.getState().recordRun({
          sessionId: st.sessionId,
          model: `${st.provider}/${st.modelId}`,
          costUsd: u?.costUsd,
          inputTokens: u?.inputTokens,
          outputTokens: u?.outputTokens,
        })
      } catch (e) {
        console.error('[cost] run 收尾成本入账失败（本 run 不入账）', e)
      }
    })()
  }, [])

  /** 「立即发送」排队的某条（hermes queueSendNext / ZCode sendQueuedNow：
   *  stop 当前 + 消费该项）。实现 = 提到队首 → 忙则中断 → 交给 drainQueue
   *  （它自己轮询空闲、走发件箱与乐观 USER_SUBMIT 的同一条安全路径，避免
   *  与收尾 drain 抢同一条 lane）。 */
  const sendQueuedNow = useCallback(
    async (id: string) => {
      const key = sessionThreadKey(currentThreadIdRef.current)
      const items = sessionQueue.getState().bySession[key] ?? []
      if (!items.some((m) => m.id === id)) {
        throw new Error('排队消息已不在队列中（可能已发送或被移除）')
      }
      sessionQueue.getState().promote(key, id)
      let busy = false
      try {
        busy = await invoke<boolean>('pi_lane_busy', { thread: key })
      } catch (e) {
        console.error('[queue] lane_busy 查询失败——按空闲处理', e)
      }
      if (busy) {
        try {
          await invoke('pi_interrupt', { thread: key })
        } catch (e) {
          // 中断失败 = 立即发送语义无法成立：错误可见，条目留在队首由 drain 发
          console.error('[queue] 立即发送前中断失败', e)
          throw new Error(
            `立即发送失败：无法中断当前回合（${e instanceof Error ? e.message : String(e)}）`,
          )
        }
      }
      void drainQueue()
    },
    [drainQueue],
  )

  /** 「引导当前回合」（hermes queueSteer：不中断，注入活跃 run 的下一个工具
   *  批次后）。条目出队 + 乐观 USER_SUBMIT（与 composer 的 guide 路径同款）。 */
  const steerQueuedNow = useCallback(
    async (id: string) => {
      const key = sessionThreadKey(currentThreadIdRef.current)
      const item = (sessionQueue.getState().bySession[key] ?? []).find((m) => m.id === id)
      if (!item) throw new Error('排队消息已不在队列中（可能已发送或被移除）')
      try {
        await invoke('pi_steer', {
          text: item.submission ?? item.text,
          thread: key,
          ...(item.images && item.images.length > 0 ? { images: item.images } : {}),
        })
      } catch (e) {
        throw new Error(
          `引导失败：${e instanceof Error ? e.message : String(e)}`,
        )
      }
      sessionQueue.getState().remove(key, id)
      actorRef.send({
        type: 'USER_SUBMIT',
        text: item.text,
        messageId: item.id,
        ...(item.imageDataUrls && item.imageDataUrls.length > 0
          ? { images: item.imageDataUrls }
          : {}),
        ...(item.files && item.files.length > 0 ? { files: item.files } : {}),
      })
      void refreshThreads()
    },
    [actorRef, refreshThreads],
  )

  useEffect(() => {
    setQueueBridge({ sendNow: sendQueuedNow, steer: steerQueuedNow })
    return () => setQueueBridge(null)
  }, [sendQueuedNow, steerQueuedNow])

  // 焦点会话 → 队列 activeKey 同步（**2026-11-28 实锤漏接线**：store 注释写
  // "runtime 随 currentThreadId 同步"，但 setActiveKey 只有测试在调——面板
  // 永远读 `main:__new__` 桶，而入队在 `main:<id>` 下 ⇒ 排队消息在界面上
  // 完全不显示，用户实报"插话排队加入队列，完全都是错的什么都没显示"）。
  useEffect(() => {
    sessionQueue.getState().setActiveKey(sessionThreadKey(currentThreadId))
  }, [currentThreadId])

  useEffect(() => {
    if (isRunning) {
      wasRunningRef.current = true
      return
    }
    if (!wasRunningRef.current) return
    wasRunningRef.current = false
    branchBridge.getState().requestRefresh()
    // 时间线标记重拉：模型切换 / 自动压缩都发生在 run 之间，run 收尾是
    // 唯一能看见它们落盘的时机（会话条目在 run 结束时 flush）。
    void timelineMarkerBridge.getState().refresh(currentThreadIdRef.current)
    void drainQueue()
    recordRunCost()
  }, [isRunning, drainQueue, recordRunCost])

  // 排队消息的**边沿无关自动 drain**（hermes shouldAutoDrain 同语义：
  // "the queue must advance whenever the session is idle and has pending
  // entries, NOT only on an observed busy→false edge"）——切到某会话时若
  // 它有排队消息且空闲，立即续发（否则切走的会话收尾时队列永远等不到
  // 下一个收尾边沿）。
  useEffect(() => {
    if (isRunning || !endpoint) return
    const key = sessionThreadKey(currentThreadId)
    if ((sessionQueue.getState().bySession[key] ?? []).length === 0) return
    const timer = window.setTimeout(() => void drainQueue(), 300)
    return () => window.clearTimeout(timer)
  }, [currentThreadId, isRunning, endpoint, drainQueue])

  // onEdit（§数据面契约 pi_retry_edit）：准备最后一个可重试 user turn 的
  // 兄弟分支，重发 = 之后一次普通 POST。成功后把编辑文本经 USER_SUBMIT
  // 进投影（乐观用户消息——否则编辑后的文本在扁平投影里不可见），再 POST。
  const onEdit = useCallback(
    async (m: AppendMessage) => {
      const raw = m.content
      const text = (
        typeof raw === 'string' ? raw : raw.map((c) => (c.type === 'text' ? c.text : '')).join('')
      ).trim()
      if (!text) throw new Error('[pi] 编辑后消息为空，未发送')
      if (!endpointRef.current) throw new Error('[agui] endpoint 未就绪，消息未发送')
      if (!(await interruptIfRunning())) return
      try {
        await invoke('pi_retry_edit')
      } catch (e) {
        // 失败 console.error 不动状态（重试分支未建立，POST 不发）
        console.error('[pi] retry_edit 失败——编辑未生效', e)
        return
      }
      actorRef.send({ type: 'USER_SUBMIT', text, messageId: `user-edit-${Date.now()}` })
      postRun(text, undefined, undefined, sessionThreadKey(currentThreadIdRef.current))
      void refreshThreads()
      // retry_edit 已建兄弟分支——分支条/fork 点刷新
      branchBridge.getState().requestRefresh()
    },
    [actorRef, interruptIfRunning, postRun, refreshThreads],
  )

  // onReload（重新生成最后一条 assistant 回复）：同样守卫 → pi_retry_edit
  // → 取最后一条 user 消息文本重发。只支持最后 turn：parentId 非 null 且
  // 不是最后一条 user 消息（= 用户点了旧 assistant 的 Reload）时 fail loud
  // 拒绝——兄弟分支历史重建不做（诚实暴露，不硬做）。modelOverride：本版
  // core 的 StartRunConfig 无该字段（0.12 改名 runConfig.custom），两处都
  // 探测，存在则先 pi_set_model 成功再重发。
  const onReload = useCallback(
    async (
      parentId: string | null,
      // StartRunConfig 的结构超集（本版 core 无 modelOverride 字段——
      // 0.12 起挪进 runConfig.custom；两处都探测，兼容任务契约的旧位）
      config: {
        parentId?: string | null
        runConfig?: { custom?: Record<string, unknown> }
        modelOverride?: string
      },
    ) => {
      if (!endpointRef.current) throw new Error('[agui] endpoint 未就绪')
      const lastUser = lastUserMessage()
      if (!lastUser || typeof lastUser.content !== 'string') {
        console.error('[pi] reload：没有可重发的 user 文本消息——忽略')
        return
      }
      if (parentId !== null && parentId !== lastUser.id) {
        // **2026-11-28**：调用方（错误卡重试/开始运行）传的 parentId 可能来自
        // **assistant-ui 的持久化行 id**（`msg-<entryId>-user`），而 actor 投影
        // 里同一行是乐观/水合 id——先归一化再比对，别把合法重发拒掉。
        const norm = (v: string): string => /^msg-(.+)-user$/.exec(v)?.[1] ?? v
        if (norm(parentId) !== norm(lastUser.id)) {
          console.error(
            `[pi] reload：只支持重新生成最后一条回复（parentId=${parentId}，最后 user 消息=${lastUser.id}）——历史 turn 重刷未支持`,
          )
          return
        }
      }
      const modelOverride =
        config.modelOverride ??
        (typeof config.runConfig?.custom?.modelOverride === 'string'
          ? config.runConfig.custom.modelOverride
          : undefined)
      if (modelOverride) {
        const idx = modelOverride.indexOf('/')
        if (idx <= 0) {
          console.error(`[pi] reload：modelOverride 形状非法（${modelOverride}）——忽略`)
          return
        }
        try {
          await invoke('pi_set_model', {
            provider: modelOverride.slice(0, idx),
            modelId: modelOverride.slice(idx + 1),
          })
        } catch (e) {
          console.error(`[pi] reload：pi_set_model ${modelOverride} 失败——未重发`, e)
          return
        }
      }
      if (!(await interruptIfRunning())) return
      try {
        await invoke('pi_retry_edit')
      } catch (e) {
        console.error('[pi] retry_edit 失败——重发取消', e)
        return
      }
      postRun(lastUser.content, undefined, undefined, sessionThreadKey(currentThreadIdRef.current))
      void refreshThreads()
      // retry_edit 已建重试分支——分支条/fork 点刷新
      branchBridge.getState().requestRefresh()
    },
    [interruptIfRunning, lastUserMessage, postRun, refreshThreads],
  )

  // 自动重试要回调到最新闭包（catch 在回调体内，不能直接自引用）
  const switchToThreadPathRef = useRef<
    ((id: string, path: string, force?: boolean) => Promise<void>) | null
  >(null)
  const switchToThreadPath = useCallback(
    async (id: string, path: string, force = false) => {
      // 已是当前会话 = 无操作（hermes openSession 的 focusOpenSession 命中
      // main 分支对偶）。不回家重建 harness，也不重扫目录——这是点击已在
      // 看的那一行时唯一正确的响应，也避免了无意义的全量水合。
      // `force` = 插件 openSession 明确要求打开该会话（即使 ref 已是它）：
      // 后台 profile follow 可能只改了 ref/catalog 而没换 transcript，早退
      // 会把界面留在旧线程（机器人行"点了没反应"）。
      if (id === currentThreadIdRef.current && !force) {
        mainViewStore.getState().showChat()
        return
      }
      if (!force) {
        // 用户显式重试（点会话行/插件 openSession）：清 exhausted latch，
        // 失败计数从第 1 次重来（hermes resume-latches：只有显式请求能清）。
        sessionResume.getState().reset(id)
        const pending = resumeRetryTimers.get(id)
        if (pending !== undefined) {
          window.clearTimeout(pending)
          resumeRetryTimers.delete(id)
        }
      }
      // 流式中切换**不中断**（2026-11-28 实锤修复）：v0.1.7 的单会话路由
      // 架构（引擎按会话分桶、切走后 run 在 retired 句柄上继续跑）本就
      // 要求这里不打断——但上一轮只改了注释没删代码，切换仍在 pi_interrupt
      // 杀 run，"切换回来没有工作中/内容丢"的直接来源。旧块连同从未被消费
      // 的 interruptedBySwitch 标记一并删除（不再假装有"中断留痕"）。
      // 真正的不打断语义见下方「切换绝不打断在跑 run」段；用户要停止 =
      // 点停止钮（显式手势）。
      // 环境跟随（2026-11-25）：打开哪个环境的会话就进入哪个环境——侧栏
      // 作用域/底栏/环境菜单/机器人页选中四处同源。**聚合视图（全部配置
      // 档案）下不跟随**：那是在浏览所有环境，点行不该把浏览态拆掉。
      // **并行发起、不挡换屏**：open 之前 await（home 归属要定），内容预览
      // 按路径行走、与 profile 无关。旧实现首次 await 在换屏之前，异环境
      // 点击要多等一次 profile 切换的往返。
      let followPromise: Promise<void> | null = null
      if (!sidebarViewStore.getState().showAllProfiles) {
        const targetProfile = profileForSession(id)
        if (targetProfile !== undefined && targetProfile !== profileStore.getState().profile) {
          followPromise = followProfileBridge(targetProfile).then((followed) => {
            if (!followed) {
              console.error(`[profile] 会话 ${id} 的环境跟随失败（继续打开，侧栏仍按原环境）`)
            }
          })
        }
      }
      // **切换绝不打断在跑 run**（2026-11-28 用户："切换会话时要不中断对
      // 话，像 hermes 那样多标签并存、后台继续跑"）：引擎按会话路由事件
      // （POST 键 `main:<id>`），切走后 run 在 retired 句柄上继续跑、事件
      // 落自己的桶；旧实现「先 pi_interrupt 再切」已随单会话路由一并撤销。
      // 用户要停止 = 点停止钮（显式手势，hermes/ZCode 同语义）。
      // 乐观高亮（hermes focusOpenSession 先前端面后等 RPC 的对偶）：点行
      // 立即把选中态切过去，侧栏/页签不用干等 open_session + 全量水合。
      // 打开失败时下面 catch 会拉一次真值把选中态纠正回来。
      const prevThreadId = currentThreadIdRef.current
      // 侧栏高亮立即切（乐观；hermes focusOpenSession 先前端面后等 RPC）——
      // 但**对话区（消息列）等预览就绪再换**：冷会话先换会出现 0.2–0.5s 空白
      // 帧，用户看到的是"旧内容瞬间消失 → 白 → 新内容"的跳闪。旧内容多留
      // 到预览落地，apply 与换线程同一 commit，直接切到有内容的界面。
      sessionCatalog.getState().setActive(id)
      mainViewStore.getState().showChat()
      const targetKey = sessionThreadKey(id)
      const warm = hydratedKeys.has(targetKey)
      let swapped = false
      const swapThread = () => {
        if (swapped) return
        swapped = true
        // 期间又点了别的行：这次不再抢界面（新切换自己会换）。
        if (sessionCatalog.getState().activeId !== id) return
        setCurrentThreadId(id)
        // 离开的空会话不落盘（2026-11-26）：投影判空的廉价版，不发
        // pi_get_state（引擎忙时 0.1–0.3s，还会占引擎锁拖慢预览 IPC）。
        pruneEmptyWarmSession(prevThreadId)
        // 离开的会话投影只留最近一页：12 个 actor 各自可能背 2000+ 条消息，
        // 全量留着是 WebView 内存的主项。被裁掉的历史不丢——切回时尾部仍在、
        // hasMore 不变，滚到顶能补页。
        if (prevThreadId && prevThreadId !== id) {
          const prevActor = actorRegistry.get(sessionThreadKey(prevThreadId))
          const kept = prevActor?.getSnapshot().context.messages.length ?? 0
          if (prevActor && kept > 160) {
            prevActor.send({ type: 'TRIM_HISTORY', keep: 120 })
          }
        }
        // 恢复请求与换线程同一拍发出（thread.aui 用 layout effect 在绘制前
        // 应用，同步 scrollTo）。
        threadScrollBridge.getState().requestRestore(id)
      }
      // **尾部预览立刻起飞**（2026-12-07）：不等 open/hydrate 这些引擎活。
      // 只读存储（库模式 = 尾部窗口一次查询，不抢引擎），内容先画，重活
      //（open 建 harness + 水合补页）照旧后台做。
      let previewPromise: Promise<unknown> | null = null
      if (warm) {
        swapThread()
      } else {
        const previewActor = getOrCreateActor(targetKey, targetKey)
        // 兜底：预览超时不来了也必须换（否则界面停在旧会话）。
        const swapTimer = window.setTimeout(swapThread, 400)
        previewPromise = peekTranscriptTail(path, PEEK_PAGE_SIZE)
          .then((peek) => {
            if (peek && sessionCatalog.getState().activeId === id) {
              applyTranscriptPeek(previewActor, peek, id)
            }
            window.clearTimeout(swapTimer)
            swapThread()
            return peek
          })
          .catch((e) => {
            console.error('[pi] 会话尾部预览失败（等引擎水合）', e)
            window.clearTimeout(swapTimer)
            swapThread()
          })
      }
      // 冷切换的装配标记必须在第一个渲染帧之前立起来（同步写 store）：
      // 放到 debounce/peek 之后会让"消息为空 + 未 loading"的窗口露出空态
      // 开场（粒子首帧 + 居中收缩），随后消息落地再展开 = 上下跳。
      // 热会话投影里已有消息，不需要骨架。
      setEngineAttaching(!warm)
      // 落定闸：先给**上一次**未落定的切换放行（它被这次取代），再建本次的。
      switchSettledRef.current?.done()
      let settleDone: () => void = () => {}
      const settlePromise = new Promise<void>((resolve) => {
        settleDone = resolve
      })
      switchSettledRef.current = { key: targetKey, promise: settlePromise, done: settleDone }
      // **内容加载防抖**（2026-11-21 用户实测：快速连点会话卡顿）：
      // 乐观 UI 零成本即时；peek+open+hydrate 的 React 提交 ~300-500ms/次，
      // 连点会堆叠。取消上一次的 pending 加载，只执行最后一次点击的加载。
      // **2026-11-28 审查 P1**：旧实现 `setTimeout(fn)` 缺省延迟 = 0ms——只是
      // 换了一个宏任务，根本没有"等下一次点击"的窗口（连点两次仍会各跑一遍
      // open+hydrate）。这里给真实延迟。
      // **2026-12-08 前沿**：冷却窗只该约束连点，不该让单击每次先等 250ms
      // （open 实测 ~0.8s，白等 1/3）。窗内再点 = 顺延到窗尾，窗空即开跑。
      const runSwitch = async () => {
        if (followPromise) await followPromise
        try {
          if (warm) {
            // **热会话**：投影已消费该会话全部流事件（比文件新，在跑 run 的
            // 增量也在）——只切引擎 live（get_state/模式/审批都跟 live），
            // **不重水合**：重水合会把文件里的旧状态盖回投影，在跑 run 的
            // 增量反而丢。SSE 由焦点效果按 focusedKey 变化换订续放。
            let openErrorW: unknown = null
            const openW = invoke('pi_open_session', { path })
              .then(() => undefined)
              .catch((e) => {
                openErrorW = e
              })
            pendingOpenRef.current = openW
            await openW
            if (openErrorW) throw openErrorW
            errorBridge.getState().setError(null)
            if (sessionCatalog.getState().activeId !== id) return
            $hostActiveSessionId.set(id)
            $hostFocusedStoredSessionId.set(id)
            void refreshThreads().catch((e) =>
              console.error('[pi] 切换后会话目录刷新失败（侧栏行统计可能偏高）', e),
            )
            resetSessionScopedBridges(id)
            branchBridge.getState().requestRefresh()
            sessionResume.getState().noteSuccess(id)
            // 未命名会话的标题补齐（hermes「打开即命名」语义；原料取文件头
            // 首条 user 消息，尾页模式也正确）——成功再刷一次目录。
            void nameFocusedSessionIfUnnamed(id)
              .then((ok) => (ok ? refreshThreads() : undefined))
              .catch((err) => console.error('[session-title] 打开会话后标题补齐失败', err))
            return
          }
          // **冷会话（首次打开）**：引擎 pi_open_session 对巨文件要整树
          // replay（实测 11MB ≈ 5s）。尾部预览（文件尾读，不依赖引擎）与
          // 打开并行：预览先回来且引擎还没就绪 → 先把尾部画出来；打开就绪
          // 后统一走引擎页对齐（同条目 id 重水合，无 key 变化、无闪烁）。
          let openError: unknown = null
          let openSettled = false
          const openPromise = invoke('pi_open_session', { path })
            .catch((e) => {
              openError = e
            })
            .finally(() => {
              openSettled = true
            })
          pendingOpenRef.current = openPromise.then(() => undefined)
          const targetActor = getOrCreateActor(targetKey, targetKey)
          // 预览在点击同一拍已经起飞并原地落投影；这里只等它（失败已 console）。
          await previewPromise
          if (!openSettled) setEngineAttaching(true)
          try {
            await openPromise
            if (openError) throw openError
            // 首屏只拉分支尾部一页（hermes tail hydration），「显示更早」按需补页
            // 返回值 = 是否真的写入（false = 已被更新的切换取代，本会话不再
            // 是该请求的归属者——后续副作用一律跳过，避免搞乱别人的会话）。
            // **装配提示保留到水合完成**（2026-11-28 用户："切换会话会先出
            // 开场标识一下"）：open 之后就撤会让"消息还是空的"窗口露出
            // 空态开场（MIRACH 粒子）；水合落盘即再无该窗口。
            const hydrated = await hydrateTranscriptTail(targetActor, id)
            if (!hydrated) return
            if (sessionCatalog.getState().activeId !== id) return // 已切走
          } finally {
            // 只撤自己这次的装配提示：被更新的切换取代时（activeId 已换），
            // 那是新切换的窗口，不能替它撤旗标（否则又露一次空态开场）。
            if (sessionCatalog.getState().activeId === id) setEngineAttaching(false)
          }
          // 成功切换 = 上一条"无法打开会话"红条过期，清掉（run 错误会被
          // 下一次 RUN_STARTED 的归约自然覆盖）。
          errorBridge.getState().setError(null)
          // 多会话并存：文件水合后把游标拨到该会话缓冲的当前头（缓冲历史
          // 已由文件覆盖，只收之后的增量），并标记为热会话（下次切换走热路）。
          try {
            const cursor = await invoke<number>('pi_stream_cursor', { thread: targetKey })
            targetActor.send({ type: 'SEEK', id: cursor })
            hydratedKeys.add(targetKey)
          } catch (e) {
            console.error('[pi] 流游标获取失败（不 seek，直接续放）', e)
          }
          // 宿主状态面（插件 host.state）：活动/聚焦会话 = 当前线程；机器人
          // 花名册的"这行是否正在看"与"是否在跑"读这两个 atom。owner/profile
          // 由 [currentThreadId] 的效果统一算（bot 双锚命中才是 owner）。
          $hostActiveSessionId.set(id)
          $hostFocusedStoredSessionId.set(id)
          // 目录刷新不阻塞切换感知：行高亮已乐观落，title/统计拉到再覆盖。
          void refreshThreads().catch((e) =>
            console.error('[pi] 切换后会话目录刷新失败（侧栏行统计可能偏高）', e),
          )
          resetSessionScopedBridges(id)
          sessionResume.getState().noteSuccess(id)
          // 活动会话已换——分支条/fork 点随新会话刷新（防上一会话的投影残留）
          branchBridge.getState().requestRefresh()
          // 未命名会话的标题补齐（同热路径：原料 = 文件头首条 user 消息）
          void nameFocusedSessionIfUnnamed(id)
            .then((ok) => (ok ? refreshThreads() : undefined))
            .catch((err) => console.error('[session-title] 打开会话后标题补齐失败', err))
        } catch (e) {
          const errMsg = e instanceof Error ? e.message : String(e)
          console.error(`[pi] 会话 ${id} 打开失败（已回滚选中态）`, e)
          // resume 状态机（hermes use-route-resume 对偶）：自动退避重试，
          // 最多 4 次；耗尽 → latch + 可见"点会话行手动重试"。
          const entry = sessionResume.getState().noteFailure(id, errMsg)
          // not-found = 终态（文件已删/移走）：退避重试没有意义——直接给
          // 手动重试指引（hermes session-gone-latch 只对 not_found latch）。
          const notFound = /os error 2|找不到指定的文件|not found|no such file/i.test(errMsg)
          if (notFound) {
            errorBridge.getState().setError(
              `无法打开会话：文件不存在（可能已被删除或移动）——刷新侧栏后重试`,
              false,
            )
            return
          }
          if (!entry.exhausted) {
            const delay = resumeBackoffMs(entry.attempts)
            const prev = resumeRetryTimers.get(id)
            if (prev !== undefined) window.clearTimeout(prev)
            const timer = window.setTimeout(() => {
              resumeRetryTimers.delete(id)
              void switchToThreadPathRef.current?.(id, path, true)
            }, delay)
            resumeRetryTimers.set(id, timer)
            console.error(
              `[pi] 会话 ${id} 第 ${entry.attempts} 次打开失败——${Math.round(delay / 1000)}s 后自动重试`,
            )
            errorBridge.getState().setError(
              `无法打开会话（第 ${entry.attempts} 次，将自动重试）：${errMsg}`,
              false,
            )
          } else {
            errorBridge.getState().setError(
              `无法打开会话（已重试 ${entry.attempts} 次）：${errMsg}——点会话行手动重试`,
              false,
            )
          }
          // 乐观高亮已把选中态切过去，失败必须纠正回引擎真值，否则侧栏
          // 高亮一行、聊天区却是上一个会话——比不亮更误导。被更新的切换
          // 取代时（activeId 已换）不动选中态，也不替它撤装配标记。
          if (sessionCatalog.getState().activeId === id) {
            sessionCatalog.getState().setActive(prevThreadId)
            setCurrentThreadId(prevThreadId)
            setEngineAttaching(false)
          }
          errorBridge.getState().setError(
            `无法打开会话：${e instanceof Error ? e.message : String(e)}`,
            false,
          )
        } finally {
          // 落定闸放行（成功/失败/被取代都算落定）：send 在等待中的那次
          // 会在水合完成后才继续，不再撞"文件水合覆盖乐观消息"的窗口。
          settleDone()
        }
      }
      const nowMs = Date.now()
      const elapsed = nowMs - switchStartedAtRef.current
      if (elapsed >= SWITCH_DEBOUNCE_MS) {
        switchStartedAtRef.current = nowMs
        void runSwitch()
      } else {
        if (switchDebounceRef.current) clearTimeout(switchDebounceRef.current)
        switchDebounceRef.current = setTimeout(() => {
          switchDebounceRef.current = null
          switchStartedAtRef.current = Date.now()
          void runSwitch()
        }, SWITCH_DEBOUNCE_MS - elapsed)
      }
    },
    [hydrateTranscriptTail, pruneEmptyWarmSession, refreshThreads, resetSessionScopedBridges],
  )

  switchToThreadPathRef.current = switchToThreadPath

  const switchToThread = useCallback(
    async (id: string) => {
      const row = threadsRef.current.find((t) => t.id === id)
      const path = row?.custom?.path
      if (typeof path !== 'string') {
        console.error(`[pi] 会话 ${id} 缺少 path，无法打开`)
        return
      }
      await switchToThreadPath(id, path)
    },
    [switchToThreadPath],
  )

  /**
   * 按存储会话 id 打开（插件 `host.openSession` 的对偶）。
   *
   * 与 `switchToThread` 的差异：**不要求该行已在侧栏目录里**——插件刚
   * `session.create` 出来的 bot 会话还没被 `refreshThreads` 收进来。此时
   * 按 pi_list_sessions 的 id → path 兜路；仍找不到就 console.error（可见），
   * 不假装打开成功。
   */
  const openStoredSession = useCallback(
    async (storedId: string) => {
      // 主区前台化：机器人页点行时 active dockview 面板仍是「机器人」栏；
      // 只切 sessionCatalog 不会把 workspace 拉到前景，用户看起来"点了没
      // 反应"（2026-11-26 "机器人为什么无法回复" 实锤）。side 栏路径不走这
      // 里（host.openSession intent=tab 直接开新栏）。
      const activateWorkspace = (): void => {
        const api = (globalThis as {
          __dvApi?: { getPanel?: (id: string) => { api?: { setActive?: () => void } } | undefined }
        }).__dvApi
        api?.getPanel?.('workspace')?.api?.setActive?.()
      }
      const row = threadsRef.current.find((t) => t.id === storedId)
      const knownPath = row?.custom?.path
      // 插件 openSession 的 path 以引擎活动环境的 `pi_list_sessions` 为准：
      // 侧栏/目录行可能来自切换前的环境（旧 path 会在 pi_open_session 里
      // 被当成另一个会话/直接失败）。list 找不到才回落目录行的 path。
      try {
        const sessions = await invoke<{ id: string; path: string }[]>('pi_list_sessions')
        const path = (sessions ?? []).find((s) => s.id === storedId)?.path
        if (path) {
          await switchToThreadPath(storedId, path, true)
          activateWorkspace()
          return
        }
      } catch (e) {
        console.error(`[pi] 存储会话 ${storedId} 路径解析失败（回落目录行 path）`, e)
      }
      if (typeof knownPath === 'string') {
        await switchToThreadPath(storedId, knownPath, true)
        activateWorkspace()
        return
      }
      console.error(`[pi] 存储会话 ${storedId} 不在 pi_list_sessions——无法打开`)
    },
    [switchToThreadPath],
  )

  // 会话页签激活 → 切线程（docs/layout-design.md v6.0 §8）：flex-layout 的
  // SELECT_TAB 拦截经 bridge 调这里；switchToThread 换新（依赖变化）时
  // 重登记，卸载清空（未注册 = bridge 侧错误可见）。
  useEffect(() => {
    setSessionThreadSwitcher((id) => void switchToThread(id))
    return () => setSessionThreadSwitcher(null)
  }, [switchToThread])

  // 插件侧 host.openSession（存储会话 id，可能尚未进目录）→ 本组件的
  // 打开实现；卸载清空（未注册 = bridge 侧错误可见）。
  useEffect(() => {
    setStoredSessionOpener((id) => void openStoredSession(id))
    return () => setStoredSessionOpener(null)
  }, [openStoredSession])

  // 会话列表刷新登记（2026-11-15 会话管理 P0）：项目归属 / 项目增删 /
  // 归档恢复等写入 Rust 后，侧栏与跨根索引需要重拉（cwd 推断只有重扫才
  // 知道）。未注册时调用方 console.error 可见（bridge 内）。
  useEffect(() => {
    setSessionListRefresher(() => {
      void refreshThreads()
    })
    return () => setSessionListRefresher(null)
  }, [refreshThreads])

  const threadListAdapter = {
    threadId: currentThreadId ?? undefined,
    threads,
    onSwitchToNewThread: async () => {
      // New Chat：flush 旧会话落盘 + 清 handle（不立即建空会话文件），
      // 下一次发送按需创建全新会话；失败保持当前会话（不更新本地态）。
      // **不打断在跑 run**（多会话并存 2026-11-28）：discard 把柄退入
      // retired，run 后台继续；焦点换到全新哨兵 actor。
      try {
        // 旧会话如果是 0 消息空壳（bot 行刚铸出来的），直接删掉不留盘
      await pruneEmptyCurrentSession(currentThreadIdRef.current)
        await invoke('pi_discard_session')
        dropActor(NEW_CHAT_THREAD_KEY)
        resetTranscriptTail()
        setCurrentThreadId(null)
        // 新会话不继承上一个文件夹（"新建会话"按钮语义不变）；否则
        // chip/tab 会显示一个下一次懒创建根本不会落到的目录。
        sessionCatalog.getState().setPendingCwd(null)
        // 启动恢复也不应回到刚被丢弃的会话：清上次会话记录（下一次发送
        // 建出新会话后会重新写入）。写盘失败可见，不影响 New Chat 本身。
        void updateAppPrefs({ lastSessionPath: null }).catch((e) =>
          console.error('[app-prefs] 清除上次会话记录失败（启动恢复可能回到旧会话）', e),
        )
        await refreshThreads()
        resetSessionScopedBridges(null)
        // 无活动会话——分支条/fork 点投影清空（refresh 命中 no active
        // session 域状态，静默清投影）
        branchBridge.getState().requestRefresh()
      } catch (e) {
        console.error('[pi] New Chat 失败（保持当前会话）', e)
      }
    },
    onSwitchToThread: async (id: string) => {
      await switchToThread(id)
    },
    onRename: async (id: string, newTitle: string) => {
      if (id !== currentThreadId) {
        // SDK 语义：set_session_name 只作用于当前会话
        console.error('[pi] 仅当前活跃会话支持重命名')
        return
      }
      const name = newTitle.trim()
      if (!name) return
      // 标题唯一性（hermes core 的 UNIQUE(title) 语义，2026-11-26）：同一
      // 环境里已有同名会话 → 拒绝改名（上游报 "already in use"）。pi 的
      // name 没有唯一索引，宿主在写前守一道；查询失败不假装成功但也
      // 不阻断（console 可见）。
      try {
        const rows = await invoke<PiSessionMeta[]>('pi_list_sessions')
        if ((rows ?? []).some((r) => r.id !== id && (r.name ?? '') === name)) {
          errorBridge
            .getState()
            .setError(`会话名「${name}」已被当前环境的另一个会话使用`, false)
          return
        }
      } catch (e) {
        console.error('[pi] 重命名前查重失败（继续改名，可能产生同名会话）', e)
      }
      try {
        await invoke('pi_rename_session', { name })
        // 选择文件夹建的会话不在 pi_list_sessions：名字同步进登记表，
        // 否则刷新后该行又变回 New Chat。
        workspaceSessionIndex.getState().setTitle(id, name)
        await refreshThreads()
      } catch (e) {
        console.error('[pi] 会话重命名失败', e)
      }
    },
    onDelete: async (id: string) => {
      const row = threadsRef.current.find((t) => t.id === id)
      const path = row?.custom?.path
      if (typeof path !== 'string') {
        console.error(`[pi] 会话 ${id} 缺少 path，无法删除`)
        errorBridge.getState().setError(`无法删除会话：缺少会话文件路径`, false)
        return
      }
      // 乐观剔除（hermes dropListedSession + tombstoneSessions 对偶）：先把
      // 这行从侧栏目录摘掉，用户立刻看到结果；RPC 失败时按快照整行复原
      // 并给可见红条——不留幽灵行，也不把失败伪装成成功。
      const snapshot = threadsRef.current.slice()
      const evicted = snapshot.filter((t) => t.id !== id)
      setThreads(evicted)
      // 删除 tombstone（hermes session-removal 对偶）：删除在途期间的任何
      // refreshThreads/旧列表页都不能把这行复活（60s TTL；失败时显式清除）。
      sessionCatalog.getState().markRemoved(id)
      try {
        if (id === currentThreadId) {
          // 当前活跃会话：pi 持有该会话 handle（jsonl 打开中），直接
          // delete 会撞打开中的文件——先 discard（flush 落盘 + 清 handle
          // + 清挂起审批）+ 焦点换全新哨兵 actor（threadId 置 null = 高亮
          // New Chat），再删文件。非当前会话行为不变。
          await invoke('pi_discard_session')
          dropActor(NEW_CHAT_THREAD_KEY)
          resetTranscriptTail()
          setCurrentThreadId(null)
          sessionCatalog.getState().setPendingCwd(null)
          resetSessionScopedBridges(null)
          // 无活动会话——分支条/fork 点投影清空（同 New Chat 语义）
          branchBridge.getState().requestRefresh()
        }
        await invoke('pi_delete_session', { path })
        // 删除成功：登记表同步移除，否则 refreshThreads 会把这行补回来。
        workspaceSessionIndex.getState().remove(id)
        // 删的正是"启动时恢复上次会话"的记录：不清掉的话下次启动会对着
        // 已删会话报一次"恢复上次会话失败"（实机 2026-12-07）。
        if (sameStoredSessionPath(cachedAppPrefs()?.lastSessionPath, path)) {
          void updateAppPrefs({ lastSessionPath: null }).catch((e) =>
            console.error('[app-prefs] 清除已删会话的上次会话记录失败', e),
          )
        }
        // 该会话的队列/草稿/发件箱一并清掉（用户删除 = 意图明确，不是切换）。
        sessionQueue.getState().clearSession(sessionThreadKey(id))
        sendOutbox.getState().clearSession(sessionThreadKey(id))
        approvalQueue.getState().clearSession(id)
        sessionWork.getState().clearKey(sessionThreadKey(id))
        clearComposerDraft(id)
        // 删除成功清该会话的滚动位置记忆（内存 + 持久化）
        clearThreadScroll(id)
        // 每会话面板抽屉记录一并清掉（session-panel-layout 的 LRU 存档）
        deleteSessionPanels(id)
        await refreshThreads()
      } catch (e) {
        console.error(`[pi] 会话 ${id} 删除失败（已回滚侧栏行）`, e)
        // 回滚：按删除前快照复原整表（乐观剔除已改过 setThreads）；再拉
        // 一次真值以免快照之外的状态漂移。tombstone 一并清除，否则 60s
        // 内这行会被 ingest 过滤掉（失败却隐藏 = 静默）。
        sessionCatalog.getState().restoreRemoved(id)
        setThreads(snapshot)
        await refreshThreads().catch(() => undefined)
        errorBridge.getState().setError(
          `删除会话失败：${e instanceof Error ? e.message : String(e)}`,
          false,
        )
      }
    },
    onArchive: async () => {
      // 归档的实现在行菜单/手势（session-archive 客户端归档，重审计 #6）；
      // assistant-ui 的 archive API 本工程未接线——到达这里即未预期路径。
      console.error('[pi] threadListAdapter.onArchive 未接线（归档走行菜单）')
    },
  }

  const runtime = useExternalStoreRuntime({
    // threadListAdapter 必须放 adapters.threadList（core 的
    // getThreadListAdapter 只读 store.adapters?.threadList；顶层平铺无效）
    adapters: {
      threadList: threadListAdapter,
      // 附件（图片走引擎原生多模态，视频/音频/文档走 prompt 文件引用；
      // 分类/白名单/提示词见 attachments.ts 单一来源）
      attachments: piAttachmentAdapter,
      // 朗读（read-aloud 元素）：带 boundary 进度的 Web Speech 适配器——
      // 无语音引擎环境为 undefined（capabilities.speech=false，UI 钮隐藏）
      ...(speechAdapter ? { speech: speechAdapter } : {}),
    },
    // 压缩横幅 / 中断态 / 重试中投影（机器 context 的 JSON 快照）
    state: { compaction, interrupted, providerRetry },
    // TurnPart 与 ThreadMessageLike 的 tool-call 形状对齐；args 的
    // Record<string, unknown> 运行时即 JSON 对象（pi arguments Value），断言
    convertMessage: convertTurnMessage,
    messages,
    isRunning,
    onNew: async (m) => {
      try {
      const raw = m.content
      let text = (typeof raw === 'string' ? raw : raw.map((c) => (c.type === 'text' ? c.text : '')).join('')).trim()
      // 语音委托：UI 文本只有用户说的话；隐藏 note/上下文经 runConfig 传入，
      // 只用于发给引擎（0.12 起 runConfig.custom 是宿主自定义字段的通道）。
      const voiceSubmission =
        typeof m.runConfig?.custom?.voiceSubmission === 'string'
          ? m.runConfig.custom.voiceSubmission
          : null
      // composer.middleware 贡献面（hermes-bots 的 @身份注记 / /new→/compact
      // 守卫）：只在**用户直接提交**时跑（语音委托的隐藏 note 与队列重放
      // 不再过 middleware——上游同款：middleware 在 onSubmit 前跑一次）。
      // 返回 null = 取消发送（上游语义）。
      if (!voiceSubmission) {
        const rewritten = await runComposerMiddleware({
          text,
          attachments: m.attachments ?? [],
        })
        if (rewritten === null) return
        text = rewritten.text
      }
      // 附件归一（唯一来源 attachments.ts）：图片 → POST images[]（引擎原生
      // 多模态）；视频/音频/文档 → 绝对路径引用块（引擎没有这些原生块，
      // 不伪装）；不完整/不支持的类型直接报错，整条消息不发（禁止半发）。
      // 必须包成 MessageNotSentError：assistant-ui 只对它回填草稿/附件，
      // 普通 Error 会把用户刚打的字与附件留在"已清空"状态。
      let plan: ReturnType<typeof collectAttachmentPlan>
      try {
        plan = collectAttachmentPlan(m.attachments ?? [])
      } catch (e) {
        throw new MessageNotSentError(e instanceof Error ? e.message : String(e))
      }
      // 引擎契约：message 必填且非空。显示文本可以只有附件（乐观 user
      // 消息只渲染图片/附件 chip），发给引擎的文本用附件说明补齐。
      // 语音委托的隐藏 note 同样要带上附件引用（composePrompt 只 trim 边界）。
      const submission = composePrompt(
        voiceSubmission ?? text,
        plan.imageNames,
        plan.files,
      )
      if (!submission.trim()) {
        throw new MessageNotSentError('[pi] 消息为空：没有可发送的文本或附件')
      }
      // 错误即错误：endpoint 未就绪直接报错——消息不装作已发送；用
      // MessageNotSentError 保证草稿与附件回填（不丢用户输入）
      if (!endpointRef.current) {
        throw new MessageNotSentError('[agui] endpoint 未就绪，消息未发送')
      }
      // **切会话在途先等落定**（2026-11-28 用户实报"发出去的消息不显示、
      // 无报错，切换会话又出来了"）：乐观选中那一帧 currentThreadId 已指向
      // 新会话，但 pi_open_session / 文件水合还没完成——直接 POST 会先落
      // 进引擎，随后水合按文件覆盖投影，乐观消息在界面上消失（数据在磁盘，
      // 切走再切回又出现）。等 open+水合完成（有界 20s）再判忙/入队。
      await waitForSwitchSettled(20_000)
      // run 进行中（actor streaming **或** 引擎 lane 仍 busy）→ 入队：
      // 后者覆盖 RUN_FINISHED 到 prompt 返回之间的收尾窗口——此时直接
      // POST 会被引擎拒绝（"Lane main already has an active run operation"，
      // 用户实报）。队列消息不进轮次投影；run 收尾后由 drainQueue 发出。
      let laneBusy = false
      try {
        // 焦点会话自己的 lane（多会话并存：后台会话忙不影响本次发送判断）
        laneBusy = await invoke<boolean>('pi_lane_busy', {
          thread: sessionThreadKey(currentThreadIdRef.current),
        })
      } catch (e) {
        // 查询失败不吞：记录后按 actor 状态判断；真正的 busy 由 RUN_ERROR 可见
        console.error('[pi] lane_busy 查询失败——按 actor 状态判断', e)
      }
      const streaming = actorRef.getSnapshot().matches('streaming')
      /** drain 在飞 / 本会话已有 POST 在飞也算忙**（2026-11-28）：hermes
       * `acquireSubmitInFlight` 的对偶——drainQueue 或用户 Enter 之一发出后，
       * 另一个必须排队；两侧都看到"空闲"各发一次时引擎 lane 只收一个，另一
       * 个失败留下空 assistant 段（用户实报"回复了三段，是错误的"）。
       * **2026-11-28 审查 P1**：`draining` 必须按会话——库里那条 guard 记的是
       * 在飞 drain 的会话键，别的会话在 drain 不能把本会话（尤其 New Chat
       * 哨兵）的提交判成忙。 */
      const activeSendKey = sessionThreadKey(currentThreadIdRef.current)
      const draining =
        (drainKeyRef.current !== null && drainKeyRef.current === activeSendKey) ||
        isSubmitInFlight(activeSendKey)
      // **哨兵键绝不入队**（2026-11-28 审查 P1）：`main:__new__` 没有引擎句柄，
      // 入队的消息永远 drain 不出去（用户只看到一条排队项，点了发送也没反应）。
      // New Chat 首发在这条之前就会走 ensureDraftSession 建真会话。
      const canQueue = currentThreadIdRef.current !== null
      if (canQueue && (laneBusy || streaming || draining)) {
        // **运行中提交一律先入队**（2026-11-28 用户："应该在输入框上面显示
        // 排队的话啊"）：队列 = 唯一的可见面，每条都能 立即发送 / 引导 /
        // 退回修改 / 移除（queued-messages 面板）。此前的「行为=guide 时静默
        // pi_steer 直投」在界面上什么都不留（用户实报"插话排队完全都是错
        // 的、什么都没显示"）。
        // 交互行为 = guide 时，入队后**再对刚入队这条执行引导**（与面板的
        // 引导按钮同一条路径 steerQueuedNow：不中断当前 run，条目出队 +
        // 乐观用户消息）——条目仍先出现在队列里，不是不可见直投。
        const queuedId = `queued-${++queuedSeq}`
        sessionQueue.getState().enqueue(activeSendKey, {
          id: queuedId,
          text,
          ...(submission !== text ? { submission } : {}),
          ...(plan.images.length > 0
            ? { images: plan.images, imageDataUrls: plan.imageDataUrls }
            : {}),
          ...(plan.files.length > 0 ? { files: plan.files } : {}),
        })
        // 草稿**同步**清掉（2026-11-28 审查 P1-4）：只靠 composer 的 400ms
        // 去抖会在关窗/崩溃时留下已发送文本 → 下次打开"消息又回到输入框"。
        clearComposerDraft(currentThreadIdRef.current)
        const guide = conversationDisplayStore.getState().interactionBehavior === 'guide'
        if (guide && streaming && laneBusy) {
          try {
            await steerQueuedNow(queuedId)
          } catch (e) {
            // 引导失败：条目**留在队列**（不丢消息），错误可见（TOAST/控制台）
            console.error('[pi] 引导注入失败——消息留在队列', e)
            errorBridge.getState().setError(
              `引导未生效（消息仍在队列）：${e instanceof Error ? e.message : String(e)}`,
              false,
            )
          }
          return
        }
        // lane 忙但 **UI 已 idle**（收尾窗口/断流残留）：没有 run 收尾事件
        // 会来触发 drain，必须自己排一次重试——否则排队消息永远不发出。
        // drain 在飞时同样排一次（它只发队首一条，刚入队的需要下一圈）。
        if ((laneBusy || draining) && !streaming) {
          if (drainRetryRef.current === null) {
            drainRetryRef.current = window.setTimeout(() => {
              drainRetryRef.current = null
              void drainQueue()
            }, 500)
          }
        }
        return
      }
      // 「没有消息的会话不要落盘」（2026-11-26）：工作区草稿在这里才真正
      // 建会话（cwd 随 pi_new_session 传入）；普通 New Chat 的 ensure 仍由
      // agui POST 懒创建。
      await ensureDraftSession()
      // 乐观 USER_SUBMIT 落**本会话自己的 actor**（多会话并存：ensure 之后
      // currentThreadId 已定，闭包里的 actorRef 可能还是旧焦点——按键取）。
      const sendSessionId = currentThreadIdRef.current
      if (!sendSessionId) throw new MessageNotSentError('[pi] 会话创建失败——消息未发送')
      const sendKey = sessionThreadKey(sendSessionId)
      // 稳定提交 id（发件箱 + USER_SUBMIT 同 id：续期/重试不双气泡）
      const submissionId = `user-${Date.now()}-${++queuedSeq}`
      // 发件箱：Enter 提交点**同步落盘**（关窗/崩溃也不丢词，下次打开该
      // 会话恢复为草稿；POST 成功即 retire——hermes composer-outbox 对偶）
      sendOutbox.getState().journalSend(sendKey, {
        id: submissionId,
        text,
        submission,
        createdAt: Date.now(),
      })
      clearComposerDraft(sendSessionId)
      getOrCreateActor(sendKey, sendKey).send({
        type: 'USER_SUBMIT',
        text,
        messageId: submissionId,
        ...(plan.imageDataUrls.length > 0 ? { images: plan.imageDataUrls } : {}),
        ...(plan.files.length > 0 ? { files: plan.files } : {}),
      })
      postRun(submission, plan.images, submissionId, sendKey)
      // 首条消息触发会话创建 → 线程列表出现当前会话
      void refreshThreads()
      } catch (e) {
        // MessageNotSentError 只负责回填草稿/附件，本身不显示任何文字——
        // 用户看到的是"点了发送什么也没发生"。错误条是唯一可见面
        // （endpoint 未就绪 / 新会话创建失败 / 附件不完整都走这里）。
        errorBridge
          .getState()
          .setError(
            e instanceof Error ? e.message : String(e),
            false,
          )
        throw e
      }
    },
    onEdit,
    onReload,
    onCancel: async () => {
      // §4.5：abort 是控制操作走 IPC；阻塞中的 prompt 观察 abort 信号收尾
      try {
        // 停的是**焦点会话**的 run（多会话并存：不误停后台会话）
        await invoke('pi_interrupt', {
          thread: sessionThreadKey(currentThreadIdRef.current),
        })
        // 中断成功置标记：run 收尾后 StoppedRun 展示中断态（新 run 开始清）
        actorRef.send({ type: 'CANCEL_MARK' })
      } catch (e) {
        console.error('[agui] interrupt 失败', e)
      }
    },
  })

  return (
    <RuntimeBoundary>
      <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>
    </RuntimeBoundary>
  )
}
