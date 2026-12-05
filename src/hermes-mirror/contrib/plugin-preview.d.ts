/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * `ctx.preview` — a plugin's door into the preview Browser's guest page.
 *
 * The guest is reached through the same script runner drive_preview and the
 * preview tour use (`activePreviewScriptRunner`), never a scraped
 * `<webview>`. Because that page can be one the user is signed in to, the
 * door is closed by default and the APP arbitrates every call:
 *
 *  1. the plugin must declare `capabilities: ['preview.executeJavaScript']`
 *     on its default export (undeclared → refused, nothing asked or run);
 *  2. the page must be a real web origin (`http(s)://host[:port]`);
 *  3. the user must have allowed THIS plugin on THIS origin — the first call
 *     raises the app-owned consent dialog (plugin name + origin), "Allow"
 *     persists a grant revocable in Capabilities ▸ Plugins, "Don't allow"
 *     refuses for the rest of the app run;
 *  4. the script runs behind an in-page origin guard, so a navigation between
 *     the check and the run refuses instead of landing on another site.
 */
/** The capability a plugin declares to use `ctx.preview.executeJavaScript`. */
export declare const PREVIEW_SCRIPT_CAPABILITY = "preview.executeJavaScript";
export declare const PREVIEW_NOTHING_OPEN = "No preview page is open.";
export interface PluginPreview {
    /** True when this plugin declared `preview.executeJavaScript` and this
     *  window has a live Browser page for the focused session. Says nothing
     *  about the user's consent — that is asked on the first call. */
    isAvailable: () => boolean;
    /** Run `code` in the focused session's active preview Browser tab and
     *  resolve its completion value. Always a Promise; rejects when the
     *  capability is undeclared, no page is open, the page is not a web
     *  origin, the user did not allow it, or the page changed origin. */
    executeJavaScript: (code: string) => Promise<unknown>;
}
export declare function createPluginPreview(pluginId: string, capabilities?: readonly string[]): PluginPreview;
