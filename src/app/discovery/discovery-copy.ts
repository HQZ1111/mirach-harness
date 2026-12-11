import { isBundledLocale, useI18n } from '@/i18n'
import type { BundledLocale } from '@/i18n/types'
import type { OldNameAlias } from '@/lib/old-name-aliases'

/** The redesign's discovery surfaces (notifications tray, rename splash, new-version notice, the
 *  palette's old-word rows). Only the redesign renders them. The new nouns (Chats, Agents, ...)
 *  are the rail's own labels, read from the catalog where the rail reads them; this module holds
 *  only the classic words they replace and the surfaces' own sentences. */
export interface DiscoveryCopy {
  /** The words the classic interface used, as it showed them: the rename splash names them, and
   *  ⌘K matches them in this language. */
  classicNames: Record<OldNameAlias['code'], string>
  tray: {
    /** The bell's accessible name. */
    title: string
    /** The tray's own heading. */
    heading: string
    /** The bell's accessible description while something in the tray is new. */
    unseen: string
    empty: string
    newBadge: string
    /** Clears the New marks the tray opened with. */
    markAllRead: string
    /** A row's ×: takes it out of the tray until it has news again. */
    dismiss: string
    footnote: string
    /** Reopens the welcome screen (the rename splash, or the first-time one for a newcomer). */
    openIntroduction: string
  }
  renameItem: { title: string; description: string; action: string }
  updateItem: { title: string; description: string; action: string }
  /** A routine finished with a result: the card's title is the routine's name, this its line. */
  routineResult: { description: (agent: string, when: string) => string; action: string }
  newVersion: {
    eyebrow: string
    title: string
    description: string
    notice: string
    refresh: string
    /** Puts the notice in the chat away; the tray keeps it. */
    later: string
  }
  renameSplash: {
    eyebrow: string
    title: string
    subtitle: string
    /** The rows' list, for assistive tech. */
    listLabel: string
    /** The row's accessible name, as its arrow shows it. */
    renamed: (classic: string, current: string) => string
    lines: Record<'agents' | 'chats' | 'library' | 'machines' | 'routines', string>
    /** A count with more beyond the loaded page ("128+"). */
    atLeast: (count: string) => string
    footnote: string
    done: string
  }
  /** A ⌘K row's second line for a renamed place, found by its classic word ("Formerly Sessions"). */
  formerlyLine: (classic: string) => string
}

const en: DiscoveryCopy = {
  classicNames: {
    sessions: 'Sessions',
    profiles: 'Profiles',
    artifacts: 'Artifacts',
    cron: 'Cron jobs',
    gateways: 'Gateways'
  },
  tray: {
    title: 'Notifications',
    heading: 'Notifications & updates',
    unseen: 'Something new',
    empty: 'Nothing new right now.',
    newBadge: 'New',
    markAllRead: 'Mark all read',
    dismiss: 'Dismiss',
    footnote: 'Updates stay here until you clear them.',
    openIntroduction: 'Open introduction'
  },
  renameItem: {
    title: 'Hermes got a new look',
    description: 'See the new names and where your work lives',
    action: 'Open'
  },
  updateItem: { title: 'Update available', description: 'Install when you’re ready', action: 'Update' },
  routineResult: { description: (agent, when) => `${agent} · finished ${when}`, action: 'Open' },
  newVersion: {
    eyebrow: 'Update ready',
    title: 'A new version of Hermes is ready',
    description: 'It loads when you start a new chat. Nothing you’re doing is lost.',
    notice: 'A new Hermes is ready. It loads when you start a new chat.',
    refresh: 'Refresh now',
    later: 'Later'
  },
  renameSplash: {
    eyebrow: 'Welcome back / What moved',
    title: 'Hermes got a new look',
    subtitle: 'New names, familiar concepts. Select a row to find its new home.',
    listLabel: 'What was renamed',
    renamed: (classic, current) => `${classic}, now ${current}`,
    lines: {
      chats: 'Each chat sits under the agent that ran it',
      agents: 'Your experts, with their settings and memory',
      library: 'Everything your agents make',
      routines: 'Tasks that keep running on a schedule',
      machines: 'Where your agents run'
    },
    atLeast: count => `${count}+`,
    footnote: 'Click a navigation item or press Esc to close. Reopen from Notifications.',
    done: 'Let’s get to work'
  },
  formerlyLine: classic => `Formerly ${classic}`
}
const zh: DiscoveryCopy = {
  classicNames: {
    sessions: '会话',
    profiles: '配置档案',
    artifacts: '产物',
    cron: 'Cron 任务',
    gateways: '网关'
  },
  tray: {
    title: '通知',
    heading: '通知与更新',
    unseen: '有新内容',
    empty: '暂时没有新内容。',
    newBadge: '新',
    markAllRead: '全部标为已读',
    dismiss: '忽略',
    footnote: '更新会一直留在这里，直到你清除。',
    openIntroduction: '打开介绍'
  },
  renameItem: {
    title: 'Hermes 换了新面貌',
    description: '看看新名字，以及你的工作在哪里',
    action: '打开'
  },
  updateItem: { title: '有可用更新', description: '准备好时再安装', action: '更新' },
  routineResult: { description: (agent, when) => `${agent} · ${when} 完成`, action: '打开' },
  newVersion: {
    eyebrow: '更新已就绪',
    title: 'Hermes 新版本已就绪',
    description: '开始新对话时就会加载。你正在做的事不会丢失。',
    notice: 'Hermes 新版本已就绪。开始新对话时就会加载。',
    refresh: '立即刷新',
    later: '稍后'
  },
  renameSplash: {
    eyebrow: '欢迎回来 / 有哪些变化',
    title: 'Hermes 换了新面貌',
    subtitle: '名字是新的，概念还是熟悉的。选择一行，看看它的新位置。',
    listLabel: '改名的内容',
    renamed: (classic, current) => `${classic}，现在叫 ${current}`,
    lines: {
      chats: '每个对话都归在运行它的智能体下面',
      agents: '你的专家，带着各自的设置和记忆',
      library: '智能体做出的一切',
      routines: '按计划持续运行的任务',
      machines: '智能体运行的地方'
    },
    atLeast: count => `${count}+`,
    footnote: '点击导航中的项目或按 Esc 关闭。可从通知中再次打开。',
    done: '开始工作'
  },
  formerlyLine: classic => `原 ${classic}`
}
const COPY = { en, zh } as Record<BundledLocale, DiscoveryCopy>

export function discoveryCopy(locale: string): DiscoveryCopy {
  return COPY[isBundledLocale(locale) ? locale : 'en']
}

export function useDiscoveryCopy(): DiscoveryCopy {
  return discoveryCopy(useI18n().locale)
}
