/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ComponentProps, type ReactNode } from 'react';
export declare function MarkdownImage(props: ComponentProps<'img'>): import("react").JSX.Element;
interface MarkdownTextSurfaceProps {
    containerClassName?: string;
    containerProps?: ComponentProps<'div'>;
    defer?: boolean;
    /** This text is the model's private scratchpad (reasoning), so nothing in it
     *  may be promoted into app chrome: no artifact cards from fenced blocks (a
     *  draft must not register artifact versions), and no transcript directives
     *  (a directive the model was only reminding itself about would otherwise
     *  mount a live plugin card inside the thinking block). */
    scratchpad?: boolean;
    /** Disable artifact-card promotion for fenced blocks (reasoning text — a
     *  model's scratchpad draft must not register artifact versions). */
    disableArtifacts?: boolean;
    /** Foreign history must not load images or mount live transcript directives. */
    previewOnly?: boolean;
    /** Re-render the direct text nodes of paragraph-level containers (p / li /
     *  td) — a transcript surface styles its own inline tokens (a Bot Mode room's
     *  routed @mentions) without owning the Markdown pipeline. Nested inline
     *  markup and code are left as rendered. */
    decorateText?: (children: ReactNode) => ReactNode;
    /** The reader's explicit Text direction (Appearance). Stamped on the root
     *  and on list/quote boxes in place of their `dir="auto"`, so every prose
     *  block follows it; undefined is Auto and leaves the DOM attribute-free. */
    textDirection?: 'ltr' | 'rtl';
}
interface MarkdownTextContentProps extends MarkdownTextSurfaceProps {
    isRunning: boolean;
    text: string;
}
/** Render raw assistant-style message text through the complete Desktop text
 * pipeline. `MEDIA:` directives must be transformed before Markdown rendering
 * so the canonical link component can route them to inline players/previews.
 * Fenced blocks stay plain code (`disableArtifacts`): a transcript rendered
 * outside a session — a Bot Mode group room — has no session to own artifact
 * versions. `media={false}` leaves `MEDIA:` lines as prose: media paths resolve
 * against the ACTIVE gateway, so a message written on another machine (a
 * Connections Bot in a cross-machine room) must not have its path read here —
 * that is a broken image at best and a same-path local file at worst. Such
 * history also passes `previewOnly`: Markdown images, file links, live
 * directive cards and rich fences (```svg, ```mermaid, ```listing, shown as
 * their source) stay inert, and only an explicit web link to a public host
 * opens, on a click. */
export declare function MessageTextContent({ decorateText, media, previewOnly, text }: Pick<MarkdownTextSurfaceProps, 'decorateText' | 'previewOnly'> & {
    media?: boolean;
    text: string;
}): import("react").JSX.Element;
export declare function MarkdownTextContent({ isRunning, text, ...surfaceProps }: MarkdownTextContentProps): import("react").JSX.Element;
export declare const MarkdownText: import("react").MemoExoticComponent<() => import("react").JSX.Element>;
export {};
