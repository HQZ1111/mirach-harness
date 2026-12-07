/**
 * 会话流与 actor 注册表——从 `runtime.tsx` 拆出的**模块级事实**（ZCode
 * `agentConversationTransport` / `conversationProjectionStore`、hermes
 * `hooks/use-background-sync.ts` 的模块划分对偶，2026-12-01）：
 *
 * - 多会话 actor 注册表（`actorRegistry`/`getOrCreateActor`/`dropActor`）；
 * - **单条多路 SSE** 的模块级状态（`muxState`/`closeMuxStream`）；
 * - accepted-input 宽限自愈（`armAcceptedInputGrace`）；
 * - 断档重水合（`resyncThread`，含在途快照 `pi_stream_partial` 修复）。
 *
 * 这些都是**跨渲染生命周期**的事实（HMR 重挂载不重建、单会话驱逐不断流），
 * 独立成模块后可以被单测直接引用；`runtime.tsx` 只保留组件编排。
 */
import { invoke } from '@tauri-apps/api/core'
import { createActor, type Actor } from 'xstate'

import { errorBridge } from './error-bridge'
import { isSessionBusy, sessionWork } from './session-work-store'
import { hydrateTranscriptTail } from './transcript-paging'
import { turnMachine, type TurnContext } from './turn-actor'

/**
 * 多会话并存（2026-11-28 用户："切换会话时要不中断对话，像 hermes 那样
 * 多标签并存、后台继续跑"）——**actor 注册表**：每个会话一份轮次机投影
 * （键 = `main:<piSessionId>`，与引擎 POST 的事件路由键同源），切换会话 =
 * 换焦点 actor（投影原样保留），**不重水合、不重置、不打断在跑 run**。
 *
 * 事件流模型：POST 解析会话后把 run 事件全部路由到 `main:<id>` 专属缓冲
 * （agui.rs），切走后 run 在 retired 句柄上继续跑、事件继续落自己的桶；
 * 焦点回到该会话时 SSE 从 actor 的 lastEventId 续放，增量无缝接上。
 * hermes `useSessionStateCache`（per-session ClientSessionState，busy 条目
 * 永不驱逐）+ "only the viewed session may stage into the shared view" 的
 * 宿主对偶。
 */
const ACTOR_CAP = 12

const freshTurnContext = (): TurnContext => ({
  messages: [],
  optimistic: [],
  runRows: [],
  runEntryIds: [],
  currentRunId: null,
  lastEventId: 0,
  error: null,
  usage: null,
  compaction: null,
  providerRetry: null,
  interrupted: false,
})

type TurnActor = Actor<typeof turnMachine>

const actorRegistry = new Map<string, TurnActor>()
/** actor 最近使用时刻（驱逐排序键）。**
 *  2026-11-28 审查 P2：旧键 `context.lastEventId` 在不同会话间不可比（每条流
 *  的 event id 空间独立，"很旧但 id 大"会排到"刚用但 id 小"后面）。 */
const actorLastUsed = new Map<string, number>()
/**
 * **单条多路 SSE**（2026-11-30，ZCode "一条连接承载全部会话" 的宿主对偶）。
 *
 * 旧实现每会话一条 EventSource（后台 streaming 保流，上限 = actor 容量 12）：
 * Chromium 对同一源（HTTP/1.1）只开 **6 条连接**，第 7 条起永远停在
 * CONNECTING——用户看到的就是"开着几个后台会话后，新的/后台的会话老是断开、
 * 不更新"。现在全窗口只有这一条流（`/ag-ui/stream/all`），事件帧携带
 * `{thread, seq, event}`，按 thread 分发给对应 actor；断线由 EventSource
 * 自动带全局 Last-Event-ID 续放。
 *
 * 流本身是**模块级**（与 actorRegistry 同生命周期）：HMR 重挂载不会重复开流；
 * 单个会话的驱逐/删除不再关流（关掉就把别的会话也断了）。
 */
const muxState: { es: EventSource | null; cursor: number } = { es: null, cursor: 0 }

/** 关掉多路流（手动重连 / 卸载）；下次 reconcile 重开。 */
function closeMuxStream(): void {
  const es = muxState.es
  if (es) {
    es.close()
    muxState.es = null
  }
}
/** 已经做过"文件水合"的会话键（切换路径据此区分冷/热：热 = 投影消费过
 *  全部流事件，只需引擎切 live + SSE 续放；冷 = 走 peek/open/水合全链）。 */
const hydratedKeys = new Set<string>()

/** 取/建焦点 actor。`focusKey` = 当前焦点键（驱逐时永不选中它）。
 *
 * 驱逐（> ACTOR_CAP）：最久未用的**非焦点、非 streaming** actor——hermes
 * `evictable()` 同语义（busy/awaiting 的条目永不驱逐，后台 run 不因容量
 * 被杀投影）。被驱逐的会话再打开 = 走冷路径重水合（文件里有已落盘部分）。 */
function getOrCreateActor(key: string, focusKey: string): TurnActor {
  let actor = actorRegistry.get(key)
  if (!actor) {
    actor = createActor(turnMachine, { input: freshTurnContext() })
    actorRegistry.set(key, actor)
  }
  actorLastUsed.set(key, Date.now())
  // **必须无条件 start()**（xstate v5 的 start() 幂等：已在 Running 直接返回）。
  // 旧判据 getSnapshot().status !== "active" 是错的——未启动 actor 的公开
  // status 也是 "active"（内部 _processingStatus 才是 NotStarted），新建 actor
  // 永不 start → send() 被静默丢弃 → 投影恒空（2026-11-28 实锤：水合写入
  // 618 条、机器 assign 从未执行——"对话丢失/发送没反应"的最底层根因）。
  actor.start()
  if (actorRegistry.size > ACTOR_CAP) {
    const candidates = [...actorRegistry.entries()]
      .filter(
        ([k, a]) =>
          k !== focusKey && !a.getSnapshot().matches('streaming') && !isSessionBusy(k),
      )
      .sort((a, b) => (actorLastUsed.get(a[0]) ?? 0) - (actorLastUsed.get(b[0]) ?? 0))
    for (const [k, a] of candidates) {
      if (actorRegistry.size <= ACTOR_CAP) break
      a.stop()
      actorRegistry.delete(k)
      actorLastUsed.delete(k)
      hydratedKeys.delete(k)
      // 不关流：transport 是**多路**的（muxState 一条承载全部会话），关掉会
      // 把别的会话一起断掉。actor 没了，mux 的分发自然丢弃该 thread 的事件。
    }
  }
  return actor
}

/** 丢弃一个会话的 actor（会话删除/New Chat 重建哨兵时用）。 */
function dropActor(key: string): void {
  const actor = actorRegistry.get(key)
  if (actor) {
    actor.stop()
    actorRegistry.delete(key)
  }
  actorLastUsed.delete(key)
  hydratedKeys.delete(key)
  // 与驱逐同规：多路流不随单个 actor 关闭（关掉会断掉所有会话）。
}

/**
 * **accepted-input 宽限自愈**（ZCode `ACCEPTED_INPUT_PROJECTION_GRACE_MS = 2000`
 * 的宿主对偶，2026-11-30）：POST 已受理（引擎 200 + runId），但若 2s 内该会话
 * **没有任何权威反馈**（没有 RUN_STARTED → currentRunId、游标没推进、也没有
 * 可见错误），说明订阅通道半开/run 没起跑——做一次断档重水合（携水位重订阅，
 * resyncThread），再等 6s 仍无反馈就把「发了没反应」放进可见错误面（错误条，
 * 可重试）。**静默挂起是用户最痛的一类**：乐观消息已在投影里，用户会以为
 * 在跑（ZCode 的 acceptedInputSilent recovery 同因）。
 *
 * 只在 POST 成功路径武装；提交在飞期间重复 POST 由闸挡住，不会重复武装。
 */
const ACCEPTED_INPUT_GRACE_MS = 2_000
const ACCEPTED_INPUT_SILENT_MS = 8_000

function armAcceptedInputGrace(key: string): void {
  const actor = actorRegistry.get(key)
  if (!actor) return
  const before = actor.getSnapshot().context
  const cursorAtAccept = before.lastEventId
  const runAtAccept = before.currentRunId
  const eventAtAccept = sessionWork.getState().byKey[key]?.lastEventAt ?? 0
  window.setTimeout(() => {
    const ctx = actor.getSnapshot().context
    const advanced =
      (ctx.currentRunId !== null && ctx.currentRunId !== runAtAccept) ||
      ctx.lastEventId !== cursorAtAccept ||
      (sessionWork.getState().byKey[key]?.lastEventAt ?? 0) !== eventAtAccept
    if (advanced || ctx.error) return
    console.warn(`[agui] ${key} 提交已受理但 2s 无权威反馈——携水位重订阅自愈`)
    void resyncThread(key)
    window.setTimeout(() => {
      const after = actor.getSnapshot().context
      const recovered =
        (after.currentRunId !== null && after.currentRunId !== runAtAccept) ||
        after.lastEventId !== cursorAtAccept ||
        (sessionWork.getState().byKey[key]?.lastEventAt ?? 0) !== eventAtAccept ||
        after.error
      if (recovered) return
      // 仍无反馈：引擎可能在别的会话忙（run 串行排队）——那是正常等待，
      // 只在"没有别的会话在跑"时判失败（避免误报）。
      const anyBusy = Object.values(sessionWork.getState().byKey).some(
        (w) => w.actorStreaming || w.laneBusy,
      )
      if (anyBusy) {
        console.warn(`[agui] ${key} 提交后 8s 无反馈（其他会话在跑，按排队等待）`)
        return
      }
      errorBridge
        .getState()
        .setError('消息已发送，但引擎没有开始运行（连接可能半开）——可重试', true)
      console.error(`[agui] ${key} 提交后 8s 无任何反馈且无其他会话在跑——已转可见错误`)
    }, ACCEPTED_INPUT_SILENT_MS - ACCEPTED_INPUT_GRACE_MS)
  }, ACCEPTED_INPUT_GRACE_MS)
}

/** 正在断档重水合的会话键（同键并发去重；重水合本身是幂等快照）。 */
const resyncingKeys = new Set<string>()

/**
 * 该帧是否已被水合快照覆盖（断档重水合后的水位裁剪判定）。
 *
 * 只有「seq ≤ dedupeUntil 且 messageId 已在快照投影里」才丢——范围外的
 * 未来事件、无 messageId 的生命周期/工具帧都必须照常 reduce。
 */
export function shouldSkipReplayFrame(
  dedupe: { until: number; ids: Set<string> } | null | undefined,
  seq: number,
  messageId: string | undefined,
): boolean {
  return Boolean(
    dedupe && seq > 0 && seq <= dedupe.until && messageId && dedupe.ids.has(messageId),
  )
}

/**
 * 断档 → 重水合（ZCode `conversationProjectionStore` 规则 2："断档不猜、
 * 不缓存补偿；携水位重订阅，由服务端裁决"）。宿主没有服务端 projection，
 * 对偶 = 用引擎 live transcript 再做一次 snapshot（`pi_get_messages_page`），
 * 然后把流游标拨到快照后水位——此后只接衔接增量。
 */
async function resyncThread(key: string): Promise<void> {
  if (resyncingKeys.has(key)) return
  if (!key.startsWith('main:')) return
  const sessionId = key.slice('main:'.length)
  const actor = actorRegistry.get(key)
  if (!actor || !sessionId) return
  resyncingKeys.add(key)
  try {
    // 先取水位再水合：期间到达的事件（seq > 水位）会在水合后按序重放；
    // ≤ 水位的已在水合快照里（引擎 live transcript 是同一事实源）。
    const cursor = await invoke<number>('pi_stream_cursor', { thread: key })
    const ok = await hydrateTranscriptTail(actor, sessionId)
    if (ok) {
      // **水位裁剪**（2026-12-07）：水合耗时期间到达的缓冲帧（cursor 之后、
      // 快照读取之后）一部分也已经落在快照里；全量 reduce 会让气泡重复。
      // 取水合完成时的水位作 `dedupeUntil`，快照里已有的 messageId 由 mux
      // 用 SEEK_SKIP 只推游标；范围之外的事件照常 reduce。
      let cursorAfter = cursor
      try {
        cursorAfter = await invoke<number>('pi_stream_cursor', { thread: key })
      } catch (e) {
        console.error('[mux] 水合后水位获取失败（按水合前水位重放）', e)
      }
      const skipIds = actor.getSnapshot().context.messages.map((m) => m.id)
      actor.send({
        type: 'SEEK',
        id: Math.max(cursor, cursorAfter),
        // SEEK 只前移；重放范围从水合前水位起由 mux 缺口检查放行。
        // dedupeUntil 用后水位（≥ 前水位），范围内命中 skipIds 的丢弃。
        dedupeUntil: Math.max(cursor, cursorAfter),
        skipIds,
      })
      // SEEK 的 id 若被前移游标，重放只剩 after 之后的帧——before..after 之间
      // 的已落盘帧由 dedupe 覆盖；投影本身已由 HYDRATE 替换。
      // **在途快照修复**（2026-11-30）：文件水合只有已落盘消息，断档期间
      // 流式中的那条 assistant 消息不在文件里——引擎侧 `pi_stream_partial`
      // 给出它的当前完整内容（MessageUpdate.partial），按 entryId 重建
      // run 段行表，不必等 RUN_CONTENT 才补齐（ZCode「断档不猜」的
      // mid-run 对偶：向服务端要权威快照，不在客户端猜）。
      try {
        const snapshot = await invoke<{
          runId?: string
          entryId?: string
          message?: { content?: unknown }
        } | null>('pi_stream_partial', { thread: key })
        const entryId = snapshot?.entryId
        const blocks = snapshot?.message?.content
        if (typeof entryId === 'string' && Array.isArray(blocks)) {
          actor.send({ type: 'RUN_PARTIAL', entryId, blocks })
        }
      } catch (e) {
        console.error('[mux] 在途快照获取失败（本次断档等 RUN_CONTENT 校准）', e)
      }
      console.warn(`[mux] 断档重水合完成 thread=${key} cursor=${cursorAfter}`)
    }
  } catch (e) {
    console.error('[mux] 断档重水合失败', e)
  } finally {
    resyncingKeys.delete(key)
  }
}


export {
  ACTOR_CAP,
  actorLastUsed,
  actorRegistry,
  armAcceptedInputGrace,
  closeMuxStream,
  dropActor,
  freshTurnContext,
  getOrCreateActor,
  hydratedKeys,
  muxState,
  resyncThread,
}
export type { TurnActor }