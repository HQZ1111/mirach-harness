/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
interface TourStopCopy {
    title: string;
    text: string;
}
/** The app's own tour, run when `gui_tour` starts with no steps. */
export interface AppTourTranslations {
    sessions: TourStopCopy;
    composer: TourStopCopy;
    newSession: TourStopCopy;
    model: TourStopCopy;
    /** Appended to the model stop when this computer can run a local model. */
    modelLocal: string;
    capabilities: TourStopCopy;
    messaging: TourStopCopy;
    rightPane: TourStopCopy;
}
export {};
