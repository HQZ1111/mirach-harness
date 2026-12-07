/**
 * 启动清扫：哪些 0 消息会话可以在进程启动时删掉（2026-12-07）。
 *
 * 「没有消息的会话不要落盘」（2026-11-26）在离开路径上有
 * `pruneEmptyCurrentSession` 兜着，但**直接关进程**不会走离开路径；bot 行
 * 首次点击/某些 session.create 路径还会立即铸一条 canonical 会话（引擎
 * build 即写 header），空着不用就永久留在库里。原清扫只认
 * `name === 'Bot Chat'`——2026-11-25 起 `session.create` 无标题时叫空名/
 * New Chat，未命名的空壳全部漏掉，锚也可能已被清掉。
 *
 * 判据收敛为：**确认 0 消息 + 不在保护集**。保护集 = 活动/引擎 live
 * 会话 + 发件箱/本会话队列里还压着消息的 id（有内容待发，删了就丢词）。
 * `messageCount` 缺失（facts 读失败/null）不删——未知不当成 0。
 * 启动恢复目标不保护：删掉后由调用方清 lastSessionPath（本函数在恢复前跑）。
 */
export interface SweepSession {
  id: string
  messageCount?: number
  name?: string
  path: string
}

export function emptySessionVictims(
  sessions: readonly SweepSession[],
  protectedIds: ReadonlySet<string>,
): SweepSession[] {
  return sessions.filter(
    (session) =>
      typeof session.messageCount === 'number' &&
      session.messageCount === 0 &&
      !protectedIds.has(session.id),
  )
}
