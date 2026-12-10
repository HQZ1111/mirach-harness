import { JSON_RPC_METHOD_NOT_FOUND } from '@hermes/shared'
export function isOutOfSyncRpcParams(error: Error | string): boolean {
  return /out of sync \(different versions\)/i.test(error.toString())
}





/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  isMissingRpcMethod,
  isMissingRestEndpoint,
  isUnroutedRestPath,
  isOfflineMaintenance,
  isMissingPendingPromptRequest,
  isBusySessionModelSwitch,
  gatewayRefusalDetail
} from '@/hermes-mirror/lib/gateway-rpc'
