/**
 * dockview 壳（v8.0 M1）——出厂三栏 + 栏动词 + 持久化 + 打开页生命周期 +
 * 会话分栏桥。语义平移自 flex-layout.tsx（映射表 docs/architecture.md §6）。
 *
 * dockview 8.5.1 实测类型事实（对型依据，勿凭旧版文档写）：
 * - 序列化 leaf data 是**组视图状态** GroupPanelViewState：`{ id（组 id）,
 *   views: [panelId…] }` + CoreGroupOptions（hideHeader/constraints/
 *   initialWidth 随序列化 round-trip）；panel 内容（contentComponent/
 *   params/tabComponent）在顶层 panels 记录，组按 id 引用；
 * - grid.orientation 是 dockview-core 的 Orientation 枚举；grid height/
 *   width 必填（存档值，加载时按容器归一）；
 * - 拖拽拦截 = api.onWillDragPanel/onWillDragGroup（react 层无此 prop）；
 * - 无面板关闭拦截 API → open 页签用自定义 tabComponent（无 ✕ 头）实现
 *   "根面板不可关"；
 * - params 必须可序列化——回调经组件闭包注入，不进 params；
 * - 组移动 = groupApi.moveTo（零组件卸载）；整列摘除/拼回 = toJSON 手术
 *   + fromJSON（panel 重挂，hide/show 专属）。
 *
 * 持久化：布局 JSON `mirach.harness.layout.v10`（v8 及更早 flexlayout 存档
 * 作废不迁移）；栏旗标/快照沿用 colflags.v1/colstash.v1（语义不变）。
 */
import {
  DockviewReact,
  type IDockviewGroupDragGhostProps,
  DockviewReadyEvent,
  type IDockviewPanelProps,
  type IDockviewPanelHeaderProps,
  type DockviewApi,
  type SerializedDockview,
} from 'dockview-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LogicalSize } from '@tauri-apps/api/window'
import { FileIcon, FolderTreeIcon, RadioIcon, SquareTerminalIcon, XIcon } from 'lucide-react'

import { Titlebar } from '@/app/shell/titlebar-component'
import { BottomWave } from '@/components/bottom-wave'
import { ResizeHandles } from './resize-handles'
import { GlobalKeybinds } from './global-keybinds'
import { inTauri, appWindow } from '@/lib/tauri-window'
import { WINDOW_MIN_W } from '@/lib/window-metrics'
import { readFileBrowserOpen, subscribeFileBrowser, writeFileBrowserOpen } from '@/lib/file-browser-pref'
import { SessionThreadPane } from '@/components/panes/session-thread-pane'
import { clearPrefetchedPeek } from '@/components/assistant-ui/transcript-paging'
import { repairDockStateOrNull } from '@/components/layout/dock-state-repair'
import { LeftRailPane } from '@/components/panes/left-rail-pane'
import { PluginPane } from '@/components/panes/plugin-pane'
import { botsFeatureDesiredNow, useBotsFeatureDesired, useBotsFeatureEnabled } from '@/plugins/bots-gate'
import { radioFeatureEnabledNow, useRadioFeatureEnabled } from '@/plugins/radio-gate'
import { PluginWorkspacePane } from '@/components/panes/plugin-workspace-pane'
import { pruneOrphanWorkspacePanels, workspacePanelClosed } from '@/components/layout/plugin-workspaces'
import { registry } from '@/hermes-shim/contrib/registry'
import { BOTS_PANEL_ID, botsPanelStore, rememberBotsWidth } from '@/components/panes/hub/bots-panel-actions'
import { HermesFileTreePane } from '@/components/panes/hermes-sidebar/hermes-file-tree-pane'
import { HermesPreviewPane } from '@/components/panes/hermes-sidebar/hermes-preview-pane'
import { setPreviewOpener } from '@/components/panes/hermes-sidebar/preview-opener'
import { ReviewPanelHost } from '@/components/panes/review-pane'
import { ProfilesPage } from '@/components/layout/profiles-page'
import { RadioPane } from '@/components/panes/radio-pane'
import { SubagentDetailPane } from '@/components/panes/subagent-detail-pane'
import { setSubagentDetailOpener } from '@/components/panes/subagent-detail-opener'
import { PlanDetailPane } from '@/components/panes/plan-detail-pane'
import { AgentDirectoryPane } from '@/components/panes/agent-directory-pane'
import { WorkflowRunDetailPane } from '@/components/panes/workflow-run-detail-pane'
import {
  setAgentDirectoryOpener,
  setPlanDetailOpener,
  setWorkflowRunOpener,
} from '@/components/panes/status-pane-openers'
import { MainWorkspacePane } from '@/components/panes/main-workspace-pane'
import { TerminalPane } from '@/components/panes/terminal-pane'
import { isTerminalPanelId } from '@/components/panes/terminal/terminal-tabs'
import { OpenPage, type OpenPageKind } from '@/components/panes/open-page'
import { sessionCatalog, sessionDisplayName } from '@/components/panes/session-manage/session-catalog'
import { setWorkspaceRoot, workspaceRootStore } from '@/lib/workspace-root'
import {
  setSessionColumnOpener,
  setSessionTabOpener,
  type SessionTabDropPosition,
} from '@/components/panes/session-manage/session-tab-bridge'
import { TabStripLeading, TabStripTrailing } from './tab-strip-arrows'
import { AssistantRuntime } from '@/components/assistant-ui/runtime'
import {
  alignVisibleToOrder,
  columnFlagsOf,
  factoryLayout,
  LAYOUT_KEY,
  layoutResetInProgress,
  normalizeColumns,
  persistFlagsColOrder,
  repinRailWidths,
  rootPanelsGroup,
  setPanelsHidden,
  setRailTargetWidth,
  withoutColumnMorph,
} from './dockview-column-ops'
import {
  applySessionPanels,
  captureSessionPanels,
  loadSessionPanels,
  saveSessionPanels,
} from './session-panel-layout'
import {
  CHAT_MIN_WIDTH,
  leftRailDefaultWidth,
  panelsRailDefaultWidth,
  RAIL_DEFAULT_WIDTH,
  RAIL_MAX_WIDTH,
  RAIL_MIN_WIDTH,
} from './rail-metrics'
import { NO_MAXIMUM } from './column-constraints'
import { radialDropResolver } from './drop-geometry'
import { openPagePanel, panelsDropPosition, splitPanelOut } from './open-page-actions'

// ── 出厂布局（三栏）：[左栏 | 主栏 | 面板栏] ─────────────────────────────────
// factoryLayout / LAYOUT_KEY 在 dockview-column-ops.ts（2026-10-16：「默认
// 布局」复位动词 = 第二消费方，单源防漂移）——本文件只消费：boot 灌布局 +
// 出厂双轨钉宽 300 + 持久化读写。栏宽口径见 rail-metrics.ts。
/**
 * 当前是否有非空文字选区。
 *
 * 用在 panel/组拖拽的准入拦截：pointer DnD 后端不看选区，用户在消息/代码上
 * 选区后拖动会把面板拖出去（用户 2026-11-27 实报）。有选区 = 用户在做
 * 文字选择，不是拖页签。
 */
/**
 * 当前是否处在「非页签来源」的原生 HTML5 拖拽会话里。
 *
 * 为什么需要：dockview 的落点浮层/`onUnhandledDragOver` 只看 dragenter，
 * **不校验 dataTransfer 里有没有它自己的 payload**——所以在消息正文上拖
 * 选中的文字（原生 text drag）经过内容区时，照样会冒出「拖拽标签的落点」，
 * pointer 后端下还会真的把面板拖出去（2026-11-27/28 用户两次实报）。上一
 * 轮的 `onWillDragPanel` 选区守卫只能拦 pointer 后端的面板拖拽，拦不了原生
 * 文字拖拽的 dragenter。
 *
 * 这里在 document 捕获相按**拖拽源**分类：
 * - 源元素带 `draggable`（dockview 页签 chip、审查文件树行）→ 放行；
 * - 其余（多数 = 选中文字）→ 标记 foreign 并直接 `preventDefault()` 取消
 *   原生拖拽会话（连 ghost 都不产生）；三个落点钩子同时对该标记拒绝，
 *   双保险（某些情况下 dragstart 的默认行为被外部接管时仍有兜底）。
 */
let foreignNativeDrag = false

function isDragFromDraggableSource(target: EventTarget | null): boolean {
  const el = target as Element | null
  if (!el || typeof el.closest !== 'function') return false
  // `.dv-tab` = dockview 页签（draggable=true 会被 React 反射成属性，这里
  // 直接按属性判就够）；`[draggable="true"]` 覆盖文件树行等应用自有拖拽源。
  return el.closest('.dv-tab, [draggable="true"]') !== null
}

const loadLayout = (): SerializedDockview | null => {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SerializedDockview
    // 坏档防御（2026-10-14 实锤）：曾出现 views:[] 的空 leaf 存档——
    // 分栏手术中途状态被持久化后，后续启动递归恶化（手术找不到左栏 leaf
    // → 报"不在场"→ 树越掏越空）。**凡根行有 leaf.views 为空数组的
    // 存档判废**，回出厂布局（错误可见，不静默吞）。
    const root = (parsed as unknown as { grid?: { root?: { data?: { data?: { views?: unknown } }[] } } })
      .grid?.root
    const kids = root?.data ?? []
    const badIdx = kids.findIndex((k) => Array.isArray(k?.data?.views) && k.data!.views!.length === 0)
    if (badIdx >= 0 || kids.length === 0) {
      console.error('[dv-shell] 布局存档含空 leaf（坏档）——判废回出厂布局', { badIdx, kids: kids.length })
      localStorage.removeItem(LAYOUT_KEY)
      return null
    }
    return parsed
  } catch (e) {
    console.error('[dv-shell] 布局存档解析失败——出厂布局', e)
    return null
  }
}

const saveLayout = (json: SerializedDockview): void => {
  try {
    // 结构性拒绝：旗标说「左栏/面板栏在场」而存档里没有对应 region 的
    // panel = 加载/卸载中途的半成品树。2026-11-24 实测：HMR 重载期间
    // 旧实例可能把只剩左栏+主栏的临时树写成正式存档，之后每次启动都丢栏。
    const flags = columnFlagsOf()
    const hasRegion = (region: string): boolean =>
      Object.values(json.panels ?? {}).some(
        (p) => (p as { params?: { region?: string } }).params?.region === region,
      )
    if (!flags.leftHidden && !hasRegion('left')) {
      console.error('[dv-shell] 左栏旗标未隐藏但布局无左栏——拒绝落盘')
      return
    }
    if (!flags.panelsHidden && !hasRegion('panels')) {
      console.error('[dv-shell] 面板栏旗标未隐藏但布局无面板——拒绝落盘')
      return
    }
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(json))
  } catch (e) {
    console.error('[dv-shell] 布局存档写入失败', e)
  }
}

/**
 * 窗口跟列数走（2026-11-24 用户："左右分栏"）：把 routines 拉到面板栏
 * 右侧 = 第五列，1280 窗口装不下就会从右边裁掉。这里按**每列组的最小宽**
 * 求和（上下堆叠的组按 x 去重，只算一次），窗口不够就长窗；同时把 Tauri
 * 的最小内宽抬到同一值，用户之后往回拖也拖不出裁切。
 *
 * 只改窗口，不动 dockview 布局；最大化时只更新最小宽（屏幕装不下无解，
 * 不能强行 setSize 把窗口从最大化踢出来）。IPC 失败必须可见。
 */
let lastRequiredMinWidth = 0
const ensureWindowFitsColumns = (a: DockviewApi): void => {
  if (!inTauri || !appWindow) return
  const cols = new Map<number, number>()
  for (const g of a.groups) {
    if (Math.round(g.width) <= 0) continue
    const rect = (g as unknown as { element?: HTMLElement }).element?.getBoundingClientRect()
    if (!rect) continue
    const x = Math.round(rect.left)
    // 上下堆叠的组左缘可能差 1px（边框/缩放），按 ±2px 归到同一列。
    const key = [...cols.keys()].find((k) => Math.abs(k - x) <= 2) ?? x
    cols.set(key, Math.max(cols.get(key) ?? 0, Math.round(g.minimumWidth)))
  }
  if (cols.size < 2) return
  const required = [...cols.values()].reduce((sum, w) => sum + w, 0) + (cols.size - 1) * 4 + 20
  const baseMin = WINDOW_MIN_W
  const minWidth = Math.max(baseMin, Math.ceil(required))
  if (minWidth === lastRequiredMinWidth) return
  lastRequiredMinWidth = minWidth
  void (async () => {
    try {
      const maximized = await appWindow.isMaximized()
      await appWindow.setMinSize(new LogicalSize(minWidth, 600))
      if (!maximized && Math.ceil(window.innerWidth) < minWidth) {
        await appWindow.setSize(new LogicalSize(minWidth + 24, window.innerHeight))
      }
    } catch (e) {
      console.error('[dv-shell] 窗口适配列宽失败', e)
    }
  })()
}

// ── 打开页三按钮落点（预览 = HermesPreviewPane；检查占位 = review） ─────────
// OPEN_KIND_PANEL / panelsDropPosition 已抽至 open-page-actions.ts（面板栏
// 标签条 + 号同源消费，2026-10-15）。

/**
 * 「打开页」面板的标签名（单一定义源）。
 *
 * 用户 2026-10-31："打开页的标题把打开换个说明文字"——原 '打开' 是动词，
 * 读起来像按钮。改成 '面板'：这一页**是什么**（面板栏的锚页）。
 *
 * **三处必须同源**：`addPanel` 的 `title`、`fromJSON` 后的 `setTitle`
 * （存档里存着旧值，见 hydrate 注释）、`OpenTabHeader` 的兜底。
 */
const OPEN_PANEL_TITLE = '面板'

/**
 * 默认面板签（2026-12-04）：不再用 dockview 内建 `.dv-default-tab`（100%
 * 宽、内建 28 笔画 ✕、容器查询下固有宽丢失），改为自绘 chip——标题
 * flex 撑开、14px 图标/✕、20px 命中盒，与 DSH dockkit 同构。外层 `.dv-tab`
 * 仍由 dockview 提供拖拽/落点。
 */
const PanelTabHeader = (props: IDockviewPanelHeaderProps) => {
  const [title, setTitle] = useState(props.api.title ?? props.api.id)
  useEffect(() => {
    const disposable = props.api.onDidTitleChange((e) => setTitle(e.title))
    return () => disposable.dispose()
  }, [props.api])
  const titleRef = useRef<HTMLSpanElement>(null)
  const id = String(props.api.id)
  // 量文字宽写外层 .dv-tab（80..170）：dockview 的 width:auto 链拿不到
  // 自定义内容的固有宽，必须显式给；✕ 不占布局，只算左右 10 + 图标 19。
  useLayoutEffect(() => {
    const el = titleRef.current
    const tab = el?.closest<HTMLElement>('.dv-tab')
    if (!el || !tab) return
    const range = document.createRange()
    range.selectNodeContents(el)
    const textWidth = range.getBoundingClientRect().width
    const width = Math.min(170, Math.max(80, textWidth + 38 + (/^(files|radio|terminal(-\d+)?)$/.test(id) ? 19 : 0)))
    tab.style.width = `${width}px`
  }, [title, id])
  const Icon = id === 'files'
    ? FolderTreeIcon
    : id === 'radio'
      ? RadioIcon
      : /^terminal(-\d+)?$/.test(id)
        ? SquareTerminalIcon
        : FileIcon
  return (
    <div className="aui-tab-chip">
      <Icon className="aui-tab-icon" aria-hidden />
      <span className="aui-tab-title" ref={titleRef} title={title}>
        {title}
      </span>
      <button
        aria-label="关闭"
        className="aui-tab-close"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          props.api.close()
        }}
        type="button"
      >
        <XIcon />
      </button>
    </div>
  )
}

/** 打开页签头（根面板不可关：无 ✕ 的自定义 tab）。 */
const OpenTabHeader = (props: IDockviewPanelHeaderProps) => (
  <div className="dv-open-tab">
    <span className="dv-open-tab-title">{props.api.title ?? OPEN_PANEL_TITLE}</span>
  </div>
)

/**
 * 插件贡献 → dockview 面板的同步器（例程面板）。
 *
 * bots 插件在 Bot Mode 会话在屏时注册 `hermes-bots:routines` 贡献、离开时
 * 注销（上游 pane 引擎按贡献自动增删窗格）。宿主没有通用引擎，这里做窄
 * 对偶：贡献在 → 在主区右侧建面板；贡献消失 → 摘面板。api 未就绪时先空转，
 * onReady 会再调一次。
 */
let routinesPaneSync: (() => void) | null = null
/** 本次进程里是否见过 routines 贡献注册。启动早期插件还没注册时
 *  `wanted=false` 不能当成「贡献被注销」——否则会把存档里带分栏的
 *  routines 面板摘掉，插件加载后再以普通标签重建，用户分栏被毁。 */
let routinesContributionSeen = false

/**
 * 主栏标签条可见性（hermes `resolveTabStripVisible` 的 auto 规则宿主版）：
 * g-chat 组默认 hideHeader 无条（主内容=打开页/会话锚），但**一旦有额外标签**
 * （插件房间 / 屏幕 / 预览 / 文件…）就必须把条显示出来——否则那些标签既切换
 * 不到也关不掉（实测：打开机器人屏幕后无法关闭）。
 * 组构造期的 hideHeader 只写一次性 inline style，这里在布局事件后按当前面板数
 * 重算，幂等。
 */
const CHAT_STRIP_ANCHORS = new Set(['workspace', 'open'])

function syncChatGroupStrip(a: DockviewApi): void {
  const group = a.getPanel('workspace')?.group ?? a.groups.find((g) => g.id === 'g-chat')
  if (!group) return
  const strip = group.element.querySelector<HTMLElement>('.dv-tabs-and-actions-container')
  if (!strip) return
  const extras = group.panels.filter((panel) => !CHAT_STRIP_ANCHORS.has(panel.id))
  // 主对话没有标签，插件工作区（群聊 / 屏幕）也不要有标签——它们的返回
  // 按钮在内容里（群聊 RoomHeader / 屏幕宿主返回钮）。只有非插件工作区的
  // 额外面板（例如拖进 chat 组的终端）才需要标签条来切换。
  const nonPluginExtras = extras.filter((panel) => {
    const view = (panel as unknown as { view?: { contentComponent?: string } }).view
    return view?.contentComponent !== 'plugin-workspace'
  })
  const want = nonPluginExtras.length > 0 ? '' : 'none'
  if (strip.style.display !== want) strip.style.display = want
}

/** bots 插件贡献窗格：插件未启用/未加载时**不渲染**（没有原生替身）。
 *  注册失败由设置页插件记录标 error；这里保持空窗格而不是画第二套精简 UI。 */
function GatedBotsPluginPane({ contributionId }: { contributionId: string }) {
  const enabled = useBotsFeatureEnabled()
  if (!enabled) return null
  return <PluginPane contributionId={contributionId} />
}

export function DockviewShell() {
  const apiRef = useRef<DockviewApi | null>(null)
  /** fromJSON 期间抑制持久化（boot/hide-show 动词都会触发布局事件）。 */
  const hydratingRef = useRef(false)
  /** 打开页生命周期重入护栏。 */
  const anchorBusyRef = useRef(false)
  /** 拖出分栏进行中（dockview 重摊期间不能把列宽记成目标宽）。 */
  const splitBusyRef = useRef(false)
  /** 每会话面板抽屉切换进行中：布局事件不参与锚生命周期（拆除中间态不是
   *  用户动作；"末签关闭"不能在半拆状态误关栏）。 */
  const applyingPanelsRef = useRef(false)
  /** 抽屉归属的会话（activeId 变化的比较基线）。 */
  const lastPanelSessionRef = useRef<string | null>(sessionCatalog.getState().activeId)
  /** 会话栏最近激活序（旧→新，Robrix `room_order` 的宿主对偶）：关闭当前
   *  栏后落到最近用过的那个，而不是 dockview 的相邻签。 */
  const recentSessionTabsRef = useRef<string[]>([])

  // 原生拖拽来源分类（见 `foreignNativeDrag` 注释）：document 捕获相登记
  // 拖拽会话。非 draggable 源（选中文字等）的 dragstart 直接取消；dragend/
  // drop 无论路径都把标记复位（外部中断/Electron 拖回也不残留）。
  useEffect(() => {
    const onDragStart = (event: DragEvent) => {
      const fromDraggable = isDragFromDraggableSource(event.target)
      foreignNativeDrag = !fromDraggable
      if (!fromDraggable) event.preventDefault()
    }
    const reset = () => {
      foreignNativeDrag = false
    }
    window.addEventListener('dragstart', onDragStart, true)
    window.addEventListener('dragend', reset, true)
    window.addEventListener('drop', reset, true)
    return () => {
      window.removeEventListener('dragstart', onDragStart, true)
      window.removeEventListener('dragend', reset, true)
      window.removeEventListener('drop', reset, true)
      foreignNativeDrag = false
    }
  }, [])

  // ── 每会话面板抽屉（ZCode side pane / hermes preview tabs 对偶）──
  // 语义（见 session-panel-layout.ts 头注）：几何/栏宽/开合全局不变，只把
  // **会话域面板集合**（preview/review/terminal*/subagent/plan-detail/…）
  // 按会话换。切走先把当前集合记到旧会话名下；切到一个没有记录的会话 =
  // 空抽屉。首次见到某会话（boot 恢复 / 新会话创建）不是"换"，而是把当前
  // 集合记成它的抽屉（升级首启不无故关掉用户已开的面板）。
  const syncPanelDrawer = useCallback((prev: string | null, next: string | null) => {
    const api = apiRef.current
    if (!api || prev === next) return
    if (prev !== null) saveSessionPanels(prev, captureSessionPanels(api))
    if (next === null) return
    if (prev === null && loadSessionPanels(next) === null) {
      saveSessionPanels(next, captureSessionPanels(api))
      return
    }
    applyingPanelsRef.current = true
    try {
      applySessionPanels(api, next)
    } catch (e) {
      console.error('[panel-layout] 会话面板抽屉切换失败（面板集合保持旧态）', e)
    } finally {
      // 布局事件同步 + 微任务下发：下一帧解除静默窗口。
      requestAnimationFrame(() => {
        applyingPanelsRef.current = false
      })
    }
  }, [])
  const syncPanelDrawerRef = useRef(syncPanelDrawer)
  syncPanelDrawerRef.current = syncPanelDrawer

  // ── 切会话 = 面板栏**内容**跟着换（2026-11-28）────────────────────────
  // 用户："看 zcode 和 hermes 的做法，他们是切换会话的时候面板的内容也跟着
  // 换了"。ZCode 的侧栏面板跟任务的 workspace（项目根）；hermes 切 bot 聊天
  // 时整个 workspace 布局随会话走。宿主对偶 = 文件树/审查共用的
  // workspaceRootStore——此前只跟随文件树里的手动选目录，切会话不动，
  // 从别的项目切回来面板还停在旧目录（用户实报"面板栏的事情也没解决"）。
  // 目标根 = 会话所属**活跃项目**的第一个根（项目根优先，ZCode 语义）→
  // 否则会话自己的 cwd；草稿态（无 activeId）不动。与面板抽屉
  // （session-panel-layout，换集合）正交：这个换内容。
  const syncWorkspaceRootForSession = useCallback(
    (state: ReturnType<typeof sessionCatalog.getState>) => {
      const entry = state.activeId ? state.entries[state.activeId] : undefined
      // 跨环境会话（sidebar 作用域只装当前 profile）在 entries 里没有行：
      // 回落到跨根索引的 cwd，文件树才不会永远钉在上一棵树上。
      const indexCwd =
        state.activeId === null
          ? undefined
          : state.sessionsIndex?.sessions.find((row) => row.id === state.activeId)?.cwd
      const project = entry?.projectId
        ? state.projects.find((p) => p.id === entry.projectId)
        : undefined
      const target =
        (project && project.deletedAt === undefined ? project.roots[0] : undefined) ??
        entry?.cwd ??
        indexCwd ??
        // New Chat：跟着已选的落盘工作区；没选就保持当前树。
        (state.activeId === null ? (state.pendingCwd ?? undefined) : undefined)
      if (!target || workspaceRootStore.getState().root === target) return
      setWorkspaceRoot(target)
    },
    [],
  )

  useEffect(() => {
    const unsubscribe = sessionCatalog.subscribe((state) => {
      const next = state.activeId
      const prev = lastPanelSessionRef.current
      if (next === prev) return
      lastPanelSessionRef.current = next
      syncPanelDrawerRef.current(prev, next)
      syncWorkspaceRootForSession(state)
    })
    return unsubscribe
  }, [syncWorkspaceRootForSession])

  // bots 插件关闭 = 机器人栏/例程栏一并移除（用户 2026-11-26："机器人页和
  // 配置档案栏一起消失"）。不能只靠 bundled 插件的 deactivateExtras：
  // 运行时切换路径在某些加载顺序下拿不到 handle，面板会留成空标签；这里以
  // 插件决策为唯一真相，关掉就摘面板（配置档案栏在 profile-rail 内同门隐藏）。
  const botsDesired = useBotsFeatureDesired()
  useEffect(() => {
    if (botsDesired) return
    const a = apiRef.current
    if (!a) return
    for (const id of [BOTS_PANEL_ID, 'routines']) {
      const panel = a.getPanel(id)
      if (!panel) continue
      try {
        a.removePanel(panel)
      } catch (e) {
        console.error(`[dv-shell] 关闭 ${id} 面板失败`, e)
      }
    }
  }, [botsDesired])

  // 电台开关（2026-11-26）：关闭时已开的电台窗格一并移除；打开页/标签条
  // 入口由 radio-gate 过滤。boot 时布局存档里的 radio 面板在 hydrate 段剪。
  const radioEnabled = useRadioFeatureEnabled()
  useEffect(() => {
    if (radioEnabled) return
    const a = apiRef.current
    const panel = a?.getPanel('radio')
    if (!panel) return
    try {
      a?.removePanel(panel)
    } catch (e) {
      console.error('[dv-shell] 关闭电台面板失败', e)
    }
  }, [radioEnabled])

  // ── 打开页生命周期（ZCode 语义，2026-11-01 用户定稿） ──────────────────
  // "zcode打开页是没有标签的，只有一个标签的时候是关闭是会关闭面板栏的"：
  // - 实签抵达面板组 → 撤 open（本函数 boot 路径仍兜底：布局存档里
  //   panelsHidden=false 且面板列空置时重建锚——launcher 无标签条由 CSS
  //   `:has(.dv-open-tab-title)` 承担，见 flexlayout.css）；
  // - 最后一个实签关闭 → **关闭面板栏**（handlePanelRemoved →
  //   setPanelsHidden(true)），锚不复活；重新在场 = 右键「打开面板栏」或
  //   任一实签动作（openPagePanel/preview 均清 panelsHidden）。
  const restoreOpenAnchor = useCallback((a: DockviewApi) => {
    if (a.getPanel('open')) return
    const flags = columnFlagsOf()
    if (flags.panelsHidden) return
    // 实签在场 → 锚不该回来（2026-10-15 实锤：组内 [文件树|终端] 只关
    // 文件树时 didRemovePanel 路径把 open 误复活成 [打开|终端]）。有实签 =
    // 面板列有宿主，锚缺席即正确态；锚只在面板列空置或 boot 空列时兜底重建。
    const hasRealPanels = a.panels.some(
      (p) => p.id !== 'open' && p.params?.region === 'panels',
    )
    if (hasRealPanels) return
    const host = rootPanelsGroup(a)
    if (host) {
      a.addPanel({
        id: 'open',
        component: 'open',
        title: OPEN_PANEL_TITLE,
        tabComponent: 'openTab',
        minimumWidth: RAIL_MIN_WIDTH,
        // 面板栏不设上限（2026-12-03 用户："面板栏不是没有宽度限制吗"）。
        maximumWidth: NO_MAXIMUM,
        params: { region: 'panels' },
        position: { referenceGroup: host.id, index: 0 },
      })
    } else {
      // 组不在树里（存档异常/收走未收干净）→ 重建（colOrder 语义位对齐）
      a.addPanel({
        id: 'open',
        component: 'open',
        title: OPEN_PANEL_TITLE,
        tabComponent: 'openTab',
        minimumWidth: RAIL_MIN_WIDTH,
        maximumWidth: NO_MAXIMUM,
        initialWidth: RAIL_DEFAULT_WIDTH,
        params: { region: 'panels' },
        position: { referencePanel: 'workspace', direction: 'right' },
      })
      alignVisibleToOrder(a)
    }
  }, [])

  /** 开/关栏后的宽度收敛：后续 ~1.2s 定时把左栏/面板栏钉回目标宽，
   *  期间 onDidLayoutChange 不记新目标——dockview 的整组重摊不算用户
   *  意图（2026-12-03 用户："别让我的打开新栏和关闭栏的时候，其他栏宽度
   *  乱跳"）。 */
  const stabilizeRailWidths = useCallback(() => {
    splitBusyRef.current = true
    let ticks = 0
    const tick = () => {
      repinRailWidths()
      ticks += 1
      if (ticks < 8) setTimeout(tick, 150)
      else splitBusyRef.current = false
    }
    requestAnimationFrame(tick)
  }, [])

  const handlePanelAdded = useCallback(
    (a: DockviewApi, panelId: string) => {
      if (anchorBusyRef.current) return
      // 抽屉切换的增删不是用户动作（中间态），锚生命周期与布局持久化都让位。
      if (applyingPanelsRef.current) return
      // 复位进行中：锚生命周期整个让位（fromJSON 内部 clear+重建的自发
      // 事件不是用户动作——见 dockview-column-ops layoutResetInProgress）
      if (layoutResetInProgress()) return
      const panel = a.getPanel(panelId)
      if (!panel || panel.id === 'open') return
      if (panelId === 'files') writeFileBrowserOpen(true)
      if (panel.params?.region !== 'panels') return
      const open = a.getPanel('open')
      if (open && open.group === panel.group) {
        anchorBusyRef.current = true
        try {
          a.removePanel(open)
        } finally {
          anchorBusyRef.current = false
        }
      }
    },
    [],
  )

  const handlePanelRemoved = useCallback(
    (a: DockviewApi, panelId: string) => {
      if (anchorBusyRef.current) return
      // 抽屉切换的摘签（先摘后补的中间态）不触发"末签关闭 = 关栏"。
      if (applyingPanelsRef.current) return
      // 复位进行中：末签关闭的重建/anchor 复位是清场中间态，让位；
      // fromJSON 完成即成品树（实锤：不复位护栏会把 addPanel 打进半清树，
      // referencePanel 'workspace' does not exist）
      if (layoutResetInProgress()) return
      // 会话栏关闭：释放它的悬停预取缓存（重开重读，避免旧尾页残留）。
      if (panelId.startsWith('session-')) {
        const threadId = panelId.slice('session-'.length)
        const path = sessionCatalog.getState().entries[threadId]?.path
        if (path) clearPrefetchedPeek(path)
        // Robrix close_tab：关掉的若是当前栏，落到**最近用过**的另一个会话栏
        // （room_order.last），而不是 dockview 自动选的相邻签。关后台栏不抢
        // 焦点（wasActive 判定）。
        const wasActive = recentSessionTabsRef.current.at(-1) === panelId
        recentSessionTabsRef.current = recentSessionTabsRef.current.filter(
          (tab) => tab !== panelId,
        )
        if (wasActive) {
          const next = [...recentSessionTabsRef.current]
            .reverse()
            .find((tab) => a.getPanel(tab))
          if (next) a.getPanel(next)?.api.setActive()
        }
        return
      }
      const removed = /* 移除前 region 已不可考——用 id 判面板栏域 */ panelId === 'open' || panelId === 'files' || isTerminalPanelId(panelId) || panelId.startsWith('preview')
      if (!removed) return
      if (panelId === 'files') writeFileBrowserOpen(false)
      // **ZCode 语义**（2026-11-01 用户："只有一个标签的时候是关闭是会关闭
      // 面板栏的"）：面板列不再有实签 = 关闭面板栏，锚不复活。'open' 自身
      // 被关（标签总览的 ✕）同样走这条——2026-11-01 实锤：早退分支漏记账，
      // 组被收走而 panelsHidden 仍是 false（重启后 normalize 误报）。
      // 锚只在「打开面板栏」（setPanelsHidden(false) → ensurePanelsAnchor）
      // 与出厂布局里出现。
      anchorBusyRef.current = true
      try {
        const hasRealPanels = a.panels.some(
          (p) => p.id !== 'open' && p.params?.region === 'panels',
        )
        if (!hasRealPanels) setPanelsHidden(true)
      } finally {
        anchorBusyRef.current = false
      }
    },
    [],
  )

  // ── 会话分栏（v7.4 完整聊天 dockview 版；2026-10-15 落点感知）：
  //   左栏动作开 session panel = 主栏分栏（direction right = 并排对话列）。
  //   跨面拖拽带落点（SessionTabDropPosition）：拖到哪个组、哪个方位就
  //   开在哪儿——center = 堆叠进该组；四边 = 向该边分栏。同会话不重复开
  //   → 置前。 ──────────────────────────────────────────────────────────
  useEffect(() => {
    setSessionTabOpener((threadId, drop?: SessionTabDropPosition) => {
      const a = apiRef.current
      if (!a) {
        console.error('[dv-shell] 布局 api 不在场——会话分栏放弃')
        return
      }
      const id = `session-${threadId}`
      const existing = a.getPanel(id)
      if (existing) {
        existing.api.setActive()
        return
      }
      const tabName = sessionDisplayName(sessionCatalog.getState().entries[threadId])
      // 落点组已被拖拽后的布局重组销毁 → 回退默认（right of workspace），
      // 错误可见不静默（规矩 12）。
      const referenceGroup = drop ? a.groups.find((g) => g.id === drop.referenceGroup) : undefined
      if (drop && !referenceGroup) {
        console.error(`[dv-shell] 落点组 ${drop.referenceGroup} 不在场——回退默认分栏位`)
      }
      a.addPanel({
        id,
        component: 'session',
        title: tabName,
        minimumWidth: CHAT_MIN_WIDTH,
        initialWidth: Math.max(CHAT_MIN_WIDTH, Math.round(a.width / 2)),
        params: { region: 'chat', threadId, tabName },
        // 切走不 detach DOM：滚动位/焦点/布局保住（首见才挂载由
        // SessionThreadPane 的 everShown 闸门负责，二者互补）。
        renderer: 'always',
        position:
          drop && referenceGroup
            ? { referenceGroup: referenceGroup.id, direction: drop.direction }
            : { referencePanel: 'workspace', direction: 'right' },
      })
    })
    return () => setSessionTabOpener(null)
  }, [])

  // ── 新栏开会话（2026-11-20 用户："「在新标签页中打开机器人聊天」改成打开
  //   一个新栏"）——插件 `host.openSession(id, {intent:'tab'})` 的门。恒向右
  //   分栏（主 workspace 右侧），不抢主会话；已开 = 置前。会话栏渲染
  //   SessionThreadPane（自持独立运行时；引擎侧 = side 柄，见 agui.rs）。 ──
  useEffect(() => {
    setSessionColumnOpener(
      (storedSessionId, options) => {
        const a = apiRef.current
        if (!a) {
          console.error('[dv-shell] 布局 api 不在场——会话新栏放弃')
          return
        }
        const id = `session-${storedSessionId}`
        const existing = a.getPanel(id)
        if (existing) {
          existing.api.setActive()
          return
        }
        // 该会话就是主会话：主 workspace 已在屏显示它，不另开重复栏。
        if (sessionCatalog.getState().activeId === storedSessionId) {
          a.getPanel('workspace')?.api.setActive()
          return
        }
        const entry = sessionCatalog.getState().entries[storedSessionId]
        const title = options?.title?.trim() || sessionDisplayName(entry) || '会话'
        // 参照 sheet：主 workspace 不在场（极端布局）→ 任一 chat 区面板 →
        // 不指定（dockview 落到当前活动组，错误不静默：console.error 可见）。
        const reference =
          a.getPanel('workspace') ?? a.panels.find((p) => p.params?.region === 'chat')
        if (!reference) {
          console.error('[dv-shell] 找不到 chat 区参照面板——会话新栏落到当前组')
        }
        a.addPanel({
          id,
          component: 'session',
          title,
          minimumWidth: CHAT_MIN_WIDTH,
          initialWidth: Math.max(CHAT_MIN_WIDTH, Math.round(a.width / 2)),
          params: { region: 'chat', threadId: storedSessionId, tabName: title },
          renderer: 'always',
          position: reference
            ? { referencePanel: reference.id, direction: 'right' }
            : undefined,
        })
      },
      (storedSessionId) => {
        const a = apiRef.current
        if (!a) return false
        const panel = a.getPanel(`session-${storedSessionId}`)
        if (!panel) return false
        panel.api.setActive()
        return true
      },
    )
    return () => setSessionColumnOpener(null)
  }, [])

  // ── 文件预览链（preview-opener）：单实例 preview 面板，filePath 进 params ──
  useEffect(() => {
    setPreviewOpener((filePath, fileName) => {
      const a = apiRef.current
      if (!a) {
        console.error('[dv-shell] 布局 api 不在场——预览放弃')
        return
      }
      const existing = a.getPanel('preview')
      if (existing) {
        // panel params 更新 = 运行时 setter（dockview 8.x 无 setParameters——
        // 用面板重建：同 id remove+add，无闪烁成本）
        a.removePanel(existing)
      }
      a.addPanel({
        id: 'preview',
        component: 'preview',
        title: fileName || '预览',
        minimumWidth: RAIL_MIN_WIDTH,
        maximumWidth: NO_MAXIMUM,
        initialWidth: RAIL_DEFAULT_WIDTH,
        params: { region: 'panels', filePath },
        position: panelsDropPosition(a),
      })
      // 栏若处于「末签关闭已关栏」态，实签抵达即重新在场（ZCode 生命周期）
      if (columnFlagsOf().panelsHidden) setPanelsHidden(false)
    })
    return () => setPreviewOpener(null)
  }, [])

  // ── 子代理详情链（subagent-detail-opener）：单实例 subagent 面板，
  // payload 走 params（工具结果/名册真值；rpi 子代理是进程内 ChildAgent，
  // 没有可切换的会话页——这里只展示它的真实数据） ──
  useEffect(() => {
    setSubagentDetailOpener((payload) => {
      const a = apiRef.current
      if (!a) {
        console.error('[dv-shell] 布局 api 不在场——子代理详情放弃')
        return
      }
      const existing = a.getPanel('subagent')
      if (existing) {
        a.removePanel(existing)
      }
      a.addPanel({
        id: 'subagent',
        component: 'subagent',
        title:
          payload.name && payload.name !== '子代理'
            ? `子代理 · ${payload.name}`
            : '子代理',
        minimumWidth: RAIL_MIN_WIDTH,
        maximumWidth: NO_MAXIMUM,
        initialWidth: RAIL_DEFAULT_WIDTH,
        params: { region: 'panels', payload },
        position: panelsDropPosition(a),
      })
      if (columnFlagsOf().panelsHidden) setPanelsHidden(false)
    })
    return () => setSubagentDetailOpener(null)
  }, [])

  // ── 状态面板详情面（status-pane-openers）：上游 side tab 的宿主对偶。 ──
  // 计划详情：每个计划条目一个面板（id 带 entryId），重复打开置前不新增。
  useEffect(() => {
    setPlanDetailOpener((payload) => {
      const a = apiRef.current
      if (!a) {
        console.error('[dv-shell] 布局 api 不在场——计划详情放弃')
        return
      }
      const id = `plan-detail:${payload.entryId}`
      const existing = a.getPanel(id)
      if (existing) {
        existing.api.setActive()
        if (columnFlagsOf().panelsHidden) setPanelsHidden(false)
        return
      }
      a.addPanel({
        id,
        component: 'plan-detail',
        title: payload.title ?? '会话计划',
        minimumWidth: RAIL_MIN_WIDTH,
        maximumWidth: NO_MAXIMUM,
        initialWidth: RAIL_DEFAULT_WIDTH,
        params: { region: 'panels', payload },
        position: panelsDropPosition(a),
      })
      if (columnFlagsOf().panelsHidden) setPanelsHidden(false)
    })
    return () => setPlanDetailOpener(null)
  }, [])

  // 已结束智能体目录：单实例面板（数据在面板内自行订阅线程消息）。
  useEffect(() => {
    setAgentDirectoryOpener(() => {
      const a = apiRef.current
      if (!a) {
        console.error('[dv-shell] 布局 api 不在场——智能体目录放弃')
        return
      }
      const existing = a.getPanel('agent-directory')
      if (existing) {
        existing.api.setActive()
        if (columnFlagsOf().panelsHidden) setPanelsHidden(false)
        return
      }
      a.addPanel({
        id: 'agent-directory',
        component: 'agent-directory',
        title: '已结束的智能体',
        minimumWidth: RAIL_MIN_WIDTH,
        maximumWidth: NO_MAXIMUM,
        initialWidth: RAIL_DEFAULT_WIDTH,
        params: { region: 'panels' },
        position: panelsDropPosition(a),
      })
      if (columnFlagsOf().panelsHidden) setPanelsHidden(false)
    })
    return () => setAgentDirectoryOpener(null)
  }, [])

  // 工作流实例详情 / 目录：单实例一个标签（runId 入 id），目录单实例。
  // 数据在页面内自行订阅线程消息（图被替换后如实空态）。
  useEffect(() => {
    setWorkflowRunOpener((payload) => {
      const a = apiRef.current
      if (!a) {
        console.error('[dv-shell] 布局 api 不在场——工作流实例放弃')
        return
      }
      const runId = payload.runId
      const id = runId === undefined ? 'workflow-directory' : `workflow-run:${runId}`
      const existing = a.getPanel(id)
      if (existing) {
        existing.api.setActive()
        if (columnFlagsOf().panelsHidden) setPanelsHidden(false)
        return
      }
      a.addPanel({
        id,
        component: 'workflow-run',
        title: runId === undefined ? '工作流实例' : (payload.title ?? '工作流实例'),
        minimumWidth: RAIL_MIN_WIDTH,
        maximumWidth: NO_MAXIMUM,
        initialWidth: RAIL_DEFAULT_WIDTH,
        params: { region: 'panels', payload },
        position: panelsDropPosition(a),
      })
      if (columnFlagsOf().panelsHidden) setPanelsHidden(false)
    })
    return () => setWorkflowRunOpener(null)
  }, [])

  // ── 打开页动作（open-page-actions.ts 单源；面板栏标签条 + 号同源） ────────
  const onOpen = useCallback((kind: OpenPageKind) => {
    const a = apiRef.current
    if (!a) return
    openPagePanel(a, kind)
  }, [])

  // ── 插件贡献 → 例程面板（见模块级 routinesPaneSync 注释）────────────────
  useEffect(() => {
    /** 摘签去抖：bot 之间切换时贡献会瞬时 unregister→register，立即摘
     *  面板会出现"定时任务闪一下"（用户 2026-11-28："点击 bot 定时任务会
     *  闪现一下"）。hermes 的例程竖标签是常驻折叠件，不会随一次点击闪；
     *  这里给摘签 500ms 宽限，期间重新 wanted 就取消。 */
    let removeTimer: ReturnType<typeof setTimeout> | null = null
    const sync = () => {
      const a = apiRef.current
      if (!a) return
      if (registry.getArea('panes').some((c) => c.id === 'hermes-bots:routines')) {
        routinesContributionSeen = true
      }
      // 新版 hermes 不再有例程侧标签：定时任务走左栏「定时任务」页签，
      // 任何来源的 routines 面板都收掉（旧存档也清）。
      const panel = a.getPanel('routines')
      if (!panel) return
      if (removeTimer !== null) clearTimeout(removeTimer)
      removeTimer = setTimeout(() => {
        removeTimer = null
        const api = apiRef.current
        if (!api) return
        const target = api.getPanel('routines')
        if (!target || !api.panels.some((p) => p.id === target.id)) return
        try {
          api.removePanel(target)
        } catch (e) {
          console.error('[plugins] 例程面板移除失败', e)
        }
      }, 300)
    }
    routinesPaneSync = sync
    const unsub = registry.subscribeArea('panes', sync)
    sync()
    return () => {
      unsub()
      routinesPaneSync = null
      if (removeTimer !== null) clearTimeout(removeTimer)
    }
  }, [])

  // ── 面板深链宿主（2026-11-18）：host.revealPane / host.undismissPane 的
  //    真监听面。此前这两个事件**全仓无监听者**（审计实锤）——屏幕面板的
  //    "二次打开重新聚焦"与"关闭后例程面板复活"都是死动作。 ────────────
  useEffect(() => {
    const normalize = (raw: string) =>
      raw.startsWith('plugin-workspace:') ? raw.slice('plugin-workspace:'.length) : raw
    const reveal = (event: Event) => {
      const raw = String((event as CustomEvent<unknown>).detail ?? '').trim()
      if (!raw) return
      const a = apiRef.current
      if (!a) {
        console.error(`[plugins] revealPane(${raw})：dockview api 未就绪`)
        return
      }
      const panel = a.getPanel(raw) ?? a.getPanel(normalize(raw))
      if (!panel) {
        console.error(`[plugins] revealPane：面板 ${raw} 不在场`)
        return
      }
      panel.api.setActive()
    }
    const undismiss = (event: Event) => {
      const raw = String((event as CustomEvent<unknown>).detail ?? '').trim()
      if (!raw) return
      const a = apiRef.current
      if (!a) return
      if (a.getPanel(raw) ?? a.getPanel(normalize(raw))) {
        reveal(event)
        return
      }
      // `hermes-bots:routines` = 例程贡献面板：贡献仍在时由同步器重建。
      if (/:routines$/.test(raw)) {
        routinesPaneSync?.()
        return
      }
      console.error(`[plugins] undismissPane：面板 ${raw} 不在场且无重建路径`)
    }
    window.addEventListener('mirach:reveal-pane', reveal)
    window.addEventListener('mirach:undismiss-pane', undismiss)
    return () => {
      window.removeEventListener('mirach:reveal-pane', reveal)
      window.removeEventListener('mirach:undismiss-pane', undismiss)
    }
  }, [])

  const components = {
    leftrail: () => <LeftRailPane />,
    // 机器人弹出栏：**只有 hermes-bots 插件**（bundled，完整 Bot Mode）。
    // 插件禁用/注册失败 = 功能关闭（不渲染宿主精简替身——那会让"关插件"
    // 关不干净，且与插件的完整实现形成第二套语义）。
    bots: () => <GatedBotsPluginPane contributionId="hermes-bots:pane" />,
    // 例程（bots 插件的 routines 贡献，Bot Mode 会话在屏时注册）。
    routines: () => <GatedBotsPluginPane contributionId="hermes-bots:routines" />,
    // 主区工作台（2026-10-26）：聊天 / 技能与工具 视图开关（hermes 的
    // `/skills` 顶级路由语义——SkillsPage 替换对话区，`App.tsx:166`）。
    workspace: () => <MainWorkspacePane />,
    session: (props: IDockviewPanelProps) => (
      <SessionThreadPane
        threadId={props.params.threadId}
        tabName={props.params.tabName}
        api={props.api}
      />
    ),
    files: () => <HermesFileTreePane />,
    // 终端：一个面板 = 一个会话（ZCode 侧栏终端标签语义），cwd 由开面板时
    // 定（params，存档恢复沿用）；缺省回退到当前活动会话 cwd。
    terminal: (props: IDockviewPanelProps) => (
      <TerminalPane
        api={props.api}
        cwd={typeof props.params?.cwd === 'string' ? props.params.cwd : undefined}
      />
    ),
    review: (props: IDockviewPanelProps) => <ReviewPanelHost {...props} />,
    // 配置档案管理页（hermes `PROFILES_ROUTE` 的宿主对偶，2026-11-26）：
    // 列表 + 详情 + SOUL 编辑；由档案栏省略号 / 侧栏入口打开。
    profiles: () => <ProfilesPage />,
    // 电台（2026-11-15）：hermes radio 插件改成 dockview 窗格——宿主已撤除
    // 底栏（用户定稿），所以不再走状态栏注入。播放器随面板挂载/卸载，
    // 关面板即停止播放并释放音频资源（上游 `ctx.onDispose` 同语义）。
    radio: (props: IDockviewPanelProps) => <RadioPane onClose={() => props.api.close()} />,
    preview: (props: IDockviewPanelProps) => <HermesPreviewPane filePath={props.params.filePath ?? ''} />,
    subagent: (props: IDockviewPanelProps) => (
      <SubagentDetailPane payload={props.params.payload ?? {}} />
    ),
    // 状态面板的两个详情面（上游 side tab 对偶）：计划详情 / 已结束智能体目录。
    'plan-detail': (props: IDockviewPanelProps) => (
      <PlanDetailPane payload={props.params.payload ?? { entryId: '', markdown: '' }} />
    ),
    'agent-directory': () => <AgentDirectoryPane />,
    // 工作流实例详情 / 目录（单实例 = payload.runId；省略 = 目录）。
    'workflow-run': (props: IDockviewPanelProps<{ payload?: { runId?: string } }>) => (
      <WorkflowRunDetailPane
        runId={
          typeof props.params.payload?.runId === 'string'
            ? props.params.payload.runId
            : undefined
        }
      />
    ),
    // 插件工作区（`host.openWorkspace` 的门；hermes-bots 群聊房间走这条）。
    'plugin-workspace': (props: IDockviewPanelProps<{ workspaceId?: string }>) => (
      <PluginWorkspacePane {...props} />
    ),
  }

  const onReady = useCallback(
    (event: DockviewReadyEvent) => {
      const a = event.api
      apiRef.current = a
      // 例程面板：插件贡献可能早于 api 就绪注册（boot 顺序），这里补一次。
      routinesPaneSync?.()
      // 调试句柄（__flModel 同惯例）：E2E/CDP 从 api 驱动，不猜 DOM
      ;(globalThis as { __dvApi?: DockviewApi }).__dvApi = a
      // 主栏标签条 auto 显隐（见 syncChatGroupStrip）：挂载即算一次，
      // 之后由布局事件重算——打开/关闭房间、屏幕、预览都要跟着变。
      syncChatGroupStrip(a)
      a.onDidAddPanel(() => syncChatGroupStrip(a))
      a.onDidRemovePanel(() => syncChatGroupStrip(a))
      a.onDidLayoutChange(() => syncChatGroupStrip(a))
      // 标签条可滚动时，激活的签必须自动滚进可视区（否则被 + /箭头压住，
      // 点不到也看不到文字；dockview 本身不滚）。
      const revealActiveTab = (group: { element: HTMLElement } | undefined) => {
        requestAnimationFrame(() => {
          const tab = group?.element.querySelector('.dv-tab.dv-active-tab')
          tab?.scrollIntoView({ block: 'nearest', inline: 'center' })
        })
      }
      a.onDidActivePanelChange((e) => {
        revealActiveTab(e.panel?.group)
        const id = e.panel?.id
        if (id?.startsWith('session-')) {
          recentSessionTabsRef.current = [
            ...recentSessionTabsRef.current.filter((tab) => tab !== id),
            id,
          ].slice(-20)
        }
      })
      a.onDidAddPanel((p) => {
        revealActiveTab(p.group)
        // 窄签会截断标题：把完整标题挂成原生 title（悬停可读）。
        const tab = p.group.element.querySelector<HTMLElement>(
          `.dv-tab[data-tab-panel-id="${CSS.escape(p.id)}"]`,
        )
        if (tab) tab.setAttribute('title', p.title ?? p.id)
        p.api.onDidTitleChange((e) => tab?.setAttribute('title', e.title))
      })
      // 语义归属准入（v8.1 拖拽平移轮，2026-10-14）：M1 的 onWillDragPanel/
      // onWillDragGroup 全禁撤除——面板栏标签拖出分栏/浮动恢复原生（用户
      // 原话："标签和会话条没法拖拽出来分栏了"）。左/主栏组 hideHeader 无
      // 条 → 本就没有可拖的标签面，无需 per-panel 拦截。
      // 唯一例外 = 根面板「打开」：它是面板列存在的锚（锚缺席 = 面板列无
      // 宿主，v8.0 生命周期），拖走 = 不经旗标地拆列——整钮拦截。
      a.onWillDragPanel((e) => {
        if (e.panel.id === 'open') e.nativeEvent.preventDefault()
        // 文字选区守卫已上移到 document 捕获相（foreignNativeDrag）：
        // 本钩子只在**页签**上 pointerdown 时触发，正文选区拖动根本不经过
        // 这里（2026-11-27 的守卫因此对实报症状无效，且会在"先选文字再拖
        // 页签"时误伤合法拖拽）。原生拖拽会话的分类/取消见 `foreignNativeDrag`。
      })
      // 唯一的「非法面」= 内容区中心堆叠进 hideHeader 组：无条组收下第二
      // 个标签后不可见也不可切（隐形标签死结）——onWillShowOverlay（拖拽
      // 中不显示落点）+ onWillDrop（松手兜底拒绝）双缝拦。
      // 分栏（top/bottom/left/right）与有条组的堆叠、浮动、整组拖拽全部
      // 放行（dockview 原生行为）。
      const denyStackIntoHeaderless = (kind: string, position: string, group: unknown): boolean => {
        if (kind !== 'content' || position !== 'center') return false
        const g = group as { model?: { header?: { hidden?: boolean } } } | undefined
        return g?.model?.header?.hidden === true
      }
      // **左栏不是拖拽目标**（用户 2026-10-22 定稿："左栏不能分栏和被拖进
      // 标签，我说的是面板栏"）：左栏是会话列表，语义上是固定的一栏，
      // 任何标签拖进去/在它周围分栏都会破坏"左栏恒占端位"的布局定式。
      // 判据 = 组内有 left 域面板（`params.region === 'left'`）。
      const isLeftRailGroup = (group: unknown): boolean => {
        const g = group as { panels?: { params?: { region?: string } }[] } | undefined
        return g?.panels?.some((p) => p.params?.region === 'left') ?? false
      }
      // **必须 accept 未处理的 drag-over**（2026-10-22 实锤，拖不出分栏的根因）：
      // dockview 的 `canDisplayContentOverlay` 最后一步是 `canDisplayOverlay`，
      // 后者触发 `onUnhandledDragOver` 并**只看 `event.isAccepted`**——
      // `AcceptableEvent` 默认 `_isAccepted = false`。没有监听者调用 `accept()`
      // 时，**所有**内容区落点（含四个分栏方向）都被判定为"不允许"：overlay
      // 不显示、drop 不生效，标签只能拖回原组（表现为"拖不出来"）。
      // 所以这里要显式接受——除了上面那两条例外。
      a.onUnhandledDragOver((e) => {
        // foreign 原生拖拽（选中文字/非页签源）：不接受任何内容区落点——
        // dockview 只看 isAccepted，不辨 payload 来源。
        if (foreignNativeDrag) return
        if (denyStackIntoHeaderless(e.target, e.position, e.group)) return
        if (isLeftRailGroup(e.group)) return
        e.accept()
      })
      a.onWillShowOverlay((e) => {
        if (foreignNativeDrag) e.preventDefault()
        if (denyStackIntoHeaderless(e.kind, e.position, e.group)) e.preventDefault()
        if (isLeftRailGroup(e.group)) e.preventDefault()
      })
      // **单面板组的拖出分栏必须自己接管**（2026-10-22 实锤）：
      // dockview 的 `_doMoveGroupOrPanel` 在 `sourceGroup.size < 2` 时走
      // 「整组移动」分支——同一层里 `moveView` 换位，**不拆新组**。面板栏
      // 常态只有一个标签，于是"把面板栏的标签拖出来分栏"永远只是换位，
      // 用户看到的就是"拖不出来"。
      // 这里在分栏位（top/bottom/left/right）且源组只有这一个面板时，
      // 阻止 dockview 的默认处理，自己 addPanel 到目标组的分栏位——语义
      // 与「源组有 2+ 面板」时 dockview 自己的行为一致。
      a.onWillDrop((e) => {
        if (foreignNativeDrag) {
          e.preventDefault()
          return
        }
        if (denyStackIntoHeaderless(e.kind, e.position, e.group)) {
          e.preventDefault()
          return
        }
        // 左栏既不接收标签也不参与分栏
        if (isLeftRailGroup(e.group)) {
          e.preventDefault()
          return
        }
        if (e.kind !== 'content') return
        const position = e.position
        if (position === 'center') return
        const data = e.getData()
        const target = e.group
        const panelId = data?.panelId
        if (!panelId || !target) return
        const source = a.getPanel(panelId)
        if (!source) return
        // 只有**面板栏**的标签能拖出分栏（左栏无标签；对话栏标签是会话，
        // 拖出去由 dockview 原生分栏处理）
        if (source.params?.region !== 'panels') return
        // 源组 > 1 个面板：dockview 自己就能正确拆组，不接管
        if (source.group.panels.length > 1) return
        // 同组内换位由 dockview 处理（拖到自身组的边缘 = 无操作）
        if (source.group.id === target.id) return
        // 接管：阻止 dockview 的"单面板组 = 整组移动"默认行为
        e.preventDefault()
        // 分栏期间的重摊是 dockview 的几何让位，不是用户意图——期间不记
        // 目标宽（否则左栏被顶到 400 就会被当成新目标，钉不回来）。
        splitBusyRef.current = true
        // **分栏前的宽度只作参考，不作目标**：dockview 的重摊会把左栏顶到
        // max（400），如果直接把它当目标就等于接受了污染值。这里只在当前宽
        // 落在许可区间内、且**不等于 max**时才沿用，否则回落到默认宽 300
        // ——与"默认尺寸 300"的用户语义一致。
        for (const g of a.groups) {
          const region = g.panels[0]?.params?.region
          if (region !== 'left' && region !== 'panels') continue
          const w = Math.round(g.width)
          if (w <= 0) continue
          const atMax = Math.abs(w - RAIL_MAX_WIDTH) <= 1
          setRailTargetWidth(region, atMax ? RAIL_DEFAULT_WIDTH : w)
        }
        try {
          splitPanelOut(a, panelId, target.id, position)
        } finally {
          // **定时轮询钉宽**（2026-10-22 实测）：分栏触发的 relayout 分几步
          // 完成（addPanel → moveTo → 关占位 → 父 branch 重算），固定 150ms
          // 常常还停在中间态（左栏被顶到 max）。这里每 150ms 钉一次、连钉
          // 8 次（~1.2s）后解锁。
          //
          // **必须是定时器、不能挂在 onDidLayoutChange 里**：setSize 会同步
          // 再触发那个回调，在回调里再 setSize 就是无界循环——实测把主线程
          // 冻死（"软件卡死动不了"）。定时器在事件循环的下一轮执行，安全。
          // `repinRailWidths` 自身幂等（宽度已对就跳过），所以连钉不会抖动。
          let ticks = 0
          const tick = () => {
            repinRailWidths()
            ticks += 1
            if (ticks < 8) {
              setTimeout(tick, 150)
            } else {
              splitBusyRef.current = false
            }
          }
          requestAnimationFrame(tick)
        }
      })
      // 打开页生命周期 + 持久化（先订阅再灌布局——boot 布局事件也要记账）
      a.onDidAddPanel((p) => handlePanelAdded(a, p.id))
      a.onDidRemovePanel((p) => {
        const region = (p.params as { region?: string } | undefined)?.region
        handlePanelRemoved(a, p.id)
        // 关标签/关栏 → 钉住其它栏宽度（关闭=用户意图，重摊不是）。
        if (region === 'panels' || region === 'left' || region === 'chat' || region === 'bots') stabilizeRailWidths()
      })
      // 机器人弹出栏开合同步（✕ 关闭 / 存档恢复都走这条——store 是
      // Mirach 按钮态的唯一直观源）
      a.onDidAddPanel((p) => {
        if (p.id === BOTS_PANEL_ID) botsPanelStore.getState().setOpen(true)
        // 开栏的几何让位也不是用户意图：重建面板栏（末签关闭后再开）先
        // 把目标宽复位到默认宽，其余栏由稳定器钉回原目标——否则 dockview
        // 的比例摊分会把左栏顶到 max 并把新面板栏分到 500+，且在稳定器
        // 启动前就被 onDidLayoutChange 记成新目标（2026-12-03 实测）。
        const addRegion = (p.params as { region?: string } | undefined)?.region
        if (addRegion === 'panels' && columnFlagsOf().panelsHidden) {
          setRailTargetWidth('panels', panelsRailDefaultWidth())
        }
        if (addRegion === 'panels' || addRegion === 'left' || addRegion === 'chat' || addRegion === 'bots') {
          stabilizeRailWidths()
        }
      })
      a.onDidRemovePanel((p) => {
        if (p.id === BOTS_PANEL_ID) botsPanelStore.getState().setOpen(false)
        // 插件工作区关标签 → 回调插件 onClose + 清记录（plugin-workspaces）。
        workspacePanelClosed(p.id)
      })
      let persistTimer: ReturnType<typeof setTimeout> | null = null
      a.onDidLayoutChange(() => {
        if (hydratingRef.current) return
        // **绝不能在布局回调里 setSize**（2026-10-22 实锤：把应用冻死）。
        // `setSize` 会同步再触发本回调，形成无界递归/循环，主线程再也回不到
        // 事件循环——表现就是"软件卡死动不了"，只能强杀进程。
        // 分栏后的栏宽收敛一律走 `splitPanelOut` 之后那串**有上限的定时轮询**
        // （见 onWillDrop 里 tick 的实现），那里不在布局回调栈里。
        // bots 栏的宽度覆盖（hermes widthOverride 对偶）：关开栏恢复用户拖过的宽。
        // 不受 splitBusy 限制——稳定器期间用户仍可能拖 bots。
        for (const g of a.groups) {
          if (g.panels[0]?.params?.region === 'bots' && g.width > 0) rememberBotsWidth(g.width)
        }
        if (splitBusyRef.current) return
        // 两轨目标宽跟随用户拖拽（sash）：dockview 按比例存宽，所以目标宽
        // 必须自己记绝对值，窗口缩放后才能钉回同一个数（repinRailWidths）。
        // **只在主栏没被挤到 min 时记**（2026-10-22 实锤）：窗口窄到主栏
        // 撞 CHAT_MIN_WIDTH 时，dockview 会强行压窄某一轨（1000 宽窗口下
        // 左栏从 300 变 293）——那是几何让位，不是用户意图。把它记成新
        // 目标宽会导致窗口恢复后栏宽永久停在 293。
        const chatGroups = a.groups.filter((g) => g.panels[0]?.params?.region === 'chat')
        const chatAtMin = chatGroups.some((g) => Math.round(g.width) <= CHAT_MIN_WIDTH + 1)
        if (!chatAtMin) {
          for (const g of a.groups) {
            const region = g.panels[0]?.params?.region
            if (region !== 'left' && region !== 'panels') continue
            const w = Math.round(g.width)
            if (w > 0) setRailTargetWidth(region, w)
          }
        }
        if (persistTimer) clearTimeout(persistTimer)
        persistTimer = setTimeout(() => {
          persistTimer = null
          try {
            saveLayout(a.toJSON() as SerializedDockview)
            persistFlagsColOrder(a)
            // 每会话抽屉的持续快照（用户在会话里开关面板 → 记到该会话名下；
            // 抽屉切换进行中跳过，避免把拆除中间态记成目标集合）。
            const sid = sessionCatalog.getState().activeId
            if (sid && !applyingPanelsRef.current) {
              saveSessionPanels(sid, captureSessionPanels(a))
            }
          } catch (e) {
            console.error('[dv-shell] 布局持久化失败', e)
          }
          ensureWindowFitsColumns(a)
        }, 250)
      })
      hydratingRef.current = true
      try {
        const saved = loadLayout()
        // 存档校验/修复（Robrix validate_and_repair_dock_state 的 dockview
        // 对偶）：坏 JSON 被 loadLayout 吞成 null；形状坏、引用丢、主栏不可
        // 达等由 repairDockStateOrNull 修或判失败。fromJSON 当场抛也回退，
        // 绝不在半清树上中止 ready 回调。
        const repaired = repairDockStateOrNull(saved)
        if (repaired?.repaired) {
          console.error('[dv-shell] 布局存档已修复后恢复（原始存档见 localStorage）')
        }
        let restored = false
        if (repaired) {
          try {
            a.fromJSON(repaired.state)
            restored = true
          } catch (e) {
            console.error('[dv-shell] 布局恢复失败——回退出厂布局', e)
          }
        }
        if (!restored) a.fromJSON(factoryLayout(a.width, a.height))
        // 插件工作区面板是窗口内记录（render 是插件闭包）——存档恢复出来的
        // 孤儿面板在这里剪掉；必须在 hydrate 窗口内、React 挂载前关（组件
        // 自己 close 会撞上 fromJSON 恢复过程抛 "invalid operation"）。
        pruneOrphanWorkspacePanels(a)
        // bots 插件被用户关闭：布局存档里的机器人栏一并移除（否则会留下
        // 一个没有功能的空面板；重新启用后从 Mirach 按钮重新打开）。
        if (!botsFeatureDesiredNow()) {
          const botsPanel = a.getPanel(BOTS_PANEL_ID)
          if (botsPanel) a.removePanel(botsPanel)
        }
        // 电台功能关闭：存档恢复出来的电台面板不要留成死窗格。
        if (!radioFeatureEnabledNow()) {
          const radioPanel = a.getPanel('radio')
          if (radioPanel) a.removePanel(radioPanel)
        }
        // 终端面板**保持挂载**（`renderer: 'always'`）——旧存档里的终端面板
        // 没有这个标记，恢复时补写：切到别的标签/收起侧栏时终端不卸载、
        // PTY 不中断（ZCode side pane terminal 的 keepalive 语义）。
        for (const p of a.panels) {
          if (isTerminalPanelId(p.id) && p.api.renderer !== 'always') {
            p.api.setRenderer('always')
          }
        }
        // 会话面板同理（旧存档补写）：切走不 detach DOM，滚动位/焦点保住。
        // 恢复后的首见挂载由 SessionThreadPane 自身闸门负责，不冲突。
        for (const p of a.panels) {
          if (p.id.startsWith('session-') && p.api.renderer !== 'always') {
            p.api.setRenderer('always')
          }
        }
        // 存档里 threadId 丢失的会话页签没有内容可绑，剪掉（挂空组件会对
        // 空 id 取 path/开流，直到手动关）。会话本体仍可从头栏重开。
        for (const p of [...a.panels]) {
          if (
            p.id.startsWith('session-') &&
            !(typeof p.params?.threadId === 'string' && p.params.threadId.trim())
          ) {
            a.removePanel(p)
          }
        }
        // 空预览页签（存档里 filePath 丢失/从未设置）没有内容，直接剪掉；
        // 文件预览仍由文件树单击的 preview-opener 按 path 新建。
        for (const p of [...a.panels]) {
          const filePath = (p.params as { filePath?: unknown } | undefined)?.filePath
          if (
            (p.id === 'preview' || p.id.startsWith('preview:')) &&
            !(typeof filePath === 'string' && filePath.trim())
          ) {
            a.removePanel(p)
          }
        }
        // **打开页标签名以代码为准，不认存档**（2026-10-31）。
        //
        // 用户："打开页的标题把打开换个说明文字"。改 `addPanel` 的 title 只
        // 影响**新建**的锚；`fromJSON(saved)` 会用存档里持久化的旧 title，
        // 所以老用户升级后仍看到「打开」（实测：清 localStorage 后重启，
        // 首帧又写回了旧值——因为 fromJSON 读的是上一轮存档）。
        //
        // 修法 = 恢复后无条件覆写。这样 title 是**代码的常量**，与存档解耦；
        // 下次持久化自然写回新值。
        a.getPanel('open')?.api.setTitle(OPEN_PANEL_TITLE)
        // Bot Chat 页签标题改写（2026-11-23 用户："下面是会话名，现在会话名
        // 变成 bot chat 了"）：旧存档里是宿主自加的 `Bot Chat · <机器人>`
        // （或旧版 `机器人 · Bot Chat`），恢复时改写为**会话名**。2026-11-25
        // 用户："切换 bot 后会话名显示的是 bot 的名字"——不再回落机器人
        // 显示名；目录里还没有该会话时按未命名显示（New Chat）。会话真名
        // 仍是 "Bot Chat"（registry 身份不动）。
        for (const p of a.panels) {
          const oldTitle = p.title ?? ''
          const isOldBotTitle =
            oldTitle.startsWith('Bot Chat · ') || oldTitle.endsWith(' · Bot Chat')
          if (!isOldBotTitle) continue
          const threadId = typeof p.params?.threadId === 'string' ? p.params.threadId : ''
          const entry = threadId ? sessionCatalog.getState().entries[threadId] : undefined
          p.api.setTitle(entry ? sessionDisplayName(entry) : 'New Chat')
        }
        // 两轨宽度**按绝对值**钉回（2026-10-22）：dockview 存档按比例记宽，
        // 恢复时如果窗口尺寸和存的时候不同（用户拖过窗口 / 换屏），300 会
        // 按比例缩成 270 之类——与"默认 300"冲突。所以无论出厂还是存档，
        // 都把两轨钉回目标宽（默认 300；用户拖过的宽由 onDidLayoutChange
        // 记在 railTargetWidth 里，本函数之后照常消费）。收起态（宽 0）不钉。
        const lg = a.groups.find((g) => g.panels.some((p) => p.params?.region === 'left'))
        const pg = a.groups.find((g) => g.panels.some((p) => p.params?.region === 'panels'))
        const left = leftRailDefaultWidth()
        const panels = panelsRailDefaultWidth()
        for (let i = 0; i < 3; i++) {
          if (pg && Math.round(pg.width) > 0) pg.api.setSize({ width: panels })
          if (lg && Math.round(lg.width) > 0) lg.api.setSize({ width: left })
        }
      } finally {
        hydratingRef.current = false
      }
      // boot 自愈（旗标 vs 实际树；列序对齐）。**关动画**：boot 期按旗标
      // 补藏/对齐是恢复既有形态，不是用户点动作——首帧看到"栏滑出去"是
      // 假象（2026-10-18 收放动画接入时同改）。
      let migrated = false
      withoutColumnMorph(() => {
        migrated = normalizeColumns()
        // 面板列缺席但旗标未藏（normalizeColumns 收敛过旗标）→ 一致性兜底：
        // 打开页锚重建（隐藏语义交给菜单动词，boot 只保证锚在场）
        restoreOpenAnchor(a)
      })
      // 每会话面板抽屉的 boot 对齐：activeId 已就绪时有记录 → 换成该会话
      // 的集合；无记录 → 把 v10 恢复出来的集合记成它的抽屉（升级首启不
      // 无故关掉用户已开的面板）。activeId 未就绪时由 catalog 订阅在稍后补
      // （runtime 的启动链会 setActive）。
      const bootSession = sessionCatalog.getState().activeId
      if (bootSession) {
        lastPanelSessionRef.current = bootSession
        syncPanelDrawerRef.current(null, bootSession)
      }
      // **只有真的做了旧档迁移才在 boot 落盘**（2026-11-24 实锤：无条件
      // 落盘会把加载中途的临时树固化成正式布局——一次 HMR 重载把好布局写成
      // 只剩左右两栏）。normalizeColumns 返回是否 move 过 routines。
      if (migrated) {
        setTimeout(() => {
          try {
            const json = a.toJSON() as SerializedDockview
            if (!json.panels || Object.keys(json.panels).length === 0) {
              console.error('[dv-shell] boot 布局为空——拒绝落盘')
              return
            }
            saveLayout(json)
            persistFlagsColOrder(a)
          } catch (e) {
            console.error('[dv-shell] boot 布局落盘失败', e)
          }
        }, 150)
      }
      // 窗口适配每次启动都要跑：恢复出来的五列可能比存档窗口宽。
      setTimeout(() => ensureWindowFitsColumns(a), 300)
    },
    [handlePanelAdded, handlePanelRemoved, restoreOpenAnchor],
  )

  // ── 栏宽在窗口缩放时保持绝对值（2026-10-22）────────────────────────────────
  // dockview 按比例分配列宽：窗口从 1760 缩到 1400，300 的栏会自己缩成 240
  // 左右。用户定稿的语义是"栏宽 = 300 定值，min 270 / max 400"——与窗口大小
  // 无关。所以窗口尺寸稳定后把两轨钉回目标宽（主栏吃剩余）。
  //
  // 防抖 200ms：拖窗口边框时每秒几十次 resize，逐次 relayout 会抖。
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const onResize = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        repinRailWidths()
      }, 200)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      if (timer) clearTimeout(timer)
    }
  }, [])

  // 外观 →「文件浏览器」：设置窗写镜像，主窗在这里开/关 `files` 面板；
  // 面板自身增删也回写镜像（标题栏切换、存档恢复都一致）。
  useEffect(() => {
    const apply = (open: boolean) => {
      const a = apiRef.current
      if (!a) return
      const panel = a.getPanel('files')
      if (open && !panel) {
        openPagePanel(a, 'files')
      } else if (!open && panel) {
        a.removePanel(panel)
      }
    }
    let tries = 0
    let timer: ReturnType<typeof setTimeout> | null = null
    const start = () => {
      if (!apiRef.current && tries < 40) {
        tries += 1
        timer = setTimeout(start, 100)
        return
      }
      apply(readFileBrowserOpen())
    }
    start()
    const stop = subscribeFileBrowser(apply)
    return () => {
      if (timer) clearTimeout(timer)
      stop()
    }
  }, [])


  // window 捕获段按命中面分派：顶带内非交互面拖窗口、双击最大化；绝不改用
  // 绝对定位盖层——盖层会截胡顶带内页签 pointerdown（2026-09-29 定稿）。
  //
  // **可拖区高度 = 30px**（2026-11-25 用户："顶栏拖动窗口的区域高度改为 30"）。
  // 旧值 85 覆盖整条 75px logo 带 + 10px 栏间留白，连 logo/会话按钮的上半都
  // 算进拖拽区；现在只有最顶部 30px 是拖窗带，下面的 logo 行、页签条、
  // 栏卡片归属各自的手势。再叠加 `--shell-shadow-margin`（当前 0；最大化态
  // 也是 0），clientY 相对窗口矩形。
  const TOP_BAND_PX = 30
  // 按下后移动超过这个距离才真正开始系统拖窗。旧实现 pointerdown 立即
  // startDragging：系统进入拖拽模态循环后，快速双击的第二击常被吞掉
  // （2026-11-27 用户："点快了点不住"）。3px 阈值让单击/双击保持原生
  // click 语义，拖动仍然几乎无感延迟。
  const DRAG_THRESHOLD_PX = 3
  useEffect(() => {
    if (!inTauri || !appWindow) return
    const win = appWindow
    let pending: { x: number; y: number; pointerId: number } | null = null
    // 自记双击（不依赖 `PointerEvent.detail`——WebView2 上实测快速双击时
    // detail 常为 1，靠它永远最大化不了；用户："点快了点不住"）。
    let lastDown: { at: number; x: number; y: number } | null = null
    const DOUBLE_CLICK_MS = 450
    const DOUBLE_CLICK_SLOP_PX = 6

    const onWinPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      const t = e.target as Element | null
      if (!t) return
      // 交互面/专用面归原主：按钮/输入、分隔条、resize 手柄
      if (t.closest('button, input, textarea, select, a, .dv-sash, .win-resize-handle')) return
      // 页签整钮归 dockview（拖页签不是拖窗）
      if (t.closest('.dv-tab')) return
      // 顶带内的面空白才拖窗（下界随透明边距下移）
      const margin =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--shell-shadow-margin')) || 0
      if (e.clientY > margin + TOP_BAND_PX) return
      // .app-main：卡片化后顶带里 10px 的栏间留白是主区，不是壳
      const onBandSurface =
        t.closest('.app-shell, .app-main, .rail-logo-leading, .left-rail-logo-row, .app-titlebar') !== null
      if (!onBandSurface) return

      // 双击判定：与上一次按下同点（≤6px）且间隔 ≤450ms。
      const now = performance.now()
      const isDouble =
        lastDown !== null &&
        now - lastDown.at <= DOUBLE_CLICK_MS &&
        Math.abs(e.clientX - lastDown.x) <= DOUBLE_CLICK_SLOP_PX &&
        Math.abs(e.clientY - lastDown.y) <= DOUBLE_CLICK_SLOP_PX
      lastDown = { at: now, x: e.clientX, y: e.clientY }
      if (isDouble) {
        lastDown = null
        pending = null
        e.preventDefault()
        e.stopPropagation()
        void win.toggleMaximize().catch((err) => {
          console.error('[window] 最大化切换失败', err)
        })
        return
      }

      // 只登记按下位置；是否拖窗由 pointermove 的阈值决定。
      pending = { x: e.clientX, y: e.clientY, pointerId: e.pointerId }
    }

    const onWinPointerMove = (e: PointerEvent) => {
      if (!pending || e.pointerId !== pending.pointerId) return
      const dx = e.clientX - pending.x
      const dy = e.clientY - pending.y
      if (dx * dx + dy * dy < DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX) return
      pending = null
      // 拖拽真正开始才拦截默认行为（单击/双击不受影响）。
      e.preventDefault()
      e.stopPropagation()
      void win.startDragging().catch((err) => {
        console.error('[window] 拖窗失败', err)
      })
    }

    const onWinPointerEnd = () => {
      pending = null
    }

    window.addEventListener('pointerdown', onWinPointerDown, true)
    window.addEventListener('pointermove', onWinPointerMove, true)
    window.addEventListener('pointerup', onWinPointerEnd, true)
    window.addEventListener('pointercancel', onWinPointerEnd, true)
    return () => {
      window.removeEventListener('pointerdown', onWinPointerDown, true)
      window.removeEventListener('pointermove', onWinPointerMove, true)
      window.removeEventListener('pointerup', onWinPointerEnd, true)
      window.removeEventListener('pointercancel', onWinPointerEnd, true)
    }
  }, [])

// 组拖拽幽灵：dockview 默认是 "Multiple Panels (N)" 英文方框且背景取
// 被重映射成透明的主题变量。这里换成标签形状：单面板显示标题，多面板
// 显示「N 个标签」（与 ZCode 拖签预览一致，且 1 也说得通）。
const GroupDragGhost = ({ group }: IDockviewGroupDragGhostProps) => {
  const count = group.panels.length
  return (
    <div className="dv-group-drag-ghost">
      {count > 1 ? `${count} 个标签` : (group.panels[0]?.title ?? '标签')}
    </div>
  )
}

  // ── 渲染 ────────────────────────────────────────────────────────────────────
  // 壳层结构（flex-layout 原版恢复——M1 换壳时漏迁了窗口框架，
  // .app-shell/Titlebar/ResizeHandles 全丢，2026-10-14 实锤补回）：
  // AssistantRuntime 包壳（左栏 useAui / AuiIf 依赖壳级 runtime provider）→
  // .app-shell（白底圆角窗）→ ResizeHandles + Titlebar（圆点浮层）+
  // .app-main（dockview 主区）。
  // 2026-10-19 用户："底栏不要了" —— StatusBar 整条撤除（占位 pill 从未接
  // 真数据；三栏卡片化后底栏还会切断卡片的下边距）。
  return (
    <AssistantRuntime>
      <div className="app-shell">
        {/* 底部氛围层（2026-11-24 用户："不能挡文字和各种组件"）：
            挂在 app-shell 内、app-main 之下（z-index 0 / app-main z-index 1），
            只在栏间空隙和半透明栏面后可见，不再覆盖消息、会话行或输入框。 */}
        <BottomWave />
        {/* 全局快捷键派发器（2026-10-24 设置页「键盘快捷键」移植）：
            必须挂在 AssistantRuntime 内——session.new 要 aui 上下文。 */}
        <GlobalKeybinds />
        <ResizeHandles />
        <Titlebar />
        <div className="app-main dockview-host" style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <DockviewReact
            // open 必须在注册表内（FACTORY 引用 contentComponent 'open'——缺键 =
            // ReactPart 抛 "Only React.memo..." → fromJSON 整体回退空布局）
            components={{ ...components, open: () => <OpenPage onOpen={onOpen} /> }}
            tabComponents={{ openTab: OpenTabHeader }}
            defaultTabComponent={PanelTabHeader}
            groupDragGhostComponent={GroupDragGhost}
            // 标签条溢出样式（用户 2026-10-15："面板栏的标签页样式不是 tabs
            // 里的 overflow 样式吗，之前的下拉选标签页的组件也保留"）：
            // 原生 ⋮N 下拉关闭（disableTabsOverflowList）→ beUI TabsList
            // 语义 = 横滚 + 两端渐隐 + 左右箭头（tab-strip-arrows.tsx，左挂
            // prefix、右与总览钮并排挂 right）；标签总览下拉（cmdk 检索 +
            // 关闭）保留为检索通道。
            disableTabsOverflowList
            // **标签条左右分工**（2026-11-01 用户纠正，前一版我放反了）：
            //
            //   [标签总览 ▾] [标签1 标签2 …] [+] [右箭头]
            //     ↑ 左：点开选标签            ↑ 右：新建面板
            //
            // 用户原话："标签的前面应该有个按钮，点击能打开，选择标签，这个
            // 组件不是已经做过了吗？加号应该在标签的右面啊"。
            //
            // dockview 的槽位语义（core `headerActionsService.ts` 的
            // SLOT_OPTION_KEY，DOM 序实测 pre-actions | tabs | left-actions
            // | void | right-actions）：
            //   prefix → dv-pre-actions-container  = tabs **之前** → 总览钮
            //   left   → dv-left-actions-container = tabs **之后** → 加号
            //   right  → dv-right-actions-container = 条最右 → 溢出箭头
            prefixHeaderActionsComponent={TabStripLeading}
            leftHeaderActionsComponent={TabStripTrailing}
            // 落点方位判定 = hermes radial 几何（drop-geometry.ts）：dockview
            // 内置 quadrant 是固定 20% 带 + 先横后纵（左下角 (15%,90%) 判
            // left），用户报「上下分栏判定不灵敏」的根因——换径向判定：
            // 中心椭圆 = center，椭圆外按归一化主轴主导（角区沿对角线倒向
            // 最近边）。组内容目标与整布局边缘目标同源消费（源码实证：
            // 两者都读 host.options.dropPositionResolver）。
            dropPositionResolver={radialDropResolver}
            // DnD 后端 = pointer（保留既有已验证行为；理由已随运行时换代更新）
            //
            // 历史：CEF 152 窗口模式下 HTML5 DnD 的 drop 事件根本不派发
            // （裸 <div draggable> 最小对照实测 dragstart=1/dragover=38/
            // drop=0），故当年切 pointer 自绘拖拽。
            // **2026-10-22 换回 wry/WebView2 后同一对照实测 drop=1** ——
            // 那个平台缺口不存在了。这里仍留 pointer，是为了**不改动已验收
            // 的拖拽行为**（pointer 全输入类型统一路径，与当年 E2E 一致）。
            // 若要恢复 dockview 默认（`'auto'`：鼠标走 HTML5、触摸/笔走
            // pointer，且 popout 跨窗拖拽与原生 drag image 可用），删掉本行
            // 即可——WebView2 下已验证可行。
            dndStrategy="pointer"
            onReady={onReady}
            className="dockview-theme-light"
          />
        </div>
      </div>
    </AssistantRuntime>
  )
}
