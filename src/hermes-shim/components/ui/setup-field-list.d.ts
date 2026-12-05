/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
export interface SetupField {
    name: string;
    prompt?: string;
    required: boolean;
    secret: boolean;
    default: string;
}
interface SetupFieldListProps {
    fields: SetupField[];
    draft: Record<string, string>;
    onChange: (name: string, value: string) => void;
    disabled?: boolean;
}
export declare function SetupFieldList({ disabled, draft, fields, onChange }: SetupFieldListProps): import("react").JSX.Element;
export {};
