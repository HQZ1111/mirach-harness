/**
 * 链式语音的宿主驱动（2026-12-02）：
 * `useVoiceConversation`（hermes chained 会话机，镜像真身——打断/回声抑制/
 * 转写清洗/VAD 都在里面）的宿主挂载点。
 *
 * 数据面接法：
 * - STT：`onTranscribeAudio` → blob → data URL → `pi_voice_chained_transcribe`
 *   （Rust → OpenAI transcriptions；key 不进前端）。
 * - TTS：镜像 `playSpeechText` / `startSpeechStream` 走
 *   `window.hermesDesktop.api`，宿主桥的 `/api/audio/speak` 已接到 Rust
 *   （`pi_voice_chained_speak`）；`/api/audio/voice-config` 报 relay，
 *   streaming TTS 自然回落到整段合成。
 * - 提交：`aui.thread.append`（与 voice-live 委托同一通道）。
 * - 回复驱动：每 tick 取末条 assistant 文本喂 `pendingResponse`。
 *
 * 设置面：`enabled` 由 `voiceChainedStore.active` 驱动（false→true 边沿 =
 * start，true→false = end，hook 内建语义）。
 */
import { useEffect } from 'react'
import { useAui, useAuiState } from '@assistant-ui/react'

import { useComposerScope } from '@/hermes-mirror/app/chat/composer/scope'
import { useVoiceConversation } from '@/hermes-mirror/app/chat/composer/hooks/use-voice-conversation'
import type { PendingVoiceResponse } from '@/hermes-mirror/app/chat/composer/hooks/voice-conversation-speech'
import { invoke } from '@tauri-apps/api/core'
import { MicIcon, MicOffIcon, PhoneOffIcon } from 'lucide-react'
import { useStore as useNanoStore } from '@nanostores/react'
import { atom, type WritableAtom } from 'nanostores'
import { useStore } from 'zustand'

import { voiceChainedStore } from './voice-chained-store'

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('音频读取失败'))
    reader.readAsDataURL(blob)
  })
}

/** 末条 assistant 的 text 部件（回复驱动源；pending = 仍在流）。 */
function pendingReply(messages: readonly any[]): PendingVoiceResponse | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i]
    if (m?.role !== 'assistant') continue
    const text = (m.parts ?? [])
      .filter((p: any) => p?.type === 'text' && typeof p.text === 'string')
      .map((p: any) => p.text as string)
      .join('')
    if (!text) return null
    return { id: m.id, pending: m.status?.type === 'running', text }
  }
  return null
}

/** 字幕条（active 时挂 composer 上方；相位来自镜像 hook 的状态机）。 */
const PHASE_LABEL: Record<string, string> = {
  listening: '聆听中',
  transcribing: '转写中',
  thinking: '思考中',
  speaking: '正在说话',
  idle: '空闲',
}

let toggleMuteImpl: (() => void) | null = null
let levelImpl: WritableAtom<number> | null = null
const SILENT_LEVEL = atom(0)

export function toggleChainedMute(): void {
  toggleMuteImpl?.()
}

export function VoiceChainedPanel() {
  const active = useStore(voiceChainedStore, (s) => s.active)
  const status = useStore(voiceChainedStore, (s) => s.status)
  const muted = useStore(voiceChainedStore, (s) => s.muted)
  const error = useStore(voiceChainedStore, (s) => s.error)
  const level = useNanoStore(levelImpl ?? SILENT_LEVEL)
  if (!active) return null
  return (
    <div
      className="border-border/70 flex w-full items-center gap-2 rounded-md border bg-background/95 px-2.5 py-1.5"
      data-slot="voice-chained-panel"
    >
      <span
        aria-hidden
        className={status === 'speaking' ? 'size-1.5 rounded-full bg-emerald-500' : 'bg-muted-foreground/50 size-1.5 rounded-full'}
      />
      <span className="text-muted-foreground text-[0.625rem]">
        {error ?? PHASE_LABEL[status] ?? status}
      </span>
      {status === 'listening' ? (
        <span
          aria-hidden
          className="bg-foreground/10 h-1 w-16 overflow-hidden rounded-full"
          data-slot="voice-chained-level"
        >
          <span
            className="block h-full rounded-full bg-emerald-500 transition-[width] duration-75"
            style={{ width: `${Math.round(Math.max(0, Math.min(1, level)) * 100)}%` }}
          />
        </span>
      ) : null}
      <span className="flex-1" />
      <button
        aria-label={muted ? '解除静音' : '静音'}
        className="text-muted-foreground hover:text-foreground flex size-5 items-center justify-center rounded-[4px]"
        onClick={() => toggleChainedMute()}
        type="button"
      >
        {muted ? <MicOffIcon className="size-3.5" /> : <MicIcon className="size-3.5" />}
      </button>
      <button
        aria-label="结束链式语音"
        className="flex size-5 items-center justify-center rounded-[4px] text-rose-600"
        onClick={() => voiceChainedStore.getState().setActive(false)}
        type="button"
      >
        <PhoneOffIcon className="size-3.5" />
      </button>
    </div>
  )
}

export function VoiceChainedConversation() {
  const aui = useAui()
  const active = useStore(voiceChainedStore, (s) => s.active)
  const busy = useAuiState((s) => s.thread.isRunning)
  // 宿主没有独立的 scope 层：默认 MAIN_COMPOSER_SCOPE（active 会话/环境由
  // resolveOwnerNow 的 ambient 读法处理）。
  useComposerScope()

  const conversation = useVoiceConversation({
    busy,
    enabled: active,
    onFatalError: () => voiceChainedStore.getState().setActive(false),
    onInterrupt: () => aui.thread.cancelRun(),
    onStopWord: () => voiceChainedStore.getState().setActive(false),
    onSubmit: async (text) => {
      await aui.thread.append({ role: 'user', content: [{ type: 'text', text }] })
    },
    onTranscribeAudio: async (audio) => {
      const dataUrl = await blobToDataUrl(audio)
      const result = await invoke<{ transcript: string }>('pi_voice_chained_transcribe', {
        dataUrl,
      })
      return result.transcript
    },
    pendingResponse: () => pendingReply(aui.thread.getState().messages),
    // hermes 的 consume 清的是它 store 里的待播槽；这里末条消息即槽，无操作。
    consumePendingResponse: () => {},
  })

  // 状态镜像给字幕条（相位/静音）；错误同样转到 store（红显走字幕条）。
  toggleMuteImpl = conversation.toggleMute
  levelImpl = conversation.levelStore
  const status = conversation.status
  useEffect(() => {
    voiceChainedStore.getState().setStatus(status)
  }, [status])
  useEffect(() => {
    voiceChainedStore.getState().setMuted(conversation.muted)
  }, [conversation.muted])
  useEffect(() => {
    if (active) voiceChainedStore.getState().setError(null)
  }, [active])

  return null
}
