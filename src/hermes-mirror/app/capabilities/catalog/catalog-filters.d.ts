/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import type { ReactNode } from 'react';
import type { CatalogFacets } from './catalog-query';
export interface FacetRow {
    value: string;
    label: string;
    count?: number;
}
interface CatalogFiltersProps {
    sources: string[];
    categories: ReadonlyArray<readonly [string, {
        label: string;
        count: number;
    }]>;
    tags: FacetRow[];
    facets: CatalogFacets;
    /** `null` clears the facet. */
    onSource: (value: string | null) => void;
    onCategory: (value: string | null) => void;
    onTag: (value: string | null) => void;
    onInstalled: () => void;
    onClear: () => void;
    resultCount: number;
    sidebarActions?: ReactNode;
    sortControl?: ReactNode;
    className?: string;
}
export declare function CatalogFilters({ sources, categories, tags, facets, onSource, onCategory, onTag, onInstalled, onClear, resultCount, sidebarActions, sortControl, className }: CatalogFiltersProps): import("react").JSX.Element;
export {};
