/**
 * Imperative theme switching, for callers with no component to hang a hook on.
 *
 * `useTheme().setTheme` is the React door and covers every in-app surface, but
 * not every switch happens during a render. The backend announces a `/skin`
 * change over the gateway, and a plugin may want to repaint when a connection
 * comes up or a background event fires. Those callers write a name to
 * `$pendingSkinApply`; the ThemeProvider drains it through `setTheme`, so an
 * imperative switch normalizes, persists per profile, and drops any preview
 * exactly like a manual pick — one policy, one owner.
 */

import { atom } from 'nanostores'

import { $pendingSkinApply } from './backend-sync'
import type { ThemeMode } from './context'
import { resolveTheme } from './user-themes'
/** One-shot light/dark/system switch the ThemeProvider drains through `setMode` (it clears this). */
export const $pendingModeApply = atom<null | ThemeMode>(null)
