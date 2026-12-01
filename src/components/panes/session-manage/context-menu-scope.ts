/**
 * 全局右键的范围裁定（main.tsx 的 contextmenu capture 监听消费的纯函数）。
 *
 * hermes app-context-menu.tsx 的 Tauri 语义裁剪：hermes 在 Electron 里从不
 * preventDefault（未处理手势由主进程原生菜单兜底），Tauri/WebView2 里
 * "默认"= WebView2 自带菜单——除可编辑区外一律 preventDefault 压掉。
 *
 * 范围（四值）：
 * - editable：输入框 / textarea / contenteditable——放行原生编辑菜单
 *   （hermes 语义：可编辑区由原生编辑面接管；harness 无桥接编辑命令，
 *   原生菜单就是正确的编辑面）；
 * - owned：自带右键菜单的面（会话行 thread-list.aui.tsx 的
 *   aui_thread-list-item-trigger 触发行 / 文件树行 WorkspaceFileTreeRowView
 *   的 role="treeitem"）——监听器必须早退且不得 preventDefault。
 *
 *   **layer（已打开的菜单/弹层，2026-11-30）**：右键落在已经打开的菜单里
 *   （机器人行菜单、应用菜单、任意 Radix/motion 菜单层）只压掉 WebView2
 *   原生菜单，**不得再开应用菜单**。hermes 的右键菜单是 Electron 原生
 *   菜单——Web 内容在它下面收不到指针事件，所以"菜单上再右键叠一层"在
 *   上游不存在；宿主菜单是 HTML，不挡的话行菜单开着时再右键会叠出应用
 *   菜单，两个菜单重合（用户："机器人页的右键，和悬停人名的右键弹窗会
 *   重合"；实机两个 role=menu 同时在场且交叠）。
 *
 *   **2026-10-26 归拢后这两个面已不再用 Radix**（改成自家 beui
 *   `ContextMenu` 的落点/锚点形态，见 components/motion/context-menu.tsx），
 *   但早退语义不变：这些行自己处理 onContextMenu（preventDefault + 开菜单），
 *   全局 capture 监听若抢跑 preventDefault，行自己的 handler 会因
 *   `event.defaultPrevented` 而跳过开启——只压掉原生菜单、我们的行菜单
 *   反而不弹。登记选择器因此仍然有效且必须保留。
 * - app：其余一切——preventDefault 压掉 WebView2 菜单，再按落点分派
 *   （flexlayout tabset chrome → ZoneMenu；其余 → 窗口动词菜单）。
 *   **窗格 body（.flexlayout__tab）= app**：hermes 实锤 ZoneMenu 只包
 *   页签条/竖轨/编辑遮罩三处（tree-group.tsx 486/550/816，816 在
 *   `editMode &&` 分支里），普通模式 body 右键归 app 菜单。
 *
 * 结构化入参（closest/isContentEditable/tagName）而非 Element，node 环境
 * 单测无需 DOM（context-menu-scope.test.ts）。
 */

export interface ContextMenuScopeTarget {
  closest(selectors: string): ContextMenuScopeTarget | null
  readonly isContentEditable?: boolean
}

/** 原生编辑菜单放行面：表单字段。contenteditable 树用 DOM 的
 *  isContentEditable 属性判定（对 editable 祖先的整棵子树为 true，
 *  contenteditable="false" 的嵌套孤岛正确为 false），不走选择器。 */
export const CONTEXT_MENU_EDITABLE_SELECTOR = 'input, textarea'

/** 自带右键菜单的面（见文件头；新增右键自管面在此登记）：
 *  会话行 = thread-list.aui.tsx 的行根（`aui_thread-list-item`，2026-10-26
 *  起行根的 onContextMenu 自己开菜单）+ 行内触发器槽（历史登记，
 *  assistant-ui 的 Trigger 仍带这个 slot）；文件树行 =
 *  WorkspaceFileTreeRowView 的 role="treeitem"；机器人行 =
 *  bots-pane.tsx 的行根（`data-roster-key`，2026-11-07 机器人页移植——
 *  行与分区头都自管右键）；终端窗格 = terminal-pane.tsx 的窗格根
 *  （`data-slot="terminal-pane"`，2026-11-18 对齐 ZCode TerminalSession
 *  的右键复制/粘贴菜单）。
 *
 *  **行根必须登记**：右键落在行内边距/行尾标注上时，`closest()` 不会命中
 *  触发器槽，只命中行根——漏登记会让全局菜单抢走这一次右键。 */
export const CONTEXT_MENU_OWNER_SELECTOR =
  '[data-slot="aui_thread-list-item"], [data-slot="aui_thread-list-item-trigger"], [role="treeitem"], [data-roster-key], [data-bots-menu-row], [data-slot="terminal-pane"]'

/** 已打开的菜单/弹层（层级自管）：Radix 菜单内容（role=menu）、motion 菜单
 *  portal（data-menu-portal）与任何 Radix 定位弹层（popper wrapper，含
 *  popover/dropdown）。右键落在这些层里 → layer：preventDefault 压掉原生
 *  菜单后什么都不做（见文件头 layer 段）。 */
export const CONTEXT_MENU_LAYER_SELECTOR =
  '[role="menu"], [data-menu-portal], [data-radix-popper-content-wrapper]'

export type ContextMenuScope = 'editable' | 'owned' | 'layer' | 'app'

/** 右键落点所在的可编辑元素（表单字段 / contenteditable 宿主）。 */
export function contextMenuEditable(target: Element | null): HTMLElement | null {
  if (!target) return null
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return target.disabled || target.readOnly ? null : target
  }
  const host = target.closest('[contenteditable]')
  return host instanceof HTMLElement && host.isContentEditable ? host : null
}

export function resolveContextMenuScope(target: ContextMenuScopeTarget | null): ContextMenuScope {
  if (!target) return 'app'
  if (target.isContentEditable || target.closest(CONTEXT_MENU_EDITABLE_SELECTOR)) return 'editable'
  // 打开的菜单层优先于行/树根：菜单内容 portal 在 body 下，`closest()` 不会
  // 命中行根；不先判 layer 会落到 app（实机叠菜单）。
  if (target.closest(CONTEXT_MENU_LAYER_SELECTOR)) return 'layer'
  if (target.closest(CONTEXT_MENU_OWNER_SELECTOR)) return 'owned'
  return 'app'
}
