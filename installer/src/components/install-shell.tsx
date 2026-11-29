import { getVersion } from '@tauri-apps/api/app'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { X } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'

/**
 * 安装器壳（用户 2026-11-29 定稿）。
 *
 *  · 无系统标题栏 + 直角 + 与主页同尺寸（1280×820）、同配色令牌（白底/品牌蓝）；
 *  · 右上角**一颗**圆形关闭钮——规格照抄主页三圆点（16px、距右 42、距上 15、
 *    关闭色 #DC6E6E、悬停 scale 1.15 / 按下 0.92；见主仓 `styles/base.css`
 *    的 `.win-dot` 与 `tokens.css` 的 `--win-dot-*`）；
 *  · **左半边** = 品牌图（logo）；**右半边** = 名字 + 版本 + 四屏内容；
 *  · 左半与右上标题行是拖动带（无边框窗不加就不能移动窗口）。
 *
 * 关闭 = `getCurrentWindow().close()`（安装器没有托盘，关窗即退）。
 */
export function InstallShell({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState('')

  useEffect(() => {
    // `@tauri-apps/api` 的版本来自 tauri.conf.json 的 version（0.1.13）；
    // 读不到就不显示，不造一个假版本号。
    getVersion()
      .then(setVersion)
      .catch((err) => console.error('[install-shell] 读取版本失败:', err))
  }, [])

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-background text-foreground">
      {/* 左半：整张品牌图（`public/splash.png` = 未裁圆的方版；logo.png 是同一幅
          画裁成圆的那张，用户 2026-11-29 指定用整图）。整块可拖动窗口。
          用户："左边的图片加个和主页一样的卡片圆角 + 阴影" —— 只有图片是岛屿
          卡片：8px 内距 + `--radius-pane`(25px) + `--shadow-pane`；壳保持白底、
          右半不是卡片（用户 2026-11-29："改回来，只要图片有阴影"）。 */}
      <aside className="relative w-1/3 shrink-0 p-2">
        <div
          className="h-full w-full overflow-hidden rounded-[25px] bg-cover bg-center"
          data-tauri-drag-region
          style={{
            backgroundImage: `url(${import.meta.env.BASE_URL}splash.png)`,
            boxShadow: 'var(--shadow-pane)'
          }}
        />
      </aside>

      {/* 右半：左上角只放版本（用户 2026-11-29：前面不要 "Mirach Harness" 文字）
          + 当前屏。标题行是拖动带。 */}
      <section className="relative flex min-w-0 flex-1 flex-col">
        {/* 顶部拖动带（用户 2026-11-29："顶部也要有拖动软件的位置啊"）：
            右半顶部一条 44px 全宽拖动区（data-tauri-drag-region），版本文字
            pointer-events-none 所以按在字上也能拖；✕ 是独立绝对定位按钮，
            不带该属性，点击不受影响。左半整块（aside）本来就可拖。 */}
        <header
          className="flex h-11 shrink-0 items-center px-10 pt-1"
          data-tauri-drag-region
        >
          {version && (
            <span className="pointer-events-none text-xs tabular-nums text-muted-foreground" data-tauri-drag-region>
              版本 {version}
            </span>
          )}
        </header>
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* 四屏共用同一副内容框（用户 2026-11-29："安装页和流程页都和主页的壳
              大小一样，能无缝进下一页切换"）：同一内容列宽 + 同一顶部基线（26vh）
              + 同一左右内距；各路由不再自带 px/pt，切页只有内容替换、框不动。 */}
          <div className="mx-auto flex h-full min-h-0 w-full max-w-4xl flex-col px-10 pt-[26vh]">
            {children}
          </div>
        </main>
      </section>

      {/* 关闭：✕ 号 + 圆形悬停底（用户 2026-11-29："不是红点，就是❌号，
          悬停点击是圆形的框"）。命中盒 32px，图形 16px，与主页图标钮同一档。 */}
      <button
        aria-label="关闭"
        className="absolute right-[24px] top-[14px] flex size-8 items-center justify-center rounded-full text-(--ui-text-secondary) transition-colors duration-[var(--dur-hover,120ms)] hover:bg-(--hover-wash) hover:text-(--ui-text-primary) active:bg-(--select-wash)"
        onClick={() => void getCurrentWindow().close()}
        type="button"
      >
        <X size={16} strokeWidth={1.75} />
      </button>
    </div>
  )
}
