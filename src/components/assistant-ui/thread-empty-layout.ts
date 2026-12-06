/**
 * 线程空态/骨架的布局判据（从 `thread.aui.tsx` 抽出，纯函数可测）。
 *
 * 背景（用户 2026-12-07）：切换会话时内容会上下跳一下，还会闪开场标识。
 * 原因是切换的第一帧消息为空、又不在 isLoading——`isNewChatView` 成立：
 *  - 布局走 `isEmpty` → 居中 + 开场（粒子首帧），消息落地后切成贴底撑满；
 *  - 开场组件因此被真实挂载一次。
 *
 * 裁定：装配（`attaching`）或历史 loading 期间都不算空对话布局；两者都
 * 只显示骨架。只有真正的新建空会话（无装配、无 loading、消息为空）才放
 * 开场标识。
 */

/** 空对话（居中 + 开场）布局是否成立。 */
export const isEmptyLayout = (
  newChat: boolean,
  attaching: boolean,
  historyLoading: boolean,
): boolean => newChat && !attaching && !historyLoading;

/** 是否显示"引擎装配中"骨架（切换窗口）。 */
export const showAttachSkeleton = (attaching: boolean, messagesEmpty: boolean): boolean =>
  attaching && messagesEmpty;

/** 是否显示"历史加载中"骨架（打开后水合窗口）。 */
export const showHistorySkeleton = (attaching: boolean, historyLoading: boolean): boolean =>
  !attaching && historyLoading;

/** 是否允许渲染开场标识（骨架在场时让位）。 */
export const showWelcome = (attaching: boolean, historyLoading: boolean): boolean =>
  !attaching && !historyLoading;
