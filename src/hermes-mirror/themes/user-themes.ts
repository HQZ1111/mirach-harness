/**
 * User-installed desktop themes (currently: converted VS Code themes).
 *
 * This is the extensibility seam. The theme context reads the *merged* registry
 * (built-ins + user themes) for `availableThemes` and for every skin lookup, so
 * an installed theme shows up everywhere a built-in does — the Cmd-K palette,
 * the Appearance settings grid, and `/skin` — with no per-surface wiring.
 *
 * Stored as a localStorage record so the boot-time paint (which runs before
 * React mounts) can resolve a user theme synchronously, same as built-ins.
 */

import { atom } from 'nanostores'

import { registry } from '@/hermes-shim/contrib/registry'

import { $backendThemes } from './backend-sync'
import { BUILTIN_THEMES } from './presets'
import { type DesktopTheme, isValidTheme } from './types'

const USER_THEMES_KEY = 'hermes-desktop-user-themes-v1'
function readStored(): Record<string, DesktopTheme> {
  try {
    const raw = window.localStorage.getItem(USER_THEMES_KEY)

    if (!raw) {
      return {}
    }

    const parsed: unknown = JSON.parse(raw)

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }

    const out: Record<string, DesktopTheme> = {}

    for (const [key, value] of Object.entries(parsed)) {
      // Never let a stored theme shadow a built-in name.
      if (!BUILTIN_THEMES[key] && isValidTheme(value)) {
        out[key] = value
      }
    }

    return out
  } catch {
    return {}
  }
}
/** Reactive map of installed user themes, keyed by slug. */
export const $userThemes = atom<Record<string, DesktopTheme>>(typeof window === 'undefined' ? {} : readStored())




// ── Contributed themes — the `themes` registry area ─────────────────────────
// A data contribution IS a DesktopTheme. Same validity bar as an installed
// theme; built-in names can't be shadowed, and user-installed themes win over
// contributed ones of the same name (the user's explicit install is intent).

export const THEMES_AREA = 'themes'

export function contributedThemes(): DesktopTheme[] {
  const seen = new Set<string>()
  const out: DesktopTheme[] = []

  for (const c of registry.getArea(THEMES_AREA)) {
    const theme = c.data as DesktopTheme | undefined

    if (theme && isValidTheme(theme) && !BUILTIN_THEMES[theme.name] && !seen.has(theme.name)) {
      seen.add(theme.name)
      out.push(theme)
    }
  }

  return out
}

/** Resolve a theme by name across the merged set (built-in + user + backend + contributed). */
export function resolveTheme(name: string): DesktopTheme | undefined {
  return (
    BUILTIN_THEMES[name] ??
    $userThemes.get()[name] ??
    $backendThemes.get()[name] ??
    contributedThemes().find(theme => theme.name === name)
  )
}

/** Built-ins first (stable order), then contributed, then backend skins, then user installs. */
export function listAllThemes(): DesktopTheme[] {
  const user = $userThemes.get()
  const backend = $backendThemes.get()
  const shadows = (theme: DesktopTheme) => user[theme.name] || backend[theme.name]

  return [
    ...Object.values(BUILTIN_THEMES),
    ...contributedThemes().filter(theme => !shadows(theme)),
    ...Object.values(backend).filter(theme => !user[theme.name]),
    ...Object.values(user)
  ]
}
