/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ComposerAttachment, type ComposerAttachmentPatch } from '@/hermes-mirror/store/composer';
export declare function isImagePath(filePath: string): boolean;
/**
 * Read an attachment's thumbnail preview, local disk first. Paperclip picks,
 * clipboard saves, and OS drops always hand us paths on THIS machine — the
 * remote-routed fs facade would 404 them against the gateway and toast a bogus
 * "preview failed" even though the attach itself works (upload reads local
 * bytes too). In-app drags from the remote project tree are the opposite case:
 * the local read fails there, so fall back to the facade (remote fs bridge).
 * In local mode the facade IS the local bridge, so this stays a single read.
 */
export declare function attachmentPreviewDataUrl(filePath: string): Promise<string>;
/**
 * Prefer a cheap object-URL preview when the drop/paste still has a Blob/File
 * handle. `readFileDataUrl` base64-loads the whole file over IPC (capped at
 * 16 MB) and was freezing Desktop on Windows Explorer image drops (#63682).
 * Object URLs skip that read; path-only attaches (paperclip) still fall back
 * to the IPC data-URL path.
 */
export declare function resolveImageAttachmentPreview(filePath: string, previewSource?: Blob | null): Promise<string>;
export interface DroppedFile {
    /** Browser-native File handle. Absent for in-app drags (e.g. project tree). */
    file?: File;
    /** Absolute filesystem path. Empty when an OS drop didn't carry one. */
    path: string;
    /** True if the entry is a directory. Set by in-app drags, and by OS drops via
     * DataTransferItem.webkitGetAsEntry(). */
    isDirectory?: boolean;
    /** First line number for in-app line-ref drags (source view gutter). */
    line?: number;
    /** Last line number for line-range drags (`line..lineEnd` inclusive). */
    lineEnd?: number;
    /** A link dragged out of a browser (`text/uri-list`). Path-less; becomes an `@url:` chip. */
    url?: string;
}
/** Resolve a native drop to a host-visible path, staging browser File bytes
 * when the shell cannot expose a native filesystem path. Shared by both the
 * main composer and message-edit composer so neither silently drops files.
 * Empty when there is nothing to stage; a rejected stage keeps the server's
 * or a proxy's reason (an nginx 413) for the caller to report. */
export declare function stageDroppedFilePath(candidate: DroppedFile): Promise<string>;
/** MIME emitted by in-app drag sources (project tree, gutter line numbers).
 * Payload is JSON `{ path; isDirectory?; line?; lineEnd? }[]`. */
export declare const HERMES_PATHS_MIME = "application/x-hermes-paths";
/**
 * Eagerly resolve files from a drop event into [File?, path, isDirectory?]
 * triples. Internal Hermes sources (e.g. the project tree) ride on a custom
 * MIME and produce path-only entries; OS drops produce File-bearing entries.
 *
 * Must be called synchronously from inside the drop handler — `DataTransfer`
 * items are detached as soon as the handler returns, and `webUtils.getPathForFile`
 * also requires the original (non-cloned) File reference.
 */
export declare function extractDroppedFiles(transfer: DataTransfer): DroppedFile[];
/**
 * Split dropped entries by origin. OS/Finder drops carry a native `File`
 * handle; in-app drags (project tree, gutter line refs) are path-only.
 *
 * The distinction is load-bearing: an in-app path is workspace-relative and
 * resolves on the gateway as-is, so it stays an inline `@file:`/`@line:` ref.
 * An OS drop is an absolute path on *this* machine — the gateway can't read it
 * in remote mode, and an image needs its bytes uploaded to get vision either
 * way. So OS drops must go through the attachment/upload pipeline rather than
 * leaking a local path into the prompt text.
 *
 * `staging` narrows that: when the session's backend resolves this machine's
 * paths as-is (a local connection on a shared filesystem — #52427), a
 * non-image OS drop keeps its original-path inline `@file:` ref instead of
 * being copied into the gateway's staging dir. Without it (legacy callers)
 * every OS drop is staged, as before.
 */
export interface OsDropStagingContext {
    /** The session's backend cwd — cross-filesystem detection (Windows host → POSIX backend). */
    backendCwd?: null | string;
    /** Whether the connection owning the session is a remote gateway. */
    remote?: boolean;
    /** Terminal backend name from session.info (local | docker | ssh | ...). */
    terminalBackend?: null | string;
}
export declare function partitionDroppedFiles(candidates: DroppedFile[], staging?: OsDropStagingContext): {
    osDrops: DroppedFile[];
    inAppRefs: DroppedFile[];
};
/** The composer these actions feed. Defaults to the main chat's scope;
 *  session tiles pass their own so picks/drops/pastes land in THEIR chips. */
interface ComposerActionsScope {
    add: (attachment: ComposerAttachment) => void;
    remove: (id: string) => ComposerAttachment | null;
    update: (attachment: ComposerAttachment) => boolean;
    updateIfCurrent: (expected: ComposerAttachment, patch: ComposerAttachmentPatch) => boolean;
    target: string;
}
interface ComposerActionsOptions {
    activeSessionId: string | null;
    currentCwd: string;
    requestGateway: <T>(method: string, params?: Record<string, unknown>) => Promise<T>;
    scope?: ComposerActionsScope;
    /** The stored chat this composer sends to. Left out by the main composer, which sends to the selected chat. */
    storedSessionId?: null | string;
}
export declare function useComposerActions({ activeSessionId, currentCwd, requestGateway, scope, storedSessionId }: ComposerActionsOptions): {
    addContextRefAttachment: (refText: string, label?: string, detail?: string) => void;
    addTerminalSelectionAttachment: (text: string, label?: string) => void;
    addTextToDraft: (text: string) => void;
    attachContextFilePath: (filePath: string) => boolean;
    attachContextFolderPath: (folderPath: string) => boolean;
    attachDroppedItems: (candidates: DroppedFile[]) => Promise<boolean>;
    attachImageBlob: (blob: Blob, isCurrent?: () => boolean) => Promise<boolean>;
    attachImagePath: (filePath: string, previewSource?: Blob | null) => Promise<boolean>;
    attachPastedText: (text: string) => Promise<boolean>;
    insertContextPathInlineRef: (path: string, isDirectory?: boolean) => boolean;
    pasteClipboardImage: ({ silent }?: {
        silent?: boolean;
    }) => Promise<boolean>;
    pickContextPaths: (kind: "file" | "folder") => Promise<void>;
    pickImages: () => Promise<void>;
    removeAttachment: (id: string) => Promise<void>;
};
export {};
