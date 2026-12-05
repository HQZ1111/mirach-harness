/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type PetActivity, type PetInfo } from '@/hermes-mirror/store/pet';
import { type PetPluginMessage } from '@/hermes-mirror/store/pet-plugin-messages';
/**
 * Controller for the pop-out pet overlay (main-renderer side).
 *
 * Shift-clicking the in-window pet "pops it out" into a transparent,
 * always-on-top OS window (created in electron/main.ts) that can leave the
 * app's bounds and stays visible while Hermes is minimized. That window carries
 * NO gateway connection — this renderer remains the single source of truth and
 * pushes the live pet state to it over IPC. Control flows back (pop the pet back
 * in, submit a composer message) via `onControl`.
 *
 * The overlay renders the same `PetSprite` / `PetBubble` as the in-window pet by
 * mirroring the reactive inputs of `$petState` (`$petInfo`, `$petActivity`, the
 * primary view's turn-busy and awaiting-response) into its own copies of those atoms — so the
 * popped-out mascot is pixel-identical and needs zero bespoke render logic.
 */
export interface PetOverlayBounds {
    x: number;
    y: number;
    width: number;
    height: number;
}
/**
 * Request to open the overlay window. `screen` says whether `bounds` are already
 * in absolute screen coordinates (a remembered/dragged spot) or in the main
 * window's viewport space (a fresh shift-click pop-out, which main.ts converts
 * by adding the content origin).
 */
export interface PetOverlayOpenRequest {
    bounds: PetOverlayBounds;
    screen?: boolean;
}
/** Everything the overlay needs to reproduce the live mascot. */
export interface PetOverlayStatePayload {
    info: PetInfo;
    activity: PetActivity;
    busy: boolean;
    awaiting: boolean;
    /** Drives the overlay's mail icon: a finish landed while you were away. */
    unread: boolean;
    /** Latest reaction — bumping its id forwards a burst to the overlay. */
    reaction: PetReaction | null;
    /** Live plugin bubble lines (`ctx.pet.say`); this renderer owns their expiry. */
    pluginMessages?: PetPluginMessage[];
}
export type PetOverlayControl = {
    type: 'pop-in';
} | {
    type: 'ready';
} | {
    type: 'submit';
    text: string;
} | {
    type: 'bounds';
    bounds: PetOverlayBounds;
} | {
    type: 'open-app';
} | {
    type: 'toggle-app';
} | {
    type: 'scale';
    scale: number;
};
export declare const $petOverlayActive: import("nanostores").PreinitializedWritableAtom<boolean> & object;
/**
 * Reaction signal forwarded to the popped-out overlay window via the state
 * mirror below. `id` is a monotonic nonce so the overlay fires once per bump;
 * `kind` selects the renderer (today only `vibe` → hearts). Generic on purpose
 * so future reactions (emoji, etc.) ride the same channel.
 */
export interface PetReaction {
    id: number;
    kind: string;
}
export declare const $petReaction: import("nanostores").PreinitializedWritableAtom<PetReaction | null> & object;
export declare const forwardPetReaction: (kind: string) => void;
/**
 * Window bounds (width/height) that fully contain the pet at a given scale, plus
 * the padding for its bubble/composer/drag margins. The single source of truth
 * for both the initial pop-out size and the live wheel-to-scale resize, so the
 * sprite is never cropped by the window edge no matter how big it's scaled.
 */
export declare function overlayWindowSize(frameW: number, frameH: number, scale: number): {
    width: number;
    height: number;
};
/**
 * Pop the pet out of the window. `petRect` is the in-window sprite's viewport
 * rect; we grow it to the padded overlay size and center the window on the
 * pet's old spot (main.ts adds the window's screen origin). If the user has
 * popped out before, reopen at that remembered desktop spot instead.
 */
export declare function popOutPet(petRect: PetOverlayBounds): void;
/**
 * Restore the overlay on boot if the pet was popped out when the app last
 * closed. Requires a remembered desktop spot — without one we fall back to the
 * in-window pet rather than spawning an orphan window at the origin.
 */
export declare function restorePetOverlay(): void;
/** Pop the pet back into the window (closes the overlay window). */
export declare function popInPet(): void;
/** Register the handler that turns an overlay composer submit into a real send. */
export declare function setPetOverlaySubmitHandler(fn: ((text: string) => void) | null): void;
/** Register the handler that opens the app to the most recent thread (mail icon). */
export declare function setPetOverlayOpenAppHandler(fn: (() => void) | null): void;
/** Register the handler that persists a scale resized via the overlay's Alt+wheel gesture. */
export declare function setPetOverlayScaleHandler(fn: ((scale: number) => void) | null): void;
/**
 * Wire the overlay→renderer control channel once. Returns a disposer. Idempotent
 * — a second call while already wired is a no-op.
 */
export declare function initPetOverlayBridge(): () => void;
