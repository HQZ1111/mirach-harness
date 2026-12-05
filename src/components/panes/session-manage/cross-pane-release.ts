/**
 * 会话行双机器的松手仲裁（2026-12-05）。
 *
 * 会话行的 pointerdown 同时起两台机器（hermes session-row.tsx:374-395 逐字）：
 * 「跨面 pointer 会话」（session-drag.ts，拖到对话栏内容区 = 按落点分栏）与
 * 「dnd-kit 列表排序」。口径是**释放落在谁的合法区就谁提交**：侧栏上只有
 * 排序有目标，对话栏内容区上只有跨面机器有目标。
 *
 * 但排序侧的碰撞判定是 closestCenter——指针拖到对话栏里松手时 `over` 依然
 * 非空（离拖起行最近的那一行），dnd-kit 的 onDragEnd 照样提交 arrayMove：
 * 一次分栏同时把会话行甩到列表别处（实测：拖「测试机器人」去对话栏右缘
 * 分栏，行被排到列表顶部）。这里让跨面机器在提交时打一个时间戳，排序
 * 提交通道（thread-list.aui.tsx 的 commitReorder）据此认领同一次松手。
 *
 * 用时间窗而不是一次性旗标：跨面提交之后排序侧**不一定**会来提交（`over`
 * 恰好等于自己时 dnd-kit 不触发 onReorder），一次性旗标会漏到下一次合法
 * 排序上把它吞掉。窗口 500ms 覆盖同一次 pointerup 的事件派发（跨面机器挂
 * 在 window 捕获相，先于 document 上的 dnd-kit 监听），短于任何一次新的
 * 拖拽。
 */
const RELEASE_WINDOW_MS = 500

let committedAt = Number.NEGATIVE_INFINITY

/** 跨面机器提交（分栏落位）时调用。 */
export function markCrossPaneCommit(now: number = performance.now()): void {
  committedAt = now
}

/** 这一次排序提交是否与跨面提交属于同一次松手——是则不归排序。 */
export function isCrossPaneRelease(now: number = performance.now()): boolean {
  return now - committedAt < RELEASE_WINDOW_MS
}
