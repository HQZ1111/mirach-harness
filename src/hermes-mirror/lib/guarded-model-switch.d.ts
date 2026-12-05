/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** The gateway's model-switch handshake shape — shared by `config.set model`
 *  and `profiles.configure` (Bots editor). `confirm_required: true` means the
 *  switch was intentionally NOT applied and the gateway is waiting for a
 *  resend that carries `confirm_expensive_model: true`. */
export interface GuardedModelSwitchResult {
    confirm_message?: string;
    confirm_required?: boolean;
    deferred?: boolean;
}
export interface SurfaceModelSwitchConfirmOptions<T extends GuardedModelSwitchResult> {
    /** The gateway's `confirm_message`, when present. */
    confirmMessage?: string;
    /** Error-toast copy when the confirmed resend still fails. */
    failureMessage: string;
    /** Runs after the confirmed resend succeeds (cache invalidation etc.). */
    finish?: (result: T | undefined) => void;
    /** Staleness guard — the session/model can move on while the dialog is
     *  open. Return true to make the answered confirm a no-op (with a notice
     *  saying so) instead of clobbering the newer choice. */
    isStale?: () => boolean;
    /** The model the switch targets — named in the dialog title when known. */
    model?: string;
    /** Optimistically repaint the pending selection before the resend. */
    repaint?: () => void;
    /** Resend the switch WITH `confirm_expensive_model: true`. */
    requestConfirmed: () => Promise<T | undefined>;
    /** Undo the optimistic repaint when the confirmed resend fails. */
    rollback?: () => void;
}
/**
 * THE confirm flow for guarded model switches — every surface that can
 * receive `confirm_required` from a model switch (core picker via
 * `config.set`, Bots editor via `profiles.configure`, future surfaces) routes
 * it through here so there is exactly one applier and no forked confirm
 * logic per surface (#95293).
 *
 * A refused switch is a decision, not a notification: it asks through
 * `confirm()` — the app's ConfirmDialog — so there is a real decline button,
 * Esc/backdrop/✕ all mean "keep current model", and the dialog owns focus
 * while it waits (#112458). Declining is free: nothing was applied. Only a
 * confirmed answer resends with `confirm_expensive_model: true`; a resend
 * that STILL answers `confirm_required` is treated as a failure — the gateway
 * asked twice, something is wrong; never loop.
 *
 * Resolves `true` when the switch was applied, `false` when it was declined,
 * went stale, or failed (a failure surfaces its own toast).
 */
export declare function surfaceModelSwitchConfirm<T extends GuardedModelSwitchResult>(options: SurfaceModelSwitchConfirmOptions<T>): Promise<boolean>;
