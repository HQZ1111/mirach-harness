/**
 * 「消息平台」页（hermes MessagingView 的宿主挂载点，2026-12-10）。
 *
 * 引擎没有连接器进程：数据面由 `hermes-shim/hermes.ts` 的本地目录 +
 * localStorage 凭据实现（卡片、表单、启停可用；`gateway_running` 恒
 * false，真正的收发待引擎接线）。页面骨架与 Library 同一套 portal
 * 令牌 + `data-shell=portal` 门控。
 */
import { QueryClientProvider } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useEffect } from 'react'

import { HostPage, HostPageHead } from '@/components/layout/host-page'
import { ensureCapabilitiesWiring } from '@/components/panes/capabilities-pane'
import { mainViewStore } from '@/components/panes/main-view-store'
import { MessagingView } from '@/hermes-mirror/app/messaging'
import { I18nProvider } from '@/hermes-mirror/i18n'
import { $shellChoice } from '@/hermes-mirror/store/shell-variant'
import { queryClient } from '@/hermes-shim/lib/query-client'

import '@/hermes-mirror/app/redesign/tokens/index.css'
import '@/hermes-mirror/app/redesign/portal-pages.css'

function hostLocale(): 'en' | 'zh' {
  try {
    return new URLSearchParams(window.location.search).get('lang') === 'en' ||
      localStorage.getItem('mirach:locale') === 'en'
      ? 'en'
      : 'zh'
  } catch {
    return 'zh'
  }
}

export function MessagingPane() {
  ensureCapabilitiesWiring()

  useEffect(() => {
    // 页面期间强制 portal 呈现（新 MessagingPortal/Apps 形态）；卸载还原选择。
    const previousShell = $shellChoice.get()
    $shellChoice.set(true)
    const root = document.documentElement
    const had = root.dataset.shell
    root.dataset.shell = 'portal'
    return () => {
      $shellChoice.set(previousShell)
      if (had === undefined) delete root.dataset.shell
      else root.dataset.shell = had
    }
  }, [])

  return (
    <HostPage
      band={
        <button
          aria-label="关闭消息平台"
          className="inline-flex size-7 items-center justify-center rounded-md text-(--ui-text-secondary) hover:bg-(--hover-wash) hover:text-(--ui-text-primary)"
          onClick={() => mainViewStore.getState().showChat()}
          type="button"
        >
          <X className="size-[var(--size-icon-sm)]" />
        </button>
      }
      bare
      className="host-page--library host-page--messaging"
    >
      <HostPageHead
        description="通过你常用的聊天应用联系智能体。Telegram / QQ / 钉钉 / 微信（本地桥）为真连接；Slack / Discord / WhatsApp 先保存凭据。"
        title="消息平台"
      />
      <QueryClientProvider client={queryClient}>
        <I18nProvider initialLocale={hostLocale()}>
          <MessagingView embedded />
        </I18nProvider>
      </QueryClientProvider>
    </HostPage>
  )
}
