import { en } from './en'
import type { BundledLocale, Translations } from './types'
import { zh } from './zh'

/** Catalogs compiled into the app: English + Simplified Chinese only (2026-12-11).
 *  Removed locales fall back through `isBundledLocale()`. Runtime language packs
 *  still resolve through `resolveTranslations()` in `./registry`. */
export const TRANSLATIONS = { en, zh } as Record<BundledLocale, Translations>

export const BUNDLED_LOCALES = Object.keys(TRANSLATIONS) as readonly BundledLocale[]

export function isBundledLocale(value: unknown): value is BundledLocale {
  return typeof value === 'string' && Object.hasOwn(TRANSLATIONS, value)
}
