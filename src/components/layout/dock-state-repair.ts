/**
 * 布局存档校验/修复（Robrix `validate_and_repair_dock_state` 的 dockview
 * 对偶，2026-12-11）。恢复前把坏树修成能 `fromJSON` 的树；修不动才让调用
 * 方回退出厂布局。
 *
 * Rust 原版针对 Makepad 的 `dock_items + open_rooms + room_order`；
 * dockview 的 `SerializedDockview` 只有 `grid + panels`，对应关系：
 * - `DockItem::Tabs` / `Tabs.tabs` = grid 的 leaf / `views`；
 * - `DockItem::Tab + open_rooms` = `panels` 记录；
 * - 固定 `rooms_sidebar_tab` / `main_tabs` = 固定面板 `leftrail` / `workspace`；
 * - `room_order` 推导的“仍已知的打开栏” = 所有 panels 记录（都保留）。
 *
 * 保留原版的全部纪律：
 * - 固定面板/容器缺失就补，冲突类型判失败；
 * - DFS 顺序去重（最靠近根的引用赢），坏引用直接摘；
 * - 没被任何 leaf 引用的面板补回主栏，不静默丢用户页签；
 * - 空 leaf 收起，被收走的容器不能把它所在的枝带走（单枝提升）；
 * - 不可达的树枝/面板一律丢弃；
 * - `activeGroup` / `activeView` 失衡就归位；
 * - 修完仍不可用（主栏不可达等）才返回失败。
 */
import type { SerializedDockview } from 'dockview-react'

/** dockview 的 `SerializedGridObject` 不是判别联合，这里拆成可窄化的两份
 *  （与运行时形状逐字段一致，只在边界 cast）。 */
interface RepairableLeaf {
  id: string
  views: string[]
  activeView?: string
  [key: string]: unknown
}
type RepairableNode =
  | { type: 'leaf'; data: RepairableLeaf; size?: number }
  | { type: 'branch'; data: RepairableNode[]; size?: number }

const FIXED_LEFT = 'leftrail'
const FIXED_MAIN = 'workspace'
const MAX_DEPTH = 64

export interface DockRepairResult {
  state: SerializedDockview
  repaired: boolean
}

/** 修复失败：调用方回退出厂布局并 console.error 原因。 */
export class DockRepairError extends Error {}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function isRepairableNode(value: unknown): value is RepairableNode {
  if (!value || typeof value !== 'object') return false
  const node = value as { type?: unknown; data?: unknown }
  if (node.type !== 'leaf' && node.type !== 'branch') return false
  if (node.type === 'leaf') return !!node.data && typeof node.data === 'object'
  return Array.isArray(node.data)
}

/** 收集 leaf 的相对路径与顺序（DFS）；同时判结构合法性。 */
function walkLeaves(
  node: RepairableNode,
  path: number[] = [],
  out: Array<{ path: number[]; leaf: RepairableLeaf }> = [],
  depth = 0,
): Array<{ path: number[]; leaf: RepairableLeaf }> {
  if (depth > MAX_DEPTH) throw new DockRepairError('grid 嵌套超过深度上限')
  if (node.type === 'leaf') {
    out.push({ path, leaf: node.data })
    return out
  }
  node.data.forEach((child, index) => {
    if (!isRepairableNode(child)) throw new DockRepairError(`grid 分支子节点 ${index} 形状非法`)
    walkLeaves(child, [...path, index], out, depth + 1)
  })
  return out
}

function atPath(root: RepairableNode, path: number[]): RepairableNode {
  let node = root
  for (const index of path) {
    if (node.type !== 'branch') throw new DockRepairError('grid 路径穿过 leaf')
    node = node.data[index]!
  }
  return node
}

/** 空 leaf 收起；单子分支提升；固定 leaf 不收起（原版保留主栏/侧栏容器）。 */
function pruneTree(node: RepairableNode, isFixedLeaf: (leaf: RepairableLeaf) => boolean): RepairableNode | null {
  if (node.type === 'leaf') {
    return node.data.views.length > 0 || isFixedLeaf(node.data) ? node : null
  }
  const children: RepairableNode[] = []
  for (const child of node.data) {
    const pruned = pruneTree(child, isFixedLeaf)
    if (pruned) children.push(pruned)
  }
  if (children.length === 0) return null
  if (children.length === 1) {
    const only = children[0]!
    // 单子 = 垂直布局外的同轴，直接顶替（保尺寸即可，尺寸属于被顶替的枝）。
    if (node.size !== undefined && only.type === 'leaf') {
      return { ...only, size: node.size }
    }
    return only
  }
  return { ...node, data: children }
}

const isFixedPanel = (id: string): boolean => id === FIXED_LEFT || id === FIXED_MAIN

function ensurePanelRecord(
  state: SerializedDockview,
  id: string,
): void {
  if (state.panels[id]) return
  state.panels[id] = {
    id,
    contentComponent: id,
    title: id === FIXED_LEFT ? 'Left rail' : 'Workspace',
  }
}

/**
 * 校验并修复。成功返回修好的副本（原对象不动）；失败抛 DockRepairError。
 */
export function repairDockState(input: SerializedDockview): DockRepairResult {
  if (!input || typeof input !== 'object') throw new DockRepairError('存档不是对象')
  const state = clone(input)
  let repaired = false

  if (!state.panels || typeof state.panels !== 'object' || Array.isArray(state.panels)) {
    throw new DockRepairError('panels 不是映射')
  }
  if (!state.grid || !isRepairableNode(state.grid.root)) {
    throw new DockRepairError('grid.root 形状非法')
  }
  const root = state.grid.root as unknown as RepairableNode

  // 固定面板必须存在（原版 rooms_sidebar_tab）。
  for (const fixed of [FIXED_LEFT, FIXED_MAIN]) {
    if (!state.panels[fixed]) {
      ensurePanelRecord(state, fixed)
      repaired = true
    }
  }

  const leaves = walkLeaves(root)
  if (leaves.length === 0) throw new DockRepairError('grid 没有任何 leaf')

  // 主栏 = 含 workspace 的 leaf；没有就取第一个（原版 main_tabs 选择同理）。
  let mainLeaf = leaves.find((entry) => entry.leaf.views.includes(FIXED_MAIN))
  if (!mainLeaf) {
    mainLeaf = leaves[0]!
    mainLeaf.leaf.views.push(FIXED_MAIN)
    repaired = true
  }
  // 侧栏 = 含 leftrail 的 leaf；没有就放到最左**不同** leaf 的首位
  // （只有一个 leaf 时两者共用）。
  if (!leaves.some((entry) => entry.leaf.views.includes(FIXED_LEFT))) {
    const leftmost =
      leaves.find((entry) => entry.leaf !== mainLeaf!.leaf) ?? leaves[0]!
    leftmost.leaf.views.unshift(FIXED_LEFT)
    repaired = true
  }

  // DFS 顺序去重：最靠近根的引用赢；坏引用（panels 里没有）摘掉。
  const referenced = new Set<string>()
  for (const { leaf } of leaves) {
    const kept: string[] = []
    let changed = false
    for (const view of leaf.views) {
      if (typeof view !== 'string') {
        changed = true
        continue
      }
      if (!state.panels[view]) {
        changed = true
        continue
      }
      if (referenced.has(view)) {
        changed = true
        continue
      }
      referenced.add(view)
      kept.push(view)
    }
    if (changed) {
      leaf.views = kept
      repaired = true
    }
  }

  // 没被引用、但不是坏记录的页签补回主栏（原版 append_unreferenced_open_rooms）。
  for (const id of Object.keys(state.panels)) {
    if (referenced.has(id)) continue
    // 孤儿记录（没有 contentComponent 且不是固定面板）没有渲染身份，丢掉。
    if (!isFixedPanel(id) && !state.panels[id]?.contentComponent) {
      delete state.panels[id]
      repaired = true
      continue
    }
    mainLeaf.leaf.views.push(id)
    referenced.add(id)
    repaired = true
  }

  // 固定面板必须可达（原版最后的两条 reachable 断言）。
  if (!referenced.has(FIXED_MAIN)) throw new DockRepairError('主栏不可达')
  if (!referenced.has(FIXED_LEFT)) throw new DockRepairError('侧栏不可达')

  // activeView 失衡归位。
  for (const { leaf } of leaves) {
    if (leaf.activeView && !leaf.views.includes(leaf.activeView)) {
      leaf.activeView = leaf.views[0]
      repaired = true
    }
    if (!leaf.activeView && leaf.views.length > 0) {
      leaf.activeView = leaf.views[0]
      repaired = true
    }
  }

  // 空 leaf 收起 + 不可达枝丢弃（pruneTree 只保留可达且非空的）。
  const fixedLeafIds = new Set(leaves.filter((entry) => (
    entry.leaf.views.includes(FIXED_LEFT) || entry.leaf.views.includes(FIXED_MAIN)
  )).map((entry) => entry.leaf.id))
  const pruned = pruneTree(root, (leaf) => fixedLeafIds.has(leaf.id))
  if (!pruned) throw new DockRepairError('收起空容器后 grid 为空')
  if (JSON.stringify(pruned) !== JSON.stringify(root)) {
    state.grid.root = pruned as unknown as SerializedDockview['grid']['root']
    repaired = true
  }

  // activeGroup 若给出就必须指向仍有视图的 leaf；缺省不算修复（fromJSON
  // 自己能选）。
  const finalLeaves = walkLeaves(root)
  if (state.activeGroup) {
    const group = finalLeaves.find((entry) => entry.leaf.id === state.activeGroup)
    if (!group || group.leaf.views.length === 0) {
      state.activeGroup = mainLeaf.leaf.id
      repaired = true
    }
  }

  // 只有可达 leaf 里的面板记录留下。
  const reachableViews = new Set(finalLeaves.flatMap((entry) => entry.leaf.views))
  for (const id of Object.keys(state.panels)) {
    if (!reachableViews.has(id)) {
      delete state.panels[id]
      repaired = true
    }
  }
  if (Object.keys(state.panels).length === 0) throw new DockRepairError('修复后面板为空')

  return { state, repaired }
}

/** 便利入口：永远返回一棵可加载的树（修复失败 = null，由调用方回退）。 */
export function repairDockStateOrNull(
  input: SerializedDockview | null,
): { state: SerializedDockview; repaired: boolean } | null {
  if (!input) return null
  try {
    return repairDockState(input)
  } catch (e) {
    console.error('[dock-repair] 布局存档修复失败', e)
    return null
  }
}

// atPath 供测试/调试按路径取节点。
export { atPath as _atPathForTests, walkLeaves as _walkLeavesForTests }
