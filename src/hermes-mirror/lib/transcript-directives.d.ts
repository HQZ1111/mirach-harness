/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { ReactNode } from 'react';
/**
 * TRANSCRIPT DIRECTIVES — the transcript as a contribution area.
 *
 * A plugin registers a named directive; the model addresses it by emitting a
 * paragraph of the form `::name{key="value"}` and that leaf renders as the
 * plugin's component, inline in the assistant message. This is the deliberate
 * counterpart to artifact promotion: artifacts are heuristic (substantial
 * fences get promoted whether or not the model asked), directives are
 * addressed (nothing renders unless a plugin claimed the name).
 *
 * The guard is the CLAIM, not its position: a name nobody registered — and a malformed one — stays exactly the text it
 * always was. Position used to be the guard too (a directive had to be the
 * whole paragraph), and that cost more than it bought: a model that wrote the
 * directive at the end of its sentence instead of alone under it put the raw
 * directive in front of the user AND swallowed the card. So a directive is recognised wherever it starts a word, and the
 * paragraph around it keeps rendering as prose.
 *
 * Attributes are untrusted model output: plugins validate their own fields.
 */
export declare const TRANSCRIPT_DIRECTIVE_AREA = "transcript.directives";
/** Props handed to a directive contribution's `render`. */
export interface TranscriptDirectiveProps {
    /** Parsed, untrusted attributes (e.g. `{ file: 'demo.html' }`). */
    attrs: Readonly<Record<string, string>>;
    /** Original directive source text (diagnostics / fallback rendering). */
    source: string;
    /** True while the surrounding message is still streaming. */
    streaming: boolean;
    /** The session whose transcript renders this directive (stored id, else the
     *  runtime id), or null while that chat has no session yet. Pass it to
     *  `host.composer.*` so an action lands in THIS chat's composer rather than
     *  whichever one is active. Hosts before this field omit it, so plugins
     *  feature-detect (`props.sessionId !== undefined`) and keep their old
     *  call otherwise. */
    sessionId: null | string;
}
/** Payload of a `transcript.directives` contribution's `data`. */
export interface TranscriptDirectiveContribution {
    /** The name the model addresses: `::<name>{...}`. Lowercase, `[a-z0-9-]`,
     *  unique across plugins — first registration wins on collision. */
    name: string;
    /** Renders the directive leaf. Mounted inside the contribution error
     *  boundary, so a throw degrades to an inline error, not a dead message. */
    render: (props: TranscriptDirectiveProps) => ReactNode;
}
export interface ParsedTranscriptDirective {
    name: string;
    attrs: Record<string, string>;
    source: string;
}
export type TranscriptParagraphSegment = {
    kind: 'prose';
    text: string;
} | {
    kind: 'directive';
    directive: ParsedTranscriptDirective;
};
export declare const DIRECTIVE_BODY_MAX = 2048;
/** A directive with a brace body on one line: the span markdown preprocessing
 *  must hand to the parser untouched (its attributes are data, not prose). */
export declare const DIRECTIVE_WITH_BODY_RE: RegExp;
interface MdNode {
    children?: MdNode[];
    type: string;
    value?: string;
}
/**
 * remark plugin. GFM links every bare URL in a text node — including one
 * inside a directive attribute (`url="https://…"`) — and that link element
 * splits the paragraph, so it is no longer text-only and the card is never
 * claimed. Fold a run that opens a directive brace in a text node and closes
 * it within text/link siblings back into one text node; the link's text is
 * the URL as written, so the directive comes back byte-for-byte.
 */
export declare function remarkTranscriptDirectives(): (tree: MdNode) => void;
/**
 * Split a paragraph into its prose runs and the directives embedded in them,
 * in the order they were written. Null when it holds no directive at all.
 *
 * Pure and synchronous — safe to call during render. Deciding which of these
 * are real is the caller's job: only a claimed name becomes a card, so an
 * unregistered `::whatever` is folded straight back into the prose it came in.
 */
export declare function segmentTranscriptDirectives(text: string): TranscriptParagraphSegment[] | null;
export {};
