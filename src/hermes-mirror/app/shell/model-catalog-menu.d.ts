/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ReactElement, type ReactNode } from 'react';
import { dropdownMenuRow } from '@/hermes-mirror/components/ui/dropdown-menu';
import type { MirachGateway } from '@/hermes-mirror/hermes';
import { type DaybreakControl } from './model-edit-submenu';
export declare const ModelMenuCloseContext: import("react").Context<() => void>;
/** One model choice, everything a caller needs to act on a selection.
 *  `effort` is '' for "inherit the default" and 'none' for thinking off. */
export interface ModelChoice {
    effort: string;
    /** `effort` is not reported yet, so '' is unknown rather than the default (#79807). */
    effortPending?: boolean;
    /** Level the route actually sends for `effort` (`session.info.reasoning_effort_wire`); '' = unknown. */
    effortWire?: string;
    fast: boolean;
    serviceTier?: string;
    model: string;
    provider: string;
}
/**
 * What a surface DOES with the catalog. The menu renders and navigates; the
 * controller owns meaning — the composer writes through to a live session,
 * the kanban override just holds a value in dialog state.
 *
 * `presetFor` supplies the remembered settings shown on a non-active row.
 * Returning `{}` is fine — the row then shows Hermes' defaults.
 */
export interface ModelMenuController {
    /** Detached task pickers can edit effort but have no speed write path. */
    allowSpeed?: boolean;
    /** OpenAI Daybreak, one profile-wide switch. Absent on surfaces that can't write it; shown only on
     *  rows whose `capabilities.daybreak` says this account's catalog lists the model. */
    daybreak?: DaybreakControl;
    /** Restore a model's remembered settings after it is selected. Separate from
     *  `setOptions` because it is one atomic "apply this model's preset" write,
     *  not a user editing one control — surfaces that write through to a session
     *  need to batch it. Values are already capability-gated by the menu. */
    applyPreset: (preset: {
        effort?: string;
        fast?: boolean;
        serviceTier?: string;
    }, row: {
        model: string;
        provider: string;
    }, pickToken?: number) => void;
    /** Allocate an ownership token for a model pick so its trailing applyPreset
     *  can verify no newer pick started on the same surface while it was in flight. */
    beginSelect?: () => number;
    current: ModelChoice;
    presetFor: (provider: string, model: string) => {
        effort?: string;
        fast?: boolean;
        serviceTier?: string;
    };
    /** Commit a model row. Return false to abort (a failed session switch). */
    select: (model: string, provider: string, pickToken?: number) => Promise<boolean | void> | void;
    /** Edit ONE option on a row. `isActive` says whether it's the current model. */
    setOptions: (patch: {
        effort?: string;
        fast?: boolean;
        serviceTier?: string;
    }, row: {
        isActive: boolean;
        model: string;
        provider: string;
    }) => void;
}
interface ModelCatalogMenuProps {
    controller: ModelMenuController;
    /** Rows appended under the catalog (Refresh Models, Edit Models, …). */
    footer?: ReactNode;
    /** Rows above the search, outside the keyboard list (the local-setup offer). */
    header?: ReactNode;
    gateway?: MirachGateway;
    /** Owner-routed RPC for catalog reads. Preferred over `gateway.request` so
     *  a tile's menu queries the session owner's backend, not chrome's. */
    request?: <T>(method: string, params?: Record<string, unknown>) => Promise<T>;
    /** Render the virtual `moa` provider's presets as a selectable section.
     *  Off for override surfaces, where a MoA preset isn't a worker model. */
    includeMoa?: boolean;
    /** Registry source owning this catalog. Profile/session names are not unique
     * across sources, so this participates in the React Query cache key. */
    ownerConnectionId?: string;
    profile?: string;
    /** Session whose catalog to fetch. A live session's catalog can differ from
     *  the profile-global one, and the app invalidates the SESSION-scoped query
     *  key on model changes — a surface bound to a session must pass it or its
     *  menu goes stale. Detached surfaces (per-task overrides) omit it. */
    sessionId?: null | string;
}
/**
 * THE model catalog menu: searchable, provider-grouped, `-fast` families
 * collapsed to one row, per-row hover submenu for thinking/effort/fast, full
 * keyboard selection. Shared verbatim by the composer's model pill and by
 * plugin surfaces that pick a model without a session behind it — so the two
 * can never drift apart.
 */
export declare function ModelCatalogMenu({ controller, footer, header, gateway, includeMoa, ownerConnectionId, profile, request, sessionId }: ModelCatalogMenuProps): ReactElement;
/** Re-exported so callers building a footer row match the catalog's rows. */
export { dropdownMenuRow };
