/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export declare const SECOND = 1000;
export declare const MINUTE = 60000;
export declare const HOUR = 3600000;
export declare const DAY = 86400000;
export declare const fmtClock: Intl.DateTimeFormat;
export declare const fmtDayTime: Intl.DateTimeFormat;
export declare const fmtDateTime: Intl.DateTimeFormat;
export declare const fmtFullDateTime: Intl.DateTimeFormat;
export declare const fmtDate: Intl.DateTimeFormat;
export declare const fmtMonth: Intl.DateTimeFormat;
export declare const fmtMonthYear: Intl.DateTimeFormat;
export declare function relativeTime(targetMs: number, nowMs?: number, locale?: string): string;
export type SessionBucketKind = 'lastWeek' | 'month' | 'monthYear' | 'thisMonth' | 'thisWeek' | 'today' | 'yesterday';
export interface SessionBucket {
    at: number;
    key: string;
    kind: SessionBucketKind;
}
export interface SessionBucketLabels {
    lastWeek: string;
    thisMonth: string;
    thisWeek: string;
    today: string;
    yesterday: string;
}
export declare const startOfLocalDay: (ms: number) => number;
export declare const DAY_ROLLOVER_HOUR = 4;
export declare const nominalDayStart: (ms: number) => number;
export declare function localeWeekStartDay(): number;
export declare function startOfLocalWeek(ms: number, weekStartsOn: number): number;
export declare function calendarBucket(seconds: number, nowMs?: number, weekStartsOn?: number): SessionBucket;
export declare function sessionBucketLabel(bucket: SessionBucket, labels: SessionBucketLabels): string;
export type ElapsedUnit = 'day' | 'hour' | 'minute' | 'second';
export declare function coarseElapsed(deltaMs: number): {
    unit: ElapsedUnit;
    value: number;
};
export interface AgoLabels {
    ageNow: string;
    ageSeconds: (seconds: number) => string;
    ageMinutes: (minutes: number) => string;
    ageHours: (hours: number) => string;
    ageDays: (days: number) => string;
}
export declare function formatAgo(fromMs: number, labels: AgoLabels, nowMs?: number): string;
