/** 生成文件（scripts/build-bots-plugin.mjs）：宿主与 bots 插件共享的模块实例。 */
import * as m0 from '@/hermes-mirror/plugins/hermes-bots/avatar'
import * as m1 from '@/hermes-mirror/plugins/hermes-bots/bot-state'
import * as m2 from '@/hermes-mirror/plugins/hermes-bots/bots-pane-host'
import * as m3 from '@/hermes-mirror/plugins/hermes-bots/canonical-chat'
import * as m4 from '@/hermes-mirror/plugins/hermes-bots/canonical-group-capabilities'
import * as m5 from '@/hermes-mirror/plugins/hermes-bots/canonical-group-labels'
import * as m6 from '@/hermes-mirror/plugins/hermes-bots/canonical-group-registry'
import * as m7 from '@/hermes-mirror/plugins/hermes-bots/canonical-group-row'
import * as m8 from '@/hermes-mirror/plugins/hermes-bots/canonical-groups'
import * as m9 from '@/hermes-mirror/plugins/hermes-bots/create-dialog'
import * as m10 from '@/hermes-mirror/plugins/hermes-bots/data'
import * as m11 from '@/hermes-mirror/plugins/hermes-bots/group-chat'
import * as m12 from '@/hermes-mirror/plugins/hermes-bots/group-chat-view'
import * as m13 from '@/hermes-mirror/plugins/hermes-bots/group-engine'
import * as m14 from '@/hermes-mirror/plugins/hermes-bots/group-membership'
import * as m15 from '@/hermes-mirror/plugins/hermes-bots/hidden-bots'
import * as m16 from '@/hermes-mirror/plugins/hermes-bots/i18n'
import * as m17 from '@/hermes-mirror/plugins/hermes-bots/labels'
import * as m18 from '@/hermes-mirror/plugins/hermes-bots/recent-session'
import * as m19 from '@/hermes-mirror/plugins/hermes-bots/roster-actions'
import * as m20 from '@/hermes-mirror/plugins/hermes-bots/routing'
import * as m21 from '@/hermes-mirror/plugins/hermes-bots/screen-connection'
import * as m22 from '@/hermes-mirror/plugins/hermes-bots/screen-hero'
import * as m23 from '@/hermes-mirror/plugins/hermes-bots/screen-open'
import * as m24 from '@/hermes-mirror/plugins/hermes-bots/screen-portal'
import * as m25 from '@/hermes-mirror/plugins/hermes-bots/shared'
import * as m26 from '@/hermes-mirror/plugins/hermes-bots/types'
import * as m27 from '@/hermes-mirror/plugins/hermes-bots/user-sections'
import * as m28 from '@/hermes-mirror/plugins/hermes-bots/user-sections-ui'
import * as m29 from '@/lib/ease'

export const HOST_MODULES: Record<string, Record<string, unknown>> = {
  '@host/hermes-mirror/plugins/hermes-bots/avatar': m0 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/bot-state': m1 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/bots-pane-host': m2 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/canonical-chat': m3 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/canonical-group-capabilities': m4 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/canonical-group-labels': m5 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/canonical-group-registry': m6 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/canonical-group-row': m7 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/canonical-groups': m8 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/create-dialog': m9 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/data': m10 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/group-chat': m11 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/group-chat-view': m12 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/group-engine': m13 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/group-membership': m14 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/hidden-bots': m15 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/i18n': m16 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/labels': m17 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/recent-session': m18 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/roster-actions': m19 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/routing': m20 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/screen-connection': m21 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/screen-hero': m22 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/screen-open': m23 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/screen-portal': m24 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/shared': m25 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/types': m26 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/user-sections': m27 as unknown as Record<string, unknown>,
  '@host/hermes-mirror/plugins/hermes-bots/user-sections-ui': m28 as unknown as Record<string, unknown>,
  '@host/lib/ease': m29 as unknown as Record<string, unknown>,
}
