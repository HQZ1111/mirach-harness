import { setWorkspaceScope } from '@/components/pane-shell/workspace-scope'
import type { SessionInfo } from '@/hermes-shim/hermes'
import { clearPendingPortalProjectNewChat } from '@/store/portal-projects'
import { type AgentProfileRoute, newSessionInAgent, newSessionInProfile } from '@/hermes-shim/store/profile'

import { agentKey, sessionAgentKey, type SimplifiedAgent } from './use-simplified-agents'

export function startSimplifiedAgentSession(
  agent: Pick<SimplifiedAgent, 'connectionId' | 'profile' | 'targetProfile'>,
  options?: { preservePendingProject?: boolean }
): void {
  if (!options?.preservePendingProject) {
    clearPendingPortalProjectNewChat()
  }

  setWorkspaceScope('sessions')

  if (agent.connectionId) {
    newSessionInAgent({
      connectionId: agent.connectionId,
      profile: agent.profile,
      ...(agent.targetProfile ? { targetProfile: agent.targetProfile } : {})
    })
  } else {
    newSessionInProfile(agent.profile)
  }
}
