/**
 * Library 页的宿主桥（2026-12-09）。
 *
 * 上游 Library 的「打开来源会话」走 `openSessionFromPicker` → 镜像
 * `$sessionResumeRequest`；宿主没有她的路由/runtime 接线，所以这里订阅
 * 请求并落到宿主的 `openStoredSessionBridge`（按存储 id 打开，未进目录也
 * 能按 pi_list_sessions 兜路）。安装前先切回聊天视图，否则会话在隐藏的
 * main-view-slot 里打开（用户"点了没反应"）。
 */
import { mainViewStore } from '@/components/panes/main-view-store'
import { openStoredSessionBridge } from '@/components/panes/session-manage/session-tab-bridge'
import { $sessionResumeRequest } from '@/hermes-mirror/store/session'

export function installLibraryHostBridge(): () => void {
  return $sessionResumeRequest.subscribe((request) => {
    const id = request?.sessionId
    if (!id) return
    mainViewStore.getState().showChat()
    openStoredSessionBridge(id)
  })
}
