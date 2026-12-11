import { useStore } from '@nanostores/react'
import { type ReactNode, useId } from 'react'

import { AgentOrb } from '@/components/ui/agent-orb'
import { Codicon } from '@/components/ui/codicon'
import { RowButton } from '@/components/ui/row-button'
import { OverflowTip, Tip } from '@/components/ui/tooltip'
import { $pluginRecords } from '@/contrib/plugins-store'
import { useStoreSelector } from '@/lib/use-session-slice'
import { $openBotChat, $pendingBotOpen } from '@/plugins/hermes-bots/bot-state'
import { CANONICAL_CHAT_TITLE } from '@/plugins/hermes-bots/canonical-chat'
import { $lastRoster, botRosterKey } from '@/plugins/hermes-bots/data'
import { openRosterBot } from '@/plugins/hermes-bots/roster-actions'
import { botWorkspaceOwnerKey } from '@/plugins/hermes-bots/routing'
import { ID as BOT_MODE_ID } from '@/plugins/hermes-bots/shared'
import type { RosterRow } from '@/plugins/hermes-bots/types'
import { recordIaAction } from '@/store/ia-metrics'
import { $focusedStoredSessionId } from '@/store/session-focus'
import { $sessionTiles } from '@/store/session-states'

import { startSimplifiedAgentSession } from './simplified-new-session-model'
import type { SimplifiedAgent } from './use-simplified-agents'

/** Whether Bot Mode's code is running in this window: enabled and loaded. An enabled plugin that failed
 *  (or has not finished) loading has nothing to route into, so the sidebar treats it as off. */
export function useBotModeLoaded(): boolean {
  return useStoreSelector($pluginRecords, records => records[BOT_MODE_ID]?.status === 'loaded')
}

function botChatAriaProps(ariaLabel: string | undefined, nameId: string, subtitleId: string, hasSubtitle: boolean) {
  if (ariaLabel) {
    return { 'aria-label': ariaLabel }
  }

  return {
    'aria-describedby': hasSubtitle ? subtitleId : undefined,
    'aria-labelledby': nameId
  }
}

interface SimplifiedBotChatRowProps {
  agent: SimplifiedAgent
  appearance?: 'card' | 'hidden'
  ariaLabel?: string
  summary?: ReactNode
  /** The card's second line when the roster has no description for the agent. */
  fallbackSummary?: ReactNode
  onOpen?: () => void
}


