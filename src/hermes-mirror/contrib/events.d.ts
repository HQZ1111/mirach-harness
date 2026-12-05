/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
/**
 * The plugin-facing gateway event tap. The wiring fans every inbound gateway
 * event through here BEFORE its own dispatch; plugins subscribe by type (or
 * `'*'`) via `host.onEvent`. Listeners are isolated — a throwing plugin can
 * never break the app's event handling — and emit is zero-cost when nobody
 * listens.
 */
import type { GatewayEvent } from '@hermes/shared';
export type GatewayEventListener = (event: GatewayEvent) => void;
/** Run a plugin registration while associating its event listeners with its
 * unload disposer list. Runtime plugins are evaluated afresh on every reload,
 * so their host subscriptions must leave with the previous module instance. */
export declare function trackGatewayEventDisposers<T>(track: (dispose: () => void) => void, register: () => T): T;
/** Subscribe to gateway events by `type` (`'*'` = everything). Returns a disposer. */
export declare function onGatewayEvent(type: string, listener: GatewayEventListener): () => void;
/** Fan an event to subscribers (wiring-side; call before app dispatch). */
export declare function emitGatewayEvent(event: GatewayEvent): void;
