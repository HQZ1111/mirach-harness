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
import { useCallback, useEffect, useRef, useState } from 'react'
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

type Phase = 'live' | 'handoff' | 'gone'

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

export function LaunchOverlay() {
  const bootPhase = useStore(bootBridge, (s) => s.phase)
  const bootError = useStore(bootBridge, (s) => s.error)
  const connectionPhase = useConnectionPhase()
  const [preview] = useState(forcedPreview)
  const [phase, setPhase] = useState<Phase>(() =>
    !preview && connectionBridge.getState().connected === true ? 'gone' : 'live',
  )
  const [minElapsed, setMinElapsed] = useState(false)
  // 文字先画完，再接力去左上角（用户 2026-11-26："启动页文字显示完再移动
  // 到左上角进入主页"）。粒子聚合约 1.5s + stagger；onComplete 是准信，
  // 2.6s 兜底防 reduce/异常不回调。
  const [textComplete, setTextComplete] = useState(prefersReducedMotion())
  /** 粒子聚合完成 → 交叉淡入真 logo（用户："粒子最后变成 logo 不是点"）。 */
  const [logoAssembled, setLogoAssembled] = useState(prefersReducedMotion())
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
  /** 位图 logo 淡入完成后的短暂停留：接力前让粒子→logo这一帧被看见。 */
  const [logoDwell, setLogoDwell] = useState(prefersReducedMotion())
  const logoRef = useRef<HTMLDivElement | null>(null)
  const wordRef = useRef<HTMLSpanElement | null>(null)
  const handoffTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (textComplete) return
    const id = window.setTimeout(() => setTextComplete(true), 2600)
    return () => window.clearTimeout(id)
  }, [textComplete])

  // 粒子聚合完成 + 盒子已按墨迹高度定尺后才交叉淡入位图 logo（粒子层
  // 淡出）——最终画面就是 logo 本身；量测失败（-1）也放行（用兜底尺寸）。
  useEffect(() => {
    if (logoAssembled || wordInkHeight === null) return
    const id = window.setTimeout(() => setLogoAssembled(true), 150)
    return () => window.clearTimeout(id)
  }, [logoAssembled, wordInkHeight])

  useEffect(() => {
    if (!logoAssembled || logoDwell) return
    const id = window.setTimeout(() => setLogoDwell(true), 450)
    return () => window.clearTimeout(id)
  }, [logoAssembled, logoDwell])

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
                // logo 盒边长 = 字标墨迹高 × 左栏的 logo:文字比例（1.73 基线）
                // ——与主页同一比例（用户："和主页的 logo 和文字比例一样"）。
                setLogoBoxSize(Math.round(inkCss * measureRailLogoTextRatio()))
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
   * 栏设置方向矢量并触发落位动画。目标缺失（老布局/窄屏）则退回纯淡出。
   */
  const runHandoff = useCallback(() => {
    const logoEl = logoRef.current
    const wordEl = wordRef.current
    const railMark = document.querySelector<HTMLElement>('.rail-logo-mark')
    const railWord = document.querySelector<HTMLElement>('.rail-logo-word')
    if (!logoEl || !wordEl || !railMark || !railWord) {
      setPhase('gone')
      return
    }

    if (prefersReducedMotion()) {
      setPhase('gone')
      return
    }
    const html = document.documentElement

    // 1) 隐藏真实品牌 + 冻结壳内容（落位动画起点）。
    html.dataset.launchHandoff = ''
    html.dataset.launchReveal = ''

    // 2) 每栏方向矢量：按 x 排序 → 左/上/下/右四向。
    const groups = [...document.querySelectorAll<HTMLElement>('.dv-groupview')].sort(
      (a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left,
    )
    const dirs: [number, number][] = [
      [-1, 0],
      [0, -1],
      [0, 1],
      [1, 0],
    ]
    groups.forEach((group, index) => {
      const [dx, dy] = dirs[index % dirs.length]!
      group.style.setProperty('--launch-enter-x', `${dx * 64}px`)
      group.style.setProperty('--launch-enter-y', `${dy * 48}px`)
      group.style.setProperty('--launch-enter-delay', `${index * 70}ms`)
    })
    // 双 rAF：先让"隐藏"这一帧落地，再加 active 触发动画（避免浏览器合并
    // 两次样式变更导致动画不跑）。
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        html.dataset.launchRevealActive = ''
      })
    })

    // 3) FLIP：末态 transform 用"未变换基座"计算——scale 以中心为原点，
    //    所以当前 rect 中心就是基座中心；offsetWidth/Height 不受 transform 影响。
    const fromLogo = logoEl.getBoundingClientRect()
    const fromWord = wordEl.getBoundingClientRect()
    const toLogo = railMark.getBoundingClientRect()
    const toWord = railWord.getBoundingClientRect()
    const logoBaseW = logoEl.offsetWidth || 1
    const wordBaseW = wordEl.offsetWidth || 1
    // 品牌盒带内联 translateY(logoOffsetY)（把 logo 盒中心对到文字墨迹中线）。
    // FLIP 的末态 transform 会**整体替换**它——不补偿的话落点会差
    // logoOffsetY。2026-11-28 实锤：量得 25px（ParticleText 的 min-height
    // 240px 让粒子墨迹画在盒中线下方 25px，旧实现靠 translateY 追），接力后
    // logo 落在左栏 logo 上方 25px——用户："粒子位置和落点位置对不上"。
    // 用**未变换基座**中心（rect 中心 − 该位移）。word 的 scale(3) 不影响
    // 中心（scale 以中心为原点），无需处理。
    const logoBaseCenter = {
      x: fromLogo.left + fromLogo.width / 2,
      y: fromLogo.top + fromLogo.height / 2 - logoOffsetY,
    }
    const wordCenter = {
      x: fromWord.left + fromWord.width / 2,
      y: fromWord.top + fromWord.height / 2,
    }
    const logoScale = toLogo.width / logoBaseW
    const wordScale = toWord.width / wordBaseW
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)'
    logoEl.style.transition = `transform ${HANDOFF_MS}ms ${ease}`
    wordEl.style.transition = `transform ${HANDOFF_MS}ms ${ease}`
    logoEl.style.transform = `translate(${toLogo.left + toLogo.width / 2 - logoBaseCenter.x}px, ${
      toLogo.top + toLogo.height / 2 - logoBaseCenter.y
    }px) scale(${logoScale})`
    wordEl.style.transform = `translate(${toWord.left + toWord.width / 2 - wordCenter.x}px, ${
      toWord.top + toWord.height / 2 - wordCenter.y
    }px) scale(${wordScale})`

    setPhase('handoff')
    handoffTimerRef.current = window.setTimeout(() => {
      handoffTimerRef.current = null
      setPhase('gone')
      clearRevealAttrs()
    }, HANDOFF_MS + 60)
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

  if (phase === 'gone') return null

  const failed = bootPhase === 'failed'
  const handoff = phase === 'handoff'

  return (
    <div
      aria-busy={!failed && phase === 'live'}
      aria-live="polite"
      className={cn(
        'launch-overlay fixed inset-0 z-(--z-connecting) grid place-items-center',
        logoAssembled && 'launch-overlay--logo-assembled',
        handoff && 'launch-overlay--handoff',
      )}
      role={failed ? 'alert' : 'status'}
    >
      {/* 背景单独一层：接力时先淡出它，壳内容在下面落位。 */}
      <div className="launch-overlay__bg" />

      <div className="relative flex w-[min(760px,86vw)] flex-col items-center gap-2">
        {/* 品牌行：logo 在左、文字在右（用户 2026-11-27 定稿）。
            两个 ref 仍是独立元素——接力 FLIP 逐个量测/平移，与并排布局无关。 */}
        <div className="launch-overlay__brand-row">
          {/* logo 也用粒子（2026-11-28 用户："logo 也没用粒子的特效"）：
              ParticleText 图片模式从 logo 像素采样，与右侧字标同一套
              gather/glow/repel。盒子边长 = **字标墨迹高度**（量测值；量到
              前用 CSS 兜底）——上下与文字同高、中心对齐（brand-row 的
              items-center 保证中线一致）。聚合完成后粒子淡出、位图 logo
              淡入（".launch-overlay--logo-assembled"）。 */}
          <div
            className="launch-overlay__brand"
            ref={logoRef}
            style={
              logoBoxSize !== null && logoBoxSize > 0
                ? {
                    height: logoBoxSize,
                    width: logoBoxSize,
                    transform: `translateY(${logoOffsetY}px)`,
                  }
                : undefined
            }
          >
            <ParticleText
              className="launch-overlay__logo-particles"
              clickBurst={false}
              density={5}
              gatherDuration={1500}
              glow
              highlightColor="#5aa2ff"
              idleDrift={0.5}
              imageSrc="/brand/logo.png"
              intro="gather"
              particleSize={2.4}
              pointerRepel={24}
              repelRadius={110}
              stagger={320}
            />
            <img
              alt=""
              aria-hidden
              className="launch-overlay__brand-img"
              draggable={false}
              src="/brand/logo.png"
            />
          </div>

          <div className="launch-overlay__word-box">
          <div className="launch-overlay__particles">
            <ParticleText
              clickBurst={false}
              // 不传 color：ParticleText 默认 currentColor，会读容器的
              // getComputedStyle().color（var(--brand) 在这里已被浏览器解析）。
              // 传 "var(--brand)" 字符串给 canvas fillStyle 是**无效值**，粒子
              // 会静默落回黑色（实测）。
              density={5}
              fontSize="clamp(3.5rem, 14vw, 9rem)"
              fontWeight={800}
              gatherDuration={1500}
              glow
              highlightColor="#5aa2ff"
              idleDrift={0.5}
              intro="gather"
              onComplete={() => setTextComplete(true)}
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
