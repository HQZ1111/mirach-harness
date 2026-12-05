/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Petdex mascot state for the desktop floating pet.
 *
 * The spritesheet payload comes from the gateway `pet.info` RPC (shared with
 * the TUI). The animation *state* is derived here from the same activity
 * signals the chat already tracks, mirroring the priority order documented in
 * `agent/pet/state.py` so the Python and TS surfaces never drift.
 */
export type PetState = 'idle' | 'wave' | 'run' | 'failed' | 'review' | 'jump' | 'waiting';
export interface PetInfo {
    enabled: boolean;
    slug?: string;
    displayName?: string;
    mime?: string;
    spritesheetBase64?: string;
    spritesheetRevision?: string;
    frameW?: number;
    frameH?: number;
    framesPerState?: number;
    framesByState?: Record<string, number>;
    framesByRow?: Record<string, number>;
    loopMs?: number;
    scale?: number;
    stateRows?: string[];
}
export interface PetInfoMeta {
    enabled: boolean;
    slug?: string;
    displayName?: string;
    scale?: number;
    spritesheetRevision?: string;
}
export declare function hasPetSpriteForMeta(info: PetInfo, meta: PetInfoMeta): boolean;
export declare function mergePetInfoMeta(info: PetInfo, meta: PetInfoMeta): PetInfo;
export interface PetActivity {
    busy?: boolean;
    awaitingInput?: boolean;
    toolRunning?: boolean;
    reasoning?: boolean;
    error?: boolean;
    justCompleted?: boolean;
    celebrate?: boolean;
}
/**
 * Resolve the animation state from coarse activity signals.
 *
 * Priority (highest first) mirrors `agent.pet.state.derive_pet_state`:
 * error → celebrate → justCompleted → awaitingInput → toolRunning → reasoning →
 * busy → idle. `awaitingInput` (a clarify/approval blocking on the user) outranks
 * the in-flight signals because the turn is paused on you, not working.
 */
export declare function derivePetState(activity: PetActivity): PetState;
export declare const $petInfo: import("nanostores").PreinitializedWritableAtom<PetInfo> & object;
export declare const $petActivity: import("nanostores").PreinitializedWritableAtom<PetActivity> & object;
/** Pet installed + enabled with a loaded spritesheet (ready to show/react). */
export declare const $petActive: import("nanostores").ReadableAtom<boolean>;
/**
 * Profile the pet RPCs should resolve against. Pets are per-profile — the active
 * pet (`display.pet.*`) and the installed sprites live under each profile's
 * HERMES_HOME — so every pet RPC carries this. The gateway no-ops it for the
 * launch profile (own-profile backends already resolve it) and rebinds for any
 * other profile, which is what makes per-profile pets work in app-global remote
 * mode (one backend serving every profile).
 */
export declare function petProfile(): string;
/**
 * Pet-local "you have a new message" flag, surfaced as the overlay's mail icon.
 * Deliberately not real unread tracking: it flips on when a turn finishes while
 * the app isn't focused, and off when the user opens the app via the mail icon
 * (or returns to the window). No persistence — it's a glance hint, not state.
 */
export declare const $petUnread: import("nanostores").PreinitializedWritableAtom<boolean> & object;
export declare const markPetUnread: () => void;
export declare const clearPetUnread: () => void;
/** Steady activity flags (toolRunning / reasoning) set + cleared by the stream. */
export declare const setPetActivity: (next: Partial<PetActivity>) => void;
/** Fire a transient reaction beat (error / celebrate / justCompleted) that
 *  decays back to the steady state after `ms`.
 *
 *  Each beat first clears its siblings so a stale one can't win the priority
 *  race: without this, a completion beat (`celebrate`) would merge on top of a
 *  lingering `error`, and `derivePetState` checks `error` first — so a clean
 *  finish would render the sad/failed pose. */
export declare const flashPetActivity: (next: Partial<PetActivity>, ms?: number) => void;
export declare const setPetInfo: (info: PetInfo) => void;
export declare const $petRoam: import("nanostores").PreinitializedWritableAtom<boolean> & object;
export declare const setPetRoam: (on: boolean) => void;
/**
 * The pose the roam loop is currently driving: `run` while walking a surface,
 * `jump` while hopping/falling between surfaces, or `null` at rest. Surfaced
 * through `$petState` (below) so the canvas animates the wander without any prop
 * change or re-render — it already subscribes to `$petState`.
 */
export declare const $petMotion: import("nanostores").PreinitializedWritableAtom<PetState | null> & object;
/**
 * Horizontal travel direction while roaming: -1 left, 1 right, 0 not walking.
 * The floating pet maps this to the directional run row + mirror, keeping the
 * wander loop free of sprite-row knowledge.
 */
export declare const $petRoamDir: import("nanostores").PreinitializedWritableAtom<0 | 1 | -1> & object;
/**
 * Whether the agent-driven state is at rest (plain `idle`). The roam loop gates
 * on this — never on `$petState` itself, which would feed back on its own
 * `$petMotion`-driven pose and stall the wander.
 */
export declare const $petAtRest: import("nanostores").ReadableAtom<boolean>;
/**
 * The live pet state. Activity always wins; only when the agent is at rest does
 * a roam pose (walking → `run`, hopping → `jump`) show through, so the wander
 * reads as deliberate movement.
 */
export declare const $petState: import("nanostores").ReadableAtom<"failed" | "idle" | "waiting" | "review" | "run" | "wave" | "jump">;
