/**
 * 全局右键范围裁定单测（main.tsx capture 监听消费的纯函数）。node 环境
 * 无 DOM：入参是结构化接口（closest/isContentEditable），桩元素只按
 * 预登记的选择器应答 closest。
 */
import { describe, expect, it } from 'vitest'

import {
  CONTEXT_MENU_EDITABLE_SELECTOR,
  CONTEXT_MENU_LAYER_SELECTOR,
  CONTEXT_MENU_OWNER_SELECTOR,
  resolveContextMenuScope,
  type ContextMenuScopeTarget,
} from './context-menu-scope'

/** 桩元素：matchedSelector 命中时 closest 返回自身（祖先命中同形）。 */
const stubEl = (matchedSelector: string | null, isContentEditable = false): ContextMenuScopeTarget => ({
  closest: (selectors: string) => (matchedSelector !== null && selectors === matchedSelector ? stubEl(matchedSelector, isContentEditable) : null),
  isContentEditable,
})

/** 多选择器桩（pane 内容同时命中 pane 与更具体面的场景）。 */
const stubElMatching = (matched: string[], isContentEditable = false): ContextMenuScopeTarget => ({
  closest: (selectors: string) => (matched.includes(selectors) ? stubElMatching(matched, isContentEditable) : null),
  isContentEditable,
})

describe('resolveContextMenuScope', () => {
  it('puts plain chrome in the app scope (preventDefault)', () => {
    expect(resolveContextMenuScope(stubEl(null))).toBe('app')
  })

  it('returns app scope for a null target', () => {
    expect(resolveContextMenuScope(null)).toBe('app')
  })

  it('keeps the native edit menu inside inputs and textareas', () => {
    expect(resolveContextMenuScope(stubEl(CONTEXT_MENU_EDITABLE_SELECTOR))).toBe('editable')
  })

  it('treats contenteditable subtrees as editable via the DOM property', () => {
    expect(resolveContextMenuScope(stubEl(null, true))).toBe('editable')
  })

  it('lets self-managed surfaces keep the whole gesture (session rows)', () => {
    expect(resolveContextMenuScope(stubEl(CONTEXT_MENU_OWNER_SELECTOR))).toBe('owned')
  })

  it('机器人行根（data-roster-key，2026-11-07 移植）→ owned', () => {
    // 行根右键自管（bot-row.tsx 的 Radix ContextMenu 开行菜单）——全局监听早退
    expect(
      resolveContextMenuScope(stubElMatching(['[data-roster-key]', CONTEXT_MENU_OWNER_SELECTOR])),
    ).toBe('owned')
  })

  it('机器人分组行根（data-bots-menu-row，2026-11-20 修正）→ owned', () => {
    // 分组行没有 data-roster-key（键是群名不是 bot 名），漏登记会让全局
    // 窗口动词菜单抢走右键——hermes 的分组行右键是「打开群聊 / 解散」。
    expect(
      resolveContextMenuScope(stubElMatching(['[data-bots-menu-row]', CONTEXT_MENU_OWNER_SELECTOR])),
    ).toBe('owned')
  })

  it('配置档案栏根（data-slot="profile-rail"，2026-11-26）→ owned', () => {
    // 方块右键 = hermes ProfileRail 的颜色/编辑/删除；全局窗口动词菜单不得抢。
    expect(
      resolveContextMenuScope(
        stubElMatching(['[data-slot="profile-rail"]', CONTEXT_MENU_OWNER_SELECTOR]),
      ),
    ).toBe('owned')
  })

  it('editable wins over owned (a field inside an owned surface stays native)', () => {
    expect(resolveContextMenuScope(stubEl(CONTEXT_MENU_EDITABLE_SELECTOR, false))).toBe('editable')
  })

  it('已打开的菜单层（2026-11-30）：右键落在 role=menu/菜单 portal → layer', () => {
    // 实机：机器人行菜单开着时在菜单上再右键，全局监听走 app 分支又叠了
    // 一个应用菜单（两个 role=menu 交叠）。layer = 只压原生菜单，不叠菜单。
    expect(resolveContextMenuScope(stubEl(CONTEXT_MENU_LAYER_SELECTOR))).toBe('layer')
  })

  it('layer 优先于 owned（菜单内容 portal 到 body，不在行根内也要命中）', () => {
    expect(
      resolveContextMenuScope(
        stubElMatching([CONTEXT_MENU_LAYER_SELECTOR, '[data-roster-key]']),
      ),
    ).toBe('layer')
  })

  it('菜单里的输入框仍是 editable（原生编辑菜单优先于菜单层）', () => {
    expect(
      resolveContextMenuScope(
        stubElMatching([CONTEXT_MENU_EDITABLE_SELECTOR, CONTEXT_MENU_LAYER_SELECTOR]),
      ),
    ).toBe('editable')
  })
})
