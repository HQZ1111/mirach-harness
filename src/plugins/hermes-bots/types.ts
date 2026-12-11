/**
 * `types.d.ts` 的运行时对偶：Vite 的裸导入不解析 `.d.ts`，但
 * `host-modules.generated.ts` 用 `import * as` 把每个插件模块登记进共享表。
 * 这里只把全部类型再导出一次（运行时为空模块），类型消费方继续拿的到。
 */
export type * from "./types.d";
