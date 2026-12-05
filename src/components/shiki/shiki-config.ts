// ── 聊天代码块 shiki 常量（syntax-highlighter.tsx 与 lazy shiki-block.tsx 共用）
// ─────────────────────────────────────────────────────────────────────────────
// 本文件刻意零依赖（无 React、无 react-shiki）：lazy 块要引用这些常量，但
// 入口图（markdown-text → syntax-highlighter）绝不能被拖进 react-shiki 的
// 多 MB bundle——只有 shiki-block.tsx 一个文件允许静态 import react-shiki。

/**
 * 主题 = hermes 同款（chat/shiki-config.ts 逐值）：
 * - 亮色 github-light-default / 暗色 github-dark-dimmed（GitHub 低对比暗色，
 *   高饱和 token 在小字号下刺眼）；
 * - 输出走 defaultColor:'light-dark()'，配色跟随文档 color-scheme——
 *   本应用 :root 是 color-scheme: light，即亮色盘生效，未来翻暗色免改代码。
 */
export const SHIKI_THEMES = {
  light: 'github-light-default',
  dark: 'github-dark-dimmed',
} as const
// 高亮预算（hermes 同款四件套之三）：超出即放弃 tokenize，按纯文本分块渲染。
export const MAX_HIGHLIGHT_CHARS = 150_000
export const MAX_HIGHLIGHT_LINES = 3_000
// 超预算块的分块行数；块间 content-visibility:auto 让视口外的块跳过渲染。
export const CHUNK_LINES = 200
// 纯文本块的估算行高（px），供 contain-intrinsic-size 占位，滚动条不跳。
export const EST_LINE_PX = 16
// 复制按钮 copied 态的停留时长（任务定稿 1.5s）。
export const CODE_COPIED_DURATION_MS = 1_500
