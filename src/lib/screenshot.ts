/**
 * 截图（Alt+A / 加号菜单）：Rust `pi_screenshot_capture` 弹 sniplite 框选，
 * 成功后把 PNG 当普通附件塞进当前输入框；输入框没挂载时图片已在剪贴板
 * （sniplite `--clip`），给一条提示即可。
 */
import { invoke } from '@tauri-apps/api/core'

export interface ScreenshotResult {
  cancelled: boolean
  path?: string | null
  dataUrl?: string | null
}

export const SCREENSHOT_HOTKEY_EVENT = 'mirach:screenshot-hotkey'
export const SCREENSHOT_HOTKEY_ERROR_EVENT = 'mirach:screenshot-hotkey-error'

type AttachHandler = (path: string, dataUrl?: string) => Promise<void> | void

let attachHandler: AttachHandler | null = null

/** 输入框挂载期间登记附件落点；返回注销函数。 */
export function setScreenshotAttachHandler(handler: AttachHandler): () => void {
  attachHandler = handler
  return () => {
    if (attachHandler === handler) attachHandler = null
  }
}

export function screenshotToast(detail: {
  kind?: 'error' | 'info' | 'success'
  title?: string
  message: string
}): void {
  window.dispatchEvent(new CustomEvent('mirach:toast', { detail }))
}

/** 弹框选并投递结果；Esc 取消静默。 */
export async function captureScreenshot(): Promise<void> {
  let result: ScreenshotResult
  try {
    result = await invoke<ScreenshotResult>('pi_screenshot_capture')
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)
    if (text.includes('截图进行中')) return
    screenshotToast({ kind: 'error', title: '截图失败', message: text })
    return
  }
  if (result.cancelled || !result.path) return
  if (!attachHandler) {
    screenshotToast({ kind: 'info', message: '截图已复制到剪贴板' })
    return
  }
  try {
    await attachHandler(result.path, result.dataUrl ?? undefined)
  } catch (error) {
    screenshotToast({
      kind: 'error',
      title: '截图已保存，但附加到输入框失败',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
