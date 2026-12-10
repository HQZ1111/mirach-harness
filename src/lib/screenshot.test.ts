import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => invoke(...args) }))

import { captureScreenshot, setScreenshotAttachHandler } from './screenshot'

describe('captureScreenshot', () => {
  const bus = new EventTarget()
  beforeEach(() => {
    vi.stubGlobal('window', bus)
    invoke.mockReset()
    setScreenshotAttachHandler(null as never)
  })

  it('routes the saved path to the registered composer handler', async () => {
    invoke.mockResolvedValue({ cancelled: false, path: 'C:/tmp/shot.png', dataUrl: 'data:image/png;base64,AA' })
    const attach = vi.fn()
    setScreenshotAttachHandler(attach)
    await captureScreenshot()
    expect(attach).toHaveBeenCalledWith('C:/tmp/shot.png', 'data:image/png;base64,AA')
  })

  it('stays silent on cancel', async () => {
    invoke.mockResolvedValue({ cancelled: true })
    const events: string[] = []
    bus.addEventListener('mirach:toast', (e) => { events.push(String((e as CustomEvent).detail.message)) })
    await captureScreenshot()
    expect(events).toEqual([])
  })

  it('tells the user the image is on the clipboard when no composer is mounted', async () => {
    invoke.mockResolvedValue({ cancelled: false, path: 'C:/tmp/shot.png' })
    const events: string[] = []
    bus.addEventListener('mirach:toast', (e) => { events.push(String((e as CustomEvent).detail.message)) })
    await captureScreenshot()
    expect(events).toEqual(['截图已复制到剪贴板'])
  })
})
