/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** The set_theme picker cards in the chat and their settled receipt. */
export interface ThemePickerCopy {
    accent: string;
    layout: string;
    mode: string;
    customColor: string;
    /** A settled accent that is the theme's own colour (no pick stored). */
    themeAccent: string;
    basic: string;
    basicDetail: string;
    elite: string;
    eliteDetail: string;
    /** The card closed without a pick: dismissed, timed out, or answered in the composer. */
    noPick: string;
}
