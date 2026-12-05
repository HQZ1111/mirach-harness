/**
 * The slash-command wire contract every TypeScript surface shares: how a typed
 * line splits into `name` + `arg`, and the `command.dispatch` response union
 * (`tui_gateway/methods_tools.py::command.dispatch`). One parser, so a fix such
 * as the multi-line argument bug (#41323, #55510) reaches desktop and TUI at
 * once instead of landing in whichever copy the reporter happened to use.
 */

/** A slash COMMAND invocation: `/` at position 0, a bare name, then whitespace
 *  or end. `/usr/local` (second slash) and `run /clean` (not at 0) are prose. */
export const SLASH_COMMAND_RE = /^\/[^\s/]*(?:\s|$)/
const NAME_INDEXES = new WeakMap<object, ReadonlyMap<string, string>>()
export interface ParsedSlashCommand {
  /** Argument text with the outer whitespace removed; interior kept verbatim. */
  arg: string
  /** Lower-cased command name without the slash; '' for `/`, `/   `, `/ words`. */
  name: string
}
export interface ExecCommandDispatchResponse {
  output?: string
  type: 'exec' | 'plugin'
}

export interface AliasCommandDispatchResponse {
  target: string
  type: 'alias'
}

export interface SkillCommandDispatchResponse {
  /** The invocation the UI renders (`/work fix the leak`). `message` is the
   *  expanded skill body — model-facing scaffolding no surface may show. */
  display?: string
  message?: string
  name: string
  type: 'skill'
}

export interface SendCommandDispatchResponse {
  /** Set for a skill-bundle send: see SkillCommandDispatchResponse.display. */
  display?: string
  message: string
  notice?: string
  type: 'send'
}

export interface PrefillCommandDispatchResponse {
  message: string
  notice?: string
  type: 'prefill'
}

export type CommandDispatchResponse =
  | AliasCommandDispatchResponse
  | ExecCommandDispatchResponse
  | PrefillCommandDispatchResponse
  | SendCommandDispatchResponse
  | SkillCommandDispatchResponse
