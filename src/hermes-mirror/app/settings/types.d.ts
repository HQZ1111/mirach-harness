/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { Dispatch, SetStateAction } from 'react';
import type { MirachGateway } from '@/hermes-shim/hermes';
import type { IconComponent } from '@/hermes-shim/lib/icons';
import type { EnvVarInfo } from '@/hermes-mirror/types/hermes';
export type SettingsView = 'about' | 'billing' | 'connections' | 'gateway' | 'keybinds' | 'keys' | 'notifications' | 'plugins' | 'providers' | 'sessions' | 'vault' | `config:${string}`;
export type EnvPatch = Partial<Pick<EnvVarInfo, 'is_set' | 'redacted_value'>>;
export interface SettingsPageProps {
    gateway?: MirachGateway | null;
    onClose: () => void;
    onConfigSaved?: () => void;
    onMainModelChanged?: (provider: string, model: string) => void;
}
export interface ProviderGroup {
    name: string;
    priority: number;
    entries: [string, EnvVarInfo][];
    hasAnySet: boolean;
}
export interface DesktopConfigSection {
    id: string;
    label: string;
    icon: IconComponent;
    keys: string[];
}
export interface EnvRowProps {
    varKey: string;
    info: EnvVarInfo;
    edits: Record<string, string>;
    revealed: Record<string, string>;
    saving: string | null;
    setEdits: Dispatch<SetStateAction<Record<string, string>>>;
    onSave: (key: string, editKey?: string) => void;
    onClear: (key: string, editKey?: string) => void;
    onReveal: (key: string) => void;
    compact?: boolean;
}
