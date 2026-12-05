/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/** Cron page: stopping a live run and the per-job missed-run (catch-up) policy. */
export interface CronControlCopy {
    /** Detail action that stops the job's run in flight. */
    stop: string;
    /** The same action while the cancel is landing. */
    stopping: string;
    /** Toast once the run booked its cancelled attempt. */
    stopped: string;
    /** Toast when the run completed on its own before the cancel reached it. */
    finishedFirst: string;
    /** Toast when no run was in flight by the time Stop was pressed. */
    nothingToStop: string;
    failedStop: string;
    /** Header note for a job whose newest attempt was stopped. */
    lastCancelled: (reason: string) => string;
    /** Editor field: what to do with runs missed while Hermes was not running. */
    catchUpLabel: string;
    catchUpHint: string;
    catchUpChoices: {
        default: string;
        run: string;
        skip: string;
    };
}
