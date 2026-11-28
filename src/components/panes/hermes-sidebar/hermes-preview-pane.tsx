/**
 * 文件预览页签（v8.0 dockview 版）。
 *
 * 2026-11-28 用户："从对话区打开的文件，在面板栏中有背景容器，显示的效果
 * 和方式可以从 dsh 里移植吗，它的能切换按文本显示还有代码显示……"——
 * 本轮按 DSH（`G:\deepseek-harness-master`）右栏 text 预览 tab 重做外壳：
 *
 * - **无背景容器**：DSH `TextPreview.module.css` 的 `.preview` 没有任何
 *   background（面板 body 自己就是 surface）；路径行 = 12px tertiary 文本 +
 *   0.5px 下边线 + 行尾工具钮（24×24、hover 才染色）。宿主此前的
 *   `bg-(--surface)` 根 + 代码卡底色就是用户说的"背景容器"，已删。
 * - **工具钮**：换行 / 重新加载 = DSH 原文的两个钮（`data-textpreview-tool`）；
 *   「文本 ↔ 代码」是**宿主扩展**（DSH 没有这个钮，如实标注不冒充移植）、
 *   「打开 / 定位」也是宿主扩展（DSH 的 Host 侧没有外开入口——用户要的
 *   "从文件管理器或者其他方式打开的入口"在 DSH 里不存在）。
 * - **正文**：DSH `.body` 同形——mono、13px、行高 1.6、`white-space: pre`，
 *   换行开时 `pre-wrap + break-word`；文本模式按行一 div（
 *   `data-textpreview-line`，供后续"跳到某行"导航复用）。
 *
 * 格式分流：图片直显；html 沙箱 iframe（WebPreview 外壳）；pdf 交 WebView2
 * 内建阅读器（iframe）；音视频用原生 media；其余按文本/代码（`.cp-bare`
 * 的 CodePreview 或 DSH 式纯文本行）；含 NUL 或读成非法 UTF-8 才判二进制。
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, FileCode2, FolderOpen, RefreshCw, Type, WrapText } from 'lucide-react'
import { CodePreview } from '@/components/preview/code-preview'
import { isCodePreviewFile, shikiLanguageForFilename } from '@/components/preview/code-language'
import { WebPreview } from '@/components/assistant-ui/elements/web-preview'
import { inTauri } from '@/lib/tauri-window'
import { fsOpenPath, fsReadDataUrl, fsRevealPath } from '@/lib/fs'
import { cn } from '@/lib/utils'

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp', 'avif'])
const HTML_EXTS = new Set(['html', 'htm'])
const PDF_EXTS = new Set(['pdf'])
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus'])
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'mkv'])

/**
 * 把 `data:<mime>;base64,<payload>` 解成 UTF-8 文本（不经 fetch）。
 *
 * 非 base64 的 data URL（`data:text/plain,hello`）直接取逗号后原文的
 * percent-decode 结果，保证两种形态都能读。
 */
function decodeDataUrlText(dataUrl: string): string {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) throw new Error('不是合法的 data URL')
  const meta = dataUrl.slice(0, comma)
  const payload = dataUrl.slice(comma + 1)
  if (!/;base64$/i.test(meta)) {
    return decodeURIComponent(payload)
  }
  const binary = atob(payload)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

type PreviewState =
  | { kind: 'loading' }
  | { kind: 'text'; text: string }
  | { kind: 'image'; url: string }
  | { kind: 'html'; html: string }
  | { kind: 'pdf'; url: string }
  | { kind: 'audio'; url: string }
  | { kind: 'video'; url: string }
  | { kind: 'binary'; reason: string }
  | { kind: 'error'; message: string }

/** 行尾工具钮（DSH `.tool` 同形：24×24、透明底、hover 染 --hover-wash）。 */
function ToolButton({
  label,
  onClick,
  active = false,
  children,
}: {
  label: string
  onClick: () => void
  active?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded text-(--text-2) transition-colors',
        'hover:bg-(--hover-wash) hover:text-(--text-1)',
        active && 'bg-(--select-wash) text-(--text-1)',
      )}
    >
      {children}
    </button>
  )
}

export function HermesPreviewPane({ filePath }: { filePath: string }) {
  const name = filePath.split('/').pop() ?? filePath
  const ext = useMemo(() => {
    const base = filePath.replace(/\\/g, '/').split('/').pop() ?? filePath
    return base.includes('.') ? base.split('.').pop()!.toLowerCase() : ''
  }, [filePath])
  const language = shikiLanguageForFilename(filePath)
  const codeCapable = isCodePreviewFile(filePath)
  const [state, setState] = useState<PreviewState>({ kind: 'loading' })
  /** 视图模式（宿主扩展）：代码高亮 ↔ 纯文本。默认按扩展名能不能高亮决定。 */
  const [view, setView] = useState<'code' | 'text'>(() => (codeCapable ? 'code' : 'text'))
  /** DSH `state.wrap`：默认关（`white-space: pre`），开 = pre-wrap。 */
  const [wrap, setWrap] = useState(false)
  /** 刷新计数（刷新钮 → 重读文件；不换文件重挂 iframe）。 */
  const [reloadKey, setReloadKey] = useState(0)
  /** 打开/定位失败原文（可见，不静默）。 */
  const [actionError, setActionError] = useState<string | null>(null)

  // 换文件 = 视图模式回到该文件的默认（面板同实例复用时不能把上一个文件的
  // 选择带过来）。
  useEffect(() => {
    setView(codeCapable ? 'code' : 'text')
  }, [filePath, codeCapable])

  useEffect(() => {
    let dead = false
    setState({ kind: 'loading' })
    setActionError(null)
    if (!filePath) return
    void (async () => {
      try {
        const dataUrl = await fsReadDataUrl(filePath)
        if (dead) return
        if (IMAGE_EXTS.has(ext)) {
          setState({ kind: 'image', url: dataUrl })
        } else if (PDF_EXTS.has(ext)) {
          setState({ kind: 'pdf', url: dataUrl })
        } else if (AUDIO_EXTS.has(ext)) {
          setState({ kind: 'audio', url: dataUrl })
        } else if (VIDEO_EXTS.has(ext)) {
          setState({ kind: 'video', url: dataUrl })
        } else {
          // 文本一律从 data URL **本地解码**，不走 `fetch(dataUrl)`。
          // 2026-11-27 用户实报「点文件后面板显示文件读取失败：Failed to fetch」：
          // WebView2 对 data: URL 的 fetch 在部分长度/编码下直接 reject
          // （CSP 与 URL 解析都可能参与），而这里的数据本来就已经在手上了，
          // 再绕一圈网络栈只会多一个失败点。
          let text: string
          try {
            text = decodeDataUrlText(dataUrl)
          } catch (error) {
            // 解码失败分两种：真二进制（非法 UTF-8/含 NUL）与真错误。fatal
            // decoder 的 TypeError = 非法 UTF-8；据此给"二进制"而不是"读取失败"。
            if (error instanceof TypeError) {
              setState({ kind: 'binary', reason: '内容不是 UTF-8 文本（可能是二进制文件）' })
              return
            }
            throw error
          }
          if (dead) return
          if (text.includes('\u0000')) {
            setState({ kind: 'binary', reason: '内容含 NUL 字节（二进制文件）' })
            return
          }
          if (HTML_EXTS.has(ext)) {
            setState({ kind: 'html', html: text })
          } else {
            setState({ kind: 'text', text })
          }
        }
      } catch (error) {
        // 禁止兜底：读失败 ≠ 二进制，错误原文可见（此前误标成"二进制文件"）。
        const message = error instanceof Error ? error.message : String(error)
        console.error('文件预览读取失败', filePath, error)
        if (!dead) setState({ kind: 'error', message })
      }
    })()
    return () => {
      dead = true
    }
  }, [filePath, ext, reloadKey])

  /** 用默认程序打开（宿主扩展；DSH 没有这个入口）。 */
  const openWithSystem = useCallback(() => {
    setActionError(null)
    if (!inTauri) {
      console.error('[preview] 非 Tauri 环境没有"用默认程序打开"通道')
      setActionError('当前环境不支持用默认程序打开')
      return
    }
    void fsOpenPath(filePath).catch((e) => {
      console.error('[preview] 用默认程序打开失败', filePath, e)
      setActionError(e instanceof Error ? e.message : String(e))
    })
  }, [filePath])

  /** 在资源管理器中定位。 */
  const revealInExplorer = useCallback(() => {
    setActionError(null)
    if (!inTauri) {
      console.error('[preview] 非 Tauri 环境没有"在文件管理器中定位"通道')
      setActionError('当前环境不支持在文件管理器中定位')
      return
    }
    void fsRevealPath(filePath).catch((e) => {
      console.error('[preview] 在文件管理器中定位失败', filePath, e)
      setActionError(e instanceof Error ? e.message : String(e))
    })
  }, [filePath])

  /** html 预览的外开 = 用系统默认程序打开（默认关联 = 浏览器）。
   *  `fs_open_url` 只放 http/https（防协议注入），本地文件不走它。 */
  const openExternal = openWithSystem

  const textState = state.kind === 'text' ? state : null
  const canToggleView = textState !== null && language !== ''
  const showWrap = (textState !== null && view === 'text') || state.kind === 'html'

  return (
    <div className="flex h-full min-h-0 flex-col" data-slot="preview-pane">
      {/* 路径行（DSH `.header`：flex 0 0 auto + 行尾工具钮 + 0.5px 下边线，
          没有卡片、没有底色） */}
      <div className="flex flex-none items-center gap-1 border-b border-(--stroke-soft) py-[3px] ps-2.5 pe-1.5">
        <span
          className="min-w-0 flex-1 truncate text-xs text-(--text-3)"
          title={filePath}
          data-slot="preview-path"
        >
          {filePath}
        </span>
        {showWrap && (
          <ToolButton
            label={wrap ? '关闭自动换行' : '自动换行'}
            active={wrap}
            onClick={() => setWrap((w) => !w)}
          >
            <WrapText className="size-[var(--size-icon-sm)]" />
          </ToolButton>
        )}
        {canToggleView && (
          <ToolButton
            label={view === 'code' ? '当前：代码高亮（点击切换纯文本）' : '当前：纯文本（点击切换代码高亮）'}
            active={view === 'code'}
            onClick={() => setView((v) => (v === 'code' ? 'text' : 'code'))}
          >
            {view === 'code' ? (
              <FileCode2 className="size-[var(--size-icon-sm)]" />
            ) : (
              <Type className="size-[var(--size-icon-sm)]" />
            )}
          </ToolButton>
        )}
        <ToolButton label="重新加载" onClick={() => setReloadKey((k) => k + 1)}>
          <RefreshCw className="size-[var(--size-icon-sm)]" />
        </ToolButton>
        <ToolButton label="用默认程序打开" onClick={openWithSystem}>
          <ExternalLink className="size-[var(--size-icon-sm)]" />
        </ToolButton>
        <ToolButton label="在文件管理器中显示" onClick={revealInExplorer}>
          <FolderOpen className="size-[var(--size-icon-sm)]" />
        </ToolButton>
      </div>
      {actionError && (
        <div className="flex-none border-b border-(--stroke-soft) px-2.5 py-1.5 text-xs text-destructive">
          {actionError}
        </div>
      )}
      {/* html 预览：外壳用官方 elements/web-preview（跟 aui 上游走）——
          刷新钮 = 重读文件（reloadKey），地址条显示文件路径，外开走
          fs_open_url。加载/读错时外壳保持在场（loading 遮罩/错误面）。 */}
      {HTML_EXTS.has(ext) && (
        <WebPreview
          className="h-full min-h-0 flex-1 rounded-none shadow-none"
          loading={state.kind === 'loading'}
          origin={filePath}
          onOpenExternal={openExternal}
          onReload={() => setReloadKey((k) => k + 1)}
        >
          {state.kind === 'html' && (
            <iframe
              // 沙箱文档用自己的默认底色（白）——显式给白底是刻意的：
              // 无样式的用户 HTML 在深色主题下若不铺白底会变成黑底黑字。
              className="h-full min-h-0 w-full border-0 bg-white"
              sandbox=""
              srcDoc={state.html}
              title={name}
            />
          )}
          {state.kind === 'error' && (
            <div className="p-3 text-xs text-destructive">文件读取失败：{state.message}</div>
          )}
        </WebPreview>
      )}
      {!HTML_EXTS.has(ext) && (
        <div className="min-h-0 flex-1 overflow-hidden">
          {state.kind === 'loading' && <div className="p-3 text-xs text-(--text-4)">加载中…</div>}
          {state.kind === 'image' && (
            <div className="h-full overflow-auto p-3">
              <img alt={name} className="max-w-full" src={state.url} />
            </div>
          )}
          {state.kind === 'pdf' && (
            // WebView2 自带 PDF 阅读器：iframe 直接喂 data URL。
            <iframe
              className="h-full w-full border-0 bg-white"
              src={state.url}
              title={name}
            />
          )}
          {state.kind === 'audio' && (
            <div className="p-3">
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <audio className="w-full" controls src={state.url} />
            </div>
          )}
          {state.kind === 'video' && (
            <div className="h-full overflow-auto p-3">
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <video className="max-h-full max-w-full" controls src={state.url} />
            </div>
          )}
          {textState && view === 'code' && (
            <CodePreview bare language={language} text={textState.text} />
          )}
          {textState && view === 'text' && (
            <div
              data-slot="preview-text-body"
              className={cn(
                'h-full overflow-auto py-2.5 font-mono text-[13px] leading-[1.6] text-(--text-1)',
                wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre',
              )}
            >
              {/* DSH `.line`：逐行一 div（后续"跳到某行"导航的锚点） */}
              {textState.text.split('\n').map((line, index) => (
                <div key={index} className="px-2.5" data-preview-line={index + 1}>
                  {line}
                </div>
              ))}
            </div>
          )}
          {state.kind === 'error' && (
            <div className="p-3 text-xs text-destructive">文件读取失败：{state.message}</div>
          )}
          {state.kind === 'binary' && (
            <div className="flex flex-col gap-2 p-3 text-xs text-(--text-4)">
              <span>二进制文件，不支持预览（{state.reason}）。</span>
              <span>可用上方「用默认程序打开」或「在文件管理器中显示」。</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
