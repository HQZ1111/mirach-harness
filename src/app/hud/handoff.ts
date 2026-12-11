/**
 * HUD ⇄ app-window handoff.
 *
 * The gateway binds a session's event stream to exactly ONE socket — the last
 * one to submit or resume it (`session["transport"]`). The HUD is a full
 * renderer with its own socket, so entering HUD mode moves that binding to the
 * HUD and the app window stops hearing the session entirely: no deltas, no
 * turn-complete, no draft clear. Nothing to poll for either, since mid-turn
 * there is nothing persisted to re-pull.
 *
 * So leaving HUD mode is a re-home, not a window close. The app window resumes
 * the session the HUD ended on — the existing hydration path, which rebinds the
 * transport, reconciles the transcript, and picks up an in-flight turn — and
 * repaints its composer from the shared draft stash the HUD has been writing.
 */

import { useStore } from '@nanostores/react'
import { useEffect, useRef } from 'react'

import { reloadPersistedDrafts, requestComposerDraftSync } from '@/store/composer'
import { reportHudSession, watchHudState } from '@/store/hud'
import { $selectedStoredSessionId } from '@/store/session'
import { focusOpenSession, sessionTileDelegate } from '@/store/session-states'
import { isHudWindow } from '@/store/windows'

import { getActiveComposer, requestComposerFocus } from '../chat/composer/focus'
import { openSession, type OpenSessionNavigate } from '../open-session'
import { sessionRoute } from '../routes'

/** Session tiles route on `tile:<storedSessionId>` (see session-tile.tsx). */
const TILE_TARGET_PREFIX = 'tile:'

/**
 * The conversation HUD mode should open on: whichever chat surface the user is
 * actually looking at.
 *
 * `$selectedStoredSessionId` is the WORKSPACE pane's session, so reading it
 * alone sent the main tab into the HUD no matter which tile was fronted — the
 * tabs exist precisely so that isn't the same question. `getActiveComposer()`
 * already answers it for the focus bus, healing to the visible surface when its
 * cached claim is buried or gone, and a tile's routing key IS its stored
 * session id.
 */
export function hudTargetSessionId(): null | string {
  const target = getActiveComposer()
  const tile = target.startsWith(TILE_TARGET_PREFIX) ? target.slice(TILE_TARGET_PREFIX.length) : null

  return tile || $selectedStoredSessionId.get()
}

interface HudHandoffParams {
  navigate: OpenSessionNavigate
  resumeSession: (storedSessionId: string) => unknown
}

/** App-window side: take the session back when the HUD goes away. Also keeps
 *  the titlebar toggle honest when the HUD is closed from its own side. */

/** HUD side: follow a retarget. Asking for HUD mode from another tab while the
 *  HUD is already up switches the conversation showing in it. */

/** HUD side: keep main told which session this window is on. */

