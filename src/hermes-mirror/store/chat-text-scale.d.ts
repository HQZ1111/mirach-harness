/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export declare const CHAT_TEXT_SCALE_PRESETS: readonly [90, 100, 110, 125, 150, 175];
export type ChatTextScale = (typeof CHAT_TEXT_SCALE_PRESETS)[number];
export declare const $chatTextScale: import("nanostores").PreinitializedWritableAtom<100 | 150 | 90 | 110 | 125 | 175> & object;
export declare function setChatTextScale(value: number): void;
