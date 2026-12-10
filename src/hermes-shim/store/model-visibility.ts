import type { ModelOptionProvider } from '@hermes/shared'
import { atom } from 'nanostores'

import { persistString, storedString } from '@/hermes-mirror/lib/storage'

const STORAGE_KEY = 'hermes.desktop.visible-models'

/** Every `provider::model` key the user has had a chance to judge — snapshotted
 *  each time the visible set is persisted. A model absent from here appeared
 *  AFTER the user last curated (plugin update, catalog refresh, new release), so
 *  it falls through to the curated default rule instead of defaulting to hidden. */
const KNOWN_STORAGE_KEY = 'hermes.desktop.known-models'

/** Models shown per provider in the status-bar dropdown before the user has
 *  customized the list. Backend `models` are already relevance-ordered. */
export const DEFAULT_VISIBLE_PER_PROVIDER = 50

/** Stable key for a provider/model pair (`::` avoids colliding with model ids
 *  that contain a single colon, e.g. `model:tag`). */
export const modelVisibilityKey = (provider: string, model: string): string => `${provider}::${model}`

/** Sentinel key suffix stored when the user explicitly hides ALL models for a
 *  provider.  Distinguishes "user hid everything" from "never customized" so
 *  `effectiveVisibleKeys` does not re-add defaults for that provider. */
export const EMPTY_PROVIDER_SENTINEL = ''

/** Build the sentinel key for a provider whose last model was toggled off. */
export const emptyProviderSentinelKey = (provider: string): string =>
  modelVisibilityKey(provider, EMPTY_PROVIDER_SENTINEL)

/** Check whether a stored key is a provider-hidden sentinel. */
export const isProviderSentinel = (key: string): boolean => key.endsWith('::')

/** A model and its optional `…-fast` sibling, collapsed into one logical row.
 *  `id` is the canonical (base) model; `fastId` is the fast variant if present. */
export interface ModelFamily {
  fastId: string | null
  id: string
}

/** Collapse a provider's model list so a base model and its `…-fast` variant
 *  become a single family (one row, one toggle). Order is preserved by the
 *  base model's position. A `…-fast` model with no base stands on its own. */
export function collapseModelFamilies(models: readonly string[]): ModelFamily[] {
  const present = new Set(models)
  const families: ModelFamily[] = []
  const consumed = new Set<string>()

  for (const model of models) {
    if (consumed.has(model)) {
      continue
    }

    if (/-fast$/i.test(model) && present.has(model.replace(/-fast$/i, ''))) {
      // Represented by its base entry — the base attaches it as `fastId`.
      continue
    }

    if (/-\d{8}$/.test(model) && present.has(model.replace(/-\d{8}$/, ''))) {
      // A date-pinned snapshot superseded by its rolling alias — drop the dupe.
      continue
    }

    const fastId = `${model}-fast`
    const hasFast = present.has(fastId)
    families.push({ fastId: hasFast ? fastId : null, id: model })
    consumed.add(model)

    if (hasFast) {
      consumed.add(fastId)
    }
  }

  return families
}

function loadKeySet(storageKey: string): Set<string> | null {
  const raw = storedString(storageKey)

  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw)

    return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : null
  } catch {
    return null
  }
}

/** Explicit set of visible `provider::model` keys, or null when the user
 *  hasn't customized — in which case the curated default applies. */
export const $visibleModels = atom<Set<string> | null>(loadKeySet(STORAGE_KEY))

/** Keys the user has seen, or null when nothing has been recorded yet (a fresh
 *  install, or a store written before the snapshot existed). */
export const $knownModels = atom<Set<string> | null>(loadKeySet(KNOWN_STORAGE_KEY))
/** Every collapsed-family key across `providers`. */
function allFamilyKeys(providers: readonly ModelOptionProvider[]): Set<string> {
  const keys = new Set<string>()

  for (const provider of providers) {
    for (const family of collapseModelFamilies(provider.models ?? [])) {
      keys.add(modelVisibilityKey(provider.slug, family.id))
    }
  }

  return keys
}

/** Persist the visible set and, when the current catalog is supplied, mark every
 *  model in it as judged so only models that appear later count as new. */
export function setVisibleModels(keys: Set<string>, providers: readonly ModelOptionProvider[] = []): void {
  $visibleModels.set(new Set(keys))
  persistString(STORAGE_KEY, JSON.stringify([...keys]))

  if (providers.length === 0) {
    return
  }

  persistKnownModels(new Set([...($knownModels.get() ?? []), ...allFamilyKeys(providers)]))
}

function persistKnownModels(known: Set<string>): void {
  $knownModels.set(known)
  persistString(KNOWN_STORAGE_KEY, JSON.stringify([...known]))
}
/** The default-visible key set: the curated top-N per provider. Used both as
 *  the dropdown fallback and to seed the Edit Models dialog. */
export function defaultVisibleKeys(providers: readonly ModelOptionProvider[]): Set<string> {
  const keys = new Set<string>()

  for (const provider of providers) {
    expandProviderDefaults(provider, keys)
  }

  return keys
}

/** Add a provider's curated default model keys to `target`. Prefers the
 *  backend's `featured_models` shortlist (one flagship per lab) for aggregator
 *  providers that would otherwise flood the default view with dozens of models;
 *  falls back to the top-N collapsed families when a provider ships no featured
 *  list. Shared by `defaultVisibleKeys` and `resolveVisibleKeys` so the
 *  expansion rule lives in exactly one place. */
function expandProviderDefaults(
  provider: ModelOptionProvider,
  target: Set<string>,
  admit: (key: string) => boolean = () => true
): void {
  const families = collapseModelFamilies(provider.models ?? [])

  const featured = provider.featured_models ?? []

  const defaults = featured.length
    ? families.filter(family => featured.includes(family.id))
    : families.slice(0, DEFAULT_VISIBLE_PER_PROVIDER)

  for (const family of defaults) {
    const key = modelVisibilityKey(provider.slug, family.id)

    if (admit(key)) {
      target.add(key)
    }
  }
}

/** Resolve the canonical working set: the user's stored keys plus the curated
 *  default expansion for any provider they haven't customized. Hide-all
 *  sentinels are PRESERVED here — this is the set the toggle handler mutates and
 *  persists, so dropping a sentinel would silently re-enable a provider the user
 *  emptied. Use `effectiveVisibleKeys` for display (sentinels stripped).
 *
 *  A provider the user has curated still admits models absent from `known`
 *  (they arrived after the last curation) through the same default rule, so a
 *  plugin or catalog update never lands a model silently switched off. A
 *  provider the user hid outright (sentinel) stays hidden, new models included.
 *  With no snapshot yet (`known` null) nothing counts as new. */
export function resolveVisibleKeys(
  stored: Set<string> | null,
  providers: readonly ModelOptionProvider[],
  known: Set<string> | null = $knownModels.get()
): Set<string> {
  if (!stored) {
    return defaultVisibleKeys(providers)
  }

  if (stored.size === 0) {
    return new Set()
  }

  const next = new Set(stored)

  for (const provider of providers) {
    const providerPrefix = `${provider.slug}::`

    if (stored.has(emptyProviderSentinelKey(provider.slug))) {
      continue
    }

    const hasStoredProvider = [...stored].some(key => key.startsWith(providerPrefix) && !isProviderSentinel(key))

    if (!hasStoredProvider) {
      expandProviderDefaults(provider, next)
    } else if (known) {
      expandProviderDefaults(provider, next, key => !known.has(key))
    }
  }

  return next
}



/* 上游同步补齐：mirror 同名模块的导出（2026-12-09） */
export {
  familyModelIds,
  seedKnownModels,
  resetModelVisibility,
  setModelVisibilityOpen,
  effectiveVisibleKeys,
  toggleModelVisibility,
  setProviderVisibility
} from '@/hermes-mirror/store/model-visibility'
