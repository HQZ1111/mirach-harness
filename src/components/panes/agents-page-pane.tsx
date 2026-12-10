/** 「Agents 管理」页（新版 hermes agent 页的宿主挂载，2026-12-10）。
 *  `/profiles` = AgentDirectory；带 `?agentProfile=` = 该 agent 的设置页
 *  （AgentSettingsView，owner 已按 route 解析）。 */
import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { HostPage } from '@/components/layout/host-page'
import { mainViewStore } from '@/components/panes/main-view-store'
import { AgentDirectory } from '@/hermes-mirror/app/agent-settings/directory'
import { AgentSettingsView } from '@/hermes-mirror/app/agent-settings/index'
import { agentRouteOwner } from '@/hermes-mirror/app/agent-settings/overview-queries'
import { I18nProvider } from '@/hermes-mirror/i18n'
import { RouteTileContext } from '@/hermes-mirror/app/overlays/overlay-view'
import { queryClient } from '@/hermes-shim/lib/query-client'

import '@/hermes-mirror/app/agent-settings/agent-settings.css'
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

export function AgentsPagePane() {
  const { search } = useLocation()
  const navigate = useNavigate()
  const params = new URLSearchParams(search)
  const profile = params.get('agentProfile')

  useEffect(() => {
    const root = document.documentElement
    const had = root.dataset.shell
    root.dataset.shell = 'portal'
    return () => {
      if (had === undefined) delete root.dataset.shell
      else root.dataset.shell = had
    }
  }, [])

  const close = () => mainViewStore.getState().showChat()

  return (
    <HostPage bare className="host-page--library">
      <QueryClientProvider client={queryClient}>
        <I18nProvider initialLocale={hostLocale()}>
          <RouteTileContext.Provider value>
            {profile ? (
              <AgentSettingsView
                key={JSON.stringify([params.get('connection'), profile])}
                onClose={() => navigate('/profiles')}
                owner={agentRouteOwner(params.get('connection') || undefined, profile)}
              />
            ) : (
              <AgentDirectory onClose={close} />
            )}
          </RouteTileContext.Provider>
        </I18nProvider>
      </QueryClientProvider>
    </HostPage>
  )
}
