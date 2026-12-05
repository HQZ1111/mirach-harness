/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import { type Tiered } from '@/hermes-mirror/store/interface-mode';
export interface TitlebarTool extends Tiered {
    id: string;
    label: string;
    active?: boolean;
    expanded?: boolean;
    className?: string;
    disabled?: boolean;
    hidden?: boolean;
    href?: string;
    icon: ReactNode;
    onSelect?: (event?: MouseEvent) => void;
    /** Keybind action id — when set, the tooltip shows the label + keybind hint. */
    actionId?: string;
    /** Overlay count on the glyph (unread sessions). Hidden when 0/undefined. */
    badge?: number;
    title?: string;
    to?: string;
    /** Durable `data-tour` handle. Tools are addressed by icon and translated
     *  label otherwise, and neither survives a theme or a locale change. */
    tour?: string;
}
export type TitlebarToolSide = 'left' | 'right';
export type SetTitlebarToolGroup = (id: string, tools: readonly TitlebarTool[], side?: TitlebarToolSide) => void;
interface TitlebarControlsProps extends ComponentProps<'div'> {
    leftTools?: readonly TitlebarTool[];
    tools?: readonly TitlebarTool[];
    onOpenSettings: () => void;
}
export declare function TitlebarControls({ leftTools, tools, onOpenSettings }: TitlebarControlsProps): import("react").JSX.Element | null;
export {};
