/**
 * @/store/haptics shim - the haptics mute flag.
 *
 * Upstream a per-device mute persisted through the backend settings. The host
 * stores it locally; the flag shape is what lib/haptics reads.
 */

import { atom } from 'nanostores'

export const $hapticsMuted = atom(false)

/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  setHapticsMuted,
  toggleHapticsMuted
} from '@/hermes-mirror/store/haptics'
