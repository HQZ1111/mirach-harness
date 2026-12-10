/** Alt+A 热键 → 截图（Rust 侧注册热键并 emit；这里只做前端投递）。 */
import { useEffect } from 'react'
import { listen } from '@tauri-apps/api/event'

import {
  SCREENSHOT_HOTKEY_ERROR_EVENT,
  SCREENSHOT_HOTKEY_EVENT,
  captureScreenshot,
  screenshotToast,
} from '@/lib/screenshot'

export function ScreenshotBridge() {
  useEffect(() => {
    const cleanups: Array<() => void> = []
    let disposed = false
    void listen(SCREENSHOT_HOTKEY_EVENT, () => {
      void captureScreenshot()
    }).then((unlisten) => {
      if (disposed) unlisten()
      else cleanups.push(unlisten)
    })
    void listen<string>(SCREENSHOT_HOTKEY_ERROR_EVENT, (event) => {
      screenshotToast({
        kind: 'error',
        title: '截图热键不可用',
        message: String(event.payload ?? ''),
      })
    }).then((unlisten) => {
      if (disposed) unlisten()
      else cleanups.push(unlisten)
    })
    return () => {
      disposed = true
      for (const cleanup of cleanups) cleanup()
    }
  }, [])
  return null
}
