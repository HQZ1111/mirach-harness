/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Appearance settings' plugin seam — a render area at the END of the
 * Appearance page, so a plugin adds its own controls (session-colour rules,
 * theme extras) with the app's own primitives instead of injecting nodes into
 * the page and driving its widgets through React internals.
 *
 * The app's swatch grid (`ColorSwatches`, exported from the SDK) is the
 * sanctioned control for colour picking: it renders the same grid the profile
 * rail and project dialog use, with the plugin's own `onChange`.
 */
export declare const APPEARANCE_AREAS: {
    /** Appended to the Appearance settings page, after the built-in rows. */
    readonly extra: "appearance.extra";
};
/** Mounts every `appearance.extra` registration (own error boundary each, so a
 *  broken contribution degrades to an inline error instead of a dead page). */
export declare function AppearanceExtraSlot(): import("react").JSX.Element | null;
