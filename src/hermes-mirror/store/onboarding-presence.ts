import { atom, computed } from 'nanostores'

import { setModeContext } from '@/hermes-mirror/store/interface-mode'

type OnboardingSurface = 'intro' | 'onboarding'

const EMPTY: ReadonlySet<OnboardingSurface> = new Set()

export const $onboardingSurfaces = atom<ReadonlySet<OnboardingSurface>>(EMPTY)

/**
 * First-run onboarding's due check has answered (or the person went on without it, or it does not
 * apply in this window). Until it has, every "not during setup" surface waits: onboarding may still open.
 */
export const $onboardingDecided = atom(false)



/** Nothing first-run owns the screen: the due check answered and no onboarding surface is open. */
export const $onboardingSurfaceClear = computed(
  [$onboardingDecided, $onboardingSurfaces],
  (decided, surfaces) => decided && surfaces.size === 0
)

/** A first-run surface is open, or may still open. */
export function onboardingSurfaceActive(): boolean {
  return !$onboardingSurfaceClear.get()
}

/** A first-run surface is open now; an undecided due check does not count. */
export function onboardingSurfaceOpen(): boolean {
  return $onboardingSurfaces.get().size > 0
}

/** Run once nothing first-run owns the screen (now, when it already doesn't). */
export function afterOnboardingSurfaceClear(run: () => void): void {
  if ($onboardingSurfaceClear.get()) {
    run()

    return
  }

  const stop = $onboardingSurfaceClear.listen(clear => {
    if (clear) {
      stop()
      run()
    }
  })
}

// Simple mode keeps the status bar up while onboarding is open: account and download progress live there.
$onboardingSurfaces.subscribe(surfaces => setModeContext({ onboardingOpen: surfaces.size > 0 }))
