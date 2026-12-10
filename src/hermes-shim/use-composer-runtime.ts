/**
 * 0.14 的 `useComposerRuntime()` 对偶：0.15 里 composer runtime 由
 * `useAui().composer` 给出（同一对象：getState/subscribe/setText）。
 */
import { useAui } from '@assistant-ui/react'

export function useComposerRuntime() {
  const aui = useAui() as any

  return {
    getState: () => aui.composer.getState(),
    subscribe: (listener: () => void) => aui.subscribe(listener),
  }
}
