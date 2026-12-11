import type { ConnectionsCopy } from './connections-copy'
export const zh: ConnectionsCopy = {
  badges: { destructive: '破坏性', off: '已关闭', read: '读取', write: '写入' },
  bulk: {
    someOn: '部分开启',
    turnAllOff: '全部关闭',
    turnAllOn: '全部开启',
    undo: '撤销'
  },
  card: {
    add: '添加',
    connect: '连接',
    connected: '已连接',
    disconnect: '断开连接',
    manage: '管理',
    menu: '更多选项',
    notConnected: '未连接',
    reconnect: '重新连接',
    refreshTools: '刷新工具列表',
    remove: '移除',
    rename: '重命名',
    toolsOff: count => `${count} 个工具已关闭`,
    toolsOn: count => `${count} 个工具已开启`,
    toolsSomeOn: (on, total) => `${total} 个工具中有 ${on} 个已开启`,
    waiting: '等待登录'
  },
  categories: {
    'customers-growth': {
      name: '客户与增长',
      subtitle: '营销、销售和支持。'
    },
    'data-analytics': {
      name: '数据与分析',
      subtitle: '了解你的产品和数据。'
    },
    'design-content': {
      name: '设计与内容',
      subtitle: '创作、设计并发布。'
    },
    engineering: {
      name: '工程',
      subtitle: '构建、托管和监控。'
    },
    money: {
      name: '财务',
      subtitle: '支付、银行和投资。'
    },
    reference: {
      name: '参考',
      subtitle: '无需离开对话即可查阅。'
    },
    'travel-fitness': {
      name: '旅行与健身',
      subtitle: '规划行程、记录训练。'
    },
    'work-productivity': {
      name: '工作与效率',
      subtitle: '文档、项目、会议，以及团队日常使用的应用。'
    }
  },
  disconnect: {
    body: name => `在你重新连接之前，${name} 将无法在对话中使用。`,
    cancel: '取消',
    confirm: '断开连接',
    title: name => `断开 ${name}？`
  },
  errors: {
    connectBody: '请确认已完成登录，然后重试。',
    connectTitle: name => `无法连接 ${name}`,
    dismiss: '关闭',
    loadBody: '无法检查你的应用。之前加载的内容仍会保留。',
    loadTitle: '无法加载连接',
    tryAgain: '重试'
  },
  facetTooltips: {
    destructive: '破坏性：可以删除数据或撤销操作。',
    read: '读取：可以查看你的数据，但不能更改。',
    write: '写入：可以创建和更改数据。'
  },
  filters: {
    activeFilters: count => `${count} 个筛选条件`,
    addMcpServer: '添加 MCP 服务器',
    all: '全部',
    allCategories: '所有类别',
    apply: '显示结果',
    backToConnections: '连接',
    button: '筛选',
    categories: '类别',
    categoryChipLabel: '类别',
    chooseOne: '选择一项',
    clear: '清除全部',
    close: '关闭',
    findCategory: '查找类别',
    noResultsBody: '没有符合这些筛选条件的内容。清除筛选即可查看所有应用。',
    noResultsQuery: query => `没有与“${query}”匹配的内容。请尝试其他搜索，或清除筛选条件。`,
    noResultsTitle: '没有匹配的连接',
    resultCount: count => `${count} 个连接`,
    searchCategory: name => `搜索 ${name}`,
    selectedCount: count => `已选择 ${count} 项`,
    showConnections: count => `显示 ${count} 个连接`,
    status: '状态',
    statusAny: '全部',
    statusChipLabel: '状态',
    statusConnected: '已连接',
    statusNotConnected: '未连接',
    title: '筛选'
  },
  page: {
    appsTab: '应用',
    subtitle: 'Hermes 可以为你使用的应用和工具。',
    title: '连接'
  },
  removeAccount: {
    body: name => `${name} 将从此连接中移除。应用会继续通过你的其他账户保持连接。`,
    cancel: '取消',
    confirm: '移除',
    title: '移除此账户？'
  },
  search: { clear: '清除搜索', placeholder: '搜索连接' },
  sections: {
    connected: '已连接',
    other: '其他应用',
    seeAll: count => `查看全部 ${count} 个`,
    suggested: '为你推荐'
  },
  sheet: {
    account: '账户',
    accounts: '账户',
    addAnAccount: '+ 添加账户',
    addAnotherAccount: '+ 添加其他账户',
    availableLocalSubtitle: '关闭后：当前智能体的工具列表里不再出现该服务器；它仍保持安装与配置。',
    availableLocalTitle: '对当前智能体启用',
    availableSubtitle: '关闭后：登录此账号的智能体不再看到该应用的工具；账号与授权保持连接。',
    availableToAgents: '可供所有智能体使用',
    cancelConnection: '取消连接',
    changeAfterConnect: '连接后可以更改这些设置。',
    close: '关闭',
    connected: '已连接',
    connectedOn: date => `连接于 ${date}`,
    disconnectFailed: app => `无法断开 ${app}。请检查连接并 `,
    facetDescriptions: {
      destructive: '永久删除',
      read: '仅查看',
      write: '创建和编辑'
    },
    finishSignIn: '完成登录',
    finishSignInBody: app => `在浏览器中的 ${app} 页面批准访问，然后回到这里。`,
    notConnected: '未连接',
    permissionsTooltip: app =>
      `${app} 决定每个工具是读取、写入还是破坏性。你选择开启哪些。`,
    previewAll: count => `预览全部 ${count} 个`,
    removeAccountBody: app => `智能体将无法再使用此 ${app} 账户。其他账户仍保持连接。`,
    removeAccountTitle: alias => `移除“${alias}”？`,
    removeFailed: alias => `无法移除“${alias}”。请检查连接并 `,
    removedSuccess: alias => `“${alias}”已成功移除`,
    renamePlaceholder: '账户名称',
    reopenSignIn: '重新打开登录页面',
    reviewAll: count => `查看全部 ${count} 个`,
    reviewTools: '查看所有工具',
    signInBody: app => `在浏览器中打开 ${app}。Hermes 永远不会看到你的密码。`,
    signInWith: app => `使用 ${app} 登录`,
    startsOff: '默认关闭',
    startsOn: '默认开启',
    toolPermissions: '工具权限',
    tools: '工具',
    toolsCount: count => `${count} 个工具`,
    waiting: '等待登录',
    waitingFor: app => `正在等待 ${app}…`
  },
  subgroups: {
    'ai-media-presentations': 'AI、媒体与演示',
    'automation-ai-apis': '自动化、AI 与 API',
    'bi-search-warehouses': 'BI、搜索与数据仓库',
    'code-review-ci': '代码审查与 CI',
    communication: '沟通',
    'customer-support': '客户支持',
    'design-whiteboards': '设计与白板',
    'docs-files': '文档与文件',
    'docs-knowledge': '文档与知识',
    'hiring-people': '招聘与人员',
    'hosting-databases': '托管与数据库',
    'marketing-seo': '营销与 SEO',
    'meetings-scheduling': '会议与日程',
    'monitoring-incidents': '监控与事件',
    'outdoors-fitness': '户外与健身',
    'payments-commerce': '支付与商务',
    'product-analytics': '产品分析',
    'projects-tasks': '项目与任务',
    'sales-crm': '销售与 CRM',
    'spend-investing-crypto': '支出、投资与加密货币',
    travel: '旅行',
    'websites-assets': '网站与素材'
  },
  toast: {
    connected: name => `${name} 已连接。`,
    disconnected: name => `${name} 已断开连接。`,
    removed: name => `已移除 ${name}。`,
    renamed: name => `已重命名为 ${name}。`,
    toolsOff: count => `${count} 个工具已关闭。`,
    toolsOn: count => `${count} 个工具已开启。`
  },
  toolFilters: {
    all: '全部',
    apply: '显示结果',
    areas: '领域',
    behavior: '行为',
    clear: '清除全部',
    close: '关闭',
    status: '状态',
    title: '筛选工具',
    uncategorised: '未分类'
  },
  tools: {
    allAreas: '所有领域',
    areaChipLabel: '领域',
    emptyBody: '此应用尚未提供任何工具。',
    emptyTitle: '还没有工具',
    errorBody: '无法读取工具列表。请重试。',
    errorTitle: '无法加载工具',
    filter: '筛选',
    findArea: '查找领域',
    loading: '正在加载工具',
    lockedByOrg: '已被你的组织关闭',
    noResultsBody: '没有符合此搜索或筛选条件的内容。',
    noResultsTitle: '没有匹配的工具',
    off: '已关闭',
    on: '已开启',
    pageSummary: (on, total, app) =>
      `${total} 个工具中有 ${on} 个已开启。更改会应用于每个使用 ${app} 的智能体。`,
    pageTitle: app => `${app} 工具`,
    permissionChipLabel: '权限',
    searchAppTools: app => `搜索 ${app} 工具`,
    searchPlaceholder: '搜索工具',
    showTools: count => `显示 ${count} 个工具`,
    subtitle: name => `选择 ${name} 可以做什么。`,
    summary: (on, total) => `${total} 个中有 ${on} 个已开启`,
    title: '所有工具',
    toolNamePrefix: '工具名称：',
    whatItDoes: '功能',
    whatItDoesHint: '选择一个或多个。“全部”会清除其他选择。'
  }
}
function ruPlural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10
  const mod100 = count % 100

  if (mod10 === 1 && mod100 !== 11) {
    return one
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return few
  }

  return many
}
