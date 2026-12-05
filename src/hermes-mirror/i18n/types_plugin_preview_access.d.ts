/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** Copy for the `ctx.preview.executeJavaScript` consent: the app-owned prompt a plugin's first
 *  call on a page origin raises, and the per-plugin grant list in Capabilities ▸ Plugins. */
export interface PluginPreviewAccessTranslations {
    previewScriptPromptTitle: (plugin: string) => string;
    previewScriptPromptBody: (plugin: string, origin: string) => string;
    previewScriptPromptRisk: string;
    previewScriptPromptRevokeHint: string;
    previewScriptAllow: string;
    previewScriptDeny: string;
    previewScriptAccessLabel: string;
    previewScriptAccessNone: string;
    previewScriptRevoke: (origin: string) => string;
    previewScriptRevoked: (plugin: string, origin: string) => string;
    previewScriptRevokeUnsaved: (plugin: string, origin: string) => string;
}
