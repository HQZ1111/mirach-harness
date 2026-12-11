/**
 * 代码预览纯函数：扩展名 → Shiki 语言映射 + 高亮预算判定。
 * 映射表与解析逻辑逐值照抄 hermes（apps/desktop/src/lib/markdown-code.ts 的
 * SHIKI_LANGUAGE_BY_EXTENSION / shikiLanguageForFilename）——未知扩展名返回
 * ''（调用方回退纯文本渲染，不猜语言）。
 */

import { shikiLanguageForFilename } from '@/components/shiki/markdown-code'

export { shikiLanguageForFilename }

/** 该文件是否走代码渲染（扩展名在映射表内）。 */
export function isCodePreviewFile(path: string | undefined): boolean {
  return shikiLanguageForFilename(path) !== ''
}

// ── 高亮预算（hermes 同款诚实降级，非兜底：降级本身对用户可见）──
// 超过任一阈值不做语法高亮（全量 tokenize 大文件会卡），回退纯文本分块。
// 字节阈值对应 hermes preview 的 TEXT_PREVIEW_MAX_BYTES（512KB），
// 行数阈值对应 hermes 聊天代码块的 MAX_HIGHLIGHT_LINES（3k 行）。
export const CODE_BUDGET_MAX_BYTES = 512 * 1024
export const CODE_BUDGET_MAX_LINES = 3_000

/** 文本超出高亮预算：UTF-8 字节 > 512KB 或行数 > 3000。 */
export function exceedsHighlightBudget(text: string): boolean {
  if (new TextEncoder().encode(text).byteLength > CODE_BUDGET_MAX_BYTES) {
    return true
  }

  let lines = 1
  let idx = text.indexOf('\n')

  while (idx !== -1) {
    if ((lines += 1) > CODE_BUDGET_MAX_LINES) {
      return true
    }

    idx = text.indexOf('\n', idx + 1)
  }

  return false
}
