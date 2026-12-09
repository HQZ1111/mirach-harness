import { externalUrlTarget, LOCAL_CONNECTION_ID } from '@hermes/shared'

import type { HermesApiRequest } from '@/hermes-mirror/global'
import { BROWSER_BRIDGE_STUBS } from '@/hermes-mirror/lib/browser-bridge-stubs'
import { createBrowserClientLogs } from '@/hermes-mirror/lib/browser-client-logs'
import { createBrowserClipboardBridge } from '@/hermes-mirror/lib/browser-clipboard'
import { createBrowserCloudBridge } from '@/hermes-mirror/lib/browser-cloud'
import { createBrowserConnectionBridge } from '@/hermes-mirror/lib/browser-connection'
import { createBrowserDesktopPluginsBridge } from '@/hermes-mirror/lib/browser-desktop-plugins'
import { createBrowserFilesBridge } from '@/hermes-mirror/lib/browser-files'
import { WEBAPP_LAUNCH_REQUIRED } from '@/hermes-mirror/lib/browser-launch-session'
import { onBrowserFocusSession, showBrowserNotification } from '@/hermes-mirror/lib/browser-notifications'
import { createBrowserPreviewWatchBridge } from '@/hermes-mirror/lib/browser-preview-watch'
import { createBrowserProfileBridge } from '@/hermes-mirror/lib/browser-profile'
import { type BrowserSavedConnections, createBrowserSavedConnections } from '@/hermes-mirror/lib/browser-saved-connections'
import { browserFolderBasePath, createBrowserSettings } from '@/hermes-mirror/lib/browser-settings'
import { createBrowserTerminal } from '@/hermes-mirror/lib/browser-terminal'
import { browserApi, type BrowserBootstrap, browserBootstrap, ticketedWebsocketUrl } from '@/hermes-mirror/lib/browser-transport'
import { createBrowserUiPreferences } from '@/hermes-mirror/lib/browser-ui-preferences'
import { createBrowserUploadsBridge } from '@/hermes-mirror/lib/browser-uploads'
import { announceWebappWindow, createBrowserWindowOpener, sessionWindowTarget } from '@/hermes-mirror/lib/browser-window'
import { createBrowserZoom } from '@/hermes-mirror/lib/browser-zoom'
import { shellCopy } from '@/hermes-mirror/lib/shell-copy'
import { failDesktopBoot } from '@/hermes-mirror/store/boot'
import { $connection } from '@/hermes-mirror/store/session'
import { windowProfileOverride } from '@/hermes-mirror/store/windows'

import { resolveGatewayVersion } from '@/hermes-mirror/electron/gateway-version'
import { tagRegistrySessionResponse } from '@/hermes-mirror/electron/profile-session-routing'

/**
 * Install a capability-limited Desktop bridge when the real renderer is served
 * directly by Hermes' authenticated web server.
 *
 * Electron remains authoritative everywhere it exists: no injected dashboard
 * token means this is a normal Vite/Electron renderer, and an existing preload
 * bridge is never replaced. Browser-hosted mode maps the Desktop's backend
 * contract onto the same-origin /api + /api/ws surface and deliberately exposes
 * only safe browser equivalents for machine-level capabilities.
 */
/** The Webapp serves this machine's saved connections; the standalone dashboard does not. */
function savedConnectionsServed(): boolean {
  return (window as Window & { __HERMES_UI_SURFACE__?: string }).__HERMES_UI_SURFACE__ === 'webapp'
}

export function installBrowserDesktopBridge(): boolean {
  if (window.hermesDesktop) {
    return false
  }

  const bootstrap = browserBootstrap()

  if (!bootstrap) {
    return false
  }

  // A gated host's opener waits for this window to say it booted (createBrowserWindowOpener).
  if (!bootstrap.privateSession) {
    announceWebappWindow()
  }

  const api = <T>(request: HermesApiRequest) => browserApi<T>(bootstrap, request)

  // This machine's saved gateway connections (the list native Desktop keeps): each other gateway's
  // requests ride `/api/relay/<id>` on this origin (browser-saved-connections.ts). A host that does
  // not serve the list (the standalone dashboard) reaches only its own origin.
  const relays: BrowserSavedConnections | null = savedConnectionsServed()
    ? createBrowserSavedConnections({ api, bootstrap })
    : null

  const bootstrapFor = (connectionId?: null | string) => relays?.bootstrapFor(connectionId) ?? bootstrap
  const activeConnectionId = () => $connection.get()?.connectionId ?? LOCAL_CONNECTION_ID

  // A request names its connection; untagged, it goes to the one this window is on.
  const activeApi = <T>(request: HermesApiRequest) =>
    browserApi<T>(bootstrapFor(request.connectionId ?? activeConnectionId()), request)

  // Members with no connection of their own (host files, uploads) follow the window's connection.
  const activeBootstrap: BrowserBootstrap = {
    get authRequired() {
      return bootstrapFor(activeConnectionId()).authRequired
    },
    get basePath() {
      return bootstrapFor(activeConnectionId()).basePath
    },
    get privateSession() {
      return bootstrapFor(activeConnectionId()).privateSession
    },
    get token() {
      return bootstrapFor(activeConnectionId()).token
    }
  }

  // The renderer's REST door, owning session rows the way Electron's main process does: every row
  // this tab lists comes from the gateway the request went to, the source its sockets and new chats
  // already name (`local` for the one serving this page). An untagged listed row beside a `local`
  // new chat read as two owners, which split one gateway's sessions into an unowned group and a
  // `local` gateway group.
  const rendererApi = async <T>(request: HermesApiRequest): Promise<T> => {
    const owner = request.connectionId || LOCAL_CONNECTION_ID
    const response = await browserApi<T>(bootstrapFor(owner), request)

    return (request.method || 'GET').toUpperCase() === 'GET'
      ? (tagRegistrySessionResponse(request.path, response, owner) as T)
      : response
  }

  const currentProfile = () => $connection.get()?.profile?.trim() || windowProfileOverride()

  const objectUrls = new Set<string>()
  const previewUrls = new Set<string>()
  const clientLogs = createBrowserClientLogs()
  const previewWatch = createBrowserPreviewWatchBridge({
    api: activeApi,
    currentConnectionId: activeConnectionId,
    currentProfile
  })

  window.addEventListener(
    'beforeunload',
    () => {
      objectUrls.forEach(url => URL.revokeObjectURL(url))
      objectUrls.clear()
      previewUrls.clear()
    },
    { once: true }
  )

  const onPageHide = (event: PageTransitionEvent) => {
    if (event.persisted) {
      previewWatch.pause()

      return
    }

    previewWatch.dispose()
    window.removeEventListener('pagehide', onPageHide)
    window.removeEventListener('pageshow', onPageShow)
  }

  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) {
      previewWatch.resume()
    }
  }

  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', onPageShow)

  const openWindow = createBrowserWindowOpener({
    api,
    basePath: bootstrap.basePath,
    privateSession: bootstrap.privateSession
  })

  // Electron's opener rule: agent- or tool-supplied links must not run script
  // or custom schemes on this origin, whose cookie authenticates the API. A
  // `file:` URL names the server's disk, and this browser cannot open it.
  const openExternal = async (url: string) => {
    const target = externalUrlTarget(url)

    if (target?.kind === 'web') {
      window.open(target.url, '_blank', 'noopener,noreferrer')
    }
  }

  const uploads = createBrowserUploadsBridge({
    api: activeApi,
    assetsBasePath: bootstrap.basePath,
    bootstrap: activeBootstrap,
    currentProfile,
    objectUrls,
    previewUrls
  })

  const files = createBrowserFilesBridge({
    api: activeApi,
    bootstrap: activeBootstrap,
    bootstrapFor: relays ? bootstrapFor : undefined,
    currentProfile
  })

  const bridge: Window['hermesDesktop'] = {
    ...BROWSER_BRIDGE_STUBS,
    ...clientLogs.bridge,
    cloud: createBrowserCloudBridge({ api, relays }),
    ...createBrowserClipboardBridge({ saveBuffer: uploads.saveImageBuffer }),
    ...createBrowserConnectionBridge({ api, bootstrap, relays }),
    ...(relays ? { connections: relays.connections } : {}),
    ...files,
    ...previewWatch.bridge,
    ...createBrowserDesktopPluginsBridge({ api, files, previews: previewWatch.bridge }),
    ...uploads,
    api: rendererApi,
    // This renderer is built from the serving checkout, so its version is the
    // server's, read the way native Desktop reads its runtime's.
    getVersion: async () => ({
      appVersion: await resolveGatewayVersion(path => api({ path, timeoutMs: 5000 })),
      electronVersion: '',
      hermesRoot: '',
      nodeVersion: '',
      platform: 'browser'
    }),
    findInPage: async (query: string) => {
      const find = (window as Window & { find?: (value: string) => boolean }).find

      return { count: query && find?.call(window, query) ? 1 : 0 }
    },
    notify: async payload => showBrowserNotification(payload),
    // A browser has no idle clock that counts other apps; the reporter falls back to input in this tab.
    presence: {
      get: async () => ({ system: false, idleSeconds: null, locked: false, suspended: false, seq: 0, sampledAt: Date.now() }),
      onChange: () => () => undefined
    },
    onFocusSession: onBrowserFocusSession,
    openExternal,
    openPreviewInBrowser: async url => {
      // Only this install's sandbox wrappers may open as same-origin blobs.
      if (previewUrls.has(url)) {
        window.open(url, '_blank', 'noopener,noreferrer')
      } else {
        await openExternal(url)
      }
    },
    openSessionWindow: async (sessionId, opts) => {
      const target = sessionWindowTarget(window.location.href, sessionId, opts)

      if (!target) {
        return { error: 'invalid_session_id', ok: false }
      }

      const connectionId = opts?.connectionId?.trim() || ''

      if (connectionId && connectionId !== LOCAL_CONNECTION_ID) {
        if (!relays) {
          return {
            error: shellCopy({
              classic: 'A chat on another gateway opens in this tab, not in a new window.',
              redesign: 'A chat on another machine opens in this tab, not in a new window.'
            }),
            ok: false
          }
        }

        // Check the cached registry synchronously first so a warm click keeps
        // its user gesture before window.open; fall back to a read when cold.
        if (!relays.gateway(connectionId)) {
          try {
            await relays.gateways()
          } catch (error) {
            return { error: error instanceof Error ? error.message : String(error), ok: false }
          }
        }

        if (!relays.gateway(connectionId)) {
          return { error: `No connection with id "${connectionId}"`, ok: false }
        }
      }

      return openWindow(target)
    },
    settings: createBrowserSettings({ basePath: () => browserFolderBasePath(activeConnectionId()), currentProfile }),
    requestMicrophoneAccess: async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        return false
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach(track => track.stop())

      return true
    },
    terminal: createBrowserTerminal({
      basePath: bootstrap.basePath,
      currentProfile,
      currentConnection: activeConnectionId,
      // The host terminal of the gateway the terminal started on, relayed when it is not the serving one.
      websocketUrl: async (profile, connectionId) => {
        if (!relays || connectionId === LOCAL_CONNECTION_ID) {
          return ticketedWebsocketUrl(bootstrap, '/api/host-terminal', profile)
        }

        // A tab restored before this page read its saved connections.
        if (!relays.gateway(connectionId)) {
          await relays.gateways()
        }

        return relays.socketUrl(connectionId, '/api/host-terminal', profile)
      },
      defaultCwd: async (profile, connectionId) =>
        (await activeApi<{ cwd?: string }>({ connectionId, path: '/api/fs/default-cwd', profile })).cwd || '',
      // The chat's sign-in view for a launch-link tab. Behind the sign-in gate the next ticket
      // request already takes the tab to the login page.
      onSignedOut: () => {
        if (!bootstrap.authRequired) {
          failDesktopBoot(WEBAPP_LAUNCH_REQUIRED)
        }
      }
    }),
    ...createBrowserProfileBridge({
      basePath: bootstrap.basePath,
      bootstrap: activeBootstrap,
      bootstrapFor: relays ? bootstrapFor : undefined,
      currentProfile,
      openWindow
    }),
    uiPreferences: createBrowserUiPreferences(api),
    zoom: createBrowserZoom(bootstrap.basePath)
  }

  window.hermesDesktop = bridge
  document.documentElement.dataset.hermesDesktopHost = 'browser'

  return true
}
