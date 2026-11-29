import { open } from '@tauri-apps/plugin-dialog'
import { type CSSProperties, useEffect, useState } from 'react'

import { HackeryButton } from '../components/hackery-button'
import { getDefaultInstallRoot, startInstall } from '../store'

/*
 * Welcome screen.
 *
 * 字标：宿主令牌字族（install-display → `--font-family`），不再用 hermes 的
 * Collapse 衬线（用户 2026-11-29）。
 *
 * 安装位置（用户 2026-11-29："安装位置在哪选？"）：欢迎屏给一行
 * 「安装位置 <path> [更改…]」，默认 = Rust `default_install_root()`；选中的
 * 目录随 `start_bootstrap.install_root` 传下去，payload/shortcuts/done 都按它落
 * （`mirach_stages::resolve_install_root`，相对路径会被拒）。选完的路径只存在本
 * 次会话，不写偏好——安装位置是每台机器一次的决定，不是持久设置。
 */
export default function Welcome() {
  const [defaultRoot, setDefaultRoot] = useState<string | null>(null)
  const [chosenRoot, setChosenRoot] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    getDefaultInstallRoot().then(setDefaultRoot)
  }, [])

  const shownRoot = chosenRoot ?? defaultRoot

  async function pickInstallRoot(): Promise<void> {
    if (picking) {
      return
    }
    setPicking(true)
    try {
      const picked = await open({
        directory: true,
        multiple: false,
        title: '选择安装位置',
        defaultPath: shownRoot ?? undefined
      })
      if (typeof picked === 'string' && picked.trim()) {
        setChosenRoot(picked)
      }
    } catch (err) {
      // 取消选择不是错误；真失败要让用户看见（诚实纪律）。
      console.error('[welcome] 选择安装位置失败:', err)
    } finally {
      setPicking(false)
    }
  }

  return (
    <div className="hermes-fade-in flex h-full flex-col items-center justify-start gap-10 px-12 pt-[26vh] pb-10">
      {/* Hero — 宿主字族 + 令牌色（见文件头注释） */}
      <div className="w-full max-w-2xl min-w-0 text-center">
        <p
          className="fit-text install-display mx-auto mb-4 w-full font-bold uppercase leading-[0.9] tracking-[0.08em] text-midground"
          style={
            {
              '--fit-text-line-height': '0.9',
              '--fit-text-max': '6rem',
              '--fit-text-min': '2.5rem'
            } as CSSProperties
          }
        >
          <span>
            <span>MIRACH</span>
          </span>
          <span aria-hidden="true">MIRACH</span>
        </p>

        <p className="m-0 text-center text-base leading-normal tracking-tight text-muted-foreground">
          为你的智能体准备的桌面端。安装在后台进行，一分钟内完成。
        </p>
      </div>

      <div className="flex w-full max-w-2xl flex-col items-center gap-4">
        <HackeryButton
          label="安装"
          onClick={() => void startInstall({ installRoot: chosenRoot ?? undefined })}
        />

        {/* 安装位置：默认值来自 Rust；「更改…」走系统目录选择对话框 */}
        <div className="flex w-full items-center justify-center gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">安装位置</span>
          <code className="max-w-[22rem] truncate font-mono text-foreground/80" title={shownRoot ?? ''}>
            {shownRoot ?? '读取中…'}
          </code>
          {chosenRoot && (
            <button
              className="shrink-0 cursor-pointer underline decoration-dotted hover:text-foreground"
              onClick={() => setChosenRoot(null)}
              type="button"
            >
              恢复默认
            </button>
          )}
          <button
            className="shrink-0 cursor-pointer rounded-sm px-1.5 py-0.5 text-foreground/70 transition-colors hover:bg-(--hover-wash) hover:text-foreground"
            disabled={picking}
            onClick={() => void pickInstallRoot()}
            type="button"
          >
            更改…
          </button>
        </div>
      </div>
    </div>
  )
}
