/**
 * `@/store/plugin-catalog-install` — the catalog pick's path into the install
 * dialog, VERBATIM upstream logic.
 *
 * Upstream resolves a curated-catalog pick to the pinned install request and
 * hands it to `openPluginInstallRequest`. The host has no installer (pi's
 * extensions are manifest directories under `.pi/extensions/<id>/`, loaded at
 * session start), so `openPluginInstallRequest` records the request and the
 * dialog it would open is absent — the same "not available here" surface the
 * rest of the plugin tab uses. Keeping upstream's resolution logic (already
 * installed? → success toast, otherwise build the request) means the moment a
 * real installer lands, this file needs no rewrite.
 */

import { translateNow } from '@/hermes-mirror/i18n'
import type { PluginCatalogEntry } from '@/hermes-shim/lib/plugin-catalog'

import { $agentPlugins } from './agent-plugins'
import { notify } from './notifications'
import { openPluginInstallRequest, type PluginInstallRequest } from './plugin-install-request'

export function openCatalogPluginInstall(
  entry: PluginCatalogEntry,
  profile: null | string,
  options: Pick<PluginInstallRequest, 'stayAfterInstall' | 'tier' | 'title'> = {}
): void {
  const existing = $agentPlugins.get().find(row => row.catalog_name === entry.name || row.name === entry.name)

  if (existing && !existing.update_available) {
    notify({ kind: 'success', message: translateNow('skills.plugins.alreadyInstalled', entry.name) })

    return
  }

  openPluginInstallRequest({
    catalogName: entry.name,
    profile,
    repo: entry.subdir ? `${entry.repo}#${entry.subdir}` : entry.repo,
    sha: entry.sha,
    summary: entry.summary,
    tier: entry.tier,
    ...options
  })
}

/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  requestPluginCatalogInstallFromDeepLink
} from '@/hermes-mirror/store/plugin-catalog-install'
