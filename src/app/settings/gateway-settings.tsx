/**
 * 网关连接（宿主页，2026-11-29 换壳）。
 *
 * 主体 = 镜像移植页 `@/hermes-mirror/app/settings/gateway-settings.tsx`
 * （hermes `apps/desktop/src/app/settings/gateway-settings.tsx` 的逐字拷贝，
 * 已裁剪云 / 托管更新 / 钥匙串开关 / 深链 / Webapp 回退；连接模式卡、远程
 * 表单、SSH 表单、保存/测试、诊断行、连接注册表都在那一份里）。
 *
 * 本文件只保留宿主专属块（顺序在移植页内容之后）：
 *   · 「AG-UI 端点」——宿主引擎随应用启动、绑定 127.0.0.1:0 + 自动生成
 *     token，端点经 IPC `get_agui_endpoint` 下发；hermes 的 local 模式没有
 *     对应表单，这个只读状态块是它的宿主等价物。
 *   · 「启动与连接」/「管理连接」按钮——启动页的连接入口，以及滚动到移植页
 *     底部的连接注册表（锚点 id = `gateway-connections-registry`）。
 *   · 「引擎网络」（rpi settings.json 的 HTTP 面）由 settings-overlay 紧接
 *     本组件之后渲染，不在本文件。
 *
 * 旧的自造部分（四模式卡 + 连接注册表读数 + 诊断复制路径）随换壳删除：
 * 模式卡 / 注册表 / 诊断行现在都是 hermes 移植页的原语。
 */

import { useCallback, useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

import { ensureCapabilitiesWiring } from '@/components/panes/capabilities-pane'
import { hostLocale } from '@/components/panes/plugin-pane'
import { ConnectionsRegistrySection } from '@/hermes-mirror/app/settings/connections-registry'
import { GatewaySettings as PortedGatewaySettings } from '@/hermes-mirror/app/settings/gateway-settings'
import { I18nProvider } from '@/hermes-mirror/i18n'
import { inTauri } from '@/lib/tauri-window'

/** `get_agui_endpoint` 返回形状（Rust 侧 agui::AguiState::endpoint）。 */
interface AguiEndpoint {
  port: number
  token: string
  version: string
}

/**
 * AG-UI 端点块的界面文案（宿主词汇）。端点/复制相关串沿用
 * settings-overlay.tsx 核心连接节的既有用词。
 */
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

/**
 * IPC 失败 → 用户能看懂的一句话（与 settings-overlay.tsx 的同名函数同语义；
 * 独立成局部函数，避免组件文件反向依赖浮层文件）。浏览器直开
 * （inTauri === false）时每个 invoke 都抛
 * `TypeError: Cannot read properties of undefined (reading 'invoke')`——
 * 翻译成「没有桌面宿主后端」。只翻译不吞错：原始错误已由调用点的
 * console.error 打出（铁律 12）。
 */
function describeIpcError(e: unknown): string {
  if (!inTauri) {
    return '浏览器直开模式：没有桌面宿主后端，设置项不可读写（打包后的桌面应用里可用）'
  }
  return e instanceof Error ? e.message : String(e)
}

// 镜像移植页依赖宿主桥（`window.hermesDesktop.*`）与连接注册表 store——先把桥
// 装齐（幂等；与 cron-pane 同一套 ensureCapabilitiesWiring）。
ensureCapabilitiesWiring()

export function GatewaySettings() {
  // AG-UI 端点（null = 载入中，可见状态；错误红条 + console.error，不静默）
  const [endpoint, setEndpoint] = useState<AguiEndpoint | null>(null)
  const [endpointError, setEndpointError] = useState<string | null>(null)
  const [tokenShown, setTokenShown] = useState(false)

  // 复制反馈：端点/token 一组（失败 console.error + 红条，铁律 12）。
  const [endpointCopied, setEndpointCopied] = useState<string | null>(null)
  const [endpointCopyError, setEndpointCopyError] = useState<string | null>(null)

  // 「启动与连接」= 重开首启选择屏（hermes first-run setup gate 的宿主对偶
  // `pi_bootstrap_reset`）：删掉本机的启动选择记录，并向**所有窗口**广播
  // `setup-choice active:true` —— 主窗的安装浮层据此弹出（设置窗自己不开浮层）。
  const [reopenState, setReopenState] = useState<{ busy: boolean; message: string | null; error: string | null }>(
    { busy: false, message: null, error: null },
  )
  const onReopenStartupChoice = useCallback(() => {
    setReopenState({ busy: true, message: null, error: null })
    void invoke('pi_bootstrap_reset')
      .then(() => setReopenState({ busy: false, message: '已在主窗口打开「启动与连接」选择', error: null }))
      .catch((e) => {
        console.error('[gateway] 重开启动连接选择失败', e)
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
        console.error('[gateway] AG-UI 端点获取失败', e)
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
        setEndpointCopied(G.copyEndpointDone)
        setEndpointCopyError(null)
      })
      .catch((e: unknown) => {
        console.error('[gateway] 端点复制失败', e)
        setEndpointCopied(null)
        setEndpointCopyError(describeIpcError(e))
      })
  }, [copyText, endpoint])

  const onCopyToken = useCallback(() => {
    if (endpoint === null) return
    void copyText(endpoint.token)
      .then(() => {
        setEndpointCopied(G.copyTokenDone)
        setEndpointCopyError(null)
      })
      .catch((e: unknown) => {
        console.error('[gateway] token 复制失败', e)
        setEndpointCopied(null)
        setEndpointCopyError(describeIpcError(e))
      })
  }, [copyText, endpoint])

  // 移植页底部的连接注册表由 `ConnectionsRegistrySection` 渲染，锚点 id 由
  // 移植页挂在包裹 div 上（见 mirror gateway-settings 的注释）。
  const scrollToRegistry = () => {
    document
      .getElementById('gateway-connections-registry')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      {/* hermes 网关连接页（镜像移植，含模式卡 / 远程 / SSH / 保存测试）。
          I18nProvider = 镜像页 useI18n 的上下文；initialLocale 跟随宿主语言
          （zh 默认）。**用 embedded + flow**：宿主的容器是设置页的流式滚动列
          （没有定高父级），h-full 形态会塌成 35px 内滚动 —— "两个页面叠加"
          （2026-11-29 用户报）。 */}
      <I18nProvider initialLocale={hostLocale()}>
        <PortedGatewaySettings embedded />
        {/* 连接注册表：上游把 embedded 视图里的注册表编辑器隐藏了（"不在
            connection-only 视图里挂注册表编辑器"），但宿主这边注册表是远端/
            SSH 连接的唯一管理面，而且宿主页的「管理连接」按这个 id 滚动 ——
            所以宿主把它补回在移植页下面（同一个 `gateway-connections-registry`
            锚点，和上游隐藏块用的 id 一致）。 */}
        <section className="set-section" id="gateway-connections-registry">
          <ConnectionsRegistrySection />
        </section>
      </I18nProvider>

      {/* 宿主专属：AG-UI 端点（hermes local 模式无表单字段，等价物 = 本块） */}
      <section className="set-section">
        <div>
          <h4 className="set-sub-title">{G.endpointTitle}</h4>
          <p className="set-hint">{G.endpointHint}</p>
          {endpointError !== null && <div className="set-err">{endpointError}</div>}
          {endpoint === null && endpointError === null && (
            <span className="set-file-missing">{G.loading}</span>
          )}
          {endpoint !== null && (
            <>
              <div className="set-row">
                <span className="set-row-provider">{G.statusLabel}</span>
                <span className="set-row-ok">已连接 ✓</span>
                <span className="set-row-source">
                  引擎随应用启动并在本机监听（端点由宿主进程下发）
                </span>
              </div>
              <dl className="set-about-defs">
                <dt>{G.listenAddr}</dt>
                <dd className="set-code">{`127.0.0.1:${endpoint.port}`}</dd>
                <dt>{G.protoVersion}</dt>
                <dd className="set-code">{endpoint.version}</dd>
                <dt>{G.accessToken}</dt>
                <dd className="set-row-env">
                  {tokenShown ? endpoint.token : `${endpoint.token.slice(0, 6)}••••••••`}
                </dd>
              </dl>
              <div className="set-actions">
                <button
                  className="set-btn"
                  onClick={() => setTokenShown((v) => !v)}
                  type="button"
                >
                  {tokenShown ? G.hideToken : G.showToken}
                </button>
                <button className="set-btn" onClick={onCopyEndpoint} type="button">
                  {G.copyEndpoint}
                </button>
                <button className="set-btn" onClick={onCopyToken} type="button">
                  {G.copyToken}
                </button>
                {endpointCopied !== null && <span className="set-saved">{endpointCopied}</span>}
              </div>
              {endpointCopyError !== null && (
                <div className="set-err">{endpointCopyError}</div>
              )}
            </>
          )}
        </div>

        {/* 宿主专属入口：启动页连接向导 / 滚动到连接注册表。
            向导本体 = hermes 安装浮层的 setup-choice 屏（自造启动页已删除）。 */}
        <div className="set-actions" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
          <button
            className="set-btn"
            disabled={reopenState.busy}
            onClick={onReopenStartupChoice}
            style={{ whiteSpace: 'nowrap' }}
            type="button"
          >
            启动与连接
          </button>
          <button className="set-btn" onClick={scrollToRegistry} style={{ whiteSpace: 'nowrap' }} type="button">
            管理连接
          </button>
        </div>
        {reopenState.message !== null && <p className="set-saved">{reopenState.message}</p>}
        {reopenState.error !== null && <p className="set-err">{reopenState.error}</p>}
      </section>
    </>
  )
}
