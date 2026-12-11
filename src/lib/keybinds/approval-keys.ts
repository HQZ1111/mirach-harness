import { getActiveComposer } from '@/app/chat/composer/focus'
import { RICH_INPUT_SLOT } from '@/app/chat/composer/rich-editor'
import { queryAllVisible } from '@/components/pane-shell/pane-visibility'

import { isEditableTarget } from './combo'
import { composerFocusBlockedBySurface, isActivateOnEnterTarget } from './composer-focus-keys'

let heldStack: HTMLElement | null = null

export function releaseApprovalKey(): void {
  heldStack = null
}

function activeApprovalStack(): HTMLElement | undefined {
  const target = getActiveComposer()

  return queryAllVisible<HTMLElement>('[data-approval-stack]').find(stack => {
    const surface = stack.closest<HTMLElement>('[data-composer-target]')

    return (
      Boolean(stack.querySelector('[data-stack-active="true"]')) &&
      !stack.closest('[inert]') &&
      (!surface || surface.dataset.composerTarget === target)
    )
  })
}

/** One dispatch per keydown, never one listener per card or per session. */

