/**
 * 引擎（宿主专属页，2026-11-29 从「核心连接」拆出）。
 *
 * 为什么单独一页：用户实拍对比 hermes 网关页后指出宿主版"比它多了很多的
 * 东西"——AG-UI 端点是宿主引擎的只读状态（hermes local 模式没有对应
 * 表单），「启动与连接」是宿主首启连接向导的重开入口。这些不属于
 * hermes 的 `gateway-settings` 页，拆到本页后「核心连接」只剩 hermes
 * 原版内容（岛屿卡片形态由设置壳的 `.set-section` 提供）。
 *
 * 页面 = 两张岛卡：
 *   1. AG-UI 端点（只读：监听地址 / 协议版本 / 访问 token + 复制）；
 *   2. 引擎网络（settings.json 顶层 HTTP 键 + 终端执行）由
 *      `settings-overlay.tsx` 在本组件之后渲染——那段表单与安全页共享
 *      settings 文档状态，留在同一文件里接。
 */
import { useCallback, useEffect, useState } from 'react'
import { useHostT } from '@/i18n/host'
import { invoke } from '@tauri-apps/api/core'

import { inTauri } from '@/lib/tauri-window'

/** `get_agui_endpoint` 返回形状（Rust 侧 agui::AguiState::endpoint）。 */
interface AguiEndpoint {
  port: number
  token: string
  version: string
}

/** 端点位文案（宿主词汇；端点/复制相关串沿用核心连接节的既有用词）。 */
const G = {
  accessToken: '访问 token',
  copyEndpoint: '复制端点',
  copyEndpointDone: '端点已复制到剪贴板',
  copyToken: '复制 token',
  copyTokenDone: 'token 已复制到剪贴板',
  endpointHint:
    '引擎在启动时绑定 127.0.0.1:0（随机端口）并生成访问 token；事件流与会话控制都走这个本地端点。它不对外网开放，也没有可改的配置——这里只读展示。',
  endpointTitle: 'AG-UI 端点',
  hideToken: '隐藏 token',
  listenAddr: '监听地址',
  loading: '加载中…',
  protoVersion: '协议版本',
  showToken: '显示 token',
  statusLabel: '连接状态',
} as const

/** IPC 失败 → 用户能看懂的一句话（只翻译不吞错；铁律 12）。 */
function describeIpcError(e: unknown): string {
  if (!inTauri) {
    return '浏览器直开模式：没有桌面宿主后端，设置项不可读写（打包后的桌面应用里可用）'
  }
  return e instanceof Error ? e.message : String(e)
}

export function EngineSettings() {
  const t = useHostT()
  // AG-UI 端点（null = 载入中，可见状态；错误红条 + console.error，不静默）
  const [endpoint, setEndpoint] = useState<AguiEndpoint | null>(null)
  const [endpointError, setEndpointError] = useState<string | null>(null)
  const [tokenShown, setTokenShown] = useState(false)

  // 复制反馈：端点/token 一组（失败 console.error + 红条，铁律 12）。
  const [endpointCopied, setEndpointCopied] = useState<string | null>(null)
  const [endpointCopyError, setEndpointCopyError] = useState<string | null>(null)

  // 「启动与连接」= 重开首启选择屏（hermes first-run setup gate 的宿主对偶
  // `pi_bootstrap_reset`）：写哨兵并向所有窗口广播 `setup-choice active:true`。
  const [reopenState, setReopenState] = useState<{ busy: boolean; message: string | null; error: string | null }>(
    { busy: false, message: null, error: null },
  )
  const onReopenStartupChoice = useCallback(() => {
    setReopenState({ busy: true, message: null, error: null })
    void invoke('pi_bootstrap_reset')
      .then(() => setReopenState({ busy: false, message: t('已在主窗口打开「启动与连接」选择'), error: null }))
      .catch((e) => {
        console.error('[engine] 重开启动连接选择失败', e)
        setReopenState({ busy: false, message: null, error: describeIpcError(e) })
      })
  }, [])

  // 端点发现（宿主绑定 127.0.0.1:0 后经 IPC 下发；主动拉取避免启动竞态）。
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const ep = await invoke<AguiEndpoint>('get_agui_endpoint')
        if (!cancelled) {
          setEndpoint(ep)
          setEndpointError(null)
        }
      } catch (e) {
        console.error('[engine] AG-UI 端点获取失败', e)
        if (!cancelled) setEndpointError(describeIpcError(e))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // async 包一层：clipboard 不可用（非安全上下文）时 writeText 的同步
  // throw 也变成 rejection，统一走调用方的 .catch（不会炸出点击处理器）。
  const copyText = useCallback(async (text: string): Promise<void> => {
    await navigator.clipboard.writeText(text)
  }, [])

  const onCopyEndpoint = useCallback(() => {
    if (endpoint === null) return
    void copyText(`http://127.0.0.1:${endpoint.port}`)
      .then(() => {
        setEndpointCopied(t(G.copyEndpointDone))
        setEndpointCopyError(null)
      })
      .catch((e: unknown) => {
        console.error('[engine] 端点复制失败', e)
        setEndpointCopied(null)
        setEndpointCopyError(describeIpcError(e))
      })
  }, [copyText, endpoint])

  const onCopyToken = useCallback(() => {
    if (endpoint === null) return
    void copyText(endpoint.token)
      .then(() => {
        setEndpointCopied(t(G.copyTokenDone))
        setEndpointCopyError(null)
      })
      .catch((e: unknown) => {
        console.error('[engine] token 复制失败', e)
        setEndpointCopied(null)
        setEndpointCopyError(describeIpcError(e))
      })
  }, [copyText, endpoint])

  return (
    <section className="set-section">
      <div>
        <h4 className="set-sub-title">{t(G.endpointTitle)}</h4>
        <p className="set-hint">{t(G.endpointHint)}</p>
        {endpointError !== null && <div className="set-err">{endpointError}</div>}
        {endpoint === null && endpointError === null && (
          <span className="set-file-missing">{t(G.loading)}</span>
        )}
        {endpoint !== null && (
          <>
            <div className="set-row">
              <span className="set-row-provider">{t(G.statusLabel)}</span>
              <span className="set-row-ok">{t('已连接 ✓')}</span>
              <span className="set-row-source">
                {t('引擎随应用启动并在本机监听（端点由宿主进程下发）')}
              </span>
            </div>
            <dl className="set-about-defs">
              <dt>{t(G.listenAddr)}</dt>
              <dd className="set-code">{`127.0.0.1:${endpoint.port}`}</dd>
              <dt>{t(G.protoVersion)}</dt>
              <dd className="set-code">{endpoint.version}</dd>
              <dt>{t(G.accessToken)}</dt>
              <dd className="set-row-env">
                {tokenShown ? endpoint.token : `${endpoint.token.slice(0, 6)}••••••••`}
              </dd>
            </dl>
            <div className="set-actions">
              <button className="set-btn" onClick={() => setTokenShown((v) => !v)} type="button">
                {tokenShown ? t(G.hideToken) : t(G.showToken)}
              </button>
              <button className="set-btn" onClick={onCopyEndpoint} type="button">
                {t(G.copyEndpoint)}
              </button>
              <button className="set-btn" onClick={onCopyToken} type="button">
                {t(G.copyToken)}
              </button>
              {endpointCopied !== null && <span className="set-saved">{endpointCopied}</span>}
            </div>
            {endpointCopyError !== null && <div className="set-err">{endpointCopyError}</div>}
          </>
        )}
      </div>

      {/* 宿主专属入口：重开启动页连接向导（向导本体 = Mirach 安装浮层的
          setup-choice 屏）。 */}
      <div className="set-actions">
        <button
          className="set-btn"
          disabled={reopenState.busy}
          onClick={onReopenStartupChoice}
          style={{ whiteSpace: 'nowrap' }}
          type="button"
        >
          {t('启动与连接')}
        </button>
      </div>
      {reopenState.message !== null && <p className="set-saved">{reopenState.message}</p>}
      {reopenState.error !== null && <p className="set-err">{reopenState.error}</p>}
    </section>
  )
}
