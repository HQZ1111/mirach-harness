/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** Copy for a profile a plugin runs in a sandbox on this computer (host.setProfileBackend). */
export interface SandboxCopy {
    /** While the plugin starts the profile's sandbox (this computer's backend keeps serving it). */
    starting: string;
    /** While the sandbox stops and the profile moves back to this computer's backend. */
    stopping: string;
    /** A planned restart of the sandboxed backend. */
    restarting: string;
}
