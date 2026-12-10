import { useAui } from '@assistant-ui/react'

/**
 * 0.14 的 `useThreadRuntime()` / `useMessageRuntime()` 对偶。0.15 里运行
 * 对象挂在 `useAui()` 上（thread/message 作用域）；镜像组件只用到
 * getState/subscribe 等成员，返回宽松类型即可。
 */
export function useThreadRuntime(): any {
  return (useAui() as any).thread
}

export function useMessageRuntime(): any {
  const aui = useAui() as any

  if (aui.message) {
    return aui.message
  }

  // 少数挂载点只有 thread 作用域：按当前消息下标派生。
  const index = aui.messageIndex ?? 0

  return aui.thread?.message?.({ index })
}
