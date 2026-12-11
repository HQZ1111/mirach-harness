/**
 * Floating-pane geometry — pure, so the clamping/anchoring rules are testable
 * without a DOM.
 *
 * A floating pane is NOT a track in the layout tree: it never takes width from
 * a zone. It's a fixed-position card the tree renders above itself. Its whole
 * contract is "stay a sane rect inside the viewport", which is this module.
 */

/** Corner a floating pane spawns from (and re-anchors to on reset). */
export type FloatingAnchor = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'

export interface FloatingRect {
  x: number
  y: number
  width: number
  height: number
}

export interface FloatingViewport {
  width: number
  height: number
  /** Chrome reserved at the top (the window's titlebar band) — panes never cover it. */
  top: number
}

/** Keep this much of the card on screen when clamping, so it stays grabbable. */
const MIN_VISIBLE = 48

/** Gap between a spawned pane and the viewport edge it anchors to. */
const FLOATING_MARGIN = 12

/** The one non-tiling placement — see renderer/floating-panes.tsx. */
export const FLOATING_PLACEMENT = 'floating'

export const clamp = (n: number, lo: number, hi: number): number => Math.min(Math.max(n, lo), hi)

/**
 * Clamp a rect into the viewport. Horizontal keeps `MIN_VISIBLE` px on screen
 * from either edge (a card can hang off the right, never vanish); vertical is
 * hard-bounded by the reserved chrome so the drag handle is always reachable.
 *
 * Both axes clamp `lo` before `hi`, so a card wider/taller than the viewport
 * pins to the top-left rather than inverting.
 */
function clampFloatingRect(rect: FloatingRect, viewport: FloatingViewport): FloatingRect {
  const maxX = Math.max(MIN_VISIBLE - rect.width, viewport.width - MIN_VISIBLE)
  const maxY = Math.max(viewport.top, viewport.height - MIN_VISIBLE)

  return {
    ...rect,
    x: clamp(rect.x, Math.min(MIN_VISIBLE - rect.width, maxX), maxX),
    y: clamp(rect.y, viewport.top, maxY)
  }
}
