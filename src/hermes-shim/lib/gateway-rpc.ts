import { JSON_RPC_METHOD_NOT_FOUND } from '@hermes/shared'
export function isOutOfSyncRpcParams(error: Error | string): boolean {
  return /out of sync \(different versions\)/i.test(error.toString())
}




