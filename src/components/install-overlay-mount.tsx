import { DesktopInstallOverlay } from '@/components/desktop-install-overlay'
import { ensureCapabilitiesWiring } from '@/components/panes/capabilities-pane'
import { hostLocale } from '@/components/panes/plugin-pane'
import { getConfigDisplayLanguage, I18nProvider } from '@/hermes-mirror/i18n'
import type { I18nConfigClient } from '@/hermes-mirror/i18n'
import { installBootstrapHostBridge } from '@/lib/bootstrap-host'
import { installInstallOverlayDevBridge } from '@/lib/install-overlay-dev'
import { setLocalePref } from '@/lib/ui-prefs'

/**
 * 应用内安装浮层挂载点（hermes `desktop-install-overlay` 的宿主对偶）。
 *
 * 浮层本身是 hermes 逐字移植：**常挂、自订阅、自隐藏**。数据面：
 *   - 正常启动 → `lib/bootstrap-host.ts` 装真实桥（Rust `pi_bootstrap_*`）：
 *     本机还没记录过启动选择时显示 setup-choice 屏（本机 bundled / 连接现有
 *     Mirach），选完写 `<agent_dir>/bootstrap.json`；
 *   - dev 预览 → `?install=1|progress|failed` 装假桥，只跑假进度、不碰系统。
 *
 * 语言：浮层文案走上游 `useI18n()` 的 `t.install.*`，所以必须自己挂
 * `I18nProvider`（宿主其它镜像面同样是这个套路，见 `cron-pane.tsx`）。
 * **别用上游的 defaultConfigClient**：它在配置读取失败时把 locale 拍回
 * DEFAULT_LOCALE('en')（浏览器预览/后端起不来时全英文）；宿主这里直接给一个
 * 只表达宿主偏好的 client —— `display.language` = `mirach:locale`
 * （与 `hermes-shim/hermes.ts::hostDisplayLanguage` 同一映射），写回则落
 * `setLocalePref`。这样浮层语言与宿主设置页「常规 → 语言」永远一致。
 */
ensureCapabilitiesWiring()
// 预览优先：`?install=` 装假桥；否则装真实数据面（Rust `pi_bootstrap_*`）。
// 顺序不能反——真实桥不覆盖已有成员，先装它预览就失效了。
if (!installInstallOverlayDevBridge()) {
  installBootstrapHostBridge()
}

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

