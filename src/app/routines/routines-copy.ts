import { isBundledLocale, useI18n } from '@/i18n'
import type { BundledLocale } from '@/i18n/types'

/** The redesigned Routines page's own words (Figma "Routines final rev" 1081:29252). The redesign
 *  renders every one of them, so they hold the redesign terms directly; shared nouns (the page title,
 *  New routine, Pause routine, the missed-run choices) come from the catalog's redesign overlay. */
/** One run, said by its day: today's, yesterday's, a dated one, or (no date known) the last. */
export interface RunDayWords {
  today: (date: string) => string
  yesterday: (date: string) => string
  date: (date: string) => string
  last: string
}

export interface RoutinesCopy {
  groups: { attention: string; scheduled: string; paused: string; finished: string }
  search: string
  status: {
    failed: string
    delivery: string
    overdue: string
    running: string
    on: string
    paused: string
    finished: string
  }
  notRunYet: string
  runningNow: string
  noMatchesDescription: string
  emptyDescription: string
  banner: {
    failed: RunDayWords
    notDelivered: RunDayWords
    failedStreak: (runs: number) => string
    overdue: string
    overdueHint: string
    retryAt: (when: string) => string
    /** A run refused because the routine's agent has no gateway running here. */
    agentNotRunning: (agent: string) => string
    /** Discloses the backend's full error text under the plain sentence. */
    details: string
  }
  actions: {
    runNow: string
    retry: string
    change: string
    view: string
    delete: string
    /** Run now's label while the routine is paused. */
    runRoutine: string
    runNowHint: string
    viewError: string
    undo: string
  }
  sendResultsTo: string
  keptInRuns: string
  scriptRoutine: string
  advanced: string
  model: string
  modelDefault: string
  runLimit: string
  runLimitHint: string
  stopAfter: string
  runsUnit: string
  rememberLastRun: string
  rememberHint: string
  routineId: string
  runs: string
  noRuns: string
  startingRun: string
  runChips: { running: string; failed: string; delivery: string; stopped: string; succeeded: string; missed: string }
  deleteRoutine: string
  agent: string
  name: string
  namePlaceholder: string
  instruction: string
  instructionPlaceholder: string
  frequencies: {
    once: string
    hourly: string
    daily: string
    weekdays: string
    weekly: string
    monthly: string
    custom: string
  }
  at: string
  onDay: string
  customPlaceholder: string
  customHint: string
  customHintDeveloper: string
  everyRunKept: string
  nothingSelected: string
  agentChat: (agent: string) => string
  needsHomeChannel: string
  noChannels: string
  instructionRequired: string
  scheduleRequired: string
  schedule: {
    once: (date: string, time: string) => string
    hourly: string
    hourlyAt: (minute: string) => string
    daily: (time: string) => string
    weekdays: (time: string) => string
    weekly: (day: string, time: string) => string
    monthly: (day: string, time: string) => string
    everyMinutes: (count: number) => string
    everyHours: (count: number) => string
    everyDays: (count: number) => string
    custom: string
  }
  askInChatPrompt: string
  railAttention: (count: number) => string
  frequency: string
  selectFrequency: string
  lastRan: string
  nextRunLabel: string
  notScheduled: string
  missedRunsHint: string
  /** The accessible name of a field's info button, whose tooltip holds its description. */
  aboutField: (label: string) => string
  runColumns: { when: string; duration: string; outcome: string }
  loadingMoreRuns: string
  newestRuns: (count: number) => string
  deleteConfirm: string
  deleteConfirmHint: string
  keepIt: string
  deleted: (name: string) => string
  deleteFailed: (name: string) => string
  undoFailed: (name: string) => string
  createTitle: string
  editTitle: (name: string) => string
  startFrom: string
  blank: string
  blankHint: string
  template: string
  templateHint: string
  searchTemplates: string
  noTemplates: string
  templatesFailed: string
  /** The catalog's own categories; a plugin's category shows as it names it. */
  templateCategories: { daily: string; weekly: string; email: string; general: string }
  fromTemplate: (title: string) => string
  agentLocked: string
  optional: string
  firstRun: (when: string) => string
  runsOnce: (when: string) => string
  createInChat: string
  saveRoutine: string
  agentRoutinesHint: string
  openRoutines: string
}

const plural = (count: number, one: string, other: string) => (count === 1 ? one : other)

const en: RoutinesCopy = {
  groups: { attention: 'Needs attention', scheduled: 'Scheduled', paused: 'Paused', finished: 'Finished' },
  search: 'Search routines',
  status: {
    failed: 'Failed',
    delivery: 'Not delivered',
    overdue: 'Overdue',
    running: 'Running',
    on: 'On',
    paused: 'Paused',
    finished: 'Finished'
  },
  notRunYet: 'Not run yet',
  runningNow: 'Running now',
  noMatchesDescription: 'No routine matches this search.',
  emptyDescription: 'Let an agent do something on its own at the times you choose, and send you the results.',
  banner: {
    failed: {
      today: () => 'Today’s run failed',
      yesterday: () => 'Yesterday’s run failed',
      date: date => `The run on ${date} failed`,
      last: 'The last run failed'
    },
    notDelivered: {
      today: () => 'Today’s run wasn’t delivered',
      yesterday: () => 'Yesterday’s run wasn’t delivered',
      date: date => `The run on ${date} wasn’t delivered`,
      last: 'The last run wasn’t delivered'
    },
    failedStreak: runs => `The last ${runs} runs failed`,
    overdue: 'It hasn’t run since it was due',
    overdueHint: 'Hermes may not be running on this machine.',
    retryAt: when => `It will try again ${when}.`,
    agentNotRunning: agent => `${agent} isn’t running on this machine right now.`,
    details: 'Details'
  },
  actions: {
    runNow: 'Run now',
    retry: 'Retry',
    change: 'Change',
    view: 'View',
    delete: 'Delete',
    runRoutine: 'Run routine',
    runNowHint: 'Run once now. Your schedule stays the same.',
    viewError: 'View error',
    undo: 'Undo'
  },
  sendResultsTo: 'Send results to',
  keptInRuns: 'Kept in Runs only',
  scriptRoutine: 'Runs a script on its own, without the agent.',
  advanced: 'Advanced',
  model: 'Model',
  modelDefault: 'Default model',
  runLimit: 'Run limit',
  runLimitHint: 'Stops the routine for good after this many runs in total, over its whole life — not retries within a single run.',
  stopAfter: 'Stop after',
  runsUnit: 'runs',
  rememberLastRun: 'Remember last run',
  rememberHint: 'Each run sees what the previous run reported. It can continue where it left off.',
  routineId: 'Routine ID',
  runs: 'Run history',
  noRuns: 'No runs yet',
  startingRun: 'Starting a run…',
  runChips: { running: 'Running', failed: 'Failed', delivery: 'Not delivered', stopped: 'Stopped', succeeded: 'Succeeded', missed: 'Missed' },
  deleteRoutine: 'Delete routine',
  agent: 'Agent',
  name: 'Name',
  namePlaceholder: 'Morning brief',
  instruction: 'Instruction',
  instructionPlaceholder: 'What should the agent do each time? For example: summarize my unread email and list anything urgent.',
  frequencies: {
    once: 'Once',
    hourly: 'Every hour',
    daily: 'Every day',
    weekdays: 'Weekdays',
    weekly: 'Every week',
    monthly: 'Every month',
    custom: 'Custom'
  },
  at: 'at',
  onDay: 'on day',
  customPlaceholder: 'every 2 hours',
  customHint: 'Say it in plain words, like “every 2 hours” or “every monday 9am”.',
  customHintDeveloper: 'Plain words like “every 2 hours”, or a cron expression like “0 9 * * 1-5”.',
  everyRunKept: 'Every run is also kept in Runs',
  nothingSelected: 'Nothing selected? Results are still saved in Runs.',
  agentChat: agent => `Chat with ${agent}`,
  needsHomeChannel: 'Set a home channel first',
  noChannels: 'No messaging channel is connected to this agent yet.',
  instructionRequired: 'Tell the agent what to do.',
  scheduleRequired: 'Choose when it runs.',
  schedule: {
    once: (date, time) => `Once, on ${date} at ${time}`,
    hourly: 'Every hour',
    hourlyAt: minute => `Every hour at :${minute}`,
    daily: time => `Every day at ${time}`,
    weekdays: time => `Monday to Friday at ${time}`,
    weekly: (day, time) => `Every ${day} at ${time}`,
    monthly: (day, time) => `Day ${day} of every month at ${time}`,
    everyMinutes: count => `Every ${count} ${plural(count, 'minute', 'minutes')}`,
    everyHours: count => `Every ${count} ${plural(count, 'hour', 'hours')}`,
    everyDays: count => `Every ${count} ${plural(count, 'day', 'days')}`,
    custom: 'On a custom schedule'
  },
  askInChatPrompt: 'Set up a routine that ',
  railAttention: count => `${count} ${plural(count, 'routine needs', 'routines need')} attention`,
  frequency: 'Frequency',
  selectFrequency: 'Select frequency',
  lastRan: 'Last ran',
  nextRunLabel: 'Next run',
  notScheduled: 'Not scheduled',
  missedRunsHint: 'What to do with runs missed while Hermes was not running.',
  aboutField: label => `About ${label}`,
  runColumns: { when: 'When', duration: 'Duration', outcome: 'Outcome' },
  loadingMoreRuns: 'Loading more runs…',
  newestRuns: count => `Showing the newest ${count} runs.`,
  deleteConfirm: 'Delete this routine?',
  deleteConfirmHint: 'Its run history will also be deleted.',
  keepIt: 'Keep it',
  deleted: name => `${name} deleted.`,
  deleteFailed: name => `Couldn’t delete ${name}. It’s paused and still listed.`,
  undoFailed: name => `${name} is back, but couldn’t be resumed. It’s paused.`,
  createTitle: 'Create a new routine',
  editTitle: name => `Edit “${name}”`,
  startFrom: 'Start from',
  blank: 'Blank',
  blankHint: 'Create your own routine',
  template: 'Template',
  templateHint: 'Pick from templates',
  searchTemplates: 'Search templates',
  noTemplates: 'No template matches.',
  templatesFailed: 'Templates couldn’t be loaded.',
  templateCategories: { daily: 'Daily', weekly: 'Weekly', email: 'Email', general: 'General' },
  fromTemplate: title => `From template: ${title}`,
  agentLocked: 'An agent can’t be changed after a routine is created.',
  optional: '(optional)',
  firstRun: when => `First run: ${when}`,
  runsOnce: when => `Runs once: ${when}`,
  createInChat: 'Create in chat',
  saveRoutine: 'Save & update routine',
  agentRoutinesHint: 'Routines are created and changed on the Routines page.',
  openRoutines: 'Open Routines'
}
const zh: RoutinesCopy = {
  groups: { attention: '需要处理', scheduled: '已计划', paused: '已暂停', finished: '已结束' },
  search: '搜索例行任务',
  status: {
    failed: '失败',
    delivery: '未送达',
    overdue: '已逾期',
    running: '运行中',
    on: '已开启',
    paused: '已暂停',
    finished: '已结束'
  },
  notRunYet: '尚未运行',
  runningNow: '正在运行',
  noMatchesDescription: '没有例行任务符合当前搜索或筛选条件。',
  emptyDescription: '让智能体在你选定的时间自动完成工作，并把结果发给你。',
  banner: {
    failed: {
      today: () => '今天的运行失败了',
      yesterday: () => '昨天的运行失败了',
      date: date => `${date} 的运行失败了`,
      last: '上次运行失败了'
    },
    notDelivered: {
      today: () => '今天的运行结果未送达',
      yesterday: () => '昨天的运行结果未送达',
      date: date => `${date} 的运行结果未送达`,
      last: '上次运行的结果未送达'
    },
    failedStreak: runs => `最近 ${runs} 次运行都失败了`,
    overdue: '到点后一直没有运行',
    overdueHint: '这台机器上的 Hermes 可能没有在运行。',
    retryAt: when => `将于${when}重试。`,
    agentNotRunning: agent => `${agent} 目前未在这台电脑上运行。`,
    details: '详细信息'
  },
  actions: {
    runNow: '立即运行',
    retry: '重试',
    change: '更改',
    view: '查看',
    delete: '删除',
    runRoutine: '运行例行任务',
    runNowHint: '立即运行一次。时间安排保持不变。',
    viewError: '查看错误',
    undo: '撤销'
  },
  sendResultsTo: '结果发送至',
  keptInRuns: '仅保存在运行记录中',
  scriptRoutine: '单独运行一个脚本，不调用智能体。',
  advanced: '高级',
  model: '模型',
  modelDefault: '默认模型',
  runLimit: '运行次数上限',
  runLimitHint: '达到这个总运行次数后，例行任务将永久停止；它指的是整个生命周期内的运行总数，而不是单次运行内的重试。',
  stopAfter: '运行',
  runsUnit: '次后停止',
  rememberLastRun: '记住上次运行',
  rememberHint: '每次运行都能看到上一次的报告，从上次停下的地方继续。',
  routineId: '例行任务 ID',
  runs: '运行记录',
  noRuns: '还没有运行记录',
  startingRun: '正在开始运行…',
  runChips: { running: '运行中', failed: '失败', delivery: '未送达', stopped: '已停止', succeeded: '成功', missed: '已错过' },
  deleteRoutine: '删除例行任务',
  agent: '智能体',
  name: '名称',
  namePlaceholder: '晨间简报',
  instruction: '指令',
  instructionPlaceholder: '智能体每次要做什么？例如：总结我的未读邮件，并列出紧急事项。',
  frequencies: {
    once: '仅一次',
    hourly: '每小时',
    daily: '每天',
    weekdays: '工作日',
    weekly: '每周',
    monthly: '每月',
    custom: '自定义'
  },
  at: '时间',
  onDay: '日期',
  customPlaceholder: 'every 2 hours',
  customHint: '用简单的话描述，例如 “every 2 hours” 或 “every monday 9am”。',
  customHintDeveloper: '简单的话，如 “every 2 hours”，或 cron 表达式，如 “0 9 * * 1-5”。',
  everyRunKept: '每次运行也都会保存在运行记录中',
  nothingSelected: '什么都没选？结果仍会保存在运行记录中。',
  agentChat: agent => `与 ${agent} 的对话`,
  needsHomeChannel: '请先设置主频道',
  noChannels: '这个智能体还没有连接任何消息渠道。',
  instructionRequired: '请告诉智能体要做什么。',
  scheduleRequired: '请选择运行时间。',
  schedule: {
    once: (date, time) => `仅一次，${date} ${time}`,
    hourly: '每小时',
    hourlyAt: minute => `每小时第 ${minute} 分`,
    daily: time => `每天 ${time}`,
    weekdays: time => `周一至周五 ${time}`,
    weekly: (day, time) => `每${day} ${time}`,
    monthly: (day, time) => `每月 ${day} 日 ${time}`,
    everyMinutes: count => `每 ${count} 分钟`,
    everyHours: count => `每 ${count} 小时`,
    everyDays: count => `每 ${count} 天`,
    custom: '自定义计划'
  },
  askInChatPrompt: '帮我设置一个例行任务：',
  railAttention: count => `${count} 个例行任务需要处理`,
  frequency: '频率',
  selectFrequency: '选择频率',
  lastRan: '上次运行',
  nextRunLabel: '下次运行',
  notScheduled: '未安排',
  missedRunsHint: 'Hermes 未运行期间错过的运行如何处理。',
  aboutField: label => `关于“${label}”`,
  runColumns: { when: '时间', duration: '耗时', outcome: '结果' },
  loadingMoreRuns: '正在加载更多运行记录…',
  newestRuns: count => `显示最近 ${count} 次运行。`,
  deleteConfirm: '删除此例行任务？',
  deleteConfirmHint: '它的运行记录也会被删除。',
  keepIt: '保留',
  deleted: name => `已删除 ${name}。`,
  deleteFailed: name => `无法删除 ${name}。它已暂停，仍在列表中。`,
  undoFailed: name => `${name} 已恢复，但无法继续运行。它处于暂停状态。`,
  createTitle: '新建例行任务',
  editTitle: name => `编辑“${name}”`,
  startFrom: '起点',
  blank: '空白',
  blankHint: '自己创建例行任务',
  template: '模板',
  templateHint: '从模板中选择',
  searchTemplates: '搜索模板',
  noTemplates: '没有匹配的模板。',
  templatesFailed: '无法加载模板。',
  templateCategories: { daily: '每天', weekly: '每周', email: '邮件', general: '通用' },
  fromTemplate: title => `来自模板：${title}`,
  agentLocked: '例行任务创建后无法更改智能体。',
  optional: '（可选）',
  firstRun: when => `首次运行：${when}`,
  runsOnce: when => `仅运行一次：${when}`,
  createInChat: '在对话中创建',
  saveRoutine: '保存例行任务',
  agentRoutinesHint: '例行任务在“例行任务”页面创建和修改。',
  openRoutines: '打开例行任务'
}
const RU_PLURAL = (count: number, one: string, few: string, many: string) => {
  const mod10 = count % 10
  const mod100 = count % 100

  if (mod10 === 1 && mod100 !== 11) {
    return one
  }

  return mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? few : many
}
const COPY = { en, zh } as Record<BundledLocale, RoutinesCopy>

export function routinesCopy(locale: string): RoutinesCopy {
  return COPY[isBundledLocale(locale) ? locale : 'en']
}

export function useRoutinesCopy(): RoutinesCopy {
  return routinesCopy(useI18n().locale)
}
