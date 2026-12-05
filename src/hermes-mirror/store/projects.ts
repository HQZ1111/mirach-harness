import { replaceEqualDeep } from '@tanstack/react-query'
import { atom, computed } from 'nanostores'

import type { NewSessionPlacement } from '@/hermes-mirror/app/chat/new-session-drag'
import {
  projectOwnerBySessionId,
  type SidebarProjectTree,
} from '@/hermes-mirror/app/chat/sidebar/projects/workspace-groups'
import { hermesApi, type MirachGateway, type SessionInfo } from '@/hermes-mirror/hermes'
import { translateNow } from '@/i18n'
import { writeDesktopFileText } from '@/hermes-mirror/lib/desktop-fs'
import { desktopGit, desktopGitFor, type GitOwnerRoute } from '@/hermes-mirror/lib/desktop-git'
import { isMissingRpcMethod } from '@/hermes-mirror/lib/gateway-rpc'
import { isUnderPath } from '@/hermes-mirror/lib/path-compare'
import { stampRowsWithOwningConnection } from '@/hermes-mirror/lib/session-owner-stamp'
import { revealFile } from '@/hermes-mirror/store/file-actions'
import {
  $gateway,
  activeGateway,
  activeGatewayConnectionId,
  ensureActiveGatewayOpen,
  isActivePrimary
} from '@/hermes-mirror/store/gateway'
import { setGatewayProjectAppearance } from '@/hermes-mirror/store/gateway-project-looks'
import { $sidebarShowAllSessions } from '@/hermes-mirror/store/layout'
import { notify } from '@/hermes-mirror/store/notifications'
import {
  $activeGatewayProfile,
  $profiles,
  $profileScope,
  ALL_PROFILES,
  normalizeProfileKey,
} from '@/hermes-mirror/store/profile'
import {
  $removedSessionIds,
  $sessionMutationsInFlight,
} from '@/hermes-mirror/store/session-removal'
import type { ProjectInfo, ProjectsPayload } from '@/hermes-mirror/types/hermes'

import { recordFeatureUse } from './desktop-metrics'

// First-class, per-profile Projects (named, multi-folder workspaces). State is
// served by the live gateway's `projects.*` JSON-RPC methods, which wrap the
// per-profile projects.db store. The sidebar groups sessions by project folder
// membership; these atoms are the renderer's cached view.

export const $projects = atom<ProjectInfo[]>([])

// The atom itself lives in ./project-tree (a leaf); re-exported here so every
// existing import path keeps working — projects.ts remains its only writer.
import { $projectTree } from './project-tree'
export { $projectTree }
const $activeProjectId = atom<null | string>(null)

// The authoritative project -> repo -> lane tree (overview), served by
// `projects.tree`. Lanes carry counts + structure; per-project session rows are
// fetched lazily on drill-in via `fetchProjectSessions`. This is the single
// source of project membership — the desktop no longer derives it.
const $projectTreeLoading = atom(false)
// Backend-resolved session -> project owner, the ONE authority the row
// classifiers (filter, bucket, color, label) and the lane overlay share, so a
// sibling worktree the git probe assigned to its repo project never re-files
// under an umbrella folder by cwd.
export const $projectOwnerBySessionId = computed($projectTree, projectOwnerBySessionId)

// False when the connected backend predates the projects.* JSON-RPC surface
// (same semver label, older install). Null until the first probe.
const $projectsRpcAvailable = atom<boolean | null>(null)

function markProjectsRpcSuccess(): void {
  $projectsRpcAvailable.set(true)
}

function markProjectsRpcFailure(err: unknown): void {
  if (isMissingRpcMethod(err)) {
    $projectsRpcAvailable.set(false)
  }
}
// True while the disk scan is in flight (drives the "finding repos" hint).
export const $reposScanning = atom(false)
// A project's working root: its primary folder, else the first repo that has
// one. Empty for the path-less Home bucket. (The sidebar's `projectTreeCwd` is
// the same rule over the same tree — this is the store-side copy so the store
// doesn't reach into the sidebar's React module.)
export const projectRootCwd = (project: SidebarProjectTree | undefined): string =>
  (project?.path || project?.repos.find(repo => repo.path)?.path || '').trim()
function viewingAllProfiles(): boolean {
  return $profileScope.get() === ALL_PROFILES && $profiles.get().length > 1
}

function projectProfile(): null | string {
  const profile = normalizeProfileKey($activeGatewayProfile.get())

  return viewingAllProfiles() || profile === ALL_PROFILES ? null : profile
}
function projectParams(
  params: Record<string, unknown> = {},
  profile: null | string = projectProfile()
): Record<string, unknown> {
  if (!profile) {
    throw new Error('Projects are unavailable while viewing all profiles')
  }

  return { ...params, profile }
}

async function gatewayRequestOn<T>(
  gateway: MirachGateway,
  method: string,
  params: Record<string, unknown> = {}
): Promise<T> {
  return gateway.request<T>(method, params)
}

function isRetryableProjectTreeReadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '')

  return message.includes('request timed out') || message.includes('gateway connection closed')
}

interface ProjectRowOwner {
  connectionId: null | string
  // `local` served as an active registry SECONDARY: its bare rows would
  // resolve to the window primary, so they need the owner tag.
  stampLocal: boolean
}

interface ActiveProjectsContext extends ProjectRowOwner {
  gateway: MirachGateway
  profile: string
}

function projectRowOwner(): ProjectRowOwner {
  const connectionId = activeGatewayConnectionId()

  return { connectionId, stampLocal: connectionId === 'local' && !isActivePrimary() }
}

function stillOnProjectsContext(context: ActiveProjectsContext): boolean {
  return stillOnWritableProjectOwner(context) && projectProfile() === context.profile
}

// Writes follow the selected gateway/profile even if the sidebar is showing
// All profiles. That filter changes the view, not the destination.
function stillOnWritableProjectOwner(context: Omit<ActiveProjectsContext, 'stampLocal'>): boolean {
  return (
    activeGateway() === context.gateway &&
    normalizeProfileKey($activeGatewayProfile.get()) === context.profile &&
    activeGatewayConnectionId() === context.connectionId
  )
}

async function activeProjectsContext(profile = projectProfile()): Promise<ActiveProjectsContext> {
  const { connectionId, stampLocal } = projectRowOwner()

  if (!profile || profile === ALL_PROFILES) {
    throw new Error('Projects are unavailable while viewing all profiles')
  }

  let gateway = activeGateway()

  if (!gateway || gateway.connectionState !== 'open') {
    gateway = await ensureActiveGatewayOpen()
  }

  if (!gateway || !stillOnWritableProjectOwner({ connectionId, gateway, profile })) {
    throw new Error('Active Hermes profile changed while connecting')
  }

  return { connectionId, gateway, profile, stampLocal }
}

function applyPayload(payload: ProjectsPayload): void {
  $projects.set(payload.projects ?? [])
  $activeProjectId.set(payload.active_id ?? null)
}

let projectsRefreshGeneration = 0

// Pull the full project list + active pointer. Best-effort: a failure (gateway
// not up yet) leaves the cached atoms intact so the sidebar doesn't flicker.
export async function refreshProjects(): Promise<void> {
  const generation = ++projectsRefreshGeneration
  let context: ActiveProjectsContext | null = null

  try {
    context = await activeProjectsContext()

    const payload = await gatewayRequestOn<ProjectsPayload>(
      context.gateway,
      'projects.list',
      projectParams({}, context.profile)
    )

    if (generation !== projectsRefreshGeneration || !stillOnProjectsContext(context)) {
      return
    }

    applyPayload(payload)
    markProjectsRpcSuccess()
  } catch (err) {
    if (context && generation === projectsRefreshGeneration && stillOnProjectsContext(context)) {
      markProjectsRpcFailure(err)
    }
    // Backend may not be ready; keep the last known list.
  }
}

interface ProjectTreePayload {
  projects: SidebarProjectTree[]
  active_id: null | string
  scoped_session_ids: string[]
}

// Expanded previews need the complete existing tree window before the renderer
// finds its two recency groups. Keep the normal three-row payload unchanged.
const projectTreePreviewLimit = () => ($sidebarShowAllSessions.get() ? 2000 : 3)
// The all-profiles fan-out reads one database per profile, so it is allowed the
// same headroom as the cross-profile session list rather than the interactive
// default.
const PROJECT_TREE_REQUEST_TIMEOUT_MS = 60_000

let projectTreeRefreshGeneration = 0

// Like REST session-list rows, tree-only rows need their registry owner, stamped
// at the response boundary rather than derived on click. The canonical stamper
// owns the rules: a row that already names an owner is never re-owned, and
// `local` stays bare so the primary keeps the legacy profile door (#94166).
// The one addition is `local` as a registry secondary (see ProjectRowOwner).
function stampProjectSessions(sessions: SessionInfo[], owner: ProjectRowOwner): SessionInfo[] {
  if (owner.connectionId !== 'local') {
    return stampRowsWithOwningConnection(sessions, owner.connectionId)
  }

  return owner.stampLocal
    ? sessions.map(session => (session.connection_id?.trim() ? session : { ...session, connection_id: 'local' }))
    : sessions
}

function tagProjectSessionConnection(project: SidebarProjectTree, owner: ProjectRowOwner): SidebarProjectTree {
  if (!owner.connectionId || (owner.connectionId === 'local' && !owner.stampLocal)) {
    return project
  }

  return {
    ...project,
    ...(project.previewSessions ? { previewSessions: stampProjectSessions(project.previewSessions, owner) } : {}),
    repos: project.repos.map(repo => ({
      ...repo,
      groups: repo.groups.map(group => ({ ...group, sessions: stampProjectSessions(group.sessions, owner) }))
    }))
  }
}

function applyProjectTreePayload(res: ProjectTreePayload, owner: ProjectRowOwner): void {
  const scoped = new Set(res.scoped_session_ids ?? [])
  // The tree refreshes on every sessions.changed and window focus, and most of
  // those answers are unchanged. Keep unchanged nodes by reference so the
  // entered project doesn't refetch and rebuild on a no-op (#77591).
  $projectTree.set(
    replaceEqualDeep(
      $projectTree.get(),
      (res.projects ?? []).map(project => tagProjectSessionConnection(project, owner))
    )
  )
  $activeProjectId.set(res.active_id ?? null)
  const tombstones = $removedSessionIds.get()

  if (tombstones.size) {
    // Keep a tombstone while the backend still lists the id (delete pending on
    // its side) OR while its mutation is still in flight locally — dropping it
    // early flashes the row back until the RPC lands.
    const inFlight = $sessionMutationsInFlight.get()
    const pending = new Set([...tombstones].filter(id => scoped.has(id) || inFlight.has(id)))

    if (pending.size !== tombstones.size) {
      $removedSessionIds.set(pending)
    }
  }
}

async function refreshProjectTreeOn(context: ActiveProjectsContext): Promise<void> {
  const generation = ++projectTreeRefreshGeneration
  const { gateway, profile } = context

  if (activeGateway() === gateway) {
    $projectTreeLoading.set(true)
  }

  try {
    let res: ProjectTreePayload

    try {
      res = await gatewayRequestOn<ProjectTreePayload>(
        gateway,
        'projects.tree',
        projectParams({ preview_limit: projectTreePreviewLimit() }, profile)
      )
    } catch (error) {
      // A remote source switch can leave the first read RPC on a newly-opened
      // socket without a response even though the gateway remains healthy.
      // Retry once only while this exact gateway/profile is still foreground;
      // missing-method and other authoritative failures stay visible as-is.
      if (!isRetryableProjectTreeReadError(error) || !stillOnProjectsContext(context)) {
        throw error
      }

      res = await gatewayRequestOn<ProjectTreePayload>(
        gateway,
        'projects.tree',
        projectParams({ preview_limit: projectTreePreviewLimit() }, profile)
      )
    }

    if (generation !== projectTreeRefreshGeneration || !stillOnProjectsContext(context)) {
      return
    }

    applyProjectTreePayload(res, context)
    markProjectsRpcSuccess()
  } catch (err) {
    if (generation === projectTreeRefreshGeneration && stillOnProjectsContext(context)) {
      markProjectsRpcFailure(err)
    }
  } finally {
    if (generation === projectTreeRefreshGeneration && activeGateway() === gateway) {
      $projectTreeLoading.set(false)
    }
  }
}

// Pull the authoritative project tree (overview structure + counts + preview
// sessions + the scoped-session-id set). Best-effort: a failure leaves the
// cached tree intact so the sidebar doesn't flicker.
export async function refreshProjectTree(): Promise<void> {
  if (viewingAllProfiles()) {
    await refreshProjectTreeAcrossProfiles()

    return
  }

  try {
    await refreshProjectTreeOn(await activeProjectsContext())
  } catch {
    // Backend may not be ready; keep the last known tree.
  }
}

// The grouped sidebar in all-profiles mode. `projects.tree` answers for one
// backend's own profile, so it can only ever describe a slice of this view;
// the REST fan-out reads every profile's databases directly instead of asking
// us to hold a backend open per profile just to draw lanes.
async function refreshProjectTreeAcrossProfiles(): Promise<void> {
  const owner = projectRowOwner()
  const generation = ++projectTreeRefreshGeneration
  $projectTreeLoading.set(true)

  try {
    const res = await hermesApi<ProjectTreePayload>({
      path: `/api/profiles/projects/tree?preview_limit=${projectTreePreviewLimit()}`,
      timeoutMs: PROJECT_TREE_REQUEST_TIMEOUT_MS
    })

    // A profile switch mid-flight leaves this payload describing the wrong
    // scope; the newer refresh owns the tree.
    if (
      generation !== projectTreeRefreshGeneration ||
      !viewingAllProfiles() ||
      activeGatewayConnectionId() !== owner.connectionId
    ) {
      return
    }

    applyProjectTreePayload(res, owner)
    markProjectsRpcSuccess()
  } catch (err) {
    markProjectsRpcFailure(err)
  } finally {
    if (generation === projectTreeRefreshGeneration) {
      $projectTreeLoading.set(false)
    }
  }
}



export interface RepoDiscoveryPolicy {
  enabled: boolean
  roots: string[]
  exclude_paths: string[]
}

interface RepoScanState {
  completedSignature?: string
  generation: number
  runningSignature?: string
}

const repoScanStates = new WeakMap<MirachGateway, RepoScanState>()
const scanningGatewayGenerations = new WeakMap<MirachGateway, number>()

function syncReposScanning(): void {
  const gateway = activeGateway()
  $reposScanning.set(Boolean(gateway && scanningGatewayGenerations.has(gateway)))
}

$gateway.subscribe(syncReposScanning)
export interface CreateProjectInput {
  name: string
  folders?: string[]
  primaryPath?: string
  slug?: string
  description?: string
  icon?: string
  color?: string
  boardSlug?: string
  use?: boolean
  // Free-text project idea; written to IDEA.md at the primary folder on create.
  idea?: string
  /** Where a "New project" DRAG dropped the project (tab-strip slot / pane
   *  edge / pane center). The completion side opens the created project's
   *  fresh session draft exactly there; absent = the plain-click behavior. */
  dropPlacement?: NewSessionPlacement
}
// ── Optimistic cache layer ───────────────────────────────────────────────────
// The project cache (list + tree + active pointer) mutates instantly on user
// action; the write reconciles in the background and rolls the whole cache back
// on failure — the same Apollo-style layer the session list uses.

interface ProjectsSnapshot {
  projects: ProjectInfo[]
  tree: SidebarProjectTree[]
  active: null | string
}

const snapshotProjects = (): ProjectsSnapshot => ({
  projects: $projects.get(),
  tree: $projectTree.get(),
  active: $activeProjectId.get()
})

const restoreProjects = ({ projects, tree, active }: ProjectsSnapshot): void => {
  $projects.set(projects)
  $projectTree.set(tree)
  $activeProjectId.set(active)
}
const reconcileProjects = (): void => {
  void refreshProjects()
  void refreshProjectTree()
}

// ── Project management dialog ────────────────────────────────────────────────
// A single dialog mounted in the sidebar reads this atom, so a project node's
// menu can open create / rename / add-folder flows without prop threading
// (mirrors $profileCreateRequest).
export interface ProjectDialogState {
  mode: 'add-folder' | 'create' | 'rename'
  projectId?: string
  name?: string
}





// ── Git-driven worktrees ("Start work") ─────────────────────────────────────
// Bumped after a `git worktree add`/`remove` so the sidebar's worktree-list
// probe (useRepoWorktreeMap) refetches and the new/removed lane shows at once,
// instead of waiting for the next scope change.
export const $worktreeRefreshToken = atom(0)
const bumpWorktrees = () => $worktreeRefreshToken.set($worktreeRefreshToken.get() + 1)
// A repo another gateway owns is on that machine: its git, never this window's.
const gitFor = (owner?: GitOwnerRoute) => (owner ? desktopGitFor(owner) : desktopGit())



// A composer-driven "branch off into a new worktree" hand-off. The composer
// owns the typed draft; the chat controller owns session lifecycle. The composer
// creates the worktree (startWorkInRepo), then fires this so the controller opens
// a fresh session in that worktree and prefills the draft that kicked off the
// task. A monotonic token lets a rapid second request re-fire the controller's
// effect even if the path repeats.
export interface StartWorkSessionRequest {
  draft?: string
  /** Stack the fresh session as a tab when main already holds a chat (palette/⌘O opens-from-nowhere). */
  openTab?: boolean
  /** The gateway the worktree was made on, when it is not the window's: the session starts there. */
  owner?: GitOwnerRoute
  path: string
  token: number
}

export interface NewProjectSessionRequest {
  /** The created project's root cwd — the fresh draft starts here. */
  path: string
  placement: NewSessionPlacement
}
// The "make a new worktree" intent, from the keyboard or a menu. One dialog is
// mounted, in the sidebar beside ProjectDialog, and it reads this atom. This
// mirrors $projectDialog. This atom was a monotonic token that every mounted
// coding rail subscribed to. N composers on screen therefore gave N stacked
// dialogs for one ⌘⇧B, and the dialog the user dismissed showed an identical
// empty one behind it. One mount cannot double-open.
//
// `repoPath` is resolved when the dialog opens (see resolveWorktreeRepoPath).
// It is not read from the rail that received the key, so the dialog always
// targets the surface the user looks at.
export interface WorktreeDialogState {
  repoPath: string
  /** The base branch selected in a "branch off from X" menu. */
  base?: string
  /** The gateway owning `repoPath` when it is another gateway's project: git runs there. */
  owner?: GitOwnerRoute
}

export const $worktreeDialog = atom<null | WorktreeDialogState>(null)
