/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Composer focus + external-insert bus.
 *
 * Mutations from outside the composer (sidebar attach, drag drop, terminal
 * Cmd+L, preview console, etc.) dispatch through here. Each composer subscribes
 * and routes the work back into its own ref/state.
 *
 * `dispatch` defers to a macrotask so synchronous click/keydown handlers
 * (react-arborist row focus, picker `node.select()`) finish first and don't
 * steal focus from the composer effect.
 */
import type { InlineRefInput } from './inline-refs';
/** Composer routing key. The main chat is `'main'`, the edit composer
 *  `'edit'`; scoped composers (session tiles) use `'tile:<id>'`. */
export type ComposerTarget = 'edit' | 'main' | (string & {});
export type ComposerInsertMode = 'block' | 'inline' | 'prefix';
export interface FocusDetail {
    target: ComposerTarget;
    /** Append after focus (type-to-focus / soft `/`). */
    typeChar?: string;
    /** Set by the subscriber that owns `target`; an unclaimed `typeChar` is kept
     *  for the next composer that mounts there (see takeUnclaimedTypedChars). */
    claimed?: boolean;
}
interface InsertDetail {
    mode: ComposerInsertMode;
    target: ComposerTarget;
    text: string;
    /** Present when the caller wants an acknowledgement (plugin SDK
     *  `host.composer.insertText`); the claiming subscriber echoes it back on
     *  {@link INSERT_REPLY_EVENT}. Internal fire-and-forget inserts omit it. */
    token?: number;
}
interface InsertRefsDetail {
    refs: InlineRefInput[];
    target: ComposerTarget;
}
interface AttachImagesDetail {
    blobs: Blob[];
    target: ComposerTarget;
}
/** Inline edit composer root — mounted only while a user bubble is being edited. */
export declare const EDIT_COMPOSER_ROOT = "[data-slot=\"aui_edit-composer-root\"]";
interface SubmitDetail {
    /** Unique mounted composer surface captured at click time. */
    surfaceId: string;
    target: ComposerTarget;
    text: string;
    /** `hidden` types the persisted user row so no bubble renders — the
     *  off-screen path for widget intents. Omit for normal visible sends. */
    displayKind?: 'hidden';
}
/** Unique identity for the visible composer surface addressed by a submit. */
export declare const getVisibleComposerSurfaceId: (target: ComposerTarget) => string | null;
export declare const markActiveComposer: (target: ComposerTarget) => void;
/** Hand the routing key back when a composer unmounts, so `'active'` can never
 *  resolve to a composer that no longer has a subscriber — such a request is
 *  dispatched and then dropped by every mounted composer's target filter, and
 *  nothing re-marks the active composer on its own.
 *
 *  Guarded on identity: a composer unmounting AFTER another one claimed the key
 *  (closing a background tile, a deferred edit-close cleanup) must not steal it
 *  from the live claimant. Falls through to {@link resolveActive} when the
 *  caller's surface is buried rather than gone, so closing on a tab switch that
 *  already re-fronted another chat surfaces there immediately. */
export declare const releaseActiveComposer: (target: ComposerTarget) => void;
/** The composer that last held focus — the target `'active'` resolves to.
 *  Used by broadcast listeners (voice, Esc-to-stop) to act on exactly one.
 *  Heals a stale claim the same way {@link requestComposerFocus} does, so Esc
 *  and type-to-focus never disagree after a tab switch left the bus pointing at
 *  a keep-alive-mounted background composer. */
export declare const getActiveComposer: () => ComposerTarget;
/** Take (and clear) the keystrokes typed for `target` while no composer owned
 *  it. `adoptedSessionKey` is the session whose announced handoff the calling
 *  composer just adopted (null when it adopted none): only that chat gets the
 *  keys, appended after its carried draft. Any other composer gets nothing —
 *  the keys stay with the handoff, like the carried draft does, and are
 *  dropped once that handoff is no longer announced (abandoned). */
export declare const takeUnclaimedTypedChars: (target: ComposerTarget, adoptedSessionKey: string | null) => string;
export declare const requestComposerFocus: (target?: ComposerTarget | "active", { typeChar }?: {
    typeChar?: string;
}) => void;
export declare const requestComposerInsert: (text: string, { mode, target }?: {
    mode?: ComposerInsertMode;
    target?: ComposerTarget | "active";
}) => void;
/** Acked insert for the plugin SDK (`host.composer.insertText`).
 *
 *  Same trim + deferred dispatch as {@link requestComposerInsert}, plus a
 *  token the claiming surface echoes on {@link INSERT_REPLY_EVENT}. Resolves
 *  false when the text trims to nothing, when no mounted surface claims the
 *  address, or when none answers within the settle window — so a plugin gets
 *  the same fail-closed success signal as `setDraft`/`submit` instead of a
 *  silent no-op. Internal callers keep the fire-and-forget form above. */
export declare const requestComposerInsertAcked: (text: string, { mode, target }?: {
    mode?: ComposerInsertMode;
    target?: ComposerTarget | "active";
}) => Promise<boolean>;
/** Subscriber-side ack for {@link requestComposerInsertAcked}: the surface that
 *  appended the text reports success so the plugin's promise settles. A token-less
 *  insert (the internal bus) is a no-op here. */
export declare const ackComposerInsert: (token: number | undefined, ok: boolean) => void;
export declare const onComposerFocusRequest: (handler: (detail: FocusDetail) => void) => () => void;
export declare const onComposerInsertRequest: (handler: (detail: InsertDetail) => void) => () => void;
/** Attach image blobs to a composer's attachment set — the unfocused-paste
 *  path (paste-to-focus) hands clipboard images over here. The edit composer
 *  takes no attachments (its own paste path ignores images), so a request
 *  resolving to `'edit'` is dropped by that surface's target filter. */
export declare const requestComposerAttachImages: (blobs: Blob[], { target }?: {
    target?: ComposerTarget | "active";
}) => void;
export declare const onComposerAttachImagesRequest: (handler: (detail: AttachImagesDetail) => void) => () => void;
/** Insert typed ref chips (carrying a display label) into a composer — the
 * structured cousin of {@link requestComposerInsert}, used for session links. */
export declare const requestComposerInsertRefs: (refs: InlineRefInput[], { target }?: {
    target?: ComposerTarget | "active";
}) => void;
export declare const onComposerInsertRefsRequest: (handler: (detail: InsertRefsDetail) => void) => () => void;
/** Durable or runtime ids a mounted composer answers for (primary: both;
 *  tile: its stored id; plus the queue-edit key the draft stash is keyed by).
 *  `active` addresses the composer the bus currently routes to, whatever
 *  session it holds — the read/write cousin of the mutations' 'active' target. */
export interface DraftRequestDetail {
    token: number;
    ids: string[];
    active?: boolean;
    /** Set-draft payload; absent on read requests. */
    text?: string;
    /** Stamped by the first owning surface so a second owner of the same id
     *  (the primary pane plus a keep-alive tile showing that session) skips it. */
    claimed?: boolean;
}
/** Read a mounted composer's LIVE draft (the stash only holds the last
 *  debounced persist). `ids` are the session ids to answer for; the first
 *  relevant surface replies. Resolves null when no mounted composer answers —
 *  callers fall back to `takeSessionDraft` for the persisted copy. */
export declare const requestComposerGetDraft: (ids: string[], opts?: {
    active?: boolean;
}) => Promise<null | {
    text: null | string;
}>;
/** Replace a mounted composer's draft (the app's own paint path — the text
 *  re-renders through `renderComposerContents`, so `@`-ref / `/`-command
 *  tokens hydrate as chips exactly like official paste). Returns false when
 *  no mounted surface answers; never writes another session's composer. */
export declare const requestComposerSetDraft: (ids: string[], text: string, opts?: {
    active?: boolean;
}) => Promise<boolean>;
/** Subscribe one mounted composer to draft read/write requests. `getIds` is
 *  consulted per request (the surface's session identity changes as the user
 *  navigates); `isActive` reports whether the focus bus currently routes to
 *  this composer. An `active` request is answered only by the surface the bus
 *  routes to; an id-addressed request only by a surface owning one of its ids
 *  — the rest stay ignored so N mounted composers coexist on the bus. `read`
 *  answers with the live text; `write` replaces the draft and reports success. */
export declare const onComposerDraftRequests: (address: {
    getIds: () => string[];
    isActive: () => boolean;
}, handlers: {
    read: () => null | string;
    write: (text: string) => boolean;
}) => () => void;
/** Submit a prompt through a composer as if the user typed + sent it. Lets
 * external panels (e.g. the review pane's "let the agent ship it" button) hand
 * the agent a task without the user round-tripping through the input. */
export declare const requestComposerSubmit: (text: string, { displayKind, surfaceId: requestedSurfaceId, target }?: {
    displayKind?: "hidden";
    surfaceId?: null | string;
    target?: ComposerTarget | "active";
}) => boolean;
export declare const onComposerSubmitRequest: (handler: (detail: SubmitDetail) => void) => () => void;
/** Toggle ONE composer's voice conversation — the `composer.voice` hotkey
 *  reaches the composer that owns voice. Defaults to the active
 *  composer so N tiles don't all flip together. */
export declare const requestVoiceToggle: (target?: ComposerTarget | "active") => void;
export declare const onComposerVoiceToggleRequest: (handler: (target: ComposerTarget) => void) => () => void;
/** Start or stop dictation on one composer. Like voice conversation, the
 * rebindable action targets only the active visible composer. */
export declare const requestComposerDictation: (target?: ComposerTarget | "active") => void;
export declare const onComposerDictationRequest: (handler: (target: ComposerTarget) => void) => () => void;
/** Toggle ONE composer's model menu — the `composer.modelPicker` hotkey.
 *  Targets the pane under the pointer first (the tab-verb convention), then
 *  the active composer. Returns false when no chat surface is on screen at
 *  all (settings, profiles…), so the caller can fall back to the full
 *  model-picker dialog instead of dispatching into the void. */
export declare const requestModelMenuToggle: () => boolean;
export declare const onComposerModelMenuRequest: (handler: (target: ComposerTarget) => void) => () => void;
/**
 * Focus a composer input across React commit + browser focus restore.
 *
 * The triple-call survives:
 *   - sync: contenteditable already mounted
 *   - rAF:  React just committed a `renderComposerContents` swap
 *   - 0ms:  browser focus reclaim from a click target inside an external panel
 */
export declare const focusComposerInput: (el: HTMLElement | null) => void;
/** Drop focus from the main composer input (status-stack chrome, sidebar, etc.).
 *  Skips inactive tabs — they stay mounted, so an unscoped lookup can land on a
 *  background composer and leave the visible one focused. */
export declare const blurComposerInput: () => void;
export {};
