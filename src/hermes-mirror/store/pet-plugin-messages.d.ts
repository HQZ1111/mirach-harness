/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Plugin lines for the pet's speech bubble — the store behind `ctx.pet.say`.
 *
 * A plugin hands the host a short plain-text line; the host owns where and
 * when it shows (the core `PetBubble`, in-window and in the pop-out overlay),
 * so no plugin ever has to locate the pet in the app DOM or float its own
 * overlay over it. Every line is:
 *
 *  - plain text: control characters stripped, whitespace collapsed, capped at
 *    `PET_MESSAGE_MAX_CHARS` (rendered as a React text node, never HTML);
 *  - attributed: it carries the plugin id and its display name, which the
 *    bubble prints as a small label;
 *  - short-lived: a TTL (default `PET_MESSAGE_DEFAULT_TTL_MS`, clamped) retires
 *    it, and the disposer `say` returns retires it early;
 *  - bounded: each plugin holds at most `PET_MESSAGE_MAX_PER_PLUGIN` live lines
 *    and gets `PET_MESSAGE_RATE_LIMIT` says per `PET_MESSAGE_RATE_WINDOW_MS`.
 *
 * The bubble shows the newest live line. The owning plugin's context clears
 * all of its lines when it unloads or is disabled.
 */
export type PetMessageTone = 'error' | 'info' | 'wait';
export interface PetSayOptions {
    /** Stable key within your plugin. Saying again with the same id replaces
     *  that line in place (a ticking counter, a refreshed balance). */
    id?: string;
    /** Visual tone: `info` (default, no glyph), `wait` (clock), `error` (alert). */
    tone?: PetMessageTone;
    /** How long the line stays up, in ms. Clamped to 1 s – 30 s; default 6 s. */
    ttlMs?: number;
}
/** One live plugin line. Plain data so it can cross to the overlay window. */
export interface PetPluginMessage {
    /** `<pluginId>:<id>` — unique across plugins. */
    key: string;
    pluginId: string;
    /** Display label (the plugin's name, else its id). */
    pluginName: string;
    text: string;
    tone: PetMessageTone;
    /** Monotonic; the bubble shows the highest. */
    seq: number;
}
export declare const PET_MESSAGE_MAX_CHARS = 120;
export declare const PET_MESSAGE_LABEL_MAX_CHARS = 32;
export declare const PET_MESSAGE_DEFAULT_TTL_MS = 6000;
export declare const PET_MESSAGE_MIN_TTL_MS = 1000;
export declare const PET_MESSAGE_MAX_TTL_MS = 30000;
export declare const PET_MESSAGE_MAX_PER_PLUGIN = 3;
export declare const PET_MESSAGE_RATE_LIMIT = 10;
export declare const PET_MESSAGE_RATE_WINDOW_MS = 10000;
export declare const $petPluginMessages: import("nanostores").PreinitializedWritableAtom<PetPluginMessage[]> & object;
/** The line the bubble shows: the newest live one, or null. */
export declare const $petPluginMessage: import("nanostores").ReadableAtom<PetPluginMessage | null>;
/** Normalise arbitrary input to one capped line of plain text ('' = nothing to say). */
export declare function sanitizePetText(value: unknown, max?: number): string;
/**
 * Show `text` in the pet bubble on behalf of `pluginId`. Returns a disposer
 * that removes the line early (idempotent; a no-op once replaced or expired).
 * Empty text, or a say over the plugin's rate limit, shows nothing.
 */
export declare function sayPetMessage(pluginId: string, pluginName: string, text: unknown, options?: PetSayOptions): () => void;
/** Remove one of a plugin's lines by its `id`, or every line it owns. */
export declare function clearPetMessages(pluginId: string, id?: string): void;
/** Overlay window: adopt the main renderer's list verbatim (it owns expiry). */
export declare function mirrorPetPluginMessages(list: unknown): void;
/** Test seam: drop every line, timer, and rate-limit window. */
export declare function resetPetPluginMessages(): void;
