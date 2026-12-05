/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * PLUGIN INVENTORY — the reactive record of every desktop plugin the app
 * knows about (bundled `src/plugins/*`, the in-repo runtime example, the
 * `<hermes home>/desktop-plugins/*` disk door — incl. agent-written ones),
 * plus the persisted DISABLED set. The settings "Plugins" page renders this;
 * the loaders publish into it and consult the disabled set before
 * registering. Enable/disable is live: each record carries the loader's own
 * activate/deactivate handles, so toggling never needs an app reload.
 */
export type PluginKind = 'bundled' | 'disk' | 'runtime';
export type PluginStatus = 'disabled' | 'error' | 'loaded';
export interface PluginRecord {
    id: string;
    name: string;
    kind: PluginKind;
    status: PluginStatus;
    /** One-liner from the plugin's own metadata (what it adds). */
    description?: string;
    /** Sensitive doors the plugin declared (`HermesPlugin.capabilities`). */
    capabilities?: string[];
    /** Load/registration failure message (status 'error'). */
    error?: string;
    /** Absolute plugin.js path (disk plugins) — powers "Reveal in Finder". */
    file?: string;
    /** Agent package this is the desktop half of (unified agent+desktop packages). */
    packageName?: string;
    /** Where that package came from (catalog sidecar or git remote), when known. */
    packageOrigin?: PackageOrigin;
}
/** Where a disk plugin came from: a package half's marker origin, or the catalog entry a standalone plugin's
 *  installer recorded (`pin` is the tag object a tag pin names, beside the commit `sha` checked out). */
export interface PackageOrigin {
    catalogName?: string;
    pin?: string;
    repo?: string;
    sha?: string;
}
export declare const $pluginDecisions: import("nanostores").PreinitializedWritableAtom<Record<string, boolean>> & object;
/** Whether a plugin should register: the user's explicit choice if any, else
 *  the plugin's own default (true for ordinary plugins, false for opt-in). */
export declare function pluginActive(id: string, defaultEnabled?: boolean): boolean;
export declare const $pluginRecords: import("nanostores").PreinitializedWritableAtom<Record<string, PluginRecord>> & object;
/** Loader-owned lifecycle controls for a plugin (activate/deactivate). */
interface PluginHandle {
    activate: () => Promise<void> | void;
    deactivate: () => void;
}
/** Publish/refresh a plugin's record + its activate/deactivate handles. */
export declare function publishPlugin(record: PluginRecord, handle?: PluginHandle): void;
export declare function patchPlugin(id: string, patch: Partial<PluginRecord>): void;
export declare function dropPlugin(id: string): void;
/** Turn on the desktop half of unified package *packageName*. A half ships
 *  opt-in to match its inert agent half, so turning the package on (the
 *  install dialog's "Enable after install", the hub's Agent switch) turns the
 *  half on too instead of leaving a second switch to find. *keepUserChoice*
 *  leaves a half the user explicitly switched off alone. */
export declare function enablePackageDesktopHalf(packageName: string, { keepUserChoice }?: {
    keepUserChoice?: boolean | undefined;
}): Promise<void>;
/** The catalog entries the STANDALONE desktop plugins on disk were installed from, each with the commits
 *  that count as current for it (the one checked out, and the tag object a tag pin names). A desktop-only
 *  entry has no agent row to carry its `catalog_name`, so a surface asking "is this entry installed?" reads
 *  these too. A package's desktop half is left out: desktop plugins are app-wide, but whether a package is
 *  installed is the selected profile's agent inventory. */
export declare function installedDesktopCatalogEntries(records: Record<string, PluginRecord>): Map<string, string[]>;
/** Turn on the standalone desktop plugin installed from catalog entry *catalogName*. A plugin can
 *  ship off by default (`defaultEnabled: false`); a dialog that said "turns on right away" must not
 *  leave it off for the user to find. Ticking that is the user's choice, so an older "off" yields. */
export declare function enableCatalogDesktopPlugin(catalogName: string): Promise<void>;
/** Live toggle: deactivate + remember, or forget + reactivate. */
export declare function setPluginEnabled(id: string, enabled: boolean): Promise<void>;
export {};
