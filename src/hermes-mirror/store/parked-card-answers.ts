import { atom, type ReadableAtom } from 'nanostores'

import { isOnboardingChat } from './onboarding-session'

/** Answers a card parked on `sessionId` with composer text: null when no card of this kind takes it,
 *  else a promise of whether the answer reached the backend. */
export type ParkedCardAnswer = (sessionId: string, text: string) => null | Promise<boolean>

/** One card kind: its typed-answer handler, whether a card of it waits on a session, and the store that
 *  predicate reads (watched so the composer redraws when a card parks or settles). */
export interface ParkedCardKind {
  $requests: ReadableAtom<object>
  answer: ParkedCardAnswer
  /** Takes typed text only in the onboarding chat; elsewhere the text is sent as a normal message. */
  onboardingOnly?: boolean
  /** Closes the card unanswered, so a message that cannot answer it (attachments, a slash command) runs. */
  skip?: (sessionId: string) => boolean
  /** Closes the card unanswered because the user sent a message instead. The card's turn ends on that
   *  answer, so the message runs as the next turn. True when a card closed. */
  yieldToMessage?: (sessionId: string) => boolean
  waiting: (sessionId: string) => boolean
}

const kinds = new Map<string, ParkedCardKind>()

const kindsFor = (sessionId: string) => {
  const onboarding = isOnboardingChat(sessionId)

  return [...kinds.values()].filter(kind => onboarding || !kind.onboardingOnly)
}

// Bumped when a kind registers, unregisters or its store changes, so per-session views re-ask every kind.
const $revision = atom(0)
const bump = () => $revision.set($revision.get() + 1)

/** Register a card kind under `id`. Returns the unregister function. */
export function registerParkedCardAnswer(id: string, kind: ParkedCardKind): () => void {
  kinds.set(id, kind)
  const unlisten = kind.$requests.listen(bump)
  bump()

  return () => {
    unlisten()

    if (kinds.get(id) === kind) {
      kinds.delete(id)
      bump()
    }
  }
}




