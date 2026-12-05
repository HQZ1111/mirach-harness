/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * `ctx.files` — the folder-scoped file door. A plugin reads and writes inside
 * its own data folder (`'data'`) and inside folders the user granted it
 * through the app's picker, by RELATIVE path. Electron's main process owns the
 * grants and checks every call (electron/plugin-files.ts); this side only
 * names the plugin, supplies the app's own picker copy, and keeps the
 * Capabilities ▸ Plugins grant list fresh. Every member resolves a result and
 * never throws, so an older shell reads as `{ ok: false, error: 'unavailable' }`.
 */
export declare const PLUGIN_FOLDER_GRANTS_KEY: readonly ["plugin-folder-grants"];
export interface PluginFolder {
    /** Opaque handle to pass as `folder` to the other calls. */
    id: string;
    /** The folder's name, for display. */
    name: string;
    /** Absolute path the user picked, for display only — calls take `id`. */
    path: string;
}
export interface PluginFileEntry {
    name: string;
    /** Relative to the folder, `/`-separated; pass it back as `path`. */
    path: string;
    isDirectory: boolean;
}
export type PluginFilesResult<T extends object = object> = ({
    ok: true;
} & T) | {
    ok: false;
    error: string;
    message: string;
};
export interface PluginFiles {
    /** Handle of this plugin's private data folder (always available). */
    readonly dataFolder: 'data';
    /** Ask the user for a folder with the app's own picker. `folder` is null on
     *  cancel. A folder holding Mirach data is refused (`error: 'protected'`)
     *  and the app tells the user why. */
    requestFolder: () => Promise<PluginFilesResult<{
        folder: PluginFolder | null;
    }>>;
    /** Folders the user has granted this plugin and not revoked. */
    folders: () => Promise<PluginFolder[]>;
    /** Give a granted folder back (the user can also revoke it in Settings). */
    release: (folderId: string) => Promise<boolean>;
    list: (folder: string, path?: string) => Promise<PluginFilesResult<{
        entries: PluginFileEntry[];
        truncated: boolean;
    }>>;
    stat: (folder: string, path: string) => Promise<PluginFilesResult<{
        exists: boolean;
        isDirectory?: boolean;
        mtimeMs?: number;
        size?: number;
    }>>;
    /** UTF-8 text up to 4 MiB; a binary or larger file is refused, never truncated. */
    readText: (folder: string, path: string) => Promise<PluginFilesResult<{
        mtimeMs: number;
        size: number;
        text: string;
    }>>;
    /** A file (up to 16 MiB) as a `data:` URL, for image previews. */
    readDataUrl: (folder: string, path: string) => Promise<PluginFilesResult<{
        url: string;
    }>>;
    /** Write up to 4 MiB of UTF-8 text. The parent folder must exist;
     *  `exclusive` refuses to replace an existing file. */
    writeText: (folder: string, path: string, text: string, options?: {
        exclusive?: boolean;
    }) => Promise<PluginFilesResult<{
        mtimeMs: number;
        path: string;
        size: number;
    }>>;
    /** Rename in place (same parent folder); `name` is one plain name. */
    rename: (folder: string, path: string, name: string) => Promise<PluginFilesResult<{
        path: string;
    }>>;
    /** Move to the OS trash (recoverable). The folder itself cannot be trashed. */
    trash: (folder: string, path: string) => Promise<PluginFilesResult>;
}
/** Drop a desktop plugin's folder grants once it is really gone. Removing a
 *  package's agent half from one profile leaves the app-wide desktop half
 *  (and its grants) in place while another profile still installs it. A
 *  failed revoke rejects, so the caller can tell the user. */
export declare function revokeGrantsIfUninstalled(pluginId: string): Promise<boolean>;
export declare function createPluginFiles(pluginId: string): PluginFiles;
