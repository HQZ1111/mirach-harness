/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface CommandsCatalogSection {
    name: string;
    pairs: [string, string][];
}
export interface CommandCatalogMeta {
    argument_mode?: 'mixed' | 'options' | 'text' | null;
    desktop?: string | null;
    /** Subcommands the desktop surface may offer and forward; absent = all. */
    desktop_subcommands?: readonly string[] | null;
}
export interface CommandsCatalogLike {
    canon?: Record<string, string>;
    categories?: CommandsCatalogSection[];
    commands?: Record<string, CommandCatalogMeta>;
    pairs?: [string, string][];
    /** `/old` (lowercase, hyphen spelling) -> localized notice naming its replacement. Retired names
     *  are absent from `pairs`/`canon`/`commands`; typing one shows the notice and runs nothing. */
    retired?: Record<string, string>;
    skill_count?: number;
    skills?: SkillCatalogMap;
    warning?: string;
}
/**
 * Per-skill ranking data from `commands.catalog`, keyed by slash command.
 * Absent on older backends — every helper below degrades to "no ranking,
 * hide nothing".
 */
export interface SkillCatalogEntry {
    /** Where the skill came from; matches `/api/skills` provenance ('agent' = 'local'). */
    origin?: 'bundled' | 'hub' | 'local';
    /** Observed activity (use + view + patch) — the same number Capabilities shows. */
    usage?: number;
}
export type SkillCatalogMap = Record<string, SkillCatalogEntry>;
export interface DesktopSlashCompletion {
    display: string;
    meta: string;
    text: string;
}
export interface DesktopThemeCommandOption {
    description: string;
    label: string;
    name: string;
}
/**
 * Local client action a command resolves to. Each id maps to exactly one
 * handler in the dispatcher (`use-prompt-actions`), so adding a command never
 * means adding a branch to a switch ladder — you add a row here + a handler
 * keyed by the id.
 */
export type DesktopActionId = 'agents' | 'background' | 'backup' | 'branch' | 'browser' | 'btw' | 'compress' | 'config' | 'export' | 'handoff' | 'hatch' | 'help' | 'history' | 'import' | 'journey' | 'new' | 'palette' | 'pet' | 'profile' | 'queue' | 'reasoning' | 'retry' | 'rollback' | 'save' | 'skin' | 'steer' | 'stop' | 'timestamps' | 'title' | 'undo' | 'wake' | 'yolo';
/** A command fulfilled by opening a desktop overlay picker. */
export type DesktopPickerId = 'model' | 'session';
/** Why a known Hermes command has no desktop UI surface. */
export type DesktopUnavailableReason = 'advanced' | 'composer-voice' | 'messaging' | 'settings' | 'terminal';
/**
 * How the desktop fulfils a command. This is the single discriminator the
 * dispatcher, popover, pills, and pickers all read — no parallel block-lists.
 *
 * - `action`     → handled by a local client handler (new chat, branch, …)
 * - `picker`     → opens an overlay (`/model`, `/resume`); a typed arg is
 *                  resolved by that picker instead of falling through
 * - `rpc`        → dedicated gateway RPC named on the surface. The dispatcher
 *                  calls it directly with the params built by `buildParams`,
 *                  bypassing `slash.exec` / `command.dispatch`. Reserved for
 *                  commands that have a first-class RPC handler in
 *                  `tui_gateway/server.py` (e.g. `/save` → session.save).
 * - `exec`       → runs on the backend via slash.exec / command.dispatch and
 *                  renders its text output inline. Only commands WITHOUT a
 *                  dedicated RPC should stay here.
 * - `unavailable`→ a known command with genuinely no desktop UI (terminal-only,
 *                  messaging-only, …); shows a reason instead of executing
 */
export type DesktopCommandSurface = {
    kind: 'action';
    action: DesktopActionId;
} | {
    kind: 'picker';
    picker: DesktopPickerId;
} | {
    kind: 'rpc';
    rpc: string;
    timeoutMs?: number;
    buildParams: (ctx: SlashCommandBuildCtx) => Record<string, unknown>;
} | {
    kind: 'exec';
} | {
    kind: 'unavailable';
    reason: DesktopUnavailableReason;
};
/**
 * Inputs a `buildParams` function receives. The dispatcher passes session id,
 * the typed arg, and the canonical command name so handlers can construct
 * the exact JSON the gateway method expects.
 */
export interface SlashCommandBuildCtx {
    arg: string;
    command: string;
    name: string;
    sessionId: string;
}
/**
 * How arguments behave in the Desktop composer.
 *
 * - `options` → a finite completion list; picking or fully typing an option may
 *               commit the complete directive as a chip.
 * - `text`    → arbitrary prose; the command and its argument stay editable.
 * - `mixed`   → offers subcommand completions but also accepts arbitrary prose.
 */
export type DesktopSlashArgumentMode = 'mixed' | 'options' | 'text';
export interface DesktopCommandSpec {
    /** Canonical command, leading slash included (e.g. `/resume`). */
    name: string;
    /** Popover/help label; omitted for unavailable commands (never surfaced). */
    description?: string;
    aliases?: string[];
    surface: DesktopCommandSurface;
    /**
     * Hide from the slash popover / completions while still letting it execute.
     * Used for picker commands reachable from chrome (the model picker lives on
     * the status bar), so the popover doesn't dead-end on inline completion.
     */
    hidden?: boolean;
    /** Composer behavior for text following the command token. */
    argumentMode?: DesktopSlashArgumentMode;
    /**
     * Subcommands (first argument token) the desktop may forward when the
     * command is exec-routed. Absent = the whole family is allowed. Registry
     * commands declare this as `desktop_subcommands` so a desktop-relevant
     * review slice can be exposed without widening CLI-hub mutations
     * (e.g. `/skills install`).
     */
    desktopSubcommands?: readonly string[];
}
/**
 * Commands the Python registry has never heard of, so they cannot ride the
 * dump above. `/density`, `/details`, `/logs`, `/mouse` are Ink-process-local
 * display toggles handled inside `ui-tui/src/app/slash/commands/core.ts`
 * (three are advertised through `tui_gateway/server.py::_TUI_EXTRA`); `/pets`
 * is the plural typo of the desktop's own `/pet` action and points at the
 * sidebar instead of falling through as an unknown skill.
 */
export declare const TS_ONLY_NO_DESKTOP_SURFACE: Record<DesktopUnavailableReason, readonly string[]>;
/** Resolve a command (or alias) to its desktop spec, or null for unknown/extension commands. */
export declare function resolveDesktopCommand(command: string): DesktopCommandSpec | null;
/** Gates execution: true unless the command is a known no-desktop-surface
 *  command. Pass the typed `arg` for registry-narrowed commands
 *  (`desktop_subcommands`): when the invocation's first token is an allowed
 *  subcommand (`/skills pending`) it execs even though the bare command
 *  resolves to `unavailable`. */
export declare function isDesktopSlashCommand(command: string, arg?: string): boolean;
export declare function desktopSlashCommandArgumentMode(command: string): DesktopSlashArgumentMode | null;
export declare function filterDesktopCommandsCatalog(catalog: CommandsCatalogLike, sessionId?: null | string): CommandsCatalogLike;
