/**
 * 网关连接（宿主页，2026-11-29 二轮：去掉宿主专属块，只留 hermes 原版）。
 *
 * 用户实拍对比 hermes 后："hermes 的设置网关页也不一样，我们比它多了很多的
 * 东西，也没做岛屿卡片的样式。" 因此本页现在**只有** hermes
 * `apps/desktop/src/app/settings/gateway-settings.tsx` 的移植页 + 连接注册表：
 *   · 连接模式卡（本机 / 远程 / SSH）/ 远程表单 / SSH 表单 / 保存与测试 /
 *     诊断行 —— 镜像页 `hermes-mirror/app/settings/gateway-settings.tsx`；
 *   · 连接注册表 —— 上游 embedded 视图会隐藏它，但宿主没有独立的「设备」
 *     子页，注册表是远端/SSH 连接的唯一管理面，补在同一页。
 *
 * 宿主专属块已迁走（不是删）：
 *   · 「AG-UI 端点」+「启动与连接」→ 设置 →「引擎」（engine-settings.tsx）；
 *   · 「引擎网络」（settings.json 的 HTTP / 终端执行键）→ 同一「引擎」页，
 *     由 settings-overlay 渲染（与安全页共享 settings 文档状态）。
 *
 * 岛屿卡片：整页内容包进 `.set-section`（设置壳的 window 变体给每个
 * `.set-section` 一张白卡：--surface + 1px 描边 + --radius-panel-lg + 16px
 * 内距）。移植页的 flow 形态不再自带 20px 内距（见 mirror primitives）。
 */

import { ensureCapabilitiesWiring } from '@/components/panes/capabilities-pane'
import { hostLocale } from '@/components/panes/plugin-pane'
import { ConnectionsRegistrySection } from '@/hermes-mirror/app/settings/connections-registry'
import { GatewaySettings as PortedGatewaySettings } from '@/hermes-mirror/app/settings/gateway-settings'
import { I18nProvider } from '@/hermes-mirror/i18n'

// 镜像移植页依赖宿主桥（`window.hermesDesktop.*`）与连接注册表 store——先把桥
// 装齐（幂等；与 cron-pane 同一套 ensureCapabilitiesWiring）。
ensureCapabilitiesWiring()

/** 子页（hermes `gateway` 的 subpage）：主网关 = 连接表单，已保存的连接 =
 *  注册表恢复页。两页分开后与上游同构；注册表不再和表单同屏堆叠。 */
export type GatewaySettingsView = 'connection' | 'devices'

export function GatewaySettings({ view = 'connection' }: { view?: GatewaySettingsView }) {
  return (
    <I18nProvider initialLocale={hostLocale()}>
      {view === 'devices' ? (
        /* hermes 子页 'devices'：只渲染注册表（recovery 页） */
        <section className="set-section" id="gateway-connections-registry">
          <ConnectionsRegistrySection />
        </section>
      ) : (
        /* 岛卡：hermes 网关连接页本体（模式卡 / 远程 / SSH / 保存测试）。
           I18nProvider = 镜像页 useI18n 的上下文；initialLocale 跟随宿主语言。
           **embedded + subpage**：宿主的容器是设置页的流式滚动列（没有定高
           父级），h-full 形态会塌成 35px 内滚动（2026-11-29 用户报"两个页面
           叠加"）。外层 `.set-section` 提供岛屿卡片；subpage 让镜像页隐藏
           自带标题/注册表（标题由设置右栏 inset 头显示）。 */
        <section className="set-section" id="gateway-connection-page">
          <PortedGatewaySettings embedded subpage="connection" />
        </section>
      )}
    </I18nProvider>
  )
}
