import { DesktopInstallOverlay } from '@/components/desktop-install-overlay'
import { ensureCapabilitiesWiring } from '@/components/panes/capabilities-pane'
import { hostLocale } from '@/components/panes/plugin-pane'
import { getConfigDisplayLanguage, I18nProvider } from '@/hermes-mirror/i18n'
import type { I18nConfigClient } from '@/hermes-mirror/i18n'
import { installInstallOverlayDevBridge } from '@/lib/install-overlay-dev'
import { setLocalePref } from '@/lib/ui-prefs'

/**
 * 应用内安装浮层挂载点（hermes `desktop-install-overlay` 的宿主对偶）。
 *
 * 浮层本身是 hermes 逐字移植：**常挂、自订阅、自隐藏**——`window.hermesDesktop`
 * 上没有 `onBootstrapEvent` 时它什么也不渲染（上游同样如此），所以正常运行时
 * 这行等于没有。
 *
 * 语言：浮层文案走上游 `useI18n()` 的 `t.install.*`，所以必须自己挂
 * `I18nProvider`（宿主其它镜像面同样是这个套路，见 `cron-pane.tsx`）。
 * **别用上游的 defaultConfigClient**：它在配置读取失败时把 locale 拍回
 * DEFAULT_LOCALE('en')（浏览器预览/后端起不来时全英文）；宿主这里直接给一个
 * 只表达宿主偏好的 client —— `display.language` = `mirach:locale`
 * （与 `hermes-shim/hermes.ts::hostDisplayLanguage` 同一映射），写回则落
 * `setLocalePref`。这样浮层语言与宿主设置页「常规 → 语言」永远一致。
 *
 * 预览（dev）：`?install=1` / `?install=progress` / `?install=failed`
 * 会在模块加载时装上假数据桥（`lib/install-overlay-dev.ts`），只跑假进度、
 * 不碰系统。真实数据面（Rust IPC）是下一步。
 */
ensureCapabilitiesWiring()
installInstallOverlayDevBridge()

const hostI18nConfigClient: I18nConfigClient = {
  getConfig: async () => ({ display: { language: hostLocale() } }),
  saveConfig: async config => {
    const language = getConfigDisplayLanguage(config)
    if (language === 'zh' || language === 'en') {
      setLocalePref(language === 'zh' ? 'zh-CN' : 'en')
    }
    return { ok: true }
  }
}

export function InstallOverlayMount() {
  return (
    <I18nProvider configClient={hostI18nConfigClient} initialLocale={hostLocale()}>
      <DesktopInstallOverlay />
    </I18nProvider>
  )
}

