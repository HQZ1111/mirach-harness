/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ReactElement, type ReactNode } from 'react';
/**
 * Model menu row decorations — a plugin's per-model mark inside the native
 * model catalog menu (the composer's model pill menu and every other surface
 * that renders `ModelCatalogMenu`).
 *
 *   data kind (`data`):  modelMenu.row  (ModelMenuRowContribution)
 *
 * Core keeps the row: its markup, name, chips, star, submenu and what a click
 * means. A contribution only fills two fixed slots — a leading icon before the
 * name and a trailing badge after core's own chips — so several plugins can
 * register at once without fighting over the row.
 */
export declare const MODEL_MENU_ROW_AREA = "modelMenu.row";
/** What a row decorator gets to branch on. Deliberately small: every field
 *  here is a standing compatibility promise to the plugins using it. */
export interface ModelMenuRowContext {
    /** The display name core paints on the row (`Opus 4.5`). */
    label: string;
    /** The model id the row commits (the base id when a `-fast` sibling shares it). */
    model: string;
    /** The provider slug the row belongs to (`anthropic`, `openrouter`, …). */
    provider: string;
}
export interface ModelMenuRowDecoration {
    /** Plain text chip after core's own chips (`$3/M`, `NEW`). */
    badge?: string;
    /** Leading mark drawn in a fixed 1rem box before the name: an element
     *  (`<img>`, `<svg>`, a component) or short text (an emoji, a monogram). */
    icon?: ReactNode;
}
/** Payload of a `modelMenu.row` data contribution. Return the decoration for
 *  this row, or `null` for rows you have nothing to say about. */
export interface ModelMenuRowContribution {
    decorate: (row: ModelMenuRowContext) => ModelMenuRowDecoration | null;
}
/** The row's decoration: per slot, the first contribution (registry order)
 *  that supplies a usable value wins, so an icon plugin and a badge plugin
 *  compose. A decorator that throws or returns garbage declines — a broken
 *  plugin can never take the menu down. */
export declare function useModelMenuRowDecoration({ label, model, provider }: ModelMenuRowContext): ModelMenuRowDecoration;
/** The fixed leading slot. Its own boundary: a plugin component that throws
 *  while rendering blanks only its icon, never the row or the menu. */
export declare function ModelMenuRowIcon({ icon }: {
    icon: ReactNode;
}): ReactElement;
