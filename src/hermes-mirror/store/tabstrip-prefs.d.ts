/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { TabStripMode } from '@/hermes-mirror/components/pane-shell/tree/model';
/** What a zone does when it has made no choice of its own. */
export type TabStripDefault = 'auto' | TabStripMode;
/**
 * The app-wide answer for zones on auto, VS Code's `workbench.editor.showTabs`
 * and Zed's `tab_bar.show`. `auto` keeps the contextual rule (a lone pane is
 * not a tab); the other two are for people who want one answer everywhere
 * rather than a per-zone choice they have to repeat.
 *
 * A zone that states its own preference still wins — this is the fallback, not
 * an override — and neither value can strand a pane (see resolveTabStripVisible).
 */
export declare const $tabStripDefault: import("nanostores").WritableAtom<TabStripDefault>;
export declare function setTabStripDefault(value: TabStripDefault): void;
/** The mode a zone resolves against: its own choice, else the app default. */
export declare function effectiveTabStripMode(zoneMode: TabStripMode | undefined): TabStripMode | undefined;
