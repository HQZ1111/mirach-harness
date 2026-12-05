/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { AuxTaskCopyMap } from './types_aux_tasks';
import type { DelegationRoutingTranslations } from './types_delegation_routing';
export interface ModelSettingsTranslations {
    setupProviderFallback: string;
    setUpProvider: (name: string) => string;
    staleAuxBefore: (count: number, names: string) => string;
    staleAuxAfter: string;
    staleAuxOtherProviders: string;
    moaEnabled: string;
    moaSetDefault: string;
    moaNewPresetPlaceholder: string;
    moaAddPreset: string;
    customModel: string;
    customModelPlaceholder: string;
    chooseFromList: string;
    moaDefault: string;
    moaReferenceToggle: (enabled: boolean, index: number) => string;
    moaReferenceTitle: (index: number) => string;
    moaAddReference: string;
    loading: string;
    appliesDesc: string;
    provider: string;
    model: string;
    applying: string;
    mainAppliedTitle: string;
    mainAppliedMessage: (model: string) => string;
    defaultsLabel: string;
    reasoning: string;
    reasoningOff: string;
    speed: string;
    speedStandard: string;
    defaultsFailed: string;
    loadFailed: string;
    restartRequired: string;
    restartBackend: string;
    restartingBackend: string;
    restartFailed: string;
    auxiliaryTitle: string;
    resetAllToMain: string;
    staleAuxDismiss: string;
    auxiliaryDesc: string;
    setToMain: string;
    change: string;
    autoUseMain: string;
    inheritMainEffort: string;
    inheritsFrom: (task: string) => string;
    followTask: (task: string) => string;
    providerDefault: string;
    fallbackAdd: string;
    fallbackEmpty: string;
    notInCatalog: string;
    moaTitle: string;
    moaPreset: string;
    moaDescription: string;
    moaAggregator: string;
    moaAggregatorBilled: string;
    moaReferenceHint: string;
    tasks: AuxTaskCopyMap;
    subagents: {
        inherit: string;
        modelOnly: string;
        providerLabel: string;
        modelLabel: string;
        direct: string;
        customProvider: string;
        customProviderLabel: string;
        parentModel: string;
        parentModelWarning: string;
        directActive: string;
        directClear: string;
        catalogFailed: string;
        draftHint: string;
        /** The Routing section above the subagent model: modes, model routes, profile routes. */
        routing: DelegationRoutingTranslations;
    };
}
