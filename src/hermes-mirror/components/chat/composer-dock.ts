import { cn } from '@/lib/utils'

/**
 * The composer surface and the status/queue stack paint ONE shared
 * `--composer-fill` var. The state ladder (rest / scrolled) lives in styles.css
 * on `[data-slot='composer-root']`, so the layers can never disagree.
 */
export const composerFill = 'bg-(--composer-fill)'

const composerFillTransition = 'transition-[background-color] duration-150 ease-out'

/** Paint for the frequently repainting editable surface. Keep backdrop filters
 *  off this hot path so typing does not re-blur the transcript each frame. */
export const composerInputSurface = cn(composerFill, composerFillTransition)
// The `-z-10` paint layer behind the editable surface; hydrated and fallback composers share it.
export const composerInputBacking = cn(
  'pointer-events-none absolute inset-0 -z-10 rounded-[inherit]',
  composerInputSurface
)

/** The composer surface's hairline ring. Plugin composers (Bot Mode rooms) wear it too,
 *  so every input surface in the app reads as the same composer. */
export const composerSurfaceRing =
  'border border-[color-mix(in_srgb,var(--dt-composer-ring)_calc(18%*var(--composer-ring-strength)),var(--dt-input))]'
const composerDockEdge = (edge: 'bottom' | 'top') =>
  cn('border border-border/65', edge === 'top' ? 'rounded-t-2xl border-b-0' : 'rounded-b-2xl border-t-0')



