/**
 * 启动页（**流程 = hermes `GatewayConnectingOverlay` 对偶**，2026-11-28 用户：
 * "启动页对齐 hermes 流程啊"）。
 *
 * hermes 的事实（apps/desktop/src/components/gateway-connecting-overlay.tsx）：
 *   · 全屏实色遮罩，只在**冷启动**出现（boot 在跑/未完成 + 网关未 open +
 *     非切换 + 无错误）；boot 一旦完成过，之后掉线**不再**遮全屏；
 *   · 内容 = 品牌/状态居中（上游是 DecodeText "CONNECTING"；宿主按既有定稿
 *     用 ParticleText 粒子品牌行——视觉是宿主的，流程照抄）；
 *   · 网关 open → **退出编排**：文字下沉淡出 360ms → 停 300ms → 整层淡出
 *     520ms → 卸载；`prefers-reduced-motion` 直接 gone；
 *   · **没有**"品牌接力 / FLIP 到左栏"这一步（那是宿主自造流程，本轮撤除）。
 *
 * 宿主保留的差异（都有因）：
 *   · 品牌视觉 = MIRACH 粒子字标 + 粒子 logo（用户 2026-11-26/28 定稿）；
 *   · logo 盒子 = **量测字标墨迹高度**、按墨迹中线对齐（用户 2026-11-28）；
 *   · 失败态：上游交给 BootFailureOverlay，宿主在这层里给「启动失败 + 重试」
 *     （宿主没有独立的 boot-failure 覆盖层）；
 *   · 最短展示 600ms（上游无：其冷启动本身 >1s；宿主引擎发现可能 300ms 内
 *     完成，不留一帧闪屏）；
 *   · dev `?connecting=1` 循环预览（上游同款）。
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

/** 退出编排时长（ms；hermes 同值：TEXT_OUT_MS / POST_TEXT_HOLD_MS / OVERLAY_OUT_MS）。 */
const TEXT_OUT_MS = 360
const POST_TEXT_HOLD_MS = 300
const OVERLAY_OUT_MS = 520
/** 宿主最短展示（防一帧闪屏；hermes 无此值）。 */
const MIN_SHOW_MS = 600
/** dev 预览：连接"成功"的假计时 + 回放间隔（hermes 同款）。 */
const PREVIEW_CONNECT_MS = 2600
const PREVIEW_REPLAY_MS = 1100

type Phase = 'live' | 'text-out' | 'overlay-out' | 'gone'

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function forcedPreview(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false
  try {
    return new URLSearchParams(window.location.search).get('connecting') === '1'
  } catch {
    return false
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
  /** 粒子字标聚合完成（onComplete 准信；2.6s 兜底防不回调）。 */
  const [textComplete, setTextComplete] = useState(prefersReducedMotion())
  /** 位图 logo 交叉淡入（粒子最后变成 logo，不是停在点阵）。 */
  const [logoAssembled, setLogoAssembled] = useState(prefersReducedMotion())
  /** 字标墨迹高度（px，-1 = 量测失败用兜底）；= logo 盒子边长。 */
  const [wordInkHeight, setWordInkHeight] = useState<number | null>(null)
  /** 墨迹中线 − 字标盒子中线：logo 与文字**中心对齐**的位移。 */
  const [logoOffsetY, setLogoOffsetY] = useState(0)

  useEffect(() => {
    if (textComplete) return
    const id = window.setTimeout(() => setTextComplete(true), 2600)
    return () => window.clearTimeout(id)
  }, [textComplete])

  useEffect(() => {
    const id = window.setTimeout(() => setMinElapsed(true), MIN_SHOW_MS)
    return () => window.clearTimeout(id)
  }, [])

  // 启动期异常收敛成可见失败：SSE 被浏览器放弃（dropped）或 45s 超时。
  // 只在 booting 阶段生效——启动完成后断线由对话区横幅负责，不复活启动页。
  useEffect(() => {
    if (phase !== 'live' || bootPhase !== 'booting' || preview) return
    if (connectionPhase === 'dropped') {
      bootBridge.getState().setFailed('与引擎的事件流连接已断开（SSE dropped）')
    }
  }, [bootPhase, connectionPhase, phase, preview])

  useEffect(() => {
    if (phase !== 'live' || bootPhase !== 'booting' || preview) return
    const id = window.setTimeout(() => {
      if (bootBridge.getState().phase === 'booting') {
        bootBridge.getState().setFailed('启动超时：45 秒内未连上引擎事件流')
      }
    }, 45_000)
    return () => window.clearTimeout(id)
  }, [bootPhase, phase, preview])

  // 字标墨迹量测（logo 盒子边长 + 中线位移）：聚合完成后量一次即停。
  // 阈值 + **行密度**判据：粒子 glow 的光环是稀疏行，只按 alpha 会把它算进
  // 墨迹（logo 会比文字高一截，用户 2026-11-28 实拍）。取 alpha>96 的逐行
  // 计数，>5% 峰值行才算字形行。10 次预算拿不到就 -1（兜底尺寸放行）。
  useEffect(() => {
    if (!textComplete || wordInkHeight !== null) return
    let timer: number | null = null
    let stopped = false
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
                const inkCenter = rect.top + ((top + bottom + 1) / 2) * scale
                // 参照 = 字标盒子（flex items-center 对齐的是盒子，不是画布）
                const wordBox = document
                  .querySelector('.launch-overlay__word-box')
                  ?.getBoundingClientRect()
                const anchorCenter = wordBox
                  ? wordBox.top + wordBox.height / 2
                  : rect.top + rect.height / 2
                setLogoOffsetY(Math.round(inkCenter - anchorCenter))
                return
              }
            }
          }
        }
      } catch (e) {
        console.error('[launch] 字标墨迹量测失败——logo 使用兜底尺寸', e)
        stopped = true
        setWordInkHeight(-1)
        return
      }
      attempts += 1
      if (attempts >= 10) {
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
  }, [textComplete, wordInkHeight])

  // 量测完成 → 位图 logo 淡入（粒子层淡出）；量测失败（-1）也放行。
  useEffect(() => {
    if (logoAssembled || wordInkHeight === null) return
    const id = window.setTimeout(() => setLogoAssembled(true), 150)
    return () => window.clearTimeout(id)
  }, [logoAssembled, wordInkHeight])

  // ── 退出编排（hermes：连接 open → text-out → hold → overlay-out → gone）──
  useEffect(() => {
    if (phase !== 'live') return
    if (preview) {
      const id = window.setTimeout(() => setPhase('text-out'), PREVIEW_CONNECT_MS)
      return () => window.clearTimeout(id)
    }
    if (bootPhase === 'ready' && minElapsed) {
      setPhase(prefersReducedMotion() ? 'gone' : 'text-out')
    }
  }, [phase, preview, bootPhase, minElapsed])

  useEffect(() => {
    if (phase === 'text-out') {
      const id = window.setTimeout(
        () => setPhase('overlay-out'),
        TEXT_OUT_MS + POST_TEXT_HOLD_MS,
      )
      return () => window.clearTimeout(id)
    }
    if (phase === 'overlay-out') {
      const id = window.setTimeout(() => setPhase('gone'), OVERLAY_OUT_MS)
      return () => window.clearTimeout(id)
    }
    if (phase === 'gone' && preview) {
      const id = window.setTimeout(() => setPhase('live'), PREVIEW_REPLAY_MS)
      return () => window.clearTimeout(id)
    }
  }, [phase, preview])

  const retry = useCallback(() => {
    bootBridge.getState().requestRetry()
  }, [])

  if (phase === 'gone') return null

  const failed = bootPhase === 'failed'
  const leaving = phase !== 'live'

  return (
    <div
      aria-busy={!failed && !leaving}
      aria-live="polite"
      className={cn(
        'launch-overlay fixed inset-0 z-(--z-connecting) grid place-items-center',
        leaving && 'launch-overlay--leaving',
        phase === 'overlay-out' && 'launch-overlay--overlay-out',
      )}
      role={failed ? 'alert' : 'status'}
    >
      {/* 背景单独一层：退出编排先淡文字、再整层淡出（hermes 同序）。 */}
      <div className="launch-overlay__bg" />

      <div className="launch-overlay__stack relative flex w-[min(760px,86vw)] flex-col items-center gap-2">
        {/* 品牌行：logo 在左、文字在右。 */}
        <div className="launch-overlay__brand-row">
          <div
            className="launch-overlay__brand"
            style={
              wordInkHeight !== null && wordInkHeight > 0
                ? {
                    height: wordInkHeight,
                    width: wordInkHeight,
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
                // getComputedStyle().color（var(--brand) 已被浏览器解析）。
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
          </div>
        </div>

        {failed ? (
          <div className="launch-overlay__card" role="alert">
            <p className="launch-overlay__card-title">启动失败</p>
            <p className="launch-overlay__card-detail">{bootError}</p>
            <button className="set-btn set-btn-primary" onClick={retry} type="button">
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
