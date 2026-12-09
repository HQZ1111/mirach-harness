import { Button } from '@/hermes-mirror/components/ui/button'
import { Tip, TipKeybindLabel } from '@/hermes-mirror/components/ui/tooltip'
import { useI18n } from '@/hermes-mirror/i18n'
import { iconSize, Loader2, Mic, Square } from '@/hermes-shim/lib/icons'
import { cn } from '@/hermes-mirror/lib/utils'
import { recordAction } from '@/hermes-mirror/store/desktop-metrics'

import { ACTIVE_ICON_BTN, GHOST_ICON_BTN } from '../control-classes'
import type { VoiceStatus } from '../types'

import { PORTAL_TIP_DELAY } from './tip'

interface PortalMicButtonProps {
  disabled: boolean
  onDictate: () => void
  status: VoiceStatus
}

/** One click starts (or stops) dictation. No menu, no checkbox — the split `▾` beside it carries
 *  the voice OPTIONS; this button is the action. */
export function PortalMicButton({ disabled, onDictate, status }: PortalMicButtonProps) {
  const { t } = useI18n()
  const c = t.composer
  const recording = status === 'recording'
  const busy = status === 'transcribing'
  const label = recording ? c.stopDictation : busy ? c.transcribingDictation : c.dictate

  return (
    <Tip
      delayDuration={PORTAL_TIP_DELAY}
      hoverable
      label={<TipKeybindLabel actionId="composer.dictate" text={label} />}
      placement="control"
    >
      <Button
        aria-label={label}
        aria-pressed={recording}
        className={cn(GHOST_ICON_BTN, 'portal-composer-mic', recording && ACTIVE_ICON_BTN)}
        disabled={disabled || busy}
        onClick={() => {
          recordAction('composer.dictate', 'click')
          onDictate()
        }}
        size="icon"
        type="button"
        variant="ghost"
      >
        {recording ? (
          <Square className={cn('fill-current', iconSize.xs)} />
        ) : busy ? (
          <Loader2 className={cn('animate-spin', iconSize.sm)} />
        ) : (
          <Mic className={iconSize.sm} />
        )}
      </Button>
    </Tip>
  )
}
