// Plugin SDK surface (moved out of the old mirror tree, 2026-12-11): the desktop
// contract is the single implementation; the host's `host` overrides its gateway
// `host` because this app has no Hermes gateway connection.
export * from './desktop-contract'

export { host } from './host'
