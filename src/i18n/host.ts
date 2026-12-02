/**
 * 宿主壳文案的中英字典（2026-12-02）。
 *
 * 只覆盖**宿主自有 chrome**（左栏入口、设置导航/标题）——镜像区文案走镜像
 * 自己的 i18n（`I18nProvider`），两边不混。键 = 中文原文，调用点在渲染时
 * `t('原文')`；宿主界面原先全硬编码中文（见 `ui-prefs.ts` 头注），这是
 * 第一块可翻译面，后续按页扩展。
 *
 * 语言真相 = `mirach:locale`（ui-prefs）：`setLocalePref` 派发
 * `mirach:locale-changed`（同窗口即时）、storage 事件（跨窗口）。
 * `zh-CN` 之外一律按英文（只有两种语言）。
 */
import { useSyncExternalStore } from 'react'

import { readLocale } from '@/lib/ui-prefs'

const ZH = {
  '设置': '设置',
  '常规': '常规',
  '外观': '外观',
  '个性': '个性',
  '形象': '形象',
  '通知': '通知',
  '网关': '网关',
  '引擎': '引擎',
  '模型': '模型',
  '行为与工具': '行为与工具',
  '记忆与上下文': '记忆与上下文',
  '浏览器控制': '浏览器控制',
  '电脑控制': '电脑控制',
  '技能与工具': '技能与工具',
  '语音': '语音',
  '安全': '安全',
  '密码与登录': '密码与登录',
  '会话管理': '会话管理',
  '键盘快捷键': '键盘快捷键',
  '知识库': '知识库',
  '关于': '关于',
  '版本与更新': '版本与更新',
  'API 密钥': 'API 密钥',
  '自定义端点': '自定义端点',
  '默认模型': '默认模型',
  '数据同步': '数据同步',
  '使用统计': '使用统计',
  '项目管理': '项目管理',
  '归档管理': '归档管理',
  '凭据': '凭据',
  '来源': '来源',
  '基础设置': '基础设置',
  'Agent 控制': 'Agent 控制',
  '安全与数据': '安全与数据',
  '插件集成': '插件集成',
  '暂无插件提供设置页': '暂无插件提供设置页',
  '新建会话': '新建会话',
  '消息平台': '消息平台',
  '产物': '产物',
  '定时任务': '定时任务',
  '输入消息，/ 指令，@ 成员…': '输入消息，/ 指令，@ 成员…',
  '继续输入以排队后续修改': '继续输入以排队后续修改',
  '发送': '发送',
  '停止生成': '停止生成',
  '排队消息': '排队消息',
  '添加附件': '添加附件',
  '消息输入': '消息输入',
  '添加附件失败：': '添加附件失败：',
  '有什么可以帮你的？': '有什么可以帮你的？',
  '说点什么开始吧。': '说点什么开始吧。',
  '置顶': '置顶',
  '会话': '会话',
  '结果': '结果',
  '搜索会话': '搜索会话',
  '使用设备时区': '使用设备时区',
  '条排队': '条排队',
  '当前回合结束后自动发送': '当前回合结束后自动发送',
  '等待发送': '等待发送',
  '移除排队消息': '移除排队消息',
  '立即发送（中断当前回合）': '立即发送（中断当前回合）',
  '退回来修改': '退回来修改',
  '需要审批': '需要审批',
  '工具想执行一次操作。': '工具想执行一次操作。',
  '允许一次': '允许一次',
  '拒绝': '拒绝',
  '扩展请求': '扩展请求',
  '批准': '批准',
  '取消': '取消',
  '知道了': '知道了',
  '语音通话失败': '语音通话失败',
  '第': '第',
  '个': '个',
  '状态': '状态',
  '展开状态': '展开状态',
  'Git 工具': 'Git 工具',
  '更改': '更改',
  '进程': '进程',
  '目标': '目标',
  '会话计划': '会话计划',
  '计划': '计划',
  '终端': '终端',
  '智能体': '智能体',
  '已停止': '已停止',
  '运行出错': '运行出错',
  '会话打开失败': '会话打开失败',
  '正在准备会话（引擎载入中）…': '正在准备会话（引擎载入中）…',
  '模型请求失败，': '模型请求失败，',
  's 后自动重试（第': 's 后自动重试（第',
  ' 次）': ' 次）',
} as const

export type HostKey = keyof typeof ZH

const EN: Record<HostKey, string> = {
  '设置': 'Settings',
  '常规': 'General',
  '外观': 'Appearance',
  '个性': 'Persona',
  '形象': 'Avatar',
  '通知': 'Notifications',
  '网关': 'Gateway',
  '引擎': 'Engine',
  '模型': 'Model',
  '行为与工具': 'Behavior & tools',
  '记忆与上下文': 'Memory & context',
  '浏览器控制': 'Browser control',
  '电脑控制': 'Computer control',
  '技能与工具': 'Skills & tools',
  '语音': 'Voice',
  '安全': 'Security',
  '密码与登录': 'Passwords & sign-in',
  '会话管理': 'Session management',
  '键盘快捷键': 'Keyboard shortcuts',
  '知识库': 'Knowledge base',
  '关于': 'About',
  '版本与更新': 'Version & updates',
  'API 密钥': 'API keys',
  '自定义端点': 'Custom endpoints',
  '默认模型': 'Default model',
  '数据同步': 'Data sync',
  '使用统计': 'Usage',
  '项目管理': 'Projects',
  '归档管理': 'Archives',
  '凭据': 'Credentials',
  '来源': 'Sources',
  '基础设置': 'Basics',
  'Agent 控制': 'Agent control',
  '安全与数据': 'Security & data',
  '插件集成': 'Plugin settings',
  '暂无插件提供设置页': 'No plugin settings pages',
  '新建会话': 'New chat',
  '消息平台': 'Messaging',
  '产物': 'Artifacts',
  '定时任务': 'Scheduled tasks',
  '输入消息，/ 指令，@ 成员…': 'Message, / commands, @ members…',
  '继续输入以排队后续修改': 'Keep typing to queue a follow-up',
  '发送': 'Send',
  '停止生成': 'Stop generating',
  '排队消息': 'Queued messages',
  '添加附件': 'Add attachment',
  '消息输入': 'Message input',
  '添加附件失败：': 'Add attachment failed: ',
  '有什么可以帮你的？': 'What can I help you with?',
  '说点什么开始吧。': 'Say something to get started.',
  '置顶': 'Pinned',
  '会话': 'Chats',
  '结果': 'Results',
  '搜索会话': 'Search chats',
  '使用设备时区': 'Use device timezone',
  '条排队': 'queued',
  '当前回合结束后自动发送': 'Sends automatically after this turn',
  '等待发送': 'Waiting to send',
  '移除排队消息': 'Remove queued message',
  '立即发送（中断当前回合）': 'Send now (interrupts this turn)',
  '退回来修改': 'Send back to edit',
  '需要审批': 'Approval needed',
  '工具想执行一次操作。': 'A tool wants to run once.',
  '允许一次': 'Allow once',
  '拒绝': 'Deny',
  '扩展请求': 'Extension request',
  '批准': 'Approve',
  '取消': 'Cancel',
  '知道了': 'Got it',
  '语音通话失败': 'Voice call failed',
  '第': 'No.',
  '个': 'of',
  '状态': 'Status',
  '展开状态': 'Expand status',
  'Git 工具': 'Git tools',
  '更改': 'Changes',
  '进程': 'Processes',
  '目标': 'Goal',
  '会话计划': 'Session plan',
  '计划': 'Plan',
  '终端': 'Terminals',
  '智能体': 'Agents',
  '已停止': 'Stopped',
  '运行出错': 'Run failed',
  '会话打开失败': 'Could not open session',
  '正在准备会话（引擎载入中）…': 'Preparing session (engine loading)…',
  '模型请求失败，': 'Model request failed; retrying in ',
  's 后自动重试（第': 's (attempt ',
  ' 次）': ')',
}

/** 当前语言下取文案（不在字典里的原文原样返回）。 */
export function hostT(key: string): string {
  const locale = readLocale()
  if (locale === 'zh-CN') return ZH[key as HostKey] ?? key
  return EN[key as HostKey] ?? key
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('mirach:locale-changed', onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener('mirach:locale-changed', onChange)
    window.removeEventListener('storage', onChange)
  }
}

/** 组件用：语言变化即重渲染的 `hostT`。 */
export function useHostT(): (key: string) => string {
  useSyncExternalStore(subscribe, readLocale, readLocale)
  return hostT
}
