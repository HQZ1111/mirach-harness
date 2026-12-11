import { isBundledLocale, useI18n } from '@/i18n'
import type { BundledLocale } from '@/i18n/types'

import type { GalleryGroup } from './registry/types'

/** The design system page's chrome. What it documents (token names, values, the source comments, the
 *  primitives' one-line uses, DESIGN.md's table) is the code's own text and stays as written. */
export interface DesignSystemCopy {
  title: string
  description: string
  /** The page panel's title. */
  contents: string
  preview: string
  previewNote: string
  mode: string
  light: string
  dark: string
  accent: string
  tokens: string
  tokensIntro: string
  tokenCount: (count: number) => string
  /** Token families, by token file (`raw` for raw.css). A file without a name shows its file name. */
  families: Record<string, string>
  copyName: (name: string) => string
  components: string
  componentsIntro: string
  contentSystem: string
  contentSystemIntro: string
  groups: Record<GalleryGroup, string>
  notShown: string
  notShownIntro: string
  stillToUnify: string
  stillToUnifyIntro: string
}

const en: DesignSystemCopy = {
  title: 'Design system',
  description:
    'The tokens and primitives the redesign is built from, drawn from the code that ships them. Figma sets the direction; this page, the tokens and DESIGN.md are the reference.',
  contents: 'Contents',
  preview: 'Preview',
  previewNote: 'These change your appearance setting.',
  mode: 'Mode',
  light: 'Light',
  dark: 'Dark',
  accent: 'Accent',
  tokens: 'Tokens',
  tokensIntro:
    'Every token in src/app/redesign/tokens, read from the CSS. Values are resolved in the current theme; select a name to copy it.',
  tokenCount: count => `${count} ${count === 1 ? 'token' : 'tokens'}`,
  families: {
    raw: 'Primitives',
    color: 'Colour',
    type: 'Type',
    space: 'Space and layout',
    shape: 'Shape',
    motion: 'Motion',
    layers: 'Layers',
    bridge: 'Bridge',
    sidebar: 'Chat sidebar',
    tailwind: 'Utilities'
  },
  copyName: name => `Copy ${name}`,
  components: 'Components',
  componentsIntro:
    'The primitives in src/components/ui and the page frame, rendered live in their variants and states.',
  groups: {
    actions: 'Actions',
    inputs: 'Inputs',
    overlays: 'Overlays',
    feedback: 'Feedback',
    layout: 'Layout',
    text: 'Text',
    icons: 'Icons'
  },
  notShown: 'Not shown',
  notShownIntro: 'Files in src/components/ui this page does not render, and why.',
  contentSystem: 'Content system',
  contentSystemIntro:
    'How a section, its rows, a notice and a usage row share one text edge, one family and two sizes.',
  stillToUnify: 'Still to unify',
  stillToUnifyIntro: 'Where the implementation still differs from the language, from DESIGN.md, which owns the list.'
}
const zh: DesignSystemCopy = {
  title: '设计系统',
  description:
    '重新设计所用的令牌和基础组件，直接取自发布它们的代码。Figma 指明方向；本页、令牌和 DESIGN.md 是参考标准。',
  contents: '目录',
  preview: '预览',
  previewNote: '这些选项会更改你的外观设置。',
  mode: '模式',
  light: '浅色',
  dark: '深色',
  accent: '强调色',
  tokens: '令牌',
  tokensIntro: 'src/app/redesign/tokens 中的全部令牌，从 CSS 读取。数值按当前主题解析；选择名称即可复制。',
  tokenCount: count => `${count} 个令牌`,
  families: {
    raw: '原始值',
    color: '颜色',
    type: '字体',
    space: '间距与布局',
    shape: '形状',
    motion: '动效',
    layers: '层级',
    bridge: '桥接',
    sidebar: '聊天侧边栏',
    tailwind: '工具类'
  },
  copyName: name => `复制 ${name}`,
  components: '组件',
  componentsIntro: 'src/components/ui 中的基础组件和页面框架，按变体和状态实时渲染。',
  groups: {
    actions: '操作',
    inputs: '输入',
    overlays: '浮层',
    feedback: '反馈',
    layout: '布局',
    text: '文本',
    icons: '图标'
  },
  notShown: '未展示',
  notShownIntro: '本页未渲染的 src/components/ui 文件及原因。',
  contentSystem: '内容系统',
  contentSystemIntro: '分区、行、通知与用量行如何共享同一条文本边缘、一种字体和两种字号。',
  stillToUnify: '待统一',
  stillToUnifyIntro: '实现与设计语言仍有差异之处，清单由 DESIGN.md 维护。'
}
const COPY = { en, zh } as Record<BundledLocale, DesignSystemCopy>

export function designSystemCopy(locale: string): DesignSystemCopy {
  return COPY[isBundledLocale(locale) ? locale : 'en']
}

export function useDesignSystemCopy(): DesignSystemCopy {
  return designSystemCopy(useI18n().locale)
}
