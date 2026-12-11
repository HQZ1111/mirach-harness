/** 生成文件（scripts/build-bots-plugin.mjs）：宿主与 bots 插件共享的模块实例。 */
import * as m0 from '@/lib/ease'
import * as m1 from '@/plugins/hermes-bots/avatar'
import * as m2 from '@/plugins/hermes-bots/bot-state'
import * as m3 from '@/plugins/hermes-bots/bots-pane-host'
import * as m4 from '@/plugins/hermes-bots/canonical-chat'
import * as m5 from '@/plugins/hermes-bots/canonical-group-capabilities'
import * as m6 from '@/plugins/hermes-bots/canonical-group-labels'
import * as m7 from '@/plugins/hermes-bots/canonical-group-registry'
import * as m8 from '@/plugins/hermes-bots/canonical-group-row'
import * as m9 from '@/plugins/hermes-bots/canonical-groups'
import * as m10 from '@/plugins/hermes-bots/create-dialog'
import * as m11 from '@/plugins/hermes-bots/data'
import * as m12 from '@/plugins/hermes-bots/group-chat'
import * as m13 from '@/plugins/hermes-bots/group-chat-view'
import * as m14 from '@/plugins/hermes-bots/group-engine'
import * as m15 from '@/plugins/hermes-bots/group-membership'
import * as m16 from '@/plugins/hermes-bots/hidden-bots'
import * as m17 from '@/plugins/hermes-bots/i18n'
import * as m18 from '@/plugins/hermes-bots/labels'
import * as m19 from '@/plugins/hermes-bots/recent-session'
import * as m20 from '@/plugins/hermes-bots/roster-actions'
import * as m21 from '@/plugins/hermes-bots/routing'
import * as m22 from '@/plugins/hermes-bots/screen-connection'
import * as m23 from '@/plugins/hermes-bots/screen-hero'
import * as m24 from '@/plugins/hermes-bots/screen-open'
import * as m25 from '@/plugins/hermes-bots/screen-portal'
import * as m26 from '@/plugins/hermes-bots/shared'
import * as m27 from '@/plugins/hermes-bots/types'
import * as m28 from '@/plugins/hermes-bots/user-sections'
import * as m29 from '@/plugins/hermes-bots/user-sections-ui'

export const HOST_MODULES: Record<string, Record<string, unknown>> = {
  '@host/lib/ease': m0 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/avatar': m1 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/bot-state': m2 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/bots-pane-host': m3 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/canonical-chat': m4 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/canonical-group-capabilities': m5 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/canonical-group-labels': m6 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/canonical-group-registry': m7 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/canonical-group-row': m8 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/canonical-groups': m9 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/create-dialog': m10 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/data': m11 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/group-chat': m12 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/group-chat-view': m13 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/group-engine': m14 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/group-membership': m15 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/hidden-bots': m16 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/i18n': m17 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/labels': m18 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/recent-session': m19 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/roster-actions': m20 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/routing': m21 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/screen-connection': m22 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/screen-hero': m23 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/screen-open': m24 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/screen-portal': m25 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/shared': m26 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/types': m27 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/user-sections': m28 as unknown as Record<string, unknown>,
  '@host/plugins/hermes-bots/user-sections-ui': m29 as unknown as Record<string, unknown>,
}
