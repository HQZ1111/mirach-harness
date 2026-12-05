import { atom } from 'nanostores'

import { readKey, storedBoolean } from '@/hermes-mirror/lib/storage'

// Desktop read-aloud is local; voice.auto_tts belongs to the messaging gateway.
const AUTO_SPEAK_KEY = 'hermes.desktop.autoSpeakReplies'
export const $autoSpeakReplies = atom<boolean>(storedBoolean(AUTO_SPEAK_KEY, false))
// Best-effort persistence must not give config refresh authority again.
let autoSpeakChosen = readKey(AUTO_SPEAK_KEY) !== null
// Follow the toggle in every open window. The preference sync announces another
// window's change with a `storage` event; without this, turning read-aloud off
// in one window left every other window still speaking.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === AUTO_SPEAK_KEY) {
      autoSpeakChosen = event.newValue !== null
      $autoSpeakReplies.set(storedBoolean(AUTO_SPEAK_KEY, false))
    }
  })
}
/** How the desktop matcher should treat `voice.stop_phrases` (#117801). */
export type VoiceStopPhraseConfig =
  { mode: 'default' } | { mode: 'custom'; phrases: readonly string[] } | { mode: 'disabled' }

// Full matcher config — kept in sync with `$voiceStopPhrase` so the spoken
// stop recognizer honours the same list the notice advertises.
export const $voiceStopPhraseConfig = atom<VoiceStopPhraseConfig>({ mode: 'default' })
// `voice.barge_in` — whether talking over the reply interrupts playback,
// mirroring `_arm_barge_listener_if_enabled` (tui_gateway/methods_voice.py):
// armed unless the key is explicitly false. Absent/malformed → enabled.
export const $bargeInEnabled = atom<boolean>(true)
// `voice.barge_in_threshold_multiplier` — barge-in sensitivity shared with the
// CLI/TUI full-duplex listener. `null` = unset/invalid, so the monitor keeps its
// built-in trigger levels (same as the backend's `float(v or 0)` → default).
export const $bargeInThresholdMultiplier = atom<number | null>(null)
// `voice.silence_duration` (seconds) — how long the user must stay quiet
// before the conversation loop treats the utterance as finished. Documented
// default 3.0 (hermes_cli/config_defaults.py), honoured by the CLI/TUI/gateway
// capture paths (cli_voice_mixin.py, tui_gateway/methods_voice.py) but
// previously hardcoded to 1.25 s in the desktop renderer's mic loop, so a
// mid-thought pause cut the turn off and `hermes config set` had no effect.
// Stored in ms because that is what the loop's timers consume.
//
// `/api/config` merges DEFAULT_CONFIG, so an untouched install reports the
// backend default (3.0) rather than omitting the key; only a value the user
// actually changed (≠ the /api/config/defaults payload) overrides the
// desktop's tuned default — reading it unconditionally would triple the hold
// for everyone who never touched the key.
const DESKTOP_SILENCE_MS_DEFAULT = 1_250
export const $voiceSilenceMs = atom<number>(DESKTOP_SILENCE_MS_DEFAULT)
// `voice.thinking_sound` — ambient bubble blips while the agent works during a
// voice conversation (default on, matching the backend default).
export const $thinkingSoundEnabled = atom<boolean>(true)

