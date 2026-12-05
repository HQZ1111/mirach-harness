/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ChatTextScale } from '@/hermes-mirror/store/chat-text-scale';
import { type SessionListDensity } from '@/hermes-mirror/store/session-list-density';
import { type TabStripDefault } from '@/hermes-mirror/store/tabstrip-prefs';
export interface DesktopSettingValues {
    'backdrop.v1': boolean;
    chatTextScale: ChatTextScale;
    'composerPopout.gesturesEnabled': boolean;
    'intro-splash.v1': boolean;
    'reasoning.collapsedByDefault': boolean;
    sessionListDensity: SessionListDensity;
    tabStripDefault: TabStripDefault;
}
export type DesktopSettingKey = keyof DesktopSettingValues;
export declare const desktopSettings: {
    get<Key extends DesktopSettingKey>(key: Key): DesktopSettingValues[Key];
    set<Key extends DesktopSettingKey>(key: Key, value: DesktopSettingValues[Key]): void;
    subscribe<Key extends DesktopSettingKey>(key: Key, listener: (value: DesktopSettingValues[Key]) => void): () => void;
};
