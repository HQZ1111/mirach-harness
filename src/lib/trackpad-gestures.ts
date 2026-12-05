/**
 * 触控板手势（hermes `lib/trackpad-gestures.ts`）。
 *
 * 上游识别 pinch / 双指横扫 / smart zoom。宿主保留同形 API，事件源用
 * wheel + ctrlKey（浏览器把 pinch 报成 ctrl+wheel）。
 *
 * 2026-11-16：补齐上游的 `isSmartZoomWheel` / `isPinchZoomWheel` /
 * `createDoubleTapDetector`。hermes-mirror 的 `use-zoom-pan` 直接 import 它们；
 * 缺失会让 vite pre-transform 500，整页白屏。
 */
export type TrackpadGesture = 'pinch-in' | 'pinch-out' | 'swipe-left' | 'swipe-right'

export interface WheelLike {
  ctrlKey: boolean
  deltaX: number
  deltaY: number
}

/** macOS "smart zoom"（双指双击）：ctrl+wheel 且 delta 全 0。 */
export function isSmartZoomWheel(event: WheelLike): boolean {
  return event.ctrlKey && event.deltaX === 0 && event.deltaY === 0
}



