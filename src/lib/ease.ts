/**
 * beUI 动效常量（2026-10-14 令牌统一版）——**数据源 = tokens.css 的
 * 「beUI 动效令牌」段**（唯一源头：改数值只改 tokens.css，全部组件跟随）。
 *
 * 读取方式：模块顶层读一次 CSS 变量。**前提 = main.tsx 的样式 import 先于
 * app 图求值**（2026-10-16 实锤：此前 app 图在前，本模块全部静默回退内置值，
 * 改 tokens.css 不生效；已把样式 import 提至 app import 之前，勿再挪回）。
 * **导出形状不变**（`SPRING_PRESS` 等仍是值不是函数）——34 个 beUI 组件
 * 的 `transition={SPRING_PRESS}` 用法零改动。
 *
 * 回退值与 tokens.css 的 --beui-spring-* 定义一致（注释注明，勿单边改）：
 * 回退只在无 DOM 环境（node 测试/SSR）启用——浏览器里令牌缺失是缺陷，
 * 必须可见（console.error），见 readNum/readEase。
 */

const readNum = (name: string): number | null => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    if (!raw) {
      // 有 DOM 却取不到 = 缺陷（样式注入序错/令牌被删）——可见后回退
      // 内置值保运行（错误就是错误：调用方在控制台能看到）。
      console.error(
        `[ease] 令牌 ${name} 未定义——回退内置值（tokens.css 是否先于本模块求值？）`,
      )
      return null
    }
    const n = Number.parseFloat(raw)
    if (!Number.isFinite(n)) {
      console.error(`[ease] 令牌 ${name} 不是数值——回退内置值`, raw)
      return null
    }
    return n
  } catch {
    return null
  }
}

/** 读 spring 三数值拼 motion 形状；回退三元组与 tokens.css 注释同步。 */
const springOf = (
  key: string,
  fb: { stiffness: number; damping: number; mass: number },
): { type: 'spring'; stiffness: number; damping: number; mass: number } => ({
  type: 'spring',
  stiffness: readNum(`--beui-spring-${key}-s`) ?? fb.stiffness,
  damping: readNum(`--beui-spring-${key}-d`) ?? fb.damping,
  mass: readNum(`--beui-spring-${key}-m`) ?? fb.mass,
})

/** 读 duration+bounce 式 spring（visualDuration 语义：视觉到达目标的时间）。 */
const visualSpringOf = (
  key: string,
  fb: { dur: number; bounce: number },
): { type: 'spring'; visualDuration: number; bounce: number } => ({
  type: 'spring',
  visualDuration: readNum(`--beui-spring-${key}-dur`) ?? fb.dur,
  bounce: readNum(`--beui-spring-${key}-bounce`) ?? fb.bounce,
})

/** 读 duration+bounce 式 spring（duration 语义：物理弹簧时长）。 */
const durSpringOf = (
  key: string,
  fb: { dur: number; bounce: number },
): { type: 'spring'; duration: number; bounce: number } => ({
  type: 'spring',
  duration: readNum(`--beui-spring-${key}-dur`) ?? fb.dur,
  bounce: readNum(`--beui-spring-${key}-bounce`) ?? fb.bounce,
})

const readEase = (name: string, fb: readonly [number, number, number, number]) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return fb
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    const m = raw.match(/cubic-bezier\(([^)]+)\)/)
    if (!m) {
      // 同 readNum：有 DOM 却取不到/格式不对 = 缺陷，可见后回退
      console.error(`[ease] 令牌 ${name} 缺失或不是 cubic-bezier——回退内置值`, raw)
      return fb
    }
    const parts = m[1]!.split(',').map((x) => Number.parseFloat(x.trim()))
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
      console.error(`[ease] 令牌 ${name} 不是 cubic-bezier——回退内置值`, raw)
      return fb
    }
    return parts as unknown as readonly [number, number, number, number]
  } catch {
    return fb
  }
}

export const EASE_OUT = readEase('--beui-ease-out', [0.16, 1, 0.3, 1] as const)

/** CSS string form of EASE_OUT for inline style transitions.（令牌同源值） */
export const EASE_OUT_CSS = 'cubic-bezier(0.16, 1, 0.3, 1)'

/**
 * 滑动指示块（hover pill / 选中块）的位移曲线。
 *
 * `EASE_OUT_CSS` 是 expo（前 60ms 吃掉 80% 距离），40–50px 的列表行位移
 * 看起来接近瞬跳；这里用更平缓的 easeOutCubic + 260ms，用户才看得出
 * "从上一行滑过来"。2026-11-23 用户实报"没有滑动的效果了"。
 */
export const SLIDE_EASE_CSS = 'cubic-bezier(0.22, 0.61, 0.36, 1)'

/** Press feedback on buttons and other tappable surfaces. */
export const SPRING_PRESS = springOf('press', { stiffness: 500, damping: 30, mass: 0.6 })
/** Overlay panel entrances — modals and sheets summoned by pointer. */
export const SPRING_PANEL = springOf('panel', { stiffness: 420, damping: 40, mass: 0.5 })

/** Shared-layout glides — pills, indicators and panels morphing between positions. */
export const SPRING_LAYOUT = springOf('layout', { stiffness: 360, damping: 32, mass: 0.6 })


/** Toast 堆叠（layout/进出） */
export const SPRING_TOAST_STACK = springOf('toast', { stiffness: 420, damping: 34, mass: 0.75 })






