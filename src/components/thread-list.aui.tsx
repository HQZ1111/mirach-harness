"use client";

import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  AuiIf,
  ThreadListItemPrimitive,
  ThreadListPrimitive,
  useAui,
  useAuiState,
} from "@assistant-ui/react"
import {
  ActivityIcon,
  ArchiveIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClipboardIcon,
  ClockIcon,
  DownloadIcon,
  FolderIcon,
  GitForkIcon,
  HashIcon,
  InboxIcon,
  GripVerticalIcon,
  ListFilterIcon,
  MailIcon,
  MailOpenIcon,
  MoreVerticalIcon,
  PencilIcon,
  UserIcon,
  UsersIcon,
  PinIcon,
  PlusIcon,
  RotateCcwIcon,
  SearchIcon,
  TrashIcon,
  XIcon,
} from "lucide-react"
import {
  createContext,
  forwardRef,
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type FC,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"
import { ContextMenu as ContextMenuPrimitive } from "radix-ui";
import { useStore } from "zustand";
import { KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";

import { branchBridge } from "@/components/assistant-ui/branch-store";
import { mainViewStore } from "@/components/panes/main-view-store";
import { approvalBridge } from "@/components/assistant-ui/approval-bridge";
import {
  isRowUnread,
  sessionCatalog,
  sessionRawTitle,
  useSessionArchive,
  useSessionManage,
  useSessionUnread,
  type SessionRowGroup,
} from "@/components/panes/session-manage/session-catalog";
import { prefetchTranscriptPeek } from "@/components/assistant-ui/transcript-paging";
import { botChatPaths, botDisplayName, botsStore, DEFAULT_BOT_AVATAR, DEFAULT_BOT_NAME, useBotsStore } from "@/components/panes/hub/bots-store";
import { switchProfileBridge, useActiveProfile } from "@/components/panes/session-manage/active-profile-bridge";
import { isBotModePlumbingTitle, useHiddenSessions } from "@/components/panes/hub/hidden-sessions";
import { selectBotsRoster } from "@/plugins/bots-selection-bridge";
import { useBotsFeatureDesired } from "@/plugins/bots-gate";
import {
  projectSessionActions,
  type SessionActionId,
} from "@/components/panes/session-manage/session-actions";
import { DeleteSessionDialog, RenameSessionDialog } from "@/components/panes/session-manage/session-dialogs";
import { openSessionTabBridge } from "@/components/panes/session-manage/session-tab-bridge";
import { startSessionRowDrag } from "@/components/panes/session-manage/session-drag";
import { isCrossPaneRelease } from "@/components/panes/session-manage/cross-pane-release";
import { SessionListHoverPill } from "@/components/panes/session-manage/SessionListHoverPill";
import { VIRTUALIZE_THRESHOLD, VirtualSessionList } from "@/components/panes/session-manage/virtual-session-list";
import { ReorderableList, useSortableBindings } from "@/components/panes/session-manage/reorderable-list";
import {
  requestGroupToggle,
  useCollapsingGroups,
  useJustExpandedGroups,
} from "@/components/panes/session-manage/deferred-collapse";
import { buildSessionFigures } from "@/components/panes/session-manage/session-figures"
import { exportSessionHtml } from "@/components/panes/session-manage/session-export";
import {
  buildSessionDisplay,
  buildSessionSearch,
  matchesTitleSearch,
  workspaceGroupLabel,
} from "@/components/panes/session-manage/session-display";
import {
  commitRecentMove,
  diffArrayMove,
  moveBefore,
  type SessionRowMeta,
} from "@/components/panes/session-manage/session-order";
import { resolveSessionRowClick } from "@/components/panes/session-manage/session-row-gesture";
import type { SessionListRow } from "@/components/panes/session-manage/session-date-groups";
import {
  formatMessageTimestamp,
  parseTimestampMs,
  sessionRowAge,
  THREAD_TIME_LABELS,
} from "@/components/panes/session-manage/session-time";
import { sessionUsageStore, useSessionUsage } from "@/components/panes/session-manage/session-usage";
import { sessionWork } from '@/components/assistant-ui/session-work-store';
import { approvalQueue } from '@/components/assistant-ui/approval-queue';
import { useHostT } from '@/i18n/host';
import { sessionThreadKey } from '@/components/assistant-ui/session-thread-key';
import {
  sessionStatusBucket,
  STATUS_BUCKET_LABELS,
  STATUS_DOT_CLASS,
  type SessionStatusBucket,
} from "@/components/panes/session-manage/session-status";
import {
  effectiveOrdering,
  filterByStatus,
  isSidebarViewCustomized,
  sidebarViewStore,
  useSidebarView,
  type SidebarGroupingMode,
  type SidebarRowMeta,
  type SidebarSortKey,
} from "@/components/panes/session-manage/sidebar-view";
import { Tooltip } from "@/components/motion/tooltip";
import {
  ContextMenu,
  ContextMenuAnchor,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/motion/context-menu";

/**
 * 会话侧栏（左栏会话列表）——hermes app/chat/sidebar 一链到底对齐版：
 * 行布局/hover 钮/⋯ 菜单/右键上下文菜单/分组结构（已置顶 + 会话 + 分组
 * 分隔线 + 桶折叠）/搜索（结果段）/新建入口（段头 hover ＋）/段头侧栏
 * 选项钮（hermes SidebarFilterMenu 的用户截图 1-14 项逐行对齐：分组/排序/
 * 显示/收件箱样式/配置档案栏 + 筛选组（状态/拉取请求/配置档案/全部配置
 * 档案/已归档）+ 全部折叠/全部标记为已读；sidebar-view.ts 持选项状态，
 * session-status.ts 持五桶判定）/激活态/⇧+点击置顶/重命名与删除确认弹层。
 * 菜单项清单与顺序 = session-actions.ts 的纯投影（⋯ 与右键同源，hermes
 * actions-menu 体系）；文案逐字取 hermes zh catalog。
 */

// ── 行拖拽提交的上下文（分区 → 组 → 提交通道）─────────────────────────────

interface SessionListCtxValue {
  /** 该行所在列表组（置顶/会话/搜索——dnd-kit 让位轮后仅存渲染语义；
   *  拖拽机器不再消费它，搜索段无 bindings 即不可排）。 */
  group: SessionRowGroup | "search";
  /** 该行的展示元数据（SessionRowMeta 投影——figures/未读/归档/导出从
   *  这里读，行组件不再各自订阅 threadItems）。 */
  meta?: SessionRowMeta;
  /** fork 分支干（`├─ `/`└─ `；hermes session-branch-tree 同款，缺省 = 顶层行）。 */
  branchStem?: string;
  commitListMove(sessionId: string, group: SessionRowGroup, beforeId: string | null): void;
}

const SessionListContext = createContext<SessionListCtxValue | null>(null);

/**
 * 逐行的 SessionListContext 作用域（2026-11-19 性能轮）。
 *
 * 原先行工厂里内联 `value={{ ...ctxValue, group, meta }}` 每次列表重渲染都
 * 换引用 → **每一行**的 context 消费者全部重渲染（切会话实测：30 行 ×
 * Radix tooltip/Presence ref 链 + 每行的重命名/删除对话框骨架 ≈ 静默
 * 150-250ms，且 Radix 的 `getAnimationName` 被放大到 75ms）。把合并值挪进
 * 带 useMemo 的组件后，值只在 group/meta（rowMetaCache 缓存，未变行同引用）
 * 变化时才换——未变的行不再跟着列表重渲染。
 */
const SessionRowScope: FC<{
  group: SessionListCtxValue["group"];
  meta?: SessionRowMeta;
  branchStem?: string;
  children: ReactNode;
}> = ({ group, meta, branchStem, children }) => {
  const parent = useContext(SessionListContext);
  const value = useMemo<SessionListCtxValue>(
    () => ({ ...(parent ?? ({} as SessionListCtxValue)), group, meta, branchStem }),
    [parent, group, meta, branchStem],
  );
  return <SessionListContext.Provider value={value}>{children}</SessionListContext.Provider>;
};

// ── 顶部壳：搜索行（hermes SearchField 形制）───────────────────────────────

export const ThreadList: FC = () => {
  const t = useHostT();
  const [search, setSearch] = useState("");
  // 密度（侧栏选项钮）：data-density 是行几何令牌（--tl-row-min-h 等，
  // panes.css）的载体，行规则只引用变量。
  const density = useSidebarView((s) => s.density);
  // dnd-kit 传感器（hermes sidebar/index.tsx:506-509 逐值）：PointerSensor
  // 距离阈值 6px（阈值内松开 = 普通点击，切会话/置顶手势照常）+
  // KeyboardSensor（把手聚焦后空格拿起、方向键移动——坐标用 sortable 键盘序）。
  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  return (
    <ThreadListRoot className="flex h-full min-h-0 flex-col bg-transparent" data-density={density}>
      <div className="shrink-0 pb-1 pt-1" style={{ paddingLeft: 'var(--rail-search-inset)', paddingRight: 'var(--rail-search-inset)' }}>
        <ThreadListSearch aria-label={t('搜索会话')} onValueChange={setSearch} value={search} />
      </div>
      {/* 左右边距 30px（用户 2026-10-14 改定）：容器槽位 = 30 − 行触发器
          内距 7.5px，行内文字线合成 30 —— hermes SidebarContent 同款分层。
          数据-可排序滚动容器 = 拖拽边缘自动滚的容器标记（拖拽中指针近
          上/下缘按帧滚动，浏览器钳在真实边界——到顶/到底自动停）。 */}
      <ThreadListItems
        className="min-h-0 flex-1 overflow-y-auto pb-2"
        style={{ paddingLeft: 'var(--rail-list-inset)', paddingRight: 'var(--rail-list-inset)' }}
        data-sortable-scroll-container=""
        dndSensors={dndSensors}
        searchQuery={search}
      />
    </ThreadListRoot>
  );
};

/**
 * 搜索框（hermes components/ui/search-field.tsx 照抄）：无边框、下划线式——
 * 平时淡（30%），focus 实；有值出 ✕ 清除钮（aria「清除搜索」）。占位文案
 * hermes zh：搜索会话…。匹配为标题子串（pi 无服务端全文检索——不适用面，
 * 见交接报告）。
 */
export const ThreadListSearch = forwardRef<
  HTMLInputElement,
  Omit<ComponentPropsWithoutRef<typeof Input>, "value" | "onChange" | "size" | "prefix" | "suffix" | "containerClassName"> & {
    value: string;
    onValueChange: (value: string) => void;
  }
>(({ className, value, onValueChange, ...props }, ref) => {
  const t = useHostT();
  return (
    <div
      className={cn(
        "border-transparent inline-flex max-w-full min-w-0 items-center gap-1.5 border-b px-0.5 transition-[color,border-color,opacity]",
        !value && "opacity-30 focus-within:opacity-100",
        className,
      )}
      data-slot="aui_thread-list-search"
    >
      <SearchIcon
        className="text-(--text-3) pointer-events-none size-3.5 shrink-0"
        data-slot="aui_thread-list-search-icon"
      />
      <input
        aria-label={t('搜索会话')}
        className="placeholder:text-(--text-3) text-(--text) h-7 w-full min-w-0 bg-transparent text-xs focus:outline-none"
        onChange={(event) => onValueChange(event.target.value)}
        placeholder={t('搜索会话') + '…'}
        ref={ref}
        type="text"
        value={value}
        {...props}
      />
      {value ? (
        <button
          aria-label="清除搜索"
          className="text-(--text-3) hover:text-(--text) shrink-0 cursor-pointer rounded p-0.5"
          onClick={() => onValueChange("")}
          type="button"
        >
          <XIcon className="size-[var(--size-icon-md)]" />
        </button>
      ) : null}
    </div>
  );
});

ThreadListSearch.displayName = "ThreadListSearch";

export const ThreadListRoot: FC<
  ComponentPropsWithoutRef<typeof ThreadListPrimitive.Root>
> = ({ className, ...props }) => {
  return (
    <ThreadListPrimitive.Root
      className={cn("flex flex-col gap-px", className)}
      data-slot="aui_thread-list-root"
      {...props}
    />
  );
};

export const ThreadListItems: FC<
  ComponentPropsWithoutRef<"div"> & {
    searchQuery?: string;
    dndSensors?: ReturnType<typeof useSensors>;
  }
> = ({ className, dndSensors, searchQuery = "", ...props }) => {
  return (
    <div
      // [&>*]:shrink-0（hermes sessions-section 分组头 shrink-0 同语义）：
      // scroll 容器是 flex col——子项默认 shrink 会先压扁再溢出，行多时
      // 表现为"全部行挤到 min-h 而不是滚动"。子项不收缩后长度由滚动承载。
      className={cn("relative flex flex-col gap-px [&>*]:shrink-0", className)}
      data-slot="aui_thread-list-items"
      {...props}
    >
      {/* 悬停滑动指示块（纯视觉层；必须首子节点——DOM 序在行之前，行是
          relative 定位、后绘制盖其上，pill 只作容器底色。挂滚动容器本身
          → top 公式含 +scrollTop，见 SessionListHoverPill.tsx 头注）。 */}
      <SessionListHoverPill />
      <AuiIf condition={(s) => s.threads.isLoading}>
        <ThreadListSkeleton />
      </AuiIf>
      <AuiIf condition={(s) => !s.threads.isLoading}>
        <ThreadListSections dndSensors={dndSensors} searchQuery={searchQuery} />
      </AuiIf>
    </div>
  );
};

// ── 展示行投影（纯函数消费：已置顶/会话 两组 + 搜索段）───────────────────

/** 行投影的按行缓存：`threadItems` 每次刷新都是新数组，但未变的行仍是
 *  同一对象引用。全量重建会让每条 row 都产生新对象 → 下游 memo（行组件、
 *  groupEntriesBy*）全部失效，会话越多越卡。这里按 item 引用缓存投影结果，
 *  只有真的变了的行才重算。 */
const rowMetaCache = new WeakMap<object, SessionRowMeta>();

const projectRowMeta = (id: string, item: unknown): SessionRowMeta => {
  if (item !== null && typeof item === "object") {
    const cached = rowMetaCache.get(item);
    if (cached !== undefined && cached.id === id) return cached;
  }
  const it = item as { title?: unknown; custom?: Record<string, unknown> } | undefined;
  const custom = it?.custom;
  const ms = custom?.lastModifiedMs;
  const createdRaw = custom?.timestamp;
  const countRaw = custom?.messageCount;
  const createdMs =
    typeof createdRaw === "string" ? parseTimestampMs(createdRaw) : undefined;
  const meta: SessionRowMeta = {
    id,
    lastActiveMs: typeof ms === "number" && Number.isFinite(ms) ? ms : 0,
    title: typeof it?.title === "string" ? it.title : undefined,
    // pi SessionMeta 直投影（runtime.tsx refreshThreads 写进 custom）：
    // 工作区分组（cwd）/created 排序（timestamp）/未读水位与用量过期键
    // （messageCount）/导出（path）。
    path: typeof custom?.path === "string" ? custom.path : undefined,
    cwd: typeof custom?.cwd === "string" ? custom.cwd : undefined,
    createdMs,
    messageCount:
      typeof countRaw === "number" && Number.isFinite(countRaw) ? countRaw : undefined,
    // 项目归属（pi_sessions_index.projectId；null = 明确无归属）。
    projectId: typeof custom?.projectId === "string" ? custom.projectId : undefined,
    // 所属环境（pi_sessions_index.profile；缺省 = 本体）——网关与配置分组键。
    profile: typeof custom?.profile === "string" ? custom.profile : undefined,
    // fork 谱系（pi_sessions_index.parentSessionId）：侧栏分支缩进。
    parentSessionId:
      typeof custom?.parentSessionId === "string" ? custom.parentSessionId : undefined,
  };
  if (item !== null && typeof item === "object") rowMetaCache.set(item, meta);
  return meta;
};

const useSessionRowMetas = (): SessionRowMeta[] => {
  const threadIds = useAuiState((s) => s.threads.threadIds);
  const threadItems = useAuiState((s) => s.threads.threadItems);
  return useMemo(() => {
    const byId = new Map(threadItems.map((item) => [item.id, item] as const));
    return threadIds.map((id) => projectRowMeta(id, byId.get(id)));
  }, [threadIds, threadItems]);
};

/** 行的 **pi 真名**（显示名会把 `Bot Chat` 降级成 `New Chat`——管道过滤
 *  必须看真名，否则降级后的行会被当成普通会话显示出来；2026-11-26 用户
 *  "点击一下就新建一个会话"的可见症状就是这些行以 New Chat 露头）。
 *  实现收敛在 session-catalog 的 `sessionRawTitle`（有单测锁定语义）。 */
const rawRowTitle = (m: SessionRowMeta): string | undefined =>
  sessionRawTitle(m.id, m.title);
const useThreadDisplay = (searchQuery: string) => {
  const threadIds = useAuiState((s) => s.threads.threadIds);
  const threadItems = useAuiState((s) => s.threads.threadItems);
  const allMetas = useSessionRowMetas();
  const pinned = useSessionManage((s) => s.pinned);
  const order = useSessionManage((s) => s.manualOrder);
  const collapsed = useSessionManage((s) => s.groupsCollapsed);
  const archived = useSessionArchive((s) => s.archived);
  // 侧栏选项（hermes $sidebarGrouping/$sidebarOrdering 同构：manual 压过
  // 排序键——拖拽 IS 选择手动序）。
  const grouping = useSidebarView((s) => s.grouping);
  const ordering = useSidebarView(effectiveOrdering);
  const showArchived = useSidebarView((s) => s.showArchived);
  // 档案作用域（hermes $showAllProfiles / $profileScope）：off（默认）=
  // 只看活动环境的会话；on = 跨环境聚合视图。
  const showAllProfiles = useSidebarView((s) => s.showAllProfiles);
  const activeProfile = useActiveProfile();
  const query = searchQuery.trim();
  // 项目注册表（project 分组的组名/组序来源）。未加载 = undefined →
  // buildSessionDisplay 退回 cwd 分组（旧行为，不把「没拉到」画成「没有项目」）。
  const projects = useSessionManage((s) => (s.projectsLoaded ? s.projects : undefined));

  // 归档过滤（hermes $sidebarShowArchived 关 = 归档行整个不渲染；开 =
  // 归位显示，行 lead 换归档字形）。搜索同样只搜未归档面。
  // bot 永久会话隐藏（hermes canonical chat 宿主对偶——pi 无 hidden 会话
  // 面，隐藏在前端显示层做：花名册是唯一入口）。只认 path+id 双锚记录
  // （bots-store botChatPaths 的信任规则——旧名字匹配记录重新锚定后才
  // 参与，防误藏同名用户会话）。
  const bots = useBotsStore((s) => s.bots);
  // 环境花名册（gateway 分组的组名/头像/组序来源 = bot 行——「网关与配置」
  // 组头与机器人页同一身份；本体组由 session-display 固定「Mirach」）。
  const profileGroups = useMemo(
    () =>
      bots.map((b) => ({
        name: b.name,
        label: botDisplayName(b),
        image: b.image ?? undefined,
      })),
    [bots],
  );
  const botsEnabled = useBotsFeatureDesired();
  // 插件关闭 = 不再做 Bot Chat 隐藏（否则"关插件"后这些会话仍消失，
  // 用户无法处置；花名册入口已经随插件消失）。
  const botPathSet = useMemo(
    () => (botsEnabled ? botChatPaths(bots) : new Set<string>()),
    [bots, botsEnabled],
  );
  // 通用隐藏面（hermes setPersistedSessionHidden 的宿主对偶）：插件点名隐藏
  // 的会话（群聊成员 plumbing 会话 / Bot Chat 标题清扫）进 hidden-sessions
  // 路径集，与双锚集合并过滤。
  // **跨环境聚合（2026-11-25）**：`pi_sessions_index` 扫全部环境 home 的
  // 会话根、每行带 `profile` 标签——侧栏一个列表看全部环境的会话（hermes
  // 「网关与配置」语义），分组/筛选消费该标签；切环境只改新建会话落点与
  // 资源解析，不再让列表整体换源。
  const hiddenPaths = useHiddenSessions((s) => s.paths);
  const hiddenPathSet = useMemo(
    () => (botsEnabled ? new Set(hiddenPaths) : new Set<string>()),
    [hiddenPaths, botsEnabled],
  );
  const metas = useMemo(
    () =>
      (showArchived ? allMetas : allMetas.filter((m) => !archived.includes(m.id))).filter(
        (m) =>
          // 路径面（双锚/插件点名藏）与**标题面**（Bot Mode 管道：Bot Chat /
          // Agent Inbox / Group: *，hermes session-sweep 同判据——历史铸造
          // 没有双锚记录的行靠这道兜住）任一命中即隐藏。
          !(m.path !== undefined && (botPathSet.has(m.path) || hiddenPathSet.has(m.path))) &&
          !(botsEnabled && isBotModePlumbingTitle(rawRowTitle(m))) &&
          // 档案作用域（hermes $profileScope，2026-11-25）：默认只列**活动
          // 环境**自己的会话（切 bot = 侧栏换源）；「显示全部配置档案」打开
          // 才跨环境聚合。历史行没有 profile 标签 = 本体（default）。
          (showAllProfiles || (m.profile ?? null) === activeProfile),
      ),
    [allMetas, archived, showArchived, botPathSet, hiddenPathSet, botsEnabled, showAllProfiles, activeProfile],
  );

  // 状态桶判定（session-status.ts：needs-input > working > unread > draft >
  // idle，hermes claim 链同序）——状态筛选/分组/排序共用同一份。pi 前端
  // 全可判定：needsInput = 审批卡挂起（approvalBridge 为真相——Rust
  // ApprovalRegistry 的前端缓存，pi 的 extension 请求只发生在当前活跃
  // 会话 → 挂在 mainThreadId）；working = runtime isRunning + mainThreadId。
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const mainThreadId = useAuiState((s) => s.threads.mainThreadId);
  // 审批挂起面只取「有无」布尔（needsInput 判定就是非空）——直接订阅
  // pending 数组会让本组件对数组引用敏感（轮询每秒新数组 = 整棵会话树
  // 每秒重渲染；引用去重已在 approval-bridge，这里是第二道闸）。
  const hasPendingApprovals = useStore(approvalBridge, (s) => s.pending.length > 0);
  // 后台会话的审批也要点亮各自的行（2026-12-07）：pending 行带 sessionPath，
  // 按路径归行；没有 sessionPath 的旧行仍只挂在 mainThreadId。
  const pendingApprovalPaths = useStore(approvalBridge, (s) => s.pending);
  const pendingPathSet = useMemo(
    () =>
      new Set(
        pendingApprovalPaths
          .map((req) =>
            req.sessionPath ? req.sessionPath.replace(/\\/g, "/").toLowerCase() : null,
          )
          .filter((p): p is string => p !== null),
      ),
    [pendingApprovalPaths],
  );
  const seen = useSessionUnread((s) => s.seen);
  const markers = useSessionUnread((s) => s.markers);
  const runningThreadId = isRunning ? mainThreadId : null;
  // 会话级工作态（hermes $workingSessionIds 对偶）：后台 streaming 的会话
  // 也点亮 working（此前只亮当前活跃会话——切走后侧栏看不到谁在跑）
  const workByKey = useStore(sessionWork, (s) => s.byKey);
  const needsInputThreadId = hasPendingApprovals ? mainThreadId : null;

  const statusBuckets = useMemo(() => {
    const map = new Map<string, SessionStatusBucket>();
    for (const m of metas) {
      map.set(
        m.id,
        sessionStatusBucket({
          needsInput:
            m.id === needsInputThreadId ||
            (m.path !== undefined &&
              pendingPathSet.has(m.path.replace(/\\/g, "/").toLowerCase())),
          running:
            m.id === runningThreadId ||
            // 工作点双源（hermes $workingSessionIds 对偶）：actor streaming
            // **或**该会话自己的 lane 忙（引擎 mains 表按会话报告）。
            (() => {
              const w = workByKey[sessionThreadKey(m.id)]
              return (w?.actorStreaming ?? false) || (w?.laneBusy ?? false)
            })(),
          unread: isRowUnread({ id: m.id, messageCount: m.messageCount ?? 0 }, seen, markers),
          draft: !m.messageCount,
        }),
      );
    }
    return map;
  }, [metas, needsInputThreadId, runningThreadId, seen, markers, workByKey, pendingPathSet]);

  // 状态筛选（hermes Filters>Status：五桶多选，空 = 不过滤）。
  const statusFilter = useSidebarView((s) => s.statusFilter);
  const filteredMetas = useMemo(
    () =>
      filterByStatus(metas, statusFilter, (m) => {
        const bucket = statusBuckets.get(m.id);
        if (bucket === undefined) {
          throw new Error(`[thread-list] 行缺状态桶（${m.id}）——statusBuckets 必须覆盖全部行`);
        }
        return bucket;
      }),
    [metas, statusFilter, statusBuckets],
  );

  // 用量缓存订阅（tokens 排序键的辅助面 + 行尾 figures 的数据源共用——
  // 同一份 session-usage 缓存，不重复拉取）。
  const usageRows = useSessionUsage((s) => s.rows);

  // 排序辅助面（rankIdsByOrdering 的 aux）：status 五桶 + tokens 词元总数
  // （session-usage 缓存的 totalTokens，未缓存的行缺键——rankIdsByOrdering
  // 按 0 沉底，拉取到达后排序自然上浮）。
  const aux = useMemo(
    () => ({
      statusBuckets,
      tokenTotals: (() => {
        const map = new Map<string, number>();
        for (const m of filteredMetas) {
          if (typeof m.path === "string") {
            const row = usageRows[m.path];
            if (row) map.set(m.id, row.totalTokens);
          }
        }
        return map;
      })(),
    }),
    [statusBuckets, filteredMetas, usageRows],
  );

  return useMemo(() => {
    if (query) {
      const byId = new Map(threadItems.map((item) => [item.id, item] as const));
      const matched = filteredMetas.filter((m) =>
        matchesTitleSearch(byId.get(m.id)?.title ?? "", query),
      );
      return { mode: "search" as const, threadIds, metas: filteredMetas, search: buildSessionSearch(matched) };
    }
    return {
      mode: "groups" as const,
      threadIds,
      metas: filteredMetas,
      display: buildSessionDisplay(filteredMetas, pinned, order, collapsed, {
        view: { grouping, ordering, aux, projects, profiles: profileGroups },
      }),
    };
  }, [query, threadIds, threadItems, filteredMetas, pinned, order, collapsed, grouping, ordering, aux, projects, profileGroups]);
};

// ── 侧栏选项钮（hermes SidebarFilterMenu 对齐：段头 + 右侧的常驻视图
//    选项菜单——只搬数据面支持的选项；其余 hermes 选项的取舍见交接报告）──

/** 侧栏选项菜单的外壳类：底色/圆角/投影/进出场**全部由 motion
 *  ContextMenu 表面提供**（2026-10-26 归拢——与右键菜单、会话行
 *  ⋯ 菜单、模型选择器同一套动效），这里只留最小宽度。 */
const VIEW_MENU_CONTENT_CLASS = "min-w-52";

const VIEW_MENU_ITEM_BASE = "gap-2 text-[13px]";

const VIEW_OPTION_GLYPH = "text-(--text-3) size-3.5 shrink-0";

/** 排序/分组选项行（图标 + 文案；hermes OptionGlyph 的 lucide 等价物）。 */
const ViewOptionRow: FC<{ icon: FC<{ className?: string }>; label: string }> = ({ icon: Icon, label }) => (
  <>
    <Icon className={VIEW_OPTION_GLYPH} />
    <span>{label}</span>
  </>
);

/** hermes STATUS_FILTERS（filter-menu.tsx:114-120 的五桶多选）：色点 =
 *  STATUS_DOT_CLASS（session-status.ts），文案 = 用户截图（需要输入●橙 /
 *  运行中●蓝 / 未读●绿 / 草稿○ / 空闲○）。 */
const STATUS_FILTER_OPTIONS: readonly SessionStatusBucket[] = [
  "needs-input",
  "working",
  "unread",
  "draft",
  "idle",
];

const SidebarViewMenu: FC<{ dividerKeys: readonly string[]; foldCollapsed: boolean }> = ({
  dividerKeys,
  foldCollapsed,
}) => {
  const grouping = useSidebarView((s) => s.grouping);
  const ordering = useSidebarView(effectiveOrdering);
  const rowMeta = useSidebarView((s) => s.rowMeta);
  const showArchived = useSidebarView((s) => s.showArchived);
  const inboxStyle = useSidebarView((s) => s.inboxStyle);
  const projectFilter = useSidebarView((s) => s.projectFilter);
  // 「全部配置档案」（hermes $showAllProfiles，默认 off）：档案作用域开关。
  const showAllProfiles = useSidebarView((s) => s.showAllProfiles);
  // 环境（profile）切换（hermes Filters>Profile / ProfileRail 的宿主对偶）：
  // 本地 bot = 一个环境，选它就是切引擎活动 home——侧栏会话面整体换源，
  // 不是前端过滤。null = 本体环境。
  const activeProfile = useActiveProfile();
  const bots = useBotsStore((s) => s.bots);
  // 花名册懒加载：侧栏可能先于机器人页挂载；bots=[] 时「配置档案」子菜单
  // 只剩「全部」，且 bot 会话的永久隐藏过滤会失效。读 localStorage 幂等。
  useEffect(() => {
    if (botsStore.getState().bots.length === 0) botsStore.getState().load();
  }, []);
  // 状态筛选（hermes $sidebarStatusFilter 同构：五桶多选，空 = 不过滤）。
  const statusFilter = useSidebarView((s) => s.statusFilter);
  const customized = useSidebarView(isSidebarViewCustomized);
  // 「全部标记为已读」的可用面：当前渲染的行里有未读（hermes：disabled 当
  // unreadIds 空——markAllSessionsRead 清 transient 面，这里 ack 可见面）。
  const metas = useThreadVisibleMetas();
  // 项目过滤子菜单的候选 = 全量 metas 的 distinct cwd（Home 桶=空串）；
  // hermes 同款条件（filter-menu.tsx:388）：多于一个候选才出子菜单。
  const allMetasForProjects = useSessionRowMetas();
  const projectChoices = useMemo(() => {
    const set = new Set<string>();
    for (const m of allMetasForProjects) set.add(m.cwd ?? "");
    return [...set].sort();
  }, [allMetasForProjects]);
  const seen = useSessionUnread((s) => s.seen);
  const markers = useSessionUnread((s) => s.markers);
  const unreadCount = metas.filter((m) =>
    isRowUnread({ id: m.id, messageCount: m.messageCount ?? 0 }, seen, markers),
  ).length;

  const onCollapseAll = () => {
    const st = sessionCatalog.getState();
    for (const key of dividerKeys) st.setGroupCollapsed(key, !foldCollapsed);
  };

  return (
    <ContextMenu
      align="start"
      anchor="trigger"
      side="bottom"
      sideOffset={6}
    >
      {/* 悬停提示 = beUI Tooltip（2026-10-16：原生 title= 无动画——嵌套序
          Tooltip 在外、Trigger asChild 在内，两层克隆到 button） */}
      <Tooltip content="侧栏选项" side="bottom">
        <ContextMenuAnchor>
          {/* hermes 触发钮：list-filter 图标 ghost icon-xs（HEADER_NAV_BTN
              形态——常驻可见 70%，open 态点亮）。 */}
          <button
            aria-label="侧栏选项"
            // 盒子/图标分离（2026-10-26）：`size-7`(28) 是**命中区**，图标
            // 只占 12px —— 中间那圈透明就是余量（原先 size-5 且 display:block，
            // 实测命中盒仅 19×19、图标贴边，用户"圆太小了不好点中"）。
            // `inline-flex items-center justify-center` 同时修掉图标偏位。
            className="pressable-sm text-(--text-3) hover:bg-(--hover-wash) hover:text-(--text) data-[state=open]:bg-(--hover-wash) data-[state=open]:text-(--text) inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full p-0 opacity-70 transition-opacity hover:opacity-100 focus-visible:opacity-100"
            data-slot="aui_thread-list-view-menu-trigger"
            type="button"
          >
            <ListFilterIcon className="size-[var(--size-icon-sm)]" />
            <span className="sr-only">侧栏选项</span>
          </button>
        </ContextMenuAnchor>
      </Tooltip>
      <ContextMenuContent
        ariaLabel="侧栏选项"
        className={VIEW_MENU_CONTENT_CLASS}
      >
        {/* 1. 分组 ▸（触发行显示当前值 + chevron-right；子菜单四项 =
            用户截图：更新时间✓/项目/状态/网关与配置——无「平铺」）。
            网关与配置（hermes grouping='profile' 的菜单标签）：2026-11-25
            跨环境聚合后是真数据面（pi_sessions_index 扫全部环境 home 的
            会话根、行带 profile 标签）——按环境分组，组头 = bot 头像 +
            显示名（本体 = 「Mirach」+ 品牌 logo）。 */}
        <ContextMenuSub>
          <ContextMenuSubTrigger className={VIEW_MENU_ITEM_BASE}>
            <span>分组</span>
            <span className="text-(--text-3) ml-auto flex items-center gap-1 pl-4">
              {/* grouping='project' 自 2026-11-15 起按**项目注册表**（projectId）
                  分组，标签从「工作区」改为「项目」——cwd 桶只用于无归属的
                  旧数据（Filters 里的「工作区」是 cwd 过滤，另一回事）。 */}
              {grouping === "date"
                ? "更新时间"
                : grouping === "project"
                  ? "项目"
                  : grouping === "gateway"
                    ? "网关与配置"
                    : "状态"}
              <ChevronRightIcon className="size-[var(--size-icon-sm)]" />
            </span>
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuRadioGroup
              onValueChange={(value) =>
                sidebarViewStore.getState().setGrouping(value as SidebarGroupingMode)
              }
              value={grouping}
            >
              <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value="date">
                <ViewOptionRow icon={ClockIcon} label="更新时间" />
              </ContextMenuRadioItem>
              <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value="project">
                <ViewOptionRow icon={FolderIcon} label="项目" />
              </ContextMenuRadioItem>
              <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value="status">
                <ViewOptionRow icon={ActivityIcon} label="状态" />
              </ContextMenuRadioItem>
              <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value="gateway">
                <ViewOptionRow icon={UserIcon} label="网关与配置" />
              </ContextMenuRadioItem>
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>

        {/* 2. 排序 ▸（子菜单四项 = 用户截图：更新时间✓/创建时间/状态/
            词元数——无「标题字母序」无「手动」：hermes 拖拽排序不经此
            菜单，拖拽声明 manual 时 radio 无命中项不高亮，选任意排序键
            = 退出手动并清掉保存的手动序）。status 键 = 五桶 rank 升序
            （needs-input > working > unread > draft > idle）；tokens 键 =
            session-usage 懒拉（未拉到按 0 沉底）。 */}
        <ContextMenuSub>
          <ContextMenuSubTrigger className={VIEW_MENU_ITEM_BASE}>
            <span>排序</span>
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuRadioGroup
              onValueChange={(value) =>
                sidebarViewStore
                  .getState()
                  .setOrdering(value as SidebarSortKey)
              }
              value={ordering}
            >
              <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value="updated">
                <ViewOptionRow icon={ClockIcon} label="更新时间" />
              </ContextMenuRadioItem>
              <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value="created">
                {/* hermes ORDERINGS.created 的图标字面量 = 'add' */}
                <ViewOptionRow icon={PlusIcon} label="创建时间" />
              </ContextMenuRadioItem>
              <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value="status">
                <ViewOptionRow icon={ActivityIcon} label="状态" />
              </ContextMenuRadioItem>
              <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value="tokens">
                <ViewOptionRow icon={HashIcon} label="词元数" />
              </ContextMenuRadioItem>
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>

        {/* 3. 显示 ▸（子菜单 = 更新时间/词元数；hermes ROW_META 的 PR/
            配置档案两项在宿主无独立数据面——PR = pi 未集成 gh，配置档案
            已由「网关与配置」分组 + 聚合视图行头像承担。**不渲染灰项**
            （2026-11-26 用户："左侧栏选项里面还有灰色的"）。 */}
        <ContextMenuSub>
          <ContextMenuSubTrigger className={VIEW_MENU_ITEM_BASE}>
            <span>显示</span>
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {(
              [
                { id: "updated", label: "更新时间", icon: ClockIcon },
                { id: "tokens", label: "词元数", icon: HashIcon },
              ] as const satisfies readonly { id: SidebarRowMeta; label: string; icon: FC<{ className?: string }> }[]
            ).map((option) => (
              <ContextMenuCheckboxItem
                checked={rowMeta.includes(option.id)}
                className={VIEW_MENU_ITEM_BASE}
                key={option.id}
                onCheckedChange={() =>
                  sidebarViewStore.getState().toggleRowMeta(option.id)
                }
              >
                <ViewOptionRow icon={option.icon} label={option.label} />
              </ContextMenuCheckboxItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>

        {/* 4. 收件箱样式（hermes「Inbox style」：卡片行形态开关——中文
            措辞按用户截图）。 */}
        <ContextMenuCheckboxItem
          checked={inboxStyle}
          className={VIEW_MENU_ITEM_BASE}
          onCheckedChange={(checked) => sidebarViewStore.getState().setInboxStyle(Boolean(checked))}
        >
          <ViewOptionRow icon={InboxIcon} label="收件箱样式" />
        </ContextMenuCheckboxItem>

        {/* 5. （已删除）配置档案栏显隐——2026-11-26 横向档案栏改为左栏底部
            常驻档案切换器（头像+名字弹窗），不再有可隐藏的独立栏。 */}

        {/* 6. ── 筛选（hermes「Filters」label 组：Status/PR/Profile/
            AllProfiles/Archived；分组区与筛选区之间的分隔线。 */}
        <ContextMenuSeparator />
        <ContextMenuLabel>筛选</ContextMenuLabel>
        {/* 7. 状态 ▸（子菜单 = 用户截图五桶 checkbox 多选：需要输入●橙 /
            运行中●蓝 / 未读●绿 / 草稿○ / 空闲○——色点 =
            STATUS_DOT_CLASS，文案 = STATUS_BUCKET_LABELS。筛选 =
            只显示命中桶的行，空选 = 不过滤；pi 前端全可判定。） */}
        <ContextMenuSub>
          <ContextMenuSubTrigger className={VIEW_MENU_ITEM_BASE}>
            <ViewOptionRow icon={ActivityIcon} label="状态" />
            <ChevronRightIcon className="text-(--text-3) ml-auto size-[var(--size-icon-sm)]" />
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {STATUS_FILTER_OPTIONS.map((bucket) => (
              <ContextMenuCheckboxItem
                checked={statusFilter.includes(bucket)}
                className={VIEW_MENU_ITEM_BASE}
                key={bucket}
                onCheckedChange={() =>
                  sidebarViewStore.getState().toggleStatusBucket(bucket)
                }
              >
                {/* 色点在指示位之外（hermes OptionGlyph：glyph 在行首、
                    选中指示在其左——checkbox 的 ✓ 槽与色点并存）。 */}
                <span aria-hidden className={STATUS_DOT_CLASS[bucket]} />
                <span>{STATUS_BUCKET_LABELS[bucket]}</span>
              </ContextMenuCheckboxItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
        {/* 8. 拉取请求筛选：宿主无 gh 数据面——**整项不渲染**（2026-11-26
            用户："左侧栏选项里面还有灰色的"；不造灰项）。 */}
        {/* 9. 环境 ▸（hermes Filters>Profile 的宿主对偶）：本地 bot = 一份
            环境配置（独立 home + 独立会话面），选中 = 切引擎活动环境——
            侧栏整体换源、新聊天落该环境。不是前端过滤。hermes 的「新建/
            导入配置档案」依赖 gateway profiles 后端，宿主用机器人页管理
            → 不列假入口。 */}
        <ContextMenuSub>
          <ContextMenuSubTrigger className={VIEW_MENU_ITEM_BASE}>
            <ViewOptionRow icon={UserIcon} label="环境" />
            <span className="text-(--text-3) ml-auto flex items-center gap-1 pl-4">
              {activeProfile
                ? (bots.find((b) => b.name === activeProfile)?.title ||
                  activeProfile)
                : "Mirach"}
              <ChevronRightIcon className="size-[var(--size-icon-sm)]" />
            </span>
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuRadioGroup
              onValueChange={(value) => {
                const target = value === DEFAULT_BOT_NAME ? null : value
                void switchProfileBridge(target).then((ok) => {
                  // 机器人页选中跟随（用户："选择环境，机器人页没跟"）：
                  // 切换成功后才同步，失败保持原选中。
                  if (ok) selectBotsRoster(target)
                })
              }}
              value={activeProfile ?? DEFAULT_BOT_NAME}
            >
              {bots.map((b) => (
                <ContextMenuRadioItem
                  className={VIEW_MENU_ITEM_BASE}
                  key={b.name}
                  value={b.name}
                >
                  <ViewOptionRow icon={UserIcon} label={b.title || b.name} />
                </ContextMenuRadioItem>
              ))}
            </ContextMenuRadioGroup>
          </ContextMenuSubContent>
        </ContextMenuSub>
        {/* 项目过滤（hermes Filters>Project 子菜单的条件形态：
            filter-menu.tsx:388 只在多于一个候选时出现——用户截图只有一个
            工作区所以没有这项；harness 候选 = distinct cwd（Home 桶=
            空串），condition 同构）。 */}
        {projectChoices.length > 1 && (
          <ContextMenuSub>
            <ContextMenuSubTrigger className={VIEW_MENU_ITEM_BASE}>
              <ViewOptionRow icon={FolderIcon} label="工作区" />
              <span className="text-(--text-3) ml-auto flex items-center gap-1 pl-4">
                {projectFilter ? workspaceGroupLabel(projectFilter) : "全部"}
                <ChevronRightIcon className="size-[var(--size-icon-sm)]" />
              </span>
            </ContextMenuSubTrigger>
            <ContextMenuSubContent>
              <ContextMenuRadioGroup
                onValueChange={(value) =>
                  sidebarViewStore
                    .getState()
                    .setProjectFilter(
                      value === "__all__"
                        ? null
                        : value === "__home__"
                          ? ""
                          : value,
                    )
                }
                value={
                  projectFilter === null
                    ? "__all__"
                    : projectFilter === ""
                      ? "__home__"
                      : projectFilter
                }
              >
                <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value="__all__">
                  <span>全部</span>
                </ContextMenuRadioItem>
                {projectFilter !== null && projectFilter !== "" && !projectChoices.includes(projectFilter) && (
                  <ContextMenuRadioItem className={VIEW_MENU_ITEM_BASE} value={projectFilter}>
                    <span className="truncate">{workspaceGroupLabel(projectFilter)}</span>
                  </ContextMenuRadioItem>
                )}
                {projectChoices.map((cwd) => (
                  <ContextMenuRadioItem
                    className={VIEW_MENU_ITEM_BASE}
                    key={cwd || "__home__"}
                    value={cwd || "__home__"}
                  >
                    <span className="truncate">{workspaceGroupLabel(cwd)}</span>
                  </ContextMenuRadioItem>
                ))}
              </ContextMenuRadioGroup>
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}
        {/* 全部配置档案（hermes filter-menu.tsx:424-430 的 OptionCheckbox
            `profiles.allProfiles`）：**默认 off**——一个档案的会话就是当前
            「环境」选中的那个，切环境 = 侧栏换源（hermes selectProfile 会把
            它复位 off）；打开 = 跨环境聚合视图（网关与配置分组 / 行头像角标
            / 工作区过滤都在这层）。多于一个 bot 才显示；已打开时保持可见，
            免得降回单档案后被困在聚合视图里出不来。 */}
        {(bots.length > 1 || showAllProfiles) && (
          <ContextMenuCheckboxItem
            checked={showAllProfiles}
            className={VIEW_MENU_ITEM_BASE}
            onCheckedChange={(checked) =>
              sidebarViewStore.getState().setShowAllProfiles(Boolean(checked))
            }
          >
            <ViewOptionRow icon={UsersIcon} label="全部配置档案" />
          </ContextMenuCheckboxItem>
        )}
        {/* 11. 已归档（hermes $sidebarShowArchived）。 */}
        <ContextMenuCheckboxItem
          checked={showArchived}
          className={VIEW_MENU_ITEM_BASE}
          onCheckedChange={(checked) => sidebarViewStore.getState().setShowArchived(Boolean(checked))}
        >
          <ViewOptionRow icon={ArchiveIcon} label="已归档" />
        </ContextMenuCheckboxItem>
        {/* hermes「Reset to defaults」（filter-menu.tsx:430 的条件形态：
            viewCustomized 才出现——用户截图是出厂态所以没有）。一并复原
            分组与排序，这是唯一的回程（hermes 注释同语义）。 */}
        {customized && (
          <ContextMenuItem
            className={VIEW_MENU_ITEM_BASE}
            onSelect={() => sidebarViewStore.getState().resetView()}
          >
            <RotateCcwIcon className={VIEW_OPTION_GLYPH} />
            <span>重置为默认</span>
          </ContextMenuItem>
        )}

        {/* 12. ──（分隔线）13. 全部折叠 14. 全部标记为已读 */}
        <ContextMenuSeparator />

        {dividerKeys.length > 0 && (
          <ContextMenuItem className={VIEW_MENU_ITEM_BASE} onSelect={onCollapseAll}>
            {foldCollapsed ? "全部展开" : "全部折叠"}
          </ContextMenuItem>
        )}
        <ContextMenuItem
          className={VIEW_MENU_ITEM_BASE}
          disabled={unreadCount === 0}
          onSelect={() => {
            sessionCatalog.getState().ackAll(
              metas.map((m) => ({ id: m.id, messageCount: m.messageCount ?? 0 })),
            );
          }}
        >
          全部标记为已读
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
};

/** 当前渲染面（归档/项目/配置档案过滤后）的行 metas——Mark all as read 的
 *  ack 面与未读计数共用。与 ThreadListSections 的 metas 消费同源。
 *  projectFilter = pi cwd 直投影过滤（hermes Filters>Project 的等价物）；
 *  状态筛选不在此处（useThreadDisplay 的桶管线已滤——ack 面跟着可视面走）。
 *  bot 隐藏面 / 配置档案独占与 useThreadDisplay 同一判据（ack 面不能把
 *  侧栏看不见的 bot 会话算进未读）。 */
function useThreadVisibleMetas(): SessionRowMeta[] {
  const allMetas = useSessionRowMetas();
  const archived = useSessionArchive((s) => s.archived);
  const showArchived = useSidebarView((s) => s.showArchived);
  const projectFilter = useSidebarView((s) => s.projectFilter);
  const showAllProfiles = useSidebarView((s) => s.showAllProfiles);
  const activeProfile = useActiveProfile();
  const bots = useBotsStore((s) => s.bots);
  const botsEnabled = useBotsFeatureDesired();
  // 插件关闭 = 不再做 Bot Chat 隐藏（否则"关插件"后这些会话仍消失，
  // 用户无法处置；花名册入口已经随插件消失）。
  const botPathSet = useMemo(
    () => (botsEnabled ? botChatPaths(bots) : new Set<string>()),
    [bots, botsEnabled],
  );
  // 环境隔离在引擎侧（pi_profiles）——ack 面只跟隐藏面走。
  const hiddenPaths = useHiddenSessions((s) => s.paths);
  const hiddenPathSet = useMemo(
    () => (botsEnabled ? new Set(hiddenPaths) : new Set<string>()),
    [hiddenPaths, botsEnabled],
  );
  return useMemo(() => {
    let rows = allMetas;
    if (!showArchived) rows = rows.filter((m) => !archived.includes(m.id));
    rows = rows.filter(
      (m) =>
        !(m.path !== undefined && (botPathSet.has(m.path) || hiddenPathSet.has(m.path))) &&
        // 与 useThreadDisplay 同判据：Bot Mode 管道标题（Bot Chat / Agent
        // Inbox / Group: *）不进未读统计——侧栏看不见的行不能算进"全部已读"。
        !(botsEnabled && isBotModePlumbingTitle(rawRowTitle(m))) &&
        // 档案作用域同判据（活动环境之外的会话不在可视面）。
        (showAllProfiles || (m.profile ?? null) === activeProfile),
    );
    if (projectFilter) rows = rows.filter((m) => (m.cwd ?? "") === projectFilter);
    return rows;
  }, [allMetas, archived, showArchived, projectFilter, botPathSet, hiddenPathSet, botsEnabled, showAllProfiles, activeProfile]);
}

// ── 区头（hermes SidebarSectionHeader：label + hover 显现 caret + 动作位）──

const SectionHeader: FC<{
  headerKey: string;
  label: string;
  collapsed: boolean;
  collapsible?: boolean;
  action?: ReactNode;
  /** 外层追加类（置顶/会话组头间距等按实例微调用） */
  className?: string;
}> = ({ headerKey, label, collapsed, collapsible = true, action, className }) => {
  const body = (
    <>
      {/* 组头（2026-10-18 分层定稿）：**小号 + 粗 + 字距**的分组标签体。
          原来 15px/400 与会话行同号、还比行(500)更细——"分组标题"看着
          比"组内条目"弱，层级是反的。字号/字重/字距全走 tokens.css。 */}
      <span className="text-(--fl-accent) text-(length:--side-group-size) font-(weight:--side-group-weight) tracking-(--side-group-tracking)">{label}</span>
      {collapsible && (
        <ChevronDownIcon
          aria-hidden
          className="disclosure-chevron text-(--text-3) size-3 shrink-0 opacity-0 group-hover/section-label:opacity-100 focus-visible:opacity-100"
        />
      )}
    </>
  );
  // ── 组头文字列对齐（2026-10-16 方案 A）────────────────────────
  // 组头**无图标**，此前 padding 走 px-2（根字号 15px 下 = 7.5px×2），
  // 文字落在 21px；而入口条**有图标**行文字在 54px（30 gutter + 16 图标
  // + 8 gap）——两者不在同一列（实测 21 vs 54）。
  // 修法：给组头一个**图标列等宽的前导内距**，令其文字左缘落到
  // --rail-text-col(54)。
  // **注意基数**：组头的父容器已带 --rail-list-inset(=gutter−8，本列表
  // 的洗底槽位)，故这里只需补 (icon + gap) − 该 inset 的差额，否则两层
  // 叠加会过冲（实测 padL:24 → 文字 46 而非 54；正解 = 24+8 = 32）。
  // 表达式写成 calc 以自证来源，避免下次改 gutter 时又算错。
  // （注释里的 21/54 是 2026-10-16 当时 gutter=30 的实测值；2026-10-18
  //  gutter 改 26 后内容线 = 50，本表达式自动跟随，无需改。）
  const ICON_COL_PS =
    "ps-[calc(var(--rail-icon)+var(--rail-icon-gap)+var(--rail-gutter)-var(--rail-list-inset))]";
  return (
    <div
      className={cn(
        "group/section flex shrink-0 items-center justify-between gap-1 pb-[var(--rail-section-gap-bottom)] pt-[var(--rail-section-gap)]",
        className,
      )}
      data-slot="aui_thread-list-section-header"
    >
      {collapsible ? (
        <button
          aria-expanded={!collapsed}
          className={cn(
            "group/section-label flex w-fit min-w-0 cursor-pointer items-center gap-1 rounded-md bg-transparent text-left leading-none pressable-sm",
            ICON_COL_PS,
          )}
          onClick={() => requestGroupToggle(headerKey, !collapsed)}
          title={collapsed ? "展开" : "收起"}
          type="button"
        >
          {body}
        </button>
      ) : (
        <div className={cn("flex w-fit min-w-0 items-center gap-1 leading-none", ICON_COL_PS)}>{body}</div>
      )}
      {action}
    </div>
  );
};

/**
 * 日期分隔线（hermes SidebarDateDivider 照抄）：小体量大字距 caption + 发丝
 * 线 + hover 显现折叠 caret——点击收起该桶下的会话（分隔线保留）。折叠态
 * 持久化 sessionCatalog.groupsCollapsed（桶 key → collapsed）。
 */
const DateDividerRow: FC<{ bucketKey: string; label: string }> = ({ bucketKey, label }) => {
  const collapsed = useSessionManage((s) => s.groupsCollapsed[bucketKey] === true);
  return (
    <div
      className="group/workspace flex w-full min-w-0 items-center gap-2 px-2 pb-[var(--rail-section-gap-bottom)] pt-[var(--tl-div-pt,0.5rem)] select-none"
      data-slot="aui_thread-list-date-divider"
    >
      <button
        aria-expanded={!collapsed}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 bg-transparent text-left pressable-row"
        onClick={() => requestGroupToggle(bucketKey, !collapsed)}
        title={collapsed ? "展开" : "收起"}
        type="button"
      >
        <span className="text-(--text-4) shrink-0 text-[0.64rem] font-semibold tracking-[0.12em] uppercase">
          {label}
        </span>
        <ChevronDownIcon
          aria-hidden
          className="disclosure-chevron text-(--text-3) size-3 shrink-0 opacity-0 group-hover/workspace:opacity-100"
        />
        <span aria-hidden className="bg-(--stroke-soft) h-px min-w-4 flex-1" />
      </button>
    </div>
  );
};

/**
 * 工作区分隔线（分组=按项目；hermes grouping='project' 的组头——项目树
 * 节点在此简化为 cwd 组头：folder 字形 + 组名（pathLeaf）+ 折叠 caret；
 * 颜色 4C4C4C（--side-text 侧栏正文色，五轮定稿：与品牌色组头区分）；
 * 折叠语义与日期桶相同：组头保留、其下行隐藏，键 = `w:<cwd>`）。
 */
const WorkspaceDividerRow: FC<{ bucketKey: string; label: string }> = ({ bucketKey, label }) => {
  const collapsed = useSessionManage((s) => s.groupsCollapsed[bucketKey] === true);
  return (
    <div
      className="group/workspace flex w-full min-w-0 items-center gap-2 px-2 pb-[var(--rail-section-gap-bottom)] pt-[var(--tl-ws-pt,1.5rem)] select-none"
      data-slot="aui_thread-list-workspace-divider"
    >
      <button
        aria-expanded={!collapsed}
        className="group/section-label flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 bg-transparent text-left pressable-row"
        onClick={() => requestGroupToggle(bucketKey, !collapsed)}
        title={collapsed ? "展开" : "收起"}
        type="button"
      >
        <FolderIcon
          aria-hidden
          className="text-(--side-text) size-4 shrink-0"
        />
        <span className="text-(--side-text) min-w-0 truncate text-(length:--side-workspace-size) font-bold">{label}</span>
        <ChevronDownIcon
          aria-hidden
          className="disclosure-chevron text-(--text-3) size-3 shrink-0 opacity-0 group-hover/workspace:opacity-100 group-focus-visible/workspace:opacity-100"
        />
        <span aria-hidden className="bg-(--stroke-soft) h-px min-w-4 flex-1" />
      </button>
    </div>
  );
};

/**
 * 状态桶分隔线（分组=状态；hermes grouping='status' 的组头——色点 +
 * 状态中文名（STATUS_BUCKET_LABELS，组序 = 状态 rank：需要输入最前、
 * 空闲殿后）；折叠语义与日期桶相同：组头保留、其下行隐藏，键 =
 * `s:<bucket>`）。
 */
const StatusDividerRow: FC<{ bucketKey: string; label: string }> = ({ bucketKey, label }) => {
  const collapsed = useSessionManage((s) => s.groupsCollapsed[bucketKey] === true);
  // key = `s:<bucket>`（session-display groupEntriesByStatus 的约定）。
  const bucket = bucketKey.slice("s:".length) as SessionStatusBucket;
  return (
    <div
      className="group/workspace flex w-full min-w-0 items-center gap-2 px-2 pb-[var(--rail-section-gap-bottom)] pt-[var(--tl-div-pt,0.5rem)] select-none"
      data-slot="aui_thread-list-status-divider"
    >
      <button
        aria-expanded={!collapsed}
        className="group/section-label flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 bg-transparent text-left pressable-row"
        onClick={() => requestGroupToggle(bucketKey, !collapsed)}
        title={collapsed ? "展开" : "收起"}
        type="button"
      >
        <span aria-hidden className={STATUS_DOT_CLASS[bucket]} />
        <span className="text-(--fl-accent) min-w-0 truncate text-(length:--side-group-size) font-(weight:--side-group-weight) tracking-(--side-group-tracking)">{label}</span>
        <ChevronDownIcon
          aria-hidden
          className="disclosure-chevron text-(--text-3) size-3 shrink-0 opacity-0 group-hover/workspace:opacity-100 group-focus-visible/workspace:opacity-100"
        />
        <span aria-hidden className="bg-(--stroke-soft) h-px min-w-4 flex-1" />
      </button>
    </div>
  );
};

/**
 * 环境分隔线（分组=网关与配置；hermes grouping='profile' 的组头——bot 头像
 * + 显示名（本体组 = 品牌 logo +「Mirach」）+ 折叠 caret；2026-11-25 跨
 * 环境聚合）。折叠语义与其它组头相同：组头保留、其下行隐藏，键 = `gw:<name>`
 * （本体 `gw:`）。
 */
const GatewayDividerRow: FC<{ bucketKey: string; label: string; image?: string }> = ({ bucketKey, label, image }) => {
  const collapsed = useSessionManage((s) => s.groupsCollapsed[bucketKey] === true);
  return (
    <div
      className="group/workspace flex w-full min-w-0 items-center gap-2 px-2 pb-[var(--rail-section-gap-bottom)] pt-[var(--tl-ws-pt,1.5rem)] select-none"
      data-slot="aui_thread-list-profile-divider"
    >
      <button
        aria-expanded={!collapsed}
        className="group/section-label flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 bg-transparent text-left pressable-row"
        onClick={() => requestGroupToggle(bucketKey, !collapsed)}
        title={collapsed ? "展开" : "收起"}
        type="button"
      >
        <img
          alt=""
          aria-hidden
          className="size-4 shrink-0 rounded-full object-cover"
          src={image && image.trim() ? image : DEFAULT_BOT_AVATAR}
        />
        <span className="text-(--side-text) min-w-0 truncate text-(length:--side-workspace-size) font-bold">{label}</span>
        <ChevronDownIcon
          aria-hidden
          className="disclosure-chevron text-(--text-3) size-3 shrink-0 opacity-0 group-hover/workspace:opacity-100 group-focus-visible/workspace:opacity-100"
        />
        <span aria-hidden className="bg-(--stroke-soft) h-px min-w-4 flex-1" />
      </button>
    </div>
  );
};

/** 已置顶空态（hermes SidebarPinnedEmptyState 照抄——置顶手势的常驻教学位）。 */
const PinnedEmptyState: FC = () => (
  <div className="text-(--text-3) flex min-h-7 items-center gap-1.5 rounded-lg pl-2 text-xs">
    <span className="text-(--text-4) grid w-3.5 shrink-0 place-items-center">
      <PinIcon aria-hidden className="size-[var(--size-icon-sm)]" />
    </span>
    <span>Shift+ 单击对话以置顶 · 拖动以重新排序</span>
  </div>
);

type SortableRowBindings = ReturnType<typeof useSortableBindings>;

/** 行级 dnd-kit 绑定（useSortable 必须在 SortableContext 子树内按行调用——
 *  hermes 的形态是 SortableSidebarSessionRow 包装行组件（sessions-section
 *  .tsx:651-653），本处因 assistant-ui 的 ItemByIndex 注入行而无从传 props，
 *  用等价的 Provider 桥把 bindings 送进 ThreadListItem）。 */
const SortableRowContext = createContext<SortableRowBindings | null>(null);

const SortableRowBridge: FC<{ id: string; children: ReactNode }> = ({ children, id }) => {
  const bindings = useSortableBindings(id);
  return <SortableRowContext.Provider value={bindings}>{children}</SortableRowContext.Provider>;
};

const ThreadListSections: FC<{ searchQuery: string; dndSensors?: ReturnType<typeof useSensors> }> = ({
  // eslint-disable-next-line

  dndSensors,
  searchQuery,
}) => {
  const t = useHostT();
  const { mode, threadIds, metas, display, search } = useThreadDisplay(searchQuery);
  const groupsCollapsed = useSessionManage((s) => s.groupsCollapsed);
  const collapsedPinned = useSessionManage((s) => s.groupsCollapsed.pinned === true);
  const collapsedRecent = useSessionManage((s) => s.groupsCollapsed.recent === true);
  // 状态筛选值（空态文案分面：筛选激活且无命中 → hermes noFilterMatches
  // 「没有会话符合这些筛选条件」zh.ts:2900 逐字）。
  const statusFilter = useSidebarView((s) => s.statusFilter);
  const aui = useAui();

  // 过渡订阅（deferred-collapse 单例）：收起 = 延迟提交窗口里挂退场类；
  // 展开 = 刚挂载的行挂入场类（单一档，无逐行步进）。
  const collapsing = useCollapsingGroups();
  const justExpanded = useJustExpandedGroups();

  // 死会话清理：列表非空才清——首帧 threads=[] 是"未加载"不是"已删光"。
  // 归档表/未读水位同纪律（归档会话被 pi_delete_session 后不留死键）。
  useEffect(() => {
    sessionCatalog.getState().prune(threadIds);
  }, [threadIds]);

  // rowMeta 开了 词元数 / 排序切了 词元数 → 拉取可见行的用量（缺/过期才发
  // IPC，缓存键带 messageCount；都没开不发——懒计算）。拉取到达后 tokens
  // 排序自然上浮（rankIdsByOrdering 的 tokenTotals 缺键按 0 沉底）。
  const rowMeta = useSidebarView((s) => s.rowMeta);
  const orderingKnob = useSidebarView((s) => s.ordering);
  useEffect(() => {
    if (!rowMeta.includes("tokens") && orderingKnob !== "tokens") return;
    const rows = metas
      .filter((m) => typeof m.path === "string" && typeof m.messageCount === "number")
      .map((m) => ({ path: m.path!, messageCount: m.messageCount! }));
    if (rows.length === 0) return;
    void sessionUsageStore.getState().ensure(rows);
  }, [metas, rowMeta, orderingKnob]);

  // 拖拽落点提交通道（dnd-kit ReorderableList 的 onReorder 全量新序经
  // diffArrayMove 反解出 (sessionId, beforeId) 后走这里——置顶区 = pinned
  // 数组重排 hermes reorderPinned；会话区 = 可见序改后拼回全量序（折叠桶
  // 藏行不丢排序；会话区拖拽同时声明手动序 = hermes「drag IS how you pick
  // manual」）。跨面投放（主会话页签）走 session-drag.ts 的 pointer 机器。
  const ctxValue = useMemo<SessionListCtxValue>(
    () => ({
      group: mode === "search" ? "search" : "recent",
      commitListMove: (sessionId, group, beforeId) => {
        const st = sessionCatalog.getState();
        if (group === "pinned") {
          const visiblePinned =
            mode === "groups" ? display.pinnedIds : [];
          st.setPinnedOrder(moveBefore(visiblePinned, sessionId, beforeId));
          return;
        }
        if (mode !== "groups") return;
        const visibleRecents = display.rows
          .filter((r): r is Extract<SessionListRow, { kind: "session" }> => r.kind === "session")
          .map((r) => r.id);
        st.setManualOrder(
          commitRecentMove(display.allUnpinnedIds, visibleRecents, sessionId, beforeId),
        );
        sidebarViewStore.getState().claimManual();
      },
    }),
    [aui, display, mode],
  );

  const indexOfId = useMemo(
    () => new Map(threadIds.map((id, index) => [id, index] as const)),
    [threadIds],
  );

  const metasById = useMemo(
    () => new Map(metas.map((m) => [m.id, m] as const)),
    [metas],
  );

  // 「全部收起/展开全部」的折面（hermes foldIds = 当前屏上的日期桶；
  // 平铺分组无分隔线 → 空面，动作项整个不出现）。foldCollapsed =
  // hermes 同款判定：面非空且每一只桶都已显式收起。
  const dividerKeys = useMemo(
    () =>
      mode === "groups"
        ? display.rows.filter((r) => r.kind === "divider").map((r) => r.key)
        : [],
    [mode, display],
  );
  const foldCollapsed =
    dividerKeys.length > 0 && dividerKeys.every((key) => groupsCollapsed[key] === true);

  // ReorderableList 只回全量新序（hermes 原语签名），提交通道要 (id,
  // beforeId)——diffArrayMove 反解；无位移/形状异常不动作（禁止兜底）。
  const commitReorder = (group: SessionRowGroup, ids: string[], nextIds: string[]) => {
    // 同一次松手已被跨面机器提交（拖到对话栏分栏）→ 这一落不归排序。
    // dnd-kit 的 closestCenter 在指针远离列表时 over 仍非空，不拦会分栏
    // 与重排同时提交（session-manage/cross-pane-release.ts）。
    if (isCrossPaneRelease()) return;
    const moved = diffArrayMove(ids, nextIds);
    if (!moved) return;
    ctxValue.commitListMove(moved.movedId, group, moved.beforeId);
  };

  // fork 谱系缩进（branchDepths 产出；搜索面恒顶层）。
  const rowDepthById = useMemo(() => {
    if (mode !== "groups") return new Map<string, number>();
    return new Map(
      display.rows
        .filter((r): r is Extract<SessionListRow, { kind: "session" }> => r.kind === "session")
        .map((r) => [r.id, r.depth ?? 0] as const),
    );
  }, [mode, display]);

  // fork 分支干（display 管线产出；搜索面无嵌套，恒空）。
  const rowStemById = useMemo(() => {
    const map = new Map<string, string>();
    if (mode !== "groups") return map;
    for (const row of display.rows) {
      if (row.kind === "session" && row.branchStem) map.set(row.id, row.branchStem);
    }
    return map;
  }, [mode, display]);

  const renderRow = (
    id: string,
    group: SessionRowGroup | "search",
    key: string,
    disclosure?: "disclose-row" | "disclose-row--closing",
  ) => {
    const row = (
      <ThreadListPrimitive.ItemByIndex
        components={ITEM_COMPONENTS}
        index={indexOfId.get(id) ?? 0}
      />
    );
    // 搜索段不挂 sortable（hermes 搜索结果段不接 ReorderableList）——
    // 无 SortableRowBridge ⇒ ThreadListItem 无 bindings ⇒ 跨面拖照常、
    // 列表内不排。
    const body = group === "search" ? row : <SortableRowBridge id={id}>{row}</SortableRowBridge>;
    // 展开入场 / 收起退场 = **单一过渡**（2026-11-25 用户："默认也加个
    // 过渡，默认太生硬了"——逐行步进已删，只留一档淡入/淡出，见
    // deferred-collapse.ts 与 ui-primitives.css 的 .disclose-row）。
    // 包装层恒在（只换类，DOM 结构稳定，sortable 节点不重绑）。
    // fork 谱系缩进（branchDepths 产出；0/缺省不改变既有行距）。
    const depth = rowDepthById.get(id) ?? 0;
    const vars: Record<string, number | string> = {};
    if (depth > 0) vars["--session-row-depth"] = `${depth * 12}px`;
    return (
      <SessionRowScope
        key={key}
        group={group}
        meta={metasById.get(id)}
        branchStem={rowStemById.get(id)}
      >
        <div
          className={disclosure}
          style={Object.keys(vars).length === 0 ? undefined : (vars as React.CSSProperties)}
        >
          {body}
        </div>
      </SessionRowScope>
    );
  };

  const query = searchQuery.trim();

  if (mode === "search") {
    const ids = search.resultIds;
    return (
      <>
        <SectionHeader collapsible={false} collapsed={false} headerKey="results" label={t('结果')} />
        {ids.length === 0 ? (
          <div
            className="text-(--text-3) grid min-h-16 place-items-center rounded-lg px-2 text-center text-xs"
            data-slot="aui_thread-list-empty"
          >
            {`没有会话匹配“${query}”。`}
          </div>
        ) : (
          ids.map((id) => renderRow(id, "search", id))
        )}
      </>
    );
  }

  const { pinnedIds, rows } = display;
  const sessionRows = rows.filter(
    (r): r is Extract<SessionListRow, { kind: "session" }> => r.kind === "session",
  );
  // dnd-kit 只见渲染序（hermes sessions-section.tsx:438 实锤注释：sortable
  // 集合从 rows 派生而非从数据派生——喂未渲染的序会让落点对着用户没看的
  // 列表算 index，把行放进错误的槽）。分隔线行不是条目，但照 hermes 留在
  // SortableContext 的 children 里（dividers 不 transform，行在其间换位）。
  const sortablePinnedIds = pinnedIds;
  const sortableSessionIds = sessionRows.map((r) => r.id);
  // 行级过渡类（入场/退场各一档）——**两个渲染分支共用**：虚拟化分支的
  // 行同样要淡入/淡出（2026-11-25 用户："默认太生硬"；此前虚拟分支不挂类
  // 是因为旧动画的 max-height 会和 measureElement 打架——现在动画只有
  // opacity/translate，无高度变化，可以安全挂上）。
  const recentRowDisclosure = new Map<string, "disclose-row" | "disclose-row--closing">();
  {
    let bucketKey: string | null = null;
    for (const row of rows) {
      if (row.kind === "divider") {
        bucketKey = row.key;
        continue;
      }
      const bucket = bucketKey ?? "recent";
      const entering = justExpanded.has(bucket) || justExpanded.has("recent");
      const leaving = collapsing.has(bucket) || collapsing.has("recent");
      if (entering) recentRowDisclosure.set(row.id, "disclose-row");
      else if (leaving) recentRowDisclosure.set(row.id, "disclose-row--closing");
    }
  }

  return (
    <SessionListContext.Provider value={ctxValue}>
      {/* 已置顶区（恒在；空态教 ⇧+点击；组内拖排 = pinned 数组序——
          hermes：置顶区一个 ReorderableList，与会话区互不越组）。
          2026-10-06：文案「已置顶→置顶」；2026-10-14 用户定稿标签下距
          （--tl-head-pinned-gap，舒适档 9px——原 37.5px 空白过大）。 */}
      <SectionHeader
        className="pb-[var(--tl-head-pinned-gap,0.6rem)]"
        collapsed={collapsedPinned}
        headerKey="pinned"
        label={t('置顶')}
      />
      {!(collapsedPinned && !collapsing.has("pinned")) &&
        (pinnedIds.length > 0 ? (
          <ReorderableList
            ids={sortablePinnedIds}
            onReorder={(next) => commitReorder("pinned", sortablePinnedIds, next)}
            sensors={dndSensors}
          >
            {pinnedIds.map((id) =>
              renderRow(
                id,
                "pinned",
                `p-${id}`,
                justExpanded.has("pinned")
                  ? "disclose-row"
                  : collapsing.has("pinned")
                    ? "disclose-row--closing"
                    : undefined,
              ),
            )}
          </ReorderableList>
        ) : (
          <PinnedEmptyState />
        ))}

      {/* 会话区（日期分隔线 + 桶内手动序 + 桶折叠；段头 hover ＝新建入口、
              常驻＝侧栏选项钮） */}
      <SectionHeader
        action={
          // hermes 一个动作簇（index.tsx:1781）：+ 与选项钮 gap-0.5 同行。
          <div className="flex shrink-0 items-center gap-0.5">
            <ThreadListNewAria />
            <SidebarViewMenu dividerKeys={dividerKeys} foldCollapsed={foldCollapsed} />
          </div>
        }
        collapsed={collapsedRecent}
        headerKey="recent"
        label={t('会话')}
      />
      {!(collapsedRecent && !collapsing.has("recent")) &&
        (sessionRows.length === 0 && rows.length === 0 ? (
          statusFilter.length > 0 ? (
            // 状态筛选激活导致的空（hermes noFilterMatches 空态——zh
            // 「没有会话符合这些筛选条件」逐字）。
            <div
              className="text-(--text-3) grid min-h-16 place-items-center rounded-lg px-2 text-center text-xs"
              data-slot="aui_thread-list-empty-filtered"
            >
              没有会话符合这些筛选条件
            </div>
          ) : (
            <div className="text-(--text-3) grid min-h-16 place-items-center rounded-lg px-2 text-center text-xs">
              暂无会话
            </div>
          )
        ) : rows.length >= VIRTUALIZE_THRESHOLD ? (
          // 虚拟化分支（hermes virtual-session-list 同构，threshold 25）：
          // ReorderableList 仍持有 DndContext+SortableContext，虚拟行消费
          // context；虚拟 scroller flex-1 min-h-0 吃外层滚动容器剩余高度，
          // 外层自身不再滚（平铺分支不变）。
          <ReorderableList
            ids={sortableSessionIds}
            onReorder={(next) => commitReorder("recent", sortableSessionIds, next)}
            sensors={dndSensors}
          >
            <VirtualSessionList
              renderDivider={(row) =>
                row.variant === "project" ? (
                  <WorkspaceDividerRow bucketKey={row.key} label={row.label} />
                ) : row.variant === "status" ? (
                  <StatusDividerRow bucketKey={row.key} label={row.label} />
                ) : row.variant === "gateway" ? (
                  <GatewayDividerRow bucketKey={row.key} label={row.label} image={row.image} />
                ) : (
                  <DateDividerRow bucketKey={row.key} label={row.label} />
                )
              }
              renderSessionRow={(id, key) => renderRow(id, "recent", key, recentRowDisclosure.get(id))}
              rows={rows as SessionListRow[]}
            />
          </ReorderableList>
        ) : (
          <ReorderableList
            ids={sortableSessionIds}
            onReorder={(next) => commitReorder("recent", sortableSessionIds, next)}
            sensors={dndSensors}
          >
            {(() => {
              // 行所属桶游标（遇到 divider 重置）：入场/退场类按桶（或整段
              // recent）挂——单一过渡，不再按行号计数。
              let dividerKey: string | null = null;
              return rows.map((row) => {
                if (row.kind === "divider") {
                  dividerKey = row.key;
                  return row.variant === "project" ? (
                    <WorkspaceDividerRow
                      key={`div-${row.key}`}
                      bucketKey={row.key}
                      label={row.label}
                    />
                  ) : row.variant === "status" ? (
                    <StatusDividerRow
                      key={`div-${row.key}`}
                      bucketKey={row.key}
                      label={row.label}
                    />
                  ) : row.variant === "gateway" ? (
                    <GatewayDividerRow
                      key={`div-${row.key}`}
                      bucketKey={row.key}
                      label={row.label}
                      image={row.image}
                    />
                  ) : (
                    <DateDividerRow
                      key={`div-${row.key}`}
                      bucketKey={row.key}
                      label={row.label}
                    />
                  );
                }
                const bucket = dividerKey ?? "recent";
                const entering = justExpanded.has(bucket) || justExpanded.has("recent");
                const leaving = collapsing.has(bucket) || collapsing.has("recent");
                return renderRow(
                  row.id,
                  "recent",
                  `r-${row.id}`,
                  recentRowDisclosure.get(row.id) ??
                    (entering ? "disclose-row" : leaving ? "disclose-row--closing" : undefined),
                );
              });
            })()}
          </ReorderableList>
        ))}
    </SessionListContext.Provider>
  );
};

/** 会话区段头的新建入口（hermes SidebarSectionAddButton：hover 显现 ＋）。
 *  悬停提示 = beUI Tooltip（2026-10-16：原生 title= 无动画——嵌套序
 *  Tooltip 在外、New asChild 在内，两层克隆链 Tooltip→New→button）。 */
const ThreadListNewAria: FC = () => {
  const t = useHostT();
  return (
  <Tooltip content={t('新建会话')} side="bottom">
    <ThreadListPrimitive.New asChild>
      <button
        aria-label={t('新建会话')}
        // 盒子/图标分离（2026-10-26）：`size-7`(28) 命中区、图标 14——
        // 原 size-5 + display:block，实测命中盒仅 19×19、图标 14 贴边
        // （用户"左侧栏会话右边的新建按钮圆太小，不好点中"）。
        className="pressable-sm text-(--text-3) hover:bg-(--hover-wash) hover:text-(--text) inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full p-0 opacity-0 transition-opacity group-hover/section:opacity-100 focus-visible:opacity-100"
        type="button"
      >
        <PlusIcon className="size-[var(--size-icon-md)]" />
      </button>
    </ThreadListPrimitive.New>
  </Tooltip>
  );
};

export const ThreadListNew = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<typeof ThreadListPrimitive.New>
>(({ className, ...props }, ref) => {
  return (
    <ThreadListPrimitive.New
      className={cn(
        "hover:bg-(--hover-wash) flex h-8 items-center gap-2 rounded-md px-2.5 text-sm font-normal text-(--text-2)",
        className,
      )}
      data-slot="aui_thread-list-new"
      ref={ref}
      {...props}
    />
  );
});

ThreadListNew.displayName = "ThreadListNew";

const ThreadListSkeleton: FC = () => {
  return (
    <div className="flex flex-col gap-px">
      {Array.from({ length: 5 }, (_, i) => (
        <div
          className="flex h-7 items-center px-2.5"
          key={i}
          role="status"
          aria-label="Loading threads"
          data-slot="aui_thread-list-skeleton-wrapper"
        >
          <Skeleton className="h-3.5 w-full" data-slot="aui_thread-list-skeleton" />
        </div>
      ))}
    </div>
  );
};

// ── 行（hermes SidebarSessionRow compact 形态：圆点 lead + 标题 + ⋯）───────

/** hover 跑马灯测量（hermes armMarquee/disarmMarquee 逐字）：真实溢出才
 *  上弦——CSS 测不了 overflow；动画距离按 80px/s 等速。状态进 DOM 属性，
 *  不进 React state（hover 不得重渲 memoized 行）。 */
const MARQUEE_PX_PER_SECOND = 80;

function armMarquee(event: ReactPointerEvent<HTMLElement>) {
  const el = event.currentTarget;
  const distance = el.scrollWidth - el.clientWidth;
  if (distance > 2) {
    // 关键帧 65% 行程（10%→75%）；按目标等速反推总时长。
    el.style.setProperty("--marquee-d", `${distance}px`);
    el.style.setProperty(
      "--marquee-t",
      `${Math.max(1, distance / MARQUEE_PX_PER_SECOND / 0.65)}s`,
    );
    el.dataset.marquee = "true";
  }
}

function disarmMarquee(event: ReactPointerEvent<HTMLElement>) {
  delete event.currentTarget.dataset.marquee;
}

// 会话行菜单（⋯ 与右键共用一份）：底色/圆角/投影/进出场**全部由 motion
// ContextMenu 表面提供**（2026-10-26 归拢——与全局右键菜单、模型
// 选择器同一套动效），这里只留宽度与项文字色。
const MENU_CONTENT_CLASS = "w-40";

const MENU_ITEM_BASE = "gap-2 text-[13px]";

const DESTRUCTIVE_ITEM_CLASS = "text-destructive";

const ACTION_ICONS: Record<SessionActionId, FC<{ className?: string }>> = {
  rename: PencilIcon,
  // hermes identity 组的 pin 项图标恒为 'pin'（文案才随状态翻转）
  pin: PinIcon,
  // read-state 项的图标随状态（hermes：unread → 'mail-read'，read → 'mail'
  // ——见 renderDropdownItems 的动态分支；此处为缺省位）
  unread: MailIcon,
  "copy-id": ClipboardIcon,
  branch: GitForkIcon,
  export: DownloadIcon,
  archive: ArchiveIcon,
  delete: TrashIcon,
};

const ThreadListItemInner: FC = () => {
  const isRunning = useAuiState((s) => s.threadListItem.isRunning);
  const threadId = useAuiState((s) => s.threadListItem.id);
  const title = useAuiState((s) => s.threadListItem.title);
  const auiActive = useAuiState(
    (s) => s.threads.mainThreadId === s.threadListItem.id,
  );
  // 冷切换的对话区换线程被推迟到预览就绪（避免空白帧），高亮不能跟着晚：
  // 目录 activeId 是点击即写的乐观选中，二者取或 = 点击立刻亮、内容稍后到。
  const catalogActive = useStore(sessionCatalog, (s) => s.activeId === threadId);
  const isActive = auiActive || catalogActive;
  const isPinned = useSessionManage((s) => s.pinned.includes(threadId));
  // fork 点清单（活动会话才谈得上「分支」——pi fork 作用于当前打开的会话
  // 文件；非活动行/无落盘 user 消息 → 该项禁用）。
  // 订阅只取**计数**（原始值）：数组成交引用会在切会话的 requestRefresh 里
  // 整体更换，按数组订阅会让每一行都跟着重渲染；完整清单在动作触发时从
  // getState() 现取（2026-11-19 性能轮）。
  const forkPointCount = useStore(branchBridge, (s) => s.forkPoints.length);
  const ctx = useContext(SessionListContext);
  // dnd-kit 行绑定（SortableRowBridge 提供；搜索段 = null ⇒ 不可排、跨面照拖）。
  const sortable = useContext(SortableRowContext);
  // 行展示元数据（ThreadListSections 经 context 下发）——figures/时间戳/
  // 未读水位/导出路径从这里读，行组件不各自订阅 threadItems。
  const meta = ctx?.meta;
  // fork 分支干（hermes session-branch-tree：子行名前的 ├─ / └─）——
  // 2026-11-26 对齐：子行嵌套在父行下，行首画分支干。
  const branchStem = ctx?.branchStem;
  const path = meta?.path;
  const messageCount = meta?.messageCount ?? 0;
  const aui = useAui();
  // 档案标签（hermes session-row 的 showProfileTags）：只在「显示全部配置
  // 档案」聚合视图里出现——具名环境的行带一个圆形 bot 头像角标，本体行无
  // 标签（上游同判据：normalizeProfileKey !== 'default'）。
  const rowProfile = meta?.profile;
  const showAllProfiles = useSidebarView((s) => s.showAllProfiles);
  const rowProfileBot = useMemo(
    () => (rowProfile ? botsStore.getState().bots.find((b) => b.name === rowProfile) : undefined),
    [rowProfile],
  );

  // 项目归属由工作区本身表达（用户口径：工作区 = 项目），侧栏不再提供
  // “移到项目”动作；sessionProjects 仅保留给设置页/未来跨工作区项目。

  // 未读/归档态（客户端水位语义——hermes session-unread/archive 对偶）。
  const isArchived = useSessionArchive((s) => s.archived.includes(threadId));
  // 待审批数（引擎工具审批，approval-queue 按会话分桶）：审批期间工具被拦着，
  // 行首圆点优先显示（amber），后台会话也能看见。
  const approvalCount = useStore(approvalQueue, (s) => s.bySession[threadId]?.length ?? 0);
  const isUnread = useSessionUnread((s) =>
    isRowUnread({ id: threadId, messageCount }, s.seen, s.markers),
  );

  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // 菜单开合状态（⋯ 与右键共用同一个菜单实例，只是锚点不同）。
  // beui ContextMenu 关闭时不抢焦点，所以不需要 hermes 的
  // suppressCloseFocusRef（重命名/删除对话框的输入框不会被行抢走焦点）。
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<"trigger" | "point">("trigger");
  const [menuPoint, setMenuPoint] = useState({ x: 0, y: 0 });
  const kebabRef = useRef<HTMLButtonElement | null>(null);
  // 行第一次可见（挂载）就预取尾部一页——Robrix `PREPAGINATE_VISIBLE_ROOMS`
  // 的逐字语义（首次绘制即发 50 条预分页，见 rooms_list.rs:2045）。
  // 每行只做一次（prefetchedPaths），失败时悬停可再试。
  useEffect(() => {
    if (path) prefetchTranscriptPeek(path);
  }, [path]);
  // 悬停 250ms 补一次（首见失败/缓存过期）：点击打开时 peek 直接命中，
  // 首屏不再等文件 IO。
  const prefetchTimerRef = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      if (prefetchTimerRef.current !== undefined)
        window.clearTimeout(prefetchTimerRef.current);
    },
    [],
  );
  const armPrefetch = () => {
    if (!path) return;
    if (prefetchTimerRef.current !== undefined)
      window.clearTimeout(prefetchTimerRef.current);
    prefetchTimerRef.current = window.setTimeout(() => {
      prefetchTimerRef.current = undefined;
      if (path) prefetchTranscriptPeek(path);
    }, 250);
  };
  const disarmPrefetch = () => {
    if (prefetchTimerRef.current === undefined) return;
    window.clearTimeout(prefetchTimerRef.current);
    prefetchTimerRef.current = undefined;
  };

  // ── 动作实现（⋯ 与右键共用；数据面真相在 runtime 适配器/桥，失败在那
  //    里 console.error 可见）──
  const handlers: Record<SessionActionId, () => void> = {
    rename: () => {
      setRenameOpen(true);
    },
    pin: () => sessionCatalog.getState().togglePin(threadId),
    // hermes read-state 项：未读 → 确认已读（水位 := 当前 count + 撤显式
    // 标记）；已读 → 显式标记未读（水位之外的第二未读源）。
    unread: () => {
      if (isUnread) {
        sessionCatalog.getState().ackSession(threadId, messageCount);
      } else {
        sessionCatalog.getState().markSessionUnread(threadId);
      }
    },
    "copy-id": () => {
      // 菜单关闭后 webview 可能失焦（NotAllowedError: Document is not
      // focused）——先还焦点再写剪贴板；仍失败走 console.error（可见）。
      const write = () =>
        navigator.clipboard.writeText(threadId).catch((err) => {
          console.error("[session] 复制会话 ID 失败", err);
        });
      if (document.hasFocus()) {
        void write();
      } else {
        window.focus();
        void write();
      }
    },
    branch: () => {
      const points = branchBridge.getState().forkPoints;
      const last = points[points.length - 1];
      if (!last) return;
      branchBridge.getState().requestFork(points.length - 1, last.text);
    },
    export: () => {
      if (typeof path !== "string") {
        console.error(`[session] 会话 ${threadId} 缺少 path，无法导出`);
        return;
      }
      void exportSessionHtml({ sessionId: threadId, path, title }).catch((e) => {
        console.error("[session] 导出失败（HTML 未落盘）", e);
      });
    },
    archive: () => sessionCatalog.getState().toggleArchive(threadId),
    delete: () => {
      setDeleteOpen(true);
    },
  };

  const specs = useMemo(
    () =>
      projectSessionActions({
        pinned: isPinned,
        branchDisabled: !isActive || forkPointCount === 0,
        unread: isUnread,
        archived: isArchived,
      }),
    [isPinned, isActive, forkPointCount, isUnread, isArchived],
  );

  // ── 行尾标注（hermes session-row figures 段照抄）：
  //    rowMeta 开关（时间/tokens/成本）共享一个右对齐槽，` · ` 连读；
  //    hermes「The last thing in the trailing slot hands its place to the
  //    ⋯ button on hover」——tail 元素 hover 隐没（min-w-5 = kebab 宽，
  //    布局不跳），kebab 转绝对定位压进该槽。age 显示时全部 figures 归
  //    head、tail = age；age 不显示时最后一项 figures 留在 tail。
  const rowMetaFlags = useSidebarView((s) => s.rowMeta);
  const usage = useSessionUsage((s) => (path ? s.rows[path] : undefined));
  // hermes：timestamp = last_active || started_at——lastActiveMs 缺失回退
  // 创建时刻（pi header.timestamp）。
  const inboxStyle = useSidebarView((s) => s.inboxStyle);
  const tsMs = meta?.lastActiveMs || meta?.createdMs || 0;
  const age =
    rowMetaFlags.includes("updated") && tsMs > 0 ? sessionRowAge(tsMs) : null;
  const absoluteAge =
    tsMs > 0 ? formatMessageTimestamp(new Date(tsMs), THREAD_TIME_LABELS) : "";
  const figures = buildSessionFigures(
    rowMetaFlags.filter((m): m is "tokens" => m === "tokens"),
    usage,
  );
  const figParts = figures ? figures.split(" · ") : [];
  const head = age ? figParts.join(" · ") : figParts.slice(0, -1).join(" · ");
  const tailText =
    age ?? (figParts.length > 0 ? figParts[figParts.length - 1]! : null);
  // Inbox style：第二行承载时间·消息数，行尾标注让位（hermes 卡片行）
  const hasTrailing = !inboxStyle && (head !== "" || tailText !== null);


  // ⋯ 菜单与右键菜单**同一份投影**（hermes SessionContextMenu 同源机制）：
  // 两个入口都走 beui ContextMenu，只是锚点不同（⋯ = 触发钮，右键 = 落点），
  // 观感与全局右键菜单、模型选择器完全一致（2026-10-26 归拢）。
  const renderMenuItems = () =>
    specs.map((spec) =>
      spec.kind === "separator" ? (
        <ContextMenuSeparator key={spec.id} />
      ) : (
        <ContextMenuItem
          className={cn(MENU_ITEM_BASE, spec.destructive && DESTRUCTIVE_ITEM_CLASS)}
          disabled={spec.disabled}
          key={spec.id}
          onSelect={() => handlers[spec.id]()}
        >
          {(() => {
            // read-state 项动态图标（hermes session-actions-menu identityItems
            // 第三项：unread → 'mail-read'，read → 'mail'——文案随状态、
            // 图标也随状态，是清单里唯一的一处）。
            const Icon =
              spec.id === "unread" && isUnread ? MailOpenIcon : ACTION_ICONS[spec.id];
            return <Icon className="size-3.5 shrink-0" />;
          })()}
          <span>{spec.label}</span>
        </ContextMenuItem>
      ),
    );

  return (
    <>
      <ContextMenu
        align="end"
        anchor={menuAnchor}
        onOpenChange={(next) => {
          // 受控开合必须**双向镜像**：⋯ 左键开合走 ContextMenuAnchor 的
          // onClick → setOpen(true) → 这里；只处理关闭会把打开请求吞掉，
          // ⋯ 永久点不开（2026-11-19 CDP 实测：右键可开、⋯ 不可开）。
          setMenuOpen(next);
          // 关闭后锚态复位："⋯ 左键"依赖 anchor==="trigger" 分支，右键把它
          // 置成 "point" 后不复位 → 该行的 ⋯ 从此失效。
          if (!next) setMenuAnchor("trigger");
        }}
        open={menuOpen}
        point={menuPoint}
        side="bottom"
        sideOffset={6}
      >
        <ThreadListItemPrimitive.Root
          ref={sortable?.ref}
          // 选中态高亮跟着**点击**（catalogActive）跑：冷切换的换线程被推迟到
          // 预览就绪，原语的 isActive 会晚 0.2–0.4s，高亮跟不上点击。
          data-active={isActive ? "true" : undefined}
          className={cn(
            // hover 洗底已移除（v8.1 悬停滑动 pill 接管——行自身再画半透明底
            // 会与 pill 叠成双层，2026-10-14）；active 整行横条同样移除
            // （2026-10-15 用户："为什么整个会话有个横条的高亮……都是文字
            // 点击效果"）——选中态 = 标题文字品牌色，规则在 panes.css
            // （[data-slot=...][data-active] title 规则，避免与 hover 工具类
            // 的生成序打特异性官司）。
            "group/row relative grid min-h-[var(--tl-row-min-h,1.625rem)] grid-cols-[minmax(0,1fr)_auto] items-stretch rounded-md py-[var(--tl-row-pad-y,0.25rem)] pr-2 transition-colors focus-visible:outline-none pressable-row",
            // 拖起态逐字 hermes session-row.tsx:369——lifted 行盖过下层
            // （z-10 + 不透明侧栏表面，「translucency let the rows below
            // bleed through」的解法）+ grabbing 光标；压暗 0.45 由跨面
            // pointer 机器 engage 时内联施加（session-drag.ts 实锤值）。
            sortable?.dragging && "z-10 cursor-grabbing bg-(--surface)",
          )}
          data-slot="aui_thread-list-item"
          style={sortable?.style}
          onPointerEnter={armPrefetch}
          onPointerLeave={disarmPrefetch}
          onContextMenu={(e) => {
            // 行上右键 = 落点式菜单（与全局右键同一形态）；preventDefault
            // 压掉 WebView2 原生菜单。
            e.preventDefault();
            e.stopPropagation();
            setMenuAnchor("point");
            setMenuPoint({ x: e.clientX, y: e.clientY });
            setMenuOpen(true);
          }}
          onClickCapture={(e) => {
            // 修饰键手势解析（hermes resolveSessionRowClick）：⇧ = 置顶；
            // ⌥+⇧ = 归档（客户端归档——重审计 #6 落地）；纯点击 = 恢复会话
            // （Trigger 原生语义放行）。newTab / newWindow 数据面不适用
            // （主区单会话投影，重审计 #7），吞掉默认行为不误伤。
            const target = e.target as HTMLElement | null;
            if (target?.closest("[data-row-actions]")) return;
            const action = resolveSessionRowClick(
              { altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey },
              { canOpenWindow: false },
            );
            if (action === "resume") {
              // 主区在技能页时点会话行 = 回到聊天（hermes 路由语义：点会话
              // = 回 /chat）。见 main-view-store.ts 的"回到聊天的路径"。
              mainViewStore.getState().showChat();
            } else if (action === "pin") {
              e.preventDefault();
              e.stopPropagation();
              sessionCatalog.getState().togglePin(threadId);
            } else if (action === "archive") {
              e.preventDefault();
              e.stopPropagation();
              sessionCatalog.getState().toggleArchive(threadId);
            } else {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          onPointerDown={(e) => {
            if (!ctx) return;
            // 双机器并行（hermes session-row.tsx:374-395 实锤）：同一
            // pointerdown 同时起「跨面 pointer 会话」与「dnd-kit 列表排序」，
            // 各管各的区域、互不仲裁——侧栏上只有排序有目标（pointer 机器
            // 拒绝区），对话栏内容区上只有 pointer 机器有目标。释放落在谁
            // 的合法区就谁提交。把手/⋯ 动作簇自带监听，行壳不重复起拖
            // （hermes :385 同款豁免选择器）。
            if ((e.target as HTMLElement).closest("[data-reorder-handle], [data-row-actions]")) return;
            // 跨面拖拽（v8.1 恢复；2026-10-15 落点感知；2026-10-16 指针
            // 跟随 chip）：拖出到对话栏内容区松手 → 按落点开该会话分栏
            // （session-drag.ts 的 dockview 版；openSessionTabBridge 带
            // { referenceGroup, direction } = shell 侧 addPanel 落位——
            // center=堆叠进该组、四边=向该边分栏；ghostLabel = 拖起时
            // 鼠标上的会话名 chip，hermes createDragGhost 语义）。
            startSessionRowDrag(e, {
              onCommitOpenTab: (position) => openSessionTabBridge(threadId, position),
              ghostLabel: title ?? "New Chat",
            });
            sortable?.dragHandleProps.onPointerDown?.(e);
          }}
        >
          <ThreadListItemPrimitive.Trigger
            // 2026-10-16 方案 A-2：会话行对齐左栏文字列。
            // 原 `pl-2`（根字号 15px 下 = 7.5px 半像素）+ 圆点槽 size-3.5(13px)
            // + gap-1.5(5.625px) → 文字落 48；而组头/入口条文字在 54（= 30 gutter
            // + 16 图标 + 8 gap）——**圆点槽 13 ≠ 图标 16** 是第三种宽度，导致对不齐。
            // 改为：圆点槽宽 = --rail-icon(16)、gap = --rail-icon-gap(8)，
            // 左内距 = gutter − list-inset（把容器已加的那段补回来），
            // 于是 圆点 30 / 文字 30+16+8 = 54 与其余两列一致。
            className="pressable-row flex h-full min-w-0 items-center self-stretch rounded-md py-0.5 pr-2 text-start outline-none"
            style={{
              paddingLeft:
                "calc(var(--rail-gutter) - var(--rail-list-inset) + var(--session-row-depth, 0px))",
              gap: "var(--rail-icon-gap)",
            }}
            data-slot="aui_thread-list-item-trigger"          >
            {/* lead：状态圆点，hover 与拖拽把手互换（hermes SidebarRowGrab）。
                未读 = 成功绿实心（hermes --ui-success，DOT_VARIANTS.unread）；
                归档行 = lead 位换归档字形（hermes：archived has no live
                status to paint——archive glyph takes the dot's slot）。
                sortable 行 = 把手（hermes chrome.tsx:324-364 SidebarRowGrab：
                完整 dragHandleProps——role/tabIndex+键盘/指针激活器只归把手，
                容器带键盘激活器会让 ⋯ 钮一聚焦就空格起拖、rename 对话框吞
                空格 #83617；行壳只转发 onPointerDown）。data-reorder-handle
                是行壳 onPointerDown 的豁免选择器。 */}
            <span
              {...(sortable?.dragHandleProps ?? {})}
              aria-hidden={sortable ? undefined : true}
              aria-label={sortable ? `拖动排序 ${title ?? "New Chat"}` : undefined}
              className={cn(
                // 圆点槽宽 = --rail-icon(16)，与入口条图标同宽——会话行文字才能
                // 落到与组头/入口条相同的 --rail-text-col(54)（2026-10-16 方案 A-2：
                // 原 size-3.5 = 13px，是左栏的"第三种图标宽"）。
                "relative grid shrink-0 place-items-center overflow-hidden",
                sortable && "group/handle cursor-grab touch-none active:cursor-grabbing",
              )}
              style={{ width: "var(--rail-icon)", height: "var(--rail-icon)" }}
              data-reorder-handle={sortable ? "" : undefined}
              data-slot="aui_thread-list-item-lead"
              onClick={sortable ? (e) => e.stopPropagation() : undefined}
            >
              {isArchived ? (
                <ArchiveIcon className="text-(--text-4) size-[var(--size-icon-sm)] transition-opacity group-hover/row:opacity-0" />
              ) : (
                <span
                  className={cn(
                    "rounded-full transition-opacity group-hover/row:opacity-0",
                    approvalCount > 0
                      ? "bg-amber-500 size-1.5 motion-safe:animate-pulse"
                      : isRunning
                        ? "bg-(--fl-accent) size-1.5"
                        : isUnread
                          ? "bg-(--success) size-1.5"
                          : "bg-(--text-4) size-1",
                  )}
                  data-slot={approvalCount > 0 ? "aui_thread-list-item-approval" : "aui_thread-list-item-running"}
                />
              )}
              <GripVerticalIcon className="text-(--text-4) absolute size-[var(--size-icon-sm)] opacity-0 transition group-hover/row:opacity-80" />
            </span>
            {isUnread && !isRunning && <span className="sr-only">已完成 — 未读</span>}
            <span className="min-w-0 flex-1 self-center">
              <span
                className="hover-marquee text-(--side-text) group-hover/row:text-(--text) block truncate text-(length:--side-row-size) font-(weight:--side-row-weight) leading-[1.45]"
                data-slot="aui_thread-list-item-title"
                onPointerEnter={armMarquee}
                onPointerLeave={disarmMarquee}
              >
                <span className="hover-marquee-inner">
                  {branchStem ? (
                    <span
                      aria-hidden
                      className="text-(--text-4) mr-0.5 font-mono text-[0.625rem] leading-none"
                      data-slot="aui_thread-list-item-branch-stem"
                    >
                      {branchStem}
                    </span>
                  ) : null}
                  <ThreadListItemPrimitive.Title fallback="New Chat" />
                </span>
              </span>
              {/* Inbox style（hermes 卡片行）：第二行 = 时间 · 消息数；
                  行尾标注让位（tail 不渲染）。 */}
              {inboxStyle && (
                <span
                  className="text-(--text-3) block truncate text-[0.6875rem] leading-[1.3]"
                  data-slot="aui_thread-list-item-inbox-line"
                >
                  {absoluteAge || "刚刚"}
                  {typeof messageCount === "number" ? ` · ${messageCount} 条消息` : ""}
                </span>
              )}
            </span>
            {isRunning && <span className="sr-only">会话运行中</span>}
          </ThreadListItemPrimitive.Trigger>
          {/* 行操作簇（hermes [data-row-actions]：拖拽豁免区。行尾标注
              （figures/age）占槽在先，kebab 转 absolute 压进槽尾——tail 元素
              hover 隐没让位，同 hermes session-row 的 TAIL_HIDES/KEBAB 机制） */}
          <div
            className="z-[2] relative flex shrink-0 items-center justify-end gap-1 self-stretch"
            data-row-actions=""
          >
            {showAllProfiles && rowProfile !== undefined && (
              <img
                alt=""
                aria-hidden
                className="size-3.5 shrink-0 rounded-full object-cover transition-opacity group-hover/row:opacity-0"
                src={rowProfileBot?.image?.trim() || DEFAULT_BOT_AVATAR}
                title={rowProfileBot ? botDisplayName(rowProfileBot) : rowProfile}
              />
            )}
            {hasTrailing && (
              <span className="text-(--text-3) pointer-events-none whitespace-nowrap text-[0.625rem] leading-none">
                {head ? (
                  <span>
                    {head}
                    {" · "}
                  </span>
                ) : null}
                <time
                  aria-label={age ? `${age}, ${absoluteAge}` : undefined}
                  className="inline-block min-w-5 text-right transition-opacity group-hover/row:opacity-0"
                  dateTime={age ? new Date(tsMs).toISOString() : undefined}
                  title={age ? absoluteAge : undefined}
                >
                  {tailText}
                </time>
              </span>
            )}
            {/* ⋯ 触发钮：锚点 = 自己（anchor='trigger'），左键开合由
                ContextMenuAnchor 接管。命中盒 size-7(28) 与侧栏选项钮同档，
                图标 14px 居中——用户"圆太小了不好点中"的定稿值。 */}
            <ContextMenuAnchor>
              <button
                aria-label="会话操作"
                className={cn(
                  "text-transparent group-hover/row:text-(--text-3) hover:bg-(--hover-wash) hover:text-(--text) focus-visible:bg-(--hover-wash) focus-visible:text-(--text) data-[state=open]:bg-(--hover-wash) data-[state=open]:text-(--text) inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full p-0 transition-colors duration-100 pressable-sm",
                  hasTrailing && "absolute right-0",
                )}
                data-slot="aui_thread-list-item-more"
                ref={kebabRef}
                type="button"
              >
                <MoreVerticalIcon className="size-[var(--size-icon-md)]" />
                <span className="sr-only">会话操作</span>
              </button>
            </ContextMenuAnchor>
          </div>
        </ThreadListItemPrimitive.Root>
        {/* ⋯ 与右键共用同一个菜单：锚点在打开时决定（trigger = 按钮下挂，
            point = 右键落点）。两份菜单同一份 spec 投影，永不漂移。 */}
        <ContextMenuContent
          ariaLabel="会话操作"
          className={MENU_CONTENT_CLASS}
        >
          {renderMenuItems()}
        </ContextMenuContent>
      </ContextMenu>
      <RenameSessionDialog
        currentTitle={title ?? ""}
        onOpenChange={setRenameOpen}
        open={renameOpen}
        onRename={async (next) => {
          await aui.threadListItem.rename(next);
        }}
      />
      <DeleteSessionDialog
        onDelete={async () => {
          await aui.threadListItem.delete();
        }}
        onOpenChange={setDeleteOpen}
        open={deleteOpen}
        sessionTitle={title ?? "New Chat"}
      />
    </>
  );
};

/** 会话行（memo 化，2026-11-19 性能轮）：组件无 props，自身订阅（useAuiState /
 *  useStore / context）照常触发重渲染；父列表的重渲染不再波及未变的行——
 *  切会话实测整侧栏 30 行的重渲染风暴（含每行 Radix 包装的 ref/Presence 与
 *  对话框骨架）由此消掉。 */
export const ThreadListItem = memo(ThreadListItemInner);

/** `ItemByIndex` 的组件表——**模块级常量**：内联对象字面量每次渲染都是新
 *  引用，若被当作 props 透传会把行的 memo 比对打穿（2026-11-19 性能轮，
 *  与 memo 化配套）。 */
const ITEM_COMPONENTS = { ThreadListItem } as const;
