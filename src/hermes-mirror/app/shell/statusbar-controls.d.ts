/** 类型声明（scripts/source-tree-shake.mjs 生成）：本模块的运行时代码在三种构建里
 * 都未被渲染，已从源码删除，只保留编译期类型。需要运行时实现时从上游真源重新
 * vendor（见 AGENTS.md「源码级摇树」）。 */
import { type ComponentProps, type ReactNode } from 'react';
export interface StatusbarMenuItem {
    id: string;
    icon?: ReactNode;
    label: string;
    className?: string;
    disabled?: boolean;
    hidden?: boolean;
    href?: string;
    onSelect?: () => void;
    title?: string;
    to?: string;
}
export interface StatusbarItem {
    id: string;
    /** Escape hatch: render an arbitrary node into the bar (own state, tooltip,
     *  events). When set, it OWNS the slot — label/variant/onSelect are ignored.
     *  This is how a plugin drops a full stateful React component into the bar. */
    render?: () => ReactNode;
    label?: ReactNode;
    detail?: ReactNode;
    icon?: ReactNode;
    className?: string;
    disabled?: boolean;
    hidden?: boolean;
    href?: string;
    menuAlign?: 'center' | 'end' | 'start';
    menuClassName?: string;
    menuContent?: ((close: () => void) => ReactNode) | ReactNode;
    menuItems?: readonly StatusbarMenuItem[];
    onSelect?: (modifiers: StatusbarSelectModifiers) => void;
    /** Keybind action id — when set, the tooltip shows the label + keybind hint. */
    actionId?: string;
    title?: string;
    to?: string;
    variant?: 'action' | 'link' | 'menu' | 'text';
    /** Plain-text name for the bar's right-click show/hide menu. An item without
     *  one is never listed there and always shows — the safe default for plugin
     *  contributions that don't opt in. */
    toggleLabel?: string;
    /** Listed in the menu but not switchable: the bar's own affordances (command
     *  center, update/version pills) would strand the user if they could be
     *  hidden from the surface that hides them. */
    lockedVisible?: boolean;
}
export interface StatusbarSelectModifiers {
    shiftKey: boolean;
}
export type StatusbarItemSide = 'left' | 'right';
export type SetStatusbarItemGroup = (id: string, items: readonly StatusbarItem[], side?: StatusbarItemSide) => void;
interface StatusbarControlsProps extends ComponentProps<'footer'> {
    leftItems?: readonly StatusbarItem[];
    items?: readonly StatusbarItem[];
}
export declare function StatusbarControls({ className, leftItems, items, ...props }: StatusbarControlsProps): import("react").JSX.Element;
export {};
