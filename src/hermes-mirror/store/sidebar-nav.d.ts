/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { Contribution } from '@/hermes-mirror/contrib/types';
export declare const SIDEBAR_NAV_PREFS_AREA = "sidebarNav.prefs";
/** Payload (`data`) of a `sidebarNav.prefs` contribution. Ids are the nav rows'
 *  own ids: the core rows `'new-session' | 'capabilities' | 'messaging' |
 *  'artifacts' | 'cron'` (see `SidebarNavId`) or a `sidebar.nav` contribution's
 *  REGISTERED id — `ctx.register` namespaces it to `${pluginId}:${id}`. */
export interface SidebarNavPrefsContribution {
    /** Rows to drop. Merged as the UNION across contributions; `capabilities`
     *  (the row that hosts the Plugins tab) is never dropped. */
    hide?: string[];
    /** Rows to place first, in this order. Contributions apply in the registry's
     *  area order (lowest `Contribution.order`, then registration); the first
     *  order wins, later ones place only ids not yet placed. */
    order?: string[];
}
/** Apply every `sidebarNav.prefs` contribution to the nav rows, in the order
 *  given (the caller passes `registry.getArea`, so lowest `order` first, then
 *  registration). Pure so the arbitration is testable without a DOM:
 *  hidden = union of every `hide` minus `NEVER_HIDDEN` (hide beats order);
 *  `order` = first contribution first, later contributions place only ids not
 *  yet placed; rows no order names keep their default relative order after
 *  the named ones; unknown ids are inert. */
export declare function applySidebarNavPrefs<T extends {
    id: string;
}>(items: readonly T[], contributions: readonly Contribution[]): T[];
