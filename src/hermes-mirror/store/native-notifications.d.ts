/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type HermesOpenTarget } from '@/hermes-mirror/lib/hermes-open-target';
export type { HermesOpenTarget };
export type NativeNotificationKind = 'approval' | 'backgroundDone' | 'credits' | 'inbox' | 'input' | 'plugin' | 'turnDone' | 'turnError';
export declare const NATIVE_NOTIFICATION_KINDS: readonly NativeNotificationKind[];
export interface NativeNotificationPrefs {
    enabled: boolean;
    kinds: Record<NativeNotificationKind, boolean>;
}
export interface NativeNotificationAction {
    id: string;
    text: string;
    /** Serializable activate target echoed back on button press (plugin path). */
    activate?: string;
}
export interface NativeNotificationInput {
    kind: NativeNotificationKind;
    title: string;
    /** Named-title template (session name appended) overriding the kind's default. */
    namedTitleKey?: string;
    body?: string;
    sessionId?: null | string;
    /**
     * Not tied to a chat session (e.g. pet generation). Fires whenever the user
     * is away, bypassing the session-match gate that completion kinds normally
     * require.
     */
    global?: boolean;
    silent?: boolean;
    actions?: NativeNotificationAction[];
    /**
     * Extra throttle/dedupe discriminator for session-less notifications (e.g.
     * the plugin id), so unrelated emitters of the same kind don't collapse
     * into one another. Never drives click-to-focus like `sessionId` does.
     */
    tag?: string;
    /** Absolute file path for the OS notification icon (Electron). */
    icon?: string;
    /**
     * Resolved hash-router path to open on body click when there is no
     * `sessionId` (plugins). Same vocabulary as `hermes://index-network/intent/1`.
     */
    activate?: string;
    /** Renderer-side handle so click/action can invoke registered callbacks. */
    notifyId?: string;
}
/** Returns true when the notification passed every guard and was handed to the
 *  OS bridge — callers registering per-notification state (plugin handlers)
 *  must only do so on true, or suppressed/throttled notifications leak it. */
export declare function dispatchNativeNotification(input: NativeNotificationInput): boolean;
export interface PluginNotificationAction {
    id: string;
    label: string;
    /** Navigate here on button press (path or `hermes://index-network/intent/1`). */
    activate?: HermesOpenTarget;
    /** Renderer callback — only `id` crosses IPC; this stays in-process. */
    onAction?: () => void;
}
export interface PluginNativeNotificationInput {
    title: string;
    body?: string;
    silent?: boolean;
    /** Absolute filesystem path for the notification icon. */
    icon?: string;
    /**
     * Where body-click should land. Accepts a plugin deep link
     * (`hermes://index-network/intent/1`), a hash path (`/index-network/intent/1`),
     * or `{ path, params }` — all resolve through the same helper as OS deep links.
     */
    activate?: HermesOpenTarget;
    /** Extra work on body click (runs in addition to `activate` navigation). */
    onActivate?: () => void;
    actions?: PluginNotificationAction[];
}
/** Native OS notification on behalf of a plugin. One "Plugin notifications"
 *  preference gates all plugins; the plugin id keys throttling/dedupe so two
 *  plugins can't collapse each other's notifications. Fires only while the
 *  user is away from Hermes — the in-app toast (`host.notify`) covers the
 *  foreground case. */
export declare function dispatchPluginNativeNotification(pluginId: string, input: PluginNativeNotificationInput): void;
