/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Composer micro actions — the floating pill strip at the top of the composer's
 * overlay lane.
 *
 * A badge is a label and a `run`; what it does is entirely the registrar's
 * business. Core ships none — the strip is a seam, filled by contributions to
 * the `composer.microActions` area (see `composer/contrib.ts`).
 *
 * Session-scoped like every other stack feed: keyed by RUNTIME session id, and
 * written immutably per key so `useSessionSlice` bails out on other sessions'
 * churn.
 */
export interface ComposerAction {
    /** Stable within a session; also the render key. */
    id: string;
    label: string;
    /** Codicon name rendered before the label. */
    icon?: string;
    disabled?: boolean;
    /** What the badge does. Anything: submit a prompt, open a pane, call the
     *  gateway. Receives the session it was registered for. */
    run: (sessionId: string) => Promise<void> | void;
}
export declare const $composerActionsBySession: import("nanostores").PreinitializedWritableAtom<Record<string, ComposerAction[]>> & object;
/**
 * Publish this session's badge set.
 *
 * A no-op resolve must not write: providers are re-resolved on every composer
 * render, and an equal-but-fresh array would re-render the stack on every
 * keystroke. An unchanged set keeps its previous reference, so the store stays
 * quiet.
 */
export declare function setComposerActions(sid: string, actions: ComposerAction[]): void;
