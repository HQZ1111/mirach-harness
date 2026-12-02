/**
 * 链式语音（chained）的宿主开关/状态小 store（2026-12-02）。
 *
 * hermes 把 chained 会话做进 ChatBar 的 use-composer-voice；宿主 composer 是
 * 另一套组件，改为：入口钮只翻本 store 的 `active`，常驻驱动
 * `voice-chained-conversation.tsx` 据此启用镜像 `useVoiceConversation`
 * （enabled 的 false→true 边沿即 start，true→false 即 end），字幕条读
 * `status/error`。与 voice-live-store 分开，两个引擎互不覆盖状态。
 */
import { createStore } from 'zustand'

import type { ConversationStatus } from '@/hermes-mirror/app/chat/composer/hooks/use-voice-conversation'

interface ChainedVoiceState {
  active: boolean
  error: null | string
  /** 镜像 hook 的相位（idle/listening/transcribing/thinking/speaking）。 */
  status: ConversationStatus
  muted: boolean
  setActive: (active: boolean) => void
  setError: (error: null | string) => void
  setStatus: (status: ConversationStatus) => void
  setMuted: (muted: boolean) => void
}

export const voiceChainedStore = createStore<ChainedVoiceState>((set) => ({
  active: false,
  error: null,
  status: 'idle',
  muted: false,
  setActive: (active) => set({ active }),
  setError: (error) => set({ error }),
  setStatus: (status) => set({ status }),
  setMuted: (muted) => set({ muted }),
}))

// dev 实机验证口（CDP 直接翻开关；页面里再 import 会拿到另一个实例）。
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as { __voiceChained?: typeof voiceChainedStore }).__voiceChained =
    voiceChainedStore
}
