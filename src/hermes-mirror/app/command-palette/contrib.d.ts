/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Command-palette contribution surface — `palette` data contributions become
 * rows in the ⌘K root list, same schema as every other area. Contributions
 * with an `action` id render that action's live keybind as their hotkey hint.
 */
import type { IconComponent } from '@/lib/icons';
export declare const PALETTE_AREA = "palette";
/** Payload of a `palette` data contribution. */
export interface PaletteContribution {
    id: string;
    label: string;
    /** Keybind action id — its live combo renders as the hotkey hint. */
    action?: string;
    icon?: IconComponent;
    keywords?: string[];
    run: () => void;
    /**
     * Short note after the label — the live state the row acts on. A function
     * because contributions register once at boot while that state keeps moving;
     * the palette re-reads it on open.
     */
    detail?: () => string;
    /** `state` when running the row CHANGES what `detail` says. */
    detailVariant?: 'muted' | 'state';
    /** Leave the palette open after running — for rows you may run repeatedly. */
    keepOpen?: boolean;
}
/** Contributed palette rows, with stable render keys. */
export declare function usePaletteContributions(): Array<PaletteContribution & {
    key: string;
}>;
/**
 * A binary setting as one palette row: `Toggle status bar` trailed by the live
 * state. The verb says what the row does, the note says where it stands —
 * neither alone is enough to act on.
 *
 * Rows keep the palette open: flipping a setting is the kind of thing you do
 * two or three of in a row, and the note updating in place is the receipt.
 */
export declare function paletteToggle(spec: Omit<PaletteContribution, 'detail' | 'detailVariant' | 'keepOpen' | 'run'> & {
    get: () => boolean;
    set: (enabled: boolean) => void;
}): {
    id: string;
    area: string;
    data: PaletteContribution;
};
