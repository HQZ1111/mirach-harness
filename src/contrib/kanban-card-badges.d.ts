/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ReactElement } from 'react';
import type { Contribution } from './types';
/**
 * Kanban card badges — small text labels a plugin puts on Kanban card tiles
 * (a tenant, a CI state, an estimate) without touching the board's markup.
 *
 *   data kind (`data`):  kanban.card.badges  (KanbanCardBadgeContribution)
 *
 * The host owns everything visible: the card, the badge row's place in it,
 * the chip's look and its tooltip. A plugin only answers `decorate(card)` with
 * text and a palette tone; the host validates, orders and caps the answers
 * and paints them. Plugins cannot reorder, hide or restyle each other.
 */
export declare const KANBAN_CARD_AREAS: {
    readonly badges: "kanban.card.badges";
};
/** The badge palette: the app's twelve identity hues (`PROFILE_SWATCHES`), in
 *  hue order, so `KANBAN_CARD_BADGE_HUES[hash % 12]` spreads values evenly. */
export declare const KANBAN_CARD_BADGE_HUES: readonly ["red", "orange", "yellow", "lime", "green", "mint", "cyan", "sky", "blue", "violet", "magenta", "pink"];
export type KanbanCardBadgeHue = (typeof KANBAN_CARD_BADGE_HUES)[number];
export type KanbanCardBadgeTone = 'neutral' | KanbanCardBadgeHue;
/** What the host accepts per card. Over-long text is shortened, never refused;
 *  badges past a plugin's cap are dropped. */
export declare const KANBAN_CARD_BADGE_LIMITS: {
    readonly labelChars: 24;
    readonly perPlugin: 2;
    readonly tooltipChars: 160;
};
/** What a decorator gets to branch on: the card's identity and routing fields,
 *  never its prose (title, body, summaries, comments, run output). Frozen.
 *  Every field is a standing compatibility promise. */
export interface KanbanCard {
    readonly assignee: null | string;
    /** The task id (`t_…`): the key to look up your own per-card data by. */
    readonly id: string;
    /** The column the card is in (`triage`, `ready`, `running`, …). */
    readonly status: string;
    readonly tenant: null | string;
}
/** Board-level facts every card on the board shares. Frozen. */
export interface KanbanCardBoard {
    /** Every tenant on the board (the list its filter menu offers), so a plugin
     *  can give each one a distinct color instead of hashing blind. */
    readonly tenants: readonly string[];
}
export interface KanbanCardBadge {
    /** Plain text, shown as-is (no markup). Trimmed; control and bidi
     *  characters removed; shortened past `labelChars`. */
    label: string;
    /** A palette hue, or `'neutral'` (the default; also what anything else
     *  becomes). */
    tone?: KanbanCardBadgeTone;
    /** Plain-text hover line. The host always adds the plugin's name under it. */
    tooltip?: string;
}
/** Payload of a `kanban.card.badges` data contribution. Return a badge, a few
 *  badges, or `null` for cards you have nothing to say about. Keep it a pure
 *  lookup: it runs while the board renders. */
export interface KanbanCardBadgeContribution {
    decorate: (card: KanbanCard, board: KanbanCardBoard) => KanbanCardBadge | null | readonly KanbanCardBadge[] | undefined;
}
export interface ResolvedKanbanCardBadge {
    key: string;
    label: string;
    /** Provenance of the contribution (`plugin:<id>`), stamped by the host. */
    source: string;
    tone: KanbanCardBadgeTone;
    tooltip: null | string;
}
/** The badges a card shows, in row order. Pure over the area's contributions:
 *  each plugin gets at most `perPlugin` badges across all its contributions,
 *  and a decorator that throws or answers garbage simply contributes nothing. */
export declare function resolveKanbanCardBadges(contributions: readonly Contribution[], card: KanbanCard, board: KanbanCardBoard): ResolvedKanbanCardBadge[];
/** The fields of a board task the badge row reads, and the board's tenants. */
export interface KanbanCardBadgesProps {
    card: {
        assignee?: null | string;
        id: string;
        status: string;
        tenant?: null | string;
    };
    tenants: readonly string[];
}
/** The badge row a Kanban card renders above its title. Renders nothing when
 *  no plugin has a badge for this card, so an unused area costs no space. */
export declare function KanbanCardBadges({ card, tenants }: KanbanCardBadgesProps): null | ReactElement;
