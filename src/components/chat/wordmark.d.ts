/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * The oversized display lettering of an empty chat — the Collapse face that
 * writes "HERMES AGENT" across a fresh draft, and a bot's name across its own
 * empty chat.
 *
 * The doubled children are load-bearing, not a typo: `.fit-text` sizes the
 * visible span from a container query and needs the `aria-hidden` twin laid
 * out beside it as the width reference. Anything that renders this lettering
 * comes through here rather than restating that structure.
 */
export declare function Wordmark({ className, fitMin, text, width }: {
    className?: string;
    /** Floor for the fitted font size, as a CSS length. */
    fitMin?: string;
    text: string;
    /** How much of the column the lettering spans. `.fit-text` sizes to fill
     *  this, so a short word set at full width comes out enormous — a name gets
     *  less room than a twelve-character wordmark. */
    width?: string;
}): import("react").JSX.Element;
