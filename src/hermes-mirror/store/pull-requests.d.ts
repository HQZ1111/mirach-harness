/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { HermesBranchPullRequest } from '@/hermes-mirror/global';
import { type SessionInfo } from '@/hermes-mirror/hermes';
/** How a row's PR reads at a glance — and what the sidebar filters on. A
 *  session with no branch, no PR, or an unreachable `gh` is `none`. */
export type PullRequestBucket = 'closed' | 'draft' | 'merged' | 'none' | 'open';
/** Every known PR keyed by `${repoRoot}\n${branch}` — the join a session row
 *  makes with its own `git_repo_root` + `git_branch`. */
export declare const $pullRequestsByBranch: import("nanostores").PreinitializedWritableAtom<Record<string, HermesBranchPullRequest>> & object;
/** Sessions whose PR isn't on the branch they recorded at start — the checkout
 *  moved mid-conversation, or the work went off to a worktree. Written when the
 *  desktop creates a PR and when one is recovered from a transcript. Holds the
 *  lookup key, not the PR, so state stays live through the same refresh as
 *  everything else. */
export declare const $prBranchBySession: import("nanostores").WritableAtom<Record<string, string>>;
export declare const branchPrKey: (repoRoot: string, branch: string) => string;
/** A PR known only by number (recovered from a transcript), keyed so it can
 *  share the one map. GitHub answers by number just as happily as by branch. */
export declare const numberPrKey: (repoRoot: string, number: number) => string;
export declare function sessionPrKey(session: SessionInfo): null | string;
/** Bind a session to the branch it just opened a PR from. */
export declare function stampSessionPrBranch(sessionId: string, repoRoot: string, branch: string): void;
/** Recover PRs the branch join can't see, from the sessions' own transcripts.
 *  A session that ran in the main checkout and worked in a worktree recorded
 *  `main` (or nothing) as its branch, but it ran `gh pr create` — whose output
 *  is a bare PR url, the one shape that's a claim rather than a mention. Scans
 *  each session at most once, ever. */
export declare function recoverSessionPullRequests(sessions: SessionInfo[]): Promise<void>;
export declare function pullRequestBucket(pr: HermesBranchPullRequest | undefined): PullRequestBucket;
/** Pull PRs for the given lookups, grouped by the repo they live in. Each entry
 *  is a branch name, or `#<number>` for a PR recovered from a transcript. Skips
 *  repos fetched recently or still in flight. Goes through the remote-aware git
 *  facade, so a desktop pointed at a remote gateway asks the BACKEND's `gh`
 *  about the backend's checkout. */
export declare function refreshPullRequests(lookupsByRepo: Record<string, string[]>, force?: boolean): Promise<void>;
