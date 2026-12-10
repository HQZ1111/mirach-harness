/**
 * 主窗根。窗口分派（main.tsx 的 ?win= 参数）落点：
 *   - 默认 → 本文件 App（主窗壳：app/shell/）
 *   - ?win=quick → app/quick-entry/（骨架已建，待接）
 *   - ?win=hud   → app/hud/（骨架已建，待接）
 */

import { useEffect } from 'react'

import { AppPrefsBoot } from '@/app/app-prefs-boot'
import { EngineBridges } from '@/components/engine-bridges'
import { InstallOverlayMount } from '@/components/install-overlay-mount'
import { LaunchOverlay } from '@/components/launch-overlay'
import { DockviewShell } from '@/components/layout/dockview-shell'
import { TrayBridge } from '@/components/layout/tray-bridge'
import { ScreenshotBridge } from '@/components/assistant-ui/screenshot-bridge'
import { ToastHost } from '@/components/motion/toast-host'
import { reapStaleTerminals } from '@/components/panes/terminal/terminal-pty'
import { inTauri } from '@/lib/tauri-window'

export function App() {
  // 页面加载即回收本窗口上一代页面遗留的终端 PTY（reload / HMR 后旧页面
  // 已发不出 kill；不回收会一路占住会话登记——2026-11-18 用户报的
  // "上限 8 打不开"根因）。失败可见，不让 boot 静默带僵尸会话。
  useEffect(() => {
    if (!inTauri) return
    reapStaleTerminals().catch((err) => console.error('[terminal] 回收遗留会话失败:', err))
  }, [])

  return (
    <>
      {/* 应用级偏好守卫（F12 拦截 / 外链外部打开）：不渲染 UI，只装监听。 */}
      <AppPrefsBoot />
      {/* 引擎侧宿主桥（message_agent 投递 / 审批卡） */}
      <EngineBridges />
      {/* 系统托盘动作桥（托盘菜单「新建任务 / 打开工作区」→ 会话面） */}
      <TrayBridge />
      {/* Alt+A 截图热键 → 输入框附件 */}
      <ScreenshotBridge />
      {/* 全局 toast（host.notify / notifyError 的可见面，2026-11-18） */}
      <ToastHost />
      <DockviewShell />
      {/* 启动页（hermes GatewayConnectingOverlay 的宿主移植 + ReactBits
          ParticleText 字标）：冷启动全屏遮挡，引擎就绪后自退场；失败时
          留在原地给错误与「重试」。放在最后 = z-(--z-connecting) 压过壳。 */}
      <LaunchOverlay />
      {/* 应用内安装浮层（hermes desktop-install-overlay 逐字移植；常挂自隐藏）。
          首次启动的「本机 / 连接现有 Mirach」选择屏也在这里 —— 数据面是
          `lib/bootstrap-host.ts`（Rust `pi_bootstrap_*`，hermes
          first-run-setup-gate 的宿主对偶）；自造的启动连接页已删除
          （2026-11-29 用户："换成 hermes 流程"）。预览：?install=1 / progress / failed。 */}
      <InstallOverlayMount />
    </>
  )
}
