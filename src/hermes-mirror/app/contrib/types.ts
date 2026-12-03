import type { useGatewayRequest } from '../gateway/hooks/use-gateway-request'

/** Imperative gateway request bound to one wire (used by background sync). */
export type GatewayRequester = ReturnType<typeof useGatewayRequest>['requestGateway']
