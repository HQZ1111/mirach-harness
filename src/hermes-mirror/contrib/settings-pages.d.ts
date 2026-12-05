/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Settings ▸ Plugins — one home for every plugin's preferences, WoW-AddOns
 * style: each plugin gets an entry in the Settings rail, optionally with its
 * own sub-pages beneath it.
 *
 * Two feeds produce entries:
 *  - Desktop plugins call `ctx.registerSettingsPage(...)` (a contribution in
 *    `SETTINGS_PLUGINS_AREA`, so provenance + disable/unload cleanup come from
 *    the registry like every other contribution).
 *  - Agent plugins whose `plugin.yaml` declares a `config_schema` get an
 *    automatic page rendering the schema form — no Desktop code required. A
 *    unified package that does both shows ONE entry; the schema form becomes
 *    its "Agent settings" sub-page.
 *
 * The two feeds live in disjoint identity namespaces. A desktop plugin picks
 * any id it likes, so no string an agent key can form is safe to share with
 * `<pluginId>:<pageId>`: entries carry their `kind`, routes carry it as the
 * query param (`?plugin=` vs `?agent=`), and the automatic schema form is
 * addressed by its agent key, never by a sub-page id a plugin could also pick.
 *
 * Pure: no React, no stores. The Settings view feeds it the live registry
 * area and the agent plugin list.
 */
import type { ReactNode } from 'react';
import type { AgentPluginRow } from '@/hermes-mirror/store/agent-plugins';
import type { Contribution } from './types';
/** Contribution area for plugin settings pages. Same id as the section area
 *  proposed in #91935, so a plugin written against that draft registers here. */
export declare const SETTINGS_PLUGINS_AREA = "settings.plugins";
/** One-shot hand-off: the profile a deep link (the Capabilities gear) wants
 *  Settings to edit. Settings adopts it into its scope and drops the param. */
export declare const PLUGIN_SETTINGS_PROFILE_PARAM = "profile";
export interface PluginSettingsSubpage {
    /** Unique within the page; becomes the `ppage` URL param. */
    id: string;
    title: string;
    render: () => ReactNode;
}
/** What `ctx.registerSettingsPage` accepts. */
export interface PluginSettingsPage {
    /** Unique within the plugin (namespaced to `<pluginId>:<id>` on register). */
    id: string;
    /** Rail label and breadcrumb. */
    title: string;
    /** Codicon name for the rail (e.g. `'cloud'`); a plug when omitted. */
    icon?: string;
    /** Ascending; ties sort alphabetically by title. */
    order?: number;
    /** The page's landing content. */
    render: () => ReactNode;
    /** Sub-pages listed beneath the entry when it is selected. */
    children?: PluginSettingsSubpage[];
}
export interface PluginSettingsNode {
    /** Plugin-chosen sub-page id (`ppage`). Schema-form nodes are addressed by
     *  `agentKey` instead, so they never take an id a plugin could choose. */
    id: string;
    title: string;
    /** Plugin-rendered content. Absent on schema-form nodes. */
    render?: () => ReactNode;
    /** Agent plugin key whose `config_schema` form this node renders. */
    agentKey?: string;
}
/** Which feed produced an entry; part of its identity. */
export type PluginSettingsEntryKind = 'agent' | 'desktop';
export interface PluginSettingsEntry extends PluginSettingsNode {
    kind: PluginSettingsEntryKind;
    /** Route value within `kind`: the contribution id (`<pluginId>:<pageId>`)
     *  for desktop pages, the agent plugin key for automatic pages. */
    key: string;
    /** Collision-free identity across both kinds: `<kind>:<key>`. */
    uid: string;
    icon?: string;
    order: number;
    /** Registering desktop plugin id, when contributed by one. */
    pluginId?: string;
    children: PluginSettingsNode[];
}
export interface PluginSettingsTarget {
    entry: PluginSettingsEntry;
    child?: PluginSettingsNode;
}
/** Where Settings ▸ Plugins should land: a desktop entry (by contribution id
 *  or plugin id, optionally a sub-page) or an agent plugin's schema form
 *  (standalone or folded under its package's desktop page). */
export type PluginSettingsRoute = {
    agent: string;
} | {
    page?: string;
    plugin: string;
};
/** The route that reaches `child` (or the entry's landing page). */
export declare function pluginSettingsRouteOf(entry: PluginSettingsEntry, child?: PluginSettingsNode): PluginSettingsRoute;
/** Read the route from Settings' query string (`null` = the overview). */
export declare function pluginSettingsRouteFrom(params: URLSearchParams): null | PluginSettingsRoute;
/** Rail identity of a node: disjoint across kinds, and a folded schema form
 *  keeps the identity its standalone page would have had. */
export declare function pluginSettingsNavId(entry: PluginSettingsEntry, child?: PluginSettingsNode): string;
/** Shape a registration into a registry contribution (the plugin context
 *  namespaces the id and stamps the source). */
export declare function settingsPageContribution(page: PluginSettingsPage): Omit<Contribution, 'source'>;
export interface PluginSettingsEntriesInput {
    /** Live `SETTINGS_PLUGINS_AREA` contributions. */
    contributions: readonly Contribution[];
    /** Agent plugin rows (already filtered to what the user can manage). */
    rows: readonly AgentPluginRow[];
    /** Label for a schema form folded under a desktop page. */
    configTitle: string;
    /** Desktop plugin id → its package folder name (the agent row's `name`),
     *  for unified packages. */
    packageOf?: (pluginId: string) => null | string | undefined;
}
export declare function pluginSettingsEntries({ configTitle, contributions, packageOf, rows }: PluginSettingsEntriesInput): PluginSettingsEntry[];
/** Resolve a route to an entry (+ sub-page). `plugin` matches desktop
 *  entries only (by contribution id, then plugin id) and `page` only their
 *  plugin-chosen sub-pages; `agent` matches the agent key's schema form,
 *  standalone or folded under a desktop page. Null = show the overview. */
export declare function resolvePluginSettingsTarget(entries: readonly PluginSettingsEntry[], route: null | PluginSettingsRoute): null | PluginSettingsTarget;
/** Settings ▸ Plugins href for a route, optionally handing Settings the
 *  profile to edit (`PLUGIN_SETTINGS_PROFILE_PARAM`). */
export declare function pluginSettingsRouteHref(route: null | PluginSettingsRoute, profile?: null | string): string;
/** Hash-route path to Settings ▸ Plugins (▸ entry (▸ sub-page)). */
export declare function pluginSettingsHref(plugin?: string, page?: string): string;
