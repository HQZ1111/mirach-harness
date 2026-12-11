import { Codecs, persistentAtom } from '@/lib/persisted'

// ── Agents sidebar order (HADESK-226) ──────────────────────────────────────
// Machines are ordered globally by their connection id; agents are ordered
// within their machine. Projects are ordered within their agent separately.
// All lists are presentation-only: they never take part in routing or identity,
// so a stale entry for a removed machine/agent/project is harmless (it is
// simply ignored). Keys custom-ordered stay first in that order; every
// machine/agent without an entry alphabetises after them, so a newly added one
// lands at the end until the user moves it. Projects without an entry keep the
// backend's input order until the user reorders them.

/** The key a machine is stored under: `local` for the untagged pool and the
 *  Webapp's one gateway, else the registry connection id. */
export function machineOrderKey(connectionId: null | string | undefined): string {
  const id = (connectionId ?? '').trim()

  return id || 'local'
}

const MACHINE_ORDER_STORAGE_KEY = 'hermes.desktop.portalSidebar.machineOrder.v1'
const AGENT_ORDER_STORAGE_KEY = 'hermes.desktop.portalSidebar.agentOrderByMachine.v1'
const PROJECT_ORDER_STORAGE_KEY = 'hermes.desktop.portalSidebar.projectOrderByAgent.v1'

export const $portalMachineOrder = persistentAtom<string[]>(MACHINE_ORDER_STORAGE_KEY, [], Codecs.stringArray)

const orderByKeyCodec = Codecs.json<Record<string, string[]>>(value => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]))
      .map(([machine, keys]): [string, string[]] => [
        machine,
        keys.filter((key): key is string => typeof key === 'string' && key.trim().length > 0)
      ])
      .filter(([, keys]) => keys.length > 0)
  )
})

export const $portalAgentOrderByMachine = persistentAtom<Record<string, string[]>>(
  AGENT_ORDER_STORAGE_KEY,
  {},
  orderByKeyCodec
)

/** Per-agent project order, keyed like `$portalAgentProjects` by `agentSidebarKey`. */
export const $portalProjectOrderByAgent = persistentAtom<Record<string, string[]>>(
  PROJECT_ORDER_STORAGE_KEY,
  {},
  orderByKeyCodec
)

type Direction = -1 | 1

function moveWithinOrder(keys: string[], id: string, delta: Direction): string[] {
  const index = keys.indexOf(id)
  const target = index + delta

  if (index === -1 || target < 0 || target >= keys.length) {
    return keys
  }

  const next = [...keys]
  next.splice(index, 1)
  next.splice(target, 0, id)

  return next
}

function reorderWithinList(keys: string[], fromId: string, toId: string): string[] {
  const from = keys.indexOf(fromId)
  const to = keys.indexOf(toId)

  if (from === -1 || to === -1 || from === to) {
    return keys
  }

  const next = [...keys]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)

  return next
}
function compareOrdered(
  order: readonly string[] | undefined,
  aKey: string,
  bKey: string,
  aLabel: string,
  bLabel: string
): number {
  const aRank = order?.indexOf(aKey) ?? -1
  const bRank = order?.indexOf(bKey) ?? -1

  if (aRank !== -1 && bRank !== -1) {
    return aRank - bRank
  }

  if (aRank !== -1) {
    return -1
  }

  if (bRank !== -1) {
    return 1
  }

  // Unordered (new) entries alphabetise after the user's order; the key is the
  // tie-break so two equal labels keep a stable order.
  return aLabel.localeCompare(bLabel) || aKey.localeCompare(bKey)
}

/** Sort comparator for machines: custom order first, then alphabetical by the
 *  label the sidebar shows. */
export function compareMachineOrder(
  order: readonly string[] | undefined,
  aKey: string,
  bKey: string,
  aLabel: string,
  bLabel: string
): number {
  return compareOrdered(order, aKey, bKey, aLabel, bLabel)
}

/** Sort comparator for one machine's agents: custom order first, then
 *  alphabetical by label. */
export function compareAgentOrder(
  order: readonly string[] | undefined,
  aKey: string,
  bKey: string,
  aLabel: string,
  bLabel: string
): number {
  return compareOrdered(order, aKey, bKey, aLabel, bLabel)
}
/** Splice a reordered visible subset back into the stored list, keeping every
 *  filtered-out entry in its original slot. */
function mergeVisibleOrder(
  current: readonly string[],
  visibleKeys: readonly string[],
  nextVisibleKeys: readonly string[]
): string[] {
  const all = [...current, ...visibleKeys.filter(key => !current.includes(key))]

  if (nextVisibleKeys.length === all.length) {
    return [...nextVisibleKeys]
  }

  const visible = new Set(nextVisibleKeys)
  let index = 0

  return all.map(key => (visible.has(key) ? (nextVisibleKeys[index++] ?? key) : key))
}
/** Move one agent's project order to `to`, or drop it when `to` is absent. */
export function rekeyPortalProjectOrder(from: string, to?: string): void {
  const record = $portalProjectOrderByAgent.get()

  if (!Object.hasOwn(record, from)) {
    return
  }

  const { [from]: value, ...rest } = record
  $portalProjectOrderByAgent.set(to === undefined ? rest : { ...rest, [to]: value })
}

/** Forget an agent's project order when the agent itself is gone. */
export function dropPortalProjectOrder(agentKey: string): void {
  rekeyPortalProjectOrder(agentKey)
}
