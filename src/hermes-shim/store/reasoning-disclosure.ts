import { atom } from 'nanostores'

import { persistBoolean, storedBoolean } from '@/hermes-mirror/lib/storage'
import { modeBound } from '@/hermes-shim/store/interface-mode'
import type { HermesConfig } from '@/hermes-mirror/types/hermes'

const REASONING_COLLAPSED_BY_DEFAULT_STORAGE_KEY = 'hermes.desktop.reasoning.collapsedByDefault'

/** Desktop-local presentation preference; shared backend config must not be changed by a single window.
 *  Simple mode rests reasoning collapsed without touching this preference. */
const $reasoningCollapsedByDefaultPref = atom(storedBoolean(REASONING_COLLAPSED_BY_DEFAULT_STORAGE_KEY, false))

$reasoningCollapsedByDefaultPref.subscribe(value => persistBoolean(REASONING_COLLAPSED_BY_DEFAULT_STORAGE_KEY, value))



/** The `display.show_reasoning` a local surface uses: a local session's `/reasoning show|hide` saves the
 *  per-platform `display.platforms.cli` key (the gateway's key for local sessions), which wins over the
 *  global one, as the gateway and the other local clients resolve it. */
export function localShowReasoning(display: HermesConfig['display']): boolean | string | undefined {
  return display?.platforms?.cli?.show_reasoning ?? display?.show_reasoning
}

/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  setReasoningCollapsedByDefault,
  setShowReasoningFromConfig
} from '@/hermes-mirror/store/reasoning-disclosure'
