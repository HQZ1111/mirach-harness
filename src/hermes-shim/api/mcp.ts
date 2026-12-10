/**
 * `@/api/mcp` shim — MCP server reads/writes.
 *
 * Upstream REST calls against the hermes backend's MCP endpoints. Host: pi's MCP
 * config lives in .pi/mcp.json (project) / ~/.pi/agent/mcp.json (global), reached
 * through `pi_mcp_*` IPC. `hermes.ts` owns the mapping; this file keeps the
 * signatures the mirrored code imports directly.
 *
 * `mcpOAuthRpc` has no counterpart: pi's MCP config has no OAuth dashboard flow
 * (that is hermes' managed-connector feature), so the factory returns a requester
 * that fails loudly — the tab's "authenticate" action is real upstream and must
 * not silently no-op here.
 */


export interface McpTestResult {
  error?: string
  ok: boolean
  prompts?: number
  resources?: number
  tools: { annotations?: unknown; description: string; name: string; schema_chars?: number }[]
}

export interface McpOAuthFlow {
  authorization_url: null | string
  error: null | string
  flow_id: string
  server_name: string
  status: 'approved' | 'authorization_required' | 'error' | 'starting'
  tools?: { description: string; name: string }[]
}



export function mcpOAuthRpc(_scope?: import('@/hermes-shim/api/client').ProfileScope) {
  return async <T>(_action: 'callback' | 'cancel' | 'poll' | 'start', _params: Record<string, unknown>): Promise<T> => {
    throw new Error('MCP OAuth 流程在本宿主不存在：pi 的 MCP 配置没有托管连接器/OAuth 面板')
  }
}


/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  testMcpServer,
  saveMcpServerEnabled,
  saveMcpServerTools,
  saveMcpServers,
  listMcpServers,
  setMcpServerEnabled
} from '@/hermes-mirror/api/mcp'
export type {
  McpToolAnnotations,
  McpServerToolsFilterPayload
} from '@/hermes-mirror/api/mcp'
