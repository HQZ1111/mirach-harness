import type { Translations } from '@/i18n'
import { servedByHermesCloud } from '@/lib/hermes-cloud-host'
import { Archive, CloudUpload, type IconComponent } from '@/hermes-shim/lib/icons'

const BACKUP_SETTINGS_HREF = '/settings?tab=backup'

/** The query param naming the cloud agent to preselect in the transfer list. */
export const CLOUD_AGENT_PARAM = 'cloudAgent'

export interface BackupPaletteEntry {
  icon: IconComponent
  id: string
  keywords: string[]
  label: string
}
