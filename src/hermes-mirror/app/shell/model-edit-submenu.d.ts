/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** How "fast" is achieved for a given model — two different mechanisms:
 *  - `param`: the Anthropic/OpenAI `speed=fast` request parameter.
 *  - `variant`: a separate `…-fast` sibling model selected via the model field.
 */
export type FastControl = {
    kind: 'none';
} | {
    kind: 'param';
    on: boolean;
    canEnable?: boolean;
} | {
    kind: 'variant';
    baseId: string;
    fastId: string;
    on: boolean;
};
/** OpenAI Daybreak: one profile-wide switch the owning surface writes (`agent.daybreak`). */
export interface DaybreakControl {
    on: boolean;
    set: (on: boolean) => void;
}
/** Resolve the fast mechanism for a model: prefer the speed=fast parameter
 *  when the backend supports it, else fall back to a `…-fast` sibling model. */
export declare function resolveFastControl(model: string, providerModels: readonly string[], paramSupported: boolean, currentFastMode: boolean): FastControl;
interface ModelEditSubmenuProps {
    /** Whether this model can turn thinking off. False on reasoning-mandatory
     *  routes, whose upstream rejects a disable — the toggle is hidden rather
     *  than offered as a control that silently does nothing. */
    canDisableReasoning?: boolean;
    /** Present only on models this account's Codex catalog lists for Daybreak. */
    daybreak?: DaybreakControl;
    /** The profile's configured default effort — what an unset row inherits.
     *  Passed in (not read from a store) so this submenu stays pure. */
    defaultEffort: string;
    /** This row's effective reasoning effort (live for the active model, else its
     *  preset) — the submenu shows and edits from this, never the raw session. */
    effort: string;
    /** Gateway-reported level the route actually sends for `effort` (active row
     *  only; '' = unknown). A clamped pick is spelled out on its radio row. */
    effortWire?: string;
    /** How fast mode is offered for this model (param toggle vs. variant swap). */
    fastControl: FastControl;
    serviceTier?: string;
    ultrafastSupported?: boolean;
    /** Whether this row's model is the active one. */
    isActive: boolean;
    /** This row's model id. */
    model: string;
    /** Switch to a specific model id (used to swap base ⇄ -fast variant). */
    onSelectModel: (model: string) => Promise<boolean | void> | void;
    /** Report an option change. This submenu is PURE: it never writes to a
     *  session, a preset store, or the gateway itself — the owning surface's
     *  controller decides what an edit means. That's what lets the same submenu
     *  drive a live chat session and a detached per-task override. */
    onSetOptions: (patch: {
        effort?: string;
        fast?: boolean;
        serviceTier?: string;
    }) => void;
    /** This row's provider slug. */
    provider: string;
    /** Whether this model supports reasoning effort. */
    reasoning: boolean;
}
export declare function ModelEditSubmenu(props: ModelEditSubmenuProps): import("react").JSX.Element;
/** The options rows themselves, container-free: the catalog mounts them in a
 *  per-row submenu, the composer's reasoning pill in its own top-level menu. */
export declare function ModelOptionsContent({ canDisableReasoning, daybreak, defaultEffort, effort, effortWire, fastControl, serviceTier, ultrafastSupported, isActive, onSelectModel, onSetOptions, reasoning }: ModelEditSubmenuProps): import("react").JSX.Element;
export {};
