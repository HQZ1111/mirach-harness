/*
 * 安装器固定白底（light）。
 *
 * 用户口径（2026-11-29）："要中文的，白色，文字用令牌里的" —— 安装器不再跟随
 * 系统深色模式；无论 OS 是深色还是浅色，都只渲染 light 调色板（白底 + 令牌
 * 文字色）。原先这里是 hermes 的 OS follower（Tauri window theme +
 * prefers-color-scheme），在深色系统上会把四屏染成深蓝。
 *
 * 只做一件事：确保 <html> 不带 .dark 且 color-scheme: light。颜色全部来自
 * styles.css 的 :root 令牌（--background / --foreground / --midground /
 * --muted-foreground …），这里不写任何具体色值。
 */
export function watchTheme(): void {
  const root = document.documentElement
  root.classList.remove('dark')
  root.style.colorScheme = 'light'
}
