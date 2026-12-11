import { isBundledLocale, useI18n } from '@/i18n'
import type { BundledLocale } from '@/i18n/types'
import type { FirstTimeSplashPlace } from '@/store/first-time-splash'
import type { PortalAccent } from '@/store/portal-accent'

import type { Artwork } from '../redesign/artwork'

/** The redesign's first-run surfaces for someone new to Hermes (Figma "Prod - Desktop" › Onboarding,
 *  01 Discover & sign in): the first-time splash and its "Make it yours" step, its tray entries, the
 *  empty chat's heading, the sidebar's sign-up card, and the reply to a message held
 *  until sign up. Only the redesign renders them. The destinations' names (Chats, Agents, ...) are the
 *  rail's own labels (renamed-names.ts). */
export interface FirstTimeCopy {
  splash: {
    eyebrow: string
    title: string
    subtitle: string
    /** The rows' list, for assistive tech. */
    listLabel: string
    /** Connections is the redesign's word for the rail's Capabilities destination; the other three
     *  places are named by the rail itself (renamed-names.ts). */
    placeNames: { connections: string }
    lines: Record<FirstTimeSplashPlace, { line: string; example: string }>
    /** Under the rows: the way to the second step. */
    style: { title: string; line: string; action: string }
    /** The second step. */
    theme: {
      eyebrow: string
      title: string
      subtitle: string
      back: string
      color: string
      colors: Record<PortalAccent, string>
      artwork: { title: string; selected: string; names: Record<Artwork, string> }
    }
    ready: string
    footnote: string
    signUp: string
    lookAround: string
    start: string
  }
  tray: {
    signUp: { title: string; description: string; action: string }
    meet: { title: string; description: string; action: string }
    checkIn: { title: string; description: string; action: string }
  }
  landing: {
    /** Over a newcomer's empty chat: Hermes' name where sign up is required (the hosted Portal), and
     *  the splash's own eyebrow elsewhere. */
    eyebrowPortal: string
    title: string
    /** In the composer while sign up is required. */
    signUp: string
    /** The composer's resting text before a first task, and after. */
    placeholderIdeas: string
    placeholderRetired: string
    /** After a first finished task (C4, C5): the heading; the line every newcomer's heading carries. */
    back: string
    subtitleRetired: string
    /** Back after a long stay away (C8). */
    awayTitle: string
    awayLine: string
  }
  /** "How's Hermes going so far?" (Onboarding C7 18677:28705) on the new chat's landing. */
  checkIn: {
    eyebrow: string
    title: string
    subtitle: string
    /** The suggestions' list, for assistive tech. */
    listLabel: string
    video: string
    videoLine: string
    weekly: string
    weeklyLine: string
    tour: string
    tourLine: string
    try: string
    open: string
    goingWell: string
    couldBeBetter: string
    dismiss: string
  }
  /** "Want the developer view?" (Onboarding C6 18677:28595), offered in a chat about code. */
  developerView: {
    eyebrow: string
    title: string
    body: string
    preview: string
    previewLine: string
    turnOn: string
    notNow: string
    settingsNote: string
  }
  /** The card at the foot of the chat sidebar while sign up is required. */
  account: { title: string; body: string }
  held: {
    /** Who said what, for assistive tech. */
    you: string
    hermes: string
    /** When the held message was sent: it is always the moment before. */
    justNow: string
    title: string
    body: string
    signUp: string
  }
  /** "Let's try signing in again" (Onboarding 18732:33066, 18695:19224): sign up came back without
   *  signing the visitor in. */
  recovery: {
    eyebrow: string
    title: string
    /** With a message held, and without one. */
    subtitleHeld: string
    subtitle: string
    /** The rows' list, for assistive tech. */
    listLabel: string
    account: string
    accountLine: string
    unverified: string
    request: string
    saved: string
    opening: string
    openingLine: string
    waiting: string
    tryAgain: string
    otherEmail: string
    expired: string
    requestNew: string
  }
}

const en: FirstTimeCopy = {
  splash: {
    eyebrow: 'Hermes Agent',
    title: 'Welcome to Hermes',
    subtitle: 'Give it a task. It learns how you work and keeps going while you’re away.',
    listLabel: 'What Hermes does',
    placeNames: { connections: 'Connections' },
    lines: {
      chats: {
        line: 'Don’t just ask, assign.',
        example: 'e.g. “research my 5 biggest competitors, compare their pricing, cite sources”'
      },
      agents: {
        line: 'A team of experts. Each one gets smarter over time.',
        example: 'e.g. a research agent that knows your industry'
      },
      routines: {
        line: 'Set it once. Hermes keeps checking.',
        example: 'e.g. a table for 2 opening up, a sold-out item back in stock'
      },
      connections: {
        line: 'Connect your everyday apps.',
        example: 'e.g. “check my gmail, add the meeting to my calendar, post the notes in slack and create tasks in Linear”'
      }
    },
    style: {
      title: 'Select your style',
      line: 'Theme and choose your Hermes artwork.',
      action: 'Make it yours'
    },
    theme: {
      eyebrow: 'Your Hermes',
      title: 'Make it yours',
      subtitle: 'Give it a task. It learns how you work and keeps going while you’re away.',
      back: 'Back',
      color: 'Color',
      colors: {
        blue: 'Blue',
        violet: 'Violet',
        pink: 'Pink',
        red: 'Red',
        orange: 'Orange',
        yellow: 'Yellow',
        green: 'Green',
        cyan: 'Cyan'
      },
      artwork: {
        title: 'Make it beautiful',
        selected: 'Selected',
        names: {
          ascend: 'Ascend',
          cathedral: 'Cathedral',
          forest: 'Forest',
          angel: 'Angel',
          sword: 'Sword',
          throne: 'Throne',
          lattice: 'Lattice',
          wing: 'Wing',
          karborn: 'Karborn',
          vanilla: 'Vanilla'
        }
      }
    },
    ready: 'Ready to get started?',
    footnote: 'Click anywhere in the nav to close. Find this again in notifications.',
    signUp: 'Sign up',
    lookAround: 'Look around',
    start: 'Let’s get to work'
  },
  tray: {
    signUp: {
      title: 'Ready to get started?',
      description: 'Your own Hermes, set up in about a minute.',
      action: 'Sign up to start'
    },
    meet: {
      title: 'Meet Hermes',
      description: 'See what your agent can do.',
      action: 'Open'
    },
    checkIn: {
      title: 'How’s Hermes going so far?',
      description: 'Keep going with what works, or try something new.',
      action: 'Open'
    }
  },
  landing: {
    eyebrowPortal: 'Hermes Portal',
    title: 'Welcome to Hermes',
    signUp: 'Sign up to start',
    placeholderIdeas: 'Give Hermes a task',
    placeholderRetired: 'Give your agent a task',
    back: 'Welcome back.',
    subtitleRetired: 'What would you like your agent to work on?',
    awayTitle: 'Good to see you again.',
    awayLine: 'Your chats and Library are here whenever you need them.',
  },
  account: {
    title: 'Create an Account',
    body: 'Access 200+ cutting-edge models and built-in tools.'
  },
  held: {
    you: 'You',
    hermes: 'Hermes',
    justNow: 'Just now',
    title: 'I can do that',
    body: 'Sign up and I’ll start on it right away. Your own agent will be ready in about a minute.',
    signUp: 'Sign up to start'
  },
  recovery: {
    eyebrow: 'Sign in / Recovery',
    title: 'Let’s try signing in again',
    subtitleHeld: 'The sign-in window closed before we could finish. Your request is still saved.',
    subtitle: 'The sign-in window closed before we could finish.',
    listLabel: 'Where signing in stands',
    account: 'Your account',
    accountLine: 'One account for Hermes and Nous',
    unverified: 'Unverified',
    request: 'Your request',
    saved: 'Saved',
    opening: 'Opening Hermes',
    openingLine: 'This should only take a moment',
    waiting: 'Waiting',
    tryAgain: 'Try again',
    otherEmail: 'Use another email',
    expired: 'Email link expired?',
    requestNew: 'Request a new one.'
  },
  checkIn: {
    eyebrow: 'Return visit / Check in',
    title: 'How’s Hermes going so far?',
    subtitle: 'Keep going with what works, or try something new.',
    listLabel: 'Things to try',
    video: 'Turn a video into a page',
    videoLine: 'A useful way to save what you learn',
    weekly: 'Keep me updated weekly',
    weeklyLine: 'Let a routine follow a topic for you',
    tour: 'Show me around again',
    tourLine: 'Reopen the product introduction',
    try: 'Try',
    open: 'Open',
    goingWell: 'Going well',
    couldBeBetter: 'Could be better',
    dismiss: 'Dismiss'
  },
  developerView: {
    eyebrow: 'Contextual offer / Code detected',
    title: 'Want the developer view?',
    body: 'Watch your agent work: the terminal, files and diffs it uses, beside the conversation.',
    preview: 'See the work as it happens',
    previewLine: 'Terminal, files and diffs alongside the conversation',
    turnOn: 'Turn on developer view',
    notNow: 'Not now',
    settingsNote: 'Change this anytime in Settings.'
  }
}
const zh: FirstTimeCopy = {
  splash: {
    eyebrow: 'Hermes Agent',
    title: '欢迎使用 Hermes',
    subtitle: '交给它一个任务。它会了解你的工作方式，并在你离开时继续推进。',
    listLabel: 'Hermes 能做什么',
    placeNames: { connections: '连接' },
    lines: {
      chats: {
        line: '不只是提问，而是委派。',
        example: '例如：“调研我的 5 个最大竞争对手，比较他们的价格，并注明来源”'
      },
      agents: {
        line: '一支专家团队，每位都会越用越聪明。',
        example: '例如：了解你所在行业的研究智能体'
      },
      routines: {
        line: '设置一次，Hermes 会持续检查。',
        example: '例如：有 2 人桌空出来时、售罄商品重新到货时'
      },
      connections: {
        line: '连接你常用的应用。',
        example: '例如：“查看我的 Gmail，把会议加到我的日历，把笔记发到 Slack，再在 Linear 里创建任务”'
      }
    },
    style: {
      title: '选择你的风格',
      line: '选择主题和你的 Hermes 插画。',
      action: '打造你的风格'
    },
    theme: {
      eyebrow: '你的 Hermes',
      title: '打造你的风格',
      subtitle: '交给它一个任务。它会了解你的工作方式，并在你离开时继续推进。',
      back: '返回',
      color: '颜色',
      colors: {
        blue: '蓝色',
        violet: '紫色',
        pink: '粉色',
        red: '红色',
        orange: '橙色',
        yellow: '黄色',
        green: '绿色',
        cyan: '青色'
      },
      artwork: {
        title: '让它更美',
        selected: '已选',
        names: {
          ascend: 'Ascend',
          cathedral: 'Cathedral',
          forest: 'Forest',
          angel: 'Angel',
          sword: 'Sword',
          throne: 'Throne',
          lattice: 'Lattice',
          wing: 'Wing',
          karborn: 'Karborn',
          vanilla: 'Vanilla'
        }
      }
    },
    ready: '准备好开始了吗？',
    footnote: '点击导航中的任意位置即可关闭。可在通知中再次找到此页。',
    signUp: '注册',
    lookAround: '先看看',
    start: '开始工作'
  },
  tray: {
    signUp: {
      title: '准备好开始了吗？',
      description: '你自己的 Hermes，大约一分钟即可设置好。',
      action: '注册并开始'
    },
    meet: {
      title: '认识 Hermes',
      description: '看看你的智能体能做什么。',
      action: '打开'
    },
    checkIn: {
      title: 'Hermes 用得怎么样？',
      description: '继续用顺手的，或者试试新东西。',
      action: '打开'
    }
  },
  landing: {
    eyebrowPortal: 'Hermes Portal',
    title: '欢迎使用 Hermes',
    signUp: '注册并开始',
    placeholderIdeas: '给 Hermes 布置任务',
    placeholderRetired: '给你的智能体布置任务',
    back: '欢迎回来。',
    subtitleRetired: '你想让智能体做些什么？',
    awayTitle: '很高兴再次见到你。',
    awayLine: '你的聊天和资料库随时都在这里。',
  },
  account: {
    title: '创建账户',
    body: '使用 200 多个前沿模型和内置工具。'
  },
  held: {
    you: '你',
    hermes: 'Hermes',
    justNow: '刚刚',
    title: '这个我能做',
    body: '注册后我会立刻开始。你自己的智能体大约一分钟就能准备好。',
    signUp: '注册并开始'
  },
  recovery: {
    eyebrow: '登录 / 恢复',
    title: '我们再试一次登录',
    subtitleHeld: '登录窗口在完成前关闭了。你的请求仍已保存。',
    subtitle: '登录窗口在完成前关闭了。',
    listLabel: '登录进度',
    account: '你的账户',
    accountLine: 'Hermes 与 Nous 共用一个账户',
    unverified: '未验证',
    request: '你的请求',
    saved: '已保存',
    opening: '正在打开 Hermes',
    openingLine: '马上就好',
    waiting: '等待中',
    tryAgain: '重试',
    otherEmail: '使用其他邮箱',
    expired: '邮件链接已过期？',
    requestNew: '重新获取一个。'
  },
  checkIn: {
    eyebrow: '回访 / 问候',
    title: 'Hermes 用得怎么样？',
    subtitle: '继续用顺手的，或者试试新东西。',
    listLabel: '可以试试',
    video: '把视频变成一页',
    videoLine: '保存所学的好方法',
    weekly: '每周给我更新',
    weeklyLine: '让例程替你追踪一个话题',
    tour: '再带我看看',
    tourLine: '重新打开产品介绍',
    try: '试试',
    open: '打开',
    goingWell: '挺好的',
    couldBeBetter: '还可以更好',
    dismiss: '关闭'
  },
  developerView: {
    eyebrow: '推荐 / 检测到代码',
    title: '想要开发者视图吗？',
    body: '看着智能体工作：它使用的终端、文件和差异就在对话旁边。',
    preview: '实时查看工作过程',
    previewLine: '对话旁边的终端、文件和差异',
    turnOn: '打开开发者视图',
    notNow: '暂不',
    settingsNote: '随时可在设置中更改。'
  }
}
const COPY = { en, zh } as Record<BundledLocale, FirstTimeCopy>

export function firstTimeCopy(locale: string): FirstTimeCopy {
  return COPY[isBundledLocale(locale) ? locale : 'en']
}

export function useFirstTimeCopy(): FirstTimeCopy {
  return firstTimeCopy(useI18n().locale)
}
