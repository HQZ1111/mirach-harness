/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ComponentProps } from 'react';
/**
 * DecodeText — the "CONNECTING" scramble-decode effect as a reusable
 * primitive (extracted from gateway-connecting-overlay.tsx; same mechanics):
 *
 *  - Even-weight mono ascii charset so cycling glyphs never jump width
 *    (matches the nousnet-web download-button decode effect).
 *  - Decode resolves half a character per 45ms tick; when fully resolved it
 *    holds for 16 ticks, then (in loop mode) replays.
 *  - The first `prefix` characters NEVER scramble — split at render level so
 *    no timer logic (even a stale HMR one) can garble them.
 *  - Optional blinking dither-cursor square.
 *
 * Typography (mono, small, uppercase, wide tracking) is baked in; color comes
 * from the caller via className/text color so the same primitive works on the
 * boot overlay (--theme-primary) and quiet surfaces (--ui-text-quaternary).
 */
export declare const DECODE_SCRAMBLE_CHARS = "/\\|-_=+<>~:*";
export interface DecodeTextProps extends Omit<ComponentProps<'span'>, 'prefix'> {
    text: string;
    /** Leading character count that stays legible at all times. */
    prefix?: number;
    /** Run the decode. When false, renders the plain resolved text (used to
     *  freeze the word during exit choreography). */
    active?: boolean;
    /** Replay after the hold (a progress surface such as the boot overlay), or
     *  resolve once and stop. Off by default: a quiet placeholder that replays
     *  forever is a 22 Hz setState ticker for as long as it is on screen — the
     *  empty-zone "HERMES" mark alone held the idle renderer at ~16 commits/s
     *  (#98394). */
    loop?: boolean;
    /** Blinking dither-cursor square after the text. */
    cursor?: boolean;
}
export declare function DecodeText({ active, className, cursor, loop, prefix, text, ...props }: DecodeTextProps): import("react").JSX.Element;
