/**
 * 启动页（hermes `GatewayConnectingOverlay` 的宿主移植，2026-11-25；UI 用
 * ReactBits ParticleText 渲染 MIRACH 字标——用户指定）。
 *
 * 全链路语义：
 *   · 冷启动全屏实色遮罩，盖住整个壳（玻璃/透明模式也不透桌面）；
 *   · 连接中：品牌 logo + 粒子 MIRACH 字标 + 状态行；
 *   · 就绪：做**品牌接力**——启动页的 logo 与文字缩小并移动到左栏
 *     `.rail-logo-mark` / `.rail-logo-word` 的真实位置（FLIP：
 *     translate + scale，680ms），同时主壳内容从四面八方落位
 *     （每栏按位置取方向矢量，逐栏 60ms 递进）；接力完成即卸载遮罩，
 *     真实品牌在原位出现（几何一致，无跳变）。
 *   · 失败：遮罩保留，显示 IPC 原文错误 + 「重试」。
 *   · `prefers-reduced-motion`：不做 FLIP/落位编排，就绪即卸载。
 *
 * 防闪：最短展示 1200ms；热重载/已在线的窗口直接不渲染。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'

import ParticleText from '@/components/particle-text/ParticleText'
import {
  connectionBridge,
  useConnectionPhase,
} from '@/components/assistant-ui/connection-store'
import { bootBridge } from '@/lib/boot-store'
import { cn } from '@/lib/utils'

const HANDOFF_MS = 700
const MIN_SHOW_MS = 1200

type Phase = 'live' | 'handoff' | 'fade' | 'gone'

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** dev 预览（hermes `?connecting=1` 同款）：本地调试启动页时循环展示。 */
function forcedPreview(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false
  try {
    return new URLSearchParams(window.location.search).get('connecting') === '1'
  } catch {
    return false
  }
}

function clearRevealAttrs(): void {
  delete document.documentElement.dataset.launchReveal
  delete document.documentElement.dataset.launchRevealActive
  delete document.documentElement.dataset.launchHandoff
  // 落位动画的方向矢量挂在 dockview 组元素上（**2026-11-28 审查**：此前只清
  // dataset，HMR 重挂/布局重建会留下 --launch-enter-*——下一轮落位被延迟/位移）。
  for (const group of document.querySelectorAll<HTMLElement>('.dv-groupview')) {
    group.style.removeProperty('--launch-enter-x')
    group.style.removeProperty('--launch-enter-y')
    group.style.removeProperty('--launch-enter-delay')
  }
}

/** 左栏（主页）的 logo : 文字墨迹高比例。实测基线 = --logo-size 45px :
 *  "Mirach" 墨迹 26px ≈ 1.73；运行时按真实元素重量（字号令牌改了也跟着走），
 *  元素不在场（窄布局）才回基线。 */
function measureRailLogoTextRatio(): number {
  const FALLBACK = 1.73
  try {
    const mark = document.querySelector<HTMLElement>('.rail-logo-mark')
    const word = document.querySelector<HTMLElement>('.rail-logo-word')
    if (!mark || !word) return FALLBACK
    const markH = mark.getBoundingClientRect().height
    const cs = window.getComputedStyle(word)
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx || markH <= 0) return FALLBACK
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    const metrics = ctx.measureText(word.textContent?.trim() || 'Mirach')
    const inkH =
      (metrics.actualBoundingBoxAscent || 0) + (metrics.actualBoundingBoxDescent || 0)
    return inkH > 0 ? markH / inkH : FALLBACK
  } catch (e) {
    console.error('[launch] 左栏 logo:文字比例量测失败——用基线比例', e)
    return FALLBACK
  }
}

/** CSS 兜底盒边长（= `launch.css` 的 `clamp(88px, 18vh, 176px)`）。
 *  **布局槽位**用它，视觉尺寸用量测值——量测完成前后槽位不变，字标不会被
 *  挤动一次（2026-11-29 用户："logo 会先缩小一圈，而且是直接变小"）。 */
function cssFallbackBoxPx(): number {
  if (typeof window === 'undefined') return 176
  return Math.round(Math.min(176, Math.max(88, 0.18 * window.innerHeight)))
}

/** 字标字号（ParticleText 的 `fontSize` 与首帧预算共用，改一处两处同步）。 */
const WORD_FONT_SIZE = 'clamp(3.5rem, 14vw, 9rem)'
const WORD_FONT_WEIGHT = 800

/**
 * **首帧预算**字标墨迹高（2026-11-29 用户："logo 怎么会在粒子落位的时候突然
 * 变大一圈" / "现在又变成最后缩小一圈了"）。
 *
 * 旧的尺寸来源只有粒子画布的像素量测——它必须等粒子聚合成形才能量（约
 * 1.5s），量出来的又是**被横向 fit 过**的字号。只按"基础字号 × 墨迹比"预算会
 * 偏大：`ParticleText` 在文本超过容器 92% 宽时会把字号缩小
 * （`ParticleText.tsx` 的 `maxTextWidth = nextWidth * 0.92` 那一段），本机实测
 * 基础 144px 被 fit 到 ~126px：预算 182px、实测 159px → 落位时 logo 缩一圈。
 *
 * 所以这里**复刻同一条 fit 规则**（同字号/字重/字族 + 同 0.92 上限）再量
 * `measureText('MIRACH')` 的 ascent+descent，`useLayoutEffect` 首帧定尺；
 * 之后的像素量测只做 1-2px 修正。ParticleText 若改 fit 比例，这里跟着改。
 */
const TEXT_FIT_RATIO = 0.92

function estimateWordInkPx(container: HTMLElement | null): number | null {
  if (typeof document === 'undefined' || !container) return null
  try {
    const probe = document.createElement('span')
    probe.textContent = 'M'
    probe.style.position = 'absolute'
    probe.style.visibility = 'hidden'
    probe.style.pointerEvents = 'none'
    probe.style.fontSize = WORD_FONT_SIZE
    probe.style.fontWeight = String(WORD_FONT_WEIGHT)
    container.appendChild(probe)
    const cs = window.getComputedStyle(probe)
    let px = Number.parseFloat(cs.fontSize) || 0
    const family = cs.fontFamily
    probe.remove()
    if (px <= 0) return null

    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return null
    const font = (size: number) => `${WORD_FONT_WEIGHT} ${size}px ${family}`
    ctx.font = font(px)
    let metrics = ctx.measureText('MIRACH')
    const maxTextWidth = Math.floor(container.getBoundingClientRect().width) * TEXT_FIT_RATIO
    if (metrics.width > maxTextWidth && maxTextWidth > 0) {
      px = Math.max(18, px * (maxTextWidth / metrics.width))
      ctx.font = font(px)
      metrics = ctx.measureText('MIRACH')
    }
    const ink = (metrics.actualBoundingBoxAscent || 0) + (metrics.actualBoundingBoxDescent || 0)
    return ink > 0 ? ink : null
  } catch (e) {
    // 预算失败不阻塞：退回 CSS 兜底边长（规矩 12：错误可见）。
    console.error('[launch] 字标首帧预算失败——先用兜底尺寸', e)
    return null
  }
}

export function LaunchOverlay() {
  const bootPhase = useStore(bootBridge, (s) => s.phase)
  const bootError = useStore(bootBridge, (s) => s.error)
  const connectionPhase = useConnectionPhase()
  const [preview] = useState(() => forcedPreview())
  const [phase, setPhase] = useState<Phase>(() =>
    !preview && connectionBridge.getState().connected === true ? 'gone' : 'live',
  )
  const [minElapsed, setMinElapsed] = useState(false)
  // 文字先画完，再接力去左上角（用户 2026-11-26："启动页文字显示完再移动
  // 到左上角进入主页"）。粒子聚合约 1.5s + stagger；onComplete 是准信，
  // 2.6s 兜底防 reduce/异常不回调。
  const [textComplete, setTextComplete] = useState(() => prefersReducedMotion())
  /** 字标**墨迹高度**（像素）：即 MIRACH 文字的可见高度（量测所得）。 */
  const [wordInkHeight, setWordInkHeight] = useState<number | null>(null)
  /** logo 盒边长：**主页（左栏）logo : 文字墨迹高的比例** × 字标墨迹高。
   *  用户 2026-11-28："启动页的 logo 再大一点，和主页的 logo 和文字比例一样
   *  就行"——左栏实测 --logo-size 45px : "Mirach" 墨迹 26px（比 ≈1.73），
   *  所以启动页 logo 不再与文字同高，而是按同一比例放大。 */
  const [logoBoxSize, setLogoBoxSize] = useState<number | null>(null)
  /** 墨迹中线相对字标盒子中线的位移：logo 要**中心对齐文字的中心**（文字
   *  的墨迹在盒子里偏下——descender 空间）。 */
  const [logoOffsetY, setLogoOffsetY] = useState(0)
  /** 定尺完成后的短暂停留：接力前让"logo + 字标"的完整画面被看见一眼
   *  （logo 不再有粒子层，见用户 2026-11-28："logo 不要粒子效果了"）。 */
  const [logoDwell, setLogoDwell] = useState(() => prefersReducedMotion())
  const handleTextComplete = useCallback(() => setTextComplete(true), [])
  const logoRef = useRef<HTMLDivElement | null>(null)
  const logoImgRef = useRef<HTMLImageElement | null>(null)
  const wordRef = useRef<HTMLSpanElement | null>(null)
  const wordBoxRef = useRef<HTMLDivElement | null>(null)
  const handoffTimerRef = useRef<number | null>(null)

  /** logo 盒边长：**只由首帧预算决定**（见 `estimateWordInkPx`）。粒子落位后
   *  的像素量测不再改尺寸（用户 2026-11-29："现在又变成最后缩小一圈了"：
   *  两种墨迹量法差 ~2%，×1.73 后是 5-7px，改尺寸就是看得见的一圈）。 */
  useLayoutEffect(() => {
    const ink = estimateWordInkPx(wordBoxRef.current)
    if (ink === null) return
    setLogoBoxSize(Math.round(ink * measureRailLogoTextRatio()))
  }, [])

  useEffect(() => {
    if (textComplete) return
    const id = window.setTimeout(() => setTextComplete(true), 2600)
    return () => window.clearTimeout(id)
  }, [textComplete])

  // 字标量测完成（盒子定尺——logo 与文字同比例、同中线）后再停留 450ms
  // 才接力：避免"刚画完就飞走"。量测失败（-1）也放行（用兜底尺寸）。
  useEffect(() => {
    if (wordInkHeight === null || logoDwell) return
    const id = window.setTimeout(() => setLogoDwell(true), 450)
    return () => window.clearTimeout(id)
  }, [wordInkHeight, logoDwell])

  // 量测字标 canvas 的墨迹高度（logo 盒子的边长）。粒子画布与文字同盒——
  // 取 alpha>96 覆盖行的上下界；聚合后量一次即停（粒子在动，bbox 有 1-2px
  // 抖动，取整即可；阈值滤掉 glow 光环）。
  useEffect(() => {
    // 聚合没完成前，粒子还在全画布飞（bbox 会等于整块画布）——必须等
    // onComplete（textComplete）之后再量。
    if (!textComplete || wordInkHeight !== null) return
    let timer: number | null = null
    let stopped = false
    // 量测**预算**：最多尝试 10 次（~2.5s）。canvas 一直量不到墨迹（GPU
    // 丢了 2D 上下文 / 画布被其它层替换 / 极小窗）也必须放行——测量失败设
    // -1，接力闸门按兜底尺寸继续，**绝不能让启动页等不到闸门**（那才是
    // "软件卡在启动页"）。同理：一直量不到 inkCss>=24 也算失败。
    let attempts = 0
    const sample = () => {
      if (stopped) return
      try {
        const canvas = document.querySelector<HTMLCanvasElement>(
          '.launch-overlay__particles canvas',
        )
        if (canvas && canvas.width > 0 && canvas.height > 0) {
          const ctx = canvas.getContext('2d', { willReadFrequently: true })
          if (ctx) {
            const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
            // **行密度判据**（2026-11-28 实拍）：粒子 glow 的光环是稀疏行，
            // 只按"任意 alpha"取上下界会把光环算进墨迹 → logo 比文字高一截。
            // 逐行统计 alpha>96 的像素数，只有 ≥峰值 5% 的行才算字形行。
            const rows = new Uint32Array(canvas.height)
            for (let y = 0; y < canvas.height; y += 1) {
              let count = 0
              const base = y * canvas.width * 4
              for (let x = 0; x < canvas.width; x += 1) {
                if (data[base + x * 4 + 3]! > 96) count += 1
              }
              rows[y] = count
            }
            let peak = 0
            for (let y = 0; y < canvas.height; y += 1) {
              if (rows[y]! > peak) peak = rows[y]!
            }
            const cut = Math.max(2, peak * 0.05)
            let top = -1
            let bottom = -1
            for (let y = 0; y < canvas.height; y += 1) {
              if (rows[y]! >= cut) {
                if (top === -1) top = y
                bottom = y
              }
            }
            if (top !== -1 && bottom > top) {
              const rect = canvas.getBoundingClientRect()
              const scale = rect.height / canvas.height
              const inkCss = (bottom - top + 1) * scale
              if (inkCss >= 24) {
                stopped = true
                setWordInkHeight(Math.round(inkCss))
                // **尺寸不在这里定**（2026-11-29 用户："现在又变成最后缩小一圈
                // 了"）：像素量测的墨迹（alpha 阈值取行）与首帧预算的
                // `measureText` 墨迹差 ~2%，×1.73 后是 5-7px —— 落位时改尺寸就是
                // 看得见的一圈。尺寸统一由 `estimateWordInkPx` 首帧定死，这里只
                // 拿墨迹高做接力闸门与 logo 中线对齐（offsetY）。
                // 墨迹中线 − 盒子中线（CSS px）：logo 盒 + 该位移才与文字
                // 中心对齐（墨迹在盒子里偏下——descender 空间）。
                const inkCenter = rect.top + ((top + bottom + 1) / 2) * scale
                // 参照 = **字标盒子**（flex 的 items-center 对齐的是盒子，
                // 不是画布：画布可能比盒子高，墨迹中心因此偏下）。
                const wordBox = document
                  .querySelector('.launch-overlay__word-box')
                  ?.getBoundingClientRect()
                const anchorCenter = wordBox ? wordBox.top + wordBox.height / 2 : rect.top + rect.height / 2
                setLogoOffsetY(Math.round(inkCenter - anchorCenter))
                return
              }
            }
          }
        }
      } catch (e) {
        // 读像素失败（context 丢失/CSP）：保留 CSS 兜底尺寸，不再轮询。
        // -1 = 已尝试但失败：接力闸门不能因此永远等（不等于 null 即放行）。
        console.error('[launch] 字标墨迹量测失败——logo 使用兜底尺寸', e)
        stopped = true
        setWordInkHeight(-1)
        return
      }
      attempts += 1
      if (attempts >= 10) {
        // 量测预算：canvas 一直量不到墨迹（GPU 丢了 2D 上下文 / 画布尺寸
        // 为 0 / 极小窗）也必须放行——-1 = 已尝试但失败，接力闸门按兜底
        // 尺寸继续，**绝不能让启动页等不到闸门**（那才是"软件卡在启动页"）。
        console.error('[launch] 字标墨迹量测超预算（10 次未得）——使用兜底尺寸放行')
        stopped = true
        setWordInkHeight(-1)
        return
      }
      timer = window.setTimeout(sample, 250)
    }
    sample()
    return () => {
      stopped = true
      if (timer !== null) window.clearTimeout(timer)
    }
    // textComplete 必须在依赖里：聚合完成前直接 return（粒子还在全画布飞，
    // bbox 会是整块画布）——漏了它 effect 永远不会在聚合后重启。
  }, [textComplete, wordInkHeight])

  useEffect(() => {
    const id = window.setTimeout(() => setMinElapsed(true), MIN_SHOW_MS)
    return () => {
      window.clearTimeout(id)
      if (handoffTimerRef.current !== null) {
        window.clearTimeout(handoffTimerRef.current)
      }
      clearRevealAttrs()
    }
  }, [])

  // 启动期异常收敛成可见失败：SSE 被浏览器放弃（dropped）或 45s 超时。
  // 都只在 booting 阶段生效——启动完成后断线由对话区横幅负责，不复活启动页。
  useEffect(() => {
    if (phase !== 'live' || bootPhase !== 'booting') return
    if (connectionPhase === 'dropped') {
      bootBridge.getState().setFailed('与引擎的事件流连接已断开（SSE dropped）')
    }
  }, [bootPhase, connectionPhase, phase])

  useEffect(() => {
    if (phase !== 'live' || bootPhase !== 'booting') return
    const id = window.setTimeout(() => {
      if (bootBridge.getState().phase === 'booting') {
        bootBridge.getState().setFailed('启动超时：45 秒内未连上引擎事件流')
      }
    }, 45_000)
    return () => window.clearTimeout(id)
  }, [bootPhase, phase])

  /**
   * 品牌接力：量测启动页元素与左栏真实品牌，算 FLIP transform；同时给每个
   * 栏设置方向矢量并触发落位动画。
   *
   * **量测必须在 `launch-reveal-active` 之前**（2026-11-28 用户："启动页的
   * logo 最后会跳动一下"）：落位动画是 `animation: … both` + `animation-delay`，
   * `both` 填充意味着**延迟期间就套用 from 关键帧**（translate + scale 0.97）。
   * 旧代码先加 active 再量 `railMark.getBoundingClientRect()`——量到的是组还在
   * 位移中的矩形，FLIP 落点因此偏几十像素，遮罩卸载后真实 logo 出现在终位 →
   * 看见"跳一下"。现在量测紧跟在冻结那一帧之后（此时组无 transform，rect 即
   * 终位），再设方向矢量、再起动画。
   *
   * 目标缺失（老布局/窄屏）→ 走 `fade` 一次性淡出（不再硬卸载：卸载不会播完
   * 任何过渡）。`prefers-reduced-motion` → 直接 gone（reduce 语义就是无动画）。
   * 本函数只依赖 logoOffsetY；textComplete / minElapsed / logoDwell 由调用方
   * 的 effect 负责校验。
   */
  const runHandoff = useCallback(() => {
    const logoEl = logoRef.current
    const wordEl = wordRef.current
    const railMark = document.querySelector<HTMLElement>('.rail-logo-mark')
    const railWord = document.querySelector<HTMLElement>('.rail-logo-word')
    if (!logoEl || !wordEl || !railMark || !railWord) {
      // 降级：目标不在场也要有过渡（用户可见的是"淡出"而不是"啪一下没了"）
      setPhase('fade')
      return
    }

    if (prefersReducedMotion()) {
      setPhase('gone')
      return
    }
    // 防御：理论上 handoff 只进入一次，但 timer 泄漏比多一次 clear 贵得多。
    if (handoffTimerRef.current !== null) {
      window.clearTimeout(handoffTimerRef.current)
      handoffTimerRef.current = null
    }
    const html = document.documentElement

    // 1) 隐藏真实品牌 + 冻结壳内容（落位动画起点；此刻组还没有 transform）。
    html.dataset.launchHandoff = ''
    html.dataset.launchReveal = ''

    // 2) **先量测**（组尚未套用落位动画 → rect = 终位）。
    const fromLogo = logoEl.getBoundingClientRect()
    const fromWord = wordEl.getBoundingClientRect()
    const toLogo = railMark.getBoundingClientRect()
    const toWord = railWord.getBoundingClientRect()
    // 源尺寸取**视觉 logo 本体**（img 的 rect）：盒子的布局槽位是固定的 CSS
    // 兜底边长（见 cssFallbackBoxPx），量测值只作用在 img 上——用盒子宽做
    // FLIP 的源尺寸会让落点小一截（落地后真实 logo 出现 = 又跳一下）。
    const logoImgEl = logoImgRef.current
    const fromImg = logoImgEl?.getBoundingClientRect() ?? fromLogo
    const logoBaseW = fromImg.width || logoEl.offsetWidth || 1
    const wordBaseW = wordEl.offsetWidth || 1
    // 目标尺寸用 offsetWidth（不受 transform 影响；rail 元素将来加 scale 也
    // 不会算错比例）。rail 的终位矩形在无 transform 时 = getBoundingClientRect。
    const toLogoBaseW = railMark.offsetWidth || toLogo.width
    const toLogoBaseH = railMark.offsetHeight || toLogo.height
    const toWordBaseW = railWord.offsetWidth || toWord.width

    // 3) 每栏方向矢量：按 x 排序 → 左/上/下/右四向。
    const groups = [...document.querySelectorAll<HTMLElement>('.dv-groupview')].sort(
      (a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left,
    )
    const dirs: [number, number][] = [
      [-1, 0],
      [0, -1],
      [0, 1],
      [1, 0],
    ]
    let maxGroupDelay = 0
    groups.forEach((group, index) => {
      const [dx, dy] = dirs[index % dirs.length]!
      group.style.setProperty('--launch-enter-x', `${dx * 64}px`)
      group.style.setProperty('--launch-enter-y', `${dy * 48}px`)
      group.style.setProperty('--launch-enter-delay', `${index * 70}ms`)
      maxGroupDelay = index * 70
    })
    // 双 rAF：先让"隐藏"这一帧落地，再加 active 触发动画（避免浏览器合并
    // 两次样式变更导致动画不跑）。
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        html.dataset.launchRevealActive = ''
      })
    })

    // 4) FLIP 变换：末态 transform 用"未变换基座"计算——scale 以中心为原点，
    //    所以当前 rect 中心就是基座中心；offsetWidth/Height 不受 transform 影响。
    // 品牌盒带内联 translateY(logoOffsetY)（把 logo 盒中心对到文字墨迹中线）。
    // FLIP 的末态 transform 会**整体替换**它——不补偿的话落点会差
    // logoOffsetY。2026-11-28 实锤：量得 25px（ParticleText 的 min-height
    // 240px 让粒子墨迹画在盒中线下方 25px，旧实现靠 translateY 追）。用
    // **未变换基座**中心（rect 中心 − 该位移）。word 的 scale(3) 不影响中心
    // （scale 以中心为原点）；预期 toWord 宽度 < 布局宽 × 3（动画方向朝缩小）。
    const logoBaseCenter = {
      x: fromLogo.left + fromLogo.width / 2,
      y: fromLogo.top + fromLogo.height / 2 - logoOffsetY,
    }
    const wordCenter = {
      x: fromWord.left + fromWord.width / 2,
      y: fromWord.top + fromWord.height / 2,
    }
    const logoScale = toLogoBaseW / logoBaseW
    const wordScale = toWordBaseW / wordBaseW
    const logoCenterX = toLogo.left + toLogoBaseW / 2
    const logoCenterY = toLogo.top + toLogoBaseH / 2
    const wordCenterX = toWord.left + toWordBaseW / 2
    const wordCenterY = toWord.top + toWord.height / 2
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)'
    logoEl.style.transition = `transform ${HANDOFF_MS}ms ${ease}`
    wordEl.style.transition = `transform ${HANDOFF_MS}ms ${ease}`
    logoEl.style.transform = `translate(${logoCenterX - logoBaseCenter.x}px, ${
      logoCenterY - logoBaseCenter.y
    }px) scale(${logoScale})`
    wordEl.style.transform = `translate(${wordCenterX - wordCenter.x}px, ${
      wordCenterY - wordCenter.y
    }px) scale(${wordScale})`

    setPhase('handoff')
    // 卸载晚于**最后一栏落位动画结束**（delay + 680ms）：否则遮罩撤得太早，
    // 真实品牌在组还在位移时出现，同样读作"跳"。
    const unmountDelay = Math.max(HANDOFF_MS, maxGroupDelay + 680) + 60
    handoffTimerRef.current = window.setTimeout(() => {
      handoffTimerRef.current = null
      setPhase('gone')
      clearRevealAttrs()
    }, unmountDelay)
  }, [logoOffsetY])

  // 就绪 → 等文字画完 → 接力（dev 预览下不退出）。
  useEffect(() => {
    if (preview) return
    if (phase !== 'live' || bootPhase !== 'ready' || !minElapsed) return
    // 墨迹量测未完成时先别接力：FLIP 的 scale 用 offsetWidth 算，盒子随后
    // 从兜底 120 改成墨迹高会让落点尺寸对不上（量测在聚合后 ~250ms 内完成；
    // 失败 = -1 也放行）。
    if (wordInkHeight === null || !logoDwell) return
    if (prefersReducedMotion()) {
      setPhase('gone')
      return
    }
    if (!textComplete) return
    runHandoff()
  }, [bootPhase, minElapsed, phase, preview, runHandoff, textComplete, wordInkHeight, logoDwell])

  // 目标缺失的降级：淡出（opacity 过渡）播完再卸载——硬卸载不会播任何过渡
  // （2026-11-28 审查 #1：注释写"纯淡出"、代码却是直接 gone）。
  useEffect(() => {
    if (phase !== 'fade') return
    const id = window.setTimeout(() => {
      setPhase('gone')
      clearRevealAttrs()
    }, 200)
    return () => window.clearTimeout(id)
  }, [phase])

  if (phase === 'gone') return null

  const failed = bootPhase === 'failed'
  const handoff = phase === 'handoff'
  /** 视觉 logo 的边长：首帧预算（`estimateWordInkPx`）定死；没有才走 CSS 兜底。
   *  **运行中永不改尺寸** —— 改一次就是"落位时变大/缩小一圈"。 */
  const resolvedLogoBox = logoBoxSize
  const logoSizeKnown = resolvedLogoBox !== null && resolvedLogoBox > 0
  /** logo **常显**（用户 2026-11-29："logo 改成一直显示就行，不用跟着粒子一起
   *  出现"）。旧实现等字标墨迹量测完成后才淡入（`--pending` opacity:0），观感
   *  是 logo 跟着粒子出现。现在第一帧就画出 logo，尺寸在首帧预算里就定到
   *  最终值（含 ParticleText 的 0.92 宽度 fit）。 */
  /** 布局槽位：CSS 兜底边长与定尺值取大（定尺值更大时不挤压字标）。 */
  const brandSlot = Math.max(cssFallbackBoxPx(), resolvedLogoBox ?? 0)

  return (
    <div
      aria-busy={!failed && phase === 'live'}
      aria-live="polite"
      className={cn(
        'launch-overlay fixed inset-0 z-(--z-connecting) grid place-items-center',
        handoff && 'launch-overlay--handoff',
        phase === 'fade' && 'launch-overlay--fade',
      )}
      role={failed ? 'alert' : 'status'}
    >
      {/* 背景单独一层：接力时先淡出它，壳内容在下面落位。 */}
      <div className="launch-overlay__bg" />

      <div className="relative flex w-[min(760px,86vw)] flex-col items-center gap-2">
          {/* 品牌行：logo 在左、文字在右（用户 2026-11-27 定稿）。
              **logo 不再用粒子**（用户 2026-11-28："启动页的 logo 不要粒子效果
              了，衔接不好"）：粒子成形再淡成位图的那一帧与字标节奏对不上。
              现在 logo 是常显位图，边长 = 字标墨迹高 × 左栏 logo:文字比例
              （量测值；量到前用 CSS 兜底）。 */}
          <div className="launch-overlay__brand-row">
            <div
              className="launch-overlay__brand"
              ref={logoRef}
              style={{
                height: brandSlot,
                width: brandSlot,
                transform: `translateY(${logoOffsetY}px)`,
              }}
            >
              <img
                alt=""
                aria-hidden
                className="launch-overlay__brand-img"
                draggable={false}
                ref={logoImgRef}
                src="/brand/logo.png"
                style={logoSizeKnown ? { height: resolvedLogoBox, width: resolvedLogoBox } : undefined}
              />
            </div>

            <div className="launch-overlay__word-box" ref={wordBoxRef}>
            <div className="launch-overlay__particles">
              <ParticleText
                clickBurst={false}
                // 不传 color：ParticleText 默认 currentColor，会读容器的
                // getComputedStyle().color（var(--brand) 在这里已被浏览器解析）。
                // 传 "var(--brand)" 字符串给 canvas fillStyle 是**无效值**，粒子
                // 会静默落回黑色（实测）。
                density={5}
                fontSize={WORD_FONT_SIZE}
                fontWeight={WORD_FONT_WEIGHT}
                gatherDuration={1500}
                glow
                highlightColor="#5aa2ff"
                idleDrift={0.5}
                intro="gather"
                onComplete={handleTextComplete}
                particleSize={2.2}
                pointerRepel={24}
                repelRadius={110}
                stagger={380}
                text="MIRACH"
              />
            </div>
            {/* 接力用的真实文字：基座样式 = 左栏 `.rail-logo-word`（同字号/
                字重/字距/颜色），初始放大 3×，FLIP 后与左栏文字完全重合。 */}
            <span className="launch-overlay__word" ref={wordRef}>
              Mirach
            </span>
            </div>
        </div>

        {failed ? (
          <div className="launch-overlay__card" role="alert">
            <p className="launch-overlay__card-title">启动失败</p>
            <p className="launch-overlay__card-detail">{bootError}</p>
            <button
              className="set-btn set-btn-primary"
              onClick={() => bootBridge.getState().requestRetry()}
              type="button"
            >
              重试
            </button>
          </div>
        ) : (
          <p className="launch-overlay__status">正在启动 Mirach 引擎…</p>
        )}
      </div>
    </div>
  )
}
