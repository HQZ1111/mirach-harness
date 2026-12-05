/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * Pure copy-selection for the updates overlay's "available" state.
 *
 * Names the update target (client vs the connected backend in remote mode) and
 * degrades honestly when there's no commit changelog to show (e.g. a pip /
 * non-git backend where `git log` yields nothing) instead of generic filler.
 * On a release-feed channel it names the release tag instead of commit
 * vocabulary, because a release feed carries no commit rows by construction.
 *
 * Extracted from updates-overlay.tsx so the wording logic is unit-testable.
 */
export type UpdateTarget = 'client' | 'backend';
export interface UpdateCopyStrings {
    availableTitle: string;
    availableBody: string;
    availableTitleBackend: string;
    availableBodyBackend: string;
    availableBodyNoChangelog: string;
    /** Stable channel: names the release instead of describing commits. */
    availableBodyRelease: (tag: string) => string;
    /** App-installer mechanism: the OS owns the apply, so the body says so. */
    availableBodyAppInstaller: string;
}
export interface ResolveUpdateCopyInput {
    target: UpdateTarget;
    /** Number of commit rows actually shown in the changelog. 0 → no notes. */
    shownItems: number;
    /**
     * 'stable': the update is a release, so the body names its tag and the
     * commit-changelog wording never appears (a release feed carries no
     * commit rows anyway). 'main' or absent: commit vocabulary as before.
     */
    channel?: 'stable' | 'main';
    /** Stable channel: the release tag the update moves to, when known. */
    latestTag?: null | string;
    /**
     * 'app-installer': the OS App Installer owns the apply (out-of-store MSIX)
     * — the body names Windows as the finisher, never commit vocabulary.
     */
    mechanism?: 'app-installer' | 'electron-updater' | 'external' | 'microsoft-store' | 'windows-handoff' | 'posix-handoff' | 'manual';
    copy: UpdateCopyStrings;
}
export interface UpdateCopyResult {
    title: string;
    body: string;
}
/** The release an update would move BACK to (the checkout already contains it), else null. */
export declare function rollbackRelease(status?: null | {
    rollback?: boolean;
    sourceVersion?: string;
}): null | string;
/** The tooltip sentence for {@link rollbackRelease}, or undefined when the update moves forward. */
export declare function rollbackSentence(status: Parameters<typeof rollbackRelease>[0], sentence: (version: string) => string): string | undefined;
export declare function resolveUpdateCopy({ target, shownItems, channel, latestTag, mechanism, copy }: ResolveUpdateCopyInput): UpdateCopyResult;
