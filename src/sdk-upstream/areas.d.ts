/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export declare const PANES_AREA = "panes";
export declare const STATUSBAR_AREAS: {
    readonly left: "statusBar.left";
    readonly right: "statusBar.right";
};
/** Titlebar slots are PERMANENT mount points: a component registered here
 *  stays mounted across chat ↔ page navigation, so `useEffect` setup/cleanup
 *  runs once per registration, not once per route. Page-owned controls that
 *  should exist only while a page is up go to `WORKSPACE_PAGE_HEADER_AREA`. */
export declare const TITLEBAR_AREAS: {
    readonly center: "titleBar.center";
    readonly left: "titleBar.left";
    readonly right: "titleBar.right";
};
/** Per-card labels on Kanban tiles: register a `KANBAN_CARD_AREAS.badges`
 *  data contribution whose `decorate({ id, status, tenant, assignee },
 *  { tenants })` returns `{ label, tone?, tooltip? }` (or a few, or `null`). Core paints
 *  them as text chips in the card's badge row, ordered by plugin id, capped
 *  per plugin, removed with the plugin. Never touch the board's markup.
 *  `KanbanCardBadges` is the row the board itself renders. */
export { KANBAN_CARD_AREAS, KANBAN_CARD_BADGE_HUES, KANBAN_CARD_BADGE_LIMITS, type KanbanCard, type KanbanCardBadge, type KanbanCardBadgeContribution, type KanbanCardBadgeHue, KanbanCardBadges, type KanbanCardBadgeTone, type KanbanCardBoard } from '@/hermes-mirror/contrib/kanban-card-badges';
/** Draw the `MEDIA:` files your package's OWN tools produced, in place of the
 *  built-in player (ownership is checked against the backend's tool registry). */
export { TOOL_MEDIA_RENDERER_AREA, type ToolMediaFile, type ToolMediaRendererContribution, type ToolMediaRendererProps } from '@/hermes-mirror/lib/tool-media-renderers';
