/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type * as React from 'react';
/** The sandbox posture guest content gets by default: scripts run, the frame
 *  has an OPAQUE origin (no reach into the app, its storage, or the bridge). */
export declare const SANDBOXED_FRAME_DEFAULT_SANDBOX = "allow-scripts";
/** Keep only the allowed tokens from a caller's sandbox string (pure, for
 *  tests). Case-insensitive, because the attribute is: every token is
 *  lower-cased before the membership test, so no spelling of a forbidden token
 *  survives. Empty result falls back to the default posture rather than an
 *  unsandboxed frame — a frame with NO sandbox attribute is fully privileged. */
export declare function sanitizeFrameSandbox(sandbox: string | undefined): string;
/** Explicit allowlist, NOT `ComponentProps<'iframe'>`: an iframe's attribute
 *  surface is how a frame gains authority — `allow` delegates
 *  Permissions-Policy (the electron permission handlers grant media capture
 *  without checking which frame asked), `srcdoc` replaces `src` with caller
 *  markup, `name` makes the frame a navigation target, `csp`/`credentialless`
 *  change the guest realm. None of those are props here, and no spread reaches
 *  the element, so a plugin cannot smuggle one through a cast either. */
export interface SandboxedFrameProps {
    className?: string;
    onError?: React.ReactEventHandler<HTMLIFrameElement>;
    onLoad?: React.ReactEventHandler<HTMLIFrameElement>;
    ref?: React.Ref<HTMLIFrameElement>;
    /** Extra sandbox tokens; filtered through the allowlist above. */
    sandbox?: string;
    /** Absolute `http(s):` or `data:` URL to embed. Anything else renders nothing. */
    src: string;
    style?: React.CSSProperties;
    /** Accessible title (required — an untitled frame is unlabelled in the a11y tree). */
    title: string;
}
/**
 * The sanctioned way for a plugin to embed external web content. Renders a
 * sandboxed iframe with the app's guest-content posture — never a raw
 * Electron `<webview>` (which would land on the app's own `persist:` preview
 * partition, sharing its cookies and storage).
 *
 * `sandbox` may add tokens from the allowlist (`allow-forms`,
 *  `allow-downloads`, …); everything else — `allow-same-origin`, the
 *  navigation/popup/modals family, and any token this primitive does not know —
 *  is dropped, case-insensitively. See {@link sanitizeFrameSandbox}.
 *
 * `loading` and `referrerPolicy` are the primitive's posture, not props
 * (`unsafe-url` would leak the app's origin to the embedded site, which is the
 * point of `no-referrer`).
 */
export declare function SandboxedFrame({ className, onError, onLoad, ref, sandbox, src, style, title }: SandboxedFrameProps): React.JSX.Element | null;
