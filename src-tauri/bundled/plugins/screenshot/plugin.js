/**
 * 截图（随包模板，设置 ▸ 技能与工具 ▸ 插件里安装后生效）。
 *
 * 宿主门（SDK `host.screenshot`）：available / subscribeHotkey /
 * captureToComposer。覆盖层、标注、剪贴板都由宿主随包的 sniplite 负责；
 * 本插件只把 Alt+A 接到「截图并附加到输入框」，卸载即注销热键。
 */
import { host } from '@hermes/plugin-sdk'

export default {
  id: 'screenshot',
  name: '截图',
  description: 'Alt+A 框选/标注截图，确认后直接附加到输入框（随包 sniplite）',
  defaultEnabled: true,
  async register(ctx) {
    if (!(await host.screenshot.available())) {
      throw new Error('随包 sniplite 缺失（旧安装包需重新安装）')
    }
    const dispose = await host.screenshot.subscribeHotkey(() => {
      void host.screenshot.captureToComposer()
    })
    ctx.onDispose(() => {
      void dispose()
    })
  },
}
