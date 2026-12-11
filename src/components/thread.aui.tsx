import ParticleText from "@/components/particle-text/ParticleText";
"use client";

import { ComposerWired } from '@/components/panes/hermes-sidebar/composer-wired';
import { ConversationStatusPanel } from '@/components/assistant-ui/conversation-status-panel';
import { ComposerStatsLine } from '@/components/assistant-ui/composer-stats-line';
import { WorkspaceComposerMenu } from '@/components/panes/hermes-sidebar/workspace-composer-menu';
import { VoiceLivePanel } from '@/components/assistant-ui/voice-live-panel';
import { VoiceLiveConversationDrive } from '@/components/assistant-ui/voice-live-conversation';
import { VoiceChainedConversation, VoiceChainedPanel } from '@/components/assistant-ui/voice-chained-conversation';
import { ThreadSessionIdProvider } from '@/components/assistant-ui/thread-session-id';
import { AiMessageAvatar, UserMessageAvatar, useAiIdentityName, useUserIdentityName } from '@/components/assistant-ui/message-avatars';
import { lookupLineageParentName } from "@/components/panes/session-manage/session-lineage-name";
import { ApprovalCards } from '@/components/assistant-ui/approval-cards'
import { ApprovalStack } from '@/components/assistant-ui/approval-stack'
import { useHostT } from '@/i18n/host'
import { AskCards } from '@/components/assistant-ui/ask-cards'
import {
  useConversationWidthAxis,
  WidthHandle,
} from '@/components/assistant-ui/width-handle';
import { useHtmlMaximized } from '@/lib/use-maximized';
import {
  branchBridge,
  toBranchPickerView,
} from "@/components/assistant-ui/branch-store";
import {
  useConnectionBridge,
  useConnectionPhase,
} from "@/components/assistant-ui/connection-store";
import {
  classifyScrollState,
  getSavedThreadScroll,
  saveThreadScroll,
  threadScrollAnchorTargetTop,
  threadScrollBridge,
  threadScrollTargetTop,
  type ThreadScrollAnchor,
} from "@/components/assistant-ui/thread-scroll-store";
import { useErrorBridge } from "@/components/assistant-ui/error-bridge";
import { useUsageBridge } from "@/components/assistant-ui/usage-bridge";
import { invoke } from "@tauri-apps/api/core";
import { ReadAloud } from "@/components/assistant-ui/elements/read-aloud";
import {
  RegenerateMenu,
  type RegenerateOption,
} from "@/components/assistant-ui/elements/regenerate-menu";
import {
  checkpointBridge,
  formatCheckpointTime,
} from "@/components/assistant-ui/checkpoint-store";
import { QueuedMessagesPanel } from "@/components/assistant-ui/queued-messages";
import {
  modelCatalogStore,
  toModelOptions,
} from "@/components/assistant-ui/model-catalog-store";
import {
  SPEECH_RATES,
  ensureSpeechSupportLogged,
  getSpeechRate,
  segmentSpeechWords,
  setSpeechRate,
  speechProgressBridge,
  wordIndexAt,
} from "@/components/assistant-ui/speech-adapter";
import { EmptyState, EmptyStateGreeting } from "@/components/assistant-ui/elements/empty-state";
import { ErrorState } from "@/components/assistant-ui/elements/error-state";
import { ConnectionState } from "@/components/assistant-ui/elements/connection-state";
import { MessageActions, type Reaction } from "@/components/assistant-ui/elements/message-actions";
import { MessageBranches } from "@/components/assistant-ui/elements/message-branches";
import { MessageTiming, type TimingStat } from "@/components/assistant-ui/elements/message-timing";
import { StoppedRun } from "@/components/assistant-ui/elements/stopped-run";
import { PiToolUI } from "@/components/assistant-ui/tool-renderers.aui";
import { UserMessageAttachments } from "@/components/assistant-ui/elements/attachment.aui";
import { QuoteBlock } from "@/components/assistant-ui/elements/quote.aui";
import { UserDirectiveText } from "@/components/assistant-ui/directive-text-host";
import { File } from "@/components/file";
import { ThreadFollowupSuggestions } from "@/components/assistant-ui/elements/follow-up-suggestions.aui";
import { Image } from "@/components/image";
import { ThreadThinkingIndicator } from "@/components/assistant-ui/elements/thinking-indicator.aui";
import { TooltipIconButton } from "@/components/tooltip-icon-button";
import {
  AssistantWorkParts,
  type WorkGroupPart,
} from "@/components/assistant-ui/elements/work-parts.aui";
import { TurnNavigator } from "@/components/assistant-ui/elements/turn-navigator.aui";
import { SelectionToolbar } from "@/components/assistant-ui/elements/selection-toolbar.aui";
import { ConversationFind } from "@/components/assistant-ui/elements/conversation-find.aui";
import { TurnFileSummary } from "@/components/assistant-ui/elements/turn-file-summary";
import { TimelineMarkerRow, MarkerDivider, bucketMarkers, compactionRowView } from "@/components/assistant-ui/elements/timeline-marker";
import { useTimelineMarkers } from "@/components/assistant-ui/timeline-marker-store";
import {
  ensureFullTranscript,
  loadOlderTranscript,
  releaseTranscriptHistory,
  transcriptTailStore,
  useEngineAttaching,
} from "@/components/assistant-ui/transcript-paging";
import {
  isEmptyLayout,
  showHistorySkeleton,
  showWelcomeSuggestions,
} from "@/components/assistant-ui/thread-empty-layout";
import {
  groupMessagesIntoTurns,
  isLastContentAssistantOfTurn,
} from "@/components/assistant-ui/turn-units";
import {
  TranscriptAnchors,
  collectAnchorItems,
  findAnchorElement,
  type AnchorItem,
  type AnchorsSource,
} from "@/components/assistant-ui/transcript-anchors";
import {
  FIRST_PAINT_BUDGET,
  FULL_TRANSCRIPT_BUDGET,
  MIN_VISIBLE_TURNS,
  TOP_EDGE_PX,
  expandBudget,
  nextBackfillBudget,
  selectTranscriptWindow,
  type WindowMessageLike,
} from "@/components/assistant-ui/transcript-window";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  ActionBarMorePrimitive,
  ActionBarPrimitive,
  AuiIf,
  type AssistantState,
  BranchPickerPrimitive,
  ComposerPrimitive,
  ErrorPrimitive,
  MessagePrimitive,
  SuggestionPrimitive,
  ThreadPrimitive,
  unstable_useThreadMessageIds,
  useAui,
  useAuiState,
  type FileMessagePartComponent,
  type ImageMessagePartComponent,
  type TextMessagePartComponent,
  type ToolCallMessagePartComponent,
} from "@assistant-ui/react";
import {
  ArrowDownIcon,
  ArchiveIcon,
  AudioLinesIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  GitBranchIcon,
  HistoryIcon,
  MicIcon,
  PencilIcon,
  PhoneIcon,
  RefreshCwIcon,
  Volume2Icon,
} from "lucide-react";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  useMemo,
  type ComponentType,
  type FC,
  type PropsWithChildren,
} from "react"
import { useStore } from "zustand";
import { createPortal } from "react-dom";
import { appearanceStore } from "@/lib/appearance-prefs";

import { sessionCatalog } from "@/components/panes/session-manage/session-catalog";
import {
  botDisplayName,
  useBotsStore,
  type BotPreset,
} from "@/components/panes/hub/bots-store";
import { useActiveProfile } from "@/components/panes/session-manage/active-profile-bridge";

export type ThreadGroupPart = WorkGroupPart;

/**
 * Optional component overrides for the thread. `AssistantMessage` and
 * `Welcome` replace whole sections; the remaining slots override how the
 * assistant message renders tool calls and part groups. Tool UIs registered
 * by name (toolkit `render`, `useAssistantDataUI`) take precedence over
 * `ToolFallback`. When `TaskGroup` is set, tool calls that carry a nested
 * conversation and have no registered UI render through it instead of the
 * tool group; without it they render like any other tool call.
 */
export type ThreadComponents = {
  AssistantMessage?: ComponentType | undefined;
  Welcome?: ComponentType | undefined;
  ToolFallback?: ToolCallMessagePartComponent | undefined;
  ReasoningGroup?:
    | ComponentType<PropsWithChildren<{ group: WorkGroupPart }>>
    | undefined;
  TaskGroup?: ComponentType<{ group: WorkGroupPart }> | undefined;
};

// ── 分组路径（旧实现，2026-11-07 起由 work-parts.aui.tsx 承担）─────────
// 此前用 `groupPartByType` + 自建 groupBy（带 GROUPBY_MEMO_KEY 指纹）做
// 相邻合并；GroupedParts 的合并会被任何插入部件断组。
// 2026-11-15 定稿：ZCode 「连续摘要组」扫描在 `work-summary.ts`（跨族统计
// 组头 + 组内单行），渲染器在 `work-parts.aui.tsx` / `summary-group.aui.tsx`。

export type ThreadProps = {
  components?: ThreadComponents | undefined;
  autoFocus?: boolean | undefined;
  /** 会话分栏（v7.4）：跳过主会话管理 chrome（检查点/谱系/队列/成本/
   *  中断横幅——桥为主会话单例），消息/composer/思考指示照常。 */
  scoped?: boolean | undefined;
  /** 本 pane 的落盘会话 id。分栏 runtime 没有 threadListAdapter，
   *  `threadListItem.id` 恒为 DEFAULT_THREAD_ID——由 pane 显式传入，
   *  composer 的会话级能力（审批芯片 / composer.top 的 useComposerSession）
   *  才拿得到真 id。主 pane 不传，走 threadListItem 兜底。 */
  sessionId?: null | string | undefined;
};

const EMPTY_COMPONENTS: ThreadComponents = {};

const ThreadComponentsContext =
  createContext<ThreadComponents>(EMPTY_COMPONENTS);

// Startup exposes a loading placeholder thread; treat it as a new chat so
// the composer mounts centered. Loads after startup keep the docked layout.
const isNewChatView = (s: AssistantState) =>
  s.thread.messages.length === 0 &&
  (!s.thread.isLoading || s.threads.isLoading);

// A switched thread that is still fetching its history: skeleton, not welcome.
const isHistoryLoadingView = (s: AssistantState) =>
  s.thread.messages.length === 0 &&
  s.thread.isLoading &&
  !s.thread.isDisabled &&
  !s.threads.isLoading;

const ThreadHistorySkeleton: FC = () => (
  <div
    data-slot="aui_thread-history-skeleton"
    role="status"
    className="animate-in fade-in fill-mode-both flex flex-col gap-y-6 [animation-delay:150ms] [animation-duration:200ms]"
  >
    <span className="sr-only">Loading conversation</span>
    <Skeleton className="ml-auto h-9 w-2/5 rounded-xl motion-reduce:animate-none" />
    <div className="flex flex-col gap-y-2">
      <Skeleton className="h-4 w-11/12 motion-reduce:animate-none" />
      <Skeleton className="h-4 w-4/5 motion-reduce:animate-none" />
      <Skeleton className="h-4 w-3/5 motion-reduce:animate-none" />
    </div>
    <Skeleton className="ml-auto h-9 w-1/3 rounded-xl motion-reduce:animate-none" />
    <div className="flex flex-col gap-y-2">
      <Skeleton className="h-4 w-10/12 motion-reduce:animate-none" />
      <Skeleton className="h-4 w-2/3 motion-reduce:animate-none" />
    </div>
  </div>
);

// SSE 连接态横幅（L1 可见性，官方 connection-state 元素四相）：connecting
// （首连之前）不渲染——启动瞬间不误报（既有语义）；reconnecting 带 attempt
// 计数；dropped（浏览器放弃自动重连）提供手动 Reconnect。样式只用令牌
// （覆盖模板的 max-w-sm/rounded-2xl，铺满顶部条）。
const ConnectionBanner: FC = () => {
  const phase = useConnectionPhase();
  const { reconnectAttempts, requestReconnect } = useConnectionBridge();
  if (phase === "online" || phase === "connecting") return null;
  return (
    <ConnectionState
      data-slot="aui_connection-banner"
      phase={phase}
      attempt={phase === "reconnecting" ? reconnectAttempts : undefined}
      onRetry={phase === "dropped" ? requestReconnect : undefined}
      // paper 全局去描边后原"仅底边"形态不再成立——显式补底边发丝线
      // 保持全宽状态条的原有分隔观感（条是状态横幅非卡片，不走去描边）。
      className="w-full max-w-none rounded-none border-b border-border/60 shadow-none"
    />
  );
};

// ── runtime adapter state 通道（runtime.tsx state: {compaction, interrupted}）
// 的严格解析：形状不符整体丢弃 + console.error 可见（渲染选择非吞错）。
type TurnStateProjection = {
  compaction?: {
    phase?: unknown;
    reason?: unknown;
    tokensBefore?: unknown;
    tokensAfter?: unknown;
    aborted?: unknown;
    errorMessage?: unknown;
  } | null;
  interrupted?: unknown;
  providerRetry?: {
    attempt?: unknown;
    maxRetries?: unknown;
    delayMs?: unknown;
    error?: unknown;
    scheduledAt?: unknown;
  } | null;
};

const parseTurnState = (raw: unknown): TurnStateProjection | null => {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  return raw as TurnStateProjection;
};

// ── 提供方自动重试行（CUSTOM name=provider_retry，hermes
// assistant-message 的「Retrying at … — in Ns」同语义）─────────────────────
//
// 为什么必须有：引擎在上游 provider 瞬时失败（429/5xx）后会退避重试若干次，
// 此前这个事件被完全忽略，用户只看到“卡住很久 → 突然报错停下”
// （2026-11-27 用户：“模型出问题了，不显示自动重连”）。
//
// 显示位置 = 对话流内（与压缩行同壳体）：它是“本轮正在发生的事”，不是全局
// 错误；放到输入框上方会被误认为输入区状态。重试成功后该行自然消失。
const LiveRetryRow: FC = () => {
  const t = useHostT()
  const raw = useAuiState((s) => s.thread.state);
  const st = parseTurnState(raw);
  const r = st?.providerRetry;
  const attempt = typeof r?.attempt === "number" ? r.attempt : null;
  const maxRetries = typeof r?.maxRetries === "number" ? r.maxRetries : null;
  const delayMs = typeof r?.delayMs === "number" ? r.delayMs : null;
  const scheduledAt = typeof r?.scheduledAt === "number" ? r.scheduledAt : null;
  const [now, setNow] = useState(() => Date.now());

  // 倒计时每秒刷新（只在有重试时挂 timer）。
  useEffect(() => {
    if (attempt === null || scheduledAt === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [attempt, scheduledAt]);

  if (attempt === null || maxRetries === null || delayMs === null) {
    if (r) console.error("[aui] providerRetry 投影形状非法——重试行不渲染", r);
    return null;
  }

  const remaining = scheduledAt === null ? delayMs : Math.max(0, scheduledAt + delayMs - now);
  const seconds = Math.ceil(remaining / 1000);
  const detail = typeof r?.error === "string" && r.error.length > 0 ? r.error : undefined;

  return (
    <div data-slot="aui_retry-row">
      <MarkerDivider
        kind="retry"
        label={`${t('模型请求失败，')}${seconds}${t('s 后自动重试（第')} ${attempt}/${maxRetries}${t(' 次）')}`}
        icon={<RefreshCwIcon aria-hidden className="size-[var(--size-icon-sm)] shrink-0" />}
        running
        {...(detail === undefined ? {} : { detail })}
      />
    </div>
  );
};

// 上下文压缩行（ZCode `ConversationTimelineMarkerDivider` 的 compact 形态）：
// CUSTOM name=compaction 经轮次机归约进 context.compaction → adapter state
// 到达。2026-11-15 从顶部的 guardrail 横幅改成对话内的分隔线行（与历史
// compaction marker 同一壳体）：running 隐藏图标 + 文案流光；失败红字、
// 中断琥珀色；标题后缀 `tokensBefore → tokensAfter`。
const LiveCompactionRow: FC<{ hasTailCompactMarker: boolean }> = ({
  hasTailCompactMarker,
}) => {
  const raw = useAuiState((s) => s.thread.state);
  const st = parseTurnState(raw);
  const c = st?.compaction;
  if (
    !c ||
    (c.phase !== "start" && c.phase !== "end")
  ) {
    if (c) console.error("[aui] compaction 投影形状非法——分隔线不渲染", c);
    return null;
  }
  // 完成后历史 marker 已是真源（同壳同文案），实时快照不再重复一条；
  // 运行中（start）仍必须显示，旧 marker 不能盖住新的压缩进度。
  if (hasTailCompactMarker && c.phase === "end") return null;
  const view = compactionRowView({
    phase: c.phase,
    ...(typeof c.reason === "string" ? { reason: c.reason } : {}),
    ...(typeof c.tokensBefore === "number" ? { tokensBefore: c.tokensBefore } : {}),
    ...(typeof c.tokensAfter === "number" ? { tokensAfter: c.tokensAfter } : {}),
    ...(typeof c.aborted === "boolean" ? { aborted: c.aborted } : {}),
    ...(typeof c.errorMessage === "string" ? { errorMessage: c.errorMessage } : {}),
  });
  return (
    <div data-slot="aui_compaction-row">
      <MarkerDivider
        kind="compact"
        label={view.label}
        icon={<ArchiveIcon aria-hidden className="size-[var(--size-icon-sm)] shrink-0" />}
        running={view.running}
        tone={view.tone}
        {...(view.detail === undefined ? {} : { detail: view.detail })}
      />
    </div>
  );
};

// ── 会话线谱系条（会话级 fork 语义，唯一挂点=消息区顶部）────────────
// 数据 = branch store 的 lineage 投影（pi_get_session_lineage，真相在 pi）。
// 挂载 + refreshSeq 信号时拉取（runtime 的 onReload/onEdit/fork/switch/
// 会话切换/run 收尾成功后 requestRefresh）。
// 当前会话是 fork 子会话（branchedFrom 非空）时显示：谱系来源 + 回到父
// 会话。**只做会话级**——消息级变体（retry 在同一文件内长出的兄弟分支）
// 走助手消息 footer 的 MessageVariantPicker，两种语义不共用一个件。
const SessionLineBar: FC = () => {
  const lineage = useStore(branchBridge, (s) => s.lineage);
  const refreshSeq = useStore(branchBridge, (s) => s.refreshSeq);
  useEffect(() => {
    void branchBridge.getState().refresh();
  }, [refreshSeq]);
  const parent = lineage?.branchedFrom ?? null;
  // 父会话名反查（任务 3）：lineage 只暴露 jsonl 路径（pi_get_session_
  // lineage 裸 Option<String>），显示名 = pi_list_sessions 按 path 匹配
  // name（hermes 分支行名称语义：branchStem「└─ 」挂在父会话**显示名**
  // 下，session-branch-tree.ts:97-106——文件名不是面向用户的名字）。
  // lazy 查一次（模块级缓存防重复 IPC）；无匹配 → 回退文件名尾段
  // （lookupLineageParentName 返回 null，任务定稿）。
  const [parentName, setParentName] = useState<string | null>(null);
  useEffect(() => {
    if (!parent) {
      setParentName(null);
      return;
    }
    let alive = true;
    void lookupLineageParentName(parent).then((name) => {
      if (alive) setParentName(name);
    });
    return () => {
      alive = false;
    };
  }, [parent]);
  if (!parent) return null;
  const parentTail = parent.split(/[\\/]/).pop() || parent;
  const displayName = parentName ?? parentTail;
  return (
    <div
      data-slot="aui-session-line-bar"
      // 去描边（用户 2026-10-14 全局去描边：卡片不留描边线）——bg-muted/40 底色承担层次
      className="mb-2 flex w-full items-center gap-2 rounded-(--composer-radius) bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground"
    >
      <GitBranchIcon className="size-[var(--size-icon-md)] shrink-0" />
      <span className="min-w-0 truncate">会话分支 · 分叉自「{displayName}」</span>
      <button
        type="button"
        onClick={() => branchBridge.getState().requestOpenParent(parent)}
        className="ms-auto shrink-0 rounded-md px-2 py-0.5 hover:bg-accent hover:text-accent-foreground"
      >
        回到父会话
      </button>
    </div>
  );
};

// 中断态横幅（官方 stopped-run 元素）：pi_interrupt 成功后 run 收尾、且无
// 错误时展示（RUN_ERROR 路径由错误条负责，二者不叠显）。words = 最后一条
// assistant 段已收到的文本。挂载点在 ViewportFooter（thread 级，无 message
// scope）——只允许读 s.thread.*。
const StoppedRunRow: FC = () => {
  const t = useHostT()
  const aui = useAui();
  const interrupted =
    useAuiState((s) => parseTurnState(s.thread.state)?.interrupted) === true;
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const error = useErrorBridge().error;
  const lastAssistantText = useAuiState((s) => {
    const msgs = s.thread.messages;
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (m.role === "assistant") {
        if (typeof m.content === "string") return m.content;
        return m.content
          .filter((p): p is { type: "text"; text: string } => p.type === "text")
          .map((p) => p.text)
          .join("");
      }
    }
    return null;
  });
  // 本地放弃标记：Discard 只收起本次横幅（UI 态——轮次真相里的
  // interrupted 标记由下一个 run 的 RUN_STARTED 归约清除）。
  // **2026-11-28 审查 P1**：标记必须在 interrupted 清掉后复位，否则第一次
  // Discard 之后永不再显示（下一个中断轮到 dismissed 仍是 true）。
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (!interrupted) setDismissed(false);
  }, [interrupted]);
  // 尾行角色走 useAuiState（非 getState）——渲染期读快照要订阅才有重渲
  const lastRole = useAuiState((s) => s.thread.messages.at(-1)?.role);
  if (!interrupted || isRunning || dismissed || error) return null;
  // 中断的是最后一个 run 段（最后一条消息是 assistant）才展示——若用户
  // 中断后又发了新消息，横幅已无意义
  if (lastRole !== "assistant") return null;

  const onContinue = () => {
    // 继续 = 重新生成最后一条 assistant（message.reload → startRun →
    // runtime onReload → pi_retry_edit + POST），新 run 的 RUN_STARTED
    // 归约清 interrupted 标记，横幅随之消失
    const msgs = aui.thread.getState().messages;
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== "assistant") {
      console.error("[aui] 继续运行：最后一条消息不是 assistant 段——无法 reload");
      return;
    }
    aui.thread.message({ index: last.index }).reload();
  };

  return (
    <StoppedRun
      data-slot="aui_stopped-run-banner"
      // 模板按空格 join words——中文整段作为单个词传入，不切分
      words={lastAssistantText ? [lastAssistantText] : []}
      reason={t('已停止')}
      onContinue={onContinue}
      onDiscard={() => setDismissed(true)}
      className="w-full max-w-none pt-1"
    />
  );
};

// RUN_ERROR 用户可见面（§0.3 错误即错误）：官方 error-state 元素替换原
// 手写条。轮次机 error 经 error-bridge 到达；下一个 run 的 RUN_STARTED
// 归约清 error 后自动消失。onRetry = 重刷最后一条 assistant（与 Reload
// 同一机制：message.reload → startRun → onReload）。
//
// **挂点**（2026-11-27 用户：「错误信息是否应该显示在那轮对话的地方，参考
// hermes」）：不再挂 footer，而是挂在对话流末尾。
const RunErrorRow: FC = () => {
  const t = useHostT()
  const { error, retryable } = useErrorBridge();
  const aui = useAui();
  const isRunning = useAuiState((s) => s.thread.isRunning);
  // 最后一条 user 消息的 aui id（重试的父锚）。RUN_ERROR 会裁掉空的 assistant
  // 段——此刻尾行就是 user，重试必须以它为父重发（startRun），不能再要求
  // 「尾行是 assistant」。
  const lastUserId = useAuiState((s) => {
    const msgs = s.thread.messages;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i]!.role === "user") return msgs[i]!.id;
    }
    return null;
  });
  // 自动重试倒计时（对照 hermes assistant-message 的 scheduled-retry）：
  // 用户 2026-11-27：「任务执行过程中卡住或者出现问题没法感知自己重试或者
  // 停掉正在进行的任务」。可重试错误自动排一次退避重试，且**倒计时可见、
  // 可取消**（不做静默重试）。fireAt=null 表示没排。
  const [fireAt, setFireAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // 「过期」= 不该再自动重试：运行中、或找不到可重发的 user 锚
  const stale = isRunning || lastUserId === null;

  const reload = useCallback(() => {
    const msgs = aui.thread.getState().messages;
    const last = msgs[msgs.length - 1];
    if (last && last.role === "assistant") {
      aui.thread.message({ index: last.index }).reload();
      return;
    }
    // 尾行是 user（RUN_ERROR 裁掉了空 assistant 段）= 用户实报"什么都没回也
    // 没有错误提示"的那条路径：以该 user 为父重发（→ onReload → pi_retry_edit
    // → POST）。
    const userId = lastUserId;
    if (!userId) {
      console.error("[aui] 错误重试：没有可重发的 user 消息——忽略");
      return;
    }
    aui.thread.startRun({ parentId: userId });
  }, [aui, lastUserId]);

  // 可重试错误到达时排一次 5s 后的自动重试（用户可随时取消）。
  useEffect(() => {
    if (!error || !retryable || stale) {
      setFireAt(null);
      return;
    }
    setFireAt(Date.now() + 5000);
    // **2026-11-28 审查 P1**：stale 必须在 deps 里——旧实现只在 error 变化时
    // 重排，运行中排下的 fireAt 在 stale 变 false 后会立刻到期（倒计时卡在 0s
    // 或直接触发一次不该发生的重试）。
  }, [error, retryable, stale]);

  useEffect(() => {
    if (fireAt === null || stale) return;
    const timer = window.setTimeout(() => {
      setFireAt(null);
      reload();
    }, Math.max(0, fireAt - Date.now()));
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(tick);
    };
  }, [fireAt, stale, reload]);

  if (!error) return null;
  // **2026-11-28 审查 P0（本轮引入的回归）**：旧判据 `lastRole !== 'assistant'`
  // 与本轮新增的「RUN_ERROR 裁空 assistant 段」互斥——裁完之后尾行必然是
  // user，错误卡被整块藏掉（正是这次裁剪要服务的场景）。现在只按「运行中」
  // 让位：error 在下一个 RUN_STARTED 归约时清空，所以它天然只属于最新一轮。
  if (isRunning) return null;

  const secondsLeft =
    fireAt === null ? null : Math.max(0, Math.ceil((fireAt - now) / 1000));

  return (
    <div data-slot="aui_run-error-row" className="flex flex-col gap-1">
      <ErrorState
        data-slot="aui_run-error-bar"
        title={retryable ? t('运行出错') : t('会话打开失败')}
        detail={error}
        retrying={false}
        onRetry={retryable && lastUserId !== null ? reload : undefined}
        className="mt-1 w-full max-w-none"
      />
      {secondsLeft !== null && (
        <div
          data-slot="aui_run-error-autoretry"
          className="text-muted-foreground flex items-center gap-2 px-1 text-xs"
        >
          <span>{secondsLeft}s 后自动重试</span>
          <button
            type="button"
            className="underline underline-offset-2 hover:text-foreground"
            onClick={() => setFireAt(null)}
          >
            取消
          </button>
        </div>
      )}
    </div>
  );
};

// ── 排队消息面板（输入框上方）──────────────────────────────────────────
// 2026-11-28 重做（用户："应该在输入框上面显示排队的话啊，然后点击发送能
// 直接发送，而且还能退回来修改啊，仔细看看这部分 hermes 和 zcode 是怎么做
// 的"）：旧的官方 message-queue 元素在 `!isRunning` 时直接 return null（收尾
// 窗口里队列在界面上完全消失），且没有「立即发送 / 退回编辑」入口。
// 现由 `QueuedMessagesPanel`（hermes QueuePanel + ZCode ConversationQueuePanel
// 的宿主形态，含 立即发送/引导/编辑/移除 四个行内动作）替代；队列非空即渲染。
// 「立即发送」= runtime 的 sendQueuedNow（提队首 + 中断 + drain），不再是
// "不做双入口"的旧口径——hermes/ZCode 两个参照都有这个入口。

// ── 运行成本组件已删除（2026-11-15 用户要求）────────────────────────────
// 原 CostMeterWired（cost-meter 元素：run 成本 + 会话累计）在 composer
// 上方常驻一行，因为 rpi 的 usage.cost 恒有值（未配价目恒 0）而一直显示
// "$0.0000 this run / $0.0000 session"。用户判定为噪音，整体移除。
// cost-bridge（runtime 的入账面）保留不动——将来要恢复成本展示或接入
// 价目配置时数据面还在。

// ── 检查点（pi checkpoint/rewind 命令面，对话历史编辑）─────────────────
// 轻量弹出面板（消息区顶部工具位，SessionLineBar 旁）：列出当前会话
// checkpoints（pi_list_checkpoints：name/entryId/时间/消息数）、「打检查
// 点」（pi_mark_checkpoint，label 留空 = pi 默认 "checkpoint"）、「回到
// 此点」（pi_rewind——请求经 checkpoint-store 通道到 runtime 执行器：
// 守卫 interrupt + 重水合）。回退语义（pi_rewind = apply_rewind_to_active）：
// 活动上下文截断到该检查点，其后对话折叠为一条摘要——面板底部红字警示，
// 诚实不悄悄删历史（会话树保留，可再次回退）。
const CheckpointBar: FC = () => {
  const hasMessages = useAuiState((s) => s.thread.messages.length > 0);
  const checkpoints = useStore(checkpointBridge, (s) => s.checkpoints);
  const currentId = useStore(checkpointBridge, (s) => s.currentId);
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const markingRef = useRef(false);
  useEffect(() => {
    // 每次展开拉新鲜清单（跨会话切换后不残留上一会话的投影）
    if (open) void checkpointBridge.getState().refresh();
  }, [open]);
  if (!hasMessages) return null;

  const onMark = async () => {
    if (markingRef.current) return;
    markingRef.current = true;
    try {
      const trimmed = label.trim();
      // label 空/缺省 = pi 默认 "checkpoint"（上游语义，非兜底）
      await invoke("pi_mark_checkpoint", { label: trimmed || undefined });
      setLabel("");
      await checkpointBridge.getState().refresh();
    } catch (e) {
      // 无活动会话 / 持久化失败：错误可见，面板保持现状
      console.error("[pi] 打检查点失败", e);
    } finally {
      markingRef.current = false;
    }
  };

  return (
    <div
      data-slot="aui-checkpoint-bar"
      className="relative mb-2 flex w-full items-center"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
      >
        <HistoryIcon className="size-[var(--size-icon-md)]" aria-hidden />
        检查点
        {checkpoints.length > 0 && (
          <span className="font-mono text-[10px] tabular-nums">
            {checkpoints.length}
          </span>
        )}
      </button>
      {open && (
        <>
          {/* 点击面板外关闭（透明垫层，面板 z-50 之上） */}
          <div
            aria-hidden
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div
            data-slot="aui-checkpoint-panel"
            // 去描边（用户 2026-10-14 全局去描边：浮层不留描边线）——层次由 shadow-lg 承担
            className="bg-popover text-popover-foreground absolute top-full left-0 z-50 mt-1 flex w-80 flex-col gap-2 rounded-xl p-3 shadow-lg"
          >
            <p className="text-muted-foreground px-1 text-xs">
              标记当前进度点，之后可回到此处。
            </p>
            <div className="flex items-center gap-1.5">
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void onMark();
                }}
                placeholder="检查点名称（可留空）"
                className="border-border/60 h-7 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-xs outline-none focus:border-foreground/30"
              />
              <button
                type="button"
                onClick={() => void onMark()}
                className="shrink-0 rounded-md px-2 py-1 text-xs transition-colors hover:bg-accent"
              >
                打检查点
              </button>
            </div>
            <div className="flex flex-col">
              {checkpoints.length === 0 && (
                <p className="text-muted-foreground px-1 py-2 text-xs">
                  当前会话还没有检查点。
                </p>
              )}
              {checkpoints.map((cp) => {
                const current = cp.name === currentId;
                return (
                  <div
                    key={`${cp.entryId ?? "no-entry"}-${cp.name}-${cp.atMs}`}
                    className="group flex items-center gap-2 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-accent/50"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        current ? "bg-blue-500" : "bg-foreground/25",
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate text-xs">
                      {cp.name}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/70">
                      {formatCheckpointTime(cp.atMs)} · {cp.messageCount} 条消息
                    </span>
                    {current ? (
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        当前
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          checkpointBridge.getState().requestRewind(cp.name);
                        }}
                        className="text-destructive hover:bg-destructive/10 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors"
                      >
                        回到此点
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {/* 未用官方 checkpoint-history 元素：它把第三行硬编码成
                "{files} files"，而 pi 无文件数概念（只有 messageCount）——
                塞进去会把"3 条消息"显示成"3 files"（撒谎）。保留本行渲染。 */}
            <p className="text-destructive/90 px-1 text-[11px] leading-relaxed">
              回到此点会截断其后的上下文：该点之后的对话将折叠为一条摘要，不再逐条显示（会话树保留）。
            </p>
          </div>
        </>
      )}
    </div>
  );
};

// ── 工具渲染分流 ─────────────────────────────────────────────────────
// 工具部件的分流与摘要行渲染搬到 `tool-renderers.aui.tsx`（ZCode
// `ToolCallBlocks/resolveRenderer.ts` + `renderers/*.tsx` 的宿主口径，
// 2026-11-15）：摘要行（图标/类别词/参数 chip/状态/耗时/diff 计数）
// + 按需展开正文（命令/输出/参数/结果/diff/搜索卡），失败红显不换卡。
// `PiToolUI` 仍是 `ToolFallback` 槽位的默认值（注册工具 UI 优先）。

// ── message-timing（官方元素）：run 级 usage 展示。轮次机只归并 run 级
// 快照（RUN_FINISHED.usage，替换语义——不按消息归并），因此只在最后一条
// assistant 上显示（旧消息显示过期快照会误导）；流式中蓝字。
// ── 会话维护条已并入输入框「+」菜单（2026-12-03 用户："把压缩上下文也从
// 输入框上面放到 + 号里面"）。

const RunTiming: FC = () => {  const role = useAuiState((s) => s.message.role);
  const isLast = useAuiState((s) => s.message.isLast);
  const streaming = useAuiState((s) => s.thread.isRunning);
  const { usage } = useUsageBridge();
  if (role !== "assistant" || !isLast || !usage) return null;
  const stats: TimingStat[] = [];
  if (usage.inputTokens !== undefined)
    stats.push({ label: "输入", value: `${usage.inputTokens} tok` });
  if (usage.outputTokens !== undefined)
    stats.push({ label: "输出", value: `${usage.outputTokens} tok` });
  if (usage.totalTokens !== undefined)
    stats.push({ label: "总计", value: `${usage.totalTokens} tok` });
  // 费用行已按用户要求删除（2026-11-15）：rpi 的 usage.cost 恒有值（0 也报
  // 0），成本来自 models.json 的 per-model 价目；没配价目的端点恒显示
  // "$0.0000"，用户判定为噪音。需要成本时在 models.json 配 cost 后在
  // 设置 → 使用统计 查看（usage-settings 的聚合面仍保留成本字段）。
  if (stats.length === 0) return null;
  return <MessageTiming stats={stats} streaming={streaming} className="ms-2 mt-1" />;
};

// ── day-separator（官方模板行提取）：消息列表按 createdAt 日期插入分隔。
// 模板 DaySeparator 是自带迷你消息列表的整块演示组件，无法嵌进真实消息
// 循环——这里提取其日期分隔行（发丝线 + mono 日期）按消息间隙挂载，数据
// 即模板的 DatedMessage{day,time}。无 createdAt 的消息跳过。
const DAY_FMT = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "long",
  day: "numeric",
});
const TIME_FMT = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const dayLabel = (d: Date): string => DAY_FMT.format(d);
const timeLabel = (d: Date): string => TIME_FMT.format(d);

const DaySeparatorRow: FC<{ day: string; time: string }> = ({ day, time }) => (
  <div data-slot="day-separator" className="flex items-center gap-2.5 py-1">
    <span className="bg-foreground/[0.08] h-px flex-1" />
    <span className="font-mono text-[11px] tracking-tight text-foreground/30">
      {day}
      <span className="ms-2 tabular-nums">{time}</span>
    </span>
    <span className="bg-foreground/[0.08] h-px flex-1" />
  </div>
);

const MessageWithDaySeparator: FC = memo(function MessageWithDaySeparator() {
  const day = useAuiState((s) =>
    s.message.createdAt ? dayLabel(s.message.createdAt) : null,
  );
  const time = useAuiState((s) =>
    s.message.createdAt ? timeLabel(s.message.createdAt) : null,
  );
  // 前一条消息的日期（无 createdAt 视为无日期——不触发分隔）
  const prevDay = useAuiState((s) => {
    const prev = s.thread.messages[s.message.index - 1];
    return prev?.createdAt ? dayLabel(prev.createdAt) : null;
  });
  const showSeparator = day !== null && day !== prevDay;
  return (
    <>
      {showSeparator && day && time && <DaySeparatorRow day={day} time={time} />}
      <ThreadMessage />
    </>
  );
});

/**
 * 轮容器列表（ZCode `ConversationTurnRenderUnit` 的宿主投影，2026-11-02）。
 *
 * 替换原来的扁平 `<ThreadPrimitive.Messages>`：消息仍逐条渲染（
 * `Unstable_MessageById` 按 id 挂载，跨重排/插入保持同一节点），但外面多
 * 了一层**轮**——一条 user 消息 + 其后的 assistant 工作。分组规则是纯函数
 * （`turn-units.ts`，11 条单测）。
 *
 * ## 为什么需要这层
 *
 * 轮级能力全部以"这一轮从哪到哪"为前提：轮级操作条（一轮一条，已接）、
 * 轮尾文件变更汇总、轮导航器、轮尾 boundary marker。扁平列表做不出来。
 *
 * ## 不重渲染的取法
 *
 * `unstable_useThreadMessageIds` 返回的数组在**只有内容变化**时引用不变
 * （官方注释明说，正是为虚拟列表准备的）。轮结构只需要 id 序列 + role
 * 序列，所以 role 也压成一个字符串签名（`u`/`a` 串）——流式每帧 store 都
 * 会通知，但签名不变 → `Object.is` 命中 → 不重渲染、不重算分组。
 *
 * ## 间距保持宿主既有节奏
 *
 * 轮与轮之间、消息与消息之间都是 `gap-y-6`（宿主定稿；ZCode 的
 * pt-14+pb-5 是有意差异，见 AGENTS.md「确认为有意差异」表）。加这层**不改
 * 视觉**，只加结构。
 */
/** 引擎装配提示（peek-first 秒开的可见面）：尾部已画但 `pi_open_session`
 *  还在后台 replay——composer 上方如实一行「正在准备会话」，发送会等它
 *  就绪（prompt 持锁，不打在旧会话上）。 */
const EngineAttachHint: FC = () => {
  const t = useHostT()
  const attaching = useEngineAttaching();
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const empty = useAuiState((s) => s.thread.messages.length === 0);
  const [visible, setVisible] = useState(false);
  // 预览通常几十毫秒就把内容画出来了；立即显示会让「正在准备会话」在首帧
  // 闪一下再消失（还带一行高度变化）。延迟 300ms：慢 open 才出现，快预览
  // 完全不闪。
  useEffect(() => {
    if (!attaching || isRunning || !empty) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), 300);
    return () => window.clearTimeout(timer);
  }, [attaching, isRunning, empty]);
  if (!visible) return null;
  return (
    <div
      data-slot="aui_engine-attach-hint"
      className="text-muted-foreground px-2 py-1 text-xs"
    >
      {t('正在准备会话（引擎载入中）…')}
    </div>
  );
};

const MessageTurnList: FC = () => {
  const ids = unstable_useThreadMessageIds();
  const roleSig = useAuiState((s) =>
    s.thread.messages.map((m) => (m.role === "user" ? "u" : "a")).join(""),
  );
  const aui = useAui();
  const turns = useMemo(
    () =>
      groupMessagesIntoTurns(
        ids.map((id, i) => ({
          id,
          role: roleSig[i] === "u" ? "user" : "assistant",
        })),
      ),
    [ids, roleSig],
  );
  // 锚点同源数据：消息对象引用（页副本判定）与窗口预算共用一份映射。
  const messageById = useMemo(
    () =>
      new Map<string, WindowMessageLike>(
        (aui.thread.getState().messages as readonly (WindowMessageLike & { id: string })[]).map(
          (m) => [m.id, m],
        ),
      ),
    [aui, ids, roleSig],
  );
  const messageByIdRef = useRef(messageById);
  messageByIdRef.current = messageById;
  // 滚动锚（scroll_anchors.rs 移植）：保存“上次绘制后”的锚与列表位置。
  const anchorsRef = useRef<TranscriptAnchors | null>(null);
  const anchorDataRef = useRef<{ keys: string[]; objects: Map<string, unknown> }>({
    keys: [],
    objects: new Map(),
  });
  /** 工作段点开/收起：锚**段后第一条**（Robrix `through_toggle` 的
   *  “summary 滚出视口就钉 range.end”规则）。段本身向下长高时锚段顶会
   *  钉住一个不动的顶，阅读位照样跳。 */
  const toggleAnchorRef = useRef<{ key: string; offset: number } | null>(null);
  // ── 转录渲染窗口（hermes transcript-window 移植，2026-11-19）───────────
  // 切会话先挂尾部小预算，随后自动补齐到已加载全部（见下方 effect）。
  // 只裁剪**渲染**，不动 store 与 scrollTop（滚动记忆单一所有者不受扰）。
  //
  // 会话身份用 transcriptTailStore.sessionId（真正的会话归属），**不用
  // 首条消息 id**：后者在空会话/单消息会话里会与别的会话撞值，也会因
  // 上滚补页前插而变——那时会把“消息变多”误判成“换了会话”，把用户刚
  // 滚到的位置重置回尾部（2026-11-27 查会话内容“丢失”时发现的次生缺陷）。
  const sessionIdForWindow = useStore(transcriptTailStore, (s) => s.sessionId);
  const threadKey = sessionIdForWindow ?? "empty";
  const [renderBudget, setRenderBudget] = useState(FIRST_PAINT_BUDGET);
  const renderBudgetRef = useRef(renderBudget);
  renderBudgetRef.current = renderBudget;
  /** 渐进展开目标（null = 不展开）：显式动作（补页成功/显示更早）设定后，
   *  rAF 每帧 +48（1-2 轮）走到目标——切换本身不设目标。 */
  const [expandTarget, setExpandTarget] = useState<number | null>(null);
  const prevThreadKeyRef = useRef(threadKey);
  if (prevThreadKeyRef.current !== threadKey) {
    prevThreadKeyRef.current = threadKey;
    setRenderBudget(FIRST_PAINT_BUDGET);
    setExpandTarget(null);
    // 换会话：旧会话的锚/对象引用对新 key 序没有意义（同键碰撞会误 pin），
    // 清空让下一次提交重新捕获；恢复窗口由 thread-scroll 的请求负责。
    anchorsRef.current = null;
    anchorDataRef.current = { keys: [], objects: new Map() };
  }
  // **补齐策略**（2026-11-27 修正）：
  //
  // 旧实现“不再自动补齐到整页”（2026-11-21 为了流畅）——但代价是切会话
  // 后只挂 尾部 20 权重（约 1-2 轮），其余全部**不渲染**。用户看到的就是
  // “对话突然中断 / 内容丢失，切换一次出来一点”（实报）。渲染裁剪在用户
  // 眼里和丢数据一样。
  //
  // 现在：首帧仍然只挂小预算（保留切换即时手感的初衷），但**紧接着自动
  // 补齐到已加载全部**，每帧 +48（1-2 轮），单帧开销与原来的上滚展开完全
  // 一致。这不会回到“等全部显示并不流畅”：
  //   · 首帧照旧先出尾部，用户立刻能看到内容；
  //   · 补齐是逐帧进行的，不阻塞交互；
  //   · 补齐把**所有已加载消息**都画出来，不再留下看不见的尾部窗口。
  useEffect(() => {
    // expandTarget 为 null 时也补齐（目标 = 已加载全部）——只要还有消息
    // 没进窗口，就继续加。
    const total = turns.length;
    if (renderBudget >= FULL_TRANSCRIPT_BUDGET) return;
    // 已加载的轮很少时直接一次到位（避免无意义的逐帧调度）。
    if (total <= MIN_VISIBLE_TURNS) {
      setRenderBudget(FULL_TRANSCRIPT_BUDGET);
      return;
    }
    const frame = requestAnimationFrame(() => {
      setRenderBudget((current) =>
        Math.min(
          expandTarget ?? FULL_TRANSCRIPT_BUDGET,
          nextBackfillBudget(current),
        ),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [renderBudget, expandTarget, turns.length]);
  const window_ = useMemo(
    () => selectTranscriptWindow(turns, messageById, renderBudget),
    [turns, messageById, renderBudget],
  );
  const windowStartRef = useRef(window_.startTurn);
  windowStartRef.current = window_.startTurn;
  // 已加载历史后面还有更老的一页（tail 水合），「显示更早」走后端补页，
  // 而不是只展开渲染预算。
  const hasOlderHistory = useStore(transcriptTailStore, (s) => s.hasMore);
  const showEarlier = useCallback(() => {
    if (transcriptTailStore.getState().hasMore) {
      void loadOlderTranscript().then((ok) => {
        // 补页成功：渐进展开新页（rAF 每帧 1-2 轮走到 +600 目标）
        if (ok) {
          setExpandTarget((prev) =>
            Math.max(prev ?? 0, renderBudgetRef.current + 600),
          );
        }
      });
      return;
    }
    setRenderBudget(expandBudget);
  }, []);
  // 滚到顶再往上滚 = 用户要看更早（hermes shouldAutoShowEarlier 的宿主版：
  // 轮仍在 / 尚未补齐时不触发）。监听挂在本列表的布局透明包装上，用
  // closest 找自己的视口——分栏里每个 Thread 各管各的窗口。
  const listRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = listRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      // 向下滚 = 离开顶部：按保留窗口释放最老的历史页（内存封顶）
      if (event.deltaY > 0) {
        releaseTranscriptHistory();
        return;
      }
      if (event.deltaY >= 0) return;
      const viewport = node.closest('[data-slot="aui_thread-viewport"]');
      if (!viewport || viewport.scrollTop > TOP_EDGE_PX) return;
      if (transcriptTailStore.getState().hasMore) {
        void loadOlderTranscript().then((ok) => {
          if (ok) {
            setExpandTarget((prev) =>
              Math.max(prev ?? 0, renderBudgetRef.current + 600),
            );
          }
        });
        return;
      }
      if (windowStartRef.current <= 0) return;
      // 上滚渐进展开：每格 1-2 个普通轮（连续滚动 = 连续渐进加载）
      setRenderBudget(nextBackfillBudget);
    };
    node.addEventListener('wheel', onWheel, { passive: true });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  // ── 滚动锚主线（scroll_anchors.rs：capture → refind → pin）────────────
  // 锚条目 = 消息根 + 消息内工作段（见 transcript-anchors 头注）。每次提交
  // 前锚已由上一条提交的 layout effect + scroll 跟随维护在 ref 里；提交后
  // 用新 key 序 refind，pin 回原屏幕位置。窗口裁剪与 PREPEND 一样按“上方
  // 条目变了”处理。
  const anchorSource = (
    viewport: HTMLElement,
    items: readonly AnchorItem[],
  ): AnchorsSource => ({
    items: () => items,
    scrollTop: () => viewport.scrollTop,
    viewportRect: () => viewport.getBoundingClientRect(),
  });
  /** 旧/新 key 是否同一个消息对象（工作段无对象，一律算同一）。 */
  const sameAnchorObject = (oldKey: string, newKey: string): boolean => {
    if (oldKey.startsWith("s:") || newKey.startsWith("s:")) return true;
    const oldId = oldKey.replace(/^m:/, "").replace(/^orphan:/, "");
    const newId = newKey.replace(/^m:/, "").replace(/^orphan:/, "");
    const oldObj = anchorDataRef.current.objects.get(oldKey);
    return oldObj !== undefined && oldObj === messageByIdRef.current.get(newId);
  };
  /**
   * 把锚钉回原屏幕位置（capture/refind/pin 的“pin”段）。keys 不变时
   * （本地展开/收起、图片加载）就是纯高度补偿。
   */
  const pinToAnchors = (
    viewport: HTMLElement,
    items: readonly AnchorItem[],
    addedAtFront: boolean,
  ): void => {
    const byKey = new Map(items.map((item) => [item.key, item]));
    const newKeys = items.map((item) => item.key);
    const source = anchorSource(viewport, items);
    const prev = anchorDataRef.current.keys;
    let anchors = anchorsRef.current;
    if (prev.length > 0 && anchors) {
      // **先吃掉上次提交以来的滚动**（Robrix 的 take → follow_list）。滚动
      // 事件到 rAF 之间的同步 render 会让 rAF 晚于本 layout effect；不先跟
      // 一遍就会拿过时偏移把用户刚滚走的视口 pin 回去（表现为滚不动）。
      anchors = anchors.followList(source, prev);
      anchors.refind(prev, newKeys, addedAtFront, (oldIndex, newIndex) => {
        const oldKey = prev[oldIndex];
        const newKey = newKeys[newIndex];
        if (oldKey === undefined || newKey === undefined) return false;
        return sameAnchorObject(oldKey, newKey);
      });
      const layoutAt = (key: string): string => byKey.get(key)?.layout ?? "";
      const pinned = anchors.pin(newKeys, layoutAt);
      if (pinned) {
        const [index, offset] = pinned;
        const el = byKey.get(newKeys[index] ?? "")?.el;
        if (el) {
          const target = TranscriptAnchors.targetScrollTop(
            [index, offset],
            el,
            source.viewportRect(),
            source.scrollTop(),
            Math.max(0, viewport.scrollHeight - viewport.clientHeight),
          );
          if (Math.abs(viewport.scrollTop - target) > 1) {
            viewport.scrollTo({ top: target, behavior: "instant" });
          }
        }
      }
    }
    anchorsRef.current = TranscriptAnchors.capture(source, newKeys);
    anchorsRef.current.rememberListPosition(source, newKeys);
  };
  useLayoutEffect(() => {
    const viewport = listRef.current?.closest<HTMLElement>(
      '[data-slot="aui_thread-viewport"]',
    );
    if (!viewport) return;
    const items = collectAnchorItems(viewport);
    const newKeys = items.map((item) => item.key);
    const prev = anchorDataRef.current.keys;
    if (prev.length > 0) {
      const addedAtFront = newKeys.length > prev.length && newKeys[0] !== prev[0];
      pinToAnchors(viewport, items, addedAtFront);
    } else {
      const source = anchorSource(viewport, items);
      anchorsRef.current = TranscriptAnchors.capture(source, newKeys);
      anchorsRef.current.rememberListPosition(source, newKeys);
    }
    anchorDataRef.current = {
      keys: newKeys,
      objects: new Map(
        newKeys
          .filter((key) => key.startsWith("m:"))
          .map((key) => [key, messageByIdRef.current.get(key.slice(2))]),
      ),
    };
    // 每帧都跑（不是只在 keys 变时）：流式增量会改上方内容的高度，更新
    // 之间也可能有滚动——这两个都得靠锚校正。对象引用由 ref 现取。
  });
  // 工作段开关：点之前记下**段后第一条**的屏幕位置（段内向下展开时，
  // 段顶不动、段后内容整体下移，只有钉住后者才不丢阅读位——Robrix
  // `toggle_state_event_group` 同判据：summary 已滚出就钉 range.end）。
  useEffect(() => {
    const viewport = listRef.current?.closest<HTMLElement>(
      '[data-slot="aui_thread-viewport"]',
    );
    if (!viewport) return;
    const onClick = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const trigger = target?.closest('[data-slot="aui_work-segment-trigger"]');
      if (!trigger) return;
      const segment =
        trigger.closest('[data-slot="aui_work-segment"]') ?? trigger;
      const vpRect = viewport.getBoundingClientRect();
      const segmentBottom = segment.getBoundingClientRect().bottom;
      const after = collectAnchorItems(viewport).find(
        (item) => item.el.getBoundingClientRect().top >= segmentBottom - 1,
      );
      if (!after) {
        toggleAnchorRef.current = null;
        return;
      }
      const snapshot = {
        key: after.key,
        offset: after.el.getBoundingClientRect().top - vpRect.top,
      };
      toggleAnchorRef.current = snapshot;
      // 段没有高度变化（空段/纯切换图标）时不会有 resize，别让快照漏到
      // 下一次无关的尺寸变化上。
      window.setTimeout(() => {
        if (toggleAnchorRef.current === snapshot) toggleAnchorRef.current = null;
      }, 600);
    };
    viewport.addEventListener("click", onClick, true);
    return () => viewport.removeEventListener("click", onClick, true);
  }, []);
  // 本地高度变化（展开/收起工作段、图片解码完成、markdown 回流）不会让
  // 本组件重渲染，靠 ResizeObserver 补同一个 pin。Robrix 的对应触发是
  // `toggle_state_event_group()` 里的显式 take/pin；DOM 端统一交给尺寸
  // 观察。贴底时跳过（交给尾部跟随），恢复请求在途时跳过（恢复循环说了算）。
  useEffect(() => {
    // listRef 是 `display: contents`（自身没有盒子），观察它的父列——子轮
    // 的高度变化会汇总到父列高度上。
    const node = listRef.current?.parentElement;
    const viewport = node?.closest<HTMLElement>('[data-slot="aui_thread-viewport"]');
    if (!node || !viewport) return;
    let raf = 0;
    const observer = new ResizeObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (threadScrollBridge.getState().scrollRestoreRequest) return;
        const items = collectAnchorItems(viewport);
        const source = anchorSource(viewport, items);
        const pendingToggle = toggleAnchorRef.current;
        if (pendingToggle) {
          toggleAnchorRef.current = null;
          const after = items.find((item) => item.key === pendingToggle.key);
          if (after) {
            const vpRect = viewport.getBoundingClientRect();
            const target =
              viewport.scrollTop +
              (after.el.getBoundingClientRect().top - vpRect.top) -
              pendingToggle.offset;
            const max = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
            const clamped = Math.min(max, Math.max(0, target));
            if (Math.abs(viewport.scrollTop - clamped) > 1) {
              viewport.scrollTo({ top: clamped, behavior: "instant" });
            }
          }
          const keys = items.map((item) => item.key);
          anchorsRef.current = TranscriptAnchors.capture(source, keys);
          anchorsRef.current.rememberListPosition(source, keys);
          return;
        }
        const distance =
          viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
        if (distance <= 8) {
          // 贴底：让尾部跟随继续把视图锁在最新，别用锚拽回去。
          const keys = items.map((item) => item.key);
          anchorsRef.current = TranscriptAnchors.capture(source, keys);
          anchorsRef.current.rememberListPosition(source, keys);
          return;
        }
        pinToAnchors(viewport, items, false);
      });
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  // 更新之间的滚动必须跟到锚上（否则 pin 用的是过时偏移）。
  useEffect(() => {
    const viewport = listRef.current?.closest<HTMLElement>(
      '[data-slot="aui_thread-viewport"]',
    );
    if (!viewport) return;
    // 滚动跟随必须每次现收条目：这个 effect 只跑一次，闭包里的固定列表
    // 会随消息增删过期。
    const source: AnchorsSource = {
      items: () => collectAnchorItems(viewport),
      scrollTop: () => viewport.scrollTop,
      viewportRect: () => viewport.getBoundingClientRect(),
    };
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        anchorsRef.current?.followList(source, anchorDataRef.current.keys);
      });
    };
    viewport.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      viewport.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // 时间线标记按「第几条消息之前」分桶（ZCode `lightBoundary` 语义：模型
  // 切换落在轮顶，渲染在该轮 user 气泡之前）。尾部水合时下标按
  // `loadedCount - fromEnd` 换算——见 bucketMarkers 注释。
  const markers = useTimelineMarkers();
  const buckets = useMemo(
    () => bucketMarkers(markers, ids.length),
    [markers, ids.length],
  );

  // 消息 id → thread 全局下标。`beforeMessageIndex` 与 `pi_get_messages`
  // 的顺序对齐，而 `ids` 就是同一序列（水合 + 流式追加都按序），所以
  // 直接用下标即可，不必再查 Map。
  // `beforeMessageIndex === ids.length` 的标记落在**全部消息之后**（最后
  // 一轮收尾后的模型切换，为下一轮准备的）——挂在列表末尾，不静默丢弃。
  const tailMarkers = buckets.get(ids.length);
  // 压缩完成后会话条目会落成 tail compact marker（`pi_get_timeline_markers`
  // 在 run 收尾后刷新）；此时实时投影还挂着同一事件的 end 快照。两者同壳，
  // 保留历史 marker（真源），隐掉实时行，避免末尾两条「已压缩」。
  const hasTailCompactMarker =
    tailMarkers?.some((m) => m.marker.kind === "compact") === true;
  return (
    <div ref={listRef} className="contents">
      {(window_.windowed || hasOlderHistory) && (
        <div className="flex justify-center py-1">
          <Button onClick={showEarlier} size="sm" type="button" variant="ghost">
            显示更早的消息
          </Button>
        </div>
      )}
      {turns.slice(window_.startTurn).map((turn, i) => {
        // 该轮首条消息的全局下标
        const firstIdx = ids.indexOf(turn.messageIds[0] ?? "");
        const turnIndex = window_.startTurn + i;
        const turnMarkers = firstIdx >= 0 ? buckets.get(firstIdx) : undefined;
        return (
          <div
            key={turn.key}
            data-slot="aui_turn"
            data-turn-key={turn.key}
            data-turn-has-user={turn.userId ? "true" : "false"}
            data-turn-last={turnIndex === turns.length - 1 ? "true" : "false"}
            // ZCode 同 turn flow items 实测间距 20px（user 气泡底 →「已工作」
            // 头顶 = 20）；宿主根字号 15px 下 gap-y-6 会变成 22.5px。
            className="group/turn flex flex-col gap-y-[20px]"
          >
            {turnMarkers?.map((m, i) => (
              <TimelineMarkerRow
                key={`${m.marker.kind}-${m.marker.beforeMessageIndex}-${i}`}
                marker={m.marker}
                prevModel={m.prevModel}
              />
            ))}
            {turn.messageIds.map((id) => (
              <ThreadPrimitive.Unstable_MessageById
                key={id}
                messageId={id}
                components={{ Message: MessageWithDaySeparator }}
              />
            ))}
          </div>
        );
      })}
      {tailMarkers?.map((m, i) => (
        <TimelineMarkerRow
          key={`tail-${m.marker.kind}-${m.marker.beforeMessageIndex}-${i}`}
          marker={m.marker}
          prevModel={m.prevModel}
        />
      ))}
      {/* 压缩事件（CUSTOM name=compaction）：发生在轮外、没有消息下标，
          落在列表末尾（= 最新事件的位置），与历史 compact marker 同一壳体。
          end 相在有 tail marker 时由组件自己让位（避免末尾重复）。 */}
      <LiveCompactionRow hasTailCompactMarker={hasTailCompactMarker} />
      {/* 提供方自动重试（CUSTOM name=provider_retry）：同样轮外、落在末尾。
          run 结束后由归约器清空，不会残留。 */}
      <LiveRetryRow />
    </div>
  );
};

// ── empty-state（官方元素，挂 Welcome 槽位）────────────────────────────
// 只有开场字标 + 问候语。起步建议气泡已按用户要求删除卸载
// （2026-11-24："总结我们当前的对话进度等气泡提示组件删除卸载"）。
// 2026-10-16 已移除罐头 composer（见下）。
const EmptyStateWelcome: FC = () => {
  const t = useHostT()
  // 设置 → 外观 →「开场标识」：关掉后空对话不再显示字标与提示语。
  const introSplash = useStore(appearanceStore, (s) => s.introSplash);
  if (!introSplash) return null;
  return (
    <EmptyState className="aui-thread-welcome-root mx-auto my-6 w-full max-w-none">
      {/* 开场标识（2026-11-25 用户："开场标识也用启动页的那个组件"）：
          与启动页同源的 ReactBits ParticleText——粒子聚合 + 指针斥力 + 空闲
          漂移；颜色跟随主题色（--brand）。不再用静态 fit-text 字标。
          字号 = **容器宽度百分比**（`.aui-intro-particle` 是 inline-size
          容器）：2026-11-25 用户"开场标识的文字没有和输入框宽度对齐"——
          视口单位的 clamp 在窄对话列里只画到约七成宽，字号随容器走才能
          让 MIRACH 两缘与输入框对齐。 */}
      <div className="aui-intro-particle mb-1" data-slot="aui_intro_particle">
        <ParticleText
          clickBurst={false}
          density={4}
          fontSize="min(25cqw, 18rem)"
          fontWeight={800}
          gatherDuration={1400}
          glow
          highlightColor="#5aa2ff"
          idleDrift={0.45}
          intro="gather"
          particleSize={1.7}
          pointerRepel={20}
          repelRadius={90}
          stagger={340}
          text="MIRACH"
        />
      </div>
      <EmptyStateGreeting>{t('有什么可以帮你的？')}</EmptyStateGreeting>
      {/* 2026-10-16 去重：此处原挂 <EmptyStateComposer>——它是上游给
          "无底部 composer 场景"准备的**罐头输入框外观**（纯展示、onSend 即发），
          与页面底部真正的 ComposerBar 叠成两个输入框（用户实测："上面怎么还有
          一个输入框"）。hermes 新会话页不放该元素，只留底部 composer。 */}
    </EmptyState>
  );
};

// ── 空对话开场标识（2026-11-25 用户定稿：所有配置都要粒子效果）──────────────
// 背景：
// - 2026-11-23 起「空对话开场标识 = 启动页同款 ParticleText」（用户定稿）；
// - 但 hermes 的 chat.empty 贡献（hermes-bots 的 BotChatEmpty）在**已有会话
//   id 的空会话**（bot 聊天 / 选了工作区文件夹的新会话）里接管空态，画的是
//   hermes 的静态 Wordmark——于是「其他配置」看不到粒子效果，且选完文件夹
//   开场文字立刻消失（用户实报：「选择工作区文件夹后开场文字就没了，不是
//   发送消息后消失」）。
// 现行裁定：**空对话开场由宿主统一自绘**（不再挂 chat.empty 贡献）：
// - 会话属于某个 bot（canonical 双锚，或所在环境 = bot）→ 机器人脸 +
//   机器人名粒子字标 +「说点什么开始吧。」（沿用 hermes BotChatEmpty 的
//   结构与文案，只把静态 Wordmark 换成本地粒子组件）；
// - 其余（本体/普通会话）→ MIRACH 粒子 +「有什么可以帮你的？」。
// 状态门 = `isNewChatView`（messages.length === 0）：**只有首条消息**才会
// 换掉开场，选工作区/建空会话都留在开场。
const botForEmptySession = (
  bots: readonly BotPreset[],
  sessionId: null | string,
  profile: string | undefined,
): BotPreset | undefined => {
  if (sessionId) {
    const canonical = bots.find((b) => b.chatSessionId === sessionId);
    if (canonical) return canonical;
  }
  return profile ? bots.find((b) => b.name === profile) : undefined;
};

const BotEmptyWelcome: FC<{ bot: BotPreset }> = ({ bot }) => {
  const t = useHostT()
  return (
    <EmptyState className="aui-thread-welcome-root mx-auto my-6 w-full max-w-none">
      <div
        className="aui-intro-particle aui-intro-particle--bot mb-1"
        data-slot="aui_intro_particle"
      >
        <ParticleText
          clickBurst={false}
          density={4}
          fontSize="min(18cqw, 12rem)"
          fontWeight={800}
          gatherDuration={1400}
          glow
          highlightColor="#5aa2ff"
          idleDrift={0.45}
          intro="gather"
          particleSize={1.7}
          pointerRepel={20}
          repelRadius={90}
          stagger={340}
          text={botDisplayName(bot)}
        />
      </div>
      <EmptyStateGreeting>{t('说点什么开始吧。')}</EmptyStateGreeting>
    </EmptyState>
  );
};

const ChatEmptyBody: FC<{ Welcome: ComponentType }> = ({ Welcome }) => {
  // 宿主的活动会话 id（stored id；pi 的 id 空间单一）。
  const sessionId = useStore(sessionCatalog, (s) => s.activeId);
  const entry = useStore(sessionCatalog, (s) =>
    s.activeId ? s.entries[s.activeId] : undefined,
  );
  const bots = useBotsStore((s) => s.bots);
  const activeProfile = useActiveProfile();
  // 已知目录条目：profile 缺省 = 本体（不能拿活动环境冒充）；条目还没进
  // 目录（刚建的会话）才用活动环境兜底。
  const profile = entry ? entry.profile : (activeProfile ?? undefined);
  const bot = botForEmptySession(bots, sessionId, profile);
  if (bot) return <BotEmptyWelcome bot={bot} />;
  return <Welcome />;
};

export const Thread: FC<ThreadProps> = ({
  components = EMPTY_COMPONENTS,
  autoFocus = true,
  scoped = false,
  sessionId = null,
}) => {
  // 切换/装配窗口不能算「新对话」：否则布局会先按居中开场收缩、消息落地
  // 再撑开（用户实报的上下跳），并且首帧会闪一次 MIRACH 粒子开场。
  const newChat = useAuiState(isNewChatView);
  const attaching = useEngineAttaching();
  const historyLoading = useAuiState(isHistoryLoadingView);
  const isEmpty = isEmptyLayout(newChat, attaching, historyLoading);

  return (
    <ThreadComponentsContext.Provider value={components}>
      <ThreadSessionIdProvider value={sessionId}>
        <ThreadRoot isEmpty={isEmpty} autoFocus={autoFocus} scoped={scoped} />
      </ThreadSessionIdProvider>
    </ThreadComponentsContext.Provider>
  );
};

const ThreadRoot: FC<{ isEmpty: boolean; autoFocus: boolean; scoped: boolean }> = ({
  isEmpty,
  autoFocus,
  scoped,
}) => {
  // Welcome 默认 = 官方 empty-state 元素（Greeting + 起步建议 + 罐头
  // composer）；消费者仍可经 ThreadComponents.Welcome 整体替换
  const { Welcome = EmptyStateWelcome } = useContext(ThreadComponentsContext);
  /** 引擎装配/水合在途（多会话并存的切换窗口；见下方开场闸门）。 */
  const engineAttaching = useEngineAttaching();
  const messageCount = useAuiState((s) => s.thread.messages.length);
  const composerEmpty = useAuiState((s) => s.composer.isEmpty);

  // ── 滚动位置按会话持久化（hermes thread-scroll 对标，runtime 代理建店）──
  // 恢复：runtime 在水合/切会话成功后投递 restoreRequest（seq 版一次性），
  // 这里消费——用 'instant'（视口带 scroll-smooth，smooth 会横跨长会话做
  // 动画）。采样：onScroll 300ms 节流写回（offset 存距底距离，上方内容
  // 增删不摇晃阅读位）。
  const viewportRef = useRef<HTMLDivElement | null>(null);
  // footer 通过 portal 挂到 viewport 外侧（同一 React 树，ThreadViewport
  // context 仍在）：消息滚动区才能用 mask 渐隐，composer 不被 mask。
  const [footerHost, setFooterHost] = useState<HTMLDivElement | null>(null);
  const restoreRequest = useStore(threadScrollBridge, (s) => s.scrollRestoreRequest);
  // 装配中不应用滚动（骨架高度不是最终内容高度；此时滚一次会在水合后再
  // 被校正一次 = 用户看到的"上下跳一下"）。
  const attachingRef = useRef(engineAttaching);
  attachingRef.current = engineAttaching;
  // 活动状态面板让位（与 ZCode conversationLayout.ts 逐条对账，2026-11-18）：
  // - 偏移只由"面板在场且非 mini 胶囊"决定（layout != none）；
  // - 偏移类本身是 `@min-[1280px]/conversation:-translate-x-42` —— 容器 <1280
  //   **一律不让位**。ZCode 里无断点的 INLINE_OFFSET 常量是死代码（只有定义，
  //   全仓无使用点），所以钉死形态也不在窄窗让位；
  // - 宽度类在 ZCode 里带不带面板是同一个字符串（面板出现**不收窄**内容列）。
  // 宿主照抄：宽度恒为 --dsh-chat-content-width，只有平移由面板在场决定。
  //
  // **让位必须以"面板真的在场"为前提**（2026-11-02 修）：override 只记录显示
  // 偏好；面板在无内容/draft 时根本不渲染——只看 override 会让"面板没渲染"的
  // 会话把整列推走（用户："对话区怎么靠左边了，间距也没有了"）。
  // **2026-11-30：状态面板移到输入框上方（composer 栈内）**——不再是右上角
  // 浮层，正文列不再让位、不再留顶部余隙。resolveStatusPanelShift 的浮层
  // 形态（offset/topClearance）随之停用；panelStore 仍保留显示策略与 mounted
  // （列头按钮 / composer 徽标展开请求仍消费）。
  const statusPanelShift = { offset: false, topClearance: 'none' as const };
  const sessionIdRef = useRef<string | null>(null);
  // 采样归属 = 当前活动会话（**2026-11-28 审查 P1**：此前只在 restore 请求
  // 到达时更新，切换后 300ms 去抖窗口内到达的滚动事件会把新会话的滚动位置
  // 记到旧会话键上）。
  const activeSessionId = useStore(sessionCatalog, (s) => s.activeId);
  useEffect(() => {
    sessionIdRef.current = activeSessionId ?? null;
  }, [activeSessionId]);
  // 恢复：内容（peek 预览 / 文件水合）是异步落进视口的，恢复请求到达时
  // scrollHeight 往往还是空的——旧实现只量一次，量到空内容时 target 被夹成
  // 底部/0，位置直接丢（"切回来位置不对"）。现在按帧重试：内容出现且高度
  // 稳定（或 2s 超时）才收工；用户手动滚动立即让位。
  //
  // **不要每帧都 scrollTo**（2026-11-29 实机崩页）：逐帧 scrollTo 会持续制造
  // scroll 事件 → assistant-ui Viewport 每次 setState 跟踪 isAtBottom →
  // "Maximum update depth exceeded"（整页只乘一段错误文本）。现在：只在目标
  // 位置真的变了才滚，且 100ms 节流。
  useLayoutEffect(() => {
    if (!restoreRequest) return;
    const target = restoreRequest.sessionId;
    const seq = restoreRequest.seq;
    let el: HTMLDivElement | null = viewportRef.current;
    let raf = 0;
    let lastHeight = -1;
    let lastAppliedAt = 0;
    let stableFrames = 0;
    const deadline = performance.now() + 8000;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      threadScrollBridge.getState().consumeRestoreRequest(seq);
    };
    const bind = (node: HTMLDivElement) => {
      node.addEventListener("wheel", cancel, { passive: true });
      node.addEventListener("touchstart", cancel, { passive: true });
    };
    if (el) bind(el);
    const step = () => {
      if (cancelled) return;
      if (!el) {
        el = viewportRef.current;
        if (el) bind(el);
      }
      const elNow = el;
      if (!elNow) {
        // 视口还没挂（面板刚激活/首帧）：下一帧再试，别把请求吞掉
        if (performance.now() > deadline) {
          threadScrollBridge.getState().consumeRestoreRequest(seq);
          return;
        }
        raf = requestAnimationFrame(step);
        return;
      }
      // 装配期没有可滚的内容（骨架高度=视口高）：等内容出现。内容一旦
      // 出现就**立刻按目标滚**（不再等 attaching 落下）——否则内容先画在
      // 顶部、装配结束再跳底部，就是用户看到的"从上面跳下来"。
      if (attachingRef.current && elNow.scrollHeight <= elNow.clientHeight + 1) {
        lastHeight = -1;
        stableFrames = 0;
        if (performance.now() > deadline) {
          threadScrollBridge.getState().consumeRestoreRequest(seq);
          return;
        }
        raf = requestAnimationFrame(step);
        return;
      }
      const saved =
        getSavedThreadScroll(target) ?? ({ mode: "bottom" as const } as const);
      const heightSame = elNow.scrollHeight === lastHeight;
      lastHeight = elNow.scrollHeight;
      const hasContent = elNow.scrollHeight > elNow.clientHeight + 1;
      if (hasContent || saved.mode === "bottom") {
        // 优先消息锚（条目还在时完全不受上方高度变化影响）；锚未渲染
        // （补页在途/被窗口裁掉）先按距底距离落位，后续帧继续试锚。
        let top: number | null = null;
        if (saved.mode === "offset" && saved.anchor) {
          const turn = findAnchorElement(elNow, saved.anchor.turnKey);
          if (turn) {
            top = threadScrollAnchorTargetTop(saved, {
              scrollTop: elNow.scrollTop,
              turnTop: turn.getBoundingClientRect().top,
              viewportTop: elNow.getBoundingClientRect().top,
              max: Math.max(0, elNow.scrollHeight - elNow.clientHeight),
            });
          }
        }
        if (top === null) top = threadScrollTargetTop(saved, elNow);
        const now = performance.now();
        // 高度变了 = 刚插进一页（PREPEND/水合）：即使还在 100ms 节流窗内也
        // 当场校正，否则这一帧会画在错位处（用户："内容会跳闪一下"）。
        if (Math.abs(elNow.scrollTop - top) > 1 && (!heightSame || now - lastAppliedAt >= 100)) {
          lastAppliedAt = now;
          elNow.scrollTo({ top, behavior: "instant" });
        }
        // 高度连续两帧不变 = 内容已落定（水合尾部/增量不再追加）。
        // **装配结束前不收工**：冷会话先有 peek 短内容，随后 hydrate 会整段
        // 替换并追加更早历史；若在装配期就按 peek 的高度收工，水合一来内容
        // 高度大变而请求已消费，用户看到内容从上方弹/落。装配期继续按帧
        // 校正，attaching 落下后再数两帧稳定才收工。
        if (attachingRef.current) {
          stableFrames = 0;
        } else {
          stableFrames = heightSame ? stableFrames + 1 : 0;
          if (stableFrames >= 2) {
            threadScrollBridge.getState().consumeRestoreRequest(seq);
            return;
          }
        }
      }
      if (performance.now() > deadline) {
        // 超时仍不稳定（流式 inflight 在长高）：交还给视口自己的粘底行为
        threadScrollBridge.getState().consumeRestoreRequest(seq);
        return;
      }
      raf = requestAnimationFrame(step);
    };
    // **commit 内先滚一次**（绘制前）：内容在这个 commit 刚进 DOM，此时
    // scrollHeight 已是最终高度，滚完再画 = 首帧就在落点。等下一帧才滚的
    // 话首帧会画在顶部，只能靠外层 opacity-0 藏（已撤）。
    step();
    return () => {
      cancelAnimationFrame(raf);
      if (el) {
        el.removeEventListener("wheel", cancel);
        el.removeEventListener("touchstart", cancel);
      }
    };
    // 消息条数入依赖：内容提交的那次 commit 先跑本 layout effect（绘制前
    // 按新高度重算/滚动），等下一帧再滚就已经画在别处了。
  }, [restoreRequest, messageCount]);
  const scrollTimerRef = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      if (scrollTimerRef.current !== undefined)
        clearTimeout(scrollTimerRef.current);
    },
    [],
  );
  // 量视口顶下方第一条**可见轮**作锚（Robrix ScrollAnchors capture 的
  // 最小版）：轮 key 稳定（开轮 user 消息 id），offset 允许为负 =
  // 用户正停在该轮中部。prepend/折叠/工具卡长高时按 key 归位，不靠
  // 距底距离硬算。
  const captureTurnAnchor = (viewport: HTMLElement): ThreadScrollAnchor | null => {
    const vpRect = viewport.getBoundingClientRect();
    const vpBottom = vpRect.top + viewport.clientHeight;
    for (const item of collectAnchorItems(viewport)) {
      const rect = item.el.getBoundingClientRect();
      if (rect.bottom > vpRect.top + 1 && rect.top < vpBottom) {
        return { turnKey: item.key, offset: rect.top - vpRect.top };
      }
    }
    return null;
  };
  const onViewportScroll = useCallback(() => {
    const el = viewportRef.current;
    const sid = sessionIdRef.current;
    if (!el || !sid || scrollTimerRef.current !== undefined) return;
    scrollTimerRef.current = window.setTimeout(() => {
      scrollTimerRef.current = undefined;
      const elNow = viewportRef.current;
      // 去抖窗口内换了会话：这次的量测属于新会话的 DOM，记到旧键会是错的
      // （恢复位置被污染）——直接丢弃，等新会话自己的滚动采样。
      if (!elNow || sessionIdRef.current !== sid) return;
      saveThreadScroll(sid, classifyScrollState(elNow, undefined, captureTurnAnchor(elNow)));
    }, 300);
  }, []);

  // 对话宽度轴（dsh ConversationRoot 移植，见 width-handle.tsx）：观察列宽
  // 发布 --dsh-chat-user-width / --dsh-conversation-column-width，供手柄
  // 拖拽与 CSS 宽度轴消费
  const widthAxis = useConversationWidthAxis();
  // 手柄只在窗口最大化时出现/生效（2026-11-25 用户："对话宽度调节组件改成
  // 只在软件最大化的时候出现生效，平时默认对话宽度最大，不可调节"）——
  // 普通态 CSS 也忽略存储偏好（panes.css 按 html[data-maximized] 分支）。
  const windowMaximized = useHtmlMaximized();
  // scoped（v7.4 会话分栏）：跳过主会话管理 chrome——检查点/会话线谱系/
  // 队列/成本/中断横幅的桥是主会话单例（分栏各自会话不投影）；消息/
  // composer/思考指示/建议全部照常（分栏是完整 chat）。错误横幅同跳
  // （error-bridge 主会话单例；分栏 run 失败经消息流 Stop 行可见）。

  return (
    // asChild：Thread 不渲染自己的 div，行为合并到我们传入的容器上
    // （FlexLayout tab content 就是滚动/布局容器——官方"已有容器"场景）
    <ThreadPrimitive.Root asChild>
      <div
        ref={widthAxis.rootResizeRef}
        // 让位形态写在这里：panes.css 的 --dsh-column-width / --dsh-panel-offset
        // 由它选择（面板在场且非胶囊 → "wide"，仅 ≥1280 平移；与 ZCode 对账）。
        data-status-panel-shift={statusPanelShift.offset ? "wide" : undefined}
        data-empty={isEmpty ? "true" : undefined}
        className={cn(
          "aui-root aui-thread-root bg-transparent @container relative flex h-full flex-col",
          // 新任务/空对话：开场标识与输入框作为**一组**垂直居中（ZCode
          // ConversationTimeline 的 centeredEmptyLayout 语义）。消息出现后
          // 恢复「消息区 flex-1 + 输入框贴底」的常态布局。
          isEmpty && "justify-center",
        )}
        style={{
          // 可读列宽 = dsh 对话宽度轴（width-handle.tsx：拖拽手柄发布
          // --dsh-chat-user-width，自适应回退 = 列宽 64% 夹 [330,920]）。
          // composer 与消息同列，自动跟随。
          ["--composer-bg" as string]:
            "color-mix(in oklab, var(--color-muted) 30%, transparent)",
          ["--composer-radius" as string]: "20px",
          ["--composer-padding" as string]: "12px",
        }}
      >
        <ConnectionBanner />
        <ThreadPrimitive.Viewport
          asChild
          turnAnchor="top"
          // 会话切换/首次消息的"自动到底"交给宿主恢复（thread-scroll）。
          // 默认 true 会在水合/切换后自行 scrollTo(底部)：既不看持久化位
          // 置，又比恢复早一帧，用户看到内容从上面跳下来。
          scrollToBottomOnThreadSwitch={false}
          scrollToBottomOnInitialize={false}
        >
          <div
            ref={viewportRef}
            onScroll={onViewportScroll}
            data-slot="aui_thread-viewport"
            className={cn(
              // overflow-anchor: none —— 位置全由恢复循环控制；浏览器原生锚定会在
              // PREPEND 后二次调整 scrollTop，和 layout effect 内的同步校正叠加 = 闪一下。
              "relative flex flex-col overflow-x-auto overflow-y-scroll scroll-smooth [overflow-anchor:none]",
              // 空对话：viewport 只占开场标识自身高度（flex-none），footer
              // 紧跟上，二者由根节点的 justify-center 作为一组居中；有消息
              // 时 viewport 吃掉剩余高度、footer 贴底（既有布局不变）。
              isEmpty ? "flex-none" : "flex-1",
            )}
          >
        <div
          className={cn(
            // 基础列：居中 + 行长上限（--dsh-chat-content-width 由宽度手柄
            // 的拖拽偏好/列宽自适应决定，见 panes.css）。
            "mx-auto flex w-full max-w-(--dsh-chat-content-width) flex-1 flex-col px-4 pt-4",
            // 活动状态面板让位（与 ZCode conversationLayout.ts 对账，2026-11-18）：
            // - 让位类只有一条 `@min-[1280px]/thread:-translate-x-[10.5rem]`
            //   （= 上游 `@min-[1280px]/conversation:-translate-x-42`）；容器
            //   <1280 一律不平移，钉死形态也一样（上游无断点的 INLINE_OFFSET
            //   常量是死代码）。
            // - 宽度**不随面板收窄**（上游 WITH/WITHOUT 宽度类内容相同）。
            // - 平移只在容器 ≥1280 生效（CSS 容器查询）；钉死形态也一样。
            // - 宽度不随面板收窄；只有平移。
            // 顶部余隙：胶囊（mini 恒为胶囊；auto 在 <1280 收胶囊）需要，
            // 展开面板不需要。值 = 上游 `pt-14`（conversationLayout.ts 的
            // TOP_CLEARANCE，胶囊底边 ~50px 之上）。
            isEmpty && "justify-center",
          )}
          data-column-shift={statusPanelShift.offset ? "wide" : undefined}
        >
          {/* 装配窗口不再画骨架：尾部预览点击即起飞，内容直达落点（空白
              只有极短一瞬 + 空内容时才有一行载入提示）。历史 loading（刷新
              水合）仍用骨架。 */}
          {!engineAttaching && (
            <AuiIf condition={isNewChatView}>
              <ChatEmptyBody Welcome={Welcome} />
            </AuiIf>
          )}
          {showHistorySkeleton(engineAttaching, useAuiState(isHistoryLoadingView)) && (
            <ThreadHistorySkeleton />
          )}

          {!scoped && (
            <>
              {/* 检查点工具条（pi checkpoint/rewind 命令面）：打点 / 回退面板
                  入口，消息区顶部工具位（SessionLineBar 旁） */}
              <CheckpointBar />

              {/* 会话线谱系条（会话级 fork 语义）：仅当前会话是 fork 子会话时
                  渲染；消息级变体走助手消息 footer 的 MessageVariantPicker */}
              <SessionLineBar />
            </>
          )}

          {/* 计划审批卡已删（2026-11-15）：rpi-plan-mode 没有宿主审批闸
              （plan_mode_complete 直接存盘退出，Rust `pi_decide_plan` 恒 Err，
              `planPending` 恒 null）——卡片永远不会出现，属于死功能。 */}

          {/* GPT-Live 委托回路驱动（2026-11-12）：面板写 pendingDelegation →
              这里消费（busy 先 cancelRun → aui.thread.append 提交）→ 回复经
              200ms tick 句界 speak 回语音。无会话 = no-op。 */}
          <VoiceLiveConversationDrive />
          {/* 链式语音驱动（chained）：开关在 voiceChainedStore（列头语音钮）。 */}
          <VoiceChainedConversation />

          <div
            data-slot="aui_message-group"
            // ZCode 实测（9444）：每个 turn 是独立 SECTION，`pt-56 pb-20`，
            // 相邻轮之间 = 76px。旧值 gap-y-6（根字号 15px 下 22.5px）只有
            // 三分之一，整段对话看起来"挤在一起"。
            className="mb-14 flex flex-col gap-y-[76px] empty:hidden"
          >
            {/* 消息列不再按 restoreRequest 隐形：恢复的第一步改为 commit 内
                同步 scrollTo（layout effect 里直接跑），绘制前就已落在目标位
                ——旧实现等下一帧才滚，只能先藏起来再淡入，冷会话要等水合结束
                才揭幕（实测内容 0.6s 就画好、2.1s 才可见）。 */}
            <div className="flex flex-col gap-y-[76px]">
              <MessageTurnList />
            </div>
            {/* 错误与中断挂在**对话流末尾**（= 出问题那一轮的位置），
                与 hermes assistant-message 的错误卡片同位。此前它们挂在
                footer（输入框上方），用户 2026-11-27：「错误信息是否应该
                显示在那轮对话的地方，参考 hermes」。
                只在本轮最后一条是 assistant 时出现（组件内部自己门控）。 */}
            <RunErrorRow />
            <StoppedRunRow />
          </div>
        </div>

          {footerHost ? createPortal(
          <ThreadPrimitive.ViewportFooter
            className={cn(
              // footer 现在在 viewport 外侧（portal），消息不再滚到它下面：
              // 渐隐由 viewport 的 mask-image 负责，footer 自己不画遮罩。
              "aui-thread-viewport-footer relative flex w-full flex-col overflow-visible pb-4 md:pb-6",
            )}
          >
            {/* footer 本身撑满整栏（它的空间也让整栏宽）；里面的
                status / composer 仍按对话内容列宽居中，输入框宽度不跟着
                变宽（用户："输入框的宽度怎么跟着变了"）。 */}
            <div className="relative mx-auto flex w-full max-w-(--dsh-chat-content-width) flex-col gap-4 px-4">
            <ThreadScrollToBottom />
            <ThreadFollowupSuggestions />
            {/* 运行状态（2026-11-15 用户定稿）：ZCode 的「工作中 N」挂在
                **输入框上方**，不在消息流里。全线程只有一个实例（gated by
                thread.isRunning），轮内不再放第二个。 */}
                        <ThreadThinkingIndicator />
            {/* 引擎装配提示挪到输入卡上方**绝对定位**（见统计组）：不再占
                文档流，慢 open 出现/消失时不会把输入区和内容顶一下。 */}
            {/* 引擎工具审批：按会话内联（2026-12-02；scoped 分栏也要挂——
                此前是全局模态，后台会话的审批会盖住前台）。 */}
            <ApprovalStack />
            {!scoped && (
              <>
                {/* 错误/中断不再挂输入框上方：用户 2026-11-27「错误信息
                    是否应该显示在那轮对话的地方，参考 hermes」——hermes 把
                    错误卡片放在 assistant 消息里。两者已改挂消息流末尾
                    （见 MessageTurnList 后的 RunErrorRow / StoppedRunRow）。 */}
                <ApprovalCards />
                <AskCards />
                {/* 新建任务行（2026-11-01 用户："选择文件夹和压缩会话应该在
                    一排，压缩在选择文件夹后面不是上面"）：文件夹位置 chip 在
                    前、会话维护条在后。chip 组件内部按 activeId===null 自我
                    裁剪（有会话时行里只剩维护条）；运行态维护条渲染 null。 */}
                <div className="flex w-full flex-wrap items-center gap-1.5" data-slot="aui_composer-side-row">
                  <WorkspaceComposerMenu />
                  {/* 双工语音字幕条（2026-11-14：入口钮迁列头 workspace 行——
                      用户定稿"项目名右边，像微信语音通话钮"；字幕条/红显留
                      composer，钮与字幕条经 voiceLiveStore 传话）。 */}
                  <VoiceLivePanel />
                  <VoiceChainedPanel />
                  {/* 会话维护条（手动压缩 / 撤销 / 重做）：pi 有这些能力但
                      此前无入口（docs/pi-coverage.md 缺口）。只在非运行态显示
                      ——运行中压缩会与自动压缩打架，撤销会与工具写入竞争。 */}
                </div>
                {/* 排队消息（输入框上方；队列非空即渲染——旧元素版在
                    !isRunning 时整块消失，用户实报"排队什么都没显示"） */}
                <QueuedMessagesPanel />
              </>
            )}
            {/* 状态面板（2026-11-30 新版位置：输入框上方；内容为空/draft 时组件自我裁剪） */}
            <ConversationStatusPanel />
            {/* composer + 统计条是**一个组**（DSH InputBar 的结构：`.dock`
                紧跟卡片，只有 4px 上距；外面 footer 的 `gap-4` 只在组与
                上方内容之间生效，不得插进输入卡与统计条之间——2026-11-30
                用户："这一条的位置也没在中间" = 16px 组内间隙把它压到栏底）。 */}
            <div className="relative flex flex-col" data-slot="aui_composer-stats-group">
              <div className="pointer-events-none absolute inset-x-0 -top-6 flex justify-center">
                <EngineAttachHint />
              </div>
              <ComposerWired />
              {/* 统计条（DSH StatsPills/ContextMeter 的宿主形态）：文档流里
                  composer 之下的一行（活动药丸 / token 药丸 / 上下文环 + %），
                  居中、gap 12px、上间距 4px、预留 22px 行高——都在组件内实现
                  （DSH InputBar `.dock`），外面不要再加 pt。底部间距由
                  panes.css 的 `:has([data-slot='composer-stats-line'])` 收成
                  4px（DSH `.root:has([data-composer-stats])` 同规则）。 */}
              <ComposerStatsLine />
            </div>
            {/* 开场建议只在**真正的空对话布局**里出现：装配窗口（冷切会话的
                peek/水合期间）`isNewChatView` 也为真，建议容器会以 0 高度挂进
                footer，吃掉与输入组之间的 `gap-4`（16px）——输入框整个被顶上去、
                消息落地后再落回（用户 2026-12-08：「切会话的一瞬间，内容往上弹
                一下，或者从上方落下来，输入框的位置」）。判据见
                `showWelcomeSuggestions`（与开场标识同一闸）。 */}
            {showWelcomeSuggestions(isEmpty, composerEmpty) && <ThreadSuggestions />}
            </div>
          </ThreadPrimitive.ViewportFooter>
          , footerHost) : null}
          </div>
        </ThreadPrimitive.Viewport>
        <div ref={setFooterHost} className="shrink-0" data-slot="aui_thread-footer-host" />
        {/* 对话宽度手柄（dsh ConversationRoot 同款：左右各一条，拖拽 =
            对称缩放内容宽并持久化；仅对话在屏且**窗口最大化**时渲染——
            新会话 hero 无列；普通态宽度最大且不可调，见 width-handle.tsx） */}
        {!isEmpty &&
          windowMaximized &&
          (['left', 'right'] as const).map((side) => (
            <WidthHandle
              key={side}
              side={side}
              // 让位时的位移/收窄由 panes.css 按 --dsh-column-width 与
              // --dsh-panel-offset 计算（与内容列同源），这里不再传类——
              // 传了就成第二个写入者，两边必然漂移。
              onStart={widthAxis.onHandleStart}
              onDrag={widthAxis.onHandleDrag}
              onCommit={widthAxis.onHandleCommit}
              onEnd={widthAxis.onHandleEnd}
            />
          ))}
        {/* 轮导航器（ZCode ConversationTurnNavigator）：左缘竖条 mini-map，
            悬停预览、点击跳轮；≥864px 容器宽且 ≥2 条 query 才显示 */}
        {!isEmpty && <TurnNavigator />}
        {/* 框选工具条（ZCode ConversationSelectionTooltip）：选中文字浮出
            复制 / 引用到输入框（ZCode 的任务/侧聊动作宿主没有，不放假入口） */}
        {!isEmpty && <SelectionToolbar />}
        {/* 会话内查找（ZCode TaskFindDialog）：Ctrl/Cmd+F，CSS Custom
            Highlight 高亮，n/m 计数 + ↑↓ 导航 */}
        <ConversationFind />
      </div>
    </ThreadPrimitive.Root>
  );
};

const ThreadMessage: FC = memo(function ThreadMessage() {
  const { AssistantMessage: AssistantMessageComponent = AssistantMessage } =
    useContext(ThreadComponentsContext);
  const role = useAuiState((s) => s.message.role);
  const isEditing = useAuiState((s) => s.message.composer.isEditing);
  const isSpoken = useAuiState((s) => s.message.metadata.modality === "voice");
  // **空 assistant 消息整条不渲染**（2026-11-02）：`RUN_STARTED` 无条件
  // push 一条 `content: ''` 的 assistant 消息占位；run 直接失败（如
  // SESSION_PERSISTENCE_FAILED / provider 401）时它永远拿不到内容，却仍
  // 占一整条气泡的高度（-mb-7.5/pb-7.5 + footer），视觉上就是"ai 没回复
  // 却留了一块空行"。等第一个 part 到达再渲染（流式首 token 前由底部
  // thinking indicator 表达"在跑"）。
  const hasParts = useAuiState((s) => s.message.parts.length > 0);

  if (isEditing) return <EditComposer />;
  if (isSpoken) return <SpokenMessage />;
  if (role === "user") return <UserMessage />;
  if (!hasParts) return null;
  return <AssistantMessageComponent />;
});
type VoiceRunPosition = "single" | "start" | "middle" | "end";

const useVoiceRunPosition = (): VoiceRunPosition =>
  useAuiState((s) => {
    const before =
      s.thread.messages[s.message.index - 1]?.metadata.modality === "voice";
    const after =
      s.thread.messages[s.message.index + 1]?.metadata.modality === "voice";
    if (before) return after ? "middle" : "end";
    return after ? "start" : "single";
  });

const SpokenText: TextMessagePartComponent = ({ text }) => (
  <p className="aui-spoken-message-text m-0">{text}</p>
);

const SpokenMessage: FC = () => {
  const role = useAuiState((s) => s.message.role);
  const position = useVoiceRunPosition();
  const isSpeaking = useAuiState(
    (s) =>
      s.message.role === "assistant" && s.message.status?.type === "running",
  );
  const opensExchange = position === "start" || position === "single";

  return (
    <MessagePrimitive.Root
      data-slot="aui_spoken-message-root"
      data-role={role}
      data-voice-run={position}
      className={cn(
        "aui-spoken-message bg-muted/40 mx-2 px-3 py-1.5 [contain-intrinsic-size:auto_48px] [content-visibility:auto]",
        position === "single" && "rounded-xl py-2",
        position === "start" && "rounded-t-xl pt-2",
        position === "middle" && "-mt-6",
        position === "end" && "-mt-6 rounded-b-xl pb-2",
      )}
    >
      {opensExchange && (
        <div
          data-slot="aui_spoken-exchange-header"
          className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-xs"
        >
          <PhoneIcon className="size-[var(--size-icon-sm)]" aria-hidden />
          <span>Voice conversation</span>
        </div>
      )}
      <div
        data-slot="aui_spoken-message-content"
        className="text-foreground flex items-start gap-2 text-sm leading-relaxed"
      >
        <span className="text-muted-foreground mt-1 shrink-0" aria-hidden>
          {role === "user" ? (
            <MicIcon className="size-[var(--size-icon-md)]" />
          ) : (
            <AudioLinesIcon className="size-[var(--size-icon-md)]" />
          )}
        </span>
        <span className="sr-only">
          {role === "user" ? "You said" : "Assistant said"}
        </span>
        <div className="min-w-0 flex-1 wrap-break-word">
          <MessagePrimitive.Parts components={{ Text: SpokenText }} />
          {isSpeaking && (
            <span
              data-slot="aui_spoken-message-indicator"
              role="status"
              className="text-muted-foreground ms-1 animate-pulse font-sans"
              aria-label="Assistant is speaking"
            >
              ●
            </span>
          )}
        </div>
        <SpokenActionBar />
      </div>
    </MessagePrimitive.Root>
  );
};

const SpokenActionBar: FC = () => {
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      autohide="always"
      className="aui-spoken-action-bar text-muted-foreground flex shrink-0 gap-1"
    >
      <ActionBarPrimitive.Copy asChild>
        <TooltipIconButton tooltip="Copy" className="size-[24px]">
          <AuiIf condition={(s) => s.message.isCopied}>
            <CheckIcon className="size-[14px] animate-in zoom-in-50 fade-in duration-200 ease-out" />
          </AuiIf>
          <AuiIf condition={(s) => !s.message.isCopied}>
            <CopyIcon className="size-[14px] animate-in zoom-in-75 fade-in duration-150" />
          </AuiIf>
        </TooltipIconButton>
      </ActionBarPrimitive.Copy>
    </ActionBarPrimitive.Root>
  );
};

const ThreadScrollToBottom: FC = () => {
  return (
    <ThreadPrimitive.ScrollToBottom asChild>
      <TooltipIconButton
        tooltip="Scroll to bottom"
        variant="outline"
        // 位置 = **输入框的右上角**（用户 2026-11-28："参考一下 dsh 的代码，
        // 它就是放在输入框的右上角，不是中间"）。DSH 的 `toBottomSlot` 是
        // 滚动列表末端的 sticky 槽：`justify-content: flex-end` +
        // `padding-right: (100% − 对话内容宽)/2`，再抬到输入卡上方——
        // 等价于此处的 `right-4`（footer 内层是 px-4 的内容列）+ `-top-12`
        // （输入卡上方 12 单位）。此前是 `self-center`（中间）。
        className="aui-thread-scroll-to-bottom dark:border-border dark:bg-background dark:hover:bg-accent absolute -top-12 right-4 z-10 rounded-full p-4 disabled:invisible"
      >
        <ArrowDownIcon />
      </TooltipIconButton>
    </ThreadPrimitive.ScrollToBottom>
  );
};

const ThreadSuggestions: FC = () => {
  return (
    <div className="aui-thread-welcome-suggestions flex w-full flex-col">
      <ThreadPrimitive.Suggestions>
        {() => <ThreadSuggestionItem />}
      </ThreadPrimitive.Suggestions>
    </div>
  );
};

const ThreadSuggestionItem: FC = () => {
  return (
    <div className="aui-thread-welcome-suggestion-display fade-in slide-in-from-bottom-2 animate-in fill-mode-both duration-200">
      <SuggestionPrimitive.Trigger send asChild>
        <button
          type="button"
          className="aui-thread-welcome-suggestion group hover:bg-foreground/[0.03] focus-visible:ring-ring/50 flex w-full items-baseline gap-2.5 rounded-md px-2 py-2 text-start text-sm transition-colors outline-none focus-visible:ring-1 motion-reduce:transition-none"
        >
          <span
            aria-hidden
            className="text-muted-foreground/60 group-hover:text-foreground font-mono text-xs transition-colors motion-reduce:transition-none"
          >
            {">"}
          </span>
          <span className="min-w-0 flex-1 truncate">
            <SuggestionPrimitive.Title className="aui-thread-welcome-suggestion-text-1 text-foreground" />{" "}
            <SuggestionPrimitive.Description className="aui-thread-welcome-suggestion-text-2 text-muted-foreground empty:hidden" />
          </span>
        </button>
      </SuggestionPrimitive.Trigger>
    </div>
  );
};

const MessageError: FC = () => {
  return (
    <MessagePrimitive.Error>
        <ErrorPrimitive.Root className="aui-message-error-root bg-destructive/10 text-destructive dark:bg-destructive/5 mt-2 rounded-md p-3 text-sm dark:text-red-200">
        <ErrorPrimitive.Message className="aui-message-error-message line-clamp-2" />
      </ErrorPrimitive.Root>
    </MessagePrimitive.Error>
  );
};

// 朗读能力门（模块级判定一次）：无语音引擎环境不渲染朗读钮（runtime 侧
// 同门：适配器不注册 → capabilities.speech=false）
const speechSupported = ensureSpeechSupportLogged();

// ── read-aloud（官方元素）：朗读当前消息 ───────────────────────────────
// 播放走核心管道（aui.message.speak/stopSpeaking → runtime adapters.speech
// 的 BoundarySpeechSynthesisAdapter），进度 = speechProgressBridge 的
// boundary charIndex → 词下标映射（segmentSpeechWords：CJK 逐字、其余
// 整段；部分引擎不发 boundary——进度停在起点，播放本身不受影响，诚实
// 不伪造）。elapsed = 朗读计时；duration 传 "–"（Web Speech 不暴露合成
// 时长，不估算）。变速 = 以新 rate 重读（utterance 的 rate 在创建时固定，
// 运行中不可变——诚实于引擎能力）。暂停不支持：Web Speech 的 Utterance
// 接口无 pause/resume 钩子，toggle = 停止/重新开始。
const ReadAloudPanel: FC<{ className?: string }> = ({ className }) => {
  const aui = useAui();
  const text = aui.message.getCopyText();
  const words = useMemo(() => segmentSpeechWords(text ?? ""), [text]);
  // 播放态：bridge 记录"正在读的全文"——与本消息文本一致才算在读本消息
  // （另一消息朗读中时本面板显示未播放）
  const playing = useStore(speechProgressBridge, (s) => s.playing && s.text === text);
  const spokenIndex = useStore(speechProgressBridge, (s) =>
    s.text === text ? wordIndexAt(words, s.charIndex) : 0,
  );
  const [rate, setRate] = useState<number>(() => getSpeechRate());
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    if (!playing) return;
    setElapsedSec(0);
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [playing]);
  if (!text || words.length === 0) return null;
  const elapsed = `${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, "0")}`;

  const onToggle = () => {
    if (playing) {
      try {
        aui.message.stopSpeaking();
      } catch (e) {
        // 竞态（朗读恰在点击前结束）：错误可见，不中断面板
        console.error("[aui] 停止朗读失败", e);
      }
      return;
    }
    aui.message.speak();
  };

  const onRateChange = () => {
    const idx = SPEECH_RATES.indexOf(rate);
    const next = SPEECH_RATES[(idx + 1) % SPEECH_RATES.length] ?? SPEECH_RATES[0]!;
    setRate(next);
    setSpeechRate(next);
    if (playing) {
      // 变速重读：先停（若仍在读本消息）再以新 rate 从头合成
      const st = speechProgressBridge.getState();
      if (st.playing && st.text === text) {
        try {
          aui.message.stopSpeaking();
        } catch (e) {
          console.error("[aui] 变速停止朗读失败", e);
        }
      }
      aui.message.speak();
    }
  };

  return (
    <ReadAloud
      data-slot="aui_read-aloud"
      words={words.map((w) => w.word)}
      spokenIndex={Math.max(0, spokenIndex)}
      playing={playing}
      rate={rate}
      elapsed={elapsed}
      duration="–"
      onToggle={onToggle}
      onRateChange={onRateChange}
      className={className}
    />
  );
};

// ── regenerate-menu（官方元素）：换模型重生成 ──────────────────────────
// 模型清单 = model-catalog-store（composer-wired 的 pi_list_models 投影
// 上移共享；目录拉取失败时展开面板重试 load）。onPick =
// aui.message.reload({ runConfig: { custom: { modelOverride } } })——外部
// store runtime 的 startRun 原样透传 runConfig，runtime onReload 探测该
// 键：pi_set_model 成功 → retry_edit → 重发；set_model 失败不重发（错误
// 可见）。只挂最后一条 assistant（ActionBar autohide="not-last"），
// onReload 的 parentId 守卫天然满足。弹层绝对定位锚在触发钮下方（模板
// 默认在流内展开，会把 footer 行撑高）。
const RegenerateMenuWired: FC = () => {
  const aui = useAui();
  const [open, setOpen] = useState(false);
  const entries = useStore(modelCatalogStore, (s) => s.entries);
  const currentId = useStore(modelCatalogStore, (s) => s.currentModel);
  const options = useMemo<readonly RegenerateOption[]>(
    () =>
      toModelOptions(entries).map((o) => ({
        id: o.id,
        label: o.name,
        detail: o.description ?? "",
      })),
    [entries],
  );
  useEffect(() => {
    if (open) void modelCatalogStore.getState().load();
  }, [open]);
  return (
    <RegenerateMenu
      data-slot="aui_regenerate-menu"
      options={options}
      open={open}
      currentId={currentId ?? ""}
      onOpenChange={setOpen}
      onPick={(id) => {
        setOpen(false);
        aui.message.reload({ runConfig: { custom: { modelOverride: id } } });
      }}
      className="relative w-auto [&>*+*]:absolute [&>*+*]:left-0 [&>*+*]:top-full [&>*+*]:z-50 [&>*+*]:mt-1 [&>*+*]:w-60 [&>*+*]:shadow-lg"
    />
  );
};

const AssistantMessage: FC = () => {
  const {
    // 工具渲染默认 = PiToolUI 分流（ZCode 口径：摘要行 + 按需展开正文，
    // bash/powershell 终端、read/ls/image 只读行、grep 系搜索行、
    // edit/write diff、web_search 搜索卡、submit_plan 计划卡、其余
    // presentation 兜底）——消费者传入的 ToolFallback 槽位仍优先
    ToolFallback: ToolFallbackComponent = PiToolUI,
    ReasoningGroup,
    TaskGroup: TaskGroupComponent,
  } = useContext(ThreadComponentsContext);
  // 朗读面板开合（footer 朗读钮 ↔ 消息底部 ReadAloud 面板）
  const [readAloudOpen, setReadAloudOpen] = useState(false);
  const aiIdentity = useAiIdentityName();

  // ── 轮级操作条：一轮只挂一条（2026-11-02，ZCode
  //    `hideAssistantActions={!item.latest}` 同款）────────────────────
  // 一个 turn 里可以有多条 assistant 消息（工具调用前后各一段文本、
  // 重试产生的兄弟段）。此前**每条**都渲染复制/赞踩/分叉/重试，用户在
  // 一个多轮工具的回复下面看到三四排一样的按钮。
  // ZCode 的口径：只有「本轮最后一条有正文的 assistant」挂操作条，
  // 中途段不挂。判定见 `turn-units.ts::isLastContentAssistantOfTurn`
  // ——直接吃 MessageState 数组（它自带 role/parts），不额外 map 一遍。
  const isTurnTail = useAuiState((s) =>
    isLastContentAssistantOfTurn(s.thread.messages, s.message.index),
  );
  const hasParts = useAuiState((s) => s.message.parts.length > 0);

  const ACTION_BAR_PT = "pt-1.5";
  // Keep the action bar inside the contained root's paint box, then cancel its reserved space in flow.
  const ACTION_BAR_HEIGHT = `min-h-7.5 ${ACTION_BAR_PT}`;

  return (
    <MessagePrimitive.Root
      data-slot="aui_assistant-message-root"
      data-role="assistant"
      className={cn(
        "fade-in slide-in-from-bottom-1 animate-in relative duration-150",
        // 只有挂操作条的（轮尾）消息才为 footer 预留 30px——不预留会让
        // 中途段与下一段之间多出一段空气。
        isTurnTail && hasParts && "-mb-7.5 pb-7.5",
      )}
    >
      {/* AI 身份行：头像在**外面**（最左），名字与内容左对齐；名字中线与
          头像中线对齐（h-[40px] + items-center，头像 40px）。 */}
      <div className="flex items-start gap-2.5">
        <AiMessageAvatar />
        <div className="min-w-0 flex-1">
          <div className="flex h-[40px] items-center">
            <span className="text-muted-foreground truncate text-[12px] leading-[18px]">{aiIdentity}</span>
          </div>
        <div
          data-slot="aui_assistant-message-content"
        className="text-foreground text-[length:var(--conversation-text-font-size)] leading-[1.75] wrap-break-word"
      >
        {/* 工作项渲染器（2026-11-07；2026-11-22 接显示开关）：替换
            MessagePrimitive.GroupedParts。ZCode 扫描语义——「显示思考过程」
            关闭时非首条思考在扫描前剔除（conversation-display-store），工具
            族组因此能跨思考行（[思考,bash,思考,bash] → 一个「终端」组）；
            打开时全部思考可见（ZCode 迁移后的默认）。叶子机制与官方逐条
            对齐（part scope / 注册工具 UI / data 渲染器 / indicator），见
            work-parts.aui.tsx 模块头。 */}
        <AssistantWorkParts
          ToolFallback={ToolFallbackComponent}
          ReasoningGroup={ReasoningGroup}
          TaskGroup={TaskGroupComponent}
          turnWorkOwner={isTurnTail}
        />
        <MessageError />
      </div>

      {/* 停滞指示已删（2026-11-15，用户第二次报"两个工作中"）：ZCode 运行态
          只有一个 ChatLoading（orbs + 工作中 + 计时），且挂在输入框上方
          （用户 2026-11-15："工作中不是在输入框上面吗？"）。消息内不再放
          第二个运行提示，也不在消息里重复一份加载位。 */}

      {/* **已删除 run 级工具时间线**（2026-11-02）：GroupedParts 的
          `group-explore/execute/changes` 分支已经渲染了本消息的全部工具行
          （ToolFamilyGroup → 子工具行），再挂一条聚合时间线就是**同一批
          工具调用渲染两遍**（用户："ass上百个消息组件……现在消息显示的有问题"）。
          ZCode 的对照口径：工具只以分组父行 + 子行出现一次，没有额外的
          run 级时间线摘要。 */}

      {/* 停滞指示已删（2026-11-15，用户第二次报"两个工作中"）：ZCode 运行态
          只有一个 ChatLoading（轮尾 orbs + 工作中 + 计时），消息内不再叠
          "仍在工作"——那会让流式期间同时出现两处运行提示。 */}

      {/* run 级 usage（官方 message-timing 元素）——只在最后一条 assistant */}
      <RunTiming />

      {/* 轮尾文件变更汇总（ZCode `ConversationFileSummaryPanel`）：只在
          轮尾消息渲染（isTurnTail 与操作条同门），**排在操作条之前**——
          ZCode 的明确排序理由：summary 在 bar 前面，读起来 summary 才是
          本轮收尾。数据面 turn-file-changes.ts（从本 turn 的工具结果现场
          聚合，不编造）。 */}
      {isTurnTail && hasParts && <TurnFileSummary />}

      <div
        data-slot="aui_assistant-message-footer"
        data-turn-tail={isTurnTail ? "1" : "0"}
        data-has-parts={hasParts ? "1" : "0"}
        // ZCode `ConversationAssistantTextActions`：与正文同 x（无缩进）、
        // 整条 h24、gap4，且默认 opacity-0，悬停 assistant turn 才显形。
        className={cn(
          "flex items-center gap-[4px] opacity-0 transition-opacity group-hover/turn:opacity-100",
          ACTION_BAR_HEIGHT,
        )}
      >
      {/* **空消息不挂操作条**（2026-11-02）：`RUN_STARTED` 会无条件 push
          一条 `content: ''` 的 assistant 消息，run 直接失败（如
          SESSION_PERSISTENCE_FAILED）时这条消息永远拿不到内容，却照样
          渲染复制/赞踩/分叉/重试一排按钮——用户看到的就是"ai 没回复，
          下面还是一串按钮，而且是乱的"。
          ZCode 同判：`latestAssistantTextRow?.state === "complete" &&
          assistantCopyText !== undefined`（没有正文 = 没有操作条）。
          第二道门 `isTurnTail`：一轮只挂一条（中途 assistant 段不挂）。 */}
        <AuiIf condition={(s) => s.message.parts.length > 0 && isTurnTail}>
          <AssistantActionBar
            readAloudOpen={readAloudOpen}
            onReadAloudToggle={() => setReadAloudOpen((o) => !o)}
          />
        </AuiIf>
      </div>

      {/* 朗读面板（官方 read-aloud 元素）：footer 朗读钮展开，挂消息底部 */}
      {readAloudOpen && (
        <ReadAloudPanel className="mt-1 w-full max-w-none rounded-xl" />
      )}
        </div>
      </div>
    </MessagePrimitive.Root>
  );
};

// 消息操作条（官方 message-actions 元素）。顺序照 ZCode
// `ConversationAssistantTextActions`：复制 → 赞 → 踩 → 分叉 → 时间。
// - 重新生成/更多是宿主的补充入口（ZCode 产品面没有 retry 与 `…` 菜单，
//   但宿主已有 regenerate-menu 与 ExportMarkdown 落地，保留在本条后面）。
// - 分叉 = 该轮最后一条 user 消息的 fork 点开新会话（ZCode 的
//   `forkAssistant` 语义）；fork 点未落盘时按钮禁用，不假装可点。
// - 时间放本条末尾（ZCode：只读元数据，不增加可点击区域）。
// feedback 能力未接入（无 FeedbackAdapter）时隐藏反馈钮（aui-hide-reactions，
// overlays.css）——与旧版 AuiIf capabilities.feedback 门控等价。
const MessageTimeLabel: FC = () => {
  const createdAt = useAuiState(
    (s) => s.thread.messages[s.message.index]?.createdAt,
  );
  const label = useMemo(() => {
    if (!(createdAt instanceof Date) || Number.isNaN(createdAt.getTime()))
      return null;
    return new Intl.DateTimeFormat("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(createdAt);
  }, [createdAt]);
  if (!label) return null;
  return (
    <span
      data-slot="aui_message-time"
      // ZCode 实测（9444）：消息时间 12/18、text-foreground-subtlest、
      // 紧跟在动作钮之后（无额外内距）。旧值 0.6875rem（10.3px）+ px-1 偏小偏散。
      className="text-muted-foreground/50 select-none text-[12px] leading-[18px] tabular-nums"
    >
      {label}
    </span>
  );
};

/**
 * 从投影消息 id 解出 **durable entry id**（水合行 id = `msg-<entryId>-user`，
 * 见 pi-hydrate.ts）。乐观行（user- / queued- / run- 前缀）没有 entry id。
 *
 * **2026-11-28 审查 P0-3**：fork 目标此前只有"投影里的 user 序号 + 文本比对"，
 * 而 forkPoints 是**整条分支**的清单、投影只有尾页（256 条，还可能被
 * TRIM_HISTORY 再裁）——长会话里序号必然错位；同文本重复（"继续"）时文本守卫
 * 也放行 → 从**错误的 entry** fork（用户实报"fork 分叉的位置也是错误的"）。
 * 水合行带得动真 entry id，就按 id fork（runtime 的 runFork 已支持 entryId）。
 */
const entryIdFromMessageId = (id: string | undefined): string | undefined => {
  const m = /^msg-(.+)-(user|assistant)$/.exec(id ?? "");
  return m?.[1];
};

/** 本轮分叉目标 = 本 assistant 消息之前最近的一条 user 消息。 */
const useTurnForkTarget = () => {
  const userOrdinal = useAuiState((s) => {
    let count = 0;
    const msgs = s.thread.messages;
    for (let i = 0; i < s.message.index && i < msgs.length; i++) {
      if (msgs[i]?.role === "user") count++;
    }
    return count - 1;
  });
  // **选择器只能返回原始值**（2026-11-29 实机修：返回 `{text, entryId}` 新对象
  // = getSnapshot 永不缓存 → "Maximum update depth exceeded" 整页崩）。拆成
  // 两个原始值选择器，entryId 在组件体里解。
  // 分叉锚点 = **本条 assistant 消息自身**（hermes `onBranchInNewChat(messageId)`
  // 语义：点哪条就从哪条之后分叉）；前一条 user 的消息文本/序号只用于无
  // entry id 时的兜底校验。
  const selfMessageId = useAuiState((s) => s.message.id);
  const messageText = useAuiState((s) => {
    const msgs = s.thread.messages;
    for (let i = s.message.index - 1; i >= 0; i--) {
      const m = msgs[i];
      if (!m || m.role !== "user") continue;
      return typeof m.content === "string"
        ? m.content
        : m.content
            .filter((p): p is { type: "text"; text: string } => p.type === "text")
            .map((p) => p.text)
            .join("");
    }
    return null;
  });
  const forkEntryId = entryIdFromMessageId(selfMessageId);
  const forkable = useStore(branchBridge, (s) => {
    if (userOrdinal < 0 || messageText === null) return false;
    // 有 durable entry id = 直接按 id fork（不依赖可能错位的序号清单）
    if (forkEntryId !== undefined) return true;
    const point = s.forkPoints[userOrdinal];
    return point !== undefined && point.text === messageText;
  });
  const fork = () => {
    if (userOrdinal < 0 || messageText === null) {
      console.error("[aui] fork：无法定位本轮 user 消息的序号/文本——取消");
      return;
    }
    branchBridge.getState().requestFork(userOrdinal, messageText, forkEntryId);
  };
  return { forkable, fork };
};

const AssistantActionBar: FC<{
  readAloudOpen: boolean;
  onReadAloudToggle: () => void;
}> = ({ readAloudOpen, onReadAloudToggle }) => {
  const aui = useAui();
  const isCopied = useAuiState((s) => s.message.isCopied);
  const feedbackEnabled = useAuiState((s) => s.thread.capabilities.feedback);
  const { forkable, fork } = useTurnForkTarget();
  const [reaction, setReaction] = useState<Reaction>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);
  /** 隐藏的官方 ExportMarkdown 触发器：菜单项先补全历史，再程序化点击它。 */
  const exportTriggerRef = useRef<HTMLButtonElement | null>(null);
  useEffect(
    () => () => {
      if (copiedTimerRef.current !== undefined)
        clearTimeout(copiedTimerRef.current);
    },
    [],
  );

  const onCopy = () => {
    const text = aui.message.getCopyText();
    if (!text) return;
    // 与官方 useActionBarCopy 同语义：写入成功才点亮 copied，3s 后回落；
    // 失败 console.error 可见（不装作已复制）
    navigator.clipboard
      .writeText(text)
      .then(() => {
        aui.message.setIsCopied(true);
        if (copiedTimerRef.current !== undefined)
          clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => {
          copiedTimerRef.current = undefined;
          aui.message.setIsCopied(false);
        }, 3000);
      })
      .catch((e) => console.error("[aui] 复制失败", e));
  };

  const onReactionChange = (r: Reaction) => {
    if (!feedbackEnabled) {
      console.error("[aui] feedback 能力未接入（无 FeedbackAdapter），反馈未提交");
      return;
    }
    setReaction(r);
    // Reaction("up"/"down") → submitFeedback("positive"/"negative")
    if (r) aui.message.submitFeedback({ type: r === "up" ? "positive" : "negative" });
  };

  const onMore = () => {
    // 模板的 More 是回调式按钮——经隐藏的 ActionBarMorePrimitive.Trigger
    // 复用官方 ExportMarkdown 弹层（display:none 元素可程序化 click）
    moreTriggerRef.current?.click();
  };

  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      // ZCode 实测（9444）：动作条**常驻 DOM、悬停才显示**
      // （`opacity-0 group-hover/assistant-turn:opacity-100`）。
      // autohide="always" 在 assistant-ui 里是**卸载**（Root 直接 return null），
      // 悬停时整行高度会跳一下，没有淡入——故用 never + CSS 透明度。
      autohide="never"
      className="aui-assistant-action-bar-root text-muted-foreground col-start-3 row-start-2 flex items-center gap-1 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover/turn:opacity-100"
    >
      <MessageActions
        copied={isCopied}
        reaction={reaction}
        regenerating={false}
        onCopy={onCopy}
        onReactionChange={onReactionChange}
        onMore={onMore}
        onFork={fork}
        forkable={forkable}
        className={cn(!feedbackEnabled && "aui-hide-reactions")}
      />
      {/* 换模型重生成（官方 regenerate-menu 元素）：reload 带
          runConfig.custom.modelOverride → runtime onReload 探测后
          pi_set_model + 重发。图标 = Shuffle（与「重新生成」的 ↻ 区分）。 */}
      <RegenerateMenuWired />
      {/* 朗读（官方 read-aloud 元素入口）：无语音引擎环境隐藏（能力门） */}
      {speechSupported && (
        <TooltipIconButton
          tooltip={readAloudOpen ? "关闭朗读" : "朗读"}
          aria-pressed={readAloudOpen}
          onClick={onReadAloudToggle}
        >
          <Volume2Icon className="size-[14px]" />
        </TooltipIconButton>
      )}
      <ActionBarMorePrimitive.Root>
        <ActionBarMorePrimitive.Trigger asChild>
          <button
            ref={moreTriggerRef}
            type="button"
            aria-label="More response actions"
            className="hidden"
          />
        </ActionBarMorePrimitive.Trigger>
        <ActionBarMorePrimitive.Content
          side="bottom"
          align="start"
          sideOffset={6}
          className="aui-action-bar-more-content bg-popover text-popover-foreground data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:animate-out data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 min-w-[8rem] overflow-hidden rounded-xl p-1.5 shadow-(--shadow-pop)"
        >
          {/* 导出：Tail 水合后 store 只有尾部一页——先补全历史再触发官方导出
              （导出是显式全量消费面，不允许无声截断）。 */}
          <ActionBarMorePrimitive.Item
            className="aui-action-bar-more-item hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none"
            onClick={() => {
              void ensureFullTranscript()
                .catch((e) => console.error('[export] 全量历史加载失败——按已加载内容导出', e))
                .finally(() => exportTriggerRef.current?.click())
            }}
          >
            <DownloadIcon className="size-[var(--size-icon-lg)]" />
            Export as Markdown
          </ActionBarMorePrimitive.Item>
        </ActionBarMorePrimitive.Content>
      </ActionBarMorePrimitive.Root>
      {/* 官方导出按钮藏在 DOM 里，由「Export as Markdown」菜单项在补全历史后
          程序化触发（Tail 水合后 store 只有尾部一页，不能让导出静默截断）。 */}
      <span aria-hidden="true" className="hidden">
        <ActionBarPrimitive.ExportMarkdown asChild>
          <button ref={exportTriggerRef} tabIndex={-1} type="button" />
        </ActionBarPrimitive.ExportMarkdown>
      </span>
      {/* 时间放**整条末尾**（ZCode 口径：只读元数据，跟在所有操作之后；
          原先夹在操作钮中间，用户实报"时间位置不对/像在上面"2026-11-15）。 */}
      <MessageTimeLabel />
    </ActionBarPrimitive.Root>
  );
};

const UserFilePart: FileMessagePartComponent = (part) => (
  <div data-slot="aui_user-message-file" className="py-1">
    <File {...part} />
  </div>
);

// 用户文本（assistant-ui 官方 elements/directive-text + 宿主 formatter）：
// `@name` 渲染成 mention chip（hermes rich-editor 序列化 chip 的最小对偶；
// 组件本体跟 aui 上游走，glue 见 directive-text-host.tsx）。
const UserTextPart: TextMessagePartComponent = (part) => (
  <UserDirectiveText text={part.text} />
);

// ── 消息级变体切换（retry 语义，官方 message-branches 模板）──────────
// 挂**user 消息** footer：pi 的分支模型是"从分叉点 user turn 长出的续接
// 分支"（每条分支以各自的新 user 消息开头——retry_edit 把叶移到该 user
// turn 的父级，重发即兄弟；fork 点之后的多条线同理），不是"同一 user 的
// 多个 assistant 回复"，所以变体条的正确锚点是分叉点那条 user 消息。
// 显示条件：本条 user 消息的 entryId（经 forkPoints 序号映射）===
// branches.forkPointId 且分支数 > 1。切换 = pi_switch_branch（runtime
// 执行器：守卫 + 重水合）。会话级 fork（新会话文件）在 SessionLineBar /
// 侧栏，两种语义不共用一个件。
const MessageVariantPicker: FC = () => {
  const userOrdinal = useAuiState((s) => {
    let count = 0;
    const msgs = s.thread.messages;
    for (let i = 0; i <= s.message.index && i < msgs.length; i++) {
      if (msgs[i]?.role === "user") count++;
    }
    return count - 1;
  });
  // 选择器只取稳定引用（zustand v5 Object.is 比较——选择器里返回新对象
  // 会无限重渲），视图在组件体计算并 memo
  const branches = useStore(branchBridge, (s) => s.branches);
  const forkPoints = useStore(branchBridge, (s) => s.forkPoints);
  // 自身消息 id 就是 durable entry id（水合行）→ 优先；否则退回序号清单。
  // 走 useAuiState 读（非 getState）——选择器要跟着消息身份重渲。
  const selfMessageId = useAuiState((s) => s.message.id);
  const entryId =
    entryIdFromMessageId(selfMessageId) ??
    (userOrdinal >= 0 ? forkPoints[userOrdinal]?.entryId : undefined);
  const view = useMemo(() => {
    if (!entryId || !branches) return null;
    if (branches.forkPointId !== entryId || branches.branches.length < 2)
      return null;
    return toBranchPickerView(branches);
  }, [entryId, branches]);
  if (!view) return null;
  return (
    <MessageBranches
      data-slot="aui-message-variant-picker"
      variants={view.variants}
      index={view.index}
      onIndexChange={(index) => {
        const leaf = branchBridge.getState().branches?.branches[index];
        if (!leaf) {
          console.error(`[aui] 变体选择越界（index=${index}）——忽略`);
          return;
        }
        branchBridge.getState().requestSwitch(leaf.leafId);
      }}
      className="max-w-none"
    />
  );
};

const UserImagePart: ImageMessagePartComponent = (part) => (
  <div data-slot="aui_user-message-image" className="py-1">
    <Image {...part} />
  </div>
);

const UserMessage: FC = memo(function UserMessage() {
  const userIdentity = useUserIdentityName()
  const bubbleOutline = useStore(appearanceStore, (s) => s.bubbleOutline)
  return (
    <MessagePrimitive.Root
      data-slot="aui_user-message-root"
      className="group/user-row fade-in slide-in-from-bottom-1 animate-in grid auto-rows-auto grid-cols-[minmax(72px,1fr)_minmax(0,auto)_auto] content-start gap-x-2 gap-y-2 duration-150 [&:where(>*)]:col-start-2"
      data-role="user"
    >
      {/* 身份行：名字与内容同边（右对齐到气泡右缘），头像在**外面**（更右），
          两者中线对齐（h-[40px] + items-center，头像 40px）。用户 2026-11-23：
          "名字的文字和内容分别左右对齐，头像应该在外面"。 */}
      <div className="col-start-2 row-start-1 flex h-[40px] min-w-0 items-center justify-end">
        <span className="text-muted-foreground truncate whitespace-nowrap text-[12px] leading-[18px]">
          {userIdentity}
        </span>
      </div>
      <div className="col-start-3 row-start-1">
        <UserMessageAvatar />
      </div>

      <UserMessageAttachments />

      <div className="aui-user-message-content-wrapper col-start-2 min-w-0">
        {/* ZCode 实测（9444）：气泡四角统一 24px、无描边、py-12/px-16、
            text-ui-base 14/21。此前照旧版记的 24 + top-right 6 与 1px 描边
            都和现状不符（现在 ZCode 的 rounded-tr-xs 被 rounded-xl 覆盖，
            border 宽度为 0）。 */}
        <div className={`aui-user-message-content rounded-[24px] ${bubbleOutline ? "border border-(--stroke-soft)" : "border border-transparent"} bg-(--dt-user-bubble) px-[16px] py-[12px] text-[length:var(--conversation-text-font-size)] leading-[1.5] text-foreground wrap-break-word empty:hidden`}>
          <MessagePrimitive.Parts
            components={{
              File: UserFilePart,
              Image: UserImagePart,
              Quote: QuoteBlock,
              Text: UserTextPart,
            }}
          />
        </div>
      </div>

      {/* 用户消息操作条（复制/编辑）：**气泡下方、右对齐**（ZCode
          `ConversationRowView` 的 user row 同款——RowShell 是
          `flex flex-col items-end`，MessageActions 直接排在气泡之后）。
          旧实现在气泡左侧垂直居中（`absolute start-0 top-1/2
          -translate-x-full`），鼠标要先移到气泡左边才找得到，与 ZCode 不符。 */}
      <div
        data-slot="aui_user-action-bar"
        className="col-start-2 mt-1 flex items-center justify-end gap-1"
      >
        <UserActionBar />
      </div>

      {/* 变体条独立成行：限定在气泡所在列（col-start-2）并跟随气泡右缘
          （justify-end）——col-span-full 会铺满整行，长变体文本从行左缘起
          排，视觉上挂在气泡左侧。empty:hidden：无变体时不占一行网格间隙。 */}
      <div
        data-slot="aui_user-branch-picker"
        className="col-start-2 mt-1 flex justify-end empty:hidden"
      >
        <MessageVariantPicker />
      </div>
    </MessagePrimitive.Root>
  );
});

const UserActionBar: FC = () => {
  const aui = useAui();
  // 复制（ZCode user hover 条=复制+编辑——补齐 Copy；copied 态 1.5s 复位，
  // 失败 console.error 可见）
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(
    () => () => {
      if (copiedTimerRef.current !== undefined)
        clearTimeout(copiedTimerRef.current);
    },
    [],
  );
  const onCopy = () => {
    const text = aui.message.getCopyText();
    if (!text) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        if (copiedTimerRef.current !== undefined)
          clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => {
          copiedTimerRef.current = undefined;
          setCopied(false);
        }, 1500);
      })
      .catch((e) => console.error("[aui] 用户消息复制失败", e));
  };
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      // ZCode 的用户消息操作条**常驻 DOM、悬停才显示**（`opacity-0
      // group-hover/user-row:opacity-100`），不看它是不是最后一条。
      // autohide="always" 在 assistant-ui 里是卸载（悬停时行高跳变），
      // 与 assistant 条同一处理：never + CSS 透明度。
      autohide="never"
      // ZCode `MessageActions` 是**横排**（复制 → 编辑），旧实现 `flex-col`
      // 把两枚钮竖着叠在气泡左侧。
      className="aui-user-action-bar-root text-muted-foreground mt-[4px] flex items-center gap-[4px] opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover/user-row:opacity-100"
    >
      <TooltipIconButton
        tooltip={copied ? "已复制" : "复制"}
        className="aui-user-action-copy"
        onClick={onCopy}
      >
        {copied ? (
          <CheckIcon className="size-[14px]" />
        ) : (
          <CopyIcon className="size-[14px]" />
        )}
      </TooltipIconButton>
      <ActionBarPrimitive.Edit asChild>
        <TooltipIconButton tooltip="编辑" className="aui-user-action-edit">
          <PencilIcon className="size-[14px]" />
        </TooltipIconButton>
      </ActionBarPrimitive.Edit>
    </ActionBarPrimitive.Root>
  );
};

const EditComposer: FC = () => {
  return (
    <MessagePrimitive.Root
      data-slot="aui_edit-composer-wrapper"
      className="flex flex-col px-2 [contain-intrinsic-size:auto_200px] [content-visibility:auto]"
    >
      <ComposerPrimitive.Root className="aui-edit-composer-root border-foreground/10 focus-within:border-foreground/25 ms-auto flex w-full max-w-[85%] cursor-text flex-col rounded-(--composer-radius) border bg-(--composer-bg) transition-[border-color]">
        <ComposerPrimitive.Input
          className="aui-edit-composer-input text-foreground min-h-14 w-full resize-none bg-transparent px-4 pt-3 pb-1 text-base outline-none"
          autoFocus
        />
        <div className="aui-edit-composer-footer mx-2.5 mb-2.5 flex items-center gap-1.5 self-end">
          <ComposerPrimitive.Cancel asChild>
            <Button variant="ghost" size="sm" className="h-8 px-3">
              Cancel
            </Button>
          </ComposerPrimitive.Cancel>
          <ComposerPrimitive.Send asChild>
            <Button size="sm" className="h-8 px-3">
              Update
            </Button>
          </ComposerPrimitive.Send>
        </div>
      </ComposerPrimitive.Root>
    </MessagePrimitive.Root>
  );
};

const BranchPicker: FC<BranchPickerPrimitive.Root.Props> = ({
  className,
  ...rest
}) => {
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      className={cn(
        "aui-branch-picker-root text-muted-foreground -ms-2 me-2 inline-flex items-center text-xs",
        className,
      )}
      {...rest}
    >
      <BranchPickerPrimitive.Previous asChild>
        <TooltipIconButton tooltip="Previous">
          <ChevronLeftIcon />
        </TooltipIconButton>
      </BranchPickerPrimitive.Previous>
      <span className="aui-branch-picker-state font-medium">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <BranchPickerPrimitive.Next asChild>
        <TooltipIconButton tooltip="Next">
          <ChevronRightIcon />
        </TooltipIconButton>
      </BranchPickerPrimitive.Next>
    </BranchPickerPrimitive.Root>
  );
};
