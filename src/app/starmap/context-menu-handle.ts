/**
 * Registered context-menu ownership for the Star Map canvas.
 *
 * The app-wide menu listens on window during capture, before React's canvas
 * handler. It asks this handle whether the click hit a node: hits belong to
 * the Star Map, while misses keep flowing to the shell fallback.
 */

export interface StarMapContextMenuHandle {
  openNodeMenuAt: (clientX: number, clientY: number) => boolean
}

const handles = new WeakMap<HTMLCanvasElement, StarMapContextMenuHandle>()

/** Register the handle for a Star Map canvas. Returns an idempotent remove. */
export function registerStarMapContextMenu(canvas: HTMLCanvasElement, handle: StarMapContextMenuHandle): () => void {
  handles.set(canvas, handle)

  return () => {
    if (handles.get(canvas) === handle) {
      handles.delete(canvas)
    }
  }
}
