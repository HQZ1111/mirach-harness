/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface NotificationSettingsTranslations {
    title: string;
    intro: string;
    enableAll: string;
    enableAllDesc: string;
    focusedHint: string;
    kinds: Record<'approval' | 'backgroundDone' | 'credits' | 'inbox' | 'input' | 'plugin' | 'turnDone' | 'turnError', {
        label: string;
        description: string;
    }>;
    browserPermission: {
        title: string;
        allow: string;
        states: Record<'default' | 'denied' | 'granted' | 'insecure' | 'unsupported', string>;
    };
    phonePresence: {
        title: string;
        description: string;
        unsupported: string;
        disconnected: string;
        watchingComputer: (time: string) => string;
        watchingWindow: (time: string) => string;
        watchingWindowNoInput: string;
    };
    test: string;
    testTitle: string;
    testBody: string;
    testSent: string;
    testUnsupported: string;
    muteSoundsTitle: string;
    muteSoundsDesc: string;
    completionSoundTitle: string;
    completionSoundDesc: string;
    completionSoundPreview: string;
}
