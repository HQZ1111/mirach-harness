import { DesktopInstallOverlay } from '@/components/desktop-install-overlay'
import { ensureCapabilitiesWiring } from '@/components/panes/capabilities-pane'
import { hostLocale } from '@/components/panes/plugin-pane'
import { I18nProvider } from '@/hermes-mirror/i18n'
import { installInstallOverlayDevBridge } from '@/lib/install-overlay-dev'

/**
 * 应用内安装浮层挂载点（hermes `desktop-install-overlay` 的宿主对偶）。
 *
 * 浮层本身是 hermes 逐字移植：**常挂、自订阅、自隐藏**——`window.hermesDesktop`
 * 上没有 `onBootstrapEvent` 时它什么也不渲染（上游同样如此），所以正常运行时
 * 这行等于没有。
 *
 * 语言：浮层文案走上游 `useI18n()` 的 `t.install.*`，所以必须自己挂
 * `I18nProvider`（宿主其它镜像面同样是这个套路，见 `cron-pane.tsx`）：
 * 不挂 → provider 用 DEFAULT_LOCALE('en') → 中文界面里冒出英文浮层（实测）。
 * `ensureCapabilitiesWiring()` 先把桥装齐（provider 挂载后会自己去读
 * `getMachineProfile` / config，桥缺失就回落 en）。
 *
 * 预览（dev）：`?install=1` / `?install=progress` / `?install=failed`
 * 会在模块加载时装上假数据桥（`lib/install-overlay-dev.ts`），只跑假进度、
 * 不碰系统。真实数据面（Rust IPC）是下一步。
 */
ensureCapabilitiesWiring()
installInstallOverlayDevBridge()

export function InstallOverlayMount() {
  return (
    <I18nProvider initialLocale={hostLocale()}>
      <DesktopInstallOverlay />
    </I18nProvider>
  )
}
