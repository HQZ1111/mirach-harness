import { compactNumber } from '@hermes/shared'

import { getUsageAnalytics, type McpTestResult, type ProfileScope } from '@/hermes-shim/hermes'
import type { Translations } from '@/hermes-mirror/i18n'
import { estimateServerTokens, serverUsageCount } from '@/hermes-mirror/lib/mcp-cost'
import { NEEDS_AUTH_RE } from '@/hermes-mirror/lib/mcp-probe-cache'
import { type McpServerEntry, serverEnabled } from '@/hermes-mirror/lib/mcp-servers'
import { countEnabledTools } from '@/hermes-mirror/lib/mcp-tool-filter'

export const MCP_CATALOG_KEY = ['mcp-catalog'] as const

export type Probe = McpTestResult | 'probing'

export type ServerStatus = 'error' | 'needs-auth' | 'off' | 'ok' | 'probing' | 'unknown'

export const okProbe = (probe: Probe | undefined): McpTestResult | null =>
  probe && probe !== 'probing' && probe.ok ? probe : null

export interface ServerCost {
  tokens: null | number
  uses: null | number
}

export const MCP_USAGE_TTL_MS = 10 * 60_000
const mcpUsageCache = new Map<string, { at: number; value: Record<string, number> }>()

export async function loadMcpUsage(
  scopeKey: string,
  scopeProfile: ProfileScope
): Promise<null | Record<string, number>> {
  const cached = mcpUsageCache.get(scopeKey)

  if (cached && Date.now() - cached.at < MCP_USAGE_TTL_MS) {
    return cached.value
  }

  try {
    const analytics = await getUsageAnalytics(30, scopeProfile)
    const value = Object.fromEntries((analytics.tools ?? []).map(entry => [entry.tool, entry.count]))
    mcpUsageCache.set(scopeKey, { at: Date.now(), value })

    return value
  } catch {
    return null
  }
}

export function statusOf(server: McpServerEntry, probe: Probe | undefined): ServerStatus {
  if (!serverEnabled(server)) {
    return 'off'
  }

  if (probe === 'probing') {
    return 'probing'
  }

  if (!probe) {
    return 'unknown'
  }

  if (probe.ok) {
    return 'ok'
  }

  return NEEDS_AUTH_RE.test(probe.error ?? '') ? 'needs-auth' : 'error'
}
export function canAuthenticate(server: McpServerEntry, status: ServerStatus): boolean {
  const hasHeaderAuth = server.headers instanceof Object

  return (
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- SAFETY: `server` is a hand-editable mcp.json entry; this is where its `url` becomes a string.
    typeof server.url === 'string' &&
    !hasHeaderAuth &&
    (server.auth === 'oauth' ? status === 'needs-auth' || status === 'error' : !server.auth && status === 'needs-auth')
  )
}

export function serverCost(
  server: McpServerEntry,
  probe: Probe | undefined,
  name: string,
  toolCalls30d: null | Record<string, number>
): ServerCost {
  const ok = okProbe(probe)

  return {
    tokens: ok ? estimateServerTokens(server, ok.tools) : null,
    uses: toolCalls30d ? serverUsageCount(name, toolCalls30d) : null
  }
}
