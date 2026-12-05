/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * THE TIP CATALOG — what the app tells you about itself when it's quiet.
 *
 * Data only. A tip is an id, somewhere to point, and (optionally) the keybind
 * whose CURRENT combo the bubble prints. The words live in i18n under
 * `tips.items[id]`, keyed by the same id, so `TipId` is what makes a missing
 * translation a type error rather than an empty bubble.
 *
 * `targets` is a preference list, not a selector: the first one that resolves
 * to a visible element wins, and a tip whose anchors are all absent simply
 * isn't a candidate this time round (see `resolveTipAnchor`). That is why a
 * tip about the profile rail costs nothing on a layout that has no rail.
 *
 * Handles are `data-tour`, the same vocabulary the tour engine's collector
 * treats as identity — one set of durable handles, two consumers. Never point
 * a tip at a positional selector or a translated aria-label.
 */
export type TipSide = 'bottom' | 'left' | 'right' | 'top';
export interface TipDef {
    /** Persistence key for a hard close. Stable forever — renaming forgets it. */
    id: TipId;
    /** Keybind action id; the bubble renders its live combo. Never hardcode one. */
    keybind?: string;
    /** Preferred side of the anchor. Flips at a viewport edge like any popover. */
    side: TipSide;
    /** Candidate anchors, best first. */
    targets: readonly string[];
}
export type TipId = 'artifacts' | 'command-palette' | 'composer-mentions' | 'cron' | 'messaging' | 'new-session' | 'profiles' | 'right-pane' | 'skills';
export declare const TIP_CATALOG: readonly TipDef[];
