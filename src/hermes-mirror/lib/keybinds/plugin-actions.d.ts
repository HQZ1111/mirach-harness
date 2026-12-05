/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type KeybindCategory, type PluginAppActionId } from './actions';
export { PLUGIN_APP_ACTIONS, type PluginAppActionId } from './actions';
/** One row of `ctx.listActions()`. */
export interface PluginAppActionInfo {
    id: PluginAppActionId;
    /** The localized label the Keyboard Shortcuts panel shows. */
    label: string;
    category: KeybindCategory;
}
/** What `ctx.runAction` resolves to. It never throws. */
export type PluginRunActionResult = {
    ok: true;
} | {
    ok: false;
    /** `unknown`: no such action. `denied`: a real action that is not on
     *  the plugin allowlist. `unavailable`: the app shell that owns the
     *  handlers is not mounted (e.g. during early startup). */
    reason: 'denied' | 'unavailable' | 'unknown';
    error: string;
};
export declare function isPluginAppAction(id: unknown): id is PluginAppActionId;
/** Runs a built-in action's handler by id; false when it has none. */
type BuiltinActionRunner = (id: string) => boolean;
/** The keybinding dispatcher (`useKeybinds`) installs its handler table here
 *  while it is mounted, so plugin runs and keypresses share one handler. */
export declare function registerBuiltinActionRunner(next: BuiltinActionRunner): () => void;
export declare function listPluginAppActions(): PluginAppActionInfo[];
export declare function runPluginAppAction(pluginId: string, id: unknown): PluginRunActionResult;
