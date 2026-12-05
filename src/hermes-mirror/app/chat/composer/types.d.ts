/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { ReadableAtom } from 'nanostores';
import type { ReactNode } from 'react';
import type { SubmitTextOptions } from '@/hermes-mirror/app/session/hooks/use-prompt-actions/utils';
import type { MirachGateway, ResolvedOwner } from '@/hermes-mirror/hermes';
import type { DroppedFile } from '../hooks/use-composer-actions';
export interface ContextSuggestion {
    text: string;
    display: string;
    meta?: string;
}
export interface QuickModelOption {
    provider: string;
    providerName: string;
    model: string;
}
export interface ChatBarState {
    model: {
        model: string;
        provider: string;
        canSwitch: boolean;
        loading?: boolean;
        quickModels?: QuickModelOption[];
        /** Reused status-bar dropdown (built with gateway + selectModel upstream). */
        modelMenuContent?: ReactNode;
        /** The reasoning pill's dropdown (same host + controller as the model menu). */
        reasoningMenuContent?: ReactNode;
        /** False when the catalog says the active model has no reasoning control;
         *  undefined while unknown (loading) so the pill stays put. */
        supportsReasoning?: boolean;
        supportsFast?: boolean;
        supportsUltrafast?: boolean;
    };
    tools: {
        enabled: boolean;
        label: string;
        suggestions?: ContextSuggestion[];
    };
    voice: {
        enabled: boolean;
        active: boolean;
    };
}
export interface ChatBarProps {
    busy: boolean;
    disabled: boolean;
    focusKey?: string | null;
    /** Durable scope for the current sessionless new-chat lifecycle. */
    freshDraftKey?: string;
    maxRecordingSeconds?: number;
    state: ChatBarState;
    gateway?: MirachGateway | null;
    queueSessionKey?: string | null;
    sessionId?: string | null;
    /** The tile's routed profile: scopes the slash palette while a draft has no session yet. */
    profile?: string | null;
    cwd?: string | null;
    onCancel: () => Promise<void> | void;
    onAddContextRef?: (refText: string, label?: string, detail?: string) => void;
    onAddUrl?: (url: string) => void;
    onAttachImageBlob?: (blob: Blob, isCurrent?: () => boolean) => Promise<boolean | void> | boolean | void;
    onAttachDroppedItems?: (candidates: DroppedFile[]) => Promise<boolean | void> | boolean | void;
    onAttachPastedText?: (text: string) => Promise<boolean> | boolean;
    onPasteClipboardImage?: (opts?: {
        silent?: boolean;
    }) => Promise<boolean> | void;
    onPickFiles?: () => void;
    onPickFolders?: () => void;
    onPickImages?: () => void;
    onRemoveAttachment?: (id: string) => void;
    onSteer?: (text: string, mode?: 'interrupt' | 'steer') => Promise<boolean> | boolean;
    /** Delivers a hidden note to the model mid-turn with no user turn (gateway session.steer). */
    onSteerHidden?: (text: string) => Promise<boolean> | boolean;
    onSubmit: (value: string, options?: SubmitTextOptions) => Promise<boolean> | boolean;
    onTranscribeAudio?: (audio: Blob, owner?: ResolvedOwner) => Promise<string>;
}
export type VoiceStatus = 'idle' | 'recording' | 'transcribing';
export interface VoiceActivityState {
    elapsedSeconds: number;
    /** Read by the meter component only; see useMicRecorder. */
    levelStore: ReadableAtom<number>;
    /** Live STT text so far (stt.streaming); '' when none. */
    partial?: string;
    status: VoiceStatus;
}
