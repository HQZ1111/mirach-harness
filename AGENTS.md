# AGENTS.md — mirach-harness 工程须知（新会话必读）

> **【新会话第一站】交接快照：`docs/HANDOFF.md`（当前状态 / 未做清单 / 环境速查）。**
> 本文只写**当前有效**的工程约束；已废弃的路线（flexlayout、mock seam、
> openhuman 设置页移植、CEF 运行时）不再留过程，只在「有意不做」里留结论。

## 技术栈现状

| 层 | 选型 |
|---|---|
| 壳 | **Tauri 3.0.0-alpha.4** + **`tauri-runtime-wry` 3.0.0-alpha.4**（Windows = WebView2） |
| 前端 | React 19.3 + TypeScript 5.9.3 + Vite 7.3.6 |
| 布局 | **dockview-react 8.5.1**（序列化存档键 `mirach.harness.layout.v10`） |
| 状态 | Zustand 5.0.15（UI 真相）+ XState 5.33.2（run 轮次机）+ TanStack Query（非会话缓存） |
| 聊天 | assistant-ui 0.15.22（Thread / Composer / ToolCard / Thinking） |
| 样式 | Tailwind 4.3.3 + tokens.css 令牌层 |
| 引擎 | **pi_agent_rust (rpi-cli) 0.29.0**（path 依赖 `G:\pi-rust-main`，上游 main@6d69712；2026-11-26 自 0.28/301c98c 升级，不再 vendored）+ axum AG-UI HTTP+SSE |

**没有 Python**：hermes 官方的 Python 后端从未复制；源码里 "python" 字样只是
文案/类型引用，node_modules 里几个 .py 是 katex 的构建期脚本。

## 2026-11-22 环境（profile）与 bots 插件边界（当前有效）

### 概念对齐（hermes 事实）

- hermes 的默认环境 = profile `default`，home = `~/.hermes` 根；名册未改名时
  显示产品名 **Hermes**；「本机 / This device」是 connection 标签，不是 bot。
  宿主品牌替换后默认显示 **Mirach**（`bots-store.makeDefaultBot`，旧种子
  「本体」一次性迁移；名字仍是 `default`）。
- 本地 bot = 一个 profile 环境。具名 profile 的 home 在 hermes 是
  `<root>/profiles/<name>`；宿主对偶在 `~/.rpi/agent/profiles/<name>`。
- **bot 行点击 = 导航（openRosterBot），不切 workspace/profile**；只有
  「环境」菜单（`active-profile-bridge`）才显式切环境。新建 bot 聊天把
  `profile` 随 `session.create` 传给引擎（落该 bot 的 home），同样不抢
  当前活动环境。之前把 openSession 做成切环境是错的，已回退。

### 宿主的真实隔离程度（不要夸大）

- **已隔离**：会话目录/列表扫描根（`pi_profiles.rs`；具名 profile 只扫
  `<home>/sessions`），以及 bot 会话创建落点（`pi_bot.rs` 的
  `ensure_profile_dirs`）。切环境会让左侧栏整体换源。
- **未隔离**：auth.json / models.json / settings.json / trust.json / skills /
  extensions / SYSTEM.md 仍是进程级 `RPI_CODING_AGENT_DIR` / `~/.rpi/agent`；
  bot 的模型/人格/工具集是创建时拷贝的 SessionOptions，不是 profile home。
  **不得再写「每个环境只启用自己的配置」**，当前只做到会话面。
- **cron 的 `Job.bot` 只是归档/过滤标签**（`pi_cron.rs` 注释）；执行在
  `~/.rpi/agent/cron/sessions`，用创建时复制的 provider/model/prompt +
  全局 auth/settings。bot 切走/删掉，作业仍会触发，但不是「在该 bot 的
  环境里跑」。hermes 是 per-profile `cron/jobs.json` + profile 路由。

### rpi 上游方案（已完成原型，PR 前必须先提 issue）

- 工作树：`E:\Temp\pi-pr1-latest`（上游 `main@301c98c` 的树，非 git 目录；
  发布走 GitHub API）。**2026-11-23 方案 = `AgentHome` 构造注入，已合并**
  （PR #409，merge commit `301c98c`；树与 PR head `49fa12c` 相同）：
  `config::AgentHome` 一次解析 home，`session::build(home,…)` /
  `prepare_extensions(home,…)` / `build_prepared(home,…)` /
  `ReloadContext.home` 全链传递；provider/resolver、settings/trust、
  resource dirs、`Scope::Global`/`host_leases_for`、native-package 扩展
  读取都用同一值。**没有 `--agent-dir` 旗标、没有 `set_var` pin、没有
  公开 `_at` twins**。CLI 传 `AgentHome::process()`，行为不变。
- 测试：`agent_dir_home.rs` **5 条**（双 home 隔离 + 并发 + 真
  `session::build` 显式 home B 在 `RPI_CODING_AGENT_DIR=A` 下只读 B 的
  skills + 相对 home 立即拒绝 + 同进程两个真 `session::build` 各读自己的
  home/skills）；库 1263 过 / 3 ignored；`RUSTFLAGS=-D warnings cargo check
  -p rpi-cli --all-targets` 过。本地 `native_durable` 2 条 integration 仍是
  fixture 构建失败（`plugin_stub.dll` 未产出），与补丁无关。
- **PR 历史**：issue `https://github.com/bigfish1913/pi-rust/issues/405`
  保持 open；PR #406（`--agent-dir` + env pin）已被作者 closed 未合并，
  理由 = 进程级 pin 无法支持同进程多 profile。作者要求 `SessionHome`
  （一次解析，注入 session services + resource_management/install/prebuilt）。
  PR #409 按该 shape 提交并于 2026-11-24 **approved + merged**
  （merge commit `301c98c`）。Review 的非阻塞项由
  `https://github.com/bigfish1913/pi-rust/pull/414`（branch
  `feat/agent-home-polish`）跟进：
  `AgentHome::from_option` 改为 `Result` 并立即拒绝相对路径
  （`ConfigError::InvalidAgentHome`）；全部 `--agent-dir` 文案改成
  "explicit agent home"；补双 home 同进程 build 测试。
- **宿主事实核对（2026-11-22，重要）**：mirach-harness **不是**
  `rpi-extcore` 架构——`src-tauri/Cargo.toml:32` 以 path 依赖 `rpi-cli`，
  `pi_session.rs:828` 直接调 `rpi_cli::session::build`，`pi_bot.rs` 每个 bot
  成员一个 `BotSession`（同一进程）。宿主当前只隔离会话根
  （`pi_profiles.rs` 给 `Args.session_dir`）；auth/models/settings/trust/
  skills/extensions/native-packages/event log 仍是 `pi_paths::agent_dir()`
  / `RPI_CODING_AGENT_DIR` 进程级。**不得再写「宿主已有 profile 配置隔离」**。
  已在 issue #405 用上述证据回复。
- `rpi-extcore` 评估：crate 0.2.16（repo `pi-rust/rpi-package`）提供
  `Service`/`HostSession`，每个 session 起 `rpi --mode rpc` 子进程；但
  `SessionOptions`/`BackendConfig` **没有 env/agent_dir 字段**，子进程继承
  父环境，per-profile 需要一进程一 profile 或给 extcore 加 per-child env。
  宿主换 extcore = 把进程内 `AgentHarness` 全部改 RPC，属于独立架构迁移，
  不是本 PR 级别。暂走 in-process `AgentHome`。
- 发布方式 = GitHub API（本机 git HTTPS 到 GitHub 被 reset，API 正常；
  凭据在 Windows Credential Manager 的 `git:https://github.com`）。

### bots 插件边界（关闭必须干净）

- **bots 的唯一 UI = hermes-bots 插件**。已删除宿主自造的精简替身：
  `bots-pane.tsx`、`hub/bot-launch.ts`、`bot-group.tsx`、`bot-subpages.tsx`、
  `bots-dialog.tsx`、`bot-stub-store.ts`、`bot-face.tsx`。
- 总门 = `src/plugins/bots-gate.ts`：`pluginActive('hermes-bots')` +
  `$botsRuntimeLoaded`（bundled 注册成功后置 true；**不要用
  `$pluginRecords` 状态**——runtime-loader 的周期 refresh 会误 drop bundled
  记录）。关闭插件时：左栏 Mirach 变纯文本、bots/routines 面板移除、
  底部配置档案切换器隐藏（只剩设置齿轮；侧栏「环境」菜单仍可切 profile，
  核心兜底不锁死）、`canonical-group-driver` 停止、Bot Chat 隐藏过滤关闭、
  连接页入口隐藏。**面板移除不能只靠 bundled 的 `deactivateExtras`**
  （运行时切换在部分加载顺序下拿不到 handle，会留空标签）：`DockviewShell`
  另订阅 `useBotsFeatureDesired()`，false 时直接摘 `bots`/`routines`
  面板——boot 与 live 切换两条路都干净（2026-11-26 用户："bots关了之后是
  整个关吗，机器人页和配置档案栏一起消失"）。
- `botChatPaths` 双锚隐藏仍是**前端显示过滤**：pi 无 hidden 会话面；关闭插件
  后过滤关闭，旧 Bot Chat 行重新显示。
- **2026-11-23 对齐 hermes 新版**：`teammate-waits.tsx` /
  `teammate-wait-locales.ts` / `group-chat-record.ts` 逐字复制。宿主补了
  `composer.top` 贡献槽（`components/assistant-ui/composer-top-slot.tsx`，
  挂在 `composer-wired.tsx` 的 ComposerBar 首行）与
  `useComposerSession`（`hermes-shim/app/composer-session.tsx`，SDK 按上游
  `sdk/areas.ts` 导出）；`bot_delivery.list` 由
  `lib/bot-delivery.ts` 的内存登记表回答（本机直投 + 远端 relay 未收尾
  投递；settle 即删，重启清空）。群聊 durable 记录只走
  `group-chat-record.ts` 的 helper——不要再写内联 durable 映射（旧版会丢
  `sessionOwners`/`holds`/`holdDetection`/`heldMessages`）。
- **2026-11-23 群聊房间输入区**：`group-room-ui.tsx` 与上游逐字一致；显示
  依赖的上游 composer 令牌（`--composer-control-gap` /
  `--composer-surface-pad-x/y` / `--composer-input-min-height` /
  `--conversation-text-base-size/font-size` / `--composer-fill` /
  `--composer-ring-strength`）与 `--chrome-action-hover` 已补进
  `tokens.css` / `hermes-tokens.css`；SDK 的 `composerInputBacking` /
  `composerSurfaceRing` 直接复用镜像 `components/chat/composer-dock`，
  房间输入区圆角 20px 与主输入框一致。**不要再写回旧的近似常量**
  （`rounded-md border bg-background` 会造成框里套小框）。
- **镜像主题层与宿主暗色壳（2026-11-23）**：此前宿主只有 light 调色板，
  镜像主题层跟随 OS（system → dark）会得到黑底黑字 + 描边（用户实报
  "机器人页弹窗都是黑的"），当时临时固定 `light`。**外观页落地后已补
  `tokens.css` 的 `:root:root.dark` 暗色令牌**，boot paint 恢复按存储 mode
  解析（缺省 light），主窗/设置窗根都挂 `ThemeProvider`——不要再把 boot
  写回固定 light，也不要在没有 `.dark` 令牌时让 mirror 跟随 OS。
- **群聊输入区 = 主输入框组件（2026-11-23）**：`RoomComposer` 用宿主
  `ComposerBar` / `ComposerSend` / `ComposerAttachButton`（SDK 导出），
  **不要再写自造 surface**（`room-composer-surface` 已删；用户："是你自己
  又做了一个"）。错误 notice 必须 `wrap-anywhere` + `overflow-hidden`。
- **对话头像系统（2026-11-23）**：设置 →「形象」= 41 张内置头像
  （`public/avatars/user/u01..u41.jpg`，localStorage `mirach:user-avatar`）；
  对话区**每条消息最上面**一行身份区：名字与内容同边（AI 左 / 用户右），
  名字中线与头像中线对齐（`h-[40px]` + `items-center`），**头像在外侧**
  （AI 最左 / 用户最右，40px；机器人页行头像同尺寸）——不要整体水平居中（用户实报"各自还在左右，
  现在跑中间了"），也不要让头像贴内容边（"头像应该在外面"）。用户名 =
  个性「显示名称」（未设 = 你）；AI 名 = bot 显示名（普通会话 = Mirach）。AI
  头像 = bot `image`，无图/普通会话回落 `/brand/logo.png`。默认 Mirach bot
  头像 = `/brand/logo.png`（`makeDefaultBot` + botsStore/插件 bot-meta 各
  一次迁移；迁移标记后用户再改不再覆盖）。群聊轮次状态条必须在输入卡
  **上面**（`RoomComposer` 的 `status` 在 `ComposerBar` 外），不要再塞进
  输入框。
- **删除机器人 = 删 profile home（2026-11-23）**：`host.deleteProfile` /
  `cli.exec profile delete` 都走 `host-rpc.deleteBotProfile`：先 Rust
  `pi_profile_delete` 删 `<agent_dir>/profiles/<name>`（default 拒绝、符号
  链接拒绝、不存在 = `removed:false` 幂等），**成功后才**删 botsStore 与
  `bot-meta-v2` / 选中项 / `bot-ui-meta` 缓存；删除失败原样抛出、注册表不动。
  群聊成员**不跟着删**（hermes `member_roster` 同语义：房间保留成员行），
  但 `canonical-group-driver` 的 `memberUnavailableReason` 会在跑轮前查本地
  名册——已删 profile 直接 `turn.failed` + `reason_code: member_unavailable`，
  绝不再经 `ensure_profile_dirs` 把目录拉起来。
- **设置 →「外观」（2026-11-23，hermes 整页复制）**：`app/settings/
  appearance-settings.tsx` 照 hermes Appearance 页重写（行距/文案/控件
  顺序一致），数据面 = `lib/appearance-prefs.ts`（localStorage
  `mirach:appearance.v1`，跨窗口 storage 同步）：
  - 主题：`ThemeProvider` 已挂到主窗与设置窗根（`main.tsx`），
    `ThemeMode` 明亮/暗色/跟随系统 + 皮肤画廊；宿主壳令牌由
    `themes/context.tsx::applyHostTheme` 从当前皮肤同步（`--brand/--text/
    --surface-base/--stroke/--accent/--ui-*`），换主题会真的改整窗颜色；
    暗色兜底令牌在 `tokens.css` 的 `:root:root.dark`。`normalizeMode`
    缺省 **light**（宿主历史只有浅色）；boot paint 按存储 mode 解析。
    **2026-11-24 修正**：模式切换放大成单独一排（3 个大按钮），画廊
    不再用 `max-h-96` 内层截断、整页滚动完整显示；主题名/描述中文化
    （`THEME_ZH`）。**不再有「默认」主题卡**：`nous` 从设置画廊隐藏，
    点击已选主题写入哨兵 `HOST_THEME_NONE`，`applyHostBase` 清掉
    `applyTheme` 写过的全部根内联变量（`APPLIED_THEME_PROPS`），恢复
    tokens.css 宿主基础外观，再派发 `mirach:appearance-reapply` 让外观偏好
    （字号/字体/主题色/文字色/背景）重新落回。
  - 主题色 + 文字颜色（主题画廊下方）：预设 `#006fff/#f97316/#ef4444/
    #10b981/#94a3b8/#a855f7` + 自定义 color picker +「默认」；已选预设
    再点一次回默认。`applyAccent` 写 `--brand/--h2-color/--logo-text-color/
    --tab-text-active/--fl-accent` 等；`setTextColor` 写 `--text/--foreground/
    --ui-text-primary/--tab-text`，换肤时 `applyHostTheme` 从存档读取用户
    文字色并重新覆盖。**位图 logo 也跟随主题色**：`lib/logo-tint.ts` 把
    #006fff 与目标色的 HSL 差算成 `--logo-hue-rotate`/`--logo-saturate`，
    `.rail-logo-mark` 用 `filter: hue-rotate() saturate()` 旋转蓝底（白脸
    不受影响）；`--logo-word-btn-hover-color` 也改为 `var(--brand)`，不再
    写死 #006fff。
  - 界面缩放：90/100/110/125/150/175，`getCurrentWebview().setZoom`；权限
    `core:webview:allow-set-webview-zoom`（capabilities/default.json）；
    Ctrl/Cmd +/-/0 快捷键在 `AppPrefsBoot` 安装。
  - 聊天文字大小：90–175，`--chat-text-scale`；主 thread 正文、用户气泡、
    AI markdown（`components/markdown-text.tsx` 的 `.aui-md`）和 composer
    都读 `--conversation-text-font-size`。**100% = 15px 绝对值**
    （`--conversation-text-base-size: 15px`；2026-11-24 用户校正"之前是 15"），
    再点已选档位恢复 100%。
  - 聊天字体 / 终端字体：hermes 同款 ComboboxInput（本地
    `app/settings/combobox-input.tsx` 复制，popover z-index 抬到
    `--z-modal+10`，否则被设置浮层盖住点不到）+ 实时预览；聊天字体写
    `--font-family`（`--font-family-default` 为原 HarmonyOS 栈）并同步
    `$chatFontFamily`；终端字体写 `--term-font-family`，`TerminalPane`
    订阅 appearanceStore 热更新已有 xterm。
  - 开场标识：空对话显示 **MIRACH 字标** +「有什么可以帮你的？」；关闭
    整块隐藏。**2026-11-25 用户："开场标识也用启动页的那个组件？"——已换成
    启动页同款 `ParticleText`**（`components/particle-text/`，纯 Canvas 粒子，
    参数见「启动页」节）。容器 `.aui-intro-particle`（`styles/launch.css`）：
    `color: var(--brand)` 提供粒子基色、height `clamp(140px,20vh,220px)`、
    `min-height: 0` 覆盖组件自带的 240px。**不要传
    `color="var(--brand)"`**（canvas fillStyle 不解析 CSS 变量 → 粒子静默变黑，
    实测）。实机：672x220 画布、约 2000 个着色像素、平均色 (0,111,255) =
    `--brand`。旧实现（宿主 `Wordmark` + `.mirach-wordmark` 的 `.fit-text`
    字号缩放 + 逐 span letter-spacing 0.08em）已撤下——那段 2026-11-24 的
    letter-spacing 结论只对旧实现有效（hermes-bots 空对话仍用上游 Wordmark）。
    starter suggestions 气泡整组已删除（用户："总结我们当前对话进度等气泡
    提示组件删除卸载"）。
  - 底部动效：`BottomWave`（`components/bottom-wave.tsx` +
    `styles/appearance.css`）——窗口底部两层弧形渐变波浪，颜色 `--brand`，
    **高度 33.333dvh（软件 1/3）、从底边起**。2026-11-24 用户："不能挡
    文字和各种组件"：组件挂在 `.app-shell` 内、`.app-main` 之下
    （wave z-index 0 / app-main z-index 1），只在栏间空隙和半透明栏面后
    可见，不再 fixed 覆盖消息/会话行/输入框；pointer-events:none，
    `prefers-reduced-motion` 停动画。
  - 聊天背景（2026-11-24 最终口径）：`GlobalBackdrop` 在 #root 后铺**一张**
    图；**每栏容器**通过 `--surface`/`--surface-shell` 的透明度档位透出
    它，基础色仍是主题的 `--surface-base`/`--surface-shell-base`，颜色不变。
    透明度 5/15/30/50/100 → surface 保留 96/90/82/72/55%（shell 再低 8，
    最低 45%）；变量 `--backdrop-surface-keep`/`--backdrop-shell-keep` 只在
    `<img onLoad>` 挂 `data-mirach-backdrop-ready` 后由 CSS 消费，图片读
    失败不会把窗口透成桌面。**每栏只留最外层 `.dv-groupview` 一层色**：
    `[data-slot='aui_thread-list-root']` / `[data-testid='workspace-file-tree-panel']`
    在背景开启时 transparent，否则会在会话列表/文件树里再叠一层"容器"。
    输入区照 hermes `styles.css` 的 composer fill：ComposerBar rest =
    `--composer-fill` **55%** + 12px backdrop blur saturate(1.12)（不再叠
    白色渐变；footer 已 portal 到滚动区外，输入框后面没有消息）；
    footer **通过 portal 移到 viewport 外侧**（`createPortal` 保留
    ThreadViewport context），消息滚动区结束在 footer 上方；viewport 用
    `mask-image` 在最后 64px 渐隐到透明——不画颜色、不裁输入框，也没有
    硬边界。footer 本身全栏宽，里面的 status/composer 用
    `max-w-(--dsh-chat-content-width)` 居中，输入框宽度保持内容列宽
    （用户："输入框的宽度怎么跟着变了"→"输入框很白是不是层级变了"）。
    来源只有两项：
    内置图片横向切换（`BUILTIN_BACKDROPS`）或自定义上传（Tauri dialog →
    存路径 → `fs_read_data_url` data URL，大图不进 localStorage）。
  - 文件浏览器 = 主窗 dockview `files` 面板，跨窗口镜像键
    `mirach:appearance.file-browser.v1`；消息气泡透明度 =
    `--user-bubble-keep`（0 实心 / 100 只剩描边），描边另有
    `bubbleOutline` 开关（关 = `border-transparent`）。
  - **窗口透明已接通**：`tauri.conf.json` `transparent: true` +
    `lib/translucency-host.ts` 在任何主题模块前装 `window.hermesDesktop`
    桥（`translucencySupported/glassSupported = true`、`setTranslucency`）；
    Clear 用 `#root` opacity（0→1，100→0.3）模拟整窗淡出，Glass 用
    `getCurrentWindow().setEffects(Acrylic)` + `--translucency-glass-keep`
    让 surface 半透明；权限 `core:window:allow-set-effects`。
  - 悬停/选中统一：`--hover-wash: #f1f4f8`、`--select-wash: #e3eaf2`
    （暗色 rgba(148,163,184,.12/.18)；2026-11-24 用户"太亮、饱和度太高"
    后降饱和），`--tab-hover-bg` / `--ui-row-*` /
    `--ui-control-*` 全部别名到这两个令牌；`--accent` 固定浅蓝。
  - 首选项默认：界面缩放 100、聊天文字 100（15px 基准）、气泡 0 + 描边开、
    开场标识开、聊天背景关、底部动效关、文件浏览器关；主题 mode 缺省 light。
    **所有可选项都有默认/重置**：已选缩放或聊天字号再点回 100，主题/皮肤
    再点回 `HOST_THEME_NONE`（宿主基础外观，无主题），主题色/文字色再点回
    跟随主题，内置背景再点回第一张，气泡透明度有「默认」按钮。

## 2026-11-23 设置页「数据与统计」全链路对齐（ZCode，当前有效）

用户口径："除了分享管理以外全部复制，不许自己做"。四个子页的现状：

- **数据同步** = ZCode 的远端设备配置同步（SSH / WSL / Docker），不是网关连接。
  设备存 `~/.rpi/agent/data-sync-devices.json`，推送 = 本机 `tar.exe` 打包
  skills/extensions/mcp.json 流到远端 `~/.rpi/agent`。密钥只进 keyring，
  askpass 用临时 `.cmd` + `MIRACH_SSH_SECRET`；**不得回显/落盘**。
- **迁移数据** = Claude Code 导入器（会话 / Skills / MCP / AGENTS.md；commands
  如实不支持），会话经 `JsonlSessionRepo` 写成真 pi JSONL。UI 是 ZCode 六步
  向导（迁移对话框），不是自造表单。
- **项目管理**：全量 ZCode ProjectManagement 语义——未使用检测
  （missing/empty/idle）、建议卡（stats 加载完成才显示，避免闪错数）、
  搜索/过滤/排序、**全选 indeterminate**、置顶 Pin、多 root +N 浮层、
  窄屏三列折行、失败条「重试 + 关闭」、批量移除 toast「撤销」、已移除项目
  分组（软删可恢复；宿主无 purge 命令，不放假彻底删除）。
  **工作区 = 项目**（2026-11-23 补）：启动时 `runtime.refreshThreads` 按
  `pi_sessions_index` 的 distinct cwd 自动补登记项目（`workspace-projects.ts`；
  已有项目根/软删项目根覆盖的 cwd 跳过，不复活用户移除的项目）；「选择文件夹」
  新建会话前先 `ensureProjectForWorkspace`（同根活跃复用 / 回收站恢复 / 新建），
  再 `pi_new_session`，失败则整个请求失败。此前只建会话不落项目注册表，项目页
  恒 0。
- **归档管理**：标题行「全部永久删除 / 永久删除筛选结果」、搜索清空、排序
  「更新时间 / 创建时间」、项目过滤（未归类 / 名 · 已移除 / 已移除项目）、
  组折叠箭头、删除确认、逐条结果「成功 N 项，失败 M 项，跳过 K 项」。
  当前打开会话删除时跳过并计入 skipped（引擎拒绝删活动会话）。
- **用量**：ZCode App Usage 全量；`daily[].models` 是每天各模型 token，
  趋势图 = top 6 模型多折线 + 图例（不是单条总量线）；
  `summary.longestSessionMs` = 单会话首末消息时间戳差的最大值（旧文件无
  时间戳不计，不造 0）。**Coding Plan 不移植**（云端订阅 API，宿主无账户）；
  **分享管理不移植**（用户明确排除，宿主无分享服务）。
- **wire 变更**：`pi_sessions_index.sessions[]` 加 `createdAt`（header.createdAt
  Unix ms，缺失 0）；`pi_usage_snapshot.daily[]` 加 `models`，summary 加
  `longestSessionMs`。改这两处时同步 TS 类型 + 测试夹具。

## 2026-11-24 设置页导航/布局/记忆插件（当前有效）

- **导航真相**（`settings-overlay.tsx` 的 NAV_GROUPS）：通知单页（无提醒/
  声音子页）；模型子项 = API 密钥 / 自定义端点 / 默认模型（**账号已删**）；
  安全与数据 = 安全 / 密码与登录 / 会话管理 / 键盘快捷键 / 知识库（**项目
  顶层项已删**）；**会话管理总项**的四个子项 = 数据同步 / 使用统计 / 项目
  管理 / 归档管理（原「数据与统计」组不复存在）。关于只有版本与更新。
- **布局**：`--dialog-nav-w` = 200px；`.set-nav-head` padding-left 20 对齐组
  标题；`.set-inset-head` 是独立卡片（同 --surface/描边/--radius-panel-lg，
  padding 0 16px），标题与卡内正文同基线；`.set-scroll` 底部不留 20px，
  内容卡（`.set-section` / `.set-persona` / 最后一张 `.set-acct-card`）
  `flex:1 0 auto`，只有一项也撑到左栏岛底边。
- **通知页**：逐字对齐 hermes `notifications-settings.tsx`——启用通知 +
  七类事件 + 完成提示音（选择 + 预览）+ 测试按钮；每行用 `SetPrefRow`
  文字左、`Switch` 右、垂直居中。**不要改回 checkbox/子页**。
- **记忆插件 rpi-optchat**：`rpi install rpi-optchat` 装到
  `~/.rpi/agent/extensions/rpi_optchat.dll`，原生扩展装即启用；引擎工具
  集实测含 `zoom`/`search`。设置页状态读 `pi_pkg_list`，不写死「未安装」。
  `/optchat` 命令只在终端可用；MEMORY.md/USER.md 与 mem0 仍无对偶。
- **rpi settings 审计口径**：`retry.maxAgentDelayMs` 才是引擎退避上限
  （`max_delay_ms` 已删）；`shellPath` / `shellCommandPrefix` 真消费，已接
  「技能与工具 → 终端执行」。TUI 专属键（theme/keybindings/editorPaddingX…）
  与无消费方键（branchSummary/compaction.modelOverrides）**有意不做 UI**。
- **插件集成**：mirach-pkg 目录删除；mirach-connections 只保留
  `bots.roster.grouping`（设置页「连接」删除）；无贡献时整组隐藏。

## 2026-11-25 对话错误面 + 技能本地开关 + 打包（当前有效）

- **`RunResult.outcome = Failed` 必须转 Err**（`src-tauri/src/pi_session.rs`
  的 `run_prompt_on`）：rpi 对 provider 连接失败/重试耗尽是 `Ok(RunResult
  { outcome: Failed })`，AgentEnd 无 error 字段。若直接 `map(|_| ())`，
  agui 只推 RUN_FINISHED，前端看不到任何错误（用户："发了消息 ai 没回复"）。
  现在 Failed → `Err(error.message)` → agui 推 RUN_ERROR。**不要改回
  `result.map(|_| ())`。** 实机失败形状：`http error: http transport error:
  error sending request for url (...)`。
- **分栏/机器人 run 错误卡是浮层**：`session-thread-pane.tsx` 里
  `ErrorState` 用 `absolute inset-x-3 top-3 z-20`，不能放回文档流——会挤压
  对话区（用户："错误提示卡会把内容挤到下面"）。
- **设置 → 技能与工具 = 纯本地开关**：`src/app/settings/skills-tools-settings.tsx`
  消费 `pi_capabilities` / `pi_set_toolset_enabled` / `pi_set_skill_enabled`
  （`harness-capabilities.json`）；工具集 + 技能全部 Switch。旧的
  skillDirs/promptDirs/extensionDirs/defaultTools 文本框已删；
  shellPath/shellCommandPrefix 在「核心连接 → 引擎网络 → 终端执行」。
- **启动页（2026-11-25）**：`LaunchOverlay`（`src/components/launch-overlay.tsx`）
  = hermes `GatewayConnectingOverlay` 宿主对偶，UI 用 ReactBits ParticleText
  逐字复制（`src/components/particle-text/`，纯 Canvas，无依赖）。字标颜色
  **不要传 `color="var(--brand)"`**（canvas fillStyle 不解析 CSS 变量 → 粒子
  静默变黑）；默认 currentColor 读容器 computed color。boot 状态在
  `src/lib/boot-store.ts`，runtime 端点发现带退避重试、SSE onopen 置 ready、
  失败给「重试」；dev 预览 `?connecting=1`。z 层 = `--z-connecting: 200`。
  **品牌接力**：就绪后 FLIP logo/文字到 `.rail-logo-mark` / `.rail-logo-word`
  最终 rect（基座样式必须与左栏同令牌，否则落点跳变），同时
  `data-launch-reveal(-active)` 驱动 `.dv-groupview` 四向落位（方向矢量按
  x 排序分配）、标题栏从顶部落下；`reduced-motion` 全部跳过，就绪即卸载。
- **启动页 logo（2026-11-29）**：logo **首帧常显**（不再等粒子落位才淡入）。
  尺寸**只由 `estimateWordInkPx` 首帧预算定死**，运行中永不改：预算必须复刻
  ParticleText 的宽度 fit（`maxTextWidth = 容器宽 × 0.92`，超过就缩字号）——
  不复刻的话预算 182px、像素量测 159px，粒子落位时"缩一圈"（实机 2026-11-29
  两次报障）。粒子落位后的像素量测只用于 `wordInkHeight`（接力闸门）与
  `logoOffsetY`（中线对齐），**不得再 `setLogoBoxSize`**。
- **首次启动的连接选择（2026-11-29）**：**没有**独立"启动连接页"——自造的
  `startup-connection-gate.tsx` 已删除。hermes 的 flow 是主进程
  `promptFirstRunSetupChoice` 推 `setup-choice` 事件、由安装浮层的 setup-choice
  屏（「连接到现有 Mirach」/「使用本机」）承接。宿主数据面 =
  `src-tauri/src/pi_bootstrap.rs`（`<agent_dir>/bootstrap.json` 记选择，事件
  `mirach:bootstrap-event`）+ `src/lib/bootstrap-host.ts`（`window.hermesDesktop`
  桥）。老数据目录（有 `settings.json` 或非空 `sessions/`）一次性补写
  `{choice:"local", legacy:true}`，不打扰既有用户；设置页「启动与连接」=
  `pi_bootstrap_reset` 写哨兵 `choice:"none"` 再广播 `active:true`
  （**不要改成删文件**——legacy 补写会立刻吞掉重置）。浮层里「本机卡」的
  `starting` 会在新 choice 事件时清掉（宿主可同实例重置，上游不会）。
- **打包命令**：`npx tauri build --config src-tauri/tauri.prod.conf.json
  --config '{"build":{"beforeBuildCommand":"npx vite build"}}'`。
  必须用第二个 `--config` 覆盖 beforeBuildCommand，否则 `npm run build`
  的 `tsc --noEmit` 会撞 hermes-mirror 历史 1315 条基线错误。产物 =
  `src-tauri/target/release/bundle/nsis/Mirach Harness_0.1.0_x64-setup.exe`。
  prod 窗口 1280×600 / shadow true；安装器图标来自 `G:\MIRACH\src-tauri\icons`。

## 2026-11-25 技能市场 = 本地技能目录 + 开场粒子 + 拖动带 30（当前有效）

> **（十七）起主区「技能与工具」页已换成宿主纯本地清单**
> （`LocalCapabilitiesPane`：技能/工具/插件三页签，数据只读 `pi_capabilities`
> 与 `pi_extensions`）；本节
> 的 catalog/Hub shim 现在只服务**机器人编辑框的技能选择器**，不再出现在
> 主区页面。

> **2026-11-25（三）口径修正（用户："我要的是只显示本地仓库的技能"）**：技能与
> 工具页**只列本机已装技能**（`pi_capabilities` 扫 `~/.rpi/agent/skills` +
> 当前工作区 `.rpi/skills`，即 pi 实际装载的那份）。上午接的 139 条
> optional-skills「可安装目录」不再在技能页展示——`getOfficialSkills` 回空、
> `catalog-browser.tsx` 的 `isDiscoverView` 对 skills 恒 false（平铺列表，
> 无 "Discover 技能" 货架）。随包目录（`src-tauri/skills-catalog/`）与
> `pi_skills_search` / `pi_skill_install` **仍服务机器人编辑框的技能选择器**
> （`skills.manage`），只是不在技能页当市场。下面这段是当时（二）的接线记录，
> 数据面（`localActions` / install / uninstall shim）仍有效。

- **「技能与工具」页的技能市场 = 本地技能目录**（用户："技能与工具不是做
  成本地目录吗?"）。此前面板拉的是 hermes 公共远端快照
  （`CATALOG_BASE = nousresearch.github.io/hermes-agent/docs/api/skills.json`，
  行在本宿主**不可安装**）。现在三处接线（全在 shim/mirror 的数据面，
  组件树零改动）：
  - `catalog-data.ts::fetchCatalog('skills')` **直接返回 `[]`**（带注释）——
    skills 行不再发远端请求；插件目录（`kind === 'plugins'`）仍走公共快照。
  - `hermes-shim/hermes.ts::getOfficialSkills` = `pi_skills_search('')`
    （`src-tauri/skills-catalog/` 随包资源：hermes `optional-skills` 22 分类 /
    139 技能；`installed` 读磁盘现值）→ official 行（source 'optional'）。
  - `installSkillFromHub(identifier)` = `pi_skill_install`（`official/<name>`
    剥前缀）；`uninstallSkillFromHub(name)` = `pi_skill_remove`。上游
    `runHubAction` 是「spawn → 轮询 getActionStatus」两步，宿主没有子进程，
    用模块级 `localActions` 登记表接第二步（完成即终态，轮询一次读到；
    未知名字仍如实 `exit_code:null`）。`updateSkillsFromHub` 如实抛错
    （目录随安装包分发，无可更新项）。**实机**：Skills 页 = 139 条 Optional
    行 / 22 分类；点 1password「安装」→ `~/.rpi/agent/skills/1password/SKILL.md`
    落盘（5104B）、行即刻翻成已装（Disable 开关）、页签计数 0→1。
- **开场标识 = 启动页同款 ParticleText**（见「外观」节；旧 Wordmark 撤下）。
- **顶栏拖动带 = 30px**（`dockview-shell.tsx::TOP_BAND_PX`，旧值 85）。
  只有最顶部 30px 是拖窗/双击最大化带（`.app-shell / .app-main /
  .rail-logo-* / .app-titlebar` 面上的空白；button/input/`.dv-tab`/sash
  照旧归原主）；logo 行与页签条的手势不再被拖窗截胡。实机：clientY=45/60
  的 pointerdown 不再被 preventDefault（旧 85 会拦截）。

## 2026-11-25（五）配置绑定：引擎同步 main@301c98c（AgentHome 注入）→ 会话/技能按环境走（当前有效）

用户："会话本身没有成功绑定配置，也就是 bot，新建会话，会话还都是默认的，我切换
bot 等同于整个软件是新的了，会话，技能，插件等等" + "复刻 hermes 的，不自己做"。

- **引擎同步**（`G:\pi-rust-main` = 宿主 `src-tauri/Cargo.toml` 的 path 依赖
  真源）：以本地上游合并树 `E:\Temp\pi-pr1-latest`（= main@301c98c / PR #409
  的 merge tree，树与 PR head 相同）为准 `robocopy /MIR` 覆盖（排除
  `.git`/`target`/`.runtime-tests.tmp`），本地补丁层（14 个文件 + 1 个未跟踪
  测试：`approval_gate` per-session 模式 / `loader` 的 rpi_plan_mode 副本 /
  bash+powershell 描述与注册 / shell prefix 等）用
  `git apply --3way C:\…\rpi-local-patches.patch` 重放——**只有
  `bash_options_for` 一处冲突，取上游版**（上游已带 `home.settings()` +
  `shellCommandPrefix`，本地那段补丁不再需要）。引擎仓库提交：`a99b25b`
  （sync）+ `eb258cf`（replay）。
  - 引擎现在有 **`AgentHome`**（PR #409）：`session::build(home, …)`、
    `provider::resolve(home, …)`、`prepare_extensions(home, …)`、
    `home.settings()/skill_dirs(cwd)/global_dir(sub)/root()`。
  - 同步顺带更新了 rpi 0.27→0.28 区间的上游改动（96 文件）。
  - **2026-11-26 追加本地补丁**：`crates/rpi-cli/src/args.rs` 新增
    `Args.exclude_skills`，`crates/rpi-cli/src/session.rs` 初次 build 与
    `/reload` 后调用 `retain_skills_not_excluded`（技能开关接线）。上游
    同步时与上面的补丁层一起重放。
- **宿主配置绑定（本轮）**：
  - `pi_profiles::home_for_profile(name)`（本体 = `AgentHome::process()`；
    具名 = `<agent>/profiles/<name>`）+ `profile_from_session_path`（路径 =
    环境身份：`profiles/<n>/sessions/…`）。
  - `pi_session::build_harness_impl(home, …)`：provider 解析 / session::build /
    per-bot 扩展白名单目录都按 home；`build_harness_for_profile` 的归属规则 =
    **显式 profile（bot 会话）> 打开既有会话按文件所属环境 > 新建按活动环境**。
    打开跨环境会话会读该环境自己的技能/扩展/SYSTEM.md/settings/auth。
  - **`pi_create_bot_session` 新增 `profile` 参数**——前端 host-rpc 早就传了
    `profile`，Rust 侧此前**丢弃**（bot 会话落错根的实锤）；`create_bot_session`
    / `pi_bot_create_session` / bot 泳道 `ensure_session` 现在都按 bot 的 home 建。
  - `pi_capabilities` / `pi_set_skill_enabled` / `pi_set_toolset_enabled` /
    `pi_read_skill` / `pi_write_skill` / `pi_delete_skill` 全部按**活动环境**
    的 home（技能清单、开关、装删技能；`active_home_for(state)` 从引擎拿活动
    环境）。技能目录集用引擎自己的 `home.skill_dirs(cwd)`（与 session build
    同一份规则，防漂移）。
  - **环境 home 配置克隆**（hermes `profile create --clone-all` 的宿主对偶）：
    `ensure_profile_dirs` 把本体 home 的 auth/models/settings/trust 四件套
    **copy-if-missing** 进具名环境（只补缺、不覆盖）——否则切过去模型解析
    没有凭据（现存 bot 都是隔离前建的）。
  - `pi_cron` 显式 `AgentHome::process()`（cron 仍是进程级：`Job.bot` 只是
    归档/过滤标签，没有可靠 profile 归属）。
- **还没绑定的面（下一步清单）**：`pi_pkg_*`（`rpi install` 原生包安装
  仍落本体 home）；MCP 全局配置（`pi_mcp.rs` 的 `~/.rpi/agent/mcp.json`）
  与 cron 作业存储仍是进程级。~~providers/models/auth IPC、技能安装落点、
  侧栏「网关与配置」聚合~~ **已于（二）轮与（六）轮完成，见下**。

## 2026-11-25（五·二）配置绑定收尾：providers/models/auth + 技能装删 + 扩展列表按环境（f0cdaf2）

- `pi_settings` / `pi_keys` / `pi_login`（discover）/ `pi_image` 的命令全部
  `state: State<Arc<AguiState>>` + `pi_profiles::active_home(&state.engine)?`：
  settings.json / models.json / auth.json 的读写、`pi_auth_status` 的路径
  回显、`persist_default_model`（按**会话所属环境**写默认模型）、图片生成的
  凭据链都按活动环境 home。语音配置（`persist_voice_live_config` /
  `read_settings_document`）保持**本体 home**——语音是进程级能力。
- 技能装/删（`pi_skills_catalog`）按**目标环境**：`skills.manage` 的
  search/install/remove 随请求带 `profile`（host-rpc 透传，bot 编辑框的
  技能选择器给哪个 bot 装就落哪个 bot 的 home）；`installed_root` =
  `home.global_dir("skills")`。缺省（无 profile）= 活动环境。
- `pi_extensions` 列表按活动环境 home（与引擎给该环境会话装载的扩展同源；
  切 bot 后列表 = 该环境自己的 `<home>/extensions`）。

## 2026-11-25（六）跨环境聚合：侧栏「网关与配置」打通（当前有效）

用户："是因为左侧栏的网关与配置没有打通吗？"→ 答复口径 = **完全按 hermes**。
hermes 侧事实：`$showAllProfiles`（默认显示全部配置档案的会话）+
分组子菜单的 `grouping='profile'`（菜单标签「网关与配置」，zh
`gatewayGroups.grouping`）。

- **引擎/宿主扫描聚合**（`pi_session.rs::index_sessions`）：本体环境的既有
  根（settings.sessionDir → 项目根 → 启动 cwd）之外，再扫**每个具名环境**
  的 `<home>/sessions`（`pi_profiles::list_profile_names()`；环境目录读不了
  = Err，不把坏环境当没有）。`ScanRoot`/`RootReport`/`SessionRecord` 增加
  `profile: Option<String>`（根 → 记录继承；`RootKind::Profile` 新变体）。
  **切环境不再让列表整体换源**——一个列表看全部环境（此前"具名环境只扫
  自己"的分支已删）。
- **前端标签链**：`SessionsIndexSession.profile` → `indexRowCustom` →
  `SessionCatalogEntry.profile` / `SessionRowMeta.profile`；`pi_list_sessions`
  基线行按 `profileStore` 当前值打标签（活动环境自己的会话）；
  工作区登记表补行带 `record.profile ?? null`（否则跨工作区行误落「Mirach」组）。
- **分组**：`grouping='gateway'` 从 disabled 转正（`parseGrouping` 接受
  `gateway`）；`session-display.ts::groupEntriesByProfile`——本体组恒第一
  （组头「Mirach」+ 品牌 logo），具名组按 bot 花名册序（组头 = bot 头像
  圆形 + `botDisplayName`），名单外的孤儿环境按名字殿后直示；折叠键
  `gw:<name>`（本体 `gw:`）。渲染 = `GatewayDividerRow`
  （`data-slot="aui_thread-list-profile-divider"`，两条渲染分支都接了）。
- **实机验证**（CDP，2026-11-25）：`pi_sessions_index` 分桶 = 本体 73 /
  微软 13 / remote-bot 10 / 风格和 7，profile 根 3 条全 exists；分组切到
  网关与配置后 4 组头（Mirach + 3 bot，头像圆形）、滚到底部分组 = 二万人 3 /
  风格和 7 / remote-bot 10 行；`localStorage` 持久化 = "gateway"（验后已归
  回 date 默认）。
- **有意不做的**（hermes 有、宿主不做）：`showAllProfiles` 复选框
  （宿主恒聚合 = 恒 ✓ 语义，没有隐藏其它档案的需求时不做假开关）；
  配置档案栏（视觉条）；「新建/导入配置档案」入口（用机器人页管理）。
- **「环境」子菜单语义不变**：选中 = 切引擎活动环境（新建会话落点与资源
  解析），但**不再**造成侧栏换源——列表由聚合面决定。
- **打开跨环境会话 = 按文件环境绑定 + 补种子配置**（2026-11-25 实测修复）：
  `build_harness_for_profile` 的「打开既有会话」路径改走
  `ensure_profile_dirs`（原为只读的 `profile_sessions_dir`）——隔离前建的
  bot home 只有 `sessions/`，纯读面会让打开的会话报
  `模型解析失败: No API key`（实机：点 remote-bot 组里的 Bot Chat 复现）。
  ensure 只做 copy-if-missing（auth/models/settings/trust），不覆盖用户
  在该环境里的修改。

## 2026-11-25（八）对照 hermes 真源（D:\hermes-agent-main）：档案作用域 / 过渡 / 头像 / 开场宽 / 子菜单

> **hermes 真源在 `D:\hermes-agent-main`**（此前只引用镜像注释；桌面端在
> `apps/desktop/src`）。下面每条都按真源校正过。

- **档案作用域 —— 此前理解是反的**：`store/profile.ts:996`
  `$showAllProfiles` **默认 false**；`$profileScope = showAll ? ALL_PROFILES
  : activeGatewayProfile`（:1005）；`selectProfile`（:1012）切档案时
  `$showAllProfiles.set(false)` 且 `requestFreshSession()`——**切 bot = 侧栏
  换源**，聚合视图是 opt-in。宿主对偶：
  - `sidebar-view.ts` 新增 `showAllProfiles`（持久化
    `mirach.harness.sidebar.showAllProfiles.v1`，默认 false）；
  - `useThreadDisplay` / `useThreadVisibleMetas` 按
    `(m.profile ?? null) === activeProfile` 过滤（历史无标签行 = 本体）；
  - Filters 菜单新增「全部配置档案」复选项（`bots.length > 1 ||
    showAllProfiles` 时显示，hermes filter-menu.tsx:424-430 同条件）；
    聚合视图里具名环境的行带 **bot 头像角标**（hermes `showProfileTags`）；
  - runtime `switchProfile` 成功后 `setShowAllProfiles(false)`（hermes
    selectProfile 同语义）。
  **网关与配置分组 / 过滤仍在**，但只在聚合视图里有意义（作用域内单组）。
- **折叠/展开：一档轻量过渡**（用户："默认也加个过渡，默认太生硬了"）：
  `deferred-collapse.ts` 恢复 120ms 延迟提交（无逐行步进）+ 220ms
  「刚展开」标记；CSS `.disclose-row`（160ms 淡入上移）/`--closing`
  （120ms 淡出）；**虚拟化分支和平铺分支共用同一 `recentRowDisclosure`
  映射**（此前虚拟分支不挂类，用户列表 ≥25 行恒虚拟化——这就是"太生硬"
  的实际来源）。实机 trace：收起 @195ms 25 行 + closing 25 → @213ms 0；
  展开 @60ms entering 25。
- **bot 自定义头像在左栏失效（根因）**：插件 `pushLocalAvatars`
  （profile-ops.ts:64）把矢量脸**栅格化成 160×160 PNG** 后经
  `profiles.set_asset` 推成 server 资产；宿主旧实现一律
  `patchMeta({image, custom: true})`——矢量脸被钉成旧栅格（改形状/颜色后
  底栏与消息头像不再跟随），竞态下还会盖掉刚上传的照片。修复：
  - `src/lib/bot-avatar-image.ts::isBackfilledFacePng`（与插件同判据的纯
    函数副本）：160×160 PNG = 人脸回填 ≠ 用户自定义；
  - host-rpc `profiles.set_asset`：回填只写 image、**保留 custom 旗标**、
    且**不覆盖已存在的真照片**；
  - `rail-user-zone` 与机器人页同判定：真照片 → `<img>`；否则渲染
    **实时 BotFace**（`botAppearance` + `avatarColor`）。静态 import
    插件组件不影响"插件可关"（组件照常渲染）。
- **开场标识宽度**（用户："文字没有和输入框宽度对齐"）：`.aui-intro-particle`
  改 `container-type: inline-size`，ParticleText
  `fontSize="min(25cqw, 18rem)"`（视口单位在窄列只画到 ~69% 宽）。实机
  词宽 590/674 ≈ 88%，与输入框同列宽。
- **分组子菜单"点不中"（真实鼠标路径）**：合成 click 测不出——真实鼠标
  从 SubTrigger 斜向移动到下方子菜单项时**途经父面板的其他行**，父面板的
  `onPointerOver` 立即清 openSubmenuId，子菜单在指针到达前消失。修复 =
  `context-menu.tsx` 改为 **220ms 延迟关闭**：到点时若
  `[data-menu-portal]:hover` 命中**子菜单 portal** 则跳过；换悬停到别的
  SubTrigger（openSubmenuId 已变）也跳过。实测：斜向路径下子菜单存活，
  分组四项全部可点可持久化。
- **会话名 = bot 名（修复）**：`session.create` 未给标题时旧实现回落
  `bot?.name`——会把 pi 的 name 永远写成档案名（用户："切换 bot 后会话名
  显示的是 bot 的名字"）。改 **空标题 = 未命名**（hermes 语义：首条消息后
  自动命名）；`host.newChat` 的 `workspaceMode:'bots'` 也不再拿 bot 名当
  页签标题。
- **host.ts「空实现」校正（用户质疑"这对吗？"——对一半）**：多 profile 与
  多网关**早已存在**（bot=具名 home；remote/cloud/ssh=真网关），旧注释
  "这些概念不存在"作废。现在：`warmProfile` = 新 IPC `pi_profile_ensure`
  （补 home 目录 + 种子配置）；`warmAgent(conn, profile)` /
  `retainProfileSocket(route)` 对远端 route 确保连接在场（socket 缓存在
  Rust 连接注册表、按连接而非 profile）；`retainProfile` / `ensureAgent`
  **仍空**——没有进程池引用计数对象可挂，注释写明；
  `dropLeftoverProfilePrefs` = 清本机 bot-meta-v2 / bot-ui-meta 残条。
  mirror `store/profile.ts`：`$profiles` 改为 botsStore 真实投影
  （default + 具名，订阅同步）、`prewarmProfileBackend` 真调
  `pi_profile_ensure`。

## 2026-11-25（七）侧栏体验修复：Bot Chat 洪泛 / 二级菜单 / 折叠动画 / 例程面板

用户："哪里来的这么多的 chat bot，现在会话名字还是有很多 chat bot。左侧栏
的会话选项，鼠标没法进二级窗口。……左侧栏折叠和打开选项的动画组件，就是
慢慢展开的那个，删除改回默认的。……打开机器人页会自动打开一个定时任务的面板。"

- **Bot Chat 洪泛（实锤）**：磁盘上 61 条标题恰为 "Bot Chat" 的会话（本体 31
  / 微软 13 / remote-bot 10 / 风格和 7），只有 2 条有 bots-store 双锚——其余
  是**历史铸造**（旧版本/测试期 mint，双锚簿记缺失）→ 侧栏按路径过滤漏掉，
  全部可见。**锚逻辑本身已对**（实机：同一 roster 行连点两次，Bot Chat 计数
  61→61、锚不变，不再重复 mint）。修复 = 侧栏显示层加**标题判据**
  （`hidden-sessions.ts::isBotModePlumbingTitle`，与 hermes
  `session-sweep.ts` 的 `BOT_MODE_SWEEP_TITLES` + "Group: " 前缀逐字同形）：
  精确 `Bot Chat` / `Agent Inbox` 或 `Group: ` 前缀 → bots 插件启用时隐藏
  （`useThreadDisplay` 的行投影 + `useThreadVisibleMetas` 的 ack 面同判据）。
  实机：侧栏 0 条 Bot Chat / 0 条 Group 行。
- **侧栏选项二级菜单进不去（根因 = React 合成事件冒泡）**：子菜单是独立 DOM
  portal，但 `ContextMenuSubContent` 在 **React 组件树**里是父菜单 Content
  的子节点——鼠标一进子菜单，`pointerover` 沿组件树冒到父面板的处理器，旧
  判据（非 SubTrigger 项即清 openSubmenuId）把子菜单当场卸载（实测：指针
  一过行右缘 4px 即 close）。修复 = `context-menu.tsx` 的父面板
  `onPointerOver`：①事件目标最近的 `[data-menu-portal]` 必须是**本面板**
  （来自子菜单 portal 的事件一律忽略）；②只有真正悬停到
  `[data-context-menu-item]` 才清（p-1.5 内边距/分隔线不算）。实测：悬停
  分组 → 子菜单打开 → 鼠标进入 → 点击「项目」生效。
- **折叠/展开动画删除（用户定稿"改回默认"）→ 随后又加了轻量过渡**：
  `deferred-collapse.ts` 先退化为**同步一行** `setGroupCollapsed`；
  `thread-list.aui.tsx` 的 justExpanded/collapsing/animationOf/桶行数统计与
  `rowCount` 参数先全链路删除；`ui-primitives.css` 的旧 stagger 关键帧与
  `.disclose-row*` 规则删除。**注意：同日晚用户补充"默认也加个过渡，默认
  太生硬了"——当前的最终形态见下一节（八）：单档淡入/淡出 + 120ms 延迟
  提交（无逐行步进）**。历史实测（无过渡阶段）：点「会话」段头 60ms 内行
  25→0，展开 60ms 内 0→25。
  （箭头旋转过渡 `--disclose-dur` 保留——不是"慢慢展开"那块。）
- **例程面板不再抢激活（用户："打开机器人页会自动打开一个定时任务的面板"）**：
  hermes 的 routines 贡献是 **Bot Mode 在屏时的右缘折叠竖标签**
  （plugin.tsx：`defaultCollapsed: true` + 只在 bots pane 可见且 bot chat
  拥有 workspace 时注册）——到达时不抢焦点、不占宽度。宿主 dockview 没有
  折叠竖标签，`addPanel` 默认激活会把面板栏切到「定时任务」。修复 =
  `dockview-shell.tsx` 的 routines `addPanel` 加 **`inactive: true`**（只挂
  后台标签）。实机：打开机器人页后 routines 存在但 group 激活签仍是
  「文件树」。

### 附：群聊与远程/SSE 的会话落点（2026-11-25 审计，回答用户提问）

- **群聊**：房间本身**不是会话**——hermes 的 room 是插件工作区（消息记录
  在 room 状态里），宿主对偶 = `groups_dispatch` 的 rooms（state.db）+
  `group-chat-record.ts` 的 durable 记录。**每个成员 bot 在自己的 profile
  home 里有一条隐藏的管道会话**（`room_plumbing: true`）：
  - hermes 标题 `Group: <roomId> · <thread>`（旧房 `Group: <roomId>`）；
  - 宿主 `canonical-group-driver.ts::sessionTitle` = `Group: <roomId> · <profile>`
    （宿主 resume 是按**标题**全局查 `pi_sessions_index`，必须带成员名防
    两个成员撞标题；hermes 按 profile 天然隔离所以用 thread）。
  成员会话永不进侧栏（hermes = 服务端 hidden 位 + sweep；宿主 = 路径簿记 +
  上面的标题判据）。房间 transcript 的压缩（`group-compress`）按 room
  记录的 stored session id 走 `session.compress`，不依赖标题格式。
- **远程连接 / SSE**：
  - 本地引擎（AG-UI HTTP + SSE，axum localhost）：会话文件落
    `~/.rpi/agent[/profiles/<name>]/sessions`——SSE 只是传输层，记录在本地。
  - **远程 bot**（connectionId ≠ local）：`host.requestProfile(route…)` →
    `pi_gateway_call`（hermes 网关 WS）或 `pi_peer_call`（mirach peer HTTP）
    ——`session.create/list/resume` 全在对端机器执行，**transcript 落在
    远程网关自己的 profile home**；本机只有 roster 缓存与
    `<agent_dir>/bot_relay/{outbox,claimed,replies,receipts}` 的**消息信封**
    （DM/relay 的文本与回执，实机目录已核）。本地 `pi_sessions_index` 永不
    包含远程会话——与 hermes「配置档案、聊天、消息和定时任务归属于各自
    网关」同语义。



- **对话宽度手柄只在窗口最大化时出现/生效**（用户："对话宽度调节组件改成只在
  软件最大化的时候出现生效，平时默认对话宽度最大，不可调节"）：
  - `lib/use-maximized.ts` 新增 `useHtmlMaximized()`——**只读**
    `html[data-maximized]`（MutationObserver 跟随）。写入方唯一 =
    `useMaximized`/WindowControls；消费方不要再加一份 Tauri 监听。
  - `thread.aui.tsx` 手柄渲染条件加 `windowMaximized`；`panes.css` 再兜
    `html:not([data-maximized='true']) .aui-width-handle { display: none }`。
  - 宽度轴默认值改为**最大**：`resolveContentWidth` 无偏好 = 列宽−176
    （旧的 64%/920 阅读宽自适应删除，`width-handle.test.ts` 同步）；
    `panes.css` 里 `--dsh-chat-content-width` 基础分支 = `max(330px,
    列宽−176)`，`html[data-maximized='true']` 才套 `var(--dsh-chat-user-width,
    同最大)`——**普通态 CSS 直接忽略存储偏好**（偏好只在最大化态生效）。
  - 实机（893px 列）：普通态 handles=0、内容宽 = max(330, 893−176)=717；
    最大化 handles=2、内容宽 = 存储偏好（实测 594——旧拖拽值经迁移逻辑
    缩放而来，再拖一次即覆盖）；还原后回最大值。
- **机器人页：头像统一圆形 + 状态点在头像右下角**（用户："机器人页的状态点
  放在头像的右下角，头像统一成圆形"）：
  - `bot-row.tsx::BotRow` 头像块改 `relative`；`BotFace` 行内强制
    `shape="circle"`（存储 shape 仍归编辑对话框）；状态点 = SDK 的 tone 版
    `SessionStatusDot`，`tone = botMood work/think ? 'live' : 'idle'`
    （宿主 SDK 的 dot 不读 storedSessionId——那是上游形状残留），挂
    `absolute -right-0.5 -bottom-0.5` 的底盘（`bg-(--ui-bg-primary)` +
    `ring-(--ui-stroke-tertiary)`，与群聊行可用性角标同款）。
  - 原来名字行首的 `SidebarRowLead + SessionStatusDot` 删除；
    `botCanonicalSessionId` 随之不被使用（已从 row-helpers 导入表移除）。
  - `avatar.tsx::BotFace` 照片分支 borderRadius 22% → **50%**（上传照片/
    品牌 logo 全站圆形，与对话区身份头像一致）；`GroupRow` 房间图/占位图标
    `rounded-md` → `rounded-full`。实机：三行 bot 头像全圆（`border-radius:
    50%`）、点位于头像右下角（dx/dy ≈1px）。
- **左栏底部 = 当前生效环境 bot 的头像 + 名字**（用户："左侧栏底部的用户改成
  当前生效的配置bot配置头像和名字"）：`rail-user-zone.tsx` 重写——
  `useActiveProfile()`（null = 本体）+ `botsStore`（runtime 启动即 load）；
  bot 行在 → `botDisplayName(bot)` + `bot.image || /brand/logo.png`（圆形）；
  行缺失 → 本体回落 Mirach + 品牌 logo。名字单行省略 + title 全名；齿轮不变；
  旧的 "M" 占位（`.rail-user-avatar-mark`）删除。实机：默认态
  「Mirach + /brand/logo.png + 圆形」。**切换态**走同一条 store 订阅
  （profileStore/botsStore 与「环境」菜单同源），未做菜单实机切换。

## 2026-11-27（二十二）v0.1.5：随包技能/插件 + 数据目录 + 软件内更新（当前有效）

用户："打包版的技能插件都是空的，默认到c盘了固定位置了，安装到其他盘怎么办？
能进行软件内更新推送吗？" + "关闭主窗口，设置页也要跟着关闭"。

### 随包技能 / 原生扩展（打包版不再空）

- 资产：`src-tauri/bundled/skills/`（27 个技能，0.57MB）+
  `src-tauri/bundled/rpi-extensions.zip`（27 个原生扩展 DLL，zip 31.9MB /
  解开 77MB）；`tauri.conf.json` 的 `bundle.resources` 加这两项。安装器
  v0.1.5 = **120,339,536 B（114.76 MiB）**。
- 新模块 `pi_bundled.rs`：`seed_home(home)` = copy-if-missing。
  · 技能：目标 home 缺同名目录才复制（用户改过的不覆盖）；
  · 扩展：目标 `extensions/` **一个 DLL 都没有**时才用系统 `tar.exe`
    解 zip 到 `%TEMP%/mirach-bundled-ext-<pid>`，再逐文件补缺（不覆盖
    本地补丁版 rpi_goal / rpi_background_tasks）。已有 DLL = 直接跳过，
    避免每次 `ensure_profile_dirs` 解 32MB。
  · 资产根：打包 = `resource_dir()/bundled`；开发树回退
    `CARGO_MANIFEST_DIR/bundled`；两处都没有 = 记日志跳过（旧安装包），
    有资产但复制/解包失败 = Err 上传（规矩 12）。
  · 接入：`pi_profiles::ensure_profile_dirs`（本体 + 具名环境都种；技能页/
    插件页/建会话前都会走）+ setup 后台线程主动种本体 home（不阻塞首屏）；
    `SEED_LOCK` 串行化并发种子。
- 实机（干净 `RPI_CODING_AGENT_DIR=G:\MirachHarnessTest\data-test`）：
  启动后 `skills=27`、`dlls=27`；技能页「27 个 · …\data-test\skills」、
  插件页「27 个 · …\data-test\extensions」。
- **`native-packages.json` 没有随包**：扩展页显示「未登记（手动放入）」是
  如实状态（registry 里是各包 hash 元数据，本地补丁 DLL 的 hash 对不上，
  硬塞一份假登记反而错误）。

### 数据目录可配置（默认仍在 C 盘用户目录）

- 事实口径：pi 数据根默认 `~/.rpi/agent`，与安装盘无关（升级/多用户/多安装
  共存的既有语义）。现在可选任意盘覆盖。
- 新模块 `data_dir.rs`：配置 `%APPDATA%\com.mirach.harness\data-dir.json`
  （与 agent home 无关的固定位置，保证"改回默认"永远读得到）。`main()` 在
  Tauri/引擎初始化之前 `apply_early()` 设置 `RPI_CODING_AGENT_DIR`；显式
  环境变量优先（界面标注"环境变量生效中，应用内设置被忽略"）。坏 JSON /
  相对路径 = MessageBox 明示路径+原因后退出，**不静默落回默认**。
- IPC：`pi_data_dir_get` / `pi_data_dir_set(agentDir|null)` /
  `pi_data_dir_reveal`（explorer）。UI = 设置 →「版本与更新 → 数据目录」：
  当前/默认路径、打开目录、更改…（plugin-dialog 选目录）、恢复默认；
  写明**重启生效、不移动现有数据**。
- 实机：写 data-dir.json → 启动 → `data-test2` 自动种出 27 技能 + 27 DLL，
  运行信息三个路径全部指向 data-test2；删除配置即回默认。

### 软件内更新（Tauri updater + GitHub Releases）

- 依赖：`tauri-plugin-updater` / `tauri-plugin-process` 3.0.0-alpha.3
  （crate 与 npm；JS 包若 npm 装不上可 `npm pack` 解到 node_modules，
  package.json 已钉 3.0.0-alpha.3）。
- `tauri.conf.json`：`bundle.createUpdaterArtifacts: true`；
  `plugins.updater.endpoints =
  ["https://github.com/HQZ1111/mirach-harness/releases/latest/download/latest.json"]`；
  `pubkey` = minisign 公钥。签名私钥在
  `%USERPROFILE%\.tauri\mirach-updater.key`（**无密码、不进仓库**；丢了
  以后就不能再签更新包）。构建时设
  `TAURI_SIGNING_PRIVATE_KEY=<key路径>`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""`
  → 产出 `Mirach Harness_<ver>_x64-setup.exe.sig`。
- 发布三件套（缺 latest.json = 客户端报 "Could not fetch a valid release
  JSON from the remote"，已实测错误可见）：setup.exe + .exe.sig +
  `latest.json`（`platforms.windows-x86_64.signature` = .sig 文件内容，
  `url` = release 资产 URL；GitHub 会把资产名空格换成点）。
- 前端：`lib/app-updater.ts`（check/install/auto-check 偏好
  `mirach:update.auto-check.v1`，默认关）；`app/settings/updates-settings.tsx`
  整页（检查/立即更新/自动检查开关/更新渠道/运行信息/数据目录）；
  `components/update-boot-check.tsx` 启动只检查+系统通知，**不自动安装**。
- **0.1.4 及更早没有更新器**：用户必须先手动安装 0.1.5 一次，之后才能
  应用内更新（页面已写明）。
- 历史：旧「版本与更新」是 hermes about 的静态占位（"本地构建"+禁用按钮
  + hermes 文案），2026-11-27 整块删除重做。

### 关闭主窗 = 设置窗一并关闭

- `wire_window` 的 `CloseAction::HideToTray` 分支：先
  `get_webview_window("settings").hide()` + `force_hide`（透明窗 tao hide
  不生效的 Win32 兜底），再隐藏主窗。实机：主窗 WM_CLOSE → 进程存活（托盘）
  + UIA 无任何可见窗口。

### 顶部拖拽带（30px）判定

- 旧实现 pointerdown 立即 `startDragging`：系统拖拽模态循环会吞掉快速
  双击的第二击（用户："点快了点不住"）。现在：
  · pointerdown 只登记 `{x,y,pointerId}`；pointermove 位移 ≥3px 才
    `startDragging`（拖动几乎无感延迟，单击/双击保持原生 click 语义）。
  · 双击 = **自记判定**（450ms / 6px），不依赖 `PointerEvent.detail`
    （WebView2 快速双击时实测 detail 常为 1）。
  · pointerup/pointercancel 清 pending；监听全 capture。
- 实机：顶带按下拖动 → 窗口 dx=100 dy=20 跟随；快速双击 → 最大化。

### 外观：内置背景折叠

- 聊天背景 →「内置图片」由横向 `overflow-x-auto`（11 张永远看不全）改为
  **折叠行**（默认收起，行内显示当前图 + 张数）；展开后
  `grid-template-columns: repeat(auto-fill, minmax(112px, 1fr))` 换行网格，
  页面自然滚动完整显示。

### 其它

- **错误 toast 是浮层**（用户 2026-11-27："错误卡还出现在上方把内容挤下面"）：
  `ToastHost` 的 `AnimatedToastStack` 从默认 `static`（叠在 app 根文档流里，
  toast 一出现把整个壳往下推）改为 **`fixed`**（portal 到 body、右下角、
  `z-[90]`）。同时有标题时不再丢弃 `detail`——description = message + 换行 +
  原始错误（opacity-70），错误 toast `line-clamp-4` + `break-words`。插件侧
  「无法打开 X 的聊天 / 请重试」现在能看到 RPC/模型解析的真实原因。
- `package.json` 的 `@assistant-ui/react-mcp` 从 `^0.1.40`（registry 根本
  没有该版本，`npm install` 必失败）改回 lock 实际值 `^0.1.20`。
- 版本：0.1.5（package.json / package-lock / tauri.conf / Cargo.toml /
  Cargo.lock）。

## 2026-11-27（二十三）v0.1.6：群聊成员不可用 = deferred + 设置标题去卡

- **群聊成员被删除 = `turn.deferred`（对齐 hermes）**：`canonical-group-driver`
  的 `memberUnavailableReason` 命中（profile 已删除）时不再写 `turn.failed`，
  改写 **`turn.deferred` + reason `member_unavailable` + `execution_generation`**
  （同 task 重复 defer 代际递增；从 `groups.log` 取上一条值）。
  - `plan.rs` 的 terminals **排除 `turn.deferred`**（hermes："turn.deferred is
    not terminal: it awaits Retry or Discard"）——plan 会继续给出同一
    (round, member) 的同一 task_id；前端驱动按日志 `pendingDeferredGeneration`
    发现待处理 defer 时**暂停房间**（不重跑、不重复写事件）。
  - `canonicalDriverStatus.pending_actions` 增加 `{kind:'retry', member_id,
    task_id, execution_generation}`，workspace 的 `CanonicalPendingCard` 直接
    渲染「重试」卡（`groups.retry` → `retryCanonicalTask` 优先消费 retryQueue）。
  - Discard（`groups.discard`）把 deferred 写成 `turn.cancelled reason=discarded`
    并踢一次驱动，让 plan 推进。
  - 重启恢复：`startCanonicalGroupDriver` 对 plan 出的 task 查日志里的待处理
    defer，重建内存表（Retry 卡仍可见、不重新开跑）。
  - 宿主仍保留的差异：hermes 的 retry/discard 是 gateway 持久任务；宿主
    retry 仍要求进程内还有任务坐标（重启后由上面的日志重建覆盖
    member_unavailable）。
- **设置页标题去卡片**（用户："把设置页标题的卡片去掉"）：`.set-inset-head`
  撤销 2026-11-24 的卡片化——背景/描边/圆角清掉，保留 48px 高度（拖窗带）、
  左右 16 内距（与下方卡片正文同左基线）和关闭钮。
- 版本：0.1.6。

## 2026-11-28（二十四）v0.1.7：多会话并存（后台继续跑）+ 草稿/队列持久化（当前有效）

用户："切换会话时要不中断对话（像 hermes 那样多标签并存、后台继续跑）……
输入框里的消息和排队消息，切换会话后都没了，关闭重启应用也没了"。

### 根因（旧架构三宗罪）

1. **事件全进公共 "main" 桶**：引擎 POST 把 run 事件路由到固定 thread
   "main"，切走会话后 run 虽在 retired 句柄上继续跑，事件却落公共桶——新
   焦点会话的投影被旧 run 的增量污染（串台/中断/内容丢失的根因）。
2. **切换 = 强制中断**：`switchToThreadPath` 在切换前 `pi_interrupt`
   （"引擎单 handle 决定了切换 = 只能中断"的旧结论）——后台继续跑无从谈起。
3. **单 actor**：全部会话共用一份轮次机投影，切换 = 重水合（把文件里的旧
   状态盖回去，在跑增量反而丢）；排队队列全局单份 + **切换即 clear**；
   composer 草稿纯内存。

### 新架构（三端同键：`main:<piSessionId>`）

- **引擎路由**（agui.rs POST）：解析会话（同步等 pi-create 线程）拿到
  session id → 本 run 全部事件路由 `main:<id>` 专属缓冲（每 thread 独立
  counter/deque，互不串台）；响应带 `{runId, threadId}`。解析失败 =
  HTTP 500 + `{error: 原文}`（前端可见，不再往公共桶推孤儿 RUN_ERROR）。
  压缩 sink 同改 `(thread, event)` 签名（bridge_compaction 捕获会话键）。
- **切会话不打断**：`switchToThreadPath` 撤销 `pi_interrupt`——引擎
  open_session 换 live 槽，旧柄退 retired（run 继续跑，写盘不受影响）。
  用户要停 = 点停止钮（显式手势，hermes/ZCode 同语义）。
- **前端 actor 注册表**（runtime.tsx）：`Map<threadKey, TurnActor>`（上限
  12，驱逐最久未用的非焦点非 streaming——hermes `evictable()` 同语义）。
  焦点切换 = 换焦点 actor：**投影原样保留**（不重水合/不重置），SSE 换订
  焦点流、从焦点 actor 的 lastEventId 续放（切走期间缓冲累积的增量整段
  接上）。冷会话（首次打开）走原 peek/open/水合链 + `SEEK`（新轮次机事
  件：只拨 lastEventId 不改投影——文件水合后跳过缓冲里已落盘的历史）。
  fork / 回到父会话同样落到**目标会话自己的 actor**。
- **启动链顺序修正**：水合 + SEEK 先于 setCurrentThreadId（焦点效果据此
  从正确游标开流，避免先从 0 开流与文件水合竞态）。启动链不再建 ES。
- **切换/丢弃/New Chat 不再 RESET 旧 actor**：旧投影留在注册表，切回即
  恢复。会话删除才 drop actor + 清队列/草稿。

### 草稿 + 排队（per-session + localStorage）

- `composer-draft-store.ts`（新）：`mirach:composer-drafts.v1`，键 =
  sessionThreadKey，上限 50 条按 updatedAt 淘汰，空文本 = 删条目，附件不
  持久化（hermes/ZCode 同款）。composer-wired 接线：**切键首帧跳过 stash**
  （此刻 value 还是旧会话文本，直接写会把 A 的草稿落进 B 的键——只做恢复
  setText 新键草稿），之后 value 变化 400ms 防抖 stash。
- `session-queue-store.ts` 重写：`bySession: Record<key, QueuedMessage[]>`
  + `activeKey`（runtime 随焦点同步）+ localStorage
  `mirach:session-queue.v1`（上限 30 会话 / 每会话 20 条）。**切换不再
  clear**（resetSessionScopedBridges 移除队列清除）；drain 按**焦点会话**
  出队；**边沿无关自动 drain**（hermes shouldAutoDrain：切到某会话时若
  空闲且有排队消息立即续发——否则切走的会话收尾时队列等不到下一个边沿）；
  会话删除 = clearSession + clearComposerDraft。
- 队列面板（thread.aui MessageQueueWired）按焦点键读（useSessionQueueItems）。

### 已知边界（如实标注）

- **重载（F5/HMR）时在途消息**：与旧行为同——文件水合 + SEEK(缓冲头)，
  在途增量等落盘后出现（引擎进程存活，run 本身不丢）。
- **多会话流**（v0.1.7 补）：后台 streaming 会话的 **ES 不断开**——
  `streamsRef` 按键持有 EventSource，焦点流 + 后台流共存（上限 = actor
  注册表容量）；流对账 reconcile：焦点必开 / streaming 保流 / 空闲非焦点
  关流。后台 actor 持续消费事件（投影实时更新 + 队列收尾可触发）。
- **后台审批存活**（v0.1.7 补）：`retire_previous`/`install_live`/
  `open_session`/`discard_session` 撤销 `cancel_all` + `cleanup`——后台
  run 走到审批点**不再被杀**，审批条目留在邮箱里，切回该会话时轮询恢复、
  卡片可答。真正的取消只发生在 retired 驱逐（句柄真正消失时）。
- **retired 句柄上限 12**（v0.1.7 补：4→12，对齐 actor 注册表容量）。
- **后台 drain**（v0.1.7 补）：2s 对账周期内，所有空闲且有排队消息的
  会话逐条续发（hermes background drain 同语义——"drains even when no
  composer is mounted"）。
- **后台会话无 busy 投影**：$hostBusy 只绑焦点 actor——侧栏"谁在跑"的
  per-session 化（hermes $workingSessionIds 对偶）是下一轮。

### 门禁

cargo check 通过 / cargo test 747 过 1 ignored / npm test 1152 过（98 文
件，含重写的 session-queue-store.test）/ 改动文件无新增 tsc 错误。
版本 0.1.7。

## 工具链钉版（升级前必读）

| 包 | 版本 | 为什么 |
|---|---|---|
| typescript | 5.9.3 | 与 hermes 一致；升级前先跑全量 tsc（历史上有假错版本） |
| react / react-dom | 19.3.0 | assistant-ui 0.15.x 的对型基线 |
| vite | 7.3.6 | 配置里有 React Compiler 的 babel pass（见 vite.config.ts），**不要砍** |
| vitest | 4.1.10 | node 环境 + localStorage 替身（无 jsdom） |
| @assistant-ui/tap | 0.9.19（transitive） | **教训**：0.9.18 曾触发 "getSnapshot should be cached" 无限循环（33 个测试文件全炸）。≥0.9.19 已修，保持现状；若复发先查这个版本，可临时钉回 0.9.8 |
| dockview-react / core | 8.5.1 | 序列化形状与约束语义按此版本实测（组 state 不含约束，见下） |
| @tauri-apps/api / cli | 3.0.0-alpha.2 / 3.0.0-alpha.4 | 与 Rust 侧 tauri 3.0.0-alpha.4 配对 |

重装依赖后先跑 `npx tsc --noEmit` + `npm test` 再动别的。

## 门禁（提交前必须全绿）

```
npx tsc --noEmit                 # 注意：本分支 hermes-mirror 仍有历史缺模块错误（见 2026-11-22 节）
npm test                         # 当前 1210 用例 / 107 文件（2026-12-06）
cd src-tauri && cargo test       # 当前 756 过 / 1 ignored（2026-11-30）
cd src-tauri && cargo check      # 0 错误（既有 warning 是上游/未用代码 lint）
```

> **2026-11-22 实测事实**：`npx tsc --noEmit` 并非 0 错——`src/hermes-mirror/**`
> 有约 1318 条历史错误（`@/types/hermes`、`@/lib/session-owner-stamp` 等宿主
> 没有的上游模块）。改到镜像区时只能用「本次改动文件无新增错误」判定，
> 不得再宣称全量 tsc 绿。

`npm test` 配置 = `vitest.config.ts`（node 环境、`@` 别名）+ `vitest.setup.ts`
（localStorage Map 替身——**无条件安装**，见陷阱 11）。

**`include` 是逐目录列举的，不是 `src/**`**（2026-10-31 改）：镜像来的
`hermes-mirror` / `hermes-shim` 用例是上游环境（jsdom + 上游 i18n provider）
的，不能全收；只有 `hermes-mirror/app/cron/{job-state,cron-job-model}.test.ts`
这两个纯逻辑用例被显式列进 include。**`exclude` 不支持否定模式**（`!x` 会被
当字面 glob），所以别试图"先全排除再放回"——实测收集到 0 个文件。新增
mirror 用例要进门禁，就往 include 里加一行具体路径。

**cargo 必须从 `src-tauri/` 目录跑**：`rust-toolchain.toml`（nightly-2026-08-31）
在该目录下，从仓库根跑会用 stable，asupersync 立刻报 `#![feature] may not be used
on the stable release channel`。

**cargo 必须与 cmake 同 PATH**（历史遗留的构建脚本依赖）：
`set "PATH=%USERPROFILE%\miniconda3-mirach\Library\bin;%PATH%"` 后再跑 cargo。

## 待办（按优先级）

### 1. 真模型端到端（唯一硬阻塞）
配凭据后验证：工具真数据形状、图片理解、压缩真触发、用量成本真数字、
thinking 流式、自动命名 LLM 段。凭据入口 = 设置页「提供方凭据」段。

### 2. 设置页用户自己做
hermes 的 `src/app/settings/` 115 个文件**全量在树里**（不是最终形态）。
关键事实：**70/115 的 settings 文件被外部当组件库用**（capabilities 的
toolset/终端/浏览器面板、messaging 的凭据 UI、`sdk/index.ts`、i18n 的
en/zh、boot-failure 的 gateway 浮层）。用户自己做时的切面：**替换"页面壳"
（`settings/index.tsx` 导航结构 + 各 `*-settings.tsx` 顶层页面），
保留被嵌入的原语**（`primitives.tsx`、`helpers.ts`、各 `*-panel.tsx`、
`credential-key-ui.tsx`）。动壳之前先跑一遍"谁 import 我"。

**2026-10-24 已移植的六节**（hermes → harness 设置页，`SectionId` 见
settings-overlay.tsx 的 NAV_GROUPS/IMPLEMENTED_SECTIONS）：通知
（notifications-settings → localStorage 偏好 + `pi_notify_test`）、密码与登录
（vault-settings → **pi_vault.rs** local 源：元数据 JSON + secret 进 OS 凭据
管理器 keyring；来源子页的 bw/op 安装探测走 **pi_login.rs** 的
`pi_vault_sources`（真实 spawn `--version`），解锁/列条目待接线——UI 如实
标注）、键盘快捷键（keybind-settings + store/keybinds → **lib/keybinds.ts**
差分覆盖存储 + **global-keybinds.tsx** 派发器挂 AssistantRuntime 内）、提供方
→ 模型节（providers 凭据目录 + `pi_set_provider_key`/`pi_delete_provider_key`
写 auth.json；**账号 OAuth 登录已接通**（pi_login.rs，见下）；端点「测试」=
`pi_endpoint_validate` 真发 GET {base}/models）、网关 → 核心连接（本地端点/
token 只读展示 + 复制；hermes 的远程/云/SSH 模式深绑它的网关后端，未移植）、
关于 → 版本与更新（应用名/logo 已换 Mirach；引擎版本 `pi_engine_version`
从 vendored Cargo.toml 编译期读）。

**pi_login.rs（2026-10-24）**——pi::auth 的公开 OAuth 面接成 IPC：四家
localhost 回调流（anthropic / openai-codex / google / google-antigravity；
kimi/copilot/gitlab 是设备码流，不列假入口）。`pi_oauth_start` = 生成授权
URL + PKCE verifier + `start_oauth_callback_server` 本机监听 + 开系统浏览器；
回调线程收到 code 后跑 complete 并写 auth.json（verifier 只存内存，重启 =
流程作废）。**回调线程里的 complete 用独立 asupersync current_thread 运行时**
（pi 的 future 不能进 tokio，构造与 PiRuntime 同款）。UI 轮询
`pi_oauth_status`（pending → ok/err，5 分钟超时）。**ProvidersSettings 是受控
组件**（view/onViewChange props）：左栏「模型」子项是唯一导航源，组件内不再
有顶部 tab 行，也没有"无 OAuth 账号就落密钥视图"的回退（回退会藏掉登录
按钮——接通后已删）。

**账户页（2026-10-25，openhuman 移植）**——`src/app/settings/account-settings.tsx`：
照抄 openhuman `AccountPanel.tsx` + `LogoutAndClearActions.tsx` 的结构（卡片
网格 / Field 行 / 会话卡 / 二次确认对话框），文案用它的 zh-CN 原文、
`签名至 OpenHuman` → `签名至 Mirach`。**上游「偏好」卡按用户定稿移除**，
语言与时区搬到「基础设置 → 常规」（`src/lib/ui-prefs.ts`：localStorage
`mirach:locale` / `mirach:timezone`，语言只留中文+English，时区默认
"使用设备时区"）。宿主没有云端订阅：套餐徽章与用量条整块不渲染（不造假
数据），「打开控制台」暂用 openhuman 的
`https://tinyhumans.ai/dashboard?tab=billing`（用户指定，后续替换）。
「退出登录」= 清空 auth.json 全部提供方凭据；「清除应用数据」= 凭据 +
vault 条目（会话/设置/工作区属用户资产，**不清**，对话框文案已按宿主事实
改写）。语言选择的生效范围如实标注：持久化 + 驱动 `<html lang>`/日期格式，
界面文案仍是硬编码中文（i18n 未建，`src/i18n` 只有 .gitkeep）。

### 3. 最后一波接线（**已清零，2026-11-30 复核**）
- checkpoint UI / cost-bridge / read-aloud / regenerate-menu：全部在
  thread.aui.tsx 接线（checkpointBridge、RegenerateMenuWired、朗读按钮、
  cost-bridge）。
- 「通知派发端」**已接线**（此前注释陈旧）：runtime.tsx:559 回合收尾 →
  turnDone/turnError（启动静默窗 markNativeNotifyBaseline 在 :547）、
  approval-cards.tsx → approval、ask-cards.tsx → input、jobs-store.ts →
  backgroundDone。credits/plugin 两类无宿主来源（云端订阅/插件通知面
  不存在），保留键位不造假。
- steer/follow_up 随 pi 0.8.0 可用（未接线）。
> 旧正文（供对照）：checkpoint UI（命令面已通）、cost-meter、read-aloud（speechSynthesis）、
> regenerate-menu。~~message-queue~~ 与「通知派发」同域：通知设置已接线
> （2026-10-24），派发端（会话事件 → OS 通知）待专项；steer/follow_up 随
> pi 0.8.0 可用。

### 4. pi 升级（已完成 2026-10-24：0.5.1 → 0.8.0）
原计划"等真模型端到端基线再升"，用户拍板直接升。要点（下次同步必读）：

- **上游源** = `G:\pi_agent_rust-main`（已镜像 v0.8.0，265MB；旧 0.5.1 树连同
  target 缓存已清）。**vendor 白名单** = 12 项：`benches docs examples
  legacy_pi_mono_code proptest-regressions src themes` + `build.rs Cargo.toml
  CHANGELOG.md LICENSE README.md`（上游 265MB → vendor ~48MB）。
- **同步时必须重打 2 个脱敏补丁**（GitHub push protection 会拦真实值，上游真源
  不动）：`src/auth.rs` 的 Google OAuth client 元数据 → `MIRACH-VENDOR-REDACTED`
  （4 处）；`src/secrets.rs` 测试假密钥 → 占位（2 处）。脚本化替换后 grep 校验
  泄漏为 0。
- **session_index.rs 的 .read(true) 本地补丁已退休**（v0.6.0 上游修复，gh #239）。
- **代码适配只有一处**：`pi::checkpoint::summarize_span` 签名从
  `(span, provider, &api_key, settings)` 变为
  `(span, provider, &StreamOptions, settings, &CompactionPrivacy)`
  （pi_session.rs rewind 路径，写法照抄上游 sdk.rs）。其余消费面
  （`SessionOptions::default()` 结尾写法 / `AgentEvent` / `pi::config` /
  `pi::models` / `pi::provider_metadata`）0.8.0 兼容。
- 0.8.0 的 breaking 清单见上游 CHANGELOG：`SessionOptions` 新增
  `model_scope/max_time/skills_prompt/no_context_files/advisor`（Default 结尾
  写法免疫）、`mount_mcp_server_tools_if_absent` → `refresh_mcp_server_tools`
  （宿主未用）、`restore_secrets_inbound` 返回 `Result`（宿主未用）、MCP
  discover/bootstrap 加 `project_trusted`（宿主未用 `pi::mcp`）。
- vendor 的 Cargo.toml 随上游走（edition 2024、rust-version 1.95、工具链钉
  nightly-2026-08-31 不变）；依赖树大版本跳动（fsqlite 0.4 / gix 0.8x /
  jsonschema 0.58 / ftui 0.9 / ast-grep 0.45）已随 Cargo.lock 更新。

### 5. 谱系树嵌套（**已实现，2026-11-30 复核**）
`pi_get_session_lineage`（branchedFrom = 父会话路径，main.rs:1637）+ 侧栏
`branchDepths`/`branchStem`（├─/└─，thread-list.aui.tsx:367/1360）+ 对话区
「谱系来源 / 回到父会话」条（thread.aui.tsx:401）都在。

### 6. 终端已知限制（**已解决，2026-11-30 复核**）
终端面板以 `renderer: 'always'` 保持挂载（dockview-shell.tsx:1203-1207，
"PTY 不中断（ZCode side pane terminal 的 keepalive 语义）"），切页签只走可见性
（延迟 spawn/补 fit），不再卸载；关闭页签 = 显式关闭（kill 正确）。

### 7. 其余
人工验收 + i18n + L5 移动端。

## 本工程的规矩（违反 = 制造 bug）

1. **照抄 hermes，不要自己做。** 所有手写替身都是 bug 来源；上游测试的环境
   缺陷也只做**最小放宽**并写注释。已知例外：**上游 i18n 缺口**（如会话侧栏
   筛选菜单硬编码英文、`errors` 段 zh 缺键）——走正规 i18n 三件套补齐
   （types.ts 契约 + en 原文 + zh 译文）。
2. **语言只留 en + zh**（用户决定，上游六种）。plugins 的 ja/zhHant bundle 留在
   源文件里但**不再注册**。
3. **`main.tsx` 只保留三支窗口**：主窗、`?win=quick`、`?win=hud`。
4. **中文/emoji 编码**：PowerShell 5.1 读 .ps1 按 ANSI、`Set-Content` 写 ANSI
   ——改文本一律 `[System.IO.File]::ReadAllText/WriteAllText` +
   `New-Object System.Text.UTF8Encoding($false)`。`Copy-Item`/`robocopy` 是字节
   复制，安全。
5. **tsc 输出正斜杠路径**（`src/app/...`），路径处理要兼容两种斜杠。
6. **vite 会死于 `EBUSY … watch '…\Cookies'`**：Edge `--user-data-dir` 一律放
   `%TEMP%`，绝不放进仓库。
7. **`tauri dev` 外壳死掉时 Vite 可能活着占住 1430**：
   `netstat -ano | findstr :1430` 找 PID 杀掉再重启。
   变体：应用跑着时改 `tauri.conf.json`/Rust 触发热重建，watcher 会撞
   `EBUSY … target\debug\deps\*.dll` 直接退出——正常现象，杀干净重开即可。
8. **vite 1430 是 Tauri devUrl**（`src-tauri/tauri.conf.json`），端口改动两边同步。
9. **vite.config 别配 `server.fs.allow` 收窄**：收窄后运行期动态 import 的模块
   全部 403（"outside of Vite serving allow list"），页面表现为部分功能静默失败。
9b. **临时产物不要写进仓库根**（tsc/vitest 输出重定向到 `%TEMP%`）：vite watch
    着仓库根，根目录文件一变就整页 reload。
10. **测试环境**：`vitest.setup.ts` 的 localStorage **无条件装 Map 替身**——
    jsdom 真实 Storage 上 `vi.spyOn` 静默失效（Node 24.18 实测），别改回条件安装；
    部分 hermes 测试隐含英文 OS（Intl 相对时间跟随系统语言），本机（中文 Windows）
    会有措辞差异，遇到先怀疑这个。
11. **禁止兜底（2026-10-01 用户定稿：错误就是错误）**：任何实现不得写
    fail-open / 静默降级 / 默认值替代 / 乐观假装成功——失败必须传播
    （Err / throw）或可见（RUN_ERROR 进缓冲、console.error），调用方自己决定
    怎么处理。新代码过审查时按此条执行。
12. **cargo 并行编译会 OOM**：16GB 机器上 `jobs=4`（`.cargo/config.toml`）仍可能在
    asupersync / fsqlite-core 上炸 `rustc-LLVM ERROR: out of memory` /
    `STATUS_STACK_BUFFER_OVERRUN`。换运行时（如 CEF→wry）这类需要全量重编的
    改动，用 **`cargo build -j 1`** 一次过，别硬扛。

## 窗口外观：Tauri 原生壳（2026-10-25 定稿，10-26 补三条）

**结论先行**：`tauri.conf.json` 的 `decorations: false` + `shadow: true` +
`visible: false`；Rust 侧 `apply_window_chrome`（`wire_window` 里每个顶层
窗口调）做两件事：`DWMWCP_DONOTROUND`（直角）+ `DWMWA_BORDER_COLOR =
COLOR_NONE`（无描边）。窗口 = 直角矩形 + Windows 的 DWM 系统投影，无标题栏。

- **不要动 `NCRENDERING`**：改成 `DWMNCRP_DISABLED` 会让渲染退回经典 GDI
  路径，系统把 `WS_CAPTION | WS_THICKFRAME` 的完整边框画回来（2026-10-24
  实测回归，用户原话"外面怎么套了一个窗口"）。
- **样式位里带 `WS_CAPTION` 是正常态**：tao 的 `to_window_styles()`
  无条件写它，无边框靠它自己的 `WM_NCCALCSIZE` 处理把客户区铺满全窗。
  实测右上角干净、没有 — □ ✕ 按钮。
- **CSS 侧 `--radius-shell = 0`**（tokens.css）：外壳不画圆角。窗口
  `transparent: false`，CSS 若画大弧，弧外会露出白块。
- **栏卡片仍是圆角**（`--radius-pane: 25px` + `--shadow-pane`）：容器的
  悬浮感靠这两者；2026-10-25 曾试过改直角，用户次日要求恢复并加重阴影。

### 三条 2026-10-26 实测修复

**① 顶部 1px 黑线（`top_line` 模块）**：窗口矩形 T+0 那一行横贯全宽都是
`31,31,31`，T+1 起才是壳色；左右下三边没有。这是 tao 给 undecorated 窗口
做 `WM_NCCALCSIZE` 的副作用（`WS_CAPTION` 族样式位在 tao 里无条件写入）。
`DWMWA_BORDER_COLOR = COLOR_NONE` **管不到它**。修法 = 子类化 wndproc，
在 `WM_NCCALCSIZE` 里把 `rgrc[0].top` **上移 1 物理像素**（客户区多吃掉
那一行），最大化态不动（贴屏边不该有偏移）。验证：`CopyFromScreen` 采
T+0 行，修复后应是壳色而非 31,31,31。

**② 启动跳跃（`visible: false`）**：窗口原以 `tauri.conf.json` 的
1280×820 **可见**创建，setup 里再 `set_size` 到存档尺寸 → 用户看到"先闪
小窗再变大"。修法 = 配置里 `visible: false`，setup 中几何定好后
`window.show()`。用户看到的第一帧就是最终几何。

**③ 圆形图标钮图标偏左**：会话行的 `aria-label="会话操作"` 按钮原本是
`size-5` + `p-0`，**没有 flex 居中** → svg 按文本基线对齐，实测左偏
2.81px；且 20px 命中盒偏小（用户"圆的范围有点小，不好点中"）。修法 =
`inline-flex size-6 items-center justify-center`。**判定方法**：CDP 遍历
所有圆形按钮，比对 `svg` 中心与按钮中心的 dx/dy，>0.6px 即未居中。

**④ 图标尺寸归拢（2026-10-26）**：此前 208 处图标写死 `size-2.5/3/3.5/4/5/8`
（5 个档位、跨 80 个文件）。归拢为**四个令牌**（tokens.css）：

| 令牌 | 值 | 用途 |
|---|---|---|
| `--size-icon-xs` | 10px | 行内标记（状态点、列表前小圆点） |
| `--size-icon-sm` | 12px | 紧凑图标（表格/列表行内） |
| `--size-icon-md` | 14px | 默认（工具条/按钮图标，绝大多数） |
| `--size-icon-lg` | 16px | 图标钮里的图标（`--size-icon-glyph`） |

用法 `className="size-[var(--size-icon-md)]"`。**新代码不要写字面值**。
盒子与图标分离：`--size-icon-btn`(28) ← `--size-icon-glyph`(16)，差值就是
命中余量（用户："按钮的到图标给个空白的间隙，可点击的区域不是大了吗"）。
档位：盒 28/32/36 ← 图 16/18/20。

**⑤ 弹窗动效接线（2026-10-26）**：`--beui-ease-*` / `--beui-dur-*` 令牌
早在 tokens.css 里，但只有设置页浮层用了（`.set-overlay`）。用户在
`ui-primitives.css` 补了一套**通用弹窗动效**：`beui-popup-in/out`
（菜单类，缩放 + 位移）与 `beui-dialog-in/out`（对话框，纯缩放），
选择器挂 Radix 的结构属性：

```css
[data-radix-popper-content-wrapper] > [data-state='open'] { animation: beui-popup-in ... }
[data-slot='dialog-content'][data-state='open']          { animation: beui-dialog-in ... }
```

**为什么用 CSS 而不是换成 beui 的 motion Popover**：beui Popover 是 goo
粘性形变（SVG filter + spring），API 与 Radix 的
`ContextMenuPrimitive`/`DropdownMenuPrimitive` 完全不同；`thread-list.aui.tsx`
有 142 处 Radix 用法（assistant-ui 的 ThreadListItemMorePrimitive 深度绑定），
整体替换回归风险远大于收益。CSS 关键帧让所有弹窗一次性获得同一套动效，
**行为零改动**。验证：CDP 打开右键菜单，读
`getComputedStyle(el).animationName` 应为 `beui-popup-in`。

### 为什么不再自绘（这一段的血泪史，别重走）


2026-10-22 ~ 10-25 试过一整套自绘方案，最终全部拆除。**核心教训：
`SetWindowRgn` 能实现跨进程鼠标穿透，但它把边距裁出窗口区域，画在边距里的
CSS 阴影随之消失；而"边距里有阴影"和"边距可穿透"在 WebView2 上互斥**
（阴影必须由 webview 画在窗口内，而画阴影的 webview 会吃掉点击）。

试过并**否决**的路（都在运行中的窗口上逐像素实测过）：

| 尝试 | 结果 |
|---|---|
| CSS `box-shadow` + 40px 透明边距 | 阴影跟随 35px 弧，但边距区是鼠标死区（用户报"鼠标没法穿透"） |
| `WM_NCHITTEST → HTTRANSPARENT` | **只对同线程窗口有效**；边距下面是别的进程，点击仍被本窗吃掉 |
| 给全部子窗装穿透 hook（`install_family`） | 同线程子窗有效，但 WebView2 的 `Chrome_WidgetWin_1` 是**独立进程**（msedgewebview2.exe），装不上 |
| `SetWindowRgn(圆角矩形)` | **跨进程穿透成立**（边距点归属桌面/别的应用），但 CSS 阴影被一起裁掉 |
| 独立 layered 阴影窗（`UpdateLayeredWindow`） | 带 `WS_EX_TRANSPARENT` 时内容不显示（合成器跳过）；去掉它又会吃点击 |
| `DwmExtendFrameIntoClientArea` 归零 / `NCRENDERING` 开关 / blur region 变体 | 都不能让 DWM 投影跟随 CSS 弧 |
| tao vendor 补丁（undecorated 窗出生即无 caption 位） | 治好了"失活后顶部 caption 玻璃带"，但与本轮取舍无关，已一并撤除 |

**验证方法论（仍然有效）**：

- **CDP 截图看不到任何 OS 合成层**（系统按钮/投影/描边/caption 带），这类
  验证只能走 `CopyFromScreen`。
- **桌面壁纸纯黑时系统投影不可见**（采样恒 0 = 没测）。要么垫一个浅色窗口，
  要么看窗口边缘外侧的渐变。
- **失活复现**：caption 带只在窗口失活后出现（如打开设置窗）——验证"没有条"
  必须先开一次设置窗再测。
- `WindowFromPoint` 不按 `HTTRANSPARENT` 语义走，不能当穿透的验证工具；
  真实穿透要用 `SendInput` 点击后看前景窗口。

> **【已废止 · 2026-11-22】** 用户："这个弹窗效果组件就不要了，换成默认的
> 弹窗效果就行"——goo（GooSurface / goo-layer.tsx / `--beui-popover-goo`）
> 已整体删除：`context-menu.tsx` 与 `popover.tsx` 的弹层改为 portal 到 body
> 的 fixed 面板 + tw-animate 默认 `animate-in fade-in-0 zoom-in-95`；
> 下方 2026-10-26 / 11-01 的 goo 设计记录与 goo-layer.test 守卫**仅作历史**，
> 不要再照它实现。现行落位规则见「侧栏按钮打通审计」一节的根因段。
>
> **默认缩放的进场纪律（2026-11-22 修"打开后抖一下"）**：`animate-in` 必须
> 在**测量完成的那一帧**才挂（popover：`open && layout`；菜单：
> `size.width > 0`），且 `transform-origin` 指向锚点边缘
> （side=top → 底缘、bottom → 顶缘，x 随 align）。中心缩放 + 先画后测的组合
> 会在可见第一帧把面板先按旧几何画出来再挪位，观感就是"打开后抖动一下"。

## 弹层动效：只有一个来源（2026-10-26 用户定稿）
用户："能不能归拢成一个，现在输入框的模型选择，右键，左侧栏，三种效果，
所有的弹窗效果归拢成一个"。

**归拢前确实是三套**（各自为政，观感互不相同）：

| 面 | 实现 |
|---|---|
| 模型选择器 | `motion/popover.tsx` 的 goo（SVG 粘性滤镜 + `shape()` 形变） |
| 右键菜单 | `motion/context-menu.tsx` 的 clip-path 从落点摊开（无粘性） |
| 侧栏/会话菜单 | Radix + `ui-primitives.css` 的 opacity/scale 缩放淡入 |

**归拢后**：几何与渲染只有一份 —— **`src/components/motion/goo-layer.tsx`**
（`buildGooGeometry` + `GooSurface`）。所有有锚点的弹层都渲染它：

| 面 | 锚点形态 | 调用点 |
|---|---|---|
| 模型选择器 / 标签总览 | `trigger`（触发钮矩形） | `motion/popover.tsx`（`Popover`/`PopoverContent`） |
| 全局右键菜单 | `point`（右键落点，0×0 锚点） | `layout/app-context-menu.tsx` |
| 侧栏选项（含 3 层子菜单） | `trigger` | `thread-list.aui.tsx` 的 `SidebarViewMenu` |
| 会话行 ⋯ / 右键 | `trigger` / `point`（同一个菜单实例，开时定） | `thread-list.aui.tsx` 的 `ThreadListItem` |
| 文件树行右键 | `point`（左键保留展开/选中） | `panes/workspace-file-tree/WorkspaceFileTreeRowView.tsx` |
| 标签条「+」 | `trigger` | `layout/tab-strip-new.tsx` |

**模态对话框例外**：居中、无锚点，goo 的"从某处长出来"语义不适用，仍是
Radix Dialog + `ui-primitives.css` 的 `beui-dialog-in/out` 关键帧。

**必须知道的五件事**（都是实测坑）：

1. **CSS 不能给菜单挂 animation**。菜单元素由 motion 的 clip-path 动画驱动，
   再叠一层 `@keyframes` 会把形变覆盖成缩放淡入——这正是归拢前"三种效果"的
   成因。`ui-primitives.css` 里已把菜单类选择器删干净，只剩对话框。
2. **`ContextMenuAnchor` 必须 forwardRef**。它夹在 `Tooltip`（asChild 克隆链）
   和 `button` 之间；不转发 ref → Tooltip 拿不到锚点，实测 12 条
   `TooltipTrigger: the child did not attach a ref` 且所有图标钮悬停提示失效。
3. **关闭后必须卸载 portal**。每个菜单带一份 `<svg><filter>`；不卸载时侧栏
   一屏（30 文件树行 + 20 会话行）常驻 **31 个 portal / 31 个
   `feGaussianBlur`**（实测 `portalCount=31`）。`closedAtRest && !open` 时
   `return null`，降到 2（模型选择器的常驻 portal + 当前菜单）。
4. **子菜单是独立 `ContextMenu` 实例**（锚点 = 父菜单里那一行的矩形）。
   外部点击判定要把"任何 `data-menu-portal` 命中祖先 id 链"算内部，否则点进
   子菜单会把父菜单一起关掉（三层结构会整串塌）。
5. **二级悬停菜单必须同层互斥 + 延迟打开**（2026-11-23 用户实报"鼠标从上
   滑到下会出现很多弹窗"）。每个 `ContextMenuSub` 不能各持一份 `open`——
   SubTrigger 的 pointerenter 只开不关，扫过 6 个二级项会叠 6 个 portal。
   现由父菜单记唯一的 `openSubmenuId`：新子菜单打开即替换旧的；指针移到
   父面板的非 SubTrigger 项时清空（`ContextMenuContent` 的 onPointerOver）。
   打开延迟 `SUBMENU_OPEN_DELAY=120ms`，pointerleave 取消，避免纵向滑过
   时一路闪。CDP 实测：6 个二级项逐个 hover，portal 恒 = 2（父 + 当前
   子菜单）；移到普通项 → 1；关菜单 → 0。

**守卫**：`motion/goo-layer.test.ts` 锁住几何两种形态 + "只有一个 goo 滤镜
实现" + "CSS 不再给菜单挂 keyframes" + "四个调用点不再 import Radix
DropdownMenu" + "goo 开关只有令牌一个来源（调用点不许传 `goo`）"。改这套之前
先看它为什么红。

### goo 总开关：令牌，不是调用点（2026-11-01 用户定稿）

用户："调用点没传，直接在令牌中统一开关不行吗"。

**是。** `tokens.css` 的 `--beui-popover-goo`（默认 `0` = 关）→ `ease.ts` 的
`POPOVER_GOO` → `GooSurface` / `Popover` / `ContextMenu` 三处 `goo` 默认值。
**调用点一个都不传**；此前散在 3 个调用点的 `goo={false}` 已全部删除（那是
"有的有脖子有的没有"的成因）。要开回 beui 原设计只改令牌一个数字。

为什么不能"纯 CSS"：开关要控制**渲染结构**（画不画锚点副本 `<div>`、`filter`
里拼不拼 `url(#goo)`），CSS 变量只能改已渲染元素的样式值，删不掉 DOM 节点。

**`goo=false` 的收起终点必须换**（`collapseStartRect`）：`goo=true` 时收起
终点的 clip 是触发钮矩形，靠 `anchorCutout` 挖掉所以看不见；`goo=false` 没有
cutout，若仍收缩到触发钮矩形，面板会变成**盖在按钮上的白色方块**再消失
（用户报的"白块跳闪"）。现在收缩到"面板朝向锚点的那条边"——几何上永远落在
面板内部。方向判定用**间隙最大**的那条边，不能用中心距（align=start 时两者
左边重合，中心距会把最近边判成左边，面板被压成一条竖线）。

**验证方法**（CDP 内联求值）：打开弹层后读
`[data-goo-portal]` 里 goo 体的 `filter` —— 令牌关时应是
`drop-shadow(...)`（**不含** `url(`）、`body.children.length === 1`（没有锚点
副本）。**只查 `role=menu` 存在不算验证**——那只能证明菜单弹出来了。

**两个 CDP 陷阱**（都踩过）：

1. **页面有常驻 goo portal**（模型选择器的），`document.querySelector('[data-goo-portal]')`
   会抓到它而不是刚开的那个——两次采样会得到完全相同的 rect。要按
   "visibility 非 hidden + 面板 `aria-hidden` 非 true + rect 非 0" 挑。
2. **`clipPath` 是相对 goo 层盒子**（goo 体的 `left/top` = `geo.left/top`），
   不是相对触发钮。拿面板相对触发钮的坐标去比会得到假失败。层原点 =
   `portal.getBoundingClientRect().x + parseFloat(body.style.left)`。

## ZCode 三件套移植（2026-11-01）：打开页 / 活动状态面板 / 文件夹位置

用户三连："面板栏的打开页的选项位置和排列用zcode的，对话区的右上角的活动状态面板直接用zcode的，新建任务的时候输入框上加个文件夹的位置选项，也直接用zcode的"，随后纠偏 "是不是全部做的精简版，没有完整，全链路复制？"——第一轮确实做了三处精简（锚签当标签、分区只收 running、chip 进了输入卡），本轮全部按全链路重做。源 = `G:\ZCode-main`（上游真源，只读参照）。

### ① 面板栏生命周期（ZCode 语义，dockview 版）

"zcode打开页是没有标签的，只有一个标签的时候是关闭是会关闭面板栏的"：

- **打开页无标签**：launcher 是栏的空态不是签。CSS `:has` 承担——`.dv-tabs-and-actions-container:has(.dv-open-tab-title) { display:none }`（flexlayout.css）。'open' 锚仍是一个 dockview panel（要它撑栏宽），但只剩它时整条标签条（含总览/加号/箭头）都不画。
- **末签关闭 = 关栏**：handlePanelRemoved 里面板列再无实签 → `setPanelsHidden(true)`，锚不复活。**'open' 自身被关（标签总览 ✕）也走这条**——实锤：早退分支漏记账，组被收走而 panelsHidden 仍是 false，重启 normalize 误报"旗标未隐藏但组不在树里"。
- **重开**：右键「打开面板栏」→ `setPanelsHidden(false)`；组不在场（末签关闭后 dockview 收走）→ **ensurePanelsAnchor 重建**（column-ops）。锚的 addPanel 必须 **min+max 都带**（RAIL_MIN/MAX_WIDTH）——漏 max 的重建组吃到比例摊分宽 766（实测）；重开后 rAF repinRailWidths 钉回目标宽。
- **实签抵达清旗标**：openPagePanel / preview opener 在 addPanel 后若 panelsHidden 仍 true → `setPanelsHidden(false)`（栏的生命周期跟实签走）。
- 旧的「栏宽快照 + 末签重建钉回」（colWidthSnapshotRef / onWillMutateLayout）随锚复活路径一起删除。

### ② 活动状态面板（packages/ui/src/v4/ConversationStatusPanel.tsx 的移植）

文件：`conversation-status-panel.tsx`（组件）+ `conversation-status-panel-model.ts`（模型）。上游结构逐段照抄：三态（auto=容器查询 / panel / mini）、控制行（Ellipsis 显示策略菜单 + Minimize2 收胶囊）、Collapsible 分区 + 每类限高滚动 + separated 上边线 + trailing 随开合切换、mini 胶囊优先级链。容器 = `.assistant-thread-pane` 的 named container `thread`（panes.css）。

- **draft 态不挂**（上游 SessionPane 同款）：activeId === null 直接 null。2026-11-01 实测教训：New Chat 态无会话 → pi_todo_state 报 no active session、gitBridge cwd=null 诚实清空 → 面板整块消失是**正确行为**，不是 bug。
- **数据面**：todo-store / agent-hub-store / jobs-store / git-store → buildStatusPanelModel（上游 buildConversationStatusPanelModel 的宿主适配）。
- **与上游的偏差（都有因）**：
  - 已结束的终端/子代理**就地留在分区**（运行中在前）——上游折进「已结束」目录页，宿主没有目录页；不这样做的话一回合一结束分区整个消失（用户报"没有终端/智能体"的根因）。
  - git 区 = 「更改」行（开审查面板，走 `__dvApi` + openPagePanel）+ 分支行（`fs_git_branches` / `fs_git_checkout` 新 IPC，git 子进程，分支名过白名单）。ZCode 的 GitActionMenu（提交/推送）宿主由审查面板承担，不重复列。
  - 显示策略菜单补全 panel/mini 两项——上游菜单只挂了 auto 一项（键与 handler 都在，上游缺陷），照抄会得到单选项目单。
  - HoverCard → motion Popover `trigger="hover"`（Todo 折叠组预览）；宿主无 HoverCard。
  - 工作流 / 目标 / 会话计划三分区不移植（pi 无这些概念，engine-gaps G3/G4；上游本就是无数据返回 null）。2026-10-16 旧口径的「占位分区 + 标注缺数据」按本轮"直接用zcode的"撤销。
- variant 持久化 = localStorage `mirach:status-panel-variant`。

### ③ 文件夹位置选项（ProjectComposerMenu 的宿主适配）

文件：`panes/hermes-sidebar/workspace-composer-menu.tsx`，挂 composer-wired 的 ComposerBar **上方卡外一行**（用户纠偏："选择文件夹在输入框的上面啊，怎么跑输入框里面了"；上游 v4 的 contextHeader 在 surface 内，宿主按用户口径放卡外）。

- **只在新建任务态显示**：activeId === null（New Chat/启动无会话/删除活动会话），有会话即卸载（empty:hidden 外壳零占位）。
- 菜单（motion ContextMenu，side=top）= 搜索框 + 最近工作区（sessionCatalog entries 的 distinct cwd，最近使用在前，截 8）+「选择文件夹…」（@tauri-apps/plugin-dialog，与文件树窗格同款）。上游的项目实体/远程设备/创建项目对话框宿主没有，不列假入口。
- **选择即建会话**：sessionWorkspaceStore.requestCreate(cwd) → runtime 执行器 pi_new_session。必须首条消息前建——pi 懒创建会话用进程默认 cwd，pendingCwd 不参与。
- 搜索框包 onKeyDown stopPropagation——菜单 typeahead 会截走单字符键（上游 command-input-wrapper 同款手法）。

### 二轮纠偏（2026-11-01 同日）：三处布局

1. **launcher 竖位**（"打开页没有标签了怎么整体往上移了"）：条隐藏后内容顶到了
   卡顶。修 = `.dv-content-container:has([data-slot='open-page'])` 补
   `padding-top: var(--logo-strip-h)`（75 顶带下方，与左栏内容线齐——实测
   launcher 标题顶 108 ≈ 新建会话按钮顶 107）。
   **`:has()` 里不能再嵌 `:has()`**——`:has(> x:has(y))` 是非法选择器，
   整条被静默丢弃（style 标签里有文本但 cssRules 无此规则，实测定位）。
   判据改挂内容上（open-page 在场 = launcher 态；同组非活动面板会卸载，
   实签在场时元素不存在）。
2. **状态面板避顶带**（"高度也应该避开顶栏"）：宿主列头（ChatTabLabel，75）
   做在 thread pane 里，上游 conversation 容器不含头部——wrapper 从
   `top-0` 改 `top-[var(--logo-strip-h)]`（实测 panelTop 100 > bandBottom 85）。
3. **新建任务一排**（"选择文件夹和压缩会话应该在一排，压缩在选择文件夹后面
   不是上面"）：chip 从 composer-wired 内部挪到 thread.aui.tsx 的 viewport
   footer，与 SessionMaintenanceBar（压缩上下文/撤销/重做）同排
   （`aui_composer-side-row`，flex-wrap；维护条根从 w-full 改 min-w-0
   flex-1 让位）。顺序 = [选择文件夹][压缩上下文][撤销][重做]。

### 三轮补充（2026-11-01 同日）：对话区让位 + 模式切换钮

1. **对话区让位**（"活动状态面板在一定宽度的时候不是能把对话区往左挤吗"）：
   ZCode conversationLayout 的 `-translate-x-42`（168px）移植——面板以面板形态
   在场时，对话内容列在容器 ≥1280 整体左移（`@min-[1280px]/thread:
   -translate-x-42` + transition），收胶囊/卸载即回位。载体 =
   `status-panel-store.ts`（override + visible；面板组件写 visible，内容列读；
   宽度条件由 CSS 容器查询承担，React 不翻译容器宽——上游同纪律）。scoped
   分栏无面板不让位。实测 translate -157.5px（根字号 15px）。
   **注意**：TW4 的 translate 工具类走 CSS `translate` 属性，不是
   `transform`——CDP 验证读 `.transform` 会得假"none"。

2. **模式切换钮**（"输入框的加号右边加个zcode的切换模式按钮，计划模式，
   文件内修改，完全访问"）：composer 工具行 "+" 右侧（ZCode
   V4ComposerModeSwitch 同位）。**三态全部映射 pi 原生能力，零自创语义**：
   - 计划模式 = pi plan gate（plan.rs：Planning 态工具执行器拒绝
     变更/进程类工具；模型 submit_plan 提交、宿主批准/驳回——
     `enter_plan_mode`/`approve_plan_review`/`reject_plan_review`/
     `exit_plan_mode`）；
   - 文件内修改 = `ApprovalMode::Write`（写文件自动批、其余照问）；
   - 完全访问 = `ApprovalMode::Yolo`（硬策略闸/双确认类除外）；
   - 默认 = AlwaysAsk（变更前确认）。yolo 切换保留确认步
     （ZCode useYoloModeConfirmation 同款）。
   数据面：`EngineShared.approval: Arc<ApprovalState>` 进程级共享 →
   `SessionOptions.approval_state` 挂同一份（`set_mode` 即时生效于运行中
   会话）；审批卡经 pi `approval_handler_via_ask` 自动桥到 ask 面 = 宿主
   现有 AskCards，零新卡通道。IPC：`pi_mode_state`（快照 + planPending）、
   `pi_set_approval_mode`（未知值 Err 不猜；会话在场落 `approval_mode`
   审计条目——上游 CLI `/approval` 同款）、`pi_set_plan_mode`、
   `pi_decide_plan`（无待审计划 Err）。
   前端：`mode-store.ts`（状态 + 动作；错误可见不吞）+ `mode-switch.tsx`
   （触发钮 = 模式图标+名+ChevronDown，yolo 警示色；菜单 = 计划独立勾选
   [Lightbulb] + 权限单选组——ZCode 菜单结构同款）+ `PlanReviewCard`
   （thread 消息区顶，计划模式期间轮询 planPending 2s；批准/驳回）。
   实测：三态 IPC 回读 ✓、非法值 Err ✓、planning 开/关 ✓、无计划裁决
   Err ✓、菜单渲染截图对齐（Lightbulb + 单选点 + yolo 警示盾）。
   **mode_state 无会话时返回默认值不报错**（composer 在 New Chat 态也要
   显示）——有意为之，不是兜底：模式是进程级偏好，不依赖会话。

**2026-11-23 模式芯片重做：只要「计划模式 / 完全访问」，且会话级**
（用户："只要计划模式和完全访问，要会话级别的，完整移"）。上面 11-01 的
三态/进程级语义作废：

- **完全访问 = 会话级 pin**。引擎 `approval_gate` 新增
  `set_session_mode` / `session_mode` / `clear_session_mode`（按会话 id 的
  HashMap；进程 `MODE` 只作未 pin 时的 fallback）；`evaluate` 先解析当前
  harness 的 session id 再查模式。宿主 `approval_modes.rs` 持久化
  `<agent_dir>/approval-modes.json`（会话 id → always-ask/write/yolo；
  **planning 不落盘**——插件重启后不恢复 active，落盘会留下假计划态），
  `install_live` 时恢复。主会话创建（lazy / 选文件夹 / open）默认
  **pin always-ask**；New Chat 里选的 full access 暂存 pending，第一份主
  会话创建时消费并落盘。IPC 增加 `sessionId`：
  `pi_mode_state({sessionId?})` / `pi_set_approval_mode({mode, sessionId?})`。
  **前端不再恢复 `mirach:approval-mode` localStorage**（已删）。
- **计划模式 = 每个会话一个插件实例**。`rpi_plan_mode` 把 active /
  previous_tools 存在模块级 static，且 SDK 的 RUNTIME 是 OnceLock——同路径
  多会话 LoadLibrary 会共享同一份状态（实测 A 开计划、B 也 planning；
  后开会话的 `/plan` 改的是第一个会话的工具集）。引擎 `rpi-extensions`
  loader 对 `rpi_plan_mode.dll` 做 **per-session 临时副本**再加载
  （`%TEMP%/mirach-plugin-instances/`；Windows 不同路径 = 独立模块实例/
  独立 static）。其它插件不受影响。实测 A planning / B off / 回 A
  planning；full access 同样 A yolo / B ask / 回 A yolo。
- **计划入口/退出 = `pi_set_plan_mode({enabled, sessionId?})`**（宿主
  `set_plan_mode_for`）：按会话找主柄/窗格 harness，在该会话自己的扩展
  实例上执行 `/plan start|exit`。计划期间审批 pin 设 **`ApprovalMode::Planning`**
  （不是 yolo）：插件收窄工具目录是 run 开始时快照，**对话进行中切计划**
  时目录要下一轮才换；Planning gate 在 `before_tool_call` 层确定性拦截
  write/edit 等变更工具（read/bash/powershell/docs/plan_mode_complete 放行），
  当前 run 立即生效。退出回 always-ask。New Chat（无会话）把选择暂存
  pending，第一份主会话创建后消费并执行 `/plan start` + Planning。窗格计划
  态也走同一入口（审批卡不渲染，但计划插件只放行非变更工具）。
  `mode_state` 每 2s 轮询时对账插件态与 pin（`plan_mode_complete` 自行退出
  → 回 always-ask；计划态恢复但 pin 丢失 → 补 Planning），**对账只改内存**。
  `Planning` 只能经受 `pi_set_plan_mode` 设置，`pi_set_approval_mode('planning')`
  报错（避免 gate 与插件半态）。**计划态不跨进程重启**（重启后插件
  active=false，实测；只有 full access 进 `approval-modes.json`）。
- **UI**：`permission-mode-chip.tsx` 只剩两项——计划模式、完全访问（都是
  会话级）；完全访问走 `ConfirmDialog` + “我已了解风险”勾选（`ConfirmDialog`
  新增 `confirmDisabled`）。互斥：进计划先退 full access；开 full access
  先退计划。两者都关 = 默认逐次确认。2s 轻轮询兜 `plan_mode_complete`
  自行退出与外部切换。
- **诊断面 `pi_active_tools({sessionId?})`**：直接读指定会话 harness 的
  active tools（`AgentLane::get_active_tools`）。实测 A 计划态 =
  `read/bash/docs/plan_mode_complete`（4 个），同时 B = 50 个且含 write；
  回 A 仍 4 个，退出计划恢复 write。证明 per-session 插件副本 + 工具集
  隔离都是真的。
- **并列窗格**：审批卡只在前台渲染，宿主拒绝把窗格会话切到会等待审批的
  档位（保持全访问），错误可见——不让工具调用等一个永不出现在卡。
- **引擎本地补丁（同步上游要重放）**：`crates/rpi-cli/src/approval_gate.rs`
  （per-session mode map）与 `crates/rpi-extensions/src/loader.rs`
  （`rpi_plan_mode` per-session copy）。两者都在 `G:\pi-rust-main`，非宿主
  仓库；上游升级时按本地补丁层重放，不要丢。
- **计划审阅卡仍无**：rpi-plan-mode 的 `plan_mode_complete` 是存盘即退出，
  没有 dsh 的 exit_plan_mode 审批闸；本轮不造 pending 卡。


### 五轮修复（2026-11-01 同日）：持久化协议破坏 + 让位连带 + 上下文按钮

1. **会话列表/状态面板消失的根因（我造成的事故，勿重蹈）**：`set_approval_mode`
   的审计条目落盘直接对 store 调 `Session::save()`——绕过 pi 的 generation
   协议，把 append 句柄打进坏态，此后**所有 flush 永败 `os error 1`**
   （ERROR_INVALID_FUNCTION），`pi_list_sessions`（先 flush）全挂 → 侧栏
   行清空 + 面板 hasContent 落空。修复 = 条目只 append，落盘走引擎统一
   通道 `session_mut().save_and_index()`（flush_active_session 同款）。
   **教训：SDK 会话的持久化只有 save_and_index / persist_session 两个口，
   任何"就地 save"都是协议破坏。** 磁盘文件完好（损坏只在内存句柄态），
   重启即恢复。
2. **分组折叠是第二处"不见"**：`session-meta.json` 的 groupsCollapsed
   recent+pinned 均为 true（侧栏选项菜单的「折叠全部分组」或段头点击的
   合法结果）→ 行被 buildSessionDisplay 整行滤掉。展开走真实 UI（点段头）。
   诊断时踩的假线索：refreshThreads 实际成功（日志行数 4），别再沿
   list 链排查。
3. **宽度手柄跟列走**：手柄锚 `calc(50% + 列宽/2)`，内容列 translate 后
   脱节——WidthHandle 加 `shifted` prop 挂同款 translate 类。
4. **模式钮贴加号**：ComposerToolbar 是 justify-between，第二个子元素被
   推到行中——附件钮与模式钮包成一个左组。
5. **上下文明细按钮**（用户："模型选择的左边加个上下文的按钮，和zcode
   一样的，用assistant-ui的Context breakdown"）：`ContextDisplay.Button`
   新 preset（base 层 + aui 接线），点击弹明细卡（getContextSegments：
   Input/Cached/Output/Reasoning + %full 进度条）；挂模型选择器左侧，
   右侧原 Ring 撤下（同一信息第二个入口是噪声）。渲染门槛最终版（次日定稿"一个圆圈图标就行"）：**按钮 = 仅一枚圆环图标**
   （size-8 圆形钮，环填充度 = 占用；无用量即空环 + 弹层说明"暂无用量
   记录"），不放文字。窗口缺失（模型目录无条目）仍不渲染。0.15.22
   包内无 "Context breakdown" 组件（registry 也 404）——从宿主既有
   ContextDisplay 扩展，不是照抄上游。

### 对话显示流程对比（2026-11-02）：ZCode v4 链 vs 宿主 thread.aui

探查源 = packages/ui/src/v4（SessionPane / ConversationTimeline /
ConversationComposer / conversationLayout / ConversationTurnGroup）+
docs/chat/*。逐项对比结论：

**已修的三处位置错误**：

1. **让位断点**：此前只移植了 WIDE_OFFSET（≥1280 让位）——面板被钉死成
   panel 形态时，**窄窗（<1280）不让位，面板直接盖住用户气泡**（实测
   "1 #2" 的气泡被盖半截）。ZCode 是双类：INLINE_OFFSET（无断点，钉死
   形态恒让位）+ WIDE_OFFSET（auto 形态仅宽屏）。修复 = 让位按
   `statusPanelShift` 三态：panel 恒让位 / auto 仅宽屏 / mini 不让位
   （换顶部余隙）。
2. **让位是「收窄 + 左移」两步，不是只左移**（2026-11-02，用户："对话区
   怎么靠左边了，间距也没有了"）。ZCode `conversationLayout.ts` 同时给
   宽度类（`w-[calc(100%-24rem)] max-w-6xl`）和位移类（`-translate-x-42`）。
   宿主此前只做了位移：852px 居中块左推 157.5px 后右缘到 1148，而面板
   左缘 1135 —— **内容压在面板上**，左边距同时被吃成负数（实测内容列
   x=293 < 视口 310），右侧空出 300px 而面板只占 300px。
   现在两个量都提成 CSS 变量挂在 `.aui-thread-root[data-status-panel-shift]`
   上，**内容列与宽度手柄共用同一来源**：
   `--dsh-column-width`（`min(内容宽, 100% - 24rem)`）、
   `--dsh-panel-offset`（`10.5rem`）、`--dsh-column-left/right`、
   `--dsh-panel-width`（21rem = w-80 + right-4）。
   **位移必须写 `10.5rem` 不是 `168px`**：后者按 16px 根字号算，宿主根
   字号是 15px，比例偏了会把左边距压到 12px（实测）。
   手柄宽度 `clamp(0px, 余量 - 48px, 40px)`：面板让位后两侧余量不足
   88px 时如实归零，不硬塞到面板上。
3. **顶部余隙**（ZCode pt-14 同语义，conversationLayout.ts:14-19）：胶囊
   形态（mini，或 auto 在 <1280）下面板挂在列右上角（mini 底边 ~50px），
   首条内容的顶部要给它留高度。修复 = 内容列 `pt-20`（80px > 胶囊底边
   50px）：auto 走 `@max-[1279px]/thread:pt-20`（宽屏有横向让位不需要），
   mini 恒 `pt-20`；panel 钉死形态靠横向让位，不加。判定用
   statusPanelStore 的 `mounted`（面板组件在场，含 mini——原 `visible`
   对 mini 是 false，判定错了）。
   **让位还必须以 `mounted` 为前提**：override 只是显示模式偏好，草稿态
   / 无内容时面板根本不渲染，只看 override 会把整列白推 157.5px。

**对比后确认不需要动的（有意差异或已对齐）**：

- **composer 位置**：ZCode dock 在滚动容器内 sticky bottom-0，与消息列
  共享 content-width 类和让位偏移——宿主 ViewportFooter 同构（sticky、
  在位移列内）✓。
- **思考指示**：ZCode 在运行中的 turn 尾部（TurnChatLoadingSlot：像素
  动画 + label + 计时器）；宿主在 composer 上方（thinking-indicator 元素
  + 消息内三点 bounce 共存）。位置不同但宿主是定稿选择（"用户视线处"），
  且消息内已有 in-turn 指示器兜底——不动。
- **时间分隔线**：ZCode v4 无日期分隔行（时间内联在 assistant actions
  行）；宿主有 DaySeparatorRow + MessageTimeLabel 双轨——宿主既有定稿，
  不动。
- **turn 间距**：ZCode pt-14+pb-5（76px/turn）；宿主 gap-y-6（24px）+
  消息内 -mb-7.5/pb-7.5 结构——节奏不同但为宿主既有定稿。
- **滚动语义**：ZCode 的 following/back-to-bottom/scroll-memory 状态机
  与宿主 thread-scroll-store 同构（48px 底部容差 vs 宿主类似实现）✓。

**可复用的常量参考**（若后续对齐节奏）：面板顶隙 pt-14（56px）、turn 间
距 76px、工作组 gap-4、dock padding px-2 pb-4、底部容差 48px、掩膜
fade 24px/transparent 96px。

### 事故时间线备忘（同日会话消失）

模式切换验证轮：`inner.save()` 破坏协议 → flush 永败 → list_sessions 挂
→ 侧栏空。重启（mode 二进制）后引擎 fresh、list 恢复，但用户在此期间已
经历"列表空"。再叠加分组折叠态，用户看到"会话+面板全没了"。两条线索都
要修：协议修复（代码）+ 分组展开（UI 操作，可复现、合法态）。

### 验证（CDP，scripts/cdp-zcode-port-audit.mjs）

面板栏生命周期断言组：panels 集合 / colflags 的 panelsHidden / launcher 条 display。实机已验：①launcher 空态宽 300 + 条 display:none ②实签在场条可见、锚已撤 ③末签关闭 → panelsHidden:true、组消失 ④右键重开 → 锚重建、无标签条。状态面板与 chip 各有截图比对。

## 消息显示链路（2026-11-02 对照 ZCode v4 全链路修正）

用户："不止这三块，ass上百个消息组件，能不能和 zcode 对比一下，现在消息
显示的有问题。"对照 ZCode `ConversationRowView.tsx` /
`conversationAssistantWorkItems.ts` / `ai-elements/reasoning.tsx` /
`ToolCallBlocks/QueuedSummaryContent.tsx` 后改的五处，以及**确认为有意
差异、不要"修"的六处**。

### 五处修正

1. **思考折叠态 = 单行流式摘要**（ZCode `reasoning-streaming-auto-collapse.md`）。
   触发器三形态：流式收起 = `正在思考 · <最后一条非空行>`（shimmer）；
   完成 = `思考 · 持续了 N 秒`（SSR/无计时 = `持续了几秒`）；流式且无内容
   = **整块不渲染**（交给底部「正在思考」指示器，不留空行）。
   摘要按**换行边界**派生（`resolveReasoningStreamingSummary`），行号当
   动画 key：同行新 token 原位刷新，出现新非空行才纵向翻滚；视口横向溢出
   时挂 16px 双侧 mask 并滚到末尾，未溢出**不挂 mask**。滚动节奏 =
   `QueuedSummaryContent`（300ms 动画 + 500ms 停留，最多两条待播，timer
   迟到 >250ms 直接收敛到最新——逐字移植 ZCode 同名组件）。
   **流式期间默认收起**（原实现 `streaming || initialOpen` 会把整段思考铺开，
   这是"消息显示有问题"的观感主因）。

2. **历史思考块此前被丢弃**（真 bug，`pi-hydrate.ts`）。水合只映射
   text/image/toolCall，`thinking` 直接跳过——**只有实时流式才看得到思考，
   历史会话里整块消失**。修法 = `blk.type === 'thinking'` 且 `blk.thinking`
   非空 → TurnPart thinking → `convertTurnMessage` 的 reasoning 部件。
   `redacted_thinking` 无正文，不造假文本（console.error 可见）。
   实机验证：打开含 thinking+toolCall 的历史会话，4 处折叠态
   `思考 · 持续了几秒` 正确出现。

3. **工具按族聚合**（ZCode Explore / Execute / Changes 三组，
   `lib/exploreToolCall.ts` 逐条照抄到 `assistant-ui/tool-grouping.ts`）：
   只读（read/ls/grep/find/ast_grep/lsp/web_search + 只读 shell）→ `查阅`；
   非只读 shell → `终端`；写文件（write/edit/hashline_edit/ast_edit）→
   `更改`。**其余工具不聚合**（ZCode 只合成这三族，todo/agent/ask 各自
   独立一行）——分组路径直接挂 `group-chainOfThought`。
   **单个子项不成父组**（ZCode 三处 builder 都有 `length === 1 → 保持原始
   工具行`）：渲染层 `part.indices.length === 1` 直接摊平。
   父组摘要契约（`buildFamilySummary`，纯函数 + 单测）：进行中 = 最新子项
   动作/命令/文件；完成 = `N 个命令`（+`, M 个失败`）/ `2 次搜索，1 个文件`
   / `N 个文件`。**子项失败不把父级标成失败**（父级是阶段容器）。

4. **删除重复的工具渲染**：`RunToolTimeline`（run 级聚合时间线）与
   GroupedParts 的族组渲染的是**同一批工具调用**——已整块删除
   （`elements/tool-timeline.tsx` 随之无消费方，文件保留）。

5. **assistant 操作条补 fork + 时间**（ZCode
   `ConversationAssistantTextActions` 顺序：复制 → 赞 → 踩 → 分叉 → 时间）：
   分叉 = 本轮最后一条 user 消息的 fork 点开新会话
   （`branchBridge.requestFork`），fork 点未落盘时按钮禁用（不假装可点）；
   时间移到条尾（原在条首且 `mr-auto`，视觉上被推到另一端）。宿主额外
   保留 `RegenerateMenu` / `ExportMarkdown`（ZCode 产品面没有 retry 与 `…`，
   但宿主已有落地）。

6. **空 assistant 消息整条不渲染**（2026-11-02，用户："发送一条消息，ai
   没回复，下面还是有一串按钮，而且是乱的"）。`RUN_STARTED` 会**无条件**
   push 一条 `content: ''` 的 assistant 消息占位（`turn-actor.ts` 的
   reduce）；run 直接失败时（`SESSION_PERSISTENCE_FAILED` / provider 401）
   它永远拿不到内容，却仍占一整条气泡高度 + 渲染复制/赞踩/分叉/重试
   六枚钮。修法 = `ThreadMessage` 里 `role === 'assistant' && parts.length
   === 0` 直接 `return null`，footer 再用 `AuiIf(parts.length > 0)` 兜一道。
   ZCode 同判：`latestAssistantTextRow?.state === "complete" &&
   assistantCopyText !== undefined`（没有正文就没有操作条）。
   **不要**改成"给空消息填占位文本"——那是造假。

### 用户消息操作条的位置（2026-11-02）

ZCode `ConversationRowView.tsx:1300`：user row 是 `flex flex-col
items-end`，`MessageActions` 作为普通子元素排在气泡**之后**，即
**气泡下方、右对齐、横向一排、悬停才显示**。

宿主旧实现是 `absolute start-0 top-1/2 -translate-x-full
-translate-y-1/2` + `flex flex-col`——气泡**左侧垂直居中**且**竖排**，
鼠标要移到气泡左边才找得到。三处一起改：

| 项 | 旧 | 新 |
|---|---|---|
| 位置 | 气泡左侧 absolute | `col-start-2 mt-1 flex justify-end`（气泡下方） |
| 排布 | `flex flex-col items-end` | `flex items-center gap-1` |
| 显隐 | `autohide="not-last"`（最后一条常显） | `autohide="always"`（一律悬停） |

实测：气泡 bottom=275 → 操作条 top=285（下方 11px），右缘差 0。

### 确认为有意差异、不要改的六处
| 面 | ZCode | 宿主 | 为什么不改 |
|---|---|---|---|
| 思考指示位置 | turn 尾部 TurnChatLoadingSlot | composer 上方 + 消息内三点 | 宿主既有定稿（"用户视线处"） |
| 日期分隔行 | v4 无（时间内联） | DaySeparatorRow + MessageTimeLabel | 宿主既有定稿 |
| turn 间距 | pt-14+pb-5（76px） | gap-y-6（24px）+ 消息内负边距 | 宿主既有节奏 |
| 工具卡状态字 | 仅失败时显示 | 通用卡带 Check 图标 | 宿主 tool-call 元素既有形态 |
| 消息级 status badge | 无 | 无（已确认一致） | — |
| `…` 菜单 | 无 | ExportMarkdown | 宿主唯一导出入口，保留 |

### 分组器（2026-11-07 改版后）

- **消息渲染不再走 `MessagePrimitive.GroupedParts`**：改用
  `assistant-work-items.ts`（ZCode 扫描）+ `work-parts.aui.tsx`（渲染器）。
  旧「groupBy 指纹 / GROUPBY_MEMO_KEY symbol」机制随之退役——那是
  GroupedParts 的 memo 依赖要求，新渲染器用 `useAuiState(s.message.parts)`
  直订阅（parts 引用即变化信号，turn-actor 的 stabilizeMessages 保证
  未变时不换引用）。
- **standalone 判定不再需要**：扫描按部件类型直接分流，MCP app / 注册
  UI 的工具照常经 `ToolLeaf` 的 toolUIs 解析渲染（与官方 ToolUIDisplay
  同源），不会因为不进族组而丢渲染。
- **族分类与父组摘要**仍在 `tool-grouping.ts`
  （`classifyToolFamily` / `buildFamilySummary`，测试保留）；分组语义
  （跨隐藏思考合族 / 单子项摊平 / 可见思考断组）锁在
  `assistant-work-items.test.ts`（18 条）。

### 执行摘要意图描述 + 查阅/执行分布（2026-11-19 定稿）

1. **执行摘要行显示意图描述（取代 11-15 的中文过滤）**：ZCode
   `execute.tsx:274-278` 摘要 = `description ?? command`（只对 Bash 读
   description）。rpi 的 bash（bash.rs:49）/ powershell 参数**都有**
   `description` 且模型实测在传（一天 35 条，英文为主）——`tool-renderers.aui.tsx`
   的 `isChineseText` 过滤（11-15 用户"摘要能变中文吗"后加）已**删除**：
   英文描述原样显示，与 ZCode 完全一致（用户 2026-11-19 拍板"对齐 ZCode：
   显示意图描述"）。**别再把语言过滤加回来。**
2. **「怎么没有查阅只有执行」不是显示 bug**：分类链全对（agui 透传 →
   classifySummaryCategory），实机验证 read 调用时组头出现「已查阅 N 项」。
   根因 = 模型探查重度走 powershell/bash（max 会话 75 powershell vs 7 read），
   而现 ZCode 也是 Bash→shell→执行（`tool-identity.ts` + e2e 断言
   "Explored 2 items, Ran 2 commands"），旧「只读 shell→查阅」口径在现
   ZCode 已删；用户拍板**保持与现 ZCode 一致不改**。
3. **ZCode 的工具选择引导 = 工具描述即路由提示词**（`apps/zcode-cli/.../
   bash-prompt.ts`）：Bash 描述写明 "IMPORTANT: Avoid … cat/head/tail/
   grep/sed/awk/echo … use the appropriate dedicated tool"，Read 描述自荐
   （cat -n / 图片 / offset 分页 / 别复读刚编辑的文件）。**2026-11-19 已完整
   复制到引擎（用户拍板"这个能完整复制吗"→ 实施）**，两层：
   ① **注册层（真正的根因）**：`rpi-cli/src/session.rs` 内建表原本只有
   read/bash/edit/write/docs（+Windows powershell）——**grep/find/ls 根本没
   注册给模型**，模型想搜文件只能 shell，"查阅"无从谈起。已注册三工具
   （`with_replay(ToolReplay::Safe)`，只读）+ `BUILTIN_TOOL_NAMES` 扩为
   8 项（`builtin_tool_snippet` 里上游早已备好三工具的提示词条目）+
   两个断言旧集合的测试改为新集合（`default_prompt_mentions_cwd_and_tools` /
   `default_tools_include_docs_lookup`）。宿主 capabilities 页
   （pi_capabilities.rs 用 BUILTIN_TOOL_NAMES）自动变真。
   ② **描述层**：bash 加 ZCode 同款 IMPORTANT avoid 行（read/grep/find/ls/
   edit/write 为专用工具）；powershell 纠偏——原 "Prefer bash for file/text
   work"（把文件工作推向 bash）改为指向专用工具；read 加自荐（prefer over
   cat/Get-Content、按需 offset、别复读刚编辑的文件——**没有 cat -n 行号线，
   不照抄 ZCode 那句**）；grep/find/ls 各加一句 prefer-over-shell。
   **补丁位置 = G:\pi-rust-main（引擎真源，路径依赖、非 git）**——上游同步
   新版时这两个补丁层要重打（session.rs 注册块 + BUILTIN_TOOL_NAMES + 两测、
   rpi-tools 六个描述）。验证：cargo check 0 错 / 引擎 system_prompt_compat
   7 过 + session::tests 61 过 / 宿主 cargo test 708 过。
4. 次要已知差异（未修）：展开正文卡内距/底色（ZCode `px-4 py-3 bg-panel`
   vs 宿主 `px-3 py-2.5 bg-muted/20`）、运行态类别词动画（`animated-gradient-text`
   vs `shimmer`）。

### 顺带发现的引擎缺陷（未修，非本次范围）

**打开 `2026-10-24T16-09-39.590Z_f0e71fcf.jsonl`（15KB，含 thinking+toolCall）
之后，pi 的 flush 永久失败**（`SESSION_PERSISTENCE_FAILED: os error 1`），
`pi_list_sessions` / `pi_get_fork_points` 随之全挂；重启即恢复，且**同一
进程里换成其他会话文件也不恢复**（句柄已被毒住）。已 bisect 确认：
`baseline ok → open 小会话 ok → open 该文件 → 永久失败`。与前端改动无关，
下次动 `pi_session.rs` 的 open 路径时要查。
**2026-11-03 补充**：把该文件**复制**成另一个文件名再打开同样触发——
毒化与文件**内容**相关，与路径无关。验证会话层改动时别用它当夹具。

## 轮（turn）层（2026-11-03，ZCode `ConversationTurnRenderUnit` 投影）

用户裁定"全部对齐"后的第一刀：宿主从扁平消息列表升级为**轮结构**。
ZCode 的轮边界来自协议 `row.turnId`（CLI 权威）；宿主没有这个字段，等价
推导 = **一条 user 消息开启一轮**（`turn-units.ts::groupMessagesIntoTurns`，
11 条单测）。

### 三件已落地的能力

1. **轮容器**（`thread.aui.tsx::MessageTurnList`）：`<div data-slot="aui_turn"
   data-turn-key …>` 替换扁平 `<ThreadPrimitive.Messages>`。消息仍逐条渲染
   （`ThreadPrimitive.Unstable_MessageById` 按 id 挂载——官方为自定义列表/
   虚拟滚动准备的口子），外面包轮。**间距不变**（轮内轮间都 `gap-y-6`，
   ZCode 的 pt-14+pb-5 仍是有意差异）。
2. **轮级操作条**（`isLastContentAssistantOfTurn`）：一个 turn 里的多条
   assistant 消息（工具调用前后各一段文本）此前**每条都挂**复制/赞踩/分叉/
   重试；现在只有「本轮最后一条有正文的 assistant」挂（ZCode
   `hideAssistantActions={!item.latest}` 同款）。实机验证：4 条 assistant
   只有第 4 条出操作条。footer 上留了 `data-turn-tail` / `data-has-parts`
   两个语义属性（测试/排查钩子）。
3. **时间线标记**（模型切换/压缩分隔线）：pi 会话条目里的
   `SessionEntry::ModelChange` / `Compaction` 此前完全不可见（`pi_get_messages`
   只投影 message）。新增后端 `pi_get_timeline_markers`（`PiEngine::
   timeline_markers`）沿当前分支扫条目，输出 `[{kind, beforeMessageIndex,
   provider?, modelId?}]`；前端 `timeline-marker-store`（zustand 桥）+
   `elements/timeline-marker.tsx`（ZCode `MarkerDividerRow` 的两侧细线 +
   居中图标文案形态）按 `beforeMessageIndex` 分桶插进消息流。刷新时机 =
   水合 / 切会话 / **run 收尾**（模型切换与自动压缩都发生在轮之间）。

### 三个必须点（都是实机踩出来的）

- **`beforeMessageIndex` 的计数口径必须与前端 hydrate 同一**：只数
  `role == user | assistant` 的条目。`toolResult` 被前端**并进前一条
  assistant 的部件**，`custom` / `bash_execution` 前端直接跳过——按"全部
  message 条目"计数会系统性偏大，尾部标记永远挂不上（实测：
  11 条条目 vs 5 条投影）。
- **桥的 `sessionId` 守卫必须先登记再发请求**：`refresh()` 若等响应回来才
  写 `sessionId`，首次调用时 store 里还是 null，`get().sessionId !==
  sessionId` 守卫会把自己这次的合法响应丢掉——分隔线永远不出现（实测踩中）。
- **`beforeMessageIndex === ids.length` 的标记挂在列表末尾**（最后一轮收尾
  后的模型切换，为下一轮准备）——不渲染就是静默丢真数据。

### ZCode 有、宿主有意不做的 marker

`goalVerify`（无 goal 引擎）、`forkNotice`/`forkCreated`（fork 谱系走
SessionLineBar，不重复）、`retryNotice`/`checkpointRestored`（ZCode 自己也
不渲染，`default: return null`）。**不渲染空壳。**

## 阶段 2：轮尾文件汇总 + 工作段折叠（2026-11-03）

### 轮尾文件变更汇总（`turn-file-changes.ts` + `elements/turn-file-summary.tsx`）

数据 = 本 turn 的 tool-call 部件**现场聚合**（`edit`/`hashline_edit` 从
`details.diff` 取真值；`write` 无 diff → 行数 `null` **不造 0**）。挂点 =
轮尾 assistant 消息的操作条**之前**（ZCode 明确排序：summary 在 bar 前）。
ZCode 的撤销按钮不渲染——pi 无文件级回滚面，不放假按钮。
实机验证：`2 个文件已更改 +3 -2`，同文件两次 edit 正确累加。

- **selector 必须返回原始值**：组件里用「工具签名串」（toolName + 状态 +
  结果是否落地）做订阅，部件数组在 `useMemo` 里经 `getState()` 现取——
  selector 返回新数组 = `getSnapshot` 不缓存 = 无限重渲染（AGENTS.md
  tap 0.9.18 同款教训）。
- useAuiState 的 selector 里**不要 `Array.prototype.map`**（每帧全量分配），
  传 MessageState 数组走结构兼容即可。

### 工作段折叠（`work-segment.ts` 纯函数 + `elements/work-segment.aui.tsx`）

ZCode `ConversationWorkSegmentFlow` / `AssistantHistoryStatus` 的语义：
中间工作折叠成「已工作 N 秒」，正文在外。**宿主的 `group-chainOfThought`
分组就是工作段**（reasoning + 工具全挂它下面，text 不分组）——折叠它
即可，不需要复刻 `buildGroupTree`（非导出，禁止）。

| 状态 | 头部 | 默认 |
|---|---|---|
| running | **不渲染**（反馈在轮尾 loading 位） | 恒开、不可收 |
| completed 有计时 | `已工作 N 秒` | 收起 |
| completed 无计时（纯思考段） | `已处理` | 收起 |
| interrupted | `已停止` | 收起 |
| 段后无正文（本轮再无 assistant 文本） | — | **展开**（折叠区不能空着） |

时长来源 = tool-call 的宿主计时（`convertTurnMessage` 写入的
`timing{startedAt,completedAt}`），区间 = min(start) → max(end)。
纯思考段无计时 → 无时长 → 「已处理」，**不造「0 秒」**。

### 顺带修掉的投影缺陷：toolResult 两条路径形状不一致（2026-11-03）

`ToolExecutionEnd.result` 是完整 `ToolOutput` 对象 `{content, details?,
isError}`（agent.rs:1428 + agui.rs:318 原样透传）——**流式路径**一直是
对象；**水合路径**（`pi-hydrate.ts`）却把 content 拼成纯文本字符串，
`details` 丢失。后果：历史会话里 edit 的 diff 卡片退回通用卡、
`planReviewState`（读 `result.details`）失效、文件汇总拿不到行数。
修法 = 水合同样构造对象形状；`toolResultText` 兼容两种形状（字符串是旧
投影残留）。**下游所有 result 消费点都要过一遍**：bash 快速路径的
`typeof result === "string"` 判断已扩成三形状。

## 阶段 3：轮导航器（2026-11-03）

`turn-navigator.ts`（纯函数，10 条单测）+ `elements/turn-navigator.aui.tsx`：
对话区左缘竖条 mini-map，一条横杠 = 一次用户 query（只收有 user 的轮，
孤儿 assistant 轮不进目录——ZCode `realUser` 同口径）。悬停出预览浮层
（user 两行 + assistant 三行），点击滚到该轮。

- **bar 视觉判定逐字照抄** ZCode
  `resolveConversationTurnNavigatorBarVisualState`（hover 距离 0/1/2/≥3 →
  opacity 1/0.86/0.72/0.58、scaleX 2.6/1.7/1.25/1）；scroll 活动项
  （视口 40% 线）只在不悬停时提亮（opacity 0.9）——ZCode 的
  `showScrollActiveColor` 同语义。running 轮的最后一条 query 有 0.72
  不透明度下限。
- **显示条件**：容器 `@container thread (min-width: 864px)`（ZCode
  `CONVERSATION_TURN_NAVIGATOR_MIN_WIDTH_PX` 同值）且 ≥2 条 query。
- **与 ZCode 的结构差异（有意）**：ZCode 是虚拟列表，跳转要先挂载目标轮
  （重试 12 帧）；宿主无虚拟化（用户裁定"虚拟滚动先不做"），轮常驻
  DOM，点击直接 `scrollTo`，无重试循环。
- 预览浮层不用 Radix HoverCard（宿主无该封装），组件按 hoveredIndex
  自绘、跟随 hovered 杠的 y 位置。
- 滚动监听 rAF 节流；`measure` 里 `tops` 用 `getBoundingClientRect`
  差值（相对视口），判定线 = `vh.height * 0.4`。

## 阶段 4：框选工具条 / 会话内查找 / 子代理单行（2026-11-03）

三项落地并实机验证（夹具会话：思考与 bash 交错 + subagent 调用）。

### 框选工具条（`conversation-selection.ts` + `elements/selection-toolbar.aui.tsx`）

ZCode `ConversationSelectionTooltip` + `SelectionActionMenu`。守卫/定位/消失
逻辑照抄：单 range、同一消息根内、非排除元素（button/input/composer…）、
非空文本有布局；**无最小长度**，>8000 字只渲染警告；mouseup/touchend 触发
（rAF），collapse/Escape/根内滚动/resize 关闭；portal 到 body、水平对选区
中心、垂直优先上方放不下落下方、`pointerdown` preventDefault 防清选区。
**动作层宿主适配**：ZCode 的「加入任务 / 侧聊询问」依赖它没有的任务系统
与侧聊——宿主换成「复制 / 引用到输入框」（`composer().setText` 追加
`> ` 引用排版，`formatQuoteForComposer` 纯函数）。**不渲染假入口。**

### 会话内查找（`conversation-find.ts` + `elements/conversation-find.aui.tsx`）

Ctrl/Cmd+F（对话区聚焦时）→ 顶部浮层：搜索框 + `n/m` + ↑↓/Enter（Shift
反向）导航 + Esc 关。高亮 = **CSS Custom Highlight API**（不动 DOM——
markdown 子树插 span 会打断 React）：registry 名
`mirach-conversation-find(-active)`，CSS 在 overlays.css（ZCode 同色
#fde68a/#facc15）。**计数/高亮/跳转三者同源 = DOM 实际出现处**（源文本
偏移经 markdown 渲染后对不上，ZCode 的源序号 rebase 方案依赖虚拟列表
锚点，宿主无虚拟化直接 DOM 扫描更诚实）。流式更新 MutationObserver 防抖
重扫。与 ZCode 的裁剪差异：无「变更」scope、无多层缓存（无虚拟化不需要）。
**坑**：`Highlight` 构造器在 **window 全局**，不在 `CSS` 上
（`CSS.highlights` 才是）——实测踩中，构造器取错处注册永远静默失败。

### 子代理单行摘要（`elements/subagent-line.tsx`）

pi 的 `subagent` 工具（subagents.rs:440，输入 `{agent,task}` 单委托或
`tasks[]/chain[]` 多任务）此前走通用卡。现在是 ZCode `agent.tsx` 的单行
形态：bot 图标 + 「子代理」+ agent 名（mono）+ `·` + 任务摘要 + 状态字；
失败态走行内「失败」（ZCode showFailureStatus 同位，不换错误卡——分流
顺序**先于 isError 分支**）。**ZCode 不可展开（详情在它的侧栏子会话面板）；
宿主没有下钻面，展开 = 看工具输出**（唯一详情面，不放假下钻）——这是有
注释的宿主适配，等子会话侧栏落地后再对齐成"单行 + 侧栏"。

### 工具组跨 reasoning 边界——已落地（2026-11-07 专项）

`[思考, bash, 思考, bash]` 同消息序列曾被拆成两个单子项「终端」组各自摊平
（GroupedParts 按相邻路径合并，任何插入部件断组）。ZCode 能跨，是它**默认
只渲染每条消息第一条 reasoning**（`messageStreamShowReasoning=false` →
`messageStreamFirstReasoningRowId`），隐藏行在 `buildAssistantWorkRenderItems`
扫描**前剔除**。本轮照抄该语义，**替换了渲染路径**：

| 文件 | 职责 |
|---|---|
| `assistant-work-items.ts`（18 单测） | 纯扫描：思考可见性 + 工作段划分 + 族组合并 + 单子项/任务判定 |
| `elements/work-parts.aui.tsx` | 渲染器：替换 `MessagePrimitive.GroupedParts` |

扫描规则（每条有 ZCode 出处，详见模块头）：

1. **思考可见性**：`showAllReasoning=false`（ZCode 默认）→ 只有首条
   reasoning 可见，其余**从流中剔除**——不渲染、不断段、不计工作时长。
2. **工作段** = 极大连续工作运行（reasoning+tool），被 standalone 部件
   （text/file/image/data）打断——正文在折叠区外（阶段 2 语义不变）。
3. **族组** = 段内连续**同族** tool-call；被可见 reasoning / 异族 / 任务
   工具打断（ZCode 谓词同款）。隐藏思考**不**打断（已剔除）。
4. **单子项不成父组**（渲染层摊平）；**任务工具优先于族分组**
   （旧 taskAwareGroupBy 同判定，仅提供 TaskGroup 槽位时启用）。
5. 组键锚定首部件下标——流式追加不重挂子树。

**叶子机制与官方逐条对齐**（都是核对 core dist 源码后的结论）：

- 官方每叶子包 `PartByIndexProvider`（`part` 派生 scope）；
  `MarkdownTextPrimitive` 经 `useMessagePartText` 读 **`s.part`**——没
  scope 文本读不到。Provider 不从包根导出，但只用公开 API
  （`AuiConfig`/`Derived`/`AuiProvider`，与 `MessageByIdProvider` 同构），
  `work-parts.aui.tsx::PartScope` 逐行复刻。**实测**：正文 markdown 正常。
- 工具部件的方法挂接（`addResult/resume/respondToApproval`）照抄官方
  `MessagePartChildrenInner`：从 part scope 的 `aui.part` 取——
  `ToolCallMessagePartComponent` 的 props 契约要求它们（漏了 tsc 就红）。
- 注册工具 UI = `s.tools.toolUIs[toolName]?.[0]?.render`；data 渲染器 =
  具名优先、`fallbacks[0]` 兜底、皆无渲染 null。
- indicator = 官方 `shouldShowIndicator('no-text')`：running 且末部件非
  text/reasoning。

**`groupBy` 指纹机制随之退役**：`MESSAGE_GROUP_BY_KEY` /
`GROUPBY_MEMO_KEY` 全局 symbol 挂载 / `taskAwareGroupBy` 已删；
`toolAwareGroupPath` / `FAMILY_GROUP_KEY` / `shouldCollapseSingleChildGroup`
从 `tool-grouping.ts` 删除（族分类 `classifyToolFamily` 与父组摘要
`buildFamilySummary` 仍被渲染器直接消费，测试保留）。旧
`tool-grouping.test.ts` 里锁分组路径的用例随之删除，语义由
`assistant-work-items.test.ts` 接管。

实机验证（夹具 `[思考, bash, 思考, bash, 思考, read, bash, text]`）：
一个「查阅」组**跨两条被剔除的思考**合并 4 个子工具（git status / git log /
read / ls src——全是只读 shell 故归查阅族）；思考行只剩首条
（`思考·持续了几秒`），第 2/3 条文本从 DOM 消失；正文在折叠区外。

## 机器人页完整移植（2026-11-07，hermes plugins/hermes-bots）

用户："机器人页面完整移植……现在是点击mirach切换显示，改成在左侧栏的
右边弹出一个栏显示"。三件事：入口形态改掉、页面照 hermes 全链路重做、
数据面扩到 hermes BotMeta。

### 子页全量对齐（2026-11-10，"所有的子页面一模一样"轮）

用户"还是好多不一样，我想要一模一样的，所有的子页面"。hermes bots 的子页
面逐项补齐（数据面缺失的一律红显占位，不造假数据）：

| 子页 | 数据面 | 落点 |
|---|---|---|
| 工具条 Filters（kind/activity/gateway + 清除，roster-pane-toolbar :152-243） | kind/gateway 真（花名册数据 + pi_connections）；**activity 四项禁用红显**（pi 无会话活动流） | bots-pane FilterItem + Popover |
| 打开屏幕（ScreenPane） | pi 无 gateway 屏幕面 | `hub/bot-subpages.tsx` ScreenStubPane（行菜单真入口 → 红显占位页，不渲染假画面） |
| per-bot 例程（RoutinesPane/cron.tsx） | 宿主 pi_cron 存在但 Job **无 bot 绑定字段** | RoutinesStubPane（红显 + 指向宿主「定时任务」真面）；绑定要动 pi_cron 的 Job 形状，独立一轮 |
| 群聊房间（group-chat-view 67KB） | 本地 log（机器人互发不发生） | bot-group.tsx 结构升级：**成员头像栈**（BotFace 22 重叠）+ 行头头像 + 用户气泡右对齐 + **@提及高亮**（group-mention-text 宿主版，纯正则分段）+ 成员 chips 带 BotFace |
| 编辑对话框技能（skills-hub-picker） | **pi_capabilities 真清单** | bots-dialog 技能多选（字段常在，未装技能如实空态指向 ~/.pi/agent/skills）；`BotPreset.skills` 启动拼进 system prompt（bot-launch composeSystemPrompt——pi 无 per-session 技能注入面，这是真效果不是装饰） |
| 编辑对话框 MCP（mcp-setup） | pi 无 per-bot MCP 面 | 红显占位段 |

**间距度量与 BotsDialog 完整结构（2026-11-10 续3）**。间距全部按 hermes
dialog.tsx 源码值：**body = grid gap-3 p-4**（:247——所有直接子元素 12px 间隔、
16px 内边距）；**标题 = text-[0.9375rem] font-semibold tracking-tight**（:295，
非 text-lg）；描述 = caption 级 tertiary；**header = flex-col gap-1**（:264）；
**footer = flex justify-end gap-2**（:274）；字段 = labeled()（dialog-parts：
grid gap-1.5 + label text-xs font-medium）。实测换算（15px 根字号）：gap 11.25 /
padding 15 / 标题 14.06px w600——全对。SectionNameDialog 尺寸 = **max-w-sm
（384px）**、无描述行、Input 直接放（maxLength 40、autofocus+select、Enter
提交）；CreateGroupChatDialog = max-w-md（448px）。

**BotsDialog = CreateAgentDialog 完整结构**（:723-1148 骨架逐段）：标题+描述 →
主栈 **gap-3.5**（:757）→ BotFace 56 预览 → AvatarPicker → labeled 字段
（名称/显示名称/描述 min-h-16/多连接的 createOn）→ **Advanced 折叠钮**
（:842-858 text 钮 + caret）→ 展开容器（:860 rounded-md border p-3 grid
gap-3）→ **SegmentedControl [常规/技能/工具/MCP]**（:861-888 四页签）：
常规 = 模型 + System prompt + 工作区；技能 = pi_capabilities 真清单；**工具 =
17 组 toolsets 真数据**（组名 + 描述 + N 个工具 + needsSetup 红注）；
MCP = 红显占位。**高级态 max-w-3xl（768）+ resize:both**（:737-751 原生缩放）。
**per-bot 工具集真生效**：BotPreset.toolsets → bot-launch composeEnabledTools
（pi_capabilities toolsets → 工具名并集；所选组无工具 = throw 传播，规矩 12）
→ pi_create_bot_session enabledTools → pi_session create_bot_session 新参
bot_enabled_tools（create_session_opts 四个调用点全部补 None）→
SessionOptions.enabled_tools。Rust 胶水层参数透传，vendored pi 未动。

**新建群聊对话框全量对齐（2026-11-10 续2，CreateGroupChatDialog 逐段照抄）**
——hermes create-dialog.tsx :1279-1550 的结构逐段落到 bot-group.tsx：①标题 +
描述行（"选择 2–6 台机器人…互发未接通"红显嵌在描述里）②搜索框（underline
变体，"搜索以添加机器人…"）③**已选徽章行**（圆角胶囊 + ✕ 点移除，hermes
Badge :1433-1458）④**成员列表**（BotFace 24 + 名 + `@handle · 已在"群"` 第二
行 + 右侧原生 Checkbox；**上限 GROUP_CHAT_MAX_MEMBERS = 6**，满员禁用未选行
opacity-50）⑤群图片（40px 圆预览 + 上传；AI 生成钮 hermes 仅 imagen 可用时
渲染——宿主无 imagen，同款条件不渲染，不是裁剪）⑥名称输入（maxLength 64，
**placeholder = 已选成员名逗号连接；空名创建 = 成员名连接**，hermes :1321
`(name.trim() || placeholder).slice(0, 64)` 同款）⑦footer **创建群聊 (N)**
计数主钮。空态两分支（搜索无匹配 / 还没有机器人）。BotGroupChat 加
`image` 字段（创建时落 stub store；房间头/群行可用）。CDP 断言：徽章移除、
计数、placeholder 跟随、空态、默认名——全过。

**分区嵌套结构（2026-11-10 续：hermes renderUserSections 全量对齐）**——hermes
roster-pane-sections.tsx 头注原文 "USER SECTIONS — **composed with the gateway
sections, not instead of them**"：网关分区是外层桶（>1 连接且 filter=all 时
拥有顶层），**用户分区嵌在每个连接桶内部**（`ml-2.5 border-l pl-1` 缩进），
平铺模式（≤1 连接或 filter=具体连接）才在顶层。空块规则：平铺 = 头 + 虚线槽
（emptyHint 同位："把机器人拖到这里归入此分区"）；嵌套 = 只在拖拽中渲染
（每个桶都重复空头是噪声——hermes :filter(block.rows.length || !nested ||
dragging)）。孤儿连接（注册表删除后）自成红显区块（hermes :181-198 同款，
不静默丢行）。**宿主第一版漏了三层**：网关分支不渲染用户分区（行全平铺）、
filter=具体连接没切回平铺、孤儿连接的 bot 直接消失——全部按 hermes 补齐。
**新建分区对话框"空白"的根因**：`.set-card` 基类是 `height:70vh; width:840px;
grid-template-columns:var(--dialog-nav-w) 1fr` 的两列大卡——SectionDialog 没
打 `display:block` 补丁（BotsDialog/CreateGroupDialog 都打过），表单被塞进
172px 左列 + 70vh 里 80% 是空白。修 = `width:420, height:auto, display:block`
（CreateGroupDialog 同补 height:auto）；对话框加提示语"多连接时分区显示在
各连接桶内"。

**顺带修的两个真缺陷**：①CreateGroupDialog / SectionDialog **没有 Esc 关闭层**
（BotsDialog 有——Esc 穿透到下层；已补 pushEscapeLayer + isTopEscapeLayer
同款）；②**多连接布局分支不渲染群聊分区**（hermes showGatewaySections 分支
是 `[groups, ...gateways]`，宿主第一版只在单连接分支画——已提取 groupSection
两分支共用）。测试期间的假象：群成员"点不动"其实是陈旧对话框没关（Esc 缺陷
所致），状态跨 HMR 残留——先修 Esc 再测。

**内存占用（用户同日问"怎么变高了"）**：实测冷启动 = 主 webview 392MB WS /
JS 堆 112MB / DOM 1204 / goo portal 6；Rust 宿主仅 68MB。之前"变高"是应用
从 11/7 连跑三天（大量 HMR 热重载累积在同一个 webview 进程）——重启即回落，
已实测。系统里 13 个 msedgewebview2 残留进程属 Windows 小组件 / GameViewer，
与本应用无关。dev 模式（未压缩 + HMR + source map）本身显著高于 release。

### 永久会话锚定与会话侧栏隐藏（2026-11-08 修正轮）

用户核对引擎事实："pi 无 hidden 会话面、无 title 唯一索引，你再看看"。vendor
源码坐实（session_index.rs init_schema）：sessions 表只有 `path TEXT PRIMARY
KEY`，**name 无唯一索引**；全库无会话级 hidden 面（"hidden" 命中全是隐藏
消息/分支与 doc(hidden)）。此前 bot-launch 的两个说法都站不住：

1. **名字匹配记录路径**（v1 实现）——同名会话会误配（无唯一索引）；且
   `pi_create_bot_session` 明明**已返回带 sessionId 的状态快照**
   （main.rs:827）却被丢弃。修正 = **sessionId 锚定**：建会话采纳返回快照
   的 sessionId，路径从 pi_list_sessions 按 **id** 匹配（id = 文件 header
   身份，天然唯一）；再启 pi_open_session（返回 "provider/model" 仅供日志，
   sessionId 走 `pi_get_state`——runtime.tsx「回到父会话」同款先例）后
   **身份校验**：state.sessionId ≠ 锚 id = 路径内容已不是该 bot 的会话，
   console.error 可见后清锚重建；无锚旧记录借此完成首校锚定。
2. **头注释声称 "session-catalog 按 botSessionNames 过滤"**——从未实现
   （全仓库无此函数，假声明）。修正 = 真接线：thread-list.aui 的
   useThreadDisplay 在归档过滤后按 `bots-store.botChatPaths()`（**双锚才
   信**：path+sessionId 都在才参与隐藏——旧名字匹配记录重新锚定前不得
   藏任何行，防误藏同名用户会话）过滤行投影；搜索面同源（filteredMetas
   先于 buildSessionSearch）。花名册是唯一入口 = hermes canonical chat
   语义的宿主实现；删 bot = 锚消失 = 会话重现侧栏（用户可自行处置）。

实机直证（CDP 全程）：建 bot → 启动 → 锚 = {path, sessionId}；侧栏无该行
（PASS）→ 删 bot → 行重现（PASS）→ 行右键删除（活动会话被引擎正确拒绝
"cannot delete the active session"，切走后可删）。克隆 bot 必须同时清
chatSessionId（bots-pane 右键克隆已补）。单测 = bots-store.test.ts 5 条
（botChatPaths 双锚信任规则）。门禁 tsc 0 / vitest 739（60 文件）。

### 行几何与间距（2026-11-07（续2）对齐轮，可复用常量）

用户"间距，排列样式还是有区别"的收口轮。hermes 的行几何全在
`apps/desktop/src/app/chat/sidebar/row-geometry.ts`（会话行是标尺，机器人行
复用同一套），逐常量对照后改 `bots-pane.tsx`：

| hermes 常量 | 值 | 宿主落点 |
|---|---|---|
| `SIDEBAR_ROW_LEAD` | `grid size-3.5 place-items-center` | 行内 14px 前导格（状态点装里面，名称与左栏同左缘） |
| `SessionStatusDot` idle | `size-1` quaternary（4px） | 空闲点；启动中 pulse 6px（宿主适配） |
| `SIDEBAR_ROW_LABEL` | `text-[0.8125rem] leading-[1.35]` | 机器人名 |
| 段头（RosterSectionHeader） | `px-2 py-1.5 text-[0.6875rem] font-semibold uppercase tracking-wider` quaternary + caret + 计数同色 | SectionHead 组件（全部区块可折叠） |
| 行栈 | `gap-px`（1px）/ 块间 `gap-0.5` | 容器 `grid gap-0.5 px-1.5 pb-2` 一个（段头行同左缘） |
| SearchField underline | 无边框 + opacity-50→focus 1 / 有词 1 | 搜索框 |
| `icon-xs`（button.tsx） | `size-6 rounded-[4px]` svg 12px | 工具条铃/加号钮 |
| SectionDropZone | armed ring-inset / lit `bg-accent/10 ring-accent` | draggingBot state 上报（hermes $draggingBot 同构） |
| sourceStatus.available | 头像 `grayscale opacity-60` | 远端连接的行 |

**段头是折叠钮**（hermes UserSectionHeader onToggle）：点击收展、双击改名、
右键/⋯ 同菜单——三个手势都在头按钮上，⋯ 只是悬停入口。

### 入口：Mirach 点击 = 左栏右侧弹出独立栏

- **旧形态已删**：左栏"会话/机器人"双视图切换（`left-rail-pane.tsx` 的
  view state + BotsPane 内嵌渲染）——现在是单视图（会话列表），Mirach
  文字按钮 = **开合弹出栏**（`wordActive` 高亮态，aria-pressed）。
- **弹出栏 = dockview 面板**（id `bots`，region `'bots'`——**不是**
  `'panels'`：面板栏的末签关栏/锚重建语义不适用本栏），dock 位 =
  `referencePanel: 'leftrail', direction: 'right'`，宽 260（min 240/max
  360，addPanel 后 `panel.api.setSize` 钉宽——对半分宽实测 429 超 max）。
  开合动作在 `hub/bots-panel-actions.ts`（api 取 `__dvApi` 全局句柄——
  leftrail 内容组件拿不到 containerApi，同 conversation-status-panel 先例）。
- **按钮态的真相源 = `botsPanelStore.open`**，三条同步路径：Mirach toggle
  （add/remove 即写）、shell 的 onDidAddPanel/onDidRemovePanel（✕ 关闭）、
  **left-rail-pane 挂载时的 `syncBotsPanelOpen()`**（fromJSON 恢复的面板
  **不走 didAddPanel**——反序列化直接建组，布局事件在 boot 路径不可依赖，
  读最终态最稳。实测踩中：面板开着但按钮不亮）。
- 布局存档自然携带开合态（dockview 序列化所有面板），重开应用保持。

### 页面（`bots-pane.tsx` 重写）——hermes 逐项对照见文件头表格

| hermes | 本栏 |
|---|---|
| 工具条（段头 BOTS + 新建钮 + 搜索） | ✅ |
| 用户分区 + 未分类 + 行拖拽归区（私有 MIME `application/x-mirach-bot`） | ✅ |
| BotRow（BotFace 头像 + 状态点 + 名称 + 置顶/隐藏标记 + 细节行 + 年龄） | ✅ |
| 行右键菜单（打开会话/置顶/隐藏/编辑/移动到分区▸/删除） | ✅（motion ContextMenu 受控 point，**全局右键 scope 需登记**） |
| 已隐藏区（底部折叠 + 显示钮）+ 空态三态 | ✅ |
| 群聊 / 网关分区 / toasts 铃 / kind·activity·gateway 筛选 / RoutinesPane | ❌ pi 无对等承载，不造假 UI |

**右键 scope 登记（漏了会全局菜单抢跑）**：`context-menu-scope.ts` 的
`CONTEXT_MENU_OWNER_SELECTOR` 加了 `[data-roster-key]`（行根）——机器人行
与分区头自管右键（onContextMenu preventDefault + 开行菜单），全局 capture
监听若不早退就会抢先开窗口动词菜单（实测踩中）。

### 数据面

- **`bots-store.ts` v2**（键 `mirach.harness.bots.v2`）：BotPreset 扩
  hermes BotMeta 字段（`title/color/shape/image/custom/pinned/hidden/
  sectionId/sectionName`）；v1 六字段自动升格（v1 键保留不删——hermes
  迁移同款）。分区 = 独立键 `mirach.harness.bot-sections.v1`
  （`{id,name}[]`），删分区把成员打回未分类（hermes user-sections 同语义）。
- **`bots-types.ts`**：hermes `BotMeta` / `AvatarShape` / `FaceMood` /
  `AvatarAppearance` 逐字段照抄（网关字段不收）。
- **`bot-face.tsx`**：hermes `avatar.tsx`（1158 行）**逐字字节复制**
  （Copy-Item），仅头部打补丁——`profileColor` 换宿主实现（名字 FNV hash →
  HSL，default 返回 null 走 PRIMARY 兜底），`blobatarSvg` /
  `createBudgetedLoop` 两个 SDK 可选依赖恒 undefined（上游自带
  `typeof sdk === 'undefined'` 退化分支，宿主无 SDK 走的正是那条路）。
  **类型层坑**：这两个常量若直接写 `= undefined`，调用点被窄化成 never
  （"This expression is not callable"）——必须显式给函数类型注解。
- 对话框（`bots-dialog.tsx`）：头像区照抄 create-dialog（BotFace 预览 +
  形状行 + 颜色行 + 图片上传 FileReader→dataURL + 还原默认）+ 显示名称
  字段；提交随 preset 落 `color/shape/image/custom`。
- 行右键 scope 单测：`context-menu-scope.test.ts` 补机器人行根用例。

## GPT-Live 双工语音桥（2026-11-11，hermes voice-live 移植）

用户："复制hermes把moss live等双全工做个桥接层，能连接api"。查证："moss live"
在 hermes 里不存在——用户指的是 **GPT-Live**（`voice.voice_chat_mode:
gpt-live`）：一个 OpenAI 全双工语音模型（gpt-live-1）同时听和说（WebRTC），
无自有工具，真工作经 `session.delegation.created` 委托给 agent 会话，回复经
`session.commentary.append` 流回、由语音转述。**三分职**（hermes
tools/voice_live.py 模块头）：前端持 WebRTC 媒体+数据通道；服务端做唯一的
一步（SDP offer → vendor answer 交换，key 不进前端）；agent 保持全部能力。

## MOSS Live 桥（2026-11-12，模思智能 moss.cn——用户指名的 "moss live"）

用户纠偏："为什么你一直查openai，我说的是moss live啊"+"看模思的官网"。
**查证反转**：hermes 里确实没有 moss live（全树唯一命中 = 宠物生成示例词
"moss golem"）——真身是**模思智能**（www.moss.cn，复旦 OpenMOSS 团队孵化）
开放平台的 moss-live-1.0（platform.moss.cn/docs/scenarios/moss-live +
/docs/reference/moss-live）。协议与 GPT-Live 同构但传输不同：

| 面 | MOSS Live | 宿主 |
|---|---|---|
| 传输 | **WSS** wss://api.mosi.cn/v1/realtime?model=moss-live-1.0，握手头 Bearer | **pi_voice_moss.rs**：tokio-tungstenite（新依赖 + futures-util），独立线程持活；事件经 app.emit 广播（moss-live://event / audio / closed）——**浏览器设不了 WS 握手头，key 只在 Rust 桥** |
| 音频 | 上行 16k S16LE（tagged-v1 0x00 前缀，Rust 加）；下行 48k S16LE 裸帧 | 前端 lib/moss-live.ts：ScriptProcessor 采集→线性重采样 16k→聚合 64ms 帧上行；下行 base64→Int16→WebAudio 排队播放 |
| 委托 | session.delegation.created（**objective + context 直接随事件**，非转写片段）→ client 后端干活 → session.thinking/commentary.append 回报（≤2000 字） | **与 GPT-Live 共用同一委托回路**（voice-live-conversation 驱动零改动）——session 类同签名（think/speak/instruct/setMuted/close + VoiceSessionLike 接口） |
| 双工 | 真双工（说话时 mic 照送）+ barge-in（response.audio.stop → 停播 + playback.stopped 带 played_audio_ms） | 播放队列按 run/turn 记账，barge-in 停源 + 确认 |
| 就绪 | key = settings voice.moss_live.api_key → MOSS_API_KEY 环境变量 | status 增 mossAvailable/mossModel/mossReason（独立于 OpenAI 链）；mode 扩 moss-live（voice_chat_mode 容忍 moss） |
| 设置 | hermes 无 | 「语音」节第三模式 radio + **MOSS API key** 输入（只写不读同规）+ 双链就绪读数 |

字幕语义分流：GPT-Live transcript 是 delta 拼接（pushCaption）、MOSS 是
**全文覆盖**（setCaption）。计费页（/app/pricing）只列 TTS/转写/图像——
**Live 价格未列**（用户"现在不是免费吗"待官方确认；页面无收费项 ≠ 免费）。
vendor 还提供 **pi 作为预适配委托后端**（Option 1：@mossai/mosslive Node 适配
器）与自定义 harness 脚手架（Option 2）——宿主的 Rust WSS 桥 + 既有委托
回路即等价物，不引其 npm 适配器。
**Vendor contract 已对官网逐条核对（2026-11-12，developers.openai.com
/api/docs/guides/live + live-delegation + voice-webrtc.md）——全部一致，
**可接通**：`POST /v1/live/sessions`（body = `{session, transport:{type:"webrtc",
sdp}}`，成功 **HTTP 201** 返回 `{session:{id:"live_…"}, transport:{sdp}}`）；
模型 `gpt-live-1`；数据通道 `oai-events`；事件 `session.started /
session.input_transcript.delta / session.output_transcript.delta /
session.delegation.created / session.thinking.append /
session.commentary.append / session.instructions.append /
session.input_audio.mute / session.close / session.closed` 与宿主桥逐一
对上；**HTTP 请求即建会话，禁止在数据通道发 session.start**（宿主没发）；
**audio.format 必须省略**（SDP 协商，宿主照做）；关闭 = 发 `session.close`
等 `session.closed`（15s 超时与官网示例同值）；client delegation 的
`delegation: {type:"client"}` 与 append 500-token 上限同款。差异仅两处
（无害）：官网 ICE 10s 超时判失败、宿主按 trickle 宽松放行；官网 201、宿主
接受 200/201。
| 层 | hermes | 宿主 |
|---|---|---|
| 传输桥 | `lib/voice-live.ts`（VoiceLiveSession：RTCPeerConnection + `oai-events` + transcript + think/speak/instruct/mute/close） | **`src/lib/voice-live.ts` 逐段移植**（SDP 交换改走 `pi_voice_live_session` IPC）；纯函数单测 13 条（chunkForCommentary/toLiveHistory/delegationPrompt/liveEndedMessage） |
| 服务端 | `tools/voice_live.py`（`POST {base}/v1/live/sessions` + status 端点） | **`src-tauri/src/pi_voice_live.rs`**（pi::http client POST，on_big_stack；单测 6 条：mode 拼法/secret 不泄漏/缺 key reason/session config/空 SDP fail-fast/凭据优先级） |
| 凭据链 | `voice.gpt_live.api_key` → VOICE_TOOLS_OPENAI_KEY 链 | `voice.gpt_live.api_key`（settings.json）→ `OPENAI_API_KEY` 环境变量；**status 永不返回 key**（测试守着） |
| 状态/模式 | `store/voice-live.ts` + voice-engine-rows（chained/gpt-live 单选） | `assistant-ui/voice-live-store.ts`（status 缓存 + 会话态 + 字幕）；宿主单连接无引擎切换面（mode 由 settings.json voice 段定） |
| composer 入口 | 语音钮 + status-stack 字幕 | `assistant-ui/voice-live-panel.tsx`：VoiceLiveButton（composer-side-row）+ 字幕条（听/说状态 + 静音 + 关闭） |
| 委托回路 | use-voice-live-conversation.ts（495 行 + 5 测文件：boundary/meter/rearm/stale-reply/warmup） | **红显待接**（delegation 到达只亮注"委托 agent 未接通"；接线需要 runtime postRun 桥 + 回读捕获，独立一轮） |

实机（CDP）：`pi_voice_live_status` → `{available:false, mode:"chained",
model:"gpt-live-1", reason:"no OpenAI API key (set OPENAI_API_KEY or
voice.gpt_live.api_key)"}`（本机无 OpenAI key——reason 与 hermes 同文）；按钮
在 composer-side-row 渲染；点击红显 reason（不假装能启动）。**配 key 后即为
真 API 会话**：settings.json `voice.voice_chat_mode: "gpt-live"` +
`voice.gpt_live.api_key`（或环境变量 OPENAI_API_KEY）。链式引擎（STT→turn→
TTS）宿主无 STT/TTS 提供方——不渲染假入口。

**委托回路全链路（2026-11-12 续，上一轮的红显拆掉）**。hermes
use-voice-live-conversation.ts 的回复驱动段（:381-462）宿主移植为
`assistant-ui/voice-live-conversation.tsx`（provider 内常驻驱动组件，
PlanReviewCard 模式）：

- **消费委托**：面板 onDelegation → `delegationPrompt()` 折轮 → 停止词判 →
  store.setPendingDelegation → 驱动组件消费：busy 先 `aui.thread.cancelRun()`
  （新请求取代在途 turn——hermes onInterrupt 同语义）→
  `aui.thread.append({ content: [{ type: 'text', text }] })` 提交（官方
  append 通道 = 用户行 + run 全走 adapter）。**宿主适配**：pi 无 per-turn
  模型输入旁路（hermes VOICE_LIVE_TURN_NOTE 只进模型输入）——voiceContext
  以注释块**前置进提交文本**（落库行如实显示，不造假旁路）。
- **回复驱动**（200ms tick）：最后一条 assistant 的 text 部件 →
  `sanitizeTextForSpeech` → streaming 时按句界 `session.speak`（句界 =
  `. ` 边界 + spoken 游标），收尾补尾巴 → 清委托。在途工具名 →
  `session.think("Mirach is working: <tool>. Not done yet.")`。idle 且已见
  运行（或 15s 提交宽限）→ 无语音结果 think 提示 + 清委托。
- **停止词**：`lib/voice-stop-word.ts` 移植（hermes 默认英文表逐字 +
  **中文等价词**——宿主用户语言是中文，"停止/再见/结束对话" 必须同样生效；
  称呼前缀加 mirach；整句判——"停止那个容器" 永不吞）。utterance 1.5s
  安静判定 + delegation prompt 双口判定（hermes 两处同源）。
- **语音净化**：`lib/speech-text.ts` **逐字字节复制**（自包含零 import——
  表格→表头朗读 / 标识符剪枝（#119207）/ code fence / 链接 / emoji）。
- **种子 history**：panel start() 读 `aui.thread.getState().messages` →
  foldTranscriptForSeed → toLiveHistory（文字对话的上下文喂给 live 模型）。
- store 增 pendingDelegation / activeDelegationId + **session 实例注册表**
  （setActiveSession/getActiveSession——面板持 UI 生命周期，驱动组件经此
  读会话命令面，跨组件不走 React ref）。

**接通收尾（2026-11-12 续3）：设置页「语音」节**（上一条"接通条件"变成
应用内两步）。app/settings/voice-settings.tsx：引擎模式单选（chained
红显"STT/TTS 提供方未接通"）、OpenAI key password 输入（**只写不读**——
placeholder 报已配置态，保存后不回显）、模型/音色（留空 = gpt-live-1/marin
默认）、就绪状态读数（真相 = pi_voice_live_status）。数据面 =
pi_voice_live_set_config → pi_settings::persist_voice_live_config
（settings.json voice 段 RMW，同 persist_default_model 通道；api_key
**只写不读**、空串 = 清除、写后回读就绪判定且**永不回显 key**——有测试
守着）。settings-overlay：voice 从占位变实节（IMPLEMENTED_SECTIONS +
render 分支 + nav placeholder 移除）。实机（CDP）：写假 key → 主窗 status
翻转 available:true/mode:gpt-live 且 key 无泄漏 → 清除复位。aui/CDP 陷阱：
设置窗的第二个 WebSocket 连接，CDP 消息字段必须叫 id（自定义名会被协议
静默丢响应——eval 永挂）。
**per-bot 例程真绑定（2026-11-12 续2，RoutinesStubPane 退役）**。pi_cron
Job 加 `bot: Option<String>`（serde default——旧 jobs.json 兼容；**仅归档/
过滤用**——执行参数在创建时由前端从 bot 预设填进 provider/model/prompt，
bot 删除后作业照常跑）。CreateJobInput/UpdateJobInput 加 bot（update 的
`Option<Option<String>>` = Some(None) 解绑）；job_to_wire 投影带 bot。
前端 `hub/bot-subpages.tsx` 的 RoutinesPane = 真面板：作业表（bot 过滤）+
创建（调度自由文本——`parse_schedule` 全语法：间隔/every/N 字段 cron/裸
ISO 一次性/`in 30m`；**"once ISO" 不是合法形态**，错误信息会完整列出）+
立即运行（pi_cron_trigger 同步等整个 run）/暂停/恢复/删除（两击确认）。
bots-pane 的 paneView routines 臂改持 BotPreset 对象（创建要 model/persona）。
实机：创建带 bot=微软 → wire 带绑定 → 列表过滤命中 → 清理干净（IPC 直查）。
aui API 实测：`aui.thread.append` 收 `{ content: [{ type: 'text', text }] }`
（`{ text }` 直接给会 TS2353）；`aui.thread.getState().messages` 常驻可读
（tick 内不用 hook）；MessageState readonly——映射函数签名收 readonly。
门禁 tsc 0 / vitest 759（62 文件）。

Rust 注意：on_big_stack 外层是 spawn/join 错、内层是业务错——双层 Result 用
`and_then(|inner| inner)` 拍平（本轮实测编译错一次）。测试不碰 OPENAI_API_KEY
环境变量（并行竞态）；fail-fast 顺序 = SDP 形状检查先于凭据。

**MOSS 工具面（2026-11-13，交接单"下一轮候选"第 2 项落地；GPT-Live 的已核对
contract 无工具事件——工具面天然限 MOSS）**。协议（platform.moss.cn
/docs/reference/moss-live）：`session.update`（session.tools **整表替换**，
≤128 个）声明 → `response.function_call_arguments.done`（call_id + arguments
JSON 串；async 多带 task_id/revision）→ `conversation.item.create`
（function_call_output）→ `conversation.item.created` 确认 →
`response.create` `{call_ids:[…]}` 续跑；sync/async 同一条回报路径。
**工具集口径（用户定稿"全协议：只读集 + cron 立即跑"）**：host 原生只读集
（get_now / get_session_usage / list_sessions / get_app_state / get_todo_state
/ list_cron_jobs，全 sync+read_only）+ `run_cron_job_now`（async_effect，
pi_cron_trigger 真跑 tool_task 生命周期——超 120s 的作业结果回不到语音，
作业本身照常跑完，description 写明）。**pi 内置工具不透传**（与 run 上下文/
审批耦合，语音场景审批面不可见；SDK execute_tool 只覆盖 JS extension）。
**写类工具同此口径不上**。
- `lib/moss-tools.ts`：声明集 + `validateToolDecls`（name 正则/≤64/唯一/
  非空描述/async_query⇔read_only:true、async_effect⇔read_only:false）+
  执行器（真 IPC：pi_usage_snapshot(range all/7d/30d) / pi_list_sessions /
  pi_get_state（无活动会话 = 上游 Err 走失败输出）/ pi_todo_state /
  pi_cron_jobs / pi_cron_trigger）+ 输出整形（行文优于裸 JSON——模型要转述
  给人听；sessions 截最近 15、cron 截 20、trigger response 截 500 均注明）。
- `lib/moss-tool-flow.ts`：**纯协议态机**（无 DOM/IPC，执行器/传输注入，
  单测覆盖）。call_id 去重（response.done 会重播）；cancel_requested → 停跟 +
  迟到结果丢弃（不强杀执行器，cron 照常跑完）；≤4 并发 / ≤128 会话（含已
  结束，deliverFailure 占位也计入——vendor 侧任务已存在）；120s 超时 =
  交付失败输出后停止跟踪（迟到真结果经 state 守卫丢弃，不重复交付）。
  失败可见（规矩 12）：执行器 throw/超时/限流 → `{"ok":false,error}` 工具
  输出（模型如实转述）+ console.warn + onNotice。
- **有意不做**：客户端发起的 `session.tool_task.revise`/`.cancel`（需要改参
  重跑/撤销 UI，本轮没有——不做死代码；服务端确认 `session.tool_task.updated`
  无动作）。GPT-Live 无工具事件，不加。
- 接线：`MossLiveSession.attachToolFlow()`（start() 前挂；session_attached
  先 announce 再 mic_state）+ `sendRawEvent` 外发通道；
  voice-live-panel moss 臂构造 flow（执行器 = executeVoiceTool，onNotice →
  setError 非致命）。Rust 零改动（协议全走既有 pi_voice_moss_send_text）。
- **实机端到端已通（2026-11-13，mock vendor 全链）**：Rust 桥的
  `voice.moss_live.base_url` 可被 settings 覆盖 → 本地 mock WSS（无依赖手写
  RFC6455：http upgrade + SHA1 accept + 帧 parse/encode，说 vendor 协议子集）
  配假 key 打通整条真链：面板 → MossLiveSession → Rust 桥（WSS 握手 + Bearer）
  → mock vendor → session.update 7 工具整表声明（async 配对正确、
  **update 先于 mic_state**）→ get_now sync 全回报路径（执行器真跑 →
  conversation.item.create → created → response.create）→
  run_cron_job_now（不存在的 id）→ pi_cron_trigger 真调 → IPC Err 如实失败
  输出 `{"ok":false,error:"作业不存在…"}` → 回报+续跑 → cancel_requested
  先于 done → c-3 丢弃（flow 的 notice 经 onNotice→setError 红显可见）。
  **真 key 端到端（模型真调工具）仍待 platform.moss.cn key**（交接单候选
  第 1 项）。单测 33 条（声明自查/回报路径/去重/取消迟到丢弃/限流/超时）
  + Rust 4 条（normalize_base_url）。
- **E2E 排障揪出两个真缺陷（都已修）**：
  1. **pi_voice_moss.rs：无 path 的 base_url → 400 Bad Request**——
     tungstenite 的 request line 原样用 path_and_query，`GET ?model=…` 是
     非法 HTTP（Node/浏览器的 URL 构造器会自动补 `/`，tungstenite 不补）。
     官方端点带 path 所以生产没炸过；本地 mock 一接就现形。修 =
     `normalize_base_url`（host 后无 `/` 时补；带 query 也处理；4 测）。
     **排查法**：连接失败是静默的（onClosed 无红显）→ 先裸调
     `window.__TAURI_INTERNAL__.invoke('pi_voice_moss_open')` 拿 handle →
     send 报"会话不存在" = 连接失败后注册表已移除 → 再经 vite 动态 import
     真 `MossLiveSession`（listen 无模块状态依赖，陷阱 15 不适用）抓
     onClosed reason。
  2. **前端 onClosed 静默吞断线**：panel 的 onClosed 只清态不报错——连接
     失败用户看不见。修 = 红显 `语音会话已断开：{reason}`（用户主动 stop 的
     拆除走 finalized 守卫不会到达 onClosed，不误报）。
- **环境观察（非缺陷）**：E2E 期间系统时钟被前拨 ~15h（get_now 报
  23:56 → 三方核对 WebView2/Node/PowerShell 完全一致）——疑似 Windows
  Time 校时修正 RTC 漂移。get_now 如实报告进程所见时钟，行为正确。
- 测试坑：`.at(-1)` 返回 `T|undefined`，直接 `as {item:…}` 会 TS2352——
  先 `.item` 再窄化；deferred 执行器手控时序时**先结算再探针**（并发上限
  会把未结算的调用全拒掉，128 上限测试必须按 ≤4 分波执行）；
  Runtime.evaluate 里 `import('@tauri-apps/api/event')` 裸说明符解析不了
  （要过 vite 就 import('/src/...') 真模块）。

## 间距/入口对齐轮（2026-11-14，用户三连："机器人栏间距和左侧栏不一样 /
技能页顶部标签跑最顶 / 双工语音入口放项目名右边"）

**方法论照旧**：先 CDP 量文本级矩形（段头文字/行标题/首内容 y/右缘），再改，
改完实测闭环。三个根因与修法：

1. **机器人栏（bots-pane.tsx，宿主组件随便改）**：实测侧栏文字线统一
   x=54（段头/入口/行标题同线）；bots 栏四条线互不相同（工具条标签
   +9.4 / 搜索 +32 / 段头 +50~61 / 行名称 **+89.4**）——行名称离群 = 
   `px-2 + BotFace(34) + gap-2.5 + 14px lead 格` 链。修：
   - BotFace 34→28、gap-2.5→gap-2、**删名称链的 14px lead 格**（状态点改
     绝对定位叠头像右下角，`ring-2 ring-(--surface)` 分色——面板底色令牌
     是 `--surface` 不是 --ui-chat-surface-background）→ 行名称 +62.8 =
     所属段头 61（差 1.8px，此前差 28）；GroupRow 同步（w-[34px]→w-7、
     size-8→size-7、gap-2）。
   - 工具条 `mt-[22px]`：首行行盒顶对齐侧栏入口条首项（新建会话 y=109.8；
     原贴 pane 顶 85 → 差 14+8 两轮微调出 22）。
   - 搜索容器 `pl-[30px]`：文字线 +50.6 ≈ 段头线（原 32）。
   - **段头文字线的 +5px 残差**（类链算 50、实测 55）没有追到底——阶梯差
     ≤5px 视觉一致即收；嵌套段头（未分类 +61）是分区树语义，保留。
2. **技能页标签贴顶（page-search-shell.tsx 镜像不改）**：上游标签行顶距
   `pt-[calc(var(--titlebar-height)+1.5rem)]` 为 hermes 桌面浮动红绿灯留白，
   宿主**从未定义该变量**（只有 overlay-view 在自己子树内联定义——所以
   cron 页（Panel→OverlayView 通道）顶距生效、capabilities（PageSearchShell
   通道）calc 失效 → padding-top 归零 → 标签贴面板顶（y=10，页签胶囊线
   y≈35-58）。修 = panes.css 宿主覆盖
   `.hermes-capabilities-host :has(> [data-tour='page-tabs']) { padding-top: 24px }`
   （标签 y=34 落进胶囊线；:has 实测 WebView2 可用；镜像纯度由 audit-mirror2
   守着，覆盖写在宿主 CSS）。
3. **双工语音入口迁移（用户定稿"项目名右边，像微信语音通话按钮"）**：
   - VoiceLiveButton 从 composer-side-row **迁列头 workspace 行**
     （chat-tab-label.tsx 加 `__row` 容器：项目名 + 钮，gap-10px）；列头
     整体 `pointer-events:none` → 钮组件自带 `pointer-events-auto`。
   - 字幕条（VoiceLivePanel）**留 composer**：钮与字幕条分离挂载，跨组件
     传话走 store——`voiceLiveStore` 加 `error/setError`（原按钮 useState），
     字幕条改无 props 读 store；会话命令面走既有 getActiveSession() 注册表。
   - aria/title 文案中性化（"开始语音会话"/"开始双工语音（GPT-Live /
     MOSS-Live——在设置 → 语音配置）"——原文案"委托 agent 待接线"已过时）。
   - 图标 size-3→size-3.5（列头 25px 项目名旁的视觉重量）。

验收（CDP 实测+截图）：caps 标签 y=34（胶囊线）✓；bots 行名称=段头线
（62.8/61）✓；工具条首行 y=110.5 ≈ 侧栏 109.8 ✓；语音钮在项目名右侧
（workspace 行内，钮 x=项目名右缘+10）✓；控制台零新增错误。门禁 tsc 0 /
vitest 792。**坑**：HMR 时序下 thread.aui 的旧模块会短暂报
`VoiceLiveButton is not defined`（改 import 与改 JSX 两个 HMR 到达之间）——
reload 后即消，不是真引用残留（Select-String 全量复核 0）。

## 引擎核心换 rpi-main（2026-11-14 竖链移植，用户定稿"核心换成
G:\pi-rust-main，不用 pi agent rust 了"，策略选 1 竖链优先）

- **egui 试验田结论先行**（G:\mirach-egui，独立仓库，已重建保留待做）：
  egui 直连 rpi 的竖链（AgentHarness 驱动）+ 样式对齐轮全部打通，但**内存
  地板四组实测证伪了 egui 的内存优势**（空窗 Private：0.37 Vello/wgpu
  D3D12 385.5 / GL 218.6 / 0.32+glow 182.9 / WebView2 空 ~190——本机任何
  GPU 渲染 UI 地板 ~180-220 起，0.37 的 Vello 后端比 WebView2 还重；应用级
  423MB > 打包版 WebView 全应用 321.8MB）。用户看过原型样式差距后定夺：
  egui 删除→重建保留待做，主线留在 WebView。
- **引擎核心交换（本轮主体）**：`pi_session.rs` 全量重写——对话面
  （ensure/open/discard/prompt/prompt_with_content/interrupt/state/
  list_sessions/rename/delete/new_session_with_cwd）换 **rpi-harness
  AgentHarness**；旧 pi 独有面（hub 五面/todo/usage/分支线系/检查点/rewind/
  undo/retry_edit/compact/export/timeline/job 面/bot 会话/模型切换/plan-
  审批模式）**如实降级 Err("rpi 引擎待接：…")**——标红纪律，rpi-main
  v0.24.0 尚无对应能力；分栏 side_* = Err（rpi 非 main lane 只读）；
  session_lineage = Ok(None)（线系条不渲染，非错误）。
- **嵌入法（照 egui 试验田验证）**：**rpi-cli 当 SDK 库**——
  `provider::resolve`（models.json+env key）→ `session::build(&resolved,
  &args, &cwd, false)`（文档原话 "v1 equivalent of TS createAgentSession"）
  → `(AgentHarness, tokio broadcast::Receiver<AgentEvent>, ReloadContext)`；
  prompt = `AgentLane::prompt_text(&self, text, images)`（&self 可共享，
  **须 use rpi_harness::agent_harness::AgentLane**）；流式 = options 的
  BroadcastEmitter → build 返回的 Receiver → **每轮 resubscribe** 排水任务
  转 on_event；中断 = `AgentLane::abort(&self)`；运行时 = **tokio
  multi-thread**（rpi 用 tokio，旧 asupersync/16MiB 大栈/AbortHandle/
  spawn_blocking 深递归机制全部退役）。
- **AG-UI 协议面 100% 不变**（前端零改动）：agui.rs 只换 ①AgentEvent
  import 源（pi::sdk → rpi_agent）②map_agent_event 变体映射（rpi
  AgentEnd 无 error 字段——RUN_ERROR 由 prompt Err 的 POST 分支承担；
  RetryScheduled 新事件 → CUSTOM "provider_retry" 观察面；其余
  TEXT_MESSAGE_CONTENT/THINKING/TOOL_CALL_*/CUSTOM tool_execution/
  STEP_FINISHED/RUN_FINISHED 形状逐一保持）③图片转换不变（AguiImage →
  rpi ImageContent 在引擎内做）。**分栏 side_* = Err 如实上屏**。
- **降级清单（rpi-main 追平后逐项接回）**：hub 花名册五面 / todo 重放 /
  usage 聚合（pi::stats 无 rpi 对应）/ 分支线系 / 检查点+rewind / undo/
  redo / retry_edit / compact / export_session_html / timeline_markers /
  job 面 / create_bot_session / set_model+thinking（重建 harness）/ plan-
  审批模式 / 审批卡桥（before_tool_call + ApprovalRegistry——本轮工具
  直接执行，审批卡不出现，已记降级）/ get_messages 水合（Err——重放面
  待写）/ messageCount（诚实 null）。
- **依赖并存**：vendored pi_agent_rust 0.8.0 保留（pi_cron.rs 自开会话
  用）+ rpi-cli/rpi-agent/rpi-ai/rpi-harness path-dep
  `../../pi-rust-main/crates/*`——两引擎并存至迁移完成（迁移完拆旧）。
  **path-dep 工作区成员从外部工程可行**（egui/mirach 双实测）。
  **【已终结】同日晚「pi_agent_rust 整体删除」轮拆除——见下节。**
- 待办（rpi-main 侧追平后）：hub/todo/stats/分支/审批桥/水合重放/分栏
  多 lane。rpi 会话目录 = `<workspace>/.rpi/sessions/<sanitized-cwd>/
  *.jsonl`（默认 workspace = USERPROFILE，工作区选择面后续接列头）。

## pi_agent_rust 整体删除（2026-11-14 单引擎定稿，用户"删除所有的pi agent rust，改用rpi"）

- **vendor/ 目录已删**（src-tauri/vendor/pi_agent_rust，~49MB / 数千文件，
  git 全量 D）；Cargo.toml 的 pi path-dep 与 asupersync 一并移除，新增
  **rpi-tools** path-dep（`ExecutionEnv`/`OsExecutionEnv`——rpi-harness
  skills loader 的 env 参数）。同步上游的脱敏补丁、session_index.rs
  `.read(true)` 补丁随依赖一起退休。
- **compile 清理轮**（pi dep 摘除后 19 错 → 0）：
  - **pi_capabilities**：`OsExecutionEnv` 在 **rpi_tools::os_env**（不在
    env 模块）；`load_all_skills` 改走共享列举运行时
    （`pi_session::list_runtime`，OnceLock\<PiRuntime\>——rpi 的
    skills/prompt loaders 都是 async，tokio::fs 底座）；skill_dirs/
    harness_prefs_path → Result 传播（pi_paths::agent_dir 可失败）；
    重复 load_all_skills 定义删（上轮遗留）；诊断 json 换 rpi
    SkillDiagnostic 形状（`code.as_str()`，message/path 是 String）；
    pi_read_skill 的 `file_path` 是 String（无 .display()），source 从
    file_path 推导；测试 `KNOWN_TOOL_NAMES` →
    **`rpi_cli::session::BUILTIN_TOOL_NAMES`**（file 组补 "docs"，
    DEFAULT_ENABLED_TOOLS 同步 + 注释改为"UI 默认组开关"语义——rpi 工具
    过滤未接线前此表不进引擎）。
  - **pi_resources**：重写 = rpi-harness `skills::load_skills` +
    `prompt_templates::load_prompt_templates`；旧 pi settings.json 的
    extensions/packages/enableSkillCommands 字段 **rpi schema 没有**
    （rpi 扩展面 = cdylib 插件 ABI，无 settings 路径清单）——如实去掉
    （findstr 实测无前端消费者，仅注释提及）。
  - **pi_cron**：**路径面改 Result**（cron_dir/jobs_path/executions_path/
    job_output_dir/sessions_dir → `pi_paths::agent_dir()?` 传播；
    CRON_DIR_OVERRIDE 测试短路保留——rpi 无旧 pi 的 Known Folder 坑）；
    `run_in_session` 重写 = rpi-cli `resolve(job.provider/model)` +
    **`Args.session_id = 文件 stem`**（rpi ByExactId 契约"文件以给定 id
    命名"→ 落盘路径与调用方 session_path 严格一致）+ `Args.session_dir` =
    cron sessions + `build(cwd=workdir||current, trusted=workdir.is_some())`
    + `AgentLane::prompt_text` + **TurnEnd 排水抓最后一条 assistant**
    （`AgentMessage::as_assistant` → `Content::text_only`）；assistant_text
    同函数（error_message 追加语义保持）。落盘由 rpi durable session 自管，
    旧 save_and_index 手动钩子无对应物。
  - 小修：pi_settings `ModelsConfig` → `rpi_cli::config::ModelsConfig`
    （rpi-runtime 再导出，rpi_ai::types 没有）；pi_keys 重复 PathBuf 导入
    删；pi_voice_moss 未用 on_big_stack 导入删；**pi_engine_version 的
    include_str 换源**——vendor 清单删除后编译期嵌入改指 rpi 工作区根
    Cargo.toml（`../../../pi-rust-main/Cargo.toml`；rpi-cli 是
    `version.workspace = true`，真值在根 `[workspace.package]`，解析器
    收下该节名；include_str 相对**源文件**而非 Cargo.toml，三层 `../`）。
    注意 **vendor 删除后 Cargo.lock 要重新解析**（metadata 触发重解析，
    pi 系 ~200 条目剪除 + rpi-tools 系补入）；本地 target 里 pi 的
    陈旧 fingerprint 也随之过期（进程内已清）。
- **死代码清零**（13 处旧消费者随引擎消失）：**真删** =
  `flush_active_session`（rpi 逐条落盘，无 flush 概念）、
  `pi_paths::cron_sessions_dir`（与 pi_cron::sessions_dir 重复）；
  **allow(dead_code) 留接线点**（全部带注释）= UiBridgeHandle（事件转发
  待接）/ 审批注册表 register+cleanup+UiAnswer 字段（§7-5 面，rpi 无
  extension_ui_handler 产出面）/ AskRegistry pending+cleanup /
  persona_prompt_for_session（SOUL 注入点）/ persist_default_model（模型
  切换已降级）/ 工具过滤链 session_enabled_tools→enabled_tools_for→
  enabled_tools_for_session + skills_prompt_for_session（rpi 工具过滤/
  资源注入待接回）。
- **门禁**：cargo check **0 错 0 警**；cargo test **117/117**（cron 29 +
  capabilities + agui 40 + 全量回归）；tsc **0**（前端零改动——AG-UI 面
  100% 保持）；vitest 未跑（本轮无 TS 改动，git status 只动 src-tauri +
  AGENTS.md）。

## rpi 插件库接入（2026-11-14，用户"插件全部用上，有mcp，用插件和pkg解决"）

- **插件库在哪**：`G:\pi-rust-main\website\data\packages.json` = rpi 官方
  扩展目录（10 个核心 crate + **22 个已发布扩展**），crates.io 发布 +
  GitHub `pi-rust/rpi-package` 分发预编译 cdylib（per-package release，
  `rpi-extension.json` v1 清单 + sha256 校验 + 目标三元组字段，绝不从
  资产名猜——`prebuilt_extensions.rs` 协议）。安装命令 = `rpi install
  <crate>`，落点 = `~/.rpi/agent/extensions/*.dll`——**session::build 的
  默认扫描目录**（`load_extensions`：trusted → 项目 `.rpi/extensions` +
  全局；untrusted → 仅全局。mirach 走 Args::default() + untrusted =
  全局目录必扫）。宿主侧零改动（规矩：用户明令不动）。
- **引擎侧修复（G:\pi-rust-main，非 git 树——改动只在磁盘，本节即存档）**：
  ①`cdn.rs::download_one` 加 **300s per-request 超时**——共享安装 client
  的 15s 总超时掐断 >15s 的 archive 下载，reqwest 报成
  "error decoding response body"（curl 同 URL 200/2.5MB 实证网络无罪）；
  ②`prebuilt_extensions.rs` 安装 client 15s→**60s**（GitHub TLS 握手在
  弱网下间歇 >15s，"error sending request" 集群）。尺寸上限 + sha256
  仍是完整性守卫，超时只影响传输耐心。
- **安装结果（rpi.exe v0.24.0 本地构建，ABI v4）**：22 个扩展中 **21 个
  入库**，loader 探针（`%TEMP%\rpi-ext-probe`，rpi-extensions::load_one
  直载 + register + 收 registry）**21/21 全部 OK**：
  - **rpi_mcp_adapter**（MCP 四件套 `mcp_request/mcp_call/mcp_list/
    mcp_resource`，stdio + Streamable HTTP 持久连接）——**MCP 面回归**；
  - rpi_todo（`todo` 工具+命令——宿主状态面板的 todo_list.v1 数据面）、
    rpi_plan_mode（plan_mode_start/complete）、rpi_ask_user（ask_user）、
    rpi_subagents（delegate_task）+ rpi_orchestrator（subagent/plan/
    dispatch）、rpi_goal、rpi_codegraph（8 工具）、rpi_permissions +
    rpi_permission_gate（审批钩子面）、rpi_lens（code_lens）、
    rpi_websearch、rpi_webfetch、rpi_im_message（飞书/Lark）、
    rpi_langfuse（score/prompt/trace）、rpi_acp（编辑器接入面）、
    rpi_providers（DeepSeek/OpenRouter/llama.cpp 目录）、rpi_ui_adapter、
    rpi_web_extension（RPC 宿主工作区；DLL 名与 crate 名不同：
    `rpi_web_extension.dll`）、rpi_btw + rpi_run_stats（命令面）。
- **待入库 1 个**：`rpi_voice`（终端语音扩展——mirach 有自己的
  MOSS/GPT-Live 桥，非关键；**archive 是全库最大件**，弱网 300s 也没拉完
  ——好窗口跑 `rpi install rpi-voice` 即可，幂等）。GitHub 直连间歇不通
  （坏窗口整批清单 443 连不上；21 个都是好窗口进的）。
- **对宿主的传导路径（零改动原理）**：插件工具进 session 后经 rpi
  AgentEvent 流出 → agui.rs map_agent_event 的 TOOL_CALL_*/CUSTOM
  tool_execution → AG-UI → 前端工具呈现层照常渲染。todo/plan-mode/
  ask_user 等降级面从**引擎工具**回归，宿主 UI 面仍待接（status 面板的
  sidecar 分派已就位）。`rpi install` 用的本地 rpi.exe =
  `G:\pi-rust-main\target\release\rpi.exe`（engine 同源 ABI v4；crates.io
  的 0.9.0 发布线与本地 0.24.0 开发线不同，**别用 cargo install rpi-cli
  装旧版**——ABI/配置语义可能漂移）。
- **补装进度**：22 官方 + README 追加的 codemode/background-tasks/server/
  node/edit-diagnostics 里——`rpi-codemode`/`rpi-server`/`rpi-edit-diagnostics`
  已入（探针 24/24 绿）；`rpi-node` **不是扩展**（无 cdylib 目标，是可执行
  件，适用"rpi 引擎待接"以外的排除）；`rpi-background-tasks` 上游未发
  预编译（rpi-extension.json 缺，`--build` 撞 crates.io DNS 坏窗口）、
  `rpi-voice` 大包弱网未拉完——两者都在好窗口补 `rpi install <name>` 或
  `--build` 即可。

## 降级面接线第一轮（2026-11-14 晚，用户"为什么不分子智能体做"→ 3 子代理并行）

- **模型面（pi_session.rs）**：`list_models` 接 rpi models.json
  （`rpi_cli::config::load_models_config` + `provider_to_models` →
  `{models:[{provider,id,name}]}`，前端 hermes.ts:546 消费形状）；
  `set_model`（已配置集里精确找 `rpi_ai::Model` → `AgentLane::set_model`
  → `persist_default_model` → model_line；顺序先切换后写盘，注释写明两态
  取舍）；`set_thinking_level`（`rpi_cli::args::parse_thinking_level` +
  `AgentLane::set_thinking_level`，不写盘并注释理由）；`state()` 的
  provider/modelId/thinkingLevel 改读 harness 实值（get_model /
  get_thinking_level——构建期快照在 set_model 后必过期）。
  **实证坑（重要）**：`persist_default_model` 原写 snake_case
  `default_provider/default_model`——**rpi Settings 是
  `rename_all = "camelCase"` 且无 snake alias**（settings.rs:3 注释原文），
  写盘成功但 rpi 完全读不到 = 新会话仍用旧模型（"模型选择是假的"复发
  路径）。已改 camelCase 并清旧 snake 键；前端三处同步：composer-wired
  双键读、providers-settings / settings-overlay 的键组数组改 camelCase
  优先；settings-overlay 的压缩/重试键组同样 camelCase 优先（rpi
  RetrySettings/CompactionSettingsJson 全 camelCase）；rpi 无对应字段的
  旧键（max_delay_ms / failover* / compaction.mode / 顶层 compaction_mode）
  注明"写入惰性"。
- **MCP 管理面（pi_mcp.rs 重写，876 行含 9 测试）**：全局
  `~/.rpi/agent/mcp.json`（顶层 `mcpServers`，与 rpi-mcp-adapter 的
  configPath 格式一致）list/upsert/remove 真实现（read-modify-write +
  pi_settings 原子替换 + 坏文件拒绝覆盖）；项目级 `<cwd>/.rpi/mcp.json`
  只读合并（同名项目级覆盖全局并出 warning）；**test_server 永不
  ok:true**——只做配置合法性校验（stdio command 可解析/PATH+PATHEXT、
  http URL 语法），错误文案指向"真实连通性请在会话内用 mcp_list/mcp_call"
  （宿主进程无法驱动引擎侧适配器，ok:true 就是乐观撒谎）。
  前端 bridge.ts/hermes.ts 补 error 透传（原来丢弃 ok:false 的原因）。
  命令名实为 `pi_mcp_remove_server`（非 delete），保持不变。
- **扩展/包管理面（pi_extensions.rs + pi_pkg.rs 重写）**：`pi_extensions`
  扫 `~/.rpi/agent/extensions`（判据照抄 install.rs 的 is_dynamic_library）
  + 反序列化 `~/.rpi/agent/native-packages.json`
  （`rpi_cli::install::InstalledNativePackage`，schema 零漂移）；
  旧 wire 8 字段 + abi/repository/target/size/mtime；手工 dll 照实列
  （registered:false，不编造 version）；`pi_pkg_list` = 全局登记表 +
  项目 `<cwd>/.rpi/packages.json`（**实查路径：不是
  .rpi/packages/packages.json**，上游 packages.rs:793 读外层）；
  install/remove/update 保留 Err 但文案准确（rpi install / rpi package
  link / rpi extension update；宿主不代跑 exe、不手改登记表——越信任
  边界）。pkg-manager.tsx UI 同步新行形状。
- **门禁**：cargo check 0 错 0 警 / cargo test **138**（117 基线 + mcp 9 +
  extensions/pkg 11 + 并发余量）/ tsc 0 / vitest 全量跑（本轮末）。
- **已知遗留**：①前端 toMcpServersMap 保存时丢条目 timeout/headers
  （编辑器层）；②plugins-tab 的 isDesktopRelevantPlugin 恒 false，扩展行
  不进该标签页（后端数据真、UI 过滤）；③set_model/set_thinking_level 需
  活动会话（无会话 → Err，规矩 12）；④thinking 档位不写盘（rpi
  save_settings 无读-改-写入口，会清未覆盖字段）。

## 模型页「模型目录」报错实锤与修复（2026-11-14 深夜，用户截图）

- 截图里的 **"rpi 引擎待接：模型目录（…尚无对应能力）"是旧构建残留**：
  该 unavailable 分支已在 915178f 删除（list_models 接真）。用户实际
  运行形态 = `vite preview --outDir %TEMP%\mirach-dist --port 1430` +
  `src-tauri\target\debug\mirach-harness.exe`（devUrl=1430，vite.config:7
  与主工程 1420 错开）——**改完必须三步才上屏：重建 dist（vite build
  --outDir %TEMP%\mirach-dist）→ cargo build → 重启 app**。另外本机
  debug 二进制**没有 CDP 9222**（9222 是旧 conf 的 additionalBrowserArgs），
  别再拿 cdp-probe 判定页面。
- **真缺口 1：API 模式不落盘**。rpi 没有协议自动检测——`ProviderConfig.api`
  缺省 = anthropic-messages，`openai-completions` / `openai-responses`
  必须显式（rpi-runtime/src/config.rs:201-215）。原表单"pi 无 apiMode
  配置——此控件不持久化"是旧 pi 时代假设：**OpenAI 兼容端点保存后会静默
  走 Anthropic 协议**（请求必失败且难查）。已改：表单 apiMode 可点选并写
  `entry.api`（选项值 = rpi 合法字符串；默认 openai-completions——本页
  定位就是"兼容 OpenAI 的端点"；编辑回显缺省 api 的条目显示
  anthropic-messages，与 rpi 推断一致）。
- **真缺口 2：pi_endpoint_validate 仍 Err**。已接真：宿主 reqwest
  GET `{base}/models`（去尾斜杠、可选 Bearer、20s 超时）；**HTTP 成败
  = 测试结论**（ok/status/models/message 如实返回，不抛 Err），只有空
  URL/非 http(s) 才 Err（规矩 12 的分界）；模型表解析兼容
  `{"data":[{id}]}` / `{"models":[{id}]}` / `{"models":["…"]}` 三形状；
  +2 单测。表单「测试」按钮可用。
- **端到端探针**（`%TEMP%\rpi-ext-probe\src\bin\models-probe.rs`）：表单
  形状 JSON → `load_models_config` + `provider_to_models` →
  `axet-proxy`(api=openai-completions) 正确映射 OpenaiCompletions；
  无 api 条目 → AnthropicMessages（rpi 缺省语义）——表单写盘与引擎解析
  形状对齐实锤。
- **环境实锤**：`~/.pi/agent/models.json` = `{"providers": {}}`（旧时代
  就是空表），`~/.rpi/agent/` 只有 extensions/registry——用户从未配过
  模型；截图里的 axet-proxy/gpt-5.4 是待新增。想用模型：设置 → 模型 →
  自定义端点填表保存（现在会正确写 api 字段 + 写 defaultProvider/
  defaultModel）。
- 门禁：cargo check 0 错 0 警；cargo test **140**（+2 pi_login）；tsc 0；
  dist + debug 二进制已重建、app 已重启。

## 设置页白屏 + 「关于」旧标签（2026-11-14 深夜，用户"设置页打不开了"）

- **白屏根因：OAuth 清单 wire 形状**。前端账号区读
  `setOauthProviders(r.providers)` 再 `.map`（providers-settings.tsx:240/
  341）；rpi 迁移降级版 `pi_oauth_providers` 错发**裸数组** `[]` →
  `r.providers === undefined` → `undefined.map` 抛
  "Cannot read properties of undefined" → 设置窗口整窗白屏（bodyLen 31）。
  旧 dist 里后端还是 `{providers:[...]}` 真形状所以此前没炸；重建 dist 后
  暴露。**已修**：返回 `{"providers": []}`（前端无入口可点 = 现状真相）。
  **教训：降级实现也必须保留旧 wire 形状**，否则前端渲染链整窗崩。
- **"pi agent rust 怎么没法删除"= 「关于」区硬编码旧引擎名**：
  settings-overlay.tsx:2049/2061 写死 `引擎 pi_agent_rust {version}`，
  引擎早换 rpi → 显示 "rpi 0.24.0"。已改标签为 `rpi`（version 来源 =
  pi_engine_version → rpi 工作区根 Cargo.toml）。注：G:\pi_agent_rust-main
  （265MB 上游源码树，未进 git）仍在磁盘上——仓库内的 vendor 已删干净
  （git 零引用），那个目录要不要删由用户定。
- **会话列表噪音修复**：`list_sessions` 在 `<workspace>/.rpi/sessions`
  不存在时原先 Err（控制台 "会话列表读取失败 os error 3"）；目录不存在 =
  从没跑过会话（正常态）→ 返回空数组，其它 IO 错误照常传播。
- **调试入口**：debug 构建 CDP 在 **9223**（tauri.conf.json
  additionalBrowserArgs，不是 9222）；`%TEMP%\cdp-settings-probe.mjs`
  可连目标抓 console/exception + DOM 摘要（Node ≥22 内置 WebSocket，无需
  ws 依赖）。白屏类问题先看 `Runtime.exceptionThrown`。
- 门禁：cargo check 0/0；cargo test **140**；tsc 0；dist+二进制重建、app
  重启（设置窗 bodyLen 31 → 35177 实证恢复）。
- **「发现模型」接真（同日续）**：rpi 引擎自身**不发现**（ModelsConfig
  只认显式 `models[]`；目录 = 内置 + models.json）。但 OpenAI 兼容端点的
  `GET {base}/models` 就是标准发现面：表单勾选「发现模型」→ 保存时先
  `pi_endpoint_validate` 探测 → 全量 id 写进 `provider.models`（按 id 保留
  既有逐模型配置：contextWindow 等）；探测失败**中止保存且错误可见**，
  并提示"取消勾选可只存默认模型"（不静默退化）。添加模型的三个入口：
  ①表单+发现（推荐）②表单不勾发现（只写默认模型一条）③模型页的原始
  JSON 编辑器直编 models.json。

## 真机端到端验证 + 单写者租约修复（2026-11-14 深夜，用户"在模型里试一下"）

- **实测全绿**（DS / cnkey.win / deepseek-v4.1-flash-1017）：设置表单
  填 → 保存 → `~/.rpi/agent/models.json`（`api: "openai-completions"` +
  apiKey + models[]）与 `settings.json`（`defaultProvider`/`defaultModel`
  camelCase）**由 UI 正确写出**；聊天发消息 → 引擎 resolve → 真实回复
  上屏（输入 41 tok / 总计 20563 tok）。UI 驱动方式：CDP 9223 →
  `Runtime.evaluate` 原生 value setter + input 事件填表、`[data-slot=
  "composer-send"]` 点击发送（**Enter 不触发发送**，assistant-ui 走按钮）。
- **真 bug：`agui_run` 每次 POST 都 `open_session(同一路径)`** → rpi 单
  写者 writer lease 冲突（"Failed to acquire writer lease … already
  held"），第二条消息必挂。修复：`PiEngine::is_live_session(path)` 守卫
  ——已是活动会话就复用、不重建 harness（agui.rs 主柄分支）；锁中毒 Err
  传播。**教训：rpi 会话单写者，任何"按路径重开"的代码都要先查在场态。**
- 遗留小项（同轮已修）：编辑器模型钮显示 "Select model" 的根因 =
  `composer-wired.tsx` 只认英文 `'no active session'`，后端真实文案是
  中文 **「无活动会话」** → 永远走"其它失败"分支 return，settings 默认
  模型回填从不执行。已改为两种文案都认；实测 trigger 显示
  `deepseek-v4.1-flash-1017`。**教训：跨语言错误文案匹配是雷区，宁可
  优先结构化错误码；至少中英双认并注释来源。**
- **发现模型端到端实证**：`GET https://cnkey.win/v1/models` → 200，2 个
  模型；编辑态表单不回显密钥 → 新增 **`pi_discover_models`**（服务端在
  apiKey 留空时从 models.json 借用已存密钥，JSON Pointer 转义）；UI 勾
  「发现模型」保存 → models.json models[] = flash + flash-1017（按 id
  合并既有配置），结果提示"已保存（发现 2 个模型）"；刷新后选择器两个
  都在、trigger 显示当前模型。
- 调试资产：`%TEMP%\cdp-fill-settings.mjs`（填表+保存）、
  `cdp-fill-discover.mjs`（发现+保存）、`cdp-send-click.mjs`（发消息+
  抓回复）、`cdp-verify-model.mjs`（trigger/选项）、
  `cdp-settings-probe.mjs`（console/异常）。刷新设置页会回到「账号」节，
  填表前先点导航「自定义端点」。

## 全 SDK 接线轮（2026-11-14 夜，3 子代理并行：会话树/设置页/用量）

- **致命陷阱：`Runtime::block_on` 不能在 tauri async 命令线程上直接调**
  （2026-11-14 实锤，表现为"点会话/新建会话没反应"）：tauri async 命令跑
  在 tokio runtime worker 上，直接 block_on 引擎 runtime 会 panic
  `Cannot start a runtime from within a runtime`，命令 promise 永不
  resolve。**修在 `PiRuntime::block_on` 一处**：检测
  `Handle::try_current().is_ok()` → 把 future 搬到独立线程
  （`thread::Builder` 16MiB + `spawn_scoped`，可借用、无需 'static）再
  block_on；`F: Send + F::Output: Send` 是代价。agui 早用 spawn_blocking
  线程绕开了这个坑，IPC 命令层漏了。**新增任何"命令层直接 block_on
  引擎"的代码前先想这条。**
- **会话面接真（pi_session.rs）**：`pi_get_messages`（rpi
  `find_entries_on_branch` + MessageEntry → hydrate wire）、`compact`
  （AgentLane::compact）、`sessions_usage` / `state.messageCount`（**会话
  文件行扫描**：harness.get_stats() 在恢复会话上实测恒 0）、`export_session_html`
  （rpi_cli::export；写临时文件再读回）、`fork`（JsonlSessionRepo::
  fork_typed + ForkOptions::Branch + release_writer_lease）、fork 点、
  兄弟分支（按旧 pi 语义自投影）、`switch_branch` / `retry_edit`
  （navigate_tree）、`session_lineage`（parent_session_id 反查路径）、
  时间线标记（ModelChange/Compaction 条目）。rewind/undo/redo/checkpoint
  保留 Err（rpi 只有条目级 label 与 durable 执行日志，无会话回退内核，
  文案已改准确）。
- **单写者租约二次实锤**：`open_session` 现在自带 `is_live_session` 守卫
  （同路径已是活动会话直接复用返回 id）——IPC 的 pi_open_session / 前端
  切页签 / bot-launch 全部受益；agui 的守卫保留。
- **pi_list_sessions 三修**：①会话根与引擎同源（settings.sessionDir 优先，
  原来硬编码 HOME 路径）；②跳过 `*.jsonl.progress.jsonl` 边车（原来当
  会话列出空 id 幽灵行）；③name/messageCount 走 rpi 只读快照
  （`JsonlSessionStorage::read_snapshot` + Session::get_name；原来只读首行，
  set_name 是 fact 条目不在 header，重启后名字/条数全丢）。实测
  messageCount 4 / 3 行列表无幽灵。
- **设置页补齐 rpi 全选项（settings-overlay.tsx +860 行）**：新增
  defaultThinkingLevel / hideThinkingBlock / thinkingBudgets /
  scopedModels / steeringMode+followUpMode / httpProxy / cdnBaseUrl /
  streamIdleTimeout / httpIdleTimeout / sessionDir / skillDirs+promptDirs+
  extensionDirs / defaultTools；TUI 专属（keybindings/editorPaddingX/
  terminal.*/quietStartup 等）明确跳过并注释理由；修正 compaction:null
  被误报"段不是 JSON object"的老 bug。**rpi settings 全表见
  G:\pi-rust-main\crates\rpi-cli\src\settings.rs（38 个字段，camelCase，
  无 snake alias）**。
- **用量聚合（pi_usage.rs 全量重写）**：扫 `~/.rpi/sessions/**/*.jsonl`
  行级聚合（按 provider/model、UTC 日、工具结果），wire 与旧 pi 形状
  零漂移；实测 41075 tokens/2 turns/favoriteModel DS。vault_sources 照
  df701a4 的纯 CLI 探测移植（bw/op）。OAuth/ask 保留 Err + 准确文案
  （OAuth 需加载扩展注册表 + rpi-extensions 依赖；ask 由插件工具提供）。
- **门禁**：cargo check 0 错 0 警 / cargo test **151**（140 + 会话树 3 +
  用量 8）/ tsc 0 / vitest **792**；真机 CDP 实证：new/open 秒回、
  hydrate 4 条（user/assistant 交替、tool 块保留）、fork 点 2 个、
  session usage 41075、state.messageCount 4。

## 插件生态深挖轮（2026-11-15）：对话框桥 / 状态投影 / 新检查点插件

- **插件对话框接真（ask_user / 权限确认）**：`ReloadContext`（session::build
  第三返回值，原先当 `_reload` 丢弃）里的 `ui_dialog: UiDialogMailbox`
  存进 HarnessLive 并立即 `try_attach_with_generation()`（不 attach 插件
  fail-closed）。`pi_ask_pending`/`pi_ask_response`/`pi_pending_approvals`/
  `pi_extension_ui_response` 全部改接邮箱：
  - 取用 = `take_pending_filtered(形状谓词)` 循环（ask 与 confirm 互不吞）；
    `is_pending(id)` 剪掉已答/超时条目。
  - 应答形状按插件源码契约（rpi-ask-user: `{values,kind}`/`{values,value,
    text,kind:input}`；permission-gate: `{values:[title]}`，answer 首值
    eq_ignore_ascii_case("yes")）。
  - discard/切会话：旧邮箱 `cancel_all()` + 清注册表。
  - 前端 ask-cards/approval-cards 改 **1s 轮询**（插件对话框不走 AgentEvent
    流——旧的 CUSTOM ask_request 信号在 rpi 下永不发生）。
  - **真机 E2E 闭环**：模型调 ask_user → 卡片（今日菜单/米饭/面条）→ 点选
    提交 → 插件回传 → 模型回复「你选择了：米饭。」（124 tok in / 9 out）。
- **插件状态投影（pi_plugin_state.rs）**：插件用 `AppendEntry` 写 custom
  条目，宿主投影只读：
  - `pi_todo_state` ← rpi-todo `customType="todo-state"`（`{todos:[{id,
    text,done,status}],nextId}`）→ `todo_list.v1` wire（pending→open /
    in_progress / completed→done），取当前分支 seq 最大一条；坏条目 Err。
  - `pi_mode_state` ← rpi-plan-mode `customType="plan-mode"`
    `{active,plan}` → `planMode` planning/off；approvalMode/planPending
    如实 null（rpi 无审批模式概念/无待审计划面）。
  - hub/job 保留 Err 且文案准确：subagents/orchestrator 状态只在插件进程
    内存（源码实锤无 AppendEntry/SetStatus）；background-tasks 未装且条目
    wire 缺字段（禁止编默认值）。
- **新插件 `rpi-checkpoints`（用户"没有的新做插件引入"）**：源码
  **G:\mirach-plugins\rpi-checkpoints**（cdylib，只依赖 rpi-plugin-sdk +
  serde_json；931 行，5 单测），DLL 已装 `~/.rpi/agent/extensions/
  rpi_checkpoints.dll`（探针：OK abi=4 tools=[checkpoint_mark,
  checkpoint_list, checkpoint_rewind] commands=[checkpoint]）。
  - mark = AppendEntry `customType="checkpoint.v1"` `{version,id,label,
    leafId,createdAt}`；list = GetSessionBranch 读分支条目（真读，非内存）；
    rewind = NavigateTree 跳**检查点条目 id**（不是 mark 前的 leaf——否则
    检查点被甩到旁支、list 再也看不到），校验 status=completed + 叶指针回读。
  - **rewind 在轮次内必失败**（lane_busy，宿主规则）：模型调用解释失败并
    提示在空闲提示符执行 `/checkpoint rewind <id>`；插件命令面就是这个入口。
  - **undo/redo（文件变更回滚）做不了**：rpi 无 FileMutationRecorder，
    任何 ABI 都读不回编辑前文件内容——插件源码模块头已写明范围外。
  - 真机 E2E：模型调 checkpoint_mark + checkpoint_list → 条目落盘 ×2、
    list 返回两处检查点、UI 正常渲染。
- **两个真 UI bug（用户实报）**：
  1. **Duplicate key toolCallId 崩渲染**：多工具调用回合里同一 id 的
     `tool_execution start` 到两次（SSE 重连重放/水合叠加）→ assistant-ui
     `useResources` 抛 Duplicate key 整窗炸。turn-actor 归约器改为**合并
     既有部件**（保留 result、合并 args/toolName）并 console.error 可见。
  2. **两个刷新钮**：MessageActions 的「重新生成」(↻) 与 regenerate-menu
     的「换模型重新生成」同为 RefreshCw → 后者改 **Shuffle** 图标 + 中文
     tooltip；**时间移到操作条末尾**（原先夹在按钮中间）。
- **成本展示删除（用户要求）**：消息页脚「费用 $0.0000」行与 composer 上方
  的 CostMeter 面板（`$0.0000 this run / $0.0000 session`）整体移除——
  rpi 的 usage.cost 恒有值（未配 models.json 价目恒 0）。cost-bridge 数据面
  保留（将来配价目/恢复展示随时可用）。
- **门禁**：cargo check 0/0 · cargo test **164** · tsc 0 · vitest **793**。

## 待办清零轮（2026-11-15）：bot 会话 / 子代理实证 / 三项不可做实证

- **bot 会话接真**：`create_bot_session` 从 Err 改为真实现——新增
  `build_harness_with(cwd, session_path, provider, model)`（resolve 带
  provider/model 覆盖；`build_harness` 委托它），再
  `set_system_prompt` + `AgentLane::set_active_tools` → 作为活动会话；
  命令层 `pi_create_bot_session` 照旧 rename 成 bot 名。真机实测：
  注入 SOUL「只回复'机器人已就绪'」→ 会话回复正好是「机器人 已就绪」；
  sessionId 返回、provider/model 覆盖生效。
- **子代理能力实证通过**：`delegate_task`（rpi-subagents 插件）——
  rpi-cli 的 `extensions_actions.rs:689` **实现了 RuntimeActionHost::
  child_agent**（trait 默认是 Err "not supported"），所以模型真能派子代理：
  实测模型回「子代理返回结果：2（completed，1 轮）」。**hub 花名册 UI
  仍不可得**：child 状态在 rpi-cli 进程内（`ChildAgents` 是 pub(crate)，
  无 AppendEntry/SetStatus），宿主没有任何读取面——保留 Err 是事实。
- **background-tasks 插件：上游包不可用于本引擎（实证）**：无预编译
  （rpi-extension.json 缺）；`rpi install rpi-background-tasks --build`
  源码编译 **5 个错**（E0061/E0133/E0277/E0425）——该 crate 针对的
  rpi-plugin-sdk 版本与本地 v0.24.0 不兼容。等上游更新前无解。
- **OAuth：无可用路径（实证）**：rpi-cli auth.rs 只有交互式 TUI
  （`run`/`run_with_extensions`，无 begin/exchange/poll 嵌入 API）；
  宿主桥 `rpi-extensions::oauth::request_oauth` 需要**已注册的 OAuth
  provider 插件**，而 rpi-package 没有 OAuth provider 扩展（24 个已装
  插件里也没有）——桥接代码会是死代码。凭据走 env key / models.json
  apiKey（设置页已覆盖）。保留 Err + 准确文案。
- **分栏 side / undo/redo：引擎结构性不可做（实证）**：rpi 非 main
  lane 的 `LaneHandle` 一律拒绝 run 操作（只读视图），side_prompt 无法
  实现；undo/redo 需要 FileMutationRecorder（rpi 全仓无此概念，任何
  ABI 都读不回改动前文件内容）。两者保留 Err + 准确文案。
- **门禁**：cargo check 0/0 · cargo test **164** · 真机：bot 会话、
  delegate_task、ask_user、checkpoint 四个插件面全部闭环。

## Duplicate key 崩溃的**两条**成因（2026-11-15，第二条晚到一轮）

用户两次报 `聊天渲染出错：Duplicate key toolCallId-… in useResources`：
1. **SSE 重连重放**：归约器只记录 lastEventId 从不比较 → 同一 seq 事件二次
   应用。修法 = 归约入口 `id <= 已应用游标` 整事件丢弃（console.warn）。
2. **水合/流竞态**（序号去重挡不住）：切会话/挂载时先 `pi_get_messages`
   水合（历史里已有该 toolCall 部件），而 SSE 是 **150ms 轮询**——水合前
   已产生、水合后才投递的 `tool_execution start` 再挂一份 → 同一
   toolCallId 两个部件。修法 = **投影幂等**：toolCallId 是自然键，部件已
   存在则整事件跳过（console.warn），不合并、不改写既有部件（result 由
   后续 end 事件填）。**这不是兜底**：事件流 at-least-once（重放 + 水合
   双源），幂等应用是协议契约；上一版"合并 + 静默"才是掩盖，已按用户
   要求删除。
   - 排查启示：`useResources` 只看**部件键**，任何"同一 id 出现两次"都炸；
     新增任何"从第二个源补状态"的路径（水合、插件投影、重放）都必须
     按自然键幂等。

## MOSS Live 真机协议（2026-11-15，key 配置后 E2E 实锤）

- **官方参考**：`https://platform.moss.cn/docs/reference/moss-live`（HTML 里
  内嵌协议表，可直接 WebFetch/Invoke-WebRequest 抓，不用 JS 渲染）。
- **握手顺序（缺一步就"聆听中但说话没反应"）**：
  `attach_session`（`delegation:{type:"client"}`）→ **`media.mode`
  `{binary_protocol:"tagged-v1"}`** → `mic_state {enabled:true}` → 上行
  二进制 `0x00 + PCM16 16kHz mono`（每个 WS binary 帧一个 0x00 前缀）。
  **不声明 media.mode 时服务端静默忽略所有二进制音频帧**（连接保持、
  不报错）——这是真机"说话没反应"的根因（已修 lib/moss-live.ts 的
  session_attached 分支）。可选 `video.state {source:"camera"}`（视频），
  `media.configure` 可改格式（默认 PCM16 16k 上行 / 48k 下行）。
- **下行**：文本事件 `action`（`input.transcript.updated/done`、
  `response.audio.started/context`、`response.audio.done`…）；二进制
  **无前缀** PCM16 48k（桥 base64 后 `moss-live://audio`）。持续发静音帧
  （官方要求，vad 靠连续性）；播放中保持采集支持 barge-in。
- **实测链路**（PowerShell 复刻同协议 + 合成语音）：补 media.mode 前 0
  事件；补后 `input.speech.started → input.transcript.updated(流式) →
  done → response.audio.started → 二进制音频块`。应用内 CDP：mic
  getUserMedia 正常（3 个输入设备）、btoa 帧持续产生；`pi_voice_live_status`
  `mode:moss-live/mossAvailable:true`。
- **key 落点**：`~/.rpi/agent/settings.json` 的 `voice.moss_live.api_key`
  （只写不读）+ `voice.voice_chat_mode:"moss-live"`。

## 构建工具换 huacnlee/cargo fork + egui 组件库调研（2026-11-14）

- **huacnlee/cargo fork 已装**（v0.102.0-9，基线 cargo 1.101.0）：替换
  `~/.cargo/bin/cargo.exe`，旧 rustup 代理保留为 `cargo.rustup.exe`。核心
  能力 = 每项目一个共享构建目录（`~/.cargo/targets/<name>-<hash>`，按主
  .git 键控，全 worktree 复用）+ registry/git 依赖全机编译一次（shared-deps）
  + 自清理 GC（闲置 1 天/总量上限）+ nightly Cranelift。**已实测**：fork-smoke
  构建落共享目录 ✓；mirach-harness 全量 check 入共享缓存（shared-deps
  3.4GB + 项目 1.15GB），增量 check 32.6s ✓。
- **安装事故与修复（重要）**：①rustup 的垫片（cargo/rustc/rustdoc/clippy 全
  家）是**同一二进制的硬链接**——直接 Copy-Item fork→cargo.exe 会**写穿硬链
  接**污染 rustc.exe 全家（特征：`rustc -V` 打印 cargo 版本）。修复 = 全部
  垫片从 `cargo.rustup.exe`（改名保留的原件）Remove+Copy 重放。**手工装
  fork 必须用 Staged Move-Item 而非 Copy-Item**。②fork 的**后台自动更新器**
  首跑把 cargo.exe 截断成 0MB——已永久禁用（User env
  `CARGO_FORK_AUTO_UPDATE=0`）。③最终用官方 install.ps1 打补丁（跳过下载步
  骤、用本地已验证资产）安装——其 Staged Move-Item + Restore-Rustup 垫片舞
  步才是正确姿势。④rustup 代理每次运行**自动修复垫片**——fork 就位后任何
  rustc/rustup 调用都可能把 cargo.exe 写回代理（huacnlee fork 自身如何长期
  保持 cargo.exe = fork 未深究，出问题重跑 install.ps1 即可）。
- **egui 组件库调研（用户问"有没有 dockview/assistant-ui 类"）**：
  dockview 类 = **egui_tiles**（rerun 出品，树形 tiles/tabs/拖拽/grid，
  生产级）+ egui_dock（仅二分）+ grimdock（2026-05 新）；assistant-ui 类
  **无对应物**——markdown = egui_commonmark(+extended)，chat widgets 有
  egui-components（gpui-component 移植）可看，对话流本质手写。清单已同步
  mirach-egui AGENTS.md 路线图口径。

## 内存排查轮（2026-11-14，用户："加了机器人和双全工的语音，运行内存暴涨
了很多"——点名两模块）

基线：渲染进程 Private 330MB / JS 堆 133MB / DOM 1340 节点（对照 11-10 记录：
冷启动 WS 392MB / 堆 112MB——堆 +21MB 属正常区间，"暴涨"发生在**语音会话
运行中/后**，代码审查锁定两处真泄漏 + bots 侧无泄漏）：

1. **moss-live.ts playQueue 只增不减（主泄漏，会话期间线性增长）**：下行
   音频每帧 push `{AudioBufferSourceNode, AudioBuffer}`，**只有 barge-in
   （stopPlaybackFor）摘队**——`onended` 只发确认不摘队、`response.audio.done`
   只读不清。AudioBuffer = 48kHz float32，1 分钟语音 ≈ 11.5MB 永久保留，
   长会话涨数百 MB。修 = **onended 自摘**（按 source 身份 filter）+
   `doneRuns: Set` 记账——completed 确认语义从"done 事件当下看队列"改为
   "done 记账 + 每次 self-摘队后复查"（原实现当下队列还有未播帧会**漏发
   playback.completed**，顺带修掉的协议缺陷）；teardown 补 doneRuns.clear()。
2. **voice-live.ts armSpeakingProbe 重臂不拆旧（边缘泄漏）**：'track' 事件
   每次到达都 new AudioContext，只覆写 `this.audioContext`——旧 ctx 不关
   （音频线程 + MB 级），finish 只关最后一个。多轨/重协商场景累积。修 =
   `disarmSpeakingProbe()`（interval + analyser.disconnect + ctx.close +
   lastSpeaking 复位），armSpeakingProbe 先拆再建；finish 改调同一方法。
3. **顺手删死字段**：MossLiveSession.`readonly audio = new Audio()`——
   MOSS 播放走 WebAudio（playbackCtx），该元素零消费方（grep 全树），每
   会话白造一个元素。

**bots 侧审查结论：无泄漏**（逐项）：SectionDialog 的 pushEscapeLayer/
dispose 配对（L1369-1372）；窗口监听均成对 removeEventListener；bot-face
= SVG（blobatarSvg 字符串，非 canvas）+ hermes createBudgetedLoop 预算化
rAF 时钟（idle → dormant 停 rAF，teardownCaches 存在）；stores 无无界数组
（groupChats log 用户驱动且小）；dockview 开合 = addPanel/removePanel 真
卸载。voice-live.ts 其余清理链完整（transcript 2000→1500 封顶 / finish 全
拆 / speakingProbe 封顶）。
**排查过排除的**：runtime.tsx SSE onerror 只记日志+连接态投影，重连走
EventSource 原生背退（无手写循环）；moss-tool-flow records 有界（≤128）；
moss 上行 uplinkBuf 按帧聚合（mute 时早退不积累）。
门禁 tsc 0 / vitest 792。**验证口径**：playQueue 修复逻辑经代码推演+
tsc（音频回放路径需要真 vendor 音频帧，mock E2E 未覆盖 binary 下行——
真 key 端到端时顺带验证）。

**"变成 700 多"的实测归因（同日晚些）**：渲染进程 WS 852MB / Private 835MB /
JS 堆 588MB（1 小时前 133）→ `HeapProfiler.collectGarbage` 后仍 566MB（真
滞留）→ 20s 空闲分配采样仅 448KB（**没有活跃增长源**）→ bot-face 时钟重入
守卫核对（`window.__hbFaceClock` wake 复用，无对手 rAF）→ **重启 exe 后堆
110MB 稳定、渲染进程 Private 253.5MB（-580MB）**。结论 = 本轮马拉松 dev
会话的 HMR/reload 滞留（十几轮组件补丁 + 多次 Page.reload + 面板反复开合；
dockview 重初始化 + assistant-ui/XState 树按补丁重建是两个滞留大头），与
11-10 的"HMR 累积，重启即回落"同签名，**dev 态现象，打包版无 HMR 不存在**。
排查法（可复用）：`HeapProfiler.collectGarbage` → `performance.memory` 分
滞留/垃圾 → `startSampling/getSamplingProfile` 排活跃分配 → 重启对比。
**dev 工作流建议**：长会话多补丁后定期重启 exe；heap 异常先重启再归因。

**打包态实测 + "全应用 100MB"方法清单（2026-11-14，用户问"怎么才能全应用
100MB 以内，Tauri 不是占用低吗，怎么比 Electron 还高"）**：
- **同一 exe 只换前端产物（vite build → 静态服务）实测**：JS 堆 110→**25MB**
  （-77%）、主渲染 Private 264→**147.6MB**、全应用进程树合计（递归）**321.8MB**
  = host 8.6 + browser 30.9 + **renderer 140.2** + GPU **112.7** + utilities 28 +
  conhost 1.4。dev 态损耗（未打包 250 ESM 模块/13.8MB 源/11.5 万 scopes/
  react-refresh）占当前数字近一半。
- **"Tauri 占用低"的真相**：轻的是 Rust 侧 + 打包体积（不带 Chromium/Node
  二进制）——host 8.6MB 就是那一半；Windows 上 UI 跑 WebView2 = 完整
  Chromium，内存与 Electron 同量级。系统共享的只是 WebView2 **二进制**
  （磁盘），每个 app 独立 user-data-dir → 独立 browser/GPU 进程实例，**内存
  不共享**。GPU 进程 112.7MB 是下一个大头（合成器，随窗口/内容伸缩）。
- **全应用 ≤100MB 的方法清单（按现实性）**：
  1. **WebView2 低内存模式**：wry 0.57 已有 `WebView::set_memory_usage_level
     (Normal|Low)`（→ ICoreWebView2_19::SetMemoryUsageTargetLevel，官方空闲
     瘦身/可挂起渲染器），但 **tauri 3.0.0-alpha.4 / tauri-runtime-wry 三层
     均未透传**（grep 零命中）——实现路径 = `with_webview`（webview/mod.rs
     L173，文档即 webview2-com controller 示例）直调 COM + 空闲检测（无输入
     + 无活动 run 5min → Low，交互即 Normal）。**唯一不换架构能逼近 100MB
     的路径**（预计闲时 ~150-200；隐藏+TrySuspend 更低）。
  2. 页面子树懒加载：模块数/代码/上下文/字符串四桶同步缩（capabilities/
     cron/bots/review 全静态 import）。
  3. 换原生 Rust UI（egui/iced/Slint）：全应用 40-80MB 真可达——但 = 重写
     整个前端栈（assistant-ui/dockview/xterm/shiki 全弃），产品形态级决定。
  - 结论：**"用着的全应用 100MB"在任何 webview 架构下不可达**（browser+GPU+
    utilities ≈ 170-180MB 架构死数）；"闲时 100MB"只能靠 1。
- 实验陷阱：1430 曾被漏杀的 vite dev 占着（命令行形态 `vite.js --port 1430`
  与 `vite --port 1430` 不同，按 CommandLine 正则匹配漏掉）——打包态测量前
  必须确认 1430 owner 是 preview 不是 dev（Get-NetTCPConnection OwningProcess
  + Win32_Process CommandLine 双查）。实验后遗留状态 = exe 跑在 preview
  （打包前端）上；恢复 dev = 起 vite dev 再重启 exe。

**"256 是什么"拆解（同日，用户追问主渲染进程构成）**：HeapProfiler 快照
自算 175MB self（276 万节点）+ 非堆 ~150MB。堆构成：**(native) 96MB（33.4
万对象 = Blink 对 1551 DOM 节点 × 3041 CSS 规则 + 大量自定义变量的 C++ 侧
伴生存储——样式体系的功能性成本，非泄漏）** / strings 20MB（47.6 万条）/
code 17MB（250 个 dev 模块字节码，源码 13.8MB）/ Object+Array ~24MB
（6531 FiberNode）/ scopes ~3MB（**11.5 万条**——dev ESM 每函数作用域一个）。
非堆 = GPU/图像字体缓存/网络/WebView2 内部。**三层结论**：①这是完整
Chromium 总账单（空白页对照：渲染器 18.8MB + 共享进程 ~200MB 地板）；
②dev 放大器 = 未打包 ESM + 无 tree-shake（打包版降 30-50%）；③能压的 =
页面子树懒加载（capabilities/cron/bots/review 全静态 import → 动态，预计
渲染 264 → ~200-220MB）。用户记忆的"8MB" = Rust 壳进程（今天闲时 9.3MB，
没变过）；壳与 WebView 是两类进程，Task Manager 分行显示。

## 宿主插件体系 + 多环境连接 + pi 包管理（2026-11-07）

用户："将hermes的多环境配置配合pi本身的pkg，做成插件，完整复刻"。
**设计全文与源码锚点 = `docs/HANDOFF-multi-env-pkg.md`**（hermes connections
registry 逐行核对 + pi PackageManager pub 面 + 宿主插件体系设计），实现
按文档清单落地：

### 插件体系（`src/contrib/` 三文件）

- **`types.ts`**：`Contribution { id, area, source?, title?, render?, data? }`
  + `HarnessPlugin { id, register(ctx) }` + `PluginContext { register,
  storage, onDispose }`——hermes `contrib/types.ts:25-51` /
  `contrib/plugin.ts:181-194` 最小复刻。
- **`context.ts`**：`createPluginContext`（贡献 id 自动 `plugin:<id>:` 命名
  空间 + source 印 `plugin:<id>`——hermes :348-375 同语义）+
  `activatePlugin`（跑 register → 按 area 索引的贡献表）。
- **`plugins.ts`**：bundled 注册表（静态 import，首批 mirach-connections +
  mirach-pkg），`activateBundledPlugins()` 幂等聚合；注册失败 console 可见
  贡献缺席（hermes runtime-loader 错误隔离同语义——不是能力边界）。
- 贡献区首批两个：`settings.page`（设置页导航项）+
  `bots.roster.grouping`（花名册按连接分组的数据贡献）。按需扩区。

### 连接注册表（`pi_connections.rs` + `contrib/mirach-connections/`）

hermes `connection-registry.ts` v2 模型的宿主移植（数据面 Rust + UI
connections-registry.tsx）。存储 `~/.pi/agent/connections.json`（pi agent
目录 = 宿主真实数据目录；pi_cron 同 precedent）。

- **不变量**：local 恒在不可删（删 primary 重定向 local）；label 大小写
  不敏感查重；remote/cloud 按 URL 查重（normalize 尾斜杠）；ssh 按
  `user@host:port#profile` 查重；kind 创建后固定（hermes 同规则）。
- **真假分界**（用户："可以做假ui，但是标红显示"）：local = **真面**
  （test 走引擎快照读取——`state.inner().clone()` 解出 Arc 再搬进
  on_big_stack，State<'r,T> 不是 'static）；remote/cloud/ssh = 条目/表单/
  持久化全真，**test 返回 `{ok:false, stub:true}`** → UI 红显"远端 gateway
  未接通"。token 暂不入库（tokenSet 恒 false；接入 pi_vault 属后续）。
- 设置页消费（`settings-overlay.tsx`）：SectionId 加 `` `plugin:${string}` ``
  动态臂 + 插件集成组 items 由贡献填充 + render 分流（activeSection 以
  `plugin:` 开头 → 查贡献表 render）。NAV_GROUPS 静态定义不动——消费点改
  ALL_NAV_GROUPS/ALL_NAV_ITEMS（含插件页的合并版）。

### 包管理（`pi_pkg.rs` + `contrib/mirach-pkg/`）

直调 vendored `PackageManager` **blocking** 变体（npm/git 子进程在大栈线程
跑）——install/remove/update/list + add/remove_package_source（源列表落
settings.json 只走上游 :881-926 官方通道，宿主不自己读写）。**全真实数据**。
**类型坑**：`PackageFilter` 无 Serialize——entry_to_json 手拼四键（形状
稳定的 Option<Vec<String>>）。

### 实机验证（settings 独立窗口 CDP 直测）

`?win=settings` 是独立 CDP target（`win=settings` URL 参数分派）——导航含
「连接」「包」两项（插件集成组从空态变有货）；连接页渲染 + 添加远端连接
+ 注册表持久化 + 清理全通；包页渲染 + 空态。IPC：connections list/save/
remove/test（local 真测/remote stub）+ pkg list 全通。

### 机器人页接缝（花名册按连接分组）

`BotPreset` 加 `connectionId?: string`（缺省 = local）；`bot-launch.ts` 对
非 local 连接的启动返回 false（红显"归属远端连接——gateway 未接通"）；
`bots-pane.tsx` 在 connections.length > 1 时按连接分块（local 头正常色、
远端头红显"未接通"）；`bots-dialog.tsx` 加"创建在连接上"选择器
（connections.length > 1 才显示 + 远端标红提示）——hermes create-dialog
:641-671 "Create on connection" 同位。**单 local 连接时与之前的 UI 零
差异**（无多余分组头/选择器），多连接才浮现。

## 设置页新增两节（2026-10-26）：个性 / 使用统计

### 个性（基础设置 → 个性）

openhuman 的 `PersonaPanel` 全量移植（`app/src/components/settings/panels/PersonaPanel.tsx`
343 行 + `panels/persona/` 四个文件）。落点：

| 面 | 上游 | 宿主 |
|---|---|---|
| 身份（显示名/描述） | redux-persist 的 `persona` slice | `lib/persona-store.ts`（zustand + localStorage，键 `mirach:persona`，上限 80/500，**超限拒绝不截断**） |
| 角色（SOUL.md） | core RPC `openhuman.workspace_file_{read,write,reset}` | `pi_persona_read/write/reset`，文件 = **`~/.pi/agent/SOUL.md`**，上限 256 KiB，缺失回落 bundled 默认（`isDefault: true`） |
| 注入 | core 自己读 | `create_session_opts` 把内容喂 `SessionOptions.append_system_prompt`（**追加**，不覆盖内置提示——覆盖会丢工具使用契约） |

`personaSections.ts` / `personaTemplates.ts` 是**逐字复制**的纯函数（无损 splice
受管小节 + 六个角色种子文本）。改这两个文件前先看上游有没有同步。

**不要**把身份两字段写进 SOUL.md：它们是"应用里怎么显示助手"的界面字段，
进 SOUL.md 就变成模型输入了。

### 使用统计（安全与数据 → 使用统计）

ZCode `AppUsagePanel` 的移植。ZCode 的用量页有两个 tab，**只有一个能移植**：

| tab | 上游数据 | 宿主 |
|---|---|---|
| App Usage | 本地 session 聚合 | ✅ `pi_usage_snapshot(range)`（pi `stats::aggregate`），概览条 + 52 周热力图 + 按天趋势 + 按模型占比 |
| Coding Plan | 云端 monitor API（订阅额度/重置时间/权益） | ❌ 宿主没有订阅账户与该端点。页面底部如实说明，**不渲染 0 冒充** |

**不可得字段返回 null，UI 隐藏对应格子**（不是 0）：pi stats 不记录
`avgTimeToFirstTokenMs` / `avgTurnDurationMs` / `toolErrorRate` /
`modelErrorRate` / 会话时长。`by_day` 也不带 model 维度，所以没有
"每日按模型"图（ZCode 那张图的数据宿主拿不到）。

**图表不引新依赖**：上游用 recharts（ZCode 自己也要 lazy 隔离它的
decimal.js-light 启动副作用）；宿主用内联 SVG 折线 + 横向堆叠条，
配色照 `appUsageChartPalette` 的 6 色。

## 技能与工具：hermes SkillsPage 的完整移植（2026-10-26）

用户："左侧栏的技能与工具完全复制 hermes 的" + "选 2（完整版），做成一个插件
集成 rust 的" + "独立页面（同 hermes）" + （纠偏）"hermes 是直接换了对话区，
你再看下逻辑"。

### 形态：替换对话区，不是新开面板

hermes 的 `/skills` 是**顶级路由**（`web/src/App.tsx:166` `"/skills":
SkillsPage`）——点侧栏「Skills」**替换对话区**，聊天不可见。宿主第一版做成了
面板栏新开标签页（错），第二版改成 dockview `workspace` 组件内的视图开关：

- `main-view-store.ts`：`view: 'chat' | 'capabilities'`；
- `main-workspace-pane.tsx`：按 store 切换 `AssistantThreadPane` 与
  `CapabilitiesPane`；
- 回到聊天的路径（与 hermes 导航同语义）：侧栏点会话行（resume →
  `showChat()`，钩子在 thread-list 的 `onClickCapture` resume 分支）、
  侧栏点「新建会话」。

**聊天保持挂载只隐藏**（`display:none`，包装层可见时 `display:contents`）：
流式 run 运行在 AssistantThreadPane 里，卸载会拆掉流 UI；hermes 嵌入式形态
下 ChatPage 同样常驻（`App.tsx:148` "Chat is rendered persistently"）。

### 数据面：pi_capabilities.rs（Rust 写面）

hermes 的数据面是 REST（`/api/skills`、`/api/tools/toolsets`）；宿主换成 IPC：

| hermes | 宿主 | 备注 |
|---|---|---|
| `getSkills`（name/description/enabled/category） | `pi_capabilities` | pi 无 per-skill 开关 → 宿主存禁用集 |
| `toggleSkill` | `pi_set_skill_enabled` | 落 `~/.pi/agent/harness-capabilities.json`（不进 settings.json——那是 pi 的 schema） |
| `getToolsets` | `pi_capabilities` | **pi 没有 toolset 概念** → 宿主把 `KNOWN_TOOL_NAMES`（tools.rs:5607）按语义分 17 组 |
| 工具集启停 | `pi_set_toolset_enabled` | 映射到 `SessionOptions.enabled_tools` |
| SkillEditorDialog | `pi_read/write/delete_skill` | 落 `~/.pi/agent/skills/<name>/SKILL.md`；校验规则逐条照抄 `resources::validate_name/description`（pub(crate) 拿不到，复刻 + 常量同源） |
| Hub 浏览（技能市场） | **本地技能目录**（2026-11-25） | 不再拉 hermes 公共远端快照；`getOfficialSkills` = `pi_skills_search`（随包 `src-tauri/skills-catalog/`：hermes optional-skills 22 分类 / 139 技能），安装/卸载 = `pi_skill_install` / `pi_skill_remove`（详见「2026-11-25 技能市场 = 本地技能目录」节） |

**技能提示由宿主渲染**（这是"技能开关"能生效的唯一位置）：pi 的
`SessionOptions.skills_prompt` 是宿主提供的字符串（`sdk.rs:399`，pi 自己不扫
skills 目录；ACP 同款 `acp.rs:1825`）。链路 = `load_skills`（pi 原生 loader，
语义零漂移）→ 按禁用集过滤 → `format_skills_for_prompt`（`resources.rs:1365`）
→ 建会话时喂 `skills_prompt`。

**工具集的双向语义**（实测踩坑）：组启用 = (在默认集 且 不在禁用集) 或 在
显式启用集。只存禁用集一个列表的话，opt-in 组（memory/media/browser/
computer/github/python/security/skills/subagent）永远开不了。无任何开关时
会话**不传** `enabled_tools`（让 pi 用自己的默认集，升级自动跟上）。

### 守卫（pi_capabilities.rs tests，5 条）

- `every_pi_tool_belongs_to_a_toolset`：pi 加新工具而分组表漏掉 → 失败；
- `default_toolsets_match_pi_cli_default`：默认组覆盖必须精确等于 pi CLI 的
  `--tools` default_value（cli.rs:538，逐字）——多一个 = 用户没开就有额外
  能力，少一个 = pi 默认能力被静默砍掉；
- opt-in 开关双向语义 / untouched prefs yield None / session tools 两向合成。

### 前端

`capabilities-pane.tsx`：左分类栏（筛选头 + 全部/工具集/浏览中心 + 分类计数）
+ 右三视图（技能行带开关/编辑/删除、工具集三列卡片网格、hub 不可用说明）+
顶栏（`enabledOf` 计数 + 搜索 + 刷新）+ SkillEditorDialog +
ToolsetConfigDrawer。分类用 pi 的 `source`（user/project/package）聚合——
hermes 的 category 是它技能库的元数据，pi 没有，不编造。

原 `pi-resources-dialog.tsx`（只读三 tab 浮层）已删除——两个入口必然漂移。

## 定时任务：hermes cron 的自包含移植（2026-10-31）

用户："A 能做成插件集成吗，能的话直接开始"。核实后：**能，但形态是
"自包含模块"而不是 pi 扩展**——理由见下，这条结论不要再重新论证。

### 为什么不是 pi 扩展

| 形态 | 能否承载 | 依据 |
|---|---|---|
| pi 扩展（QuickJS） | ❌ | 扩展生命周期**绑会话**：`ExtensionRegion` 归 `AgentSessionHandle`，`sdk.rs:3586` 的 `has_extensions` 要求该会话传了 `extension_paths`；会话结束扩展就停。调度器必须**无会话时**触发——根本矛盾。宿主也**一个扩展都没加载**（`src-tauri/src` 里 `JsExtensionRuntimeHandle::start` 零调用）。 |
| 宿主前端插件系统 | ❌ 不存在 | `src/contrib/` 只有 `.gitkeep`；没有 contribution registry / routes 区域 / 插件 API。hermes 的 `contrib/wiring.tsx`（1,446 行注册表）没移植。 |
| **自包含模块** | ✅ | 独立 `pi_cron.rs` + 独立 `pi_cron_*` IPC + 独立存储 + 独立面板。可整体摘除。 |

### 文件落点

| 面 | 路径 |
|---|---|
| 后端（全部逻辑） | `src-tauri/src/pi_cron.rs`（存储 / 调度解析 / tick / 执行 / 蓝图 / IPC） |
| 前端页面 | `src/hermes-mirror/app/cron/`（上游 6 文件逐字复制） |
| 前端侧栏区 | `src/hermes-mirror/app/chat/sidebar/cron-jobs-section.tsx` |
| 数据面适配 | `src/hermes-shim/api/cron.ts`（REST → IPC） |
| 宿主挂载 | `components/panes/cron-pane.tsx` + `hub/sidebar-cron-section.tsx` |

### 五条硬约束（每条都是实测踩出来的）

1. **线上形状必须是 snake_case**。Rust 内部 `Job` 是 camelCase（jobs.json
   可读），但镜像来的页面读 `job.schedule_display`（`index.tsx:144`）/
   `job.next_run_at`。`job_to_wire()` 是投影层——**不要**给 `Job` 加
   `rename_all = "snake_case"`（那会让已有 jobs.json 读不出来）。不投影的
   表现是"频率/上次/下次"全显示 `—`。
2. **tick 必须先持久化推进再执行**（at-most-once，上游
   `scheduler_tick.py:160` 同款）。中途崩了重启不能重放。
3. **运行权守卫按作业隔离**（`RUNNING` 内存集合）。手动「立即触发」走
   IPC 线程池、ticker 走自己线程，两者能同时选中同一作业。跳过 ≠ 失败：
   `RunOutcome.skipped` 不写 `last_status`、不进台账。
4. **执行用独立会话**（`SessionOptions.session_dir` = `<cron>/sessions`），
   绝不能碰用户的 `PiEngine` 活动 handle。
5. **测试必须用 `CRON_DIR_OVERRIDE`**（`with_temp_cron_dir`），不能只改
   环境变量：`Config::global_dir()` 在 Windows 走 Known Folder API，
   改 `USERPROFILE` 无效；只改 `PI_CODING_AGENT_DIR` 会出现"作业进临时
   目录、pi 会话进真实 `~/.pi`"的半隔离（实测污染过
   `~/.pi/agent/cron/sessions`）。

### 有意的裁剪（代码里都有注释，不要当缺陷修）

- **投递只有 `local`**：宿主没有任何消息平台适配器（Telegram/Discord/
  Slack/Email/bot-chat 全无），`getCronDeliveryTargets()` 如实只返回一个。
  蓝图的 deliver 槽也因此只列 `local`（列了平台就是下拉框里点不动的项）。
- **monitor gate / wake gate 脚本闸门未做**：依赖 hermes 的 script 沙箱语义。
- **无 profile 多路复用**：宿主单配置。
- **无跨进程锁**：单进程单 ticker（hermes 的 flock 是为 gateway + CLI 并发）。

### 蓝图：16 个全部实现（2026-10-31 补）

**先前的裁剪是错的**，已推翻：我曾以"上游蓝图指向它自己的技能库"为由返回
空数组，但核实后 16 个里只有 5 个带 `skills`（morning-brief /
important-mail / weekly-review / price-watch / competitor-watch），其余 11 个
是纯 prompt 模板。正确处理：

- **16 个全部照抄**（key/title/description/category/schedule_template/
  prompt_template/slots/tags 逐字），落在 `pi_cron.rs::blueprints()`。
- **只去掉 `skills` 字段**，把那 5 个蓝图里"跑某个技能的过程"改写成
  **自包含指令**（每个都有一行注释写原文怎么说的）。这样蓝图可用，
  也不假装技能存在。
- **修正一个上游数据 bug**：`competitor-watch` 的 `recurrence` 槽是
  `weekdays` 类型（options = everyday/weekdays/weekends），上游却把默认值
  写成 `"monday"`——上游自己用默认值填槽也会抛
  `unknown recurrence 'monday'`。改成 `weekdays` 并在代码里注明。

**两条硬约束**（有测试守着）：

1. **每个蓝图用默认值都必须填出可解析的调度**
   （`every_blueprint_fills_with_defaults_and_parses_as_schedule`）。这条
   守着"模板引用了不存在的槽"与"拼出来的 cron 不合法"。
2. **`hydration-move` 必须用小时字段步长**，不能用分钟字段 `*/90`——
   上游注释（`blueprint_catalog.py:408`）明说 cron 的分钟步长会按小时回绕，
   `*/90` 与 `*/120` 都退化成每小时。

前端零改动：镜像来的 `index.tsx` 已经在读 `getAutomationBlueprints()`，
`blueprints.tsx` 的 `BlueprintSlotControl` 已支持四种槽类型。

### 补了 4 个上游 zh 缺失键

`lastRunFailed` / `editJob` / `runAgain` / `overdueSince`——en 有 zh 没有，
缺失时界面中英混排（实机看到 "Last run failed: / Edit job / Run again"）。
按规矩 1 的 i18n 三件套例外补齐，位置在 `i18n/zh.ts` 的 cron 段。

## 模型选择必须是"真的"（2026-10-26 修）

用户报："无论选哪个用的都是之前设置的，甚至不在模型选择器里的模型"。
两个独立成因，都已修：

1. **`pi_set_model` 只切当前会话，不写回默认值**。新建会话走
   `create_agent_session`，模型来自 `settings.json` 的
   `default_provider/default_model`。不写回 → 用户选的模型只活到本次会话
   结束；旧默认值若已失效（provider 不在 models.json），pi 回落到内置目录
   第一项 —— 于是"选哪个都用之前那个，甚至不在选择器里"。
   **修法**：`PiEngine::set_model` 切换成功后调
   `pi_settings::persist_default_model`（读-改-写 settings.json，只动这两个
   键，其余字段原样保留）。无活动会话时也写回（用户意图仍然有效）。
2. **`pi_list_models` 传 `None` 当 models_path**，只列内置目录——
   用户在设置页自定义的 provider（models.json 的 providers 表）在选择器里
   根本看不到。**修法**：传 `default_models_path(&Config::global_dir())`。

前端两处配套：无会话时读 `pi_get_settings` 的默认值显示（不退回
`models[0]`）；切换失败的错误上到工具栏（此前只进 console，用户看到的是
"选了没反应"）。

## beui 组件：本地副本与上游的关系（2026-10-23 核对）

**先查事实，再改组件。** 设置页那轮"为什么和 beui 不一样"的结论：

1. **`animated-sidebar.tsx` 从来没下载过**。`6ffe097` 那笔提交只拉了 17 条
   registry（tabs/theme-toggle/bouncy-accordion/animated-toast-stack/
   animated-number/number-ticker/digit-swap/popover/tooltip/context-menu/
   file-tree/shared-layout-bg/select/input/breadcrumb/date-range-picker/
   alert/color-picker），没有 sidebar。此前设置页左导航是**手写 CSS 复刻**。
2. **已下载的有一半被裁过/漏文件**（用 `https://beui.dev/r/<name>.json`
   逐文件比对得出）：
   - `tabs.tsx` 381 行 vs 上游 672 行——丢了 `icons="selected"` 图标弹簧、
     **方向键/Home/End 导航**、roving tabindex、panel 注册、tracked pill
   - `select.tsx` 少 80 行，且 **`use-listbox.ts` / `use-on-open.ts` /
     `use-row-cursor.ts` 三个 hook 根本没下载**
   - `shared-layout-bg.tsx` 少了 `onFocus`/`onBlur` 段 → **键盘焦点不驱动
     pill**（鼠标有、键盘没有）。已按上游补回。
   - `lib/ease.ts` 是**有意**重写的（读 CSS 令牌 `--beui-spring-*`，
     令牌唯一源头），不要"同步"回上游字面值。

**核对脚本思路**（不要凭印象判断"是否和 beui 一致"）：拉
`https://beui.dev/r/<name>.json`，对 `files[].content` 与本地逐文件做
规范化行集比对，输出 `IDENTICAL / DIFFERS(reg-only, local-only) / MISSING`。
`animated-sidebar` 的 registry 依赖是 `clsx / lucide-react / motion /
tailwind-merge`，`registryDependencies: []`。

**落地裁剪的口径（用户 2026-10-23 定）**：页面级骨架与陷阱删掉，菜单结构
与动效全留。已删：`AnimatedSidebarProvider`（收起状态机 + **Ctrl/⌘+B 全局
快捷键劫持**）、`AnimatedSidebar`/Rail/Inset/Header/Footer/Trigger/Close、
`MobileSidebar`（`createPortal` 抽屉 + **body 滚动锁** + 焦点陷阱 + inert）、
折叠态分支（icon rail / `--sidebar-width-icon`）、`useIsMobile`。
保留：`Group` / `GroupLabel` / `GroupContent` / `Menu` / `MenuItem` /
`MenuButton` / `MenuSub` / `MenuSubItem` / `MenuSubButton` +
`layoutId` 滑动 pill + `clip-path` 子级 stagger + `whileTap` 按压。
本地扩展 props：`sectionId`（渲染 `data-section-id`）、`tabIndex`（roving）、
`activePillClassName`（见下条），以及 2026-11-23 的 `sharedHover` /
`sidebarRow`（见下条）。

**2026-11-23 滑动悬停块两处修正（用户实报）**：

- **设置页左栏可展开节支持再点收起**：`settings-overlay.tsx` 的
  `collapsedSubmenus`（`Set<SectionId>`）——再点当前选中的可展开节 = 收起；
  切节 / ↑↓ / 深链 `mirach:settings:section` 走 `activateSection()` 自动展开。
  `aria-expanded` / chevron 跟 `submenuOpen`（不是单纯的 `isActive`）。
- **设置页子项接入滑动悬停**：`SharedLayoutBg` 的 pill 是**每组一份**且只
  认直接子项——子项在父项 li 内部，永远吃不到（用户："子项没有滑动效果"）。
  设置页改用 `AnimatedSidebarMenu sharedHover={false}`（不再注入每组 pill）
  + nav 容器层的 `AnimatedSidebarHoverPill`：按 `[data-sidebar-row]`
  （`AnimatedSidebarMenuButton sidebarRow` / 子项按钮）现测矩形，组头与
  子项共用一条 pill。坐标公式同 `SessionListHoverPill`（abs 随内容滚动 →
  top 含 `scrollTop`；`.set-nav` 补 `position: relative`）。
  **其它三处 SharedLayoutBg 消费点（入口条 / 文件树 / 按组菜单）语义未动。**
- **主窗会话列表 `SessionListHoverPill` 与可折叠组头**：指针命中
  段头/日期桶/工作区桶/状态桶 → **淡出 pill**（不再停在上一行，也不与
  组头的 hover 反馈"打架"）——但**只 suspend、不清 `shownRef`**（2026-11-23
  用户实报"滑动组件没有滑动的效果了"：分组模式行间夹着分隔线，旧实现每次
  命中都 `hide()` 归零滑行状态，下一行只能重新淡入）。位移曲线统一用
  `SLIDE_EASE_CSS`（`lib/ease.ts`，easeOutCubic）+ **top 260ms**——原
  `EASE_OUT_CSS` 是 expo（60ms 吃掉 80% 距离），45px 行位移看起来像瞬跳。
  锚定行被卸载或开始播
  `.disclose-row--closing` → MutationObserver 全量收起（收起组后不再残留旧
  几何）；其它行增删位移 / 列表滚动 → 重测（滚动用 `elementFromPoint`，
  pointerover 不因滚动触发）。行间 1px 间隙仍不动作（逐行滑过不闪断）。
- **设置页 `AnimatedSidebarHoverPill` 同规则**：组标题/空态走 `suspend()`，
  跨组选下一项仍保留 top/left 滑动过渡。

**2026-11-23 机器人页选中底 + 输入框圆角（用户："机器人页也用这个组件
选择，对话输入框的圆角改成20"）**：

- **机器人名单选中底改为滑动 pill**：新 `hermes-bots/roster-active-pill.tsx`
  挂在 `[data-slot="bots-roster"]` 滚动容器（`relative` + top 含 scrollTop），
  读唯一 `[data-roster-active]` 行现测矩形；行由 `bot-row.tsx`（bot 行 /
  GroupRow）与 `canonical-group-row.tsx` 写该属性。**行 class 不再画**
  `bg-(--ui-row-active-background)`（否则 pill 被同色行底盖住），行补
  `relative` 绘制在 pill 之上。MutationObserver 盯 `data-roster-active` /
  childList，ResizeObserver 兜行高变化；首次出现只淡入，之后换行才滑。
- **composer 圆角 20**：主输入卡的 `rounded-[32px]` 改 `rounded-[20px]`
  （`assistant-ui/elements/composer.tsx`，padding/gap 不动）；同时把
  `thread.aui.tsx` 的 `--composer-radius` 32→20（编辑消息 composer /
  ask·approval 卡 / 附件 tile 的 calc 同源）。


**颜色必须接回 mirach 令牌**：beui 全用 shadcn 令牌（`text-muted-foreground`
≈#7a7a7a、`bg-muted` ≈#f2f2f2）。照抄会让 ①组标题与行文字**同一个灰**
（层级只剩字号）②选中与悬停**几乎同色**（差 1.2% 亮度）。已在
`overlays.css` 用 `.set-nav [data-slot=...]` 前缀覆盖颜色（不改动效/尺寸）：
组标题 → `--text-4`，行 → `--text-2`，悬停/选中 → `--text`；
选中 pill 底色走 `activePillClassName="bg-[var(--scale-gray-a4)]"`。

**beui 没有横跨两栏的顶栏**（用户 2026-10-23 指出）：骨架是
`<aside>`（自带 header）+ `<main>`（自带 header），不是 hermes 的
`grid-template-rows: auto …` + `grid-column: 1/-1`。设置页已改为
`.set-card--split`：**单行两列**，左栏 `.set-rail` 是一整块（内部 flex
竖排 `nav-head`(48) + `nav`(1fr)），右栏 `.set-content` 跨满高（内部
`inset-head`(48) + `.set-scroll`(1fr)）。

**左栏必须包成一个 `.set-rail`**（2026-10-23 二次修正，用户报"左栏设置的
下面有横线 / 整个页面还有个白色的顶栏"）：第一版把 `nav-head` 与 `nav`
做成两个 grid 单元格，同时引发三个症状——
①head 是卡片白底、nav 是 #fafafa → 交界色阶被看成**横线**；
②head 只 172px 宽但与右栏 668px 的白底头同高无缝 → 840px 白色横条被看成
**顶栏**；③`.set-nav` 的 `border-right` 只画在第二行 → **竖分隔线在顶部
48px 断开**。
修法：背景 + `border-right` + 圆角裁切全部上移到 `.set-rail`，`nav-head`
与 `inset-head` 都**不画底部分隔线**（上游 inset header 也没有）。
实测：`x=500` 的 `y=200..225` 全 `250,250,250`（无接缝）、`x=800` 全
`255,255,255`（无横线）、`x=631` 竖线从 y=170 到 y=930 连续。

**grid 子项必须显式定位**：不写时按源码顺序自动放置，实测
`rows: 770px 0px`、inset 头跑到卡片底部。
`.set-header` 与 `.set-section-head` 仍被 bots-dialog / pi-resources-dialog
使用，不要删。

## 多窗口（2026-10-23：设置独立窗口）

设置页现在是**真 OS 窗口**（`pi_open_settings_window`），能拖到另一块显示器、
alt-tab、独立缩放——浮层做不到"拖出壳"。六个必做项，每条都是"不做就出 bug"：

1. **`subclass::ORIGINALS` 必须是 `HashMap<hwnd, isize>`，不能是单槽**
   （`main.rs` 的 `win_shape::subclass`）。单槽有两个后果：①`install()` 看见
   槽里有值就早退 → 新窗口 wndproc 不被挂钩 → tao 的 NC 边框回来（画布留边
   + `set_size` 尺寸膨胀）；②`hook` 里取到主窗的原 wndproc 去处理别的 HWND
   的消息 = 未定义行为。实测双窗 `insets` 均为 `0x0` 即此改造生效的证据。
2. **`window_state` 按 label 分文件**：`main` → `window-state.json`（历史名，
   老用户记忆不能失效），其余 → `window-state.<label>.json`。共用一份会让
   关设置窗时把主窗几何覆盖掉。
3. **每个新顶层窗口都要调 `wire_window(app, window, close_action)`**：直角
   （`apply_square_corners`）+ Resized/Moved/DPI 事件 + 首屏落盘。这些都
   **按窗口生效**，没有全局开关——漏调 = 窗口带 DWM 圆角、几何不落盘。
4. **`capabilities/default.json` 的 `windows` 必须加 label**，否则窗内
   `getCurrentWindow()` 全报 "not allowed"。
5. **`additional_browser_args` 必须与主窗一致**（从 `main` 的 config 读，
   不要硬编码）。不一致时 `build()` 直接失败：
   `HRESULT(0x8007139F)` = ERROR_INVALID_STATE。根因在 tauri 文档
   （`webview_window.rs:1098`）："Webview instances with different browser
   arguments must also have different data directories"——主窗带
   `--remote-debugging-port=9223`，新窗不带 → args 不同、目录相同 → 拒绝。
6. **设置窗的 builder 与主窗用同一套外观**：`decorations(false)` +
   `transparent(false)` + `shadow(true)`。两边不一致会出现"主窗有阴影、
   设置窗没有"。

**关闭语义分叉**：`CloseAction::HideToTray`（主窗，✕ = 隐到托盘）vs
`CloseAction::Destroy`（设置窗，✕ = 真关，下次重开还原几何）。

**前端分派**：`main.tsx` 现在真的读 `?win=`（此前 `app/index.tsx` 的注释
声称分派但**没有那段代码**）。`?win=settings` → `SettingsWindowRoot`
（不渲染主窗壳、不挂全局右键菜单）。`?win=quick` / `?win=hud` 仍未接——
不为它们写假分支。

**设置页一份内容两种外壳**：`SettingsOverlay` 的 `variant: 'overlay' |
'window'`。`overlay` = 遮罩 + 居中卡片 + 退场动画；`window` = 铺满
（`.set-card--window` 清掉 `position:fixed` / `width:840px` / `height:70vh`，
圆角改用 `--radius-shell`）。**不要另写一份面板**——1562 行内容必然漂移。

### 设置入口的三形态分叉（2026-10-23）

`lib/settings-shell.ts` 是**纯函数**（`settingsShellFor` /
`settingsShellFromProbe`），有 6 条单测。抽出来的理由：三条分支里两条
**在这台机器上无法实机验证**（没有 Android/iOS 构建），纯函数 + 单测是唯一
能锁住行为的办法。

| 环境 | 形态 | 依据 |
|---|---|---|
| 浏览器直开（`inTauri === false`） | `overlay` | **不能 invoke**：`core.js:328` 直接读 `window.__TAURI_INTERNALS__`，浏览器里 undefined → TypeError |
| 桌面 Tauri | `window` | 桌面恒支持多窗口，跳过探测省一次 IPC |
| 移动端 Tauri | `probe` → 运行时问 `supportsMultipleWindows()` | Android 12L+ / iPad 为 true；iPhone / 旧 Android 为 false。**同一份 APK 在不同设备答案不同，必须运行时问** |

`supportsMultipleWindows` 已在 `core:default` 权限集里（`permissions/app/
autogenerated/reference.md`），**不需要额外加 capabilities**。

**web 端的 IPC 错误文案**：`describeIpcError()`（settings-overlay.tsx）把
`TypeError: Cannot read properties of undefined (reading 'invoke')` 翻译成
"浏览器直开模式：没有桌面宿主后端……"。只翻译不吞错——原始错误仍由各调用点
的 `console.error` 打出（铁律 12）。

**注意**：web 端目前只有设置页可用。`runtime.tsx` / `agent-hub-store.ts` /
`thread.aui.tsx` 等**从未**用 `inTauri` 守卫，浏览器里它们的 `invoke` 全报
TypeError（console 可见）。这是"web 端还没做"的范围，不是 bug。

## 布局层（dockview）关键约束
**收放约束盒**（`layout/column-constraints.ts` 状态机 +
`dockview-column-ops.ts` dockview 投影）：收起态必须是 **`0..0`** 约束盒，不只是
min=0。理由与三条实锤坑见该文件头注释，摘要：

- dockview 的 `distributeViewSizes` 按 `maximumSize − minimumSize > 0` 挑 flexible
  item；0 宽但 max 仍是 MAX 的列会被任何 `Sizing.Distribute` 的 `addPanel`
  （分栏/开新签/预览）重摊出宽度 → 面板栏位置一张空白卡。
- 约束快照必须**横跨整个隐藏期**（收起收尾不能消费它），否则展开拿不到原值、
  宽度限制永久失效。
- **投影对象必须按组复用**（状态机快照表是 WeakMap）；每次现造新对象快照永不命中。
- **还原约束后必须再 `setSize` 一次**：`setConstraints` 触发父 branch 按存档比例
  relayout，会把宽度钳回面板级 min。
- 组级显式约束**不随存档 round-trip**（组 state 只有 id/locked/hideHeader/
  headerPosition/views）→ 刷新后必须由 `normalizeColumns` 按旗标重新落成 0..0。

**栏宽是定值**（`layout/rail-metrics.ts`，2026-10-22 用户定稿）：两轨默认
**300**、许可 **270–400**，不随窗口缩放；主栏吃剩余（min 395）。dockview 存档
按**比例**记宽，所以 `repinRailWidths()` 在 resize 后把两轨钉回绝对目标宽；
主栏撞 min 时（几何让位）不记目标宽，否则窗口恢复后栏宽会永久停在让位值。

**窗口最小尺寸 = 1280×600**（2026-11-24）：四列 min 总和（270+240+395+270
+ 分隔条约 1210）低于它就从右边缘裁栏。`tauri.conf.json` 的
`minWidth/minHeight`、`window_state.rs::MIN_W/MIN_H`、`main.rs` 运行时
`set_min_size` 三处同值。**所有 `addPanel` 必须 min+max 都带**；组级约束
不随存档 round-trip，boot `normalizeColumns` 按 `region` 统一补
（rail 270–400 / chat ≥395）。旧存档里的 `routines` 独立第五列会补
`params.region='panels'` 并 `moveTo` 并回面板组，不能留成单独列。

**面板栏允许上下/左右分栏**（2026-11-24）：
- `normalizeColumns` 只迁移**旧档的 routines 第五列**。判据 = 根级 leaf
  **且宽度 < RAIL_MIN_WIDTH(270)**（历史被挤成 100px）；用户拖出的左右分栏
  列宽 ≥270，必须原样保留。上下分栏则是嵌套 branch，也原样保留。
- `alignVisibleToOrder` 在 panels 区出现多个组（分栏）时**跳过面板栏贴边
  重排**：只挑其中一个组 moveTo 到最右会把另一组挤到左边，重载后顺序翻转。
- 左右分栏 = 根级多一列，1280 窗口必然裁切 → `ensureWindowFitsColumns`
  按每列组 `minimumWidth` 求和（上下堆叠按 x 去重），窗口不够就 `setSize`
  长窗，并把 Tauri `setMinSize` 抬到同一值；列数减少时最小宽收回 1280。
  需要权限 `core:window:allow-set-min-size`。
- **存档不许写半成品树**：boot 只在 `normalizeColumns()` 真迁移 routines
  时落盘；`saveLayout` 在 `leftHidden=false`/`panelsHidden=false` 但 JSON
  缺对应 `region` panel 时拒绝写入（HMR 重载曾把好布局写成只剩左/主栏）。
- `routinesPaneSync` 用 `routinesContributionSeen` 区分"启动早期贡献还没
  注册"与"贡献已注销"——前者不摘面板（否则插件加载后按普通标签重建，
  分栏被毁），后者才摘。

**拖放准入**（2026-10-22 用户定稿，`drop-admission.test.ts` 守着）：
- **左栏不是拖拽目标**——不收标签、周围也不分栏。
- **只有面板栏的标签能拖出分栏**；会话标签走 dockview 原生分栏。
- `onUnhandledDragOver` **必须 `accept()`**：dockview 的
  `canDisplayContentOverlay` 只看 `isAccepted`，默认 false → 所有落点被拒
  （这是"标签拖不出来"的根因）。
- **单标签组拖出要自己接管**：`sourceGroup.size < 2` 时 dockview 走"整组移动"
  （换位，不拆新组）。接管见 `splitPanelOut`（补占位 → `moveTo` → 撤占位）。
- **绝不能在 `onDidLayoutChange` 里 `setSize`**：会同步再触发该回调 → 无界
  循环，主线程冻死（实测"软件卡死动不了"）。栏宽收敛只能走有上限的定时轮询。

**布局存档按比例记宽**：窗口 resize 后存的是比例，恢复按新容器宽摊开。
要出厂形态就删 localStorage `mirach.harness.layout.v10` 再 reload，或走右键菜单
「默认布局」。

**fromJSON 手术必须持护栏**：dockview `fromJSON` 内部先 `clear()`，逐面板
`onDidRemovePanel` **同步**外发。shell 的「末签关闭 → restoreOpenAnchor」会
`addPanel` 打进半清树并抛 `referencePanel 'workspace' does not exist`。
一切 fromJSON 手术都要包 `holdLayoutSurgery(fn)`。

## 有意不做的 / 有意的偏差（全部有注释在代码里）

- **`src/api/` 保持 hermes 原样**（指向 gateway）——新栈不消费它，整个 hermes
  `src/` 是参考实现/素材库。
- **dndStrategy 保持 `pointer`**：CEF 时代因 HTML5 drop 不派发而切；2026-10-22 在
  WebView2 上复测 **drop 正常派发**，但为不改动已验收的拖拽行为仍保留 pointer。
  要恢复 dockview 默认（`'auto'`）只需删掉那一行——已验证可行。
- **补间用 `setTimeout` 驱动**：CEF 下 rAF 会停 400ms+；WebView2 下 rAF 正常
  （16ms/帧），但 setTimeout(0) 实测 0ms 更快，维持不变。
- 动效三套（侧栏收放 / 按压 / 选项展开）、三栏卡片化、同心圆角、左栏字级分层
  等视觉定稿的**取值理由**都写在 `tokens.css` / `base.css` / `flexlayout.css`
  的注释里，改值前先读那段。
- **底栏已撤除**（用户定稿）；**主对话调色层 MainTint 已整体删除**（2026-10-21）。
  `.assistant-thread-pane` 的 `position: relative` 保留（活动面板浮卡需要定位祖先）。

## 2026-11-15 轮次：设置页常规 / 记忆与上下文 / 对话显示 / 新建项目

- **设置页白屏根因（已修）**：`pi_list_models` 漏 `contextWindow` → 默认
  模型下拉执行 `m.contextWindow.toLocaleString()` 抛 TypeError → 整个设置
  浮层被 React 卸载。Rust 已补字段；前端对缺失值显示「上下文窗口未知」，
  不再让单条坏数据显示炸整页。
- **常规页（ZCode 选项）**：真相 = `<app_data_dir>/app-prefs.json`
  （`src-tauri/src/app_prefs.rs`，8 单测）。真接线：关窗→托盘（窗口事件
  运行时读）、保持唤醒（专用线程持 `SetThreadExecutionState`；「运行期间」
  由 runtime 的 `setRunActive` 信号驱动）、最大智能体步数
  （`RPI_MAX_TURNS_PER_RUN`，下一次 run 生效）、F12 拦截、http(s) 外链交
  系统浏览器、数据存储路径（settings.json `sessionDir`，文件夹选择器）。
  引擎固定项（终端 50KB / 2000 行 / 500 字符 / 检查点）只读如实标注；
  文件检查点 / 手机推送禁用并写明引擎缺什么。
- **启动恢复上次会话**：runtime 挂载时**仅当引擎无活动会话**才
  `pi_open_session(lastSessionPath)`（页面 reload/HMR 时 live 优先）；
  切会话/新建后由 sessionCatalog 订阅写 lastSessionPath，New Chat 清空。
- **记忆与上下文（hermes 整节移植）**：导航改名；记忆层（当前/已选提供方、
  内置层 MEMORY.md/USER.md、持久记忆、用户档案、2200/1375 预算）+ 上下文
  （compressor、自动压缩、阈值 0.50、target 0.20、protect_last_n 20、
  Codex 自动提高、压缩超时 120 秒）+ rpi compaction 真实字段。rpi 没有
  持久记忆/memory 工具/外部提供方协议 → 记忆层与 hermes 特有百分比字段
  禁用并注明；`compaction.enabled`、`reserveTokens`、`keepRecentTokens`、
  `mode`、`compactionMode` 真写。
- **对话显示（ZCode 完整复刻，2026-11-15 二次交付）**：不再用"族组"简化版。
  - 历史投影按 turn 合并（`pi-hydrate.ts`）：连续 assistant 消息并成一条，
    toolResult 按 toolCallId 归并；消息 timestamp 映射成 part timing，
    `metadata.custom.{workStartedAt,workEndedAt}` 供「已工作」时长兜底。
  - 一个 turn 一个外层工作段（`work-segment.ts::splitWorkParts`）：最后一条
    非空正文之外的部件全进折叠区（含中间正文）；running 不渲染头部、
    `已工作 {duration}` / 无时长 `已处理` / `已停止`；时长格式 = ZCode 规则。
  - 内层连续摘要组（`work-summary.ts` + `elements/summary-group.aui.tsx`）：
    explore/run/change/session 分类，连续摘要行成组（≥2），统计
    `已查阅 N 项，已执行 N 命令，已修改 N 文件`（change 按唯一路径去重、
    无路径计 unresolved、分隔符「，」、空统计回退「思考」）；代表图标
    优先级 change > run > explore；hover 才显 chevron；组内容
    `ml-2 pl-4 border-l` + 隐藏子行 leading icon + `16lh+30*spacing`
    限高滚动；收起+运行中滚动最新子动作，展开显示统计。
  - 子行：思考 `思考 持续了几秒/持续了 N 秒`；execute
    `已执行 description ?? command`；read `已读取`、search `已搜索` 不可
    展开；edit/write `已编辑/已写入 文件 +N −N`；失败红字 + 虚线下划线 +
    错误 tooltip；成功不挂状态词。
  - 删除被取代的简化实现：`assistant-work-items.ts(+test)`、
    `tool-family-group.aui.tsx`、`tool-grouping.ts(+test)`。
  - 门禁：tsc 0 · vitest 869 · vite build；CDP 长会话实测每 turn 一个
    `已工作` 头、摘要组统计/子行走线/图标隐藏/失败样式均与 ZCode 对齐。
- **新建项目文件夹流程**：ZCode ProjectEditor 语义（选目录 → 保存前
  `stat` 校验存在且是目录 → 建会话）；`workspace-session-registry.ts` 把
  跨会话根的新建行登记进 localStorage，`refreshThreads` 合并；取消零副作用；
  错误写 `sessionWorkspaceStore.error` 且菜单关闭后仍可见；首次选目录把
  侧栏分组切到「项目」。
- **跨工作区打开 + writer lease 泄漏（真 bug，已修）**：rpi 的 JSONL writer
  lease 在 HarnessLive 被替换后仍被引擎内部任务持有——实测 A→B 后切回 A
  必报 `writer lease is already held`（TUI 用 `set_session` 原地换会话规避，
  宿主重建 harness 的路径无法释放）。宿主新增 **retired 缓存**：切走/丢弃
  的 HarnessLive 不 drop，再次打开同路径直接复用；同时 `open_session` 按
  `<cwd>/.rpi/sessions/<enc>/file.jsonl` 反推工作区 cwd（跨工作区打开）。
  实测 A→B→A→B→A 五次切换全通。注意：retired 表无上限，进程内打开的会话
  数 = 常驻 harness 数（每个很小，重启即清）。

## 终端窗格 = ZCode 侧栏终端（2026-11-18 用户："右侧面板栏里的终端打开怎么和zcode不一样？"）

规格 = 上游 `docs/ui/side-pane-terminal-tabs.md` + `SidePaneTerminalPane.tsx`
（一个终端 = 一个侧栏标签，**内部不嵌第二层 tabs、无二级新建钮**）。

- **一个面板 = 一个终端会话**（`terminal-pane.tsx`）：无内层页签条；内容 =
  `bg-background p-3`（panes.css `.term-pane` 的 `padding: 0.75rem`——按
  Tailwind p-3 语义随宿主 15px 根字号缩放）。退出条（重新打开）保留 =
  宿主失败可见通道，上游没有、不影响同形。
- **打开 = 新建面板**（`open-page-actions.ts::openTerminalPanel`，`openPagePanel`
  对 terminal 走这条，不在复用单例）：标题 = cwd 末段（取不到 = 终端）+
  " 2/3"（`terminal-tabs.ts::nextTerminalPanelTitle`，上游
  `createTerminalSidePaneTitle` 同源）；id = 最小空位 `terminal` /
  `terminal-2`…（`nextTerminalPanelId`）；**cwd 进 params**，存档恢复按同
  目录重开。面板域判定统一走 `isTerminalPanelId`（dockview-shell 关标签的
  栏生命周期 + boot 归一）。
- **保活 = `renderer: 'always'`**（dockview overlay 挂载）：切标签/收栏不卸载、
  PTY 不中断（上游 keepalive）；关闭面板才卸载 = kill。旧存档的终端面板在
  boot 时补写 `setRenderer('always')`。
- **必须知道的坑**：`always` 面板**隐藏时容器报整坞尺寸**（overlay 未定位
  前 `.dv-render-overlay` 默认 100%×100%）——旧的"有尺寸就 spawn"会按
  1726×1129 起 PTY。所以 spawn/fit 必须**同时**以 `api.isVisible` 为准；
  激活时由 `onDidVisibilityChange`（dockview 自己的 overlay rAF 先于本回调
  的 rAF，尺寸已写好）+ `onDidDimensionsChange` 补启动/fit。实测：隐藏终端
  无 xterm、激活后 69 行与容器 240×1046 一致、来回切标签 scrollback 与
  可执行性保持。另：`term.dispose()` 必须**延后一个宏任务**（xterm 5.5
  Viewport 构造函数里有未追踪的 setTimeout，同步 dispose 会命中已释放的
  render service → "reading 'dimensions'"，实测已在 StrictMode 双挂载
  下复现并修掉）。
- **已删**：panel 内页签条（`.term-strip/.term-tab*/.term-add` CSS、
  `--term-strip-h` 令牌）、`terminal-tabs.ts` 的 `formatTerminalTabTitle` /
  `nextTerminalIndex`（语义上移到面板标题）。改这套前先看
  `terminal-tabs.test.ts`（标题/id 去重与 `isTerminalPanelId` 的守卫）。
- **配色 = ZCode 默认浅色主题**（2026-11-18 第二轮，用户："有黑色背景，
  文字也不对"）：tokens.css 的 `--term-*` 改为 ZCode `@theme` 段的
  Tailwind v4 默认调色板——底 = `--surface`（ZCode 语义"终端底 = 应用
  背景"，其 `.theme-zai-*` 变体直接写 `var(--color-background)`）、字 =
  neutral-950、ANSI = red/green/yellow/sky/fuchsia/cyan-500 + neutral 灰阶
  （数值 = oklch 经 Chromium 量化：red-500 = `#fb2c36`，不是 v3 的
  `#ef4444`——别照抄旧调色板）。**此前误取了 ZCode `.dark` 段的值**
  （#171717 黑底浅字），浅色应用里就是那块黑块。`.xterm-viewport` 原生
  滚动条按 ZCode 同款隐藏（`.term-host .xterm-viewport`，panes.css）。
  **字体同理**：`harmonyos-sans-sc-webfont-splitted` 的
  `:lang(zh) { font-family: HarmonyOS Sans SC, sans-serif }` 会直接命中
  xterm DOM renderer 的逐字符 span（继承的等宽栈输给直接命中），终端
  拉丁字被 xterm 用逐 span letter-spacing 硬凑单元格（"Power Shell"
  怪字距、l 长成 I）。修法 = panes.css 用 `.term-host .xterm *` 更高
  优先级钉回 `--term-font-family`。宿主暂无深色主题；真做时按 ZCode
  `.dark` 段（neutral-950 底 + 600 系 ANSI）移植。
- **终端背景透明（2026-11-24）**：`.term-pane` 不再叠第二层
  `--surface`（组容器已有一层 55% 栏面色）。普通态 `.term-pane` 用
  `--term-bg`，`html[data-mirach-backdrop-ready]` 时 transparent；xterm
  构造开 `allowTransparency:true`，主题 `background` 恒
  `rgba(0,0,0,0)`——不能在建实例时读背景图 ready 状态，否则终端先于
  图片 onLoad 创建会永久留一层 `#fff`。实测 `.term-pane` / `.xterm` /
  `.xterm-viewport` 三层全透明。
- **会话登记 = 页面归属（label + token）+ 孤儿回收**（2026-11-18 第二轮，
  用户："显示达到上限 8 无法打开了"）：根因 = **页面 reload（dev HMR /
  webview 重启）后旧页面的 kill 钩子随页面消失**，遗留 PTY 永远活着、
  占满旧上限。修法 = `terminal-pty.ts` 的 per-page token（挂 globalThis，
  HMR 不换、reload 才换）随 spawn 上报；Rust `terminal_reap(owner_label,
  owner_token)` 回收同 label 下旧 token 的会话，boot（`app/index.tsx`
  effect）与 spawn 各调一次；**8 条上限撤除**（ZCode 不设上限；见
  terminal.rs `alloc_id` 注释）。另实锤：portable-pty 0.8.1
  `WinChildKiller::kill` **成功判定写反**（`if res != 0 { Err }`，而
  TerminateProcess 非 0 才是成功）——Windows 上每次成功 kill 都返回 Err
  （带上一次的陈旧 errno，曾日志成"句柄无效 os error 6"），所以
  `kill_session`/`terminal_kill` **不看返回值**（以 exit 事件 + 登记摘除
  为真）。实测：10 个终端标签全部可开、10 个 pwsh 各一；reload 后 reap
  到只剩活动标签 1 个进程；关标签 pwsh 5→4。
- 会话登记/回收改动后自检：开 2 个终端标签 → 关掉 → `Get-Process pwsh`
  只应剩活动实例；页面 reload 后由 `terminal_reap` 清掉旧页会话（boot 日志
  会有 "reaping stale session"）。

## 活动状态面板 = ZCode ConversationStatusPanel 完整移植（2026-11-18 用户："完整移植"→"有意差异去除，全部对齐"）

规格 = 上游 `packages/ui/src/v4/ConversationStatusPanel.tsx`（2293 行）+
`conversationStatusPanelModel.ts`。宿主落点 `conversation-status-panel.tsx`
（三态外壳）+ `conversation-status-panel-model.ts`（纯函数推导）。

**结构（对齐结论）**：分区顺序 Git 工具(environment) → 目标(goal) → 会话计划
(sessionPlans) → 进程 Todo(plan) → 终端(terminal) → 智能体(agent)；限高表
`STATUS_SECTION_SCROLL_POLICY`（environment null；goal/sessionPlans/terminal/
agent max-h-48；plan max-h-80）；分区头 = 标题 + 悬停箭头 + trailing 随开合
切换；智能体分区页脚 EndedDirectoryRow「已结束的智能体 · N ›」；mini 胶囊
优先级链（运行待办 → 目标(活/暂停) → git 变更 → 目标(完) → 最近完成项 →
待办计数 → 最新会话计划 → 运行计数 → 无则不渲染）。**卸载闸门照抄上游**
`if (!model.hasContent) return null`（2026-11-15 的"常驻空态"宿主选择作废，
用户 11-17 明令"有意差异去除"）；draft（activeId===null）仍不挂。

**数据面无造假口径**：

- git = `fs_git_diff_stat`（干净仓库 → 卡不挂，上游 buildGitModel 同判）；
- 目标 = rpi-goal `goal-state` 自定义条目 → `pi_goal_state`；用时秒针
  active 走 now、paused/complete 停 updatedAt；暂停/恢复按钮 = 既有
  `/goal pause|resume` 扩展命令（`pi_run_command`），错误可见不吞；
- 会话计划 = **新 IPC `pi_plan_entries`**（`pi_session.rs::plan_entries()`，
  扫当前分支 custom type `plan-mode`，只收有 markdown 的，seq 降序）+ 新
  `plan-entries-store.ts`；标题 = 首个 H1 否则首个非空行（上游
  `getPlanDirectoryTitle` 逐字）；
- 终端 = jobs-store（`pi_job_list` 读 rpi-background-tasks 插件的
  `background-tasks` 会话快照，只投影真字段）；行 = 标签（或命令行）+ 用时，
  **无 Stop 钮**——作业进程的 Job Object 句柄在插件进程内，宿主没有按 id
  终止面（见下节）；
- 智能体 = 宿主从 delegate_task / subagent / dispatch 工具调用派生
  （`status-agent-rows.ts`：timing.completedAt 有无分运行/已结束两段，结束段
  按完成时间倒序）；rpi 子代理运行态只在插件进程内存，`pi_hub_roster` 如实
  Err，工具调用是唯一宿主真值；
- workflow = 宿主从 rpi-orchestrator 的 `plan` / `dispatch` 工具调用派生
  （`status-workflow-runs.ts`，2026-11-18 第五波；旧的"不渲染"口径作废，
  见下节）；
- 目标迭代 = rpi-goal-iterations 插件的 `goal-iterations` 逐轮快照并入
  `active.iterations`（2026-11-18 第五波，见下节）。

**详情面落点 = 面板栏标签页**（宿主没有 ZCode 的 workspace side tab）：
`status-pane-openers.ts` 投递，`dockview-shell.tsx` 注册 ——
`plan-detail:<entryId>`（每计划一实例，同 id 再点只激活）与
`agent-directory`（单实例）。目录页自身从线程消息派生 ended 行（与页脚计数
同源），点击行落既有 `openSubagentDetail` 通道。

**坑**：CDP/脚本手工拼 Windows 路径去调 `pi_open_session` 时注意转义
（`\s` 之类会被 JS 吃成 `s`）——字符串相等守卫会漏，报「lock …
Failed to acquire」误导；用同一次求值里 `pi_list_sessions` 返回的 `path`
原样传即可。

**顺带修复**：`pi_get_state.hasExtensions` 此前硬编码 `false`；实测 rpi 扩展
实际已装载（`/goal` 等扩展命令可用）——改为读
`live.reload.extension_session.lock().is_empty()` 的真值（锁中毒如实 Err）。
实机回读 `{…, hasExtensions: true}`。

**实机断言（CDP）**：`/goal start` 起真目标 → aside 出现且 `data-goal-status=
active`、秒针在走；UI 暂停/恢复点击真翻转；`/goal stop` 归档后 `!hasContent`
闸门让面板整块消失。**会话计划全链路**（真模型规划运行）：plan 模式下发一条
规划请求（composer 真发送）→ 模型探索后 `plan_mode_complete` 写入条目 →
`pi_plan_entries` 返回真 plan markdown → 面板「会话计划」分区出现（H2 回退
标题 + 计数 1）→ 点行开 `plan-detail:<entryId>` 标签页展示原文。
`agent-directory` / `plan-detail` 标签页开合与单实例语义实测。
单测：`conversation-status-panel-model.test.ts`（25）、
`status-agent-rows.test.ts`（9）、`status-panel-stores.test.ts` 增
`parsePlanEntries`。

### 缺口用插件补（2026-11-18，用户："能用插件补上的用插件……没有的就完整移植插件解决"）

先摸上游（`pi-rust/rpi-package` main）现成插件面，结论：

| 缺口 | 上游插件面 | 处置 |
|---|---|---|
| 终端 / 后台作业 | `rpi-background-tasks` **有源码**（`background` / `jobs` 工具 + `background-tasks` 快照；无 release tag、本机未装） | **就地补齐**：vendored 到 `G:\mirach-plugins\rpi-background-tasks`，`cargo build --release` 后装到 `~/.rpi/agent/extensions/rpi_background_tasks.dll`；宿主 `pi_job_list` 改读最新 `background-tasks` 条目（`data.jobs`），`pi_job_cancel` 仍如实 Err（kill 由模型经 `jobs` 工具发出） |
| 目标迭代/验证徽章 | 无（`rpi-goal` 只有 active/paused/complete + archived；runtime.rs 全文无 verify/iteration 概念） | **第五波已补**：宿主在 rpi-goal 之上记 `goal-attempts` 迭代行 + `pi_goal_verify` 产校验结论（见下节） |
| workflow 分区 | 无（`rpi-orchestrator` 的 DAG 只在本进程内存，且由模型工具驱动，无会话投影面） | **第五波已补**：宿主从 plan/dispatch 工具调用派生 `details.nodes`（见下节） |
| 子代理名册/Stop/子会话 | 无（`delegate_task` 的子运行是 `ChildAgents`，`pub(crate)` 进程内注册表，无 AppendEntry/SetStatus 面） | 沿用「工具调用派生」方案 |

**插件源码的本地适配（必须记住）**：上游 `resolve_shell` 只探
`%ProgramFiles%\Git` 再 `where bash.exe`，本机 Git 装在 `D:\Git` → 落到
`System32\bash.exe`（WSL 存根，exit 1 + UTF-16 乱码）。已按宿主
`rpi-tools::os_env` 的顺序补齐：`RPI_BASH_PATH` → 常见安装根（含
`LOCALAPPDATA\Programs\Git`）→ `where git.exe` 反推安装根（覆盖自定义盘）
→ `where bash.exe` **排除 WSL**。实测 `D:\Git\bin\bash.exe` 命中，后台作业
真跑通。

**前端接线（jobs-store）**：词表改为插件 `STATUS_*`（running / completed /
failed / interrupted / cancelled）；可选项（kind/label/finishedAtMs/exitCode/
pid）缺席留 null。发现并修了一个真竞态：**后台作业跨轮存活**（60s 任务在本轮
回复后才 settle），只在 isRunning 期轮询会让行永远停在「运行中」——现在
run 期 2s 轮询（jobs+todo+planEntries），挂载期另有一条 3s 慢轮询兜住跨轮
settle（插件未装时 `pi_job_list` 立即返回 []，开销可忽略）。

**实机 E2E**：真模型经 composer 发出后台请求 → 插件 `background` 工具真跑
（`sleep 20` exit 0、`sleep 60` exit 0）→ `pi_job_list` 回真行（label/command/
startedAtMs/pid/exitCode 全真）→ 面板「终端」分区运行中在场、秒针在走、行文
案 = label + 用时、无 Stop 钮；settle 后慢轮询自动收掉分区。

### 让位链与 ZCode 源码对账修正（2026-11-18，用户："对话区宽度被挤在左边，
面板没出现还在左边，你到底全部对齐了没"）

**报障根因（两个，都已修）**：

1. **面板没出现仍让位**：面板组件**总会挂载**（可能 `return null`），而
   `setMounted(true)` 原来写在挂载即执行——`!hasContent → null` 的会话把
   对话列照样左移收窄（用户看到的"面板没出现还在左边"）。修法 =
   `panelVisible = activeId !== null && model.hasContent` 与渲染闸门**同判**
   （`conversation-status-panel.tsx`）。
2. **旧让位语义本身与上游不符**：2026-11-02 轮把"钉死形态恒让位（无断点）"
   当真（依据是 `INLINE_OFFSET_CLASS_NAME` 常量存在），但核对
   `G:\ZCode-main\packages\ui\src\v4\conversationLayout.ts` 后实锤：
   - `getConversationStatusPanelOffsetClassName(layout)` 对 **auto 与 inline
     返回同一个类**：`@min-[1280px]/conversation:-translate-x-42` ——
     **偏移只在容器 ≥1280 生效**；`INLINE_OFFSET` 常量全仓只有定义、无使用，
     是死代码；
   - `CONVERSATION_CONTENT_WITH/WITHOUT_STATUS_PANEL_WIDTH_CLASS_NAME` 是
     **同一个字符串**——面板出现**不收窄**内容列。（旧实现 shift 时
     `min(宽, 100% - 24rem)` 是多余的，已删。）
   - `TOP_CLEARANCE = pt-14`（56px@16px）——胶囊形态顶部余隙；e2e 断言
     `transitionDuration === "0s"`（布局切换零过渡），旧实现的
     `transition: width/max-width/transform 300ms` 已删。

**现在的形态判定 = 纯函数** `resolveStatusPanelShift`（`status-panel-store.ts`，
单测 `status-panel-layout.test.ts` 5 条）：

| present | variant | offset（CSS ≥1280 才平移） | topClearance |
|---|---|---|---|
| false（draft/无内容） | 任意 | 否 | none |
| true | mini | 否 | always（pt-14） |
| true | auto | 是 | below-wide（<1280 才 pt-14） |
| true | panel | 是 | none |

`thread.aui.tsx` 的 `data-status-panel-shift="wide"` / `data-column-shift="wide"`
只在 `offset=true` 时写；`panes.css` 单块 `@container thread (min-width:1280px)`
应用 `--dsh-panel-offset: 10.5rem` 平移。

**实机度量（CDP）**：无内容会话 → 无 shift 属性、无 pt-14、居中；胶囊态
（容器 660）→ pt 52.5px、transform none；宽容器（zoom 模拟 ≥1280）→
pt 15px、transform `matrix(1,0,0,1,-157.5,0)`。

### 插件 / 引擎双路径收口（2026-11-18 第三波，用户："能用插件的形式解决就用插件的形式，
如果必须动引擎侧才能实现，引擎侧的要自己测试完没有问题了再pr给pi rust"）

**① 终端 Stop = 插件侧闭合**：给 vendored `rpi-background-tasks` 补
`/jobs` 斜杠命令（`list` / `tail <id> [lines]` / `kill <id>`；命令面没有
`__rpi.sessionId`，kill 按进程内唯一 id 反查 owner）。宿主 `pi_job_cancel`
改为 `run_command("/jobs", "kill <id>")` 转发；面板终端行重新渲染 Stop。
实机：运行中 job 点 Stop → 快照 `status=cancelled`、行消失、pid 进程消失。

**② 子代理名册/Stop = 引擎侧补齐（已自测 + PR）**：
- 引擎（`G:\pi-rust-main` 同源补丁，PR **bigfish1913/pi-rust #355**）：
  `ChildAgents` 新增 `roster()`（childId/status/turns/startedMs/finishedMs/
  role/taskPreview/error，按开始时间倒序）与 `stop(child_id)`（按 id 取消，
  非 owner 过滤——调用者就是宿主；未知 id=Err）；`State` 增 started_ms/
  finished_ms/role/task_preview（首写胜出）；`RuntimeActionHost` 增默认
  `child_agent_roster()`（空）/`stop_child_agent()`（拒绝），
  `HarnessActionHost` 覆写。
- 宿主：`pi_session.rs` 新增 `child_agent_roster()`/`child_agent_stop()`
  （经 `live.reload.action_bridge` 的 `clone_host()` 调 trait）；
  main.rs 新增 `pi_child_agents` / `pi_child_agent_stop`；新 store
  `child-agents-store.ts`（严格解析）；面板「智能体」分区优先渲染引擎名册
  （running 行带「停止子代理」钮），工具调用派生仅剩已结束目录用途。
- 实机：真模型 delegate_task 长任务（child sleep 180）→ `pi_child_agents`
  返回 running 行（role/taskPreview 真值）→ 面板行点 Stop →
  `pi_child_agent_stop` → 模型侧收到「child cancelled by user」、名册行消失、
  子进程终止。
- 引擎门禁：`cargo test -p rpi-cli` **1197 passed**；`native_durable` 的
  `resource_fixture` 2 条构建失败在干净 `upstream/main`（v0.25.0）上同样
  复现（环境性，与补丁无关）。

### 第五波：目标迭代行 + 目标完成校验 + 工作流分区（2026-11-18，用户："缺点补啊，不是说了吗，可以从zcode复制"；"Rpi有goal，直接在它上面做行吗"）

**目标状态机住在 rpi-goal 插件，宿主只做触发 + 模型裁判**（用户定稿
"Rpi 有 goal，直接在它上面做"）。vendored fork 在
`G:\mirach-plugins\rpi-goal`（基线 = `pi-rust/rpi-package` main @ `6144715`），
已编译替换 `~/.rpi/agent/extensions/rpi_goal.dll`（官方原件备份为
`rpi_goal.dll.official-0.2.5.bak`）；fork 改动已向上游提 PR
**pi-rust/rpi-package #336**（https://github.com/pi-rust/rpi-package/pull/336，
6 个新增 SDK slot 在 PR 里没有接——上游 `rpi-plugin-sdk =0.3.20` 没这 6 个
字段，宿主本地 SDK 0.24 有；两边各自编译过）。

1. **插件新增状态**：`Goal` 加 `iterations[]`（每次 run 收尾的 todo 快照，
   `{iteration,items[{content,status}],updatedAt}`）/ `verifications[]`
   （`{iteration,outcome pass|notSatisfied|failed,at,reason?,nextAction?}`）/
   `verify_iteration`；状态词表扩成 ZCode 六态 `active|paused|verifying|
   verified|failed`（保留旧 `complete` 读兼容）。**`complete` 语义改为
   "终态但仍在场"（verified），归档改由 `/goal stop` 承担**——上游是
   status=complete 仍在场，rpi 旧的 complete=归档会把已完成目标从面板抹掉。
2. **插件新增内部动词**（宿主面）：`/goal _verify-start {"items":[…]}` →
   status=verifying + 开下一轮迭代；`/goal _verify-result {"outcome":…,…}` →
   落裁决：pass→verified；notSatisfied→回 active（上游存储面语义）+ 带
   nextAction 时**插件自己 SendMessage(display:false) 续跑下一轮**；
   failed→failed；cancelled→paused。
3. **模型调用只能在宿主**：rpi 的 action 24/25（ChildAgent / SideQuestion）
   只挂在工具/命令的 invocation bridge 上，插件的 `on_turn_end` 拿不到——
   所以宿主 `src-tauri/src/pi_goal_verify.rs` 负责：`AgentEnd` 常驻订阅 →
   闸门（当前会话 / goal active / 后台作业不在跑 / 单槽在途）→ 读 todo 快照
   → `_verify-start` → `side_question({"op":"new","question":…})` 无工具单轮
   裁判（64KB 文本摘录 + 问句里带 todo 快照）→ `_verify-result`。孤儿修复：
   会话上台（`install_live`）时若 goal 仍 verifying 且本进程无在途校验 →
   发 `cancelled` 收口回 paused。
   （旁路监听插件 `G:\mirach-plugins\rpi-goal-iterations` 已退役、DLL 卸载，
   源码留存仅作参考。）

前端：`StatusPanelGoalModel` 扩成 ZCode 六态（rpi-goal 的 complete →
`verified`；verifying/notSatisfied/failed 由宿主校验器真实产出，见下段）；
新增 `buildConversationGoalIterationSummaries`（上游
`conversationGoalSummaryModel.ts` 逐条照抄：首轮标题 = 目标、后续轮 = 上轮
nextAction、完成轮数字圆环、N/M 计数、`data-goal-*` 断言属性；
**requiredIterationCount 不再 +1**——上游的"续跑开行"在宿主会多出一行空
迭代，宿主最后一轮快照就是当前轮）。迭代行额外渲染校验结论徽章
（pass/notSatisfied/failed），在途行显示「目标校验中」且
`data-goal-status=verifying`。实机：`/goal start`（自动首轮）→ 宿主记
iteration 1（todo 快照 0/2）→ 校验先 `verifying:{iteration:1}` 再落
`verifications:[{outcome:"notSatisfied", reason:"…待办未完成…",
nextAction:"完成未完成待办项「检查状态面板」"}]`（verifier 按上游规则查了
todo 清单，拒绝通过——真裁判语义）→ 面板行带 notSatisfied 徽章；历史 6 轮
goal 的迭代行实机同验。

**校验裁决语义（照 ZCode 逐条对齐）**

- **问句**：上游 `formatGoalCompletionVerificationPrompt` 原文逐条搬进 fork
  （objective 内联 `<untrusted_objective>` 转义、todo 自查条款、失败时
  nextAction 成为下一轮标题）；token 计数宿主没有 → 换成 Iteration /
  Turns used / Turn budget，并附本轮 todo 快照（side_question 的文本摘录
  不带工具输入/结果，todo 是唯一可复核的「工作状态」）。
- **裁决**：`{"passed": bool, "reason": string, "nextAction": string}`，
  解析 = 取最后一个 JSON 对象、`passed === true` 才算过、reason 缺失用兜底
  文案；**坏 JSON = fail-open 成 pass + 保留 reason**（上游语义，防止裁判
  链路故障把已交付目标卡死）；请求失败/超时 = `cancelled` → paused。
- **续跑**：`notSatisfied` + `nextAction` → 插件用 `SendMessage` 发一条
  `display:false` 的 model-only 消息驱动下一轮（预算耗尽则不续），与上游
  「validator 拒绝 → 继续迭代」同形；面板的「目标校验中」= status=verifying，
  结论徽章 = 本轮 verification。
- **实机**（插件驱动的完整回路）：`/goal start 用一句话回答 1+1 等于几` +
  用户消息 → status 依次 `verifying` → `verified`，`verifications:[{n:1,
  outcome:"pass"}]`（面板行带徽章、目标保持可见）；另一条不可达目标
  （CPU 降到 20°C）→ `notSatisfied` + 真 nextAction → **自动续跑第二轮**
  （turnsUsed 1→2，用户未输入）→ 第二轮再次 notSatisfied，turns 4/4 预算
  用尽 → paused。说明闸门、裁决、续跑、预算四条路径都走通。

**门禁（本轮）**：宿主 `cargo test` **702**、前端 `vitest` **1073**（86 文件）、
`tsc` 0 新错（hermes-mirror + sdk-upstream 既有基线不变）；fork 自身
`cargo test --release` **31** 条（含状态机/载荷解析/续跑提示词/预算闸 4 组新测），
在干净上游克隆里同样 31 条通过。
**工作流分区（宿主派生）**：`status-workflow-runs.ts` 从本线程 `plan` /
`dispatch` 工具调用派生（成功结果 `details.nodes` = 引擎
`Graph::to_details` 真形状：id/task/deps/status ∈ pending/running/done/
failed/skipped）。一次成功 `plan(action=set)` = 一条 run；dispatch 波更新
同图；pending/running 进分区，全 settled 进「已结束的工作流」页脚计数；
图快照缺席 → 步数字段缺席（不造 0/0）；被新 plan 替换且未收敛的旧图不伪装
终态（console.warn 后丢弃，引擎侧它已不存在）。UI 照抄上游
`WorkflowStatusSection` / `WorkflowRunRow`（灯 + 步数词 + 时长；Stop 不渲染
——orchestrator 没有取消面）。行/页脚 → 面板栏 `workflow-run:<runId>` /
`workflow-directory` 标签（新 `workflow-run-detail-pane.tsx`，节点图实时
派生）。**坑**：分区开合必须非受控（`defaultOpen={runs.length>0}` +
`key={activeId}`）；接成受控 state 默认 false 时，运行中的 run 只出现在
标题、行永远不可见（实机踩中）。实机：真模型 `plan(set)` 两节点 → 面板
「工作流 1 个运行中」+ 行（首节点任务、pending、时长）；真 `dispatch`
结果含 `details.nodes`（failed+skipped）——与派生规则一致（errored → 目录）。
单测：`status-workflow-runs.test.ts` 9 条 + 面板模型/goal 迭代 33 条。

### 上游 PR 裁定与窄版重提（2026-11-19）

- **bigfish1913/pi-rust #348（四件套引擎半）已合并**：两轮评审 6 个 blocker
  全修复后 APPROVED（过期围栏 / 跨进程 fs2 锁 + 唯一 tmp / 扩展 hook 结果
  保留 + 审批按改写后 args / 审批取消 fail-closed / message_agent
  send-cancel 分型 + delivery_id 校验 / 模块文档对齐）；遗留 nit（acquire
  文档声称的 Indeterminate 与实现的 Expired 矛盾）由维护者以 **#376** 落地
  并致谢——我们顺手开的 **#374** 因此关闭，无需动作。
- **pi-rust/rpi-package #336（完成校验宽版）关闭为 superseded**：评审两轮
  6 blocker 都已处理（fmt / forbid(unsafe) / CI workflow / 假宿主契约测试 /
  边界超时+行数上限 / complete-stop 语义迁移），但维护者裁定不落：
  布局基于 0.2.5 单体（#343 已模块化）、per-goal iteration 与
  complete/blocked/wait 语义上游已有、verifying/verified/failed 状态词表
  会重写七态模型（只为 UI 差异）、todo 快照与 rpi-todo 重复、unsafe 来自
  宿主 SDK 钉版（上游 0.3.20 仍 safe）。
- **按维护者窄版规格新开 #362**（feat(goal): host-recorded completion
  verdicts with verifier-directed continuations；branch
  `feat/goal-verify-verdicts` 基于 upstream/main c6f4877；本地克隆
  `E:\Temp\rpi-package-pr`）：七态不动，`/goal _verify-result` 隐藏宿主
  动词只**记录**裁决（有界 `verifications[]` 50 行/2k 字段 +
  `pendingNextAction`）；notSatisfied 必带 nextAction → 活跃目标保持活跃
  （waiting 被唤醒）、已归档目标复活回 active 槽（fresh id，stale 终端
  工具/旧裁决全被拒）；派发走**既有 worker**（同 revision 守卫 + 绝不
  注入 live run），verdict 以不可信任务数据转义引用进续跑提示词，
  pending 在 dispatch fold-back 消费（暂停插进来不丢）；pass 只记录并清
  pending、不启动 run；stopped 目标记录后等 `/goal resume`。
  测试 56 lib + 6 集成全绿（验收测试 = `goal_complete` 后宿主拒绝 → 复活
  → 恰好一条带 reason/nextAction/新 id 的续跑）；fmt / clippy -D warnings
  干净；`forbid(unsafe_code)` 未动。#336 已留言指向 #362。
- **宿主 vendored fork（`G:\mirach-plugins\rpi-goal`）不跟随窄版**：宽版
  （verifying/verified 词表 + 宿主裁判驱动 + AgentEnd 闸门）E2E 已验、
  继续在用；#362 是上游可接受的独立贡献，两边语义**有意分叉**——上游若
  收窄版，同步策略到时候再定。

## 引擎侧四件套 + 宿主桥（2026-11-18 夜，用户"全部做……pr给pi rust"）

**引擎侧改动都在 `G:\pi-rust-main` 工作树，PR 已提：pi-rust #348**
（https://github.com/bigfish1913/pi-rust/pull/348，基于上游 main 干净重建；
diff = task_lease.rs / approval_gate.rs / message_agent.rs 三个新文件 +
session.rs +50/-3 + 两个 lib.rs 一行。**镜像里用户自己的本地补丁不在 PR 内**）。
**已合并（2026-11-19）**，评审 nit 由上游 #376 落地。

| 件 | 引擎文件 | 宿主对偶 |
|---|---|---|
| 任务租约（fencing/终局回执/recover） | `rpi-harness/src/task_lease.rs`（落盘 `<session>.tasks.json`） | `pi_bot.rs`（prompt=task 身份+meta；`pi_bot_state` 出 task/tasks；`pi_bot_take_recovered`；`pi_bot_interrupt_task` 带 fencing）→ host-rpc `session.resume`/`task.interrupt` → canonical driver |
| 审批闸运行时三态 | `rpi-cli/src/approval_gate.rs`（AtomicU8 + handler + before_tool_call 组合在扩展 hook 后） | `pi_engine_bridges.rs`（`mirach://approval-request` + 600s 裁决）→ `engine-bridges.tsx` ApprovalDialog；模式钮三态 |
| agent 互发 | `rpi-cli/src/message_agent.rs`（内置工具，handler 未装不注册） | `mirach://agent-message` + 30s ack → 前端真投递/回信；**bot-launch 提示词里的 `hermes -p … chat` shell 指令是 hermes 形态，宿主实际走引擎工具** |
| 本机屏幕 RFB | 无（宿主子系统 `pi_display.rs`：GDI + RFB 3.8 WS + ticket + lease） | screen-pane 经 `resolveSiblingWsUrl('/api/display/ws')` 直连 noVNC。**2026-11-21 对齐：默认关闭**（hermes 本机网关没有 bot 屏幕，按钮打开是"此主机没有机器人屏幕 / 此机器人使用主机自身的显示器"）；`MIRACH_HOST_SCREEN=1` 才启用主机桌面镜像，仅作显式自测 |

**必读坑（都实测过）**：
1. **`durable_binding` 只在 `native_durable` 时填充**（engine session.rs 原逻辑）
   → 宿主嵌入（从不设 native_durable）里 message_agent 恒报
   "session binding not ready"。**修复 = 无条件 `set(harness.downgrade())`**，
   已进 PR 清单。改引擎后宿主需重编（tauri dev 不 watch path 依赖）。
2. **display lease 契约恒为对象**（gateway-contract：`holder:'agent'|'human'`）：
   返回 `null` 会让 screen-pane 的 `setScreenLease` 在释放路径读 `null.epoch`
   抛错（UI 卡"你正在控制"）。宿主 `pi_display.rs` 已按契约修（agent 占位 +
   单调 epoch）；`running = supported`（本机镜像恒在跑，硬编码 false 会让面板
   永远停在"已关闭/启动"）。
3. **display.status 的 `geometry` 是字符串**（面板头部拼文案），不是对象。
4. canonical driver 的 stop/retry 走 `task.interrupt`（带
   `execution_generation`）；陈旧 token 会被引擎拒（"stale task identity"），
   这也是**故意**的——绝不作用到另一轮。
5. `pi_bot_prompt` 的 taskMeta = 房间坐标（room_id/thread_id/turn_id/…），
   `recover` 出的 indeterminate 记录由 `session.resume` 的 `recovered_tasks`
   取出（take-once），driver 回写 `turn.failed` + reason_code `indeterminate`。

### 跨网关 relay + transport（2026-11-18 第二波，bots 的"核心"）

- **宿主两模块**：`pi_relay.rs`（hermes `tools/bot_relay.py` 对偶：持久仓
  `~/.rpi/agent/bot_relay/{outbox,claimed,replies,receipts}` + 四门 + TTL +
  未回执重投 + 先写者胜 reply + 独立 receipts）+ `pi_gateway.rs`（**JSON-RPC
  2.0 over WS `/api/ws`**，hermes 桌面端同款：ready/ping/事件推送/服务端请求
  答 -32601/2^n 重连）。`host.connections()`=裸数组、`profileRoutes`=每
  （连接×profile）一条、`agents`=远端并集（30s 缓存、瞬时失败沿用旧值）。
- **relay 总线在 Desktop**（上游事实）：每个网关四个门，Desktop 持有各连接
  socket 做 drain→deliver→reply 穿梭；本地目标（同网关）走直投（envelope 不经
  循环）；远端目标才进 envelope。**单连接时 drain 循环整体短路**（peerCount<2）
  ——测本地链路别拿它验证。
- **三个实测坑（都吃了亏）**：① Rust 事件名要与 host.onEvent 的点号→冒号映射
  **逐字**一致（`bot_relay.outbox.pending` → 前端监听 `…bot_relay:outbox:pending`；
  点没换成冒号的 API 就是死信道）；② `bot_relay.deliver` 回执**必须带
  `admission_id`**（或 refused:true）——Desktop settle 判定"回执指名准入"，缺了
  会把整个回执当"身份不可用"保留重投（实测目标 bot 连跑 13 轮）；③ 回执落盘
  **用独立 `receipts/<id>.json`**，不能吊在 claimed 上——远端来件不在本机
  claimed，幂等会整块失效。
- **E2E 方法**：`E:\Temp\mock-gateway.mjs`（无依赖手写 RFC6455 的 hermes 协议
  子集 mock；MOCK_ENVELOPE=1 开方向 A）。双向链路实测见 HANDOFF 同轮条目。

## ZCode 逆向对照环境（2026-11-15，继续对齐对话 UI 时必用）

不再靠读源码猜。ZCode 桌面版支持用环境变量隔离出**第二个实例**并开 CDP：

```powershell
$env:ZCODE_DESKTOP_APPLICATION_NAME='ZCode Debug'
$env:ZCODE_DESKTOP_USER_DATA_DIR='E:\zcode-debug-profile'
$env:ZCODE_DESKTOP_SESSION_DATA_DIR='E:\zcode-debug-profile\session'
Start-Process -FilePath 'D:\zcode\ZCode.exe' -ArgumentList '--remote-debugging-port=9444'
```

- 关键：ZCode main 会 `app.setPath("userData", runtimeUserDataPath)`
  （desktopRuntimeEnv.ts:72-82），所以只传 Electron `--user-data-dir` **无效**，
  必须用上面三个 `ZCODE_DESKTOP_*` 环境变量；否则单实例锁直接 `app.quit()`。
- 该实例与正式 ZCode 共用 `~/.zcode` 任务数据，但不抢窗口/单实例锁；
  只读对照用，别在里面发消息（会写用户任务数据）。
- CDP 端口 9444；`set CDP_PORT=9444` 后可直接用 `scripts/cdp.mjs eval/shot`。
- **主窗 + 设置窗是两个 page target**（9223 上 `?win=settings` 与 `/` 各一个，
  list 顺序不稳定）。用 `CDP_EXCLUDE=win=settings`（或 `CDP_INCLUDE`）按 URL
  选目标，否则会在设置窗里量对话区、得到全 null。
- 已实测的 ZCode 基准值（2026-11-15，**以 9444 实时 DOM 为准**）：
  - 正文字号 14px / 行高 24.5px（`text-ui-base leading-[1.75]`），段落 mb16，
    h1/h2 18/16px·行高 28·mt24/mb16，列表 my12/pl20/行距 6。
  - 工作段头 14/21、pb8、border .9px；header→组 20（实测是 header pb8 +
    组容器内部 `pt-5`）；组内容 mt8、rail ml8+pl16、gap8、
    `max-h 16lh+30*--spacing`。history-message 的子项（除 collapsible-content）
    一律 `mt-5`；collapsible-content 自身 `mb -4 / pb 4`。
  - **轮间距 = 76px**：每个 turn 是独立 SECTION，`pt-56 pb-20`；宿主旧值
    gap-y-6 只有 22.5px，整段对话会明显偏挤。turn 内 user→assistant 20px。
  - **user 气泡 = 四角统一 24、无描边**（border 宽度实测 0；类里的
    rounded-tr-xs 被 rounded-xl 覆盖）、padding 12/16、14/21。
  - **动作钮 = 24×24、圆角 6px、图标 14px、容器 gap 4px、常态 text-foreground**；
    条本身 `opacity-0` + hover/focus 显形，**始终挂载**（不是卸载）。
    assistant-ui 的 `autohide="always"` 是卸载（悬停行高跳变），要用
    `autohide="never"` + CSS 透明度。消息时间 12/18、subtlest、跟在按钮后。
  - composer radius 32 / padding 12 / gap 12 / border .5；输入 14/20、min-h40；
    **控件 28×28**：附件/上下文/模型触发器圆角 8（非胶囊），语音/发送圆形；
    模型触发器 14px 字、padding 0 6 0 8；工具行 gap 4。
  - 「工作中」= ChatLoadingOrbs（105 点球面→Z 字形，8240ms）。
  - **思考正文 = 纯文本**（ZCode `reasoning.tsx`：`whitespace-pre-wrap`，
    `text-ui-base` 14/21；**不要套 MarkdownText**——段落会吃到 `p` 的
    mb16 + leading-24.5，用户实报"思考的内容分段的间距有点大"）。工作区
    每一行（思考/工具/询问）实测都是 **21px 高、行间 gap 4px**；reasoning
    根容器必须 `flex flex-col`，否则 inline-flex 触发基线行盒，行高变 25。
  - **图标线宽 lucide 1.5**（本工程根字号 15px，`size-6/7/8` 分别只有
    22.5/26.25/30px，对 ZCode 的 24/28 全部要写死像素）。
  - **上下文用量环常驻**：窗口未知（models.json 没写 `contextWindow`）也渲染，
    环上叠 `?`、弹层写"窗口未知"；用量从 pi 最后一条带非零 usage 的 assistant
    提取（`usageFromPiMessages` → `HYDRATE.usage`，历史会话也有数）。
    **总决定价链**：models.json 的显式 `contextWindow` 永远优先（用户在环弹层/
    设置页写的值）→ 否则宿主侧 **model registry**（`src-tauri/src/
    model_registry.rs`，拉 https://models.dev/api.json 的 `limit.context`）
    回填；目录缓存 `<app_data_dir>/model-registry.json`，启动后台刷新（TTL
    24h），`pi_refresh_model_registry` 可强制刷新。回填点两处：
    ①`pi_list_models` 响应（UI/设置页）；②`build_harness_with` 里
    `resolved.model.context_window`（引擎压缩阈值 `should_compact` 也吃到
    真实窗口——**只改内存 model，不写用户配置**）。目录里没有的模型保持
    未知（不编默认值）。实测：models.dev 有 2581 条；`deepseek-v4.1-flash`
    → 1,048,576，`deepseek-v4.1-flash-1017` → 1,000,000（显式配置优先）。
  - **模式芯片 = 计划 / 完全访问两态，可切换**：`pi_run_command`
    （宿主新 IPC）直接调扩展 slash command `/plan start|exit`，与 rpi-cli
    RPC `execute_command` 同一 handler 契约（snapshot.commands() + handler +
    `OwnedString::from_raw`），**不需要改引擎**。计划态下插件
    `activate()` 会 `set_tools([read,bash,docs,plan_mode_complete])`——write/edit
    不在工具表里（**bash 不是只读沙箱**，扩展 README 原话）。
    **状态真值用 `/plan status`，不要只看会话条目**：rpi-plan-mode 0.2.3 的
    `active` 是 DLL 里的进程级 static，`persist_state` 只在 false→true 时写
    条目；切会话后条目可能是 off 而工具已被限制（或反之，见下条上游缺陷）。
    `pi_mode_state` 现在跑一次 `/plan status`，text 含 "Plan · Planning" 即
    planning。
    **上游缺陷（实测）**：`restore_state()` 在 SessionStart/Tree 只恢复
    `active/plan`，**不重新 set_tools**；切到没有条目的会话时也不重置 active。
    即"计划态中切会话"= 插件仍认为 planning，但新 harness 的工具表没被收紧。
    宿主不做 exit+start 补救（会清掉进行中的 plan）；UI 只如实显示状态。
    `RPI_PERMISSION_GATE=1` 是启动期开关（无运行时切换面），芯片如实标注。
- **2026-11-15 ZCode 对齐批次（逆向结论，全部实测/源码对照）**：
  - **工作段**：一轮一个总折叠块（`turnWorkOwner` = 轮尾 assistant 才建组）；运行中且收起时组头换成**当前活动项摘要**（思考显示流式末行；工具显示其摘要行；`QueuedSummaryContent` 300ms 翻滚）；完成后收起显示统计/时长；展开逐项平铺（左侧导线、隐藏行首图标）；最终正文恒在折叠区外；无最终正文强制展开。压缩显示改为对话内 `LiveCompactionRow`（正在压缩/已压缩 tokensBefore→tokensAfter/中断/失败四态）。
  - **标签栏**：`.dv-tab` 允许收缩（ZCode `flex 1 1 9.75rem`、min 60px、max 156px），标题 ellipsis + mask 渐隐；✕ 绝对定位、常态 `visibility:hidden;opacity:0`，hover/`:focus-within` 才显形（active 也不常显）；隐藏 dockview 自绘 `.dv-scrollbar`（只藏原生滚动条不够）；终端 `.term-*` 同款。令牌：`--tab-max-w/-min-w/-fade-offset`。
  - **输入框窄宽**：composer 根 `@container/composer`；`@max-xl`（<36rem）模式芯片只留盾牌图标、隐藏思考档位、模型名 cap 160px；`@max-sm`（<24rem）模型 cap 96px；其余按钮 `shrink-0`。**模型名宽态 cap 320px**（200px 会把 `deepseek-v4.1-flash-1017` 截断）。motion Popover 内容必须 portal 到 `document.body`（`container-type` 会让 composer 成为 fixed 子元素的 containing block，内联会整体偏移）。
  - **粒子**：`chat-loading-orbs` 形变目标 Z → **M**（4 段笔画按弧长等距采 105 点，x3..17/y4..16），颜色保持 `--brand`（#006fff）。
  - **附件**：图片走原生多模态（`POST /ag-ui images[]`，白名单 png/jpeg/webp/gif，单图 24MB）；视频/音频/文档引擎**无原生块**（`rpi_ai::Content` 只有 Text/Thinking/Image/ToolCall）→ 落绝对路径引用进 prompt（`read`/shell 自取），未知类型直接拒绝；POST body limit 64MB；拖放非图片用 `attachment_stage` 落 `%TEMP%\mirach-attachments`；纯附件消息允许发送（旧实现被静默丢掉）。
  - **bash**：Windows 上 `where bash.exe` 命中 `System32\bash.exe`（WSL stub，UTF-16LE 错误串 → 乱码）。引擎改为候选解析：`settings.shellPath`/`RPI_BASH_PATH` → Git 安装根（含 PATH 上 `git.exe` 反推，覆盖 `D:\Git`）→ PATH 非 WSL bash；WSL 一律拒绝；默认注入 `LANG/LC_ALL=C.UTF-8`（输出仍 UTF-8 优先、控制台代码页回退）。宿主 exe 需重编。
  - **终端**：spawn → 先 listen → `terminal_attach` 回放 backlog（1MB 有界）→ flush resize → focus；shell 候选 pwsh→powershell→ComSpec→cmd；cwd 取会话工作区（显式目录不存在 = Err）；`TERM=xterm-256color`；Windows IME composed-text 兜底；可见性变化时 fit+focus；页签名 = 项目名 + 最小空位序号。
  - **状态面板**：补「目标」（`goal-state` 条目，rpi-goal；3s 轮询）与「智能体」（本线程 `delegate_task` 且 `timing.completedAt` 缺席 = 运行中）分区；面板宽 320px（不是 `w-80`=300，根字号 15px）。
  - **项目/会话索引**：`pi_sessions_index`（跨 `settings.sessionDir` + 项目根 + cwd 扫描，带 skipped/roots 诊断）、`pi_projects_list/save/delete/restore/reorder`（session-meta.json 内 projects/sessionProjects，软删/恢复/重排）；设置页新增「项目」「归档会话」两节；侧栏「移到项目」经 `session_meta_set` 的 sessionProjects 切片持久化（无专用 IPC，写后回读校验）。

- **流式投影铁律**：同一 tool 边界内只保留一个 text part，thinking 一律插到
  该 text part 之前（对齐 pi 落盘 `[thinking, text]`）；否则 live 的
  `text→thinking→text` 会和完成后形状不一致（用户："思考和结论穿插"）。
  `prompt_inner` 的 drain 必须在 prompt 返回后显式停（watch 信号），
  不能等 broadcast sender 关闭——旧 drain 会继续订阅后续 run，同一 delta
  被推 N 次（实测 314 组重复）。

## 已知的环境陷阱

0. **C 盘空间布局（2026-11-14 满盘处置，别再往 C 盘堆缓存）**：C 盘曾只剩
   0.7GB。已迁/已清：`.cargo\targets` → `E:\cargo\targets`（**junction**，
   cargo 实测正常）、`.cargo\registry` → `E:\cargo\registry`（junction）、
   用户 TEMP/TMP → `E:\Temp`、npm cache → `E:\npm-cache`、旧 ZCode rollout
   日志（保留当前会话文件）。**仍占 C 盘的大户**：`~/.zcode/cli/rollout`
   的当前会话 model-io 日志（单个 8GB+，会话结束才能动）、
   `~/.zcode/cli/db`（3.2GB，ZCode 会话库别删）、Roaming\Tencent（用户数据
   微信/QQ，未动）、Roaming\2345Pic / 360se6（用户数据未动）、
   `~/.rustup`（2.6GB，迁 RUSTUP_HOME 有风险未动）。新工具缓存/大文件
   一律放 E 盘；`robocopy /E /MOVE` + `mklink /J` 是搬家套路。

1. **dockview 官方 CSS 必须显式 import**（`main.tsx`：
   `import 'dockview-react/dist/styles/dockview.css'`）——漏掉则 `.dv-*` 定位规则
   全缺，三组渲染成垂直堆叠裸 div。
2. **样式域是 `.dockview-host`**（flexlayout 时代的 `.flexlayout-host` 已不存在）。
3. **vite watch 必须排除 `crates/**`**：agent-protocol 有独立 `target/`，cargo 锁
   `build_script_build-*.exe` 时 chokidar EBUSY 杀死 vite → 窗 ERR_CONNECTION_REFUSED。
4. **CDP 端口 9223 走 `additionalBrowserArgs`**（`tauri.conf.json` 的
   `--remote-debugging-port=9223`）。wry 下这是标准 WebView2 开关。
   `tauri.prod.conf.json` 里该值为空（生产不带调试口）。
5. **窗口最大化"闪烁回来"的根因是自家 `fit_to_monitor`**：最大化窗高 ≈ 工作区
   恒大于旧阈值，250ms 防抖后 set_size 缩回。已加 `is_maximized` 守卫。
6. **前端窗口命令的权限面**：`capabilities/default.json` 是白名单——加命令先加
   权限，否则报 "window.xxx not allowed"。
7. **同值 `setSize` 可能是 no-op**：API 返回成功、`innerSize()` 也报目标值，但
   viewport 没实际 resize。恢复路径 = 先设一个不同值再设目标值（
   `lib/window-reset.ts` 的两步恢复法）。
8. **winit 的 dragging 标志会被"没有物理按键的 startDragging"毒死**：CDP 合成
   pointerdown 触发 startDragging → OS 不进模态移动循环 → 标志永卡 true →
   之后所有顶栏拖拽静默失效。**判定命令必须用物理级输入**；实例被毒后重启即愈。
9. **CDP 动态 import 的项目模块 ≠ 页面静态 import 的实例**：`import('/src/.../x.ts')`
   在 vite 下是第二个模块实例，模块级变量不共享，行为验证会得到假失败。
   **行为验证走真实 UI 路径**；只在纯函数探针里用动态 import。
10. **CSS 注释里禁止半角「星号紧跟斜杠」连写**：CSS 注释不嵌套，`/*` 会在注释内
    再次开启注释 → 整个 `:root` 块被丢弃，令牌全部 undefined（`var(--x, fallback)`
    恒取 fallback）。排查法：`var(--token, 777px)` 探针看是否恒为 777。
11. **main.tsx 样式 import 必须先于 app 图 import**：ESM 按 import 序深度优先求值
    ——app 图（含 ease.ts 顶层 getComputedStyle 令牌读取）先求值会拿到未注入的
    `<style>`，全部静默回退内置值。
12. **CEF 相关坑已随换栈消失**（不再需要 CEF 二进制同目录、RemoteDebugging、
    `Local State` 清理等）。若将来重新评估 CEF，重读该 runtime crate 的文档。
13. **vite preview 服务的是 `%TEMP%\mirach-dist`，不是仓库 `dist`**（2026-11-15
    实锤）：常驻预览命令是 `vite preview --outDir %TEMP%\mirach-dist --port
    1430`。往仓库 `dist` 构建**不会生效**——页面仍加载旧 hash，改了前端看不到
    （本次设置页白屏修复因此多绕一轮）。判定：页面 `script[type=module].src`
    的 hash 是否存在于被服务目录。构建必须带
    `--outDir "%TEMP%\mirach-dist" --emptyOutDir`。
14. **改 Rust 后 `cargo build` 会因运行中的 exe 报 os error 5**：先
    `taskkill /IM mirach-harness.exe /F` 再 build；重启时 WorkingDirectory
    设为 `src-tauri\target\debug`（CEF/WebView2 依赖文件在同目录）。
15. **面板栏签条被 open 锚误藏（2026-11-15 实锤）**：
    `.dv-tabs-and-actions-container:has(.dv-open-tab-title){display:none}` 的
    原意只是藏「**只有**打开页」的空态签条；但 open 与实签同组（拖入 /
    `moveTo` / 存档异常都会发生）时整条被藏——用户报「标签页没了」。
    判据必须收窄为 `:has(.dv-open-tab-title):not(:has(.dv-default-tab))`
    （open 签渲染 `.dv-open-tab`，实签渲染 `.dv-default-tab`；**嵌套
    `:has` 是非法选择器**，不能写 `:has(x:has(y))`）。
    另：直接把面板 `moveTo` 进 open 组不会带 `params.region='panels'`，
    `handlePanelAdded` 的撤锚与 `handlePanelRemoved` 的末签判据都认不出它
    ——手工/测试建面板必须补 `region`，正式路径走 `openPagePanel`。
16. **终端「文字挤在一起」= 隐藏态启动的尺寸竞态（2026-11-15 实锤）**：
    面板在后台/零尺寸时 xterm 只能按内置 80×24 fit；先 spawn 再用真实尺寸
    resize，ConPTY/PSReadLine 会重绘旧屏（banner 与提示符在行 0 和行
    41 各出现一次 = 用户看到「内容被撒开/挤在一起」）。同时隐藏态
    `term.open()` 的滚动同步 rAF 与 `dispose()` 竞态会抛
    `Cannot read properties of undefined (reading 'dimensions')`。
    修法（terminal-pane.tsx 的 `ensureSpawned`）：**只有容器
    clientWidth/Height > 0 才 `term.open` + fit + spawn**；隐藏时挂起，
    由 ResizeObserver / `onDidVisibilityChange` / 活动签 effect 重试。
    `term.open` 之后才存在 textarea，输入法兜底的监听也必须随之延迟挂载。
17. **「已查阅 N 项，已执行 M 命令」总项（2026-11-15 最终定稿，ZCode 9444 实时
    DOM 为基准）**：ZCode 的折叠轮**只有「已工作 N」，没有统计字**——统计是
    展开后内层 `ConsecutiveSummaryGroup` 的头（9444 实测：折叠 trigger 文本
    仅「已工作 12 分 14 秒」，展开 content 里才是「已查阅 11 项…」）。
    分组规则（`groupConsecutiveAssistantSummaries`）：思考 + explore/run/
    change/session 工具是摘要行；**assistantText 正文、子代理 Agent/Task、
    工作流工具、未归类工具（MCP/ToolSearch/ask_user…）、待审批行、图片/文件**
    是边界，边界后开新组；todo 行被过滤（不断组）。新 user 轮、以及最后正文
    之后的 following 工作也会各成新的组。ZCode 的场景里组内只有「思考 +
    工具」行，没有正文 commentary（9444 实测组内子行全是这两类）——所以它
    看起来一轮一个总项。
    **宿主的两处有意偏差**：
    ①pi 在每个工具批次前写 commentary 正文；严格按 ZCode 的正文边界会碎成
    十几个组头，宿主把非空正文并进当前组（不新开组）；
    ②ZCode 组内 <2 行平铺；宿主单行也建组头，避免「第一条工具裸行、第二条
    到达才变组头」的跳变。
    组默认**收起**；运行中收起头滚动最新动态摘要，完成后收起头显示统计；
    用户点开才看到思考/正文/工具行。
18. **运行态只允许一个「工作中」，且挂在输入框上方（2026-11-15 用户定稿）**：
    ZCode 的观感是 composer 上方一行 orbs + `工作中 N`；消息内没有
    「仍在工作」，也没有轮尾第二个加载位。宿主曾把 ChatLoading 迁到轮尾
    （`aui_turn-loading-slot`），用户明确要求回到输入框上方——已回退为
    footer 单实例。`MessageStallIndicator` 已删。计时起点取当前 run 的
    assistant `createdAt`（重启/切会话恢复运行轮不再从 0 计时），0 秒也
    显示时长。orbs 动画驱动改用 `setTimeout(16ms)`（CEF 下 rAF 会停 400ms+
    → 球体看起来冻住）。
19. **工具行对齐要点（2026-11-15）**：`read` 用放大镜 + **文件名**
    （完整路径进 tooltip）；`websearch/web_search` 是 ZCode search 行
    「查找 {query}」不可展开（旧 WebSearch 结果卡解析不了 rpi 的纯文本
    结果，退化成 JSON——已删）；`webfetch/web_fetch/fetch` 单独一行
    「网页抓取/正在抓取 <url>」，prompt 不能替代 URL；`ask_user` 运行中
    不可展开（`canToggle={!running}`）；bash/powershell 的英文
    `description` 不显示（退回 command；中文 description 保留），避免
    「已执行 Run radio tests」这类英文夹在中文界面里。
20. **运行中插话 / 排队（ZCode 源码 + 9444 实测，2026-11-15）**：
    ZCode 默认 `followupMode = queue`（设置 `zcodeInteractionBehavior ===
    "guide"` 才切 guide）；运行中输入框 placeholder 是「继续输入以排队后续
    修改」，Enter 把消息加入 **follow-up 队列**，不是停止。**有草稿时停止钮
    隐藏**（`showStopControl = canStop && !hasDraftToSubmit`），停止走 Esc
    ——所以运行中不可能同时出现「发送」和「停止」两个黑按钮（宿主曾同时
    渲染，用户实报"两个发送按钮"）。队列面板项可 Steer/Send now/Edit/
    Remove；stop 或 run error 时队列暂停并可 Continue。Ctrl/Cmd+Enter 在
    queue 模式是反向投递（startNow/steer），guide 模式反之。
    宿主落地：
    - 运行中有草稿 → 只渲染「排队消息」按钮（普通 onClick 直接
      `aui.composer.send()`；核心 `ComposerPrimitive.Send` 在 running &&
      !capabilities.queue 时是 disabled 的）；无草稿 → 只有停止钮；Esc 停止。
    - Enter 在 `onInputKeyDown` 里拦截（核心默认 Enter 在 running 且无
      queue capability 时直接 return）→ `aui.composer.send()` → runtime
      onNew 入本地队列。
    - **lane 收尾竞态**：RUN_FINISHED 到达 ≠ prompt 返回，引擎 lane 仍
      busy，POST 会得到 "Lane main already has an active run operation"。
      新增 IPC `pi_lane_busy`（`AgentHarness::snapshot().active`）；onNew
      与队列 drain 先查它，busy 就留在队列；drain 最多等 30s，仍 busy 则
      2s 后重试（不硬发、不丢消息）。UI idle 但 lane busy 时 enqueue 会
      自排一次 drain（否则没有 run 收尾事件可等）。
    - 未做：真 steer（`AgentLane::steer` 引擎已支持，缺 IPC 与「已引导」
      行渲染）。



## 架构（详见 `docs/architecture.md`）

```
L1 前端（纯投影，只渲染不持真相）
   assistant-ui（聊天 Store + 渲染，永不 innerHTML agent 产出）· dockview（布局）
   shadcn/ui · TanStack Query（非会话查询）· Zustand（UI 状态）· XState v5（run 轮次机）
L2 桥接层（双通道正交）
   AG-UI HTTP+SSE（axum，127.0.0.1:0 + token，经 IPC 下发端点）
   Tauri IPC（会话 CRUD / UI 上下文 / 窗口/文件/通知 / A2UI $action target:client）
L3 Rust 应用层（src-tauri）——持 UI 上下文与业务数据，不持 Agent 会话真相
L4 pi-adapter / pi SDK——**会话真相**（JSONL）
L5 Tauri v2 Mobile（未做）
```

**唯一真相源**：UI 态 = Zustand；run 生命周期 = XState；会话消息/分支 = pi；
业务数据 = SQLx；审批态 = Rust ApprovalRegistry；事件传输序 = AG-UI seq。
任何字段出现两个写入者 = 设计错误。

## hermes peer lending wire（2026-11-19）：WS 方法分派 + `/v1/runs` 路由

grant 基础层（HMAC 签发/校验/scope/fingerprint/execution policy digest）之上，本轮补齐
对端可调用的**路由层**，让 hermes Desktop/网关能把 mirach 当作 peer lender：

- **WS `/api/ws?token=`**（axum WebSocket，挂在 peer 服务上）：
  accept 后首帧 `gateway.ready`（含 `room_link.catalog`）。方法面 = lender 面
  （`gateway.ping` / `profiles.list` / `groups.capabilities` / `groups.peer.invite` /
  `groups.peer.revoke`）+ **home 面**（`groups.peer.register` 经 `pi_groups::rpc_dispatch`
  并带 live `_probe` 探测；`groups.list/state/log/create/send/stop/continue/retry/discard/
  driver_append` 同一校验链）+ **会话面**（`session.create/resume/list/interrupt/compress`、
  `prompt.submit` → bot 泳道）。未知方法答 `-32601`；`groups.state` 带
  `driver_status.peer_routes`（Desktop `peerMemberStates` 读它）。
- **`groups.changed` 真实扇出**：`groups.*` 变更成功后（IPC 与 peer WS 共用
  `pi_groups::rpc_dispatch` 入口）向所有 peer WS 广播 `{room_ids, broadcast_id}`；
  `gateway.ready` 的 `change_events` 为 `true`，`replay_epoch` = 进程代际（毫秒）。
- **HTTP（同一 peer 服务）**：
  `GET /v1/room-members/capabilities`；`POST /v1/room-members/invitations`（201）；
  `POST /v1/room-members/grants/refresh`（403 `room_reauthorization_required` /
  `room_execution_policy_changed`）；`POST /v1/room-members/grants/revoke`（空体幂等）；
  `POST /v1/room-members/runs/close`；以及 `POST /v1/runs`（幂等 admission，202；
  无 grant 时走 Bearer 宿主令牌的 API-key 普通 runs 面，房间字段无 grant 一律
  `room_grant_required`）、`GET /v1/runs/{id}`（可轮询状态，含 `waiting_for_approval`）、
  `GET /v1/runs/{id}/events`（SSE，`id:` 序号 + `run.status` / 终局 `run.<status>`）、
  `POST /v1/runs/{id}/stop`（fenced，`stopping`）、
  `POST /v1/runs/{id}/approval`（仅 `once`/`deny`）、
  `POST /v1/runs/{id}/clarify`（回灌 todo ask 邮箱）、
  `POST /v1/runs/{id}/steer`（运行中注入指导，`accepted:true`）、
  `POST /v1/runs/{id}/resolve-unknown`。
- **台账**：`src-tauri/src/hosted_rooms/grants.rs`——撤销围栏
  `hosted_room_peer_reservations` / `room_grant_is_revoked` /
  `peer_room_grant_is_current`（三张第 4 层表 P1 已建，未改 schema）；
  `src-tauri/src/pi_peer_runs.rs`——运行记录 + 房间↔隐藏泳道会话映射（`peer-runs.db`，
  与 state.db 分库）。
- **成员轮次落地**：`/v1/runs` 的 prompt 转进 bot 泳道（`Group: <room_id>` 会话），
  `pi_bot_state` 增 `last_status` / `last_output` 供轮询终局；monitor 线程在轮次结束后
  写回 durable 状态，`stop` 走 `pi_bot_interrupt`，`steer` 走 `harness.steer`
  （`pi_bot_steer`），`approval` 走 `pi_bot_approval_respond`，`clarify` 走
  `pi_bot_answer_clarify`。
- **与上游的已知差异（非裁剪借口，均有因）**：`driver:false` + `persistent_process:false`
  （宿主是桌面进程，群聊驱动在 mirach 自己的 canonical-group-driver；不假称常驻网关）；
  `profiles.list` 单行（mirach 无 profile 系统，bot 是插件概念）；
  SSE 事件按 durable 状态迁移生成（宿主没有 hermes 的 token 级 agent 回调流）；
  `resolve-unknown` 以本宿主 run_id 作 admission_id 匹配。
- 门禁：`cargo check` / `cargo test`（724 条，含新增 7 条 grant/dispatch 单测与
  5 条台账单测）/ `vitest 1082` 全绿；实机 E2E 全链通过（WS invite/revoke/session.*/
  groups.list、HTTP invitations/capabilities/runs/stop/steer/SSE/API-key runs、
  runs/close，真模型回复）。

### 全链对账轮（2026-11-19 续）：hermes 客户端语义 E2E + 三个实机缺陷

E2E 脚本 = `E:\Temp\peer-hermes-wire-e2e.mjs`（仓库外临时产物）：**完整按 hermes
客户端语义**逐条走（`canonical-group-peers.ts` 的 `peerTargetState`/`seatPeer`、
`hosted-room-peer-http.ts` 的 `_admit_dispatch`/`refresh_grant`/`stop_receipt`），
对运行中的实机 app 跑：capabilities 准入检查 → WS `groups.peer.invite`
（ttl=86400 + status_ttl=30d 的 seatPeer 边界值）→ `groups.peer.register`
（live probe）→ `/v1/runs` {input,hosted_room_dispatch} + `Idempotency-Key:
room:{task}:{gen}` → 重放 `replayed:true` / 换体 409 → 轮询终局读 `output`
（真模型 3+4=7、5+6=11）→ grants/refresh + 替换 grant 探活 → gen2 派发 →
`stop`（空体）→ `stopping`→`cancelled` → lender `groups.peer.revoke` →
再派发 403 `room_reauthorization_required` → 全绿（`HERMES_WIRE_OK`）。

**E2E 当场抓到的三个真缺陷（都已修）**：

1. **`MAX_STATUS_GRANT_TTL_SECONDS` 少乘一个 60**（`pi_gateway_peer.rs`）：
   写成 `30*24*60` = 12h，上游是 30 天 → seatPeer 传 `status_ttl_seconds=30d`
   时 WS invite 直接 `room grant lifetime is invalid`（旧 E2E 只传 ttl，没测
   horizon 边界，漏了）。修 = `30*24*60*60` + 新单测
   `invitation_honors_full_status_horizon`（30d 边界过 / 30d+1 拒）。
2. **`groups.peer.register` 回执 `mode` 写的是 "desktop"**：上游回 link mode
   **`"direct"`**（`hosted-room-wiring.ts` register 回执）。同时 probe 的
   `home_install_id` 校验按上游对齐**本机 authority id**（原写成房间 authority
   id，单机同值时无差，但口径要正）。修 + E2E 断言 `mode === "direct"`。
3. **冷启动假 `interrupted`（真 bug，E2E 首发轮次必现）**：monitor 与
   `resolve_run_status` 都用「bot 泳道此刻不在 running」当终局/重启信号——
   第一条 dispatch 要现建会话，提交后到轮次真正开跑之间有窗口，running 仍为
   false → 轮次被误写成 `interrupted`（"gateway restarted"）。修法 =
   **真终局信号**：
   - `pi_bot.rs`：`BotRunState.last_turn_seq` 终局计数器（与 running=false /
     last_status 同一临界区 +1），`pi_bot_state` 透出；
   - `pi_peer.rs`：admit 在提交前记 `pre_seq` 传 monitor；monitor **只在
     `last_turn_seq > pre_seq` 时收口**（30 分钟上限，超时如实 failed 不空转）；
   - `pi_peer.rs`：进程内活跃 run 注册表（`active_peer_runs`），
     `resolve_run_status` 只有**不在注册表**时才判 interrupted（真重启残留），
     在表内 cold 窗口保持原态；`stop` 对不在表的活态记录同样按重启收口。

**如实记录（非缺陷）**：lender catalog `persistent_process:false` —— hermes
Desktop 的 `peerCatalogProblem` 要求 true 才肯把 bot 借进别人的房间；上游对
**Desktop 管理的网关**同样报 false（`catalog_mapping`：`HERMES_DESKTOP=1` 时
恒 false），即 hermes 自己要求 lender 是 `hermes serve` 常驻进程。宿主是桌面
应用，报 false 是与上游同款的老实话——真 hermes Desktop 会因此拒 seat
（`persistent_process_required`），wire 本身全通（E2E 已证）。mirach↔mirach
走原生 peer 面，无此约束。

**仍存的已声明间隙**（未动）：`driver_status` 只有 `peer_routes`（无
`working`/`counts`/`member_activity`/`routing_modes`，插件 UI 优雅降级）；
room-link 状态只在 register 写 `registered`（无 `needs_reauthorization`/
`unavailable` 的写入者）。

## 多会话并列窗格（2026-11-19/20，hermes `_sessions` 模型落地）

**结论先行**：`session-N` dockview 窗格从"只能看"变成**真正能并行收发**。
此前 `side_open/side_prompt/side_interrupt` 是恒 `Err` 的占位（rpi 竖链时
误判"非 main lane 只读"挡住了整条路），agui 对 `thread != "main"` 走
`side_*` → 非活动窗格一发送就 `200 {"runId":null,"error":"…分栏（rpi 非
main lane 只读）…"}`（实机复现）。

**根因澄清**：rpi 引擎根本不禁止多会话——`session::build` 每次返回独立
`HarnessLive`（各自 harness/lane/writer lease/broadcast），"非 main lane
只读"说的是**同一会话内的 side lane**。限制是宿主 `EngineShared.live:
Option<…>` 这个单柄假设。hermes 对偶 = `tui_gateway/server.py` 的
`_sessions` 注册表（每个会话一条活记录）+ `prompt-submit-<sid>` 每轮一线程
+ Desktop 的 session tile（`session-states.ts`：中央缓存摄取**所有**会话事件
，tile 只是投影）。

**落地（全部在 Rust，前端协议零改动）**：

- `EngineShared` 增 `side: Mutex<HashMap<thread_key, Arc<HarnessLive>>>`；
  `live`（前台）+ `side`（窗格）+ `retired`（退役保租约）**三张归属表**
  兜住单写者约束：同一会话文件不允许主柄与窗格、或两个窗格同时在场
  （重建必撞 "writer lease is already held"）。
- `side_open(thread, path)`：幂等复用（同键同路径直接 Ok）；`retired`
  命中 → 迁出复活（不重 acquire lease）；否则按会话文件反推工作区
  `build_harness`（复用 `workspace_from_session_path`），attach 该桥的
  `ui_dialog` 邮箱；`watch_runs`（goal 校验）只对新建挂。
- `prompt_inner` 抽出 `run_prompt_on(live, …)`（前台与窗格共用排水逻辑）；
  `side_prompt` / `side_interrupt` / `side_lane_busy` / `side_close` 全真。
  `pi_lane_busy(thread)` 按 thread 路由（main → 前台，窗格键 → 该窗格句柄）。
- 切前台协调：`open_session` 先查 side 表——同路径句柄直接**上台复用**
  （不重建，lease 不冲突）；`delete_session` 对窗格在场会话拒绝
  （"该会话正在窗格中打开"）。窗格未 mount 的句柄暂留 side 表（应用级
  生命周期；`side_close` 退役入口已备，未接前端）。
- **已知边界（如实）**：窗格里的 ask/审批卡不渲染（`Thread scoped` 跳过
  主会话单例的 ApprovalCards/AskCards，后端注册表也只扫前台邮箱）——
  窗格里触发交互工具会等超时；要对齐 hermes tile 需把 ask/approval 按
  thread 分桶（后端注册表加 `thread` 维度 + 前端 tile 内渲染），单独一轮。
  排队/steer 在窗格内是 fail-loud（与主会话同语义）。

**实机 E2E**（`E:\Temp\peer-tabs-e2e.mjs`，仓库外）：新建 A/B 两会话 →
A 主柄预热落盘 → B 上台（A 退役）→ **主柄 B 与并列窗格 A 同时 POST**，
两条 SSE 各自收到完整回复（11 / 7），无串扰 → side 上起长 run，
`pi_lane_busy(side)=true && main=false` → `pi_interrupt(thread=A)` 只停
窗格 → `pi_open_session(A)` 从 side 表上台复用（`messageCount` 连续）。
TABS_OK。门禁：cargo test **726** / vitest **1090**（88 文件）。

## 语音 402 诊断（2026-11-19，用户报"语音会话已断开：WSS 连接失败"）

**根因 = MOSS 账户余额不足，不是宿主 bug**。原始握手探针对比（raw
Upgrade，同端点 `api.mosi.cn/v1/realtime?model=moss-live-1.0`）：

| 请求 | 响应 |
|---|---|
| 用户真 key | **402 Payment Required**，body `{"error":{"code":"insufficient_credits","message":"billing error"}}` |
| 伪 key | 403 `iam api key auth failed` |
| 无 key | 403 `missing bearer api key` |

即：端点/协议/模型/鉴权通道全部正常，**这个 key 的账户积分用完了**
（11-15 配 key 实测全链时还有免费额度）。处置 = 平台充值/换 key
（设置 → 语音 → MOSS API key 只写不读）。

**顺带修**：`pi_voice_moss.rs` 握手错误原本只透传 tungstenite 的
`HTTP error: 402 Payment Required`，**不含 vendor body**——用户看不出是
计费问题。新增 `describe_handshake_error`：`Error::Http` 时解 OpenAI 风格
错误体，附成 `HTTP error: 402 Payment Required（insufficient_credits:
billing error）`（解不出 body 原样返回）。单测
`handshake_error_includes_vendor_body` 锁 402 体 + 非 HTTP 错误透传。

## 侧栏切换性能 + 系统托盘（2026-11-19，两边都照上游对偶）

### 侧栏会话切换（内置 agent 完成，本仓核验后提交）

**hermes 对偶**（`open-session.ts` 的 `openSession → focusOpenSession` 先前端短路、
再 resume RPC）。三处改动：

1. **同会话短路**（`runtime.tsx::switchToThreadPath`）：`id === currentThreadIdRef.current`
   时只 `showChat()` 返回——点已在看的行不再重建 harness/全量水合；
2. **乐观高亮**：点行立即 `setActive(id)` + `setCurrentThreadId(id)`，不等
   `pi_open_session` 往返；失败时 catch 里**回滚选中态**（否则侧栏高亮一行、聊天区
   却是旧会话——比不亮更误导）；`refreshThreads()` 从 await 改为 `void + catch`
   （目录统计不阻塞切换感知，失败 console.error 可见）；
3. **`rowMetaCache`**（`thread-list.aui.tsx::useSessionRowMetas`）：WeakMap 按 item
   引用缓存行投影——`threadItems` 每次刷新是新数组，全量重建会让每行都换新对象、
   下游 memo 全失效（会话越多越卡）；附带删掉三连 `prune` 的复制粘贴冗余（留 1 次）。
4. **⋯ 左键开菜单修复（2026-11-19 冒烟实测发现）**：会话行菜单是受控
   ContextMenu（`open={menuOpen}`），但 `onOpenChange` 只处理关闭——⋯ 点击
   （ContextMenuAnchor.onClick → `setOpen(true)`）的打开请求被吞，**该行 ⋯
   永久点不开**（右键路径直写 `setMenuOpen(true)` 所以正常）。修复 = 双向镜像
   `setMenuOpen(next)` + 关闭时 `setMenuAnchor("trigger")` 复位（右键把锚态置
   "point" 后不复位，会让该行 ⋯ 从此失效——`ContextMenuAnchor.onClick` 里有
   `anchor !== "trigger"` 早退）。**受控动效菜单的 onOpenChange 必须镜像双向**；
   其它 ContextMenu 调用点均为「右键-only、point 受控」，单向无此问题。

### 系统托盘（ZCode `desktopTray.ts` 完整对齐）

Rust 侧在 setup 里建（`main.rs`），**核心语义早就在**（左键/双击=显示主窗、✕=
隐藏到托盘、右键菜单），本轮把菜单补到 ZCode 对齐：

| ZCode 菜单 | 宿主 | 实现 |
|---|---|---|
| 打开 ZCode | 打开 Mirach Harness | `show_main` |
| 新建任务 | 新建任务 | `show_main` + emit `mirach:tray:new-task` → 前端桥 → `triggerNewChat`（段头新建钮既有通道，app-context-menu 导出） |
| 打开工作区 | 打开工作区 | emit `mirach:tray:open-workspace` → 前端桥 → 文件夹对话框 → `sessionWorkspaceStore.requestCreate`（composer 工作区行同一请求桥） |
| 关于 ZCode | 关于 Mirach Harness | `pi_open_settings_window(Some("updates"))`（设置窗「版本与更新」节） |
| 检查更新（prod）/ 导出日志 | **不渲染** | 宿主无对等面（更新面在设置里，导出无入口）——不放假入口 |
| 退出 | 退出 | `app.exit(0)` |

- 前端桥 = `components/layout/tray-bridge.tsx`（挂 `app/index.tsx` 的 App 根，与
  EngineBridges 并列）；事件名 `mirach:tray:new-task` / `mirach:tray:open-workspace`。
- ZCode `executeTrayCommand` 的**顺序契约**：先 `showCurrentWindow()` 再执行命令——
  Rust 侧 `show_main` 之后才 emit，前端不做聚焦。
- **closeToTray 陷阱已消解**：此前 ✕ 隐藏后没有任何入口把窗口调回来（"打不开"事故
  的根因之一）；托盘菜单「打开」与左键即恢复入口。close 偏好关（`closeToTray=false`）
  时 ✕ 仍走 `app.exit(0)` 真退出（`wire_window` CloseAction::HideToTray 运行时读偏好）。
- 托盘图标 = `app.default_window_icon()`（bundle icon.ico）；tooltip = "Mirach Harness"。
- 门禁：`cargo check` 0 错 / `cargo test` 724 过 / `vitest` 1073 过（86 文件）/
  tsc 非镜像区 0 错；实机 exe 启动 10s 存活（托盘创建无 panic，已杀干净）。

## 会话打开/切换性能第二轮（2026-11-19，用户："切换会话不卡顿……切换长会话
## 更慢，bot 切换也很慢"；"参考 hermes 是怎么管理的"）

**分层实测（先测再改，11MB / 2036 条消息的巨会话 01a1df20 为基准）**：
引擎侧 `pi_get_messages` 冷 3.9s / 热 1.4s（7.8MB 载荷）、
`pi_get_timeline_markers` 0.9s、`pi_get_state` 0.35s（内部 `snapshot_stats`
全文件重扫）、`pi_list_sessions` **4.1s**（每次 run 收尾的 refreshThreads 都
付一遍：read_snapshot 重放全部 39 个会话 + 又一次 `read_to_string` 整文件
只为读 header 首行）。前端 hydrate 转换本身只要 2ms（7.8MB → 140 条
TurnMessage）——**地板全在引擎重复重放 + IPC 载荷**。

### ① hermes 视图窗移植（`render-weight.ts` + `transcript-window.ts`）

hermes 的 render-weight + transcript window 逐条移植（纯函数 + 9 条单测）：
`partPaintWeight`（text/reasoning=ceil(chars/512)；todo 族=0；卡类工具 6；
其余 1）、`selectTranscriptWindow`（**从最新往回按轮累计**，够预算且 ≥
MIN_VISIBLE_TURNS=8 才停；轮永不切开）、FIRST_PAINT=20 → FULL=600 分步
（rAF `nextBackfillBudget` +48/帧）→ `expandBudget`（"显示更早"按钮 /
滚到顶继续上滚）。接线在 `thread.aui.tsx::MessageTurnList`：**切会话按
`ids[0]` 复位预算**（render 期 reset，不靠 effect）、只裁**渲染**不动
store 与 scrollTop。**与 hermes 的差异**：后端分页（tail 120 行
`getOlderSessionMessages`）**未移植**——宿主 store 仍是全量水合，此窗只管
DOM；巨会话首屏仍受 IPC 载荷约束（下节的缓存把热路径砍到 0.6s）。

**TurnGate 已退役（2026-11-24）**：轮级 IntersectionObserver 卸载 + 等高
占位已删（用户实报"长会话往上滚动没法滚动、闪烁；切换会话也有闪烁"）。
此渲染窗口保留；不再按视口卸载轮次，DOM/滚动高度稳定。

### ② 引擎派生面缓存（`pi_session.rs`，宿主侧零引擎改动）

- **`messages` / `timeline_markers`**：`DerivedCache` 键 = **path + len +
  mtime + leaf**。leaf 必须入键——切分支只改会话叶不改文件 stat，只按 stat
  会把旧分支消息面发出去。文件未落盘（新会话）不进缓存。
- **`list_sessions`**：`session_facts_cache`（path → stat + 整行）逐文件
  复用；header 改 `read_first_line`（BufReader 只读一行，原来整文件
  `read_to_string`）；坏文件仍每次重试（失败不缓存）。
- **`snapshot_stats`**：`stats_cache` stat 校验（`state()` 高频调用）。
- 实测：`list_sessions` 4137→**4ms**（热）、`state` 352→**4ms**、
  `markers` 955→**5ms**、`get_messages` 1661→**601ms**（余下是 7.8MB IPC
  管道本身，冷路径仍 1.4s 一次）。全部按 append-only 语义失效（文件一写
  stat 即变），不引入 TTL / 猜测失效。

### ③ 每秒 ~100ms 主线程尖峰（空转也有）——根因与修复

空转 profile 每秒一个 101~152ms 长任务、同步 flush 贯穿侧栏整棵子树
（rows / 两行对话框 / 侧栏选项菜单），但**零 DOM 变更**。根因链：
`approval-cards` 每秒轮询 → `approvalBridge.setState({pending: 新数组})`
**无条件** → `useThreadDisplay` 直接订阅 `s.pending` 数组 → 会话树每秒
重渲染；`components={{ ThreadListItem }}` 内联对象再把行的 memo 打穿。
三处修复：① 两个 bridge（approval/ask）refresh 做**结构相等去重**（真变化
才 setState，错误路径语义不变）；② 侧栏改布尔订阅
`s.pending.length > 0`（第二道闸）；③ `ITEM_COMPONENTS` 提升为模块级常量
+ `SessionRowScope`/`ThreadListItem` memo 化 + `forkPointCount` 改订阅计数
（数组引用不再击穿整列表）。修复后空转 6s **longtask = 0**。

### ④ 端到端复测（巨会话 11MB/2036 条，dev 模式）

点击切到巨会话：首条新轮 DOM **2.9s**（窗口按钮同帧出现）；DOM 只挂
**尾部 18 轮**（不再全量 200+ 轮）；总阻塞 1.9s（此前 3.6s，最大单次
0.96s = 18 轮 dev 版提交）。小/中会话切换回到引擎地板（热 ~40-600ms）。
`vitest 1084`（87 文件）/ `cargo test 724` / tsc 非镜像区 0 错。

**遗留（有意不移植）**：hermes 的后端 tail 分页 + store retention——宿主
全量水合架构不动（改动量/回归面大），巨会话首开仍付一次全量 IPC（热
0.6s）；`thread-list.aui.tsx` 的 memo 家族已在，但行订阅表若再出现
「每秒全树重渲染」症状，先查两类模式：**轮询桥无条件 setState** 与
**内联对象/数组订阅**。

### ⑤ hermes 尾页水合完全对齐（同日续，替换上段「遗留」）

上段遗留的「后端 tail 分页」已按 hermes `store/transcript-tail` +
`app/chat/transcript-backfill` 模型落地：

- 新 IPC `pi_get_messages_page(before?, limit=256)` → 引擎
  `SessionTree::transcript_page`（**bounded read**，不整树 payload 重放）→
  wire `{messages, entryIds, hasMore, leafId}`。
- **轮边界回退**：整页会在轮中间切断（页首 assistant/toolResult →
  水合后 toolResult 找不到宿主部件 = 丢卡）。页首不是 user 消息时回看最多
  2 页，把上一页「最后一条 user 起」的后缀并入，保证每页从轮首开始；
  hasMore 相应扣减。
- 前端 `assistant-ui/transcript-paging.ts`：`hydrateTranscriptTail(actor,
  sessionId)` 取代 7 处 `invoke('pi_get_messages')`（runtime 挂载/切叶/fork/
  回父/branch 切换等全部走它）；`loadOlderTranscript()` 用 `entryIds[0]`
  作 `before` 游标补页，经 actor 新事件 **`PREPEND_HISTORY`** 前插（保留
  已加载行与在途 run 段，不触碰 currentRunId/usage）；
  `ensureFullTranscript()` 供导出 Markdown 等显式全量面（先补全再触发官方
  导出，避免静默截断）。
- 行 key = 原始条目 id（`msg-<entryId>-<role>`），跨页 prepend 时 React
  key / 树节点身份不漂移。
- 时间线标记新增 `beforeMessageIndexFromEnd`（后端沿分支单遍统计）：前端
  落桶 = `已加载条数 − fromEnd`——头部未加载时标记不会错位（负值不画），
  补页后自动出现。
- 「显示更早的消息」按钮 / 滚顶：`hasMore` 时走后端补页，后端耗尽才退回
  纯前端渲染预算展开。
- **自动命名守卫**：`hasMore` 时 store 首条 user 不是会话开头 → 跳过自动
  命名（不造假标题），可手动重命名。
- 实测（巨会话 11MB / 2041 条）：首屏尾页（256 条扩展至轮首，实取
  303 条）**333ms**（改前全量水合 1445ms）；再补页 606ms（283 条）；UI 全链
  （点行切换 → 连点两次「显示更早」）DOM 6→17→18 轮、console 零错误（无
  孤儿 toolResult 告警）。`pi_sessions_index` 共用事实缓存后 **7.7s → 71ms**；
  bot 行打开 69ms。**冷开仍由引擎 replay 决定**（0.5MB 362ms、0.8MB 791ms、
  11MB ~4.9s；热开 3~6ms）——未做 lazy-open，属引擎地板。
- **打开前先画（peek-first）**：引擎 `pi_open_session` 对巨会话要整树 replay
  （实测 11MB ≈ 4.9s，热开 3~6ms）。新增 `pi_peek_session_tail(path, limit)`
  **不打开引擎**，直接从 JSONL 尾部回扫一页（父链回溯 + 轮首裁剪），与
  `pi_open_session` **并行**：peek 先回且引擎未就绪 → 先画尾部；引擎就绪后
  统一走 `hydrateTranscriptTail` 对齐（同条目 id 重水合，无 key 变化/闪烁）。
  实测巨会话点行 **首屏 557ms**（原 ~5s），peek 本身 64~68ms。守卫：
  `sessionCatalog.activeId` 仍是目标会话才挂预览（连点切换不串）。
- **bot「没切换」根因坐实（2026-11-21）**：hermes-bots 插件花名册按
  (profile, 标题"Bot Chat") 解析每个 bot 的常驻会话——hermes 每 agent 有
  独立 gateway 命名空间所以唯一；mirach 单引擎单命名空间下**所有 bot 的
  canonical chat 同名**（实测 5 个 "Bot Chat" 会话）→ 点谁解析到同一个。
  修复属插件特性级（per-bot 标题/命名空间，连带 system prompt 的 DM 指令
  与 CLI 流），另立一轮。宿主侧已修：roster「正在看」高亮（此前硬编码
  isActive=false）+ 锚交叉守卫（launchBotSession）。
- **引擎 replay 根因拆分（load_streaming 内分段计时，MIRACH_OPEN_TIMING）**：
  11MB/6134 行 loop=1.86s = sha256 506ms + reducer apply 628ms + 行内未解释
  ~630ms（async poll/锁/policy）+ parse 仅 38ms（serde 不是瓶颈）；
  read_snapshot 另有 into_detached/from_state ~1.0s（open 不走）。cold=0：
  该会话没有 legacy assistant frame。再压需动引擎（去 restore 期 sha /
  reducer 增量结构）——upstream 级改动，暂不做。引擎侧已留 env 门控诊断
  （streaming.rs Scanner 分段），补丁层随 G:\pi-rust-main 本地化（非 git）。
- **release 模式实测**：`cargo test --release -- --ignored timing_storage_only_giant`
  → **295ms**（debug 3.0s = **10× 膨胀**）。引擎 replay 在 release 下不是瓶颈。
  用户感知的"卡顿"全部来自 dev 模式的 StrictMode + jsxDEV + 无优化 sha/reducer。
- **bot 对话区标题 / 页签（2026-11-23 定稿）**：`ChatTabLabel` 下行（会话名）
  与页签读 `sessionDisplayName`。canonical chat 的**真名仍是 "Bot Chat"**
  （引擎落盘 + registry 匹配不动），显示层与普通会话同款：**优先派生标题**
  （首条用户消息），还没有派生标题时回落到 `botDisplayName(bot)`。
  `runtime.tsx` refreshThreads 对 bot 锚会话的 `row.title` 覆写负责这一层
  （用户："下面是会话名，现在会话名变成 bot chat 了"）。旧布局存档里的
  `Bot Chat · <机器人>` / `<机器人> · Bot Chat` 侧栏标题在 dockview 恢复时
  一并改写。`canonical-chat.ts` 的 `tabTitle` 仍是上游 `CANONICAL_CHAT_TITLE`
  （文件与上游逐字一致）。
- **误判更正（2026-11-21）**：此前记录的"锚交叉 共用 01a1e3ec"是**截断 ULID
  到 8 位的测量伪影**（两个不同会话同一时间桶前缀相同）——全量 sid 对比
  （anchors-full.mjs）证实两个 bot 各有自己的 Bot Chat，插件花名册切换本来
  就是通的；守卫/治疗代码保留（真碰撞仍防御）。
- **切换点击遍历实测（2026-11-21，StrictMode dev）**：全部会话/器人切换零
  console 错误、引擎落点全对。首内容 0.99-1.24s、单帧最大 355-418ms——
  成本=切窗提交（旧 38-48 轮卸载 + 新首屏挂载，一次同步 commit）；补齐已改
  **每帧 +48 权重（1-2 轮）**（原 +290 一页一步实测 300-500ms 长任务），
  消息三组件 memo（ThreadMessage/MessageWithDaySeparator/UserMessage，无 props
  读 context）后预算步不再整列表重渲。StrictMode 双渲染下 dev 数字 ≈2× release。
- **打开耗时拆分（MIRACH_OPEN_TIMING）**：prep(模型解析等)≈1.5ms；
  **纯存储重放 3.0s**（11MB scanner+reducer，`JsonlSessionStorage::read_snapshot`
  单测 `--ignored timing_storage_only_giant` 可复测）；装配/插件再加 ~1.4s。
  引擎地板坐实——宿主侧已把全部可见延迟移出关键路径（peek-first），
  仅「打开窗口内立即发送」会等装配完成（postRun await）。
- **装配提示**：`engineAttaching`（transcript-paging store）+ composer 上方
  「正在准备会话（引擎载入中）…」一行（EngineAttachHint，`isRunning` 时让位）。
- **发送等待打开**：peek 先画后，发送（postRun）会先 `await pendingOpenRef`
  （切换路径设置的在途 open Promise）——prompt 持锁，不能打在旧会话上/落空。
- **bot 切换同享预览**：`session-preview-bridge.ts`（请求桥）——bots-pane
  打开既有 bot 会话时先投递预览，runtime 执行器做身份双锚守卫（header id 不符
  不预览）+ activeId 未变守卫（连点不抢）+ 引擎已水合守卫（不 shrink），然后
  乐观选中并挂尾部；`pi_open_session` 完成后 reconnect 效果统一对齐。
- **store retention（同日补齐）**：`releaseTranscriptHistory()` 在向下滚离
    顶部时把最老历史页从 actor store 释放（只留最近 3 页，游标随保留窗首条
    推进）；再上滚由 `loadOlderTranscript()` 按游标重读，内容不丢。
  - **设置窗预热 + hide 复用**：`setup` 里延迟 1.5s 构建**隐藏**设置窗（只
    build 不 show，不抢焦点）；前端 ✕ 改为 `hide()` 保实例。首次打开实测
    **1178ms → 21ms**（WebView2 二次建窗成本消失）。

## 上游仓库迁移事件（2026-11-20，必读）→ **已完成重提（2026-11-21）**

**rpi-package（extensions 仓）迁移 → `pi-rust/rpi-extension`**：维护者
DavidHinton-xcpc 于 2026-11-20 11:17 同时关闭 **#362**（goal 完成校验窄版）
与 **#363**（background-tasks `/jobs` 命令面），评论原文："这个仓库正在迁移，
extension 的新仓库后续会公开；相关改动会在新仓库继续推进"——**不是否决，
是挂起等迁移**。

- **2026-11-21 rpi-extension 已落地内容**（full workspace import：packages/
  tools/catalog/registry/docs，crates.io 发布方）。**新仓不含我们的两个改动**
  （核实过：background-tasks 无命令面、goal 无 verify 动词）→ 已在 fork
  HQZ1111/rpi-extension 上重提：**rpi-extension #19**（/jobs 命令面）+
  **rpi-extension #20**（goal 完成校验窄版）。分支：
  `feat/background-jobs-command`（f2c3abf）/ `feat/goal-verify-verdicts`
  （733e172），基于 rpi-extension main 607c00d 单提交构建（git 直连被墙，
  走 Git Data API：tree(base_tree)+commit+ref+PR 四步）。
- **对同步的影响（已执行）**：vendored 插件来源今后 = rpi-extension；
  引擎仓 bigfish1913/pi-rust 不受迁移影响（#348/#355 已合并）。
- 本地克隆 `E:\Temp\rpi-package-pr`（旧仓，仅存档参考）、
  `E:\Temp\rpi-extension-clone` 未建成功（git 直连断续）——fork 操作全走 API。

## Tauri alpha.6 + 引擎 0.27.0 同步轮（2026-11-21，用户："仓库更新了，更新一下tauri3和rpi，然后重新pr"）

### ① Tauri 3：alpha.4 → **alpha.6**（一次过，零 API 断裂）

- crates：tauri / tauri-runtime-wry → `3.0.0-alpha.6`；tauri-build、
  tauri-plugin-dialog → `3.0.0-alpha.4`（各 crate 的最新 alpha 各不相同，
  tauri 自身把 macros/utils 拽到 alpha.4）。npm：`@tauri-apps/api` → alpha.3、
  `@tauri-apps/cli` → alpha.6。宿主用面（wire_window / tray / runtime-wry
  显式 Builder / dialog 插件）在 alpha.6 无 API 变化——cargo check 一次过。

### ② rpi 引擎：0.24.0 → **0.27.0**（59f985a，21+ 提交跨 0.25/0.26/0.27）

- **镜像真实基线 = v0.24.0**（非 0.25/0.26）：`git diff --no-index v0.24.0
  镜像` = **27 文件**本地补丁；其中已上游化（#333 write diffs、#348
  lease/审批/message_agent、#355 子代理名册——上游版本更新更好）→ 跳过；
  真正重放的 = **os_env.rs execution_env（431 行，上游该文件 v0.24→0.27
  零变化 → 整文件直拷）**、find/grep/ls/read.rs 描述（上游零变化 → 直拷）、
  prebuilt_extensions.rs/settings.rs（上游零变化 → 直拷）、
  **BUILTIN_TOOL_NAMES 8 项注册（session.rs 内，3-way 合并）**、
  bash.rs 描述（+463B 合并）、powershell.rs 描述（1 冲突块，取镜像
  #369 措辞——"IMPORTANT: Avoid…用专用工具"是指向专用工具的定稿）、
  actions.rs child_agent_roster 文档（1 冲突块，取上游 #355 的更全注释）、
  session.rs 3 冲突块（全为注释措辞/格式差异，取上游）、
  bash_windows_shell.rs 测试（本地新文件拷入）。
- **有意丢弃**：streaming.rs 的 MIRACH_OPEN_TIMING 诊断插桩（纯计时，
  上游 #368/#394 重写了该文件）。
- **3-way 合并方法（本次的坑，下次直接用）**：`git merge-file -p ours base
  theirs` 的三个输入**必须先统一行尾**（worktree 是 CRLF、镜像 LF——不归一
  化会把整文件打成全冲突，产物 = 双倍大小拼接垃圾）；冲突标记带 label
  （`<<<<<<< E:\…ours`），数冲突要用 `/^<{7}/m` 不是 `^<{7}$`。
- **宿主零 API 断裂**：0.24→0.27 的 SDK/agui/session 面在宿主消费点上
  无需改动——cargo check/test 一次过（727 测试全绿）。
- 旧镜像保留 = `G:\pi-rust-main.old-0.24`（流式诊断插桩在里面，要找回看它）。

### ③ vendored goal fork 对 SDK 0.27 重编译

61 测试全过（unsafe wrapper 在 0.27 的 safe SDK 上仍编译——
`#![forbid(unsafe_code)]` 的 fork 本体没有，wrapper 是 fork 内局部 unsafe
块，合法保留）。DLL 已装（改名替换法，rpi_goal.dll 1090KB，实机探针确认
verify 动词在）。

### ④ 实机启动（三件同验：Tauri alpha.6 + rpi 0.27 + 新 DLL）

job list / get_state / **47 会话列表** / goal v2 状态 / `/jobs` 守卫探针
（返回新命令面文案）全通；**goal 武装无假目标**（arm 回执核验生效）。
门禁：cargo 727 ✓ / vitest 1106 ✓ / tsc 1319（唯一非镜像错 =
transcript-paging.ts 的 TRIM_HISTORY——并行会话 WIP，非本轮改动）。

## 状态面板功能全对齐轮（2026-11-20，用户："做，缺pi 引擎面的复制zcode的然后提pr，全部对齐功能"）

盘点结论先行：**GitActionRow（"提交或推送"第三行）2026-11-17 已实现**（此前
记录过时——GitActionMenu 不再是缺口）。本轮真正落地的四件：

### 1. 终端分区实机验证 + 真缺陷修复（引擎 PR #363）

- **分区渲染 ✓**：真后台作业（模型调 background 工具跑 ping）→ pi_job_list
  真数据 → 分区出现（折叠头「终端 · N 秒 · 1 个运行中」，与上游同构）；
  展开 = 行（label + 时长 + 停止钮）；停止真取消（插件进程树死）。
- **缺陷（引擎，已提 rpi-package #363）**：UI 停止后 pi_job_list 仍报
  running——kill 只结算内存行、cancelled 快照不落盘（旧装 DLL 的命令面无
  persist）。修法 = **给 rpi-background-tasks 加 /jobs 命令面**（list/tail/
  kill，镜像工具动作），会话守卫走「当前会话最新快照成员资格」（命令信封
  无 `__rpi.sessionId`——每次 spawn 都落快照，故 job id 不在本会话最新快照
  = 别的会话的/未提交，拒绝）；kill 走与工具同一条 settle+persist 路径。
  单测 4 条（kill 落盘 / 跨会话拒绝 / list / 畸形入参）；本机 5 个真 shell
  失败在干净 main 同样复现（bash=WSL 启动器，环境性，CI ubuntu 过）。
  **新 DLL 已编译装进 `~/.rpi/agent/extensions`（官方原件备份 `.official.bak`；
  被运行进程锁定时用改名替换法）**，实机守卫探针返回新文案确认生效。
- **诊断教训**：旧装 DLL 与上游 main 有版本漂移（它有命令面，main 是
  tool-only）——别按装的二进制 strings 猜源码行为，以仓库源码 + 重编译为准。
- **快照时序（非缺陷）**：run 期间 append 被引擎排队、turn 边界才提交——
  run 中停止作业守卫会拒（快照未提交），turn 结束后重试即成；应用关闭时
  SessionShutdown 对受影响会话补写终局快照（昨日卡 running 的旧作业今日
  读回即 cancelled，shutdown 补的）。

### 2. 工作流 Stop（宿主接通，无需引擎 PR）

ZCode 的 workflow Stop = `onCancelBackgroundWork(workId)`（后台任务取消通道）；
rpi 的 dispatch 是**轮内工具调用**，引擎 per-call 取消链（run abort →
rpi-extensions `tool.rs` 调 `(cancel_fn)` → 插件 kit cancel → Control → 杀
进程组 + 未启动节点回 pending）经 **pi_interrupt** 可达——Stop 按钮
（WorkflowRunRow，悬停显形盖在时长上的幽灵钮，上游 WorkflowRunStopButton
逐类抄）wire 到 pi_interrupt。**无 orchestrator 命令面 PR**：会话级
`/orchestrator stop` 需要命令信封带 host context（TUI/RPC/宿主三处调用点
各自拼信封，引擎无统一注入点）——待引擎同步 0.26 后评估。

### 3. composer 徽标（上游 ConversationBackgroundWorkTrigger 完整移植）

`conversation-background-work-trigger.tsx`（typed 三类计数 + <480px 紧凑
Activity 总数；Bot 图标替代上游 SubagentCollectionIcon——宿主无该资源）+
`composer-status-badge.tsx` 接线（计数 = 面板同一份真值：jobs-store running /
`deriveWorkflowRuns.running` / 引擎名册优先的 runningAgents）；点击落点照上游：
唯一在跑的工作流直达详情页，否则 `requestExpandSections` +
`setOverride('panel')`。**面板侧配套**：工作流分区改受控（hasLiveWorkflowRun
翻转写入——2026-11-18 的坑是"受控且无翻转写入"，不是受控本身）；
`expandRequest` 进 status-panel-store（nonce 一次消费）。徽标挂 composer-wired
工具行左组（模式芯片右侧）。

### 4. 门禁与实机

tsc 1319（非镜像区 0）/ vitest **1093** / cargo **726**；实机：终端分区
渲染/展开/停止全链 ✓（旧 DLL 下），新 DLL 守卫探针 ✓；徽标与工作流 Stop
的实机渲染待一个真实 workflow/后台作业会话（接线已 tsc 闭环；Stop 的
pi_interrupt 与 composer 停止钮同 IPC）。

### 5. 顺带实锤加固：武装回执核验（假目标同类问题第二例）

实机发现一个 archived 假目标 `_verify-enable on`（某次会话装的是无
`_verify-enable` 动词的 goal 插件 → `/goal` 的速记 start 兜底把武装命令
吃成了目标）。与"CPU 温度降到 20 度"残留目标同类——**宿主向插件发的隐藏
动词被速记兜底吞掉会造出真目标并烧轮次**。修法 = `arm_goal_verification`
核验回执：含「Goal started」= 假目标已造出，立刻 `/goal stop` 归档止损 +
红印日志；回执不含 `verification`/`_verify` 字样也红印（插件不支持校验）。
v2 fork 的成功回执 =「🔒 Completion verification armed」两种核验都过。



## bots 实点对账（2026-11-20，hermes Desktop 逐键 vs mirach）

用户："打开d盘的hermes实际点击一遍bots有关的所有按钮，再点击一遍mirach的，
找问题，缺口"。方法 = CDP 真鼠标（hermes 9222 `D:\hermes-agent-main\apps\desktop`
+ mirach 9223），两侧逐面点、逐面对话框/菜单/尺寸取证。镜像源 =
`src/hermes-mirror/plugins/hermes-bots/**`（真正在屏的 bot 面；旧
`components/panes/bots-pane.tsx` 只是 PluginPane 未注册时的 fallback）。

### 逐面核对结果（一致项，不再复述实现）

行/群行左键打开、行右键 12+1 项菜单（含上游英文缺口 "Open recent session"）、
筛选菜单（kind 3 项 + activity 4 项；单连接无 gateway 组）、+ 菜单三项、
新建机器人（头像页签/名称/显示名/描述/高级 → [常规|能力]，能力页含
技能/插件/连接器/工具集）、编辑机器人（382x687，高级全屏面板）、管理群组
对话框（仅"创建并加入"输入，两侧同）、群聊设置（用途/共享笔记/路由下拉/
deliver 目标）、群行右键（打开群聊/解散——mirach 修复后与 hermes 同）、
群房间头（返回/群组详情/重命名/解散 + 详情抽屉成员行）、隐藏/取消隐藏、
置顶/取消置顶、复制、删除确认、屏幕窗格（本机无 bot 屏：与 hermes 同一空态）、
例程/电台
窗格 —— 全部实点通过。上游英文硬串（删除对话框 "This will permanently
delete…"、Open recent session）逐字保留（照抄规矩，不是 bug）。

### 本轮修掉的真 bug（3 个，都有实机证据）

1. **分组行右键被全局窗口菜单抢走**（`canonical-group-row.tsx` /
   `bot-row.tsx` 的传统 GroupRow 均无登记标记；`context-menu-scope.ts` 的
   owner 选择器只认 `data-roster-key`，且旧 `[data-slot="bots-pane"]` 前缀
   对镜像面不存在）。修 = 两处行根加 `data-bots-menu-row=""` + 选择器登记
   `[data-bots-menu-row]`（删掉死掉的旧选择器）；单测补一条。实机：右键群行
   = 打开群聊/解散（与 hermes 一致），不再弹「新建会话/设置…」。
2. **机器人空聊天显示「Mirach / Say something to get started.」**（hermes
   显示「HERMES / 说点什么开始吧。」）。两个成因：
   - `src/sdk/wordmark.tsx` 的宿主 shim **吞掉 `text` prop**（恒渲染品牌名）；
     上游 `components/chat/wordmark.tsx` 必需 `text`，BotChatEmpty 传机器人名。
     修 = 接受 `text/fitMin/width`，有 text 渲染 text。
   - `thread.aui.tsx` 的 `chat.empty` 贡献槽**没挂 I18nProvider**（dockview
     各 PluginPane 都挂了）→ `usePluginI18n` locale 恒 'en'，中文文案变英文。
     修 = ChatEmptyEntry 包 `I18nProvider initialLocale={readLocale()}`。
   实机：空聊天现在显示「二万人 (copy) / 说点什么开始吧。」。
3. （连带实测确认，非代码改动）"与此机器人开新聊天" 能真建新会话（pi_get_state
   新 sessionId）、"复制"出的 bot 点开是真空态（此前一轮疑似失败是探针时序）。

### 缺口补齐（2026-11-21，用户："能不能改成打开一个新栏"）

**「在新标签页中打开机器人聊天」→ 主区右侧分出的独立会话栏**（宿主主区是
单 workspace 面板，不强行做页签模型；"新栏"= 等价承载）。实现：

- `host.openSession`（src/sdk/host.ts）读 `options.intent`：`'tab'` →
  `openSessionColumnBridge`（会话 bridge 的新门）；默认 intent 先
  `focusSessionColumnBridge`（已在栏里就置前——hermes 的「已在屏就 front」，
  行点击不再抢主工作区），未开才走原主会话切换。
- `session-tab-bridge.ts`：新增 `setSessionColumnOpener(fn, focus)` /
  `openSessionColumnBridge` / `focusSessionColumnBridge`（未注册 = 错误
  可见；focus 未登记 = false，调用方继续主会话切换）。
- `dockview-shell.tsx`：注册实现——面板 id `session-<storedId>`，已开置前；
  该会话就是主会话 → 置前 workspace（不重复开，防双写）；否则 `addPanel`
  到 `workspace` 右侧（**新栏**），组件 = 既有 `session`（SessionThreadPane；
  引擎侧 agui 非 main 线程 → `side_open` 独立柄，与主柄并行流式）。
- `session-thread-pane.tsx`：非目录会话（隐藏 bot 会话不在侧栏目录）按 id
  从 `pi_list_sessions` → `pi_sessions_index` 补路径；`session-runtime.ts`
  的 `useThreadChatRuntime` 返回 `{ runtime, error }`，分栏内直接渲染
  `ErrorState`（主 runtime 的错误条走全局桥，分栏没有桥——失败不能静默，
  规矩 12）。

实机（CDP）：右键 微软 → 「在新标签页中打开机器人聊天」→ 主区右侧多出
「Bot Chat」栏（面板 `session-01a1e3ec-…`，workspace 不动）；再点行 →
置前该栏、主会话不切；重启后布局档案恢复该栏；栏内发送 → `side_prompt`
真跑（`pi_lane_busy(thread)` 忙→闲、会话文件真追加）。单测
`session-tab-bridge.test.ts` 5 条锁登记/派发/复位。

**屏幕对齐（同日第二轮，用户："hermes 本机的屏幕是没法打开的"）**：
hermes 本机（Windows 网关）没有 bot desktop，`打开屏幕` 打开的是空态页
「此主机没有机器人屏幕 / 此机器人使用主机自身的显示器」；宿主此前用
GDI 截自己的 Windows 桌面冒充 bot 屏（AGENTS 旧行称"宿主子系统"），
语义不对。现 `pi_display.rs::host_screen_enabled()` 默认 false（`support
ed/available/installed/ready/running` 全 false、geometry null），
mirach 与 hermes 本机一致显示空态；RFB 代码保留，`MIRACH_HOST_SCREEN=1`
才启用（仅显式自测）。实机：打开屏幕 → 同一句空态文案，无 noVNC 连接。

**环境备注**：验证期间 BBT 测试 key 失效（直连 relay `/chat/completions`
401 `Invalid token`），侧栏 run 在引擎里以空 `RUN_FINISHED` 收尾（provider
失败不进 RUN_ERROR，错误只落会话文件 stopReason:error）——与"新栏"改动无关；
key 恢复后回复即照常。

### 留下的缺口（如实，未修）

| 缺口 | 事实 |
|---|---|
| "Open recent session" 恒灰 | `src/sdk/host-rpc.ts::botToRosterRow` 把 `last_session` **写死 null**；连带花名册行年龄永远显示 createdAt（hermes 是"刚刚"式最后活动）、活动铃（`trackInboundActivity`）永不触发。要真做需要 profile→session 归属数据面（pi 会话索引没有 profile 字段），独立一轮 |
| 连接器页「无法访问托管应用。…重试」 | 上游 Connectors 页在宿主没有云后端时如实报错（`zh_connectors_page.ts` 文案；本机 MCP 管理在设置页「连接器」）——已知、不改 |
| 技能 0 / 工具集 17 vs hermes 38/23 | 数据面差异：`~/.pi/skills` 本机为空；工具集来自 pi_capabilities 的 17 组（hermes 有自己的 23）。同一 UI 同一行为，数字随环境 |
| 活动筛选无数据 | activity 三档筛选器真实接线，但 roster 无 `last_active`（同 last_session 缺口），选了只会空列表 |

### 探针与清理

CDP 辅助 = `E:\Temp\cdp.mjs`（shot/eval/click/type/key）、`mirach-menu-click.mjs`
（单连接：右键行 → 点指定菜单项）、`mirach-click-row.mjs`。测试产物（临时分区、
复制 bot、群聊用途、新建 bot）全部已清理；群聊用途已清空回 ""。

## 内存复查（2026-11-21）：弹层 rAF 轮询泄漏 + 设置窗预热撤回

**症状**：主渲染器 JS 堆长跑翻倍（~2h 122MB→244MB 且持续涨，进程 WS 462MB），
设置窗（隐藏）常驻一个完整渲染进程。用户口径：主渲染器应在 200MB 内、壳 10MB 内。

### ① 弹层位置轮询 = 无界 React 更新队列（真 bug，已修）

`src/components/motion/popover-position.ts`：`usePopoverPortalPosition` 的 rAF
每 3 帧调 `setLayout(current => sameLayout(current,next) ? current : next)`；
`popover.tsx` 给 hook 传的 `active` 是 `portalReady`（挂载后恒 true）→ 8 个常驻
PopoverContent（tab 总览 ×4、模型选择器、上下文明细、维护条……）关闭后仍 20Hz 派发。

React 对"派发同值 state"走 **eager bail-out**：不调度渲染，但 Update 对象照样挂进
`queue.pending`——fiber 没理由再渲染，队列只增不减。实测（CDP 遍历 `__reactFiber$`
数 `queue.pending` 环长）：单队列 15s 84,856→85,157（20/s × 8 实例 ≈160/s）；每条
连带 action 闭包 + scope + trigger/content 两个几何对象 ≈160B → **~77MB/小时**。
堆快照对比（旧 2h vs 新冷启）：`{trigger,content}` 822k → 178k、React Update
826k → 179k。

修法（**不要改回去**）：
1. hook 内用 `layoutRef` 记最近已派发几何，`sameLayout` 命中时 **dispatch 前 return**
   （在 updater 里 `return current` 没用，React 仍会 enqueue）；
2. `popover.tsx` 的 `active` 改传 `open`，关闭即停轮询（打开瞬间 useLayoutEffect
   仍同步测一次，无闪位）。
实测修后：UI 静止 maxPending=12，堆 60s 157.8→148.4MB 持续回落。

### ② 设置窗开机预热已撤（内存优先）

2026-11-20 的 `prewarm_settings_window` 在启动后 1.5s 构建隐藏设置窗（首次点开
1178ms→21ms），代价是**常驻一个完整渲染进程**（实测设置页私有内存 ~100MB、
WS 136MB）。现改为：首次打开现场构建、关闭仍 `hide()` 保实例（后续仍瞬开）。
`pi_close_settings_window` 语义不变。

### ③ 窗口身份判定双源（防主窗应用跑两份）

实测 settings 窗口 URL 掉成 `/`（`Page.getNavigationHistory` 两条：
`/index.html?win=settings` → `/`）。`main.tsx` 原先只按 `?win=` 判定 → 设置窗渲染
整棵主窗应用（会话列表 + composer + 全部 store/轮询），等于主应用跑两份（实测该
渲染进程 426MB WS）。现判定 = URL `?win=` **或** Tauri
`getCurrentWindow().label === "settings"`。

### 当前开销大头（debug 构建实测，2026-11-21 早）

- 主渲染器：JS 堆 ~150-175MB（V8 快照 self ~225MB）
  - `ExternalStringData` 77MB（脚本源码等外部字符串——dev 未压缩模块图是放大项，
    release 会显著下降）；
  - V8 code 28MB + string 27MB + object 19MB + array 13MB；
  - FiberNode 仅 ~4.6MB（React 树不是大头）。
- Chromium browser ~127MB、GPU ~90MB、utilities ~70MB（WebView2 进程基线；多一个
  webview 就多一份）。
- Rust 宿主：priv ~33MB 起、随会话增（每份在场 harness ≈8MB）/ WS 80–130MB 波动。
  **不是空壳能到的量级**（二进制链着整个 pi 引擎 + fsqlite + TLS）。
- **retired 会话表已加上限（2026-11-21，同轮）**：`RetiredSessions`（`HashMap` +
  进入顺序 `VecDeque`，`RETIRED_HARNESS_CAP = 4`）——超出上限按进入顺序淘汰
  最老的一份，淘汰时**先 `harness.session().storage().release_writer_lease()`
  显式放租约再 drop**（drop 本身不释放，会悬空成 "writer lease is already
  held"）。被淘汰会话再次打开走正常重建（lease 已放）。取用口同轮
  `.remove()` → `.take()`。实测：连开 6 个不同会话宿主 priv +51MB（首次装载），
  **再开 5 个只 +1.1MB**（淘汰生效、内存平台化）；被淘汰的会话重新打开正常，
  无 lease 报错（E2E 15s 节奏点侧栏行）。
- 渲染器跨会话切换平坦：reload 后连开 6 个会话、每次强制 GC，堆 120.8 → 120–127MB
  无累积；**之前读到的 254MB 是 HMR 中途态的假象**（dev 限制，reload 即回落）。

### WebGPU 结论：不引入

全仓 `canvas` 数量为 0（实测 DOM），UI 是 DOM+CSS+SVG；goo 的 feGaussianBlur 是 SVG
滤镜且已被 `--beui-popover-goo` 令牌默认关闭。内存问题在 JS 堆与多余渲染进程，
WebGPU 帮不上，反而增加 GPU 设备/管线常驻（+10~40MB）与 WebView2/D3D12 驱动兼容
风险。重开条件：本地模型推理（WebLLM/onnxruntime-web）、波形/频谱等 >60fps 自绘、
视频处理；即便如此先评估 WebGL2。

### 侧车（Node.js）结论：不带

Tauri bundle 仅 NSIS，`resources: ["skills-catalog"]`（技能 markdown，~11MB 文件，
按需 `pi_skills_search` 读，不常驻）。Rust 侧 `Command::new` 只有 `git` / `gh` /
`cmd`（Windows）+ `ssh` 与凭据页 bw/op 探测——**无 node、无 sidecar 进程**。开发时
看到的 node.exe 全是 `npx tauri dev` 工具链（npm → tauri-cli → vite）。

### 测量方法（复现）
- 进程：`Get-Process mirach-harness,msedgewebview2` 按 `WorkingSet64` /
  `PrivateMemorySize64` 取数，用 CommandLine `--type=` 分类。
- 渲染堆：CDP 9223 `HeapProfiler.takeHeapSnapshot` 落盘 + 流式聚合（类型 / 构造名 /
  字符串前缀 / 保留链）。坑：`.heapsnapshot` 的 `edges[].to_node` 是**字节偏移**
  （÷6 才是节点下标）；>512MB 不能用 `JSON.parse`（V8 字符串上限），必须流式扫。
- 滞留队列：页面内遍历 `Object.keys(el).filter(k => k.startsWith('__reactFiber$'))`，
  沿 `memoizedState / next` 数 `queue.pending` 环长（修好后静止应 <50）。

## 侧栏按钮打通审计 + 配置档案筛选（2026-11-21 续）

用户："会话列表按钮都打通了吗？有的是灰色，有的点击没反应……会话分组选项
里面的配置，好多按钮都是灰的"。

**根因（三个点/分组菜单"点不了"，2026-11-21 已修）**：`context-menu.tsx` 的
GooSurface 根是 `position:fixed` + 视口坐标，但 `ContextMenuContent` **没有
portal 到 body**，而是留在侧栏/滚动列表的 React 树里。带 layout containment
的祖先成为 fixed 的包含块 → 菜单按"祖先左上 + 视口坐标"偏移、且被列表
overflow 裁掉：DOM 里 `role=menu` 存在、UIA 也能看到焦点，屏幕上却什么都看
不见。修法 = 与 `popover.tsx:580` 同一条纪律
`return createPortal(<GooSurface …/>, document.body)`。实测修复后：会话行 ⋯
菜单、分组 ▸（项目/状态）、排序 ▸（更新时间/状态）、筛选 ▸ 状态（空闲桶）、
配置档案 ▸（全部/二万人）、收件箱样式、已归档、全部折叠逐项真鼠标点选均
可见且生效（26 行 → 配置档案过滤 1 行 → 复原）。

### ① 会话行按钮审计结论

- 行操作全接线（重命名 / 归档 / 置顶 / 复制 ID / 导出 HTML / 分叉 / 删除 /
  打开），真实 UI 点击逐项验过，无死钮。
- 「分支」项恒 disabled = 有意（pi 无分支重放面，只有 fork 点；保留项作提示）。
- 「配置档案栏」「拉取请求」disabled = 诚实面：前者视觉条未移植（见 ②），
  后者 pi 无 PR 概念。
- 「全部标记为已读」在 unreadCount=0 时置灰 = 条件态，不是故障。
- **复制 ID 真缺陷（已修）**：菜单关闭后 webview 失焦，
  `navigator.clipboard.writeText` 抛 `NotAllowedError: Document is not focused`。
  修法 = 写剪贴板前 `document.hasFocus()` 为假先 `window.focus()`。
- **例程面板移除崩溃（已修）**：dockview 的 `getPanel` 会返回已 disposed 的
  陈旧引用，`removePanel` 抛 "resource already disposed"；移除前先查
  `containerApi.panels` 成员资格。

### ② 配置档案 ▸（已被 2026-11-22 环境切换取代）

**旧实现已删除**：`sidebarViewStore.profileFilter` / `mirach.harness.sidebar.
profileFilter.v1` / 前端「只显示该 bot 锚定会话」的过滤全部退役——那是
「表面过滤」，用户明确要求改为 hermes 的 profile 环境隔离。

现行语义（2026-11-25 修订，覆盖本节此前的「bot 行只导航不切环境」）：
侧栏选项「环境 ▸」= **显式切换**引擎活动环境（`switchProfileBridge` →
`pi_profile_set_active` → 丢弃当前会话 + 侧栏换源；默认 = Mirach/全局根）；
**点 bot 行 / 打开某环境的既有会话 / bot 新聊天 = 轻量跟随**（`host.focusProfile`
→ `followProfileBridge`：只改活动环境与侧栏作用域，不 discard 当前会话，
打开动作自己换前台）。两者都复位「全部配置档案」= false。详见本文件
「2026-11-25（九）」。旧的「bot 行只打开会话，不切环境」结论已作废。

### 验证纪律（本轮踩到）

CDP 探针里 `import('/src/.../sidebar-view.ts')` 读写 store 时，若页面经过
HMR/陈旧 boot，可能读到与应用不同的模块实例：探针读回 filter 正确、列表却
不动。**以真实 UI 路径（点菜单 radio）为准**；直接 store 探针仅作辅助，
两者不一致先重载页面再测。

## 2026-11-25（九）侧栏点选/环境跟随/头像/会话名收口（当前有效）

用户七条反馈的落地（compat：**真鼠标** CDP `Input.dispatchMouseEvent`
press/release 验过，合成 `el.click()` 测不出本轮的菜单 bug）：

- **分组/排序/显示/筛选的二级项全部点不中（根因 + 修）**：子菜单是兄弟
  portal；父菜单的 window-capture `pointerdown` 外部点击判定只认「本菜单 +
  祖先菜单」的 `data-menu-portal` id，看不见子菜单 → 父菜单在 pointerdown
  当帧 `setOpen(false)` 卸载整棵树，pointerup/click 到不了二级项按钮。
  修法：每个 portal 写 `data-menu-ancestors`（`|` 分隔的祖先菜单 id 链），
  父菜单用 `menuPortalDescendsFrom`（`motion/context-menu-portal.ts`）把
  后代 portal 判为内部；**选中任意菜单项 = 关整棵菜单树**（context 的
  `closeRoot`，Radix 选择语义）。实机：分组→项目/排序→创建时间均生效并
  持久化，选完 portals=0。
- **三个入口一个真相（底栏头像 / 环境菜单 / 机器人页选中）**：
  - 底栏 `RailUserZone` = **活动环境**的 bot（`useActiveProfile` +
    botsStore），不再优先「正在看的会话归属 bot」。
  - `active-profile-bridge` 增 `setProfileFollower` / `followProfileBridge`
    （轻量跟随：只 `pi_profile_set_active` + `setActiveProfileLocal` +
    `refreshThreads`，**不** interrupt/discard/RESET）。runtime 的
    `switchToThreadPath` 在**非聚合视图**下按会话归属跟随（bot 双锚优先，
    再 catalog profile）；`showAllProfiles` 开时不动（浏览态）。
  - `sdk/host.ts` 增 `host.focusProfile`；`roster-actions.openRosterBot`
    对本地 bot 先 `await host.focusProfile(bot.name)`；`host.newChat` 在
    本地 route 下先跟随再 `session.create`。远端 route 不动本机环境。
  - 实机：点「二万人」→ activeProfile=微软、侧栏只剩微软会话、底栏
    「二万人」；点「风格和」→ 三处同步；环境菜单切 Mirach 回本体 25 行。
  - **hermes 对照**：`$profileScope = showAll ? ALL_PROFILES :
    $activeGatewayProfile`、`selectProfile` 切档案即复位 showAll（已对齐）；
    ProfileRail 的拖排/颜色/远端/舰队组是 hermes 独有的展示层，本宿主以
    「环境菜单 + 跟随」实现同一行为，不另造装饰条。
- **bot 自定义头像在左栏失效（根因 + 修）**：机器人页读插件 meta
  （`mirach.plugin.hermes-bots.bot-meta-v2`），底栏/消息头像读 botsStore；
  插件把矢量脸栅格化 160×160 经 `profiles.set_asset` 写进 botsStore 后，
  插件 meta 换成 256×256 真照片，botsStore 仍停在旧栅格（`isBackfilledFacePng`
  把它判成回填 → 底栏画实时矢量脸）。修法：`botsStore.load()` 用
  `reconcileAvatarImages` 以插件 meta 的非回填图修复 botsStore 的回填值
  （用户照片/宠物优先，永不反向覆盖）。实机：风格和底栏从蓝六边形变成
  上传照片（data URL 3KB→70KB）。
- **会话名 = bot 名（修）**：`sessionDisplayName` 增加降级判据——pi name
  为 `Bot Chat`、等于所属环境名、或等于任意 bot 的 name/title（旧
  `session.create` 回落 bot.name 的历史污染）→ 显示派生标题/`New Chat`。
  `ChatTabLabel` 不再回落 bot 显示名；`refreshThreads` 删除「把 bot 名写进
  row.title」的覆写（那会把 bot 名当 piName 灌回 catalog）。真名（用户
  重命名/自动命名）照常显示。实机：bot 会话页签/侧栏显示 `New Chat`，
  旧的「风格和」「微软」行降级为 New Chat。
- **折叠/展开**：维持**单一默认过渡**（无逐行步进）：展开 160ms 淡入
  上移、收起 120ms 淡出后提交（`deferred-collapse.ts` 与
  `ui-primitives.css` 同值）；本轮给收起补了 `translateY(-2px)`，不再是
  纯透明度硬切。**不要再加逐行 stagger / 高度动画**（虚拟列表
  measureElement 会打架，2026-11-25 已验证）。
- **composer.top 贡献缺 QueryClientProvider**（本轮顺带修，实测 console
  报 `No QueryClient set` 并隐藏 teammate-waits）：`ComposerTopSlot` 包
  `QueryClientProvider client={queryClient}`（与 capabilities/cron/plugin
  面板同一做法）。应用根**没有**全局 Provider，新增 composer.top 贡献时
  不要依赖外部注入。
- 门禁：`npm test` **1131 用例 / 97 文件** 全绿；`npx tsc --noEmit`
  1312 条（既有 hermes-mirror 基线，touched 文件 0 新错；roster-actions
  的 3 条 SDK arity 是既有基线）。无 Rust 改动，未跑 cargo。

## 2026-11-25（十）新建任务开场：宿主统一空态 + 粒子 + 输入框居中（当前有效）

用户："自己写的简单版的还是复制hermes的？新建任务，开场动画其他配置怎么
没有粒子文字组件的效果，输入框也没有在上面了，选择工作区文件夹后开场文字
就没了，不是发送消息后消失。"

- **空对话开场 = 宿主统一自绘，不再挂 `chat.empty` 贡献**
  （`thread.aui.tsx` 的 `ChatEmptyBody`）：
  - 会话属于某个 bot（canonical 双锚优先，否则所在环境的 profile → bot）
    → `BotEmptyWelcome`：机器人脸（96，真照片/实时脸同机器人页判据）+
    **机器人名的 ParticleText** +「说点什么开始吧。」；
  - 其余（本体/普通会话）→ 原 `EmptyStateWelcome`：MIRACH 粒子 +
    「有什么可以帮你的？」。
  - 状态门 = `isNewChatView`（`messages.length === 0`）：**只有首条消息**
    换掉开场——选工作区文件夹会建 pi 会话（`activeId` 非空），但 0 消息
    仍留在开场（旧实现有 activeId 就切贡献空态，开场立刻消失）。
  - hermes 的 `plugins/hermes-bots/chat-empty.tsx` **保持原文未改**（它画的
    是静态 Wordmark）；宿主不再挂这个贡献是有意的——用户要求「其他配置
    也要粒子效果」，机器人的结构/文案照 hermes、字标用宿主粒子组件。
- **新任务布局 = ZCode `centerEmptyStateWithDock` 对偶**：空对话时
  `.aui-thread-root[data-empty]` 加 `justify-center`、viewport 改
  `flex-none`，**开场标识与输入框作为一组垂直居中**（用户："输入框也没有
  在上面了"）；有消息恢复 `viewport flex-1 + footer 贴底`。ZCode 真源
  `ConversationTimeline.tsx` 的 `centeredEmptyLayout` 同语义。
- **机器人粒子字标尺寸**：`.aui-intro-particle--bot` 高度
  `clamp(88px, 13vh, 150px)`（脸在字标上方，比 MIRACH 核心 splash 矮一档）；
  字号 `min(18cqw, 12rem)`，ParticleText 自己再按容器 92% 宽收缩。
- 实机（CDP 真鼠标）：本体新任务 = MIRACH 粒子 + 输入框居中；微软新任务
  = 橙色机器人脸 +「二万人」粒子 + 说点什么开始吧；选最近工作区后开场
  仍在（侧栏新增 0 消息会话）；页面重载后仍在。门禁不变（vitest 1131 /
  tsc 1312，touched 0 新错）。

## 2026-11-26（十一）机器人行点击重复 mint Bot Chat（当前有效）

用户："机器人页怎么点击一下，就新建一个会话，还没发送消息就建新会话了？"

- **hermes 语义（先说清楚）**：点 bot 行 = 打开该 bot 的**永久 Bot Chat**
  （`openBotCanonicalChat` 按 canonical 身份解析；没有就 mint 一条）。
  首次点击建、之后复用；它是隐藏会话，侧栏不显示。**不是**每次点击都建。
- **真 bug ①：default（Mirach）永不记双锚**。`host-rpc` 的 `session.create`
  里 `bot = profile !== 'default' ? findBot(profile) : null`——default 被
  排除后 anchor patch 也不执行，Mirach 行的 Bot Chat 没有 `chatSessionId`
  可认领 → `session.list` 恒空 → 插件每次点击都 mint 一条新的（实测
  39→40→40，修前是每点 +1）。修 = 拆出 `anchorBot`（任何有名字的 profile
  都查花名册）专记双锚；预设/人格仍只对具名环境生效
  （`host-rpc.ts` session.create）。
- **真 bug ②：显示名降级把管道会话漏进侧栏**。上一轮 `sessionDisplayName`
  把 `Bot Chat` 降级为 `New Chat` 后，侧栏的 Bot Mode 管道过滤仍在看
  **显示标题**（`isBotModePlumbingTitle(m.title)`）→ 所有未锚定的历史
  Bot Chat 以「New Chat」行露出来，看起来就是"点一下 bot 就多一条会话"。
  修 = 过滤看 **pi 真名**：`sessionRawTitle(id, fallback)`
  （session-catalog，单测锁定）同时用于 `useThreadDisplay` 与
  `useThreadVisibleMetas`；渲染时仍走降级显示名。
- 实机：点击 Mirach 行 → Bot Chat 39→40 且写入 default 锚
  （01a21525），第二次点击 40→40；侧栏不再出现任何「New Chat（今天）」
  的管道行。
- 门禁：vitest **1132 / 97 文件**；tsc 1312（0 新错）。

## 2026-11-26（十二）空会话不落盘 / 重名 / 分叉 / 档案栏 / 审查页（当前有效）

用户："没有消息的会话不要落盘啊。另外看下hermes是否允许两个会话有相同的名称，
分叉的会话在左侧栏是怎么显示的。左侧栏档案配置的组件怎么没有复制过来？左侧栏
选项里面还有灰色的，选择环境，机器人页没跟。现在面板栏的审查页也是假的"

- **空会话不落盘（三层）**：
  - 选择工作区文件夹**不再立即 `pi_new_session`**：只校验目录 + 登记项目 +
    进入草稿态（`pendingCwd`）。首个消息发送时 `ensureDraftSession()`
    （`runtime.tsx`，`onNew` 发送前）才建会话并登记 `workspaceSessionIndex`；
    建不出来抛 `MessageNotSentError`（不静默吞）。
  - **离开空会话自动清理** `pruneEmptyCurrentSession(sessionId)`（切走/新建/
    删除路径）：`pi_get_state` 确认 live id 且 `messageCount === 0` 才
    `pi_discard_session` → `pi_delete_session({path})` → 登记表/滚动位/
    `lastSessionPath`/bot 双锚一起清（任一步失败 console 可见并保留文件）。
  - **启动清扫** `sweepEmptyBotChats()`（boot `refreshThreads` 之后，进程内
    一次）：只删 **0 消息 + 名字恰为 `Bot Chat`** 的历史管道会话；当前打开/
    live/其它名字不动，删成功才清 bot 锚。实机（造真会话验证）：0 消息
    Bot Chat 文件 reload 后消失 + console「已清理 1 条 0 消息 Bot Chat」；
    live 的 0 消息会话不动。索引现状 48 条，Bot Chat 剩 3 条（都有消息
    84/37/13）。**有名字的 0 消息旧会话（API session / 微软 / remote-bot
    等 8 条）有意不删**——只清管道铸造面，避免误删用户有意保留的空会话。
  - `pi_delete_session`（Rust）现在**连伴生文件一起清**：`<path>.lock` 与
    `<path>.progress.jsonl`（rpi v4 快照协议要求 progress companion，只删
    主文件会留孤儿；伴生缺失正常，清理失败记 stderr 不谎报整体失败）。
    命令自身仍拒绝活动会话/窗格占用会话（先切走），清扫不绕过它。
- **重名会话（hermes 口径）**：hermes core session registry 是
  **UNIQUE(title) per profile**——同档案里重名 `session.create` 直接报
  "already in use"，懒创建被 gateway 剪掉；**两个同名会话在 hermes 不允许**。
  pi 的 `name` 没有唯一索引，宿主 `onRename` 写前查 `pi_list_sessions`：
  同环境已有同名（id 不同）→ 红条「会话名「X」已被当前环境的另一个会话
  使用」并拒绝改名；查询失败 console 可见、不假装成功（不阻断改名）。
- **分叉会话在侧栏 = 树形嵌套**（hermes `session-branch-tree.ts` 对偶）：
  `session-display.ts::flattenBranchOrder` 按 `parentSessionId` DFS——子行
  **紧跟父行**（即使子更晚更新，不再被 recency 拆开）、兄弟按 recency、
  末位 `└─ ` / 非末位 `├─ ` 分支干，根组按子树最新活动排序；显式排序键
  （created 等）下嵌套保持（`preserveOrder = ordering !== 'updated'`）。
  环保护 + 尾扫；父行不在场（归档/过滤）→ 子行回顶层不悬空。行渲染
  `data-slot="aui_thread-list-item-branch-stem"`（thread-list）。单测 2 条
  （stems + created 嵌套）；实机侧栏出现 `└─ ` 行。
- **配置档案栏（ProfileRail）移植**：`components/layout/profile-rail.tsx`
  + `lib/profile-rail-pref.ts`（`mirach.harness.profileRailVisible.v1`，
  默认显示）。挂在 `left-rail-pane` 的正文与 `RailUserZone` 之间。
  **首版本轮是自造头像栏（头像方块/品牌图/独立 layers），与 hermes 结构
  不符；已由（十三）按真源重做为「首字 + 档案色」方块栏，现行口径一律
  以（十三）为准。**
- **侧栏选项灰项收口**：删掉 disabled 的「PR 过滤」子菜单与行菜单里的
  PR/配置档案项（`GitPullRequestIcon` 一并删）；「配置档案栏」从灰项转真
  checkbox（写 `profileRailVisible`，实测开关生效并持久化）。仅剩的
  disabled = 「全部标记为已读」（无未读时可点性条件，hermes 同款）。
- **选择环境 → 机器人页跟随**：侧栏「环境」子菜单与 ProfileRail 的切换
  成功后都调 `selectBotsRoster(profile)`（`plugins/bots-selection-bridge.ts`
  的 `mirach:bots:select` 事件）；hermes-bots 插件监听后选中
  `local::<name>`（行存在走 `saveSelectedRosterBot`，否则直接写
  `$selectedRosterKey` + storage）。实机：菜单切「风格和」→
  activeProfile='风格和'、roster selected='local::风格和'、rail 高亮同步。
- **审查页不再假**：`ReviewPanelHost` 不再绑活动会话 cwd（本机会话多在
  `C:/Users/<user>`，非仓库 → 恒空），改为订阅 `workspaceRootStore`
  （与文件树同一根；文件树 `resolveRoot` 发布 git root/cwd）。
  实机：`repoCwd='G:/mirach-harness'`、`scope='branch'`、1175 个文件。
- 门禁：vitest **1134 / 97 文件**；tsc 1312（既有镜像基线，touched 0 新错）；
  `cargo check` 0 错误（305 条既有 warning）。

## 2026-11-26（十三）配置档案栏按 hermes 真源重做（~~当前有效~~ 已被（十六）替换形态）

> （十六）起横向档案栏改为左栏底部「头像+名字 → 弹窗垂直列表」；本节记录
> 当时按 hermes `profile-switcher.tsx` 做的横条实现与决策，仅供追溯
> （首字色块/拖拽/调色的实现细节已被弹窗版继承或移到管理页）。

用户："配置档案栏怎么和hermes不一样。有多少是你做的简化版的？"

真源 = `apps/desktop/src/app/chat/sidebar/profile-switcher.tsx` 的 `ProfileRail`
单网关路径。旧宿主版是自造替身（22px 头像方块 + 品牌图 + 独立 layers/
ellipsis），已被本节的逐段移植替换。

- **方块 = 首字 + 档案色**（不是头像）：`lib/profile-color.ts` 与
  `lib/profile-short-label.ts` 换成 hermes 逐字实现——名字哈希 →
  `hsl(h 68% 58%)`、默认档案 null（中性）、用户 override 优先、
  `PROFILE_SWATCHES` = 12 枚均匀色相；短标签 = `Intl.Segmenter` 的第一个
  有意义字素（组合字符/emoji 不拆）。方块 `size-5`（20px 语义；宿主根
  15px → 18.75px），活动项 30% 浅底 + inset 1.5px 同色描边，非活动
  55% 透明。旧 9 色 hex 板/双字母大写删除（顺带修正 mirror
  `profile-glyph` 缺 `profileColorSoft` 导出的 2 条 tsc）。
- **左侧 = home/layers 单药丸**：多档案时在默认档案上 →「显示全部配置
  档案」；在具名档案/聚合视图 →「切换到 Mirach」；单档案 = 默认 home
  常亮。旧「品牌方块 + 独立 layers 方块」删除。
- **具名档案横滚条**：滚轮横滚（触控板 deltaX 放行）、两端渐隐遮罩
  （hermes edgeMask/scrollEdges 移植）、**dnd-kit 拖拽重排**（已有
  `@dnd-kit/core|sortable|utilities`；`stepThroughCells` 吸附整格；
  `mirach.harness.profileRailOrder.v1` 持久化）、**长按 450ms / 右键
  调色**（12 色板 + 自动，`mirach.harness.profileRailColors.v1`）、右键
  「颜色… / 编辑机器人… / 删除」（**（十四）起菜单换成颜色/重命名/
  编辑 SOUL.md/导出/删除**）。
- **「+」新建 / 省略号管理**：`plugins/bots-request-bridge.ts`（模块级
  pending + `mirach:bots:request` 事件）→ BotsPane 挂载消费或即时订阅，
  打开插件自己的新建/编辑/删除对话框；`openBotsPanel()` 幂等打开机器人
  栏。**不复制机器人表单**，插件关闭时整条隐藏。
- **>13 档案折叠下拉**（hermes 阈值）：radio 列表 + 新建行；无导入行
  （宿主没有档案归档/分享面——**（十四）已补导入导出**）。
- **未读状态点**：`useSessionManage` 按 `entry.profile` 聚合
  `isRowUnread`（跨重启水位）；活动档案在非聚合视图不画点（hermes
  #91710 同语义）。**运行中/待输入不聚合**——宿主同一时刻只有一个活动
  会话，侧栏行自己已有状态点，不在方块上伪造计数。（**（十四）起已用
  `$hostBusy` + `approvalBridge` 补上这两类**。）
- 切换中 spinner、失败红点、成功后 `selectBotsRoster`；悬停
  `pi_profile_ensure` 预热（hermes useProfilePrewarm 对偶；dev 后端未
  重建时命令缺失 → host 报"走冷路径"，重建即真）；窗口 focus /
  visibilitychange 重拉花名册（useProfileRailRefreshOnActive 对偶）。
- **全局右键不再叠加**：`context-menu-scope.ts` 的 OWNER 选择器登记
  `[data-slot="profile-rail"]`（否则方块右键会同时弹全局窗口动词菜单，
  实测）。
- **有意不移植（宿主没有对应数据面，不放假入口）**：每档案远端覆盖
  （profile-remote-override）、多网关 fleet 分组（`buildRestGroups` /
  FleetDivider / ConnectionGlyph；宿主远程连接在机器人页按 connection
  展示）。~~配置档案导入/导出~~、~~档案身份重命名~~ **已于（十四）接真**
  （tar.gz + `pi_profile_rename`）。
- 实机验证：方块「二 / 风」+ hsl 色、活动 ring；点击切环境
  （activeProfile / roster 选中 / aria-pressed 三同步）；右键只出档案
  菜单（无全局项）；长按 650ms 出 12 色板；选色写 storage 且方块即变；
  拖拽后顺序持久化；「+」→ 机器人栏 + 新建机器人对话框；「删除」→
  确认框（取消不动数据）。（十四）起：重命名/SOUL/导出菜单和导入按钮
  均为真实功能。
- 门禁：vitest **1135 / 97 文件**（新增 context-menu-scope 1 条）；tsc
  **1310**（比 1312 基线少 2 条，mirror 的 `profileColorSoft` 现在有导出）。

## 2026-11-26（十四）引擎升级 0.29.0 + 配置档案栏终态（当前有效）

用户："全部对齐，更新引擎，上次的home的pr合并，支持多配置了"

- **引擎同步**：上游 `main@6d69712`（**0.29.0**，2026-11-26T02:56Z）。
  区间 10 commits：`#411` fork 可选消息、`#424` mini mode、`#423`
  Homebrew 更新、`#414` AgentHome 即时校验（`from_option` 返回 Result，
  相对路径立即拒绝；无 `--agent-dir` 旗标/无 set_var pin）、0.28/0.29
  发布提交。方法：GitHub tarball → `robocopy /MIR`（排除 `.git`/`target`/
  `.runtime-tests.tmp`）→ commit `eaa09f3`；本地补丁
  `git diff a99b25b eb258cf`（15 文件：approval per-session / plan-mode
  per-session 副本 / grep/find/ls 注册 / shellPath / powershell 等）用
  `git apply --3way` 重放**全清**→ commit `4b2019a`。**本轮不需要改宿主
  代码**——`cargo check/build` 直接过；实机 `pi_engine_version` = 0.29.0。
- **档案栏终态（hermes 单网关路径）**：
  - **状态点**：未读聚合 + `$hostBusy`（当前运行会话所属档案 →
    working）+ `approvalBridge.pending`（→ needs-input）；活动档案在
    非聚合视图不画点（hermes #91710 同语义）。
  - **重命名**：Rust `pi_profile_rename`（拒绝 default / 目标已存在 /
    符号链接 / **活动环境**）→ `host-rpc.renameBotProfile` 迁移
    botsStore、插件 bot-meta-v2、选中项、ui_meta 余字段、rail 颜色/顺序。
    UI = 右键「重命名…」对话框。实机 e2e：`__railtest__ → __railtest2__`
    rail / botsStore / 磁盘目录三处一致。
  - **SOUL**：右键「编辑 SOUL.md…」= `bot.systemPrompt` 编辑器（宿主
    SessionOptions.system_prompt 的 SOUL 对偶；下次建会话生效）。
  - **导出/导入**：Rust `pi_profile_export` / `pi_profile_import`
    （tar.gz；导出排除 `*.lock`；导入先 `tar -tzf` 清单校验——绝对路径 /
    盘符 / `..` / 符号链接全拒绝，解到 `imports/` 临时目录再搬进
    `profiles/<name>`，兼容单层目录包；目标已存在拒绝）。rail 加「导入
    配置档案」按钮、右键「导出…」；实机 IPC 链路
    ensure→rename→export→import→delete 全通。
  - **仍未移植**：每档案远端覆盖（hermes profile-remote-override）与
    多网关 fleet 分组。宿主 `pi_connections_list` 当前只有 `local`，且
    没有"新增远程连接"的 UI 入口；hermes 的 fleet 面在单连接下本来也
    不渲染。没有数据面，不写假 UI——等注册了远程连接再补。
- 门禁：vitest **1135 / 97 文件**；tsc **1310**；宿主 `cargo check` /
  `cargo build` 0 错误、`cargo test` **741 过 / 1 ignored**；引擎
  `cargo test -p rpi-cli --lib` **1276 过 / 3 ignored**、
  `--test agent_dir_home` **5/5**。

## 2026-11-26（十五）「管理配置档案」= 真管理页（当前有效）

用户："继续做，管理配置档案怎么是假的"

- **旧行为（假入口）**：rail 省略号只调 `openBotsPanel()`——打开的是机器人
  花名册，不是 hermes `navigate(PROFILES_ROUTE)` 的配置档案管理页；面板已经
  开着时点它没有任何变化，等于假按钮。
- **现行为**：`components/layout/profiles-page.tsx`（hermes
  `app/profiles/index.tsx` 的宿主移植）+ dockview 单例面板
  `profiles`（`openProfilesPanel()`，标签「配置档案」）：
  - 左列表：搜索、首字色块（profile 色）、行菜单（重命名/删除）、
    「新建配置档案」「导入配置档案…」；默认档案第一行带「默认」徽章。
  - 右详情：显示名 / profile id / **home 路径** / 模型 / **技能数** +
    内联 **SOUL.md 编辑器**（`bot.systemPrompt`，脏标记 + 保存结果可见）。
  - 默认档案：重命名 = 显示名称（`title`，canonical id 仍 default），
    不可删除/导出；具名档案：重命名 = 真改 profile 目录、可导出/删除
    （活动环境先切走再改/删）。
  - IPC `pi_profile_info`：返回 home 路径 / exists /
    `<home>/skills/*/SKILL.md` 计数。
  - 表单统一在 `components/layout/profile-dialogs.tsx`（rail 与 page 共用
    RenameProfileDialog / SoulDialog / NoticeDialog）。
- 实机：点 rail 省略号 → 主区「配置档案」tab；列表 default/微软/风格和；
  微软详情 path=`…\profiles\微软`、skills=0、SOUL 1621 字符；重命名输入
  `微软`；默认档案「为智能体命名」输入 `Mirach`；删除确认文案正确
  （取消不动数据）。
- 门禁：vitest 1135 / 97；tsc 1310；宿主 cargo test 741 过 / 1 ignored。

## 2026-11-26（十六）档案栏改底部「头像+名字 → 弹窗垂直切换」（当前有效）

用户："档案栏看看有没有遗漏，是不是全链路到底对齐了，再把档案栏组件改成
显示头像和名字，点击头像弹窗切换档案，就是把现在的档案栏上下排列，放在
弹窗中显示。把这个组件替换原来的底部头像组件，原来的删除。"

- **横向档案栏整体退休**：`ProfileRail`（首字色块横条）不再挂到左栏；
  左栏底部改为 **`ProfileSwitcher`**（`components/layout/profile-rail.tsx`
  重写），原 `rail-user-zone.tsx` **删除**。底栏 = 当前生效环境头像 +
  名字（+ 齿轮），与旧底部身份行同源（`botsStore` + `useActiveProfile`）。
- **点击头像/名字 = 弹窗**（Radix Popover，向上开，`w-72` 可滚动）：
  - 垂直列表 = 本体 + 具名档案，每行 **头像 + 显示名**（真照片 / 实时
    BotFace / 品牌 logo 三态与机器人页同判定）+ 未读/运行中/待输入状态
    点 + 切换中 spinner + 失败红点 + 活动勾选；
  - 具名行可**垂直拖拽重排**（dnd-kit 竖直策略 + 行尾抓手，写
    `profileRailOrder.v1`）；本体固定第一；
  - 底部动作行：「全部配置档案」开关、「管理配置档案…」（打开
    `profiles` 管理页）、「新建配置档案…」、「导入配置档案…」；
  - 悬停行预热 `pi_profile_ensure`（hermes useProfilePrewarm 对偶）。
- **原横条上的管理动作归属调整**：颜色（12 色 + 自动）移到「管理配置
  档案」页详情；重命名 / SOUL / 导出 / 删除本来就在管理页。弹窗不再塞
  第二套右键菜单（避免一个切换器里再套管理菜单）。
- **退休项**：`$profileRailVisible` 偏好与侧栏选项里的「配置档案栏」
  checkbox（不再有可隐藏的独立横条；底部切换器是身份行，常驻）；
  `profile-rail-pref.ts` 只保留 colors/order/rename 迁移；
  `context-menu-scope` 移除 profile-rail owned 登记（新底栏不自管右键，
  交回全局菜单）。
- **头像 = 用户选图优先（2026-11-26 用户："配置档案人名怎么没跟头像"）**：
  旧判据把**所有 160×160 PNG** 当"插件人脸回填"，于是用户明确选的
  160px 照片/生成图（插件 meta `imageKind: "photo"`）被实时数学脸顶掉
  （实测：微软的橙色头像显示成绿色）。现在：
  - `BotPreset` 增加 `imageKind`（`profiles.configure` 的
    `ui_meta.imageKind` 直映射；`botsStore.load` 从插件 meta 补；
    `botBotMeta` 回写）；
  - `bots-store.botPhotoImage(bot)` 单源判据：`photo`/`pet` 无条件用图，
    未知来源才按 160 尺寸启发式排除回填；
  - 宿主面（底栏/弹窗/对话开场）与插件面（bot-row / chat-empty /
    group-room-avatar）统一 `isChosenAvatarImage(image, imageKind)`；
    实机微软行从绿色脸变回橙色头像。
- **launch 菜单（用户："主窗单实例，但是我能多窗口分栏"）**：每行悬停
  出现「在新分栏打开」（Columns 图标）→ `host.newChat(bot.name,
  { workspaceMode: 'bots' })`——新会话开在主区右侧新栏；这是 hermes
  「在新窗口中打开」的宿主对偶（宿主主窗单实例，但 dockview 多栏）。
  实机：点二万人 → 新 `session-…` 面板「New Chat」落在新栏。
  **「设为默认档案」不做**：宿主 `activeProfile` 本来就持久化并在启动
  恢复，切换即默认，额外按钮是假动作。
- **名字贴头像右边（用户："人名怎么在中间，不应该在头像的右边吗"）**：
  `button` 的 UA `text-align:center` 让底栏名字在头像右侧剩余宽度里居中；
  `.profile-switcher-trigger { text-align: left }` + `.rail-user-name`
  显式左对齐；同时 `:focus/:focus-visible` 去掉整行 outline 焦点框
  （底栏是常驻身份行，点击后的 UA/蓝色环都太抢）。弹窗行本来就有
  `text-left`，实测名字 x=74.6 紧跟头像。
- **触发区 = 头像+名字（用户："向上的按钮不要，触发是头像和人名，现在
  底部一条都能触发弹窗了"）**：删除 trigger 的 ChevronUp 图标；`.profile-switcher-trigger`
  从 `flex: 1 1 auto` 收成 `flex: 0 1 auto`（实测宽 70px = 26 头像 +
  8 gap + 名字），底栏空白/齿轮区域不再触发弹窗（CDP 实测空白点击
  popover=false、头像点击 true）。弹窗仍向上开，但没有箭头按钮。
- 实机：旧 `[data-slot="profile-rail"]` 不存在；底栏显示「二万人」+
  Mirach 行；弹窗三行（Mirach logo / 二万人橙色头像 / 风格和照片）；
  点「风格和」→ activeProfile/底栏同步、弹窗关闭；垂拖后
  `profileRailOrder.v1 = ["风格和","微软"]`；「全部配置档案」写
  showAllProfiles=true；「管理配置档案…」打开 profiles 页。
- **对齐审计（hermes 单网关）**：切换/默认+全部/拖拽/状态点/spinner/
  失败/新建/导入/管理页/重命名/SOUL/导出/删除/调色（管理页）/
  **launch 新分栏**均已落地。**仍未移植**：每档案远端覆盖 / 多网关
  fleet（无远程连接数据面）、导出档的 desktop overlay（主题/布局外观层
  未进 tar.gz）。「设为默认档案」= 冗余（activeProfile 持久化即默认）。
- 门禁：vitest **1134 / 97**（context-menu-scope 回到 9 条）；tsc **1310**。

## 2026-11-26（十七）「技能与工具」主区页 = 纯本地清单（当前有效）

用户："技能与工具页面还有很多hermes的东西，只显示本地仓库的，去掉没用的。"
随后纠偏："目录还要啊，你把工具和插件搞混了吧，都在一个文件夹里面吗，读写
之类的是工具，bots和收音机是插件。"

- **旧实现**：`CapabilitiesPane` 直接渲染 hermes `CapabilitiesView`（95 个镜像
  文件）——四页签「技能 / 插件 / 连接器 / 工具集」、profile scope selector、
  Skills Hub / Optional 分类 / 安装更新按钮。宿主没有连接器/Hub 的数据面，
  那些是空壳；但**插件/工具不是一回事，不能一起删**。
- **现实现**：`components/panes/local-capabilities-pane.tsx`
  （`CapabilitiesPane` = 它）。顶部是 hermes `TextTab` 同形的三页签
  「技能 / 工具 / 插件」（带计数，默认技能），每个页签只显示自己的本地
  清单：
  - **技能**（`pi_capabilities`）：本机 home `skills/` + 当前工作区
    `.rpi/skills` 已装技能——名称、描述、全局/项目标记、仅手动调用、
    路径、启用 Switch（`pi_set_skill_enabled`）；
  - **工具**（`pi_capabilities.toolsets`）：引擎内置 17 组 / 36 个——
    **每个工具名逐个列出**（read/write/edit/bash/grep…，"读写之类的是
    工具"），组级启用 Switch（`pi_set_toolset_enabled`）；
  - **插件**（两类，分开列）：
    1. **应用内置插件**：Bots = bundled 插件（真实开关，`$pluginDecisions`
       + `setPluginEnabled('hermes-bots')`）；收音机 = hermes radio 插件的
       宿主窗格形态，同一套启用决策 `hermes-radio`（默认开，真实 Switch；
       关闭会移除已开电台面板，打开页/标签条「+」不再列电台）。
    2. **原生扩展**（`pi_extensions`）：当前环境 `<home>/extensions/` 的
       DLL 清单——名称/版本/ABI/文件/大小/是否登记 + 目录路径
       （"目录还要"；当前环境 27 个：rpi-plan-mode / rpi-mcp-adapter /
       rpi-optchat / rpi-websearch…）。
  - **加载诊断**（技能 + 扩展诊断合并，有才显示）。
  - **没有** hermes 的连接器页签、scope selector、Hub 目录、Optional
    分类、安装/更新按钮——不放假入口。
- **页签条布局（2026-11-26 二次校正）**：用户"标题不要，顶部间距呢，
  标签和其他栏的标签对齐啊"——删掉标题/副标题；页签条从卡片顶起
  `pt-[21px]`，实测 TextTab 文字中心 47.9px，与其它栏 dockview 标签文字
  中心 47.5px 对齐（条高 75 的居中位）；搜索/刷新放在同一行右侧。
- **不再叠加容器底色**（用户："审查页和工具页都叠加了容器，有个背景"）：
  页面根去掉 `bg-(--surface)`；`.dv-groupview` 已画 55% `--surface`，再叠
  一层同色会合成到 79.75%（实机测过）。`review/index.tsx` 的根同时去掉
  `bg-(--ui-sidebar-surface-background)`，审查页也透出 group 底色。
- **开关是否生效（2026-11-26 审查结论）**：此前只有 Bots 插件开关即时
  生效；技能/工具集开关只写 `harness-capabilities.json`，**会话构建没有
  消费**（`enabled_tools_for_session` 是 dead code），即开关是假的。现在
  接线为真：
  - **工具集**：`pi_capabilities::toolset_exclusions_for(home)` 把
    `disabledToolsets` 展开成工具名 denylist → `build_harness_impl` 设
    `Args.exclude_tools`（引擎对内置 + 扩展工具用同一过滤策略）；
    `enabledToolsets` 显式启用优先于 `disabledToolsets`（与 `toolset_enabled`
    同义）。
  - **技能**：引擎本地补丁新增 `Args.exclude_skills`（`args.rs`），初次
    build 与 `/reload` 后都走 `retain_skills_not_excluded`（`session.rs`，
    大小写不敏感）；宿主 `skill_exclusions_for(home)` 从 `disabledSkills`
    填。
  - **生效范围 = 新会话 / 重开的会话**——系统提示与工具表在 build 时定，
    旧会话不热改；Bots 插件开关仍即时（插件门 + runtime 卸载）。
  - 引擎补丁文件：`crates/rpi-cli/src/args.rs`、`crates/rpi-cli/src/session.rs`
    （上游同步时随本地补丁层重放）。
- **具名环境资源补种**（`pi_profiles::seed_profile_home_config`，2026-11-26）：
  除 auth/models/settings/trust 外，`skills/`、`extensions/`、
  `native-packages.json` 也 **copy-if-missing** 从本体克隆（hermes
  `profile create --clone-all` 对偶）。`pi_capabilities` / `pi_extensions`
  读面会先 `ensure_profile_dirs` 再读——否则具名环境插件/技能目录天然是
  空的（不是"没有"，是没种过）。实机：风格和从 0 技能 / 0 扩展变为
  1 技能（1password）/ 27 扩展。
- `ensureCapabilitiesWiring` 仍保留：机器人编辑高级页（SDK
  `CapabilitiesView`）与 cron 面板还要宿主桥；主区页面不再走 hermes 壳。
- 设置 →「技能与工具」原本就是本地开关页，未改。
- 实机：`[data-slot="local-capabilities-pane"]` 无 `<header>`；顶部
  `[data-slot="local-capabilities-tabs"]` 三页签（技能 1 / 工具 17 组 / 36 /
  插件 29，点击只显示对应 `[data-tab-panel]`），标签中心 47.9px vs 其它栏
  47.5px；页面/审查根 `backgroundColor: rgba(0,0,0,0)`，group 仍是 55%；
  工具名 chips（read/write/bash…）；Bots 与收音机两个真实开关；27 行原生
  扩展；技能 1 行；无 Hub/Optional/连接器字样。
- 门禁：vitest 1134 / 97；tsc 1310；宿主 `cargo test` 744 过 / 1 ignored；
  引擎 `cargo test -p rpi-cli --lib exclude_skills_filters_by_name` 1 过。

## 2026-11-26（十八）bots 关闭回落默认 / 活动面板开关 / 插件工作区无标签 / 收音机开关

- **bots 关闭 = 回到默认 Mirach 环境**（用户："bots关闭后不是要回到默认的
  mirach配置吗？"）：`runtime.tsx` 监听 `useBotsFeatureDesired()`，在
  true→false 的一次性边沿（以及 boot 时插件已关的首次 profile 载入）调用
  正式 `switchProfile(null)`——discard 当前会话、重扫侧栏、活动 home 回
  本体。用 `pendingDefaultResetRef` 只回落一次：之后用户在「环境」菜单显式
  选具名档案不会被强行拉回（否则永远离不开默认）。实机：切到「二万人」
  → 关 bots → 再开，底栏回到「Mirach」。
- **对话区活动面板开关**（用户："语音通话图标左边再做个对话区活动面板的
  开关按钮"；随后："它不是折叠展开，点击连胶囊都没有，整个隐藏起来"）：
  `chat-tab-label.tsx` 的 actions 顺序 =
  `StatusPanelToggle → VoiceLiveButton → ChatHistoryButton`。
  `StatusPanelToggle` 读 `statusPanelStore`，点击写 `override='hidden'`
  （不是 mini）——`ConversationStatusPanel` 在 hidden 时直接返回 null，
  `panelVisible` 也排除 hidden，胶囊/让位/顶部余隙全没有；再点写
  `'panel'` 恢复展开。按钮常驻（不依赖 mounted），否则隐藏后无法再打开。
  实机：点一下 aria「隐藏活动面板」→「显示活动面板」；面板内容为空时
  本来就没有 DOM（`hasContent=false`），有内容时 hidden 会整块消失。
- **插件工作区（群聊 / 屏幕）不再出标签**（用户："主对话没有标签，所以群聊
  和屏幕也不要有标签，直接给个返回的按钮"）：
  - `dockview-shell.tsx::syncChatGroupStrip`：chat 组的 extras 若全是
    `plugin-workspace` 面板 → 整条标签条 `display:none`；只有非插件额外
    面板（例如拖进来的终端）才显示标签条。
  - 返回：群聊用自己的 `RoomHeader` 返回钮（`closeGroupChatMainTab`）；
    屏幕没有，`plugin-workspace-pane.tsx` 对 workspaceId 含 `:screen:` 的
    面板渲染宿主浮层「返回」按钮（`data-slot="plugin-workspace-back"`，
    左上角），点击 `props.api.close()` 回主对话。实机用
    `host.openWorkspace('hermes-bots:screen:__test__')` 验证：面板出现、
    标签条 display:none、返回钮在场，关闭后回 workspace。
- **技能与工具 → 内置插件开关**（用户："内置插件怎么没有开关按钮？"）：
  Bots 原本就是真开关；收音机补上 `hermes-radio` 启用决策（`radio-gate.ts`，
  默认开，`setPluginEnabled` 落 `$pluginDecisions`）。关闭时
  `DockviewShell` 移除已开 `radio` 面板，打开页 + 标签条「+」过滤电台
  入口；重新打开不自动复活窗格。实机：开 radio 面板 → 关开关 → panels
  里 radio 消失；原生扩展（27 个 DLL）仍是引擎装载清单，无 per-extension
  开关（不造假开关）。
- 门禁：tsc 1310（本次文件 0 新增）；vitest 1134 / 97。

## 2026-11-26（十九）host.newChat 对齐 hermes 草稿（bot 新聊天可先选工作区）

用户："hermes也是这样吗" → "对齐啊，做啊"。hermes `host.newChat`
（`sdk/index.ts:1244`）的 bots 分支是 `openNewSessionTab`（
`new-session-tab.ts:29`，`listed:false` 的 fresh draft），不是立即
`session.create` 开会话列。宿主 `src/sdk/host.ts` 此前 eager create，
导致机器人页新聊天没有宿主草稿态，ZCode 移植的文件夹选择器（只在
`activeId===null` 显示）不出现。

- **草稿归属**：`src/lib/pending-bot-chat.ts`（zustand store）记
  `{profile}`。只有插件 `newBotChat` 的调用形状
  （`workspaceMode:'bots'` + 对象 route + `workspaceOwnerKey`）走草稿；
  配置栏「在新分栏打开」（字符串 profile、无 ownerKey）仍立即建会话列。
- **回草稿**：`active-profile-bridge` 新增 `requestNewChatDraftBridge`
  （runtime 注册），复用 `teardownToNewChat`：中断/丢当前会话/RESET/
  重扫，但**不切活动环境**。`host.newChat` 先 `followProfile` →
  `requestNewChatDraftBridge` → 成功后写 pending。
- **首条消息落会话**：`runtime.tsx::ensureDraftSession` 不再只认
  `pendingCwd`；有 pending bot 时调 `host-rpc::createBotDraftSession`
  （`createSessionForBot` + cwdOverride）——bot 的 SOUL/模型/工具集照旧，
  cwd = 用户选的工作区 → bot.cwd → 引擎默认；然后注册 workspace/active。
  `switchProfile`（显式切环境）/ `focusProfile`（打开 bot）/ 非草稿
  `host.newChat` 都清 pending，防止跨会话把下一条消息建到旧 bot；
  `requestNewChatDraft` 本身不清（先登记、再回草稿，避免草稿一出现就
  发消息时归属还没写）。
- 实机：`host.newChat({connectionId:'local',profile:'微软'},
  {workspaceMode:'bots',workspaceOwnerKey:'...'}）` → profile 跟随、
  `sessionTitle=New Chat`、`[data-slot="workspace-composer-trigger"]`
  出现（文件夹可选）、pending={profile:'微软'}；底栏切回 Mirach 后
  pending 清空。
- 注意：宿主没有 hermes 的独立草稿标签数据面，草稿落在主对话 New Chat
  （宿主主对话本来无标签）；首条消息才 `pi_create_bot_session`。

## 2026-11-26（二十）群聊显示对齐主对话 / 群聊回复恢复 / 启动恢复卡死（当前有效）

- **群聊 user actor = `local-user`**：宿主 `pi_groups.rs` 的 `groups.send`
  写 `{kind:'user',id:'local-user'}`（hermes 桌面端 = `desktop`）。
  `canonical-group-history.tsx::isOwnDesktopMessage` 必须同时认两个 id，
  否则自己的消息作者显示 `local-user`、回复条显示「正在回复 local-user」。
  自己的消息不给回复入口（`canReply` 排除 own）——用户："我自己回复我自己吗？"。
- **群聊布局 = 主 thread**：头像 **40px 绝对 px**（`ROOM_AVATAR_SIZE` /
  `w-[40px]` / `[40px]`；Tailwind `size-10` 在 15px 根字号下只有 37.5px），
  AI 左/用户右、头像在外侧、名字行 `h-[40px]` 与头像中线对齐；用户名/时间
  靠内容右缘，悬停操作 `order-first mr-auto`（`ml-auto` 会把用户名顶到左边）。
  用户气泡 `rounded-[24px] border-(--stroke-soft) px-4 py-3`（与主 thread 同款）。
- **回复条在输入卡外**：`RoomComposer` 新增 `aboveSurface`（轮次状态同层，
  `px-2 pb-1.5`），canonical workspace 的 `RoomReplyChip` 走这个口。上游把
  reply 放在 surface 内，宿主按用户口径外移；`above` 仍留给附件行。
- **RoomHeader 与其它栏标签对齐**：标题行全栏宽、`ps-[var(--rail-gutter)]`、
  `pt-6`（22.5px）→ 30px 标题行中心 47.5px = 75px 标签条中心；成员 chips
  仍在 `max-w-3xl` 内容列。
- **群聊自定义头像**：`RoomBotAvatar` 优先宿主 `botsStore` + `botPhotoImage`
  （`imageKind:photo/pet` 直用），群聊/机器人页/底栏三面一致。
- **换 provider key 后必须重启宿主**：`BotLane` 的成员会话在创建时解析
  provider 凭据，`profiles/<name>/models.json` 改了不会热更已存在的 live
  session（实锤：风格和一直 401 invalid token；重启后同一房间两条均正常）。
- **启动恢复不能卡在「正在准备会话」**：`pi_open_session(lastSessionPath)`
  失败时 `setEngineAttaching(false)` 必须进 `finally`；错误写 `errorBridge`
  （「恢复上次会话失败：…」）可见。文件不存在（`os error 2`）时清空
  `lastSessionPath`，避免每次启动重复报错。`lastSessionPath` 与目录 path
  比较用 Windows 路径键（`/`↔`\`、大小写、`\\?\`），否则已删空会话记录
  漏清 → 下次启动打开已删文件。
- **技能**：`addyosmani/agent-skills` 26 个技能已装到
  `~/.rpi/agent/skills`（本机资产，不进仓库）。

## 2026-11-27（二十一）启动连接页 / 单实例 / 打包版白容器与会话恢复（当前有效）

- **启动连接页**：`src/components/startup-connection-gate.tsx`，挂载在
  `app/index.tsx` 的 `LaunchOverlay` 之后。首次启动（localStorage
  `mirach.startup.connection.v1` 缺省）、`?setup=1`、或设置「网关连接 →
  启动与连接」事件 `mirach:open-startup-gate` 打开。本机启动 = 现有本地
  Rust 引擎；远程 = 复用 `ConnectionsRegistrySection`（真保存/真测试/设
  主要）。**远程运行面尚未接入**，页面明示，不提供假「远程启动」。
- **单实例守卫（闪退根因）**：安装版与 dev 版同时启动会共用 WebView2
  user-data / 引擎会话锁，第二个实例在 webview 创建阶段 panic（exit 101）。
  `main()` 现在先 `ensure_single_instance()`（Windows 命名互斥量
  `Local\com.mirach.harness.instance`）：已有实例 → `ShowWindow(SW_RESTORE)`
  + `SetForegroundWindow`；找不到窗口 → MessageBox「已在运行」；返回
  false 直接退出。**不要删**——删了打包版与 dev 版同开又会闪退。
  panic 另写 `%LOCALAPPDATA%\com.mirach.harness\logs\crash.log`（GUI 无
  控制台）。
- **会话栏白容器**：`ThreadList` 根原 `bg-(--surface)` 在无背景图时会
  叠出第二层白卡；已改 `bg-transparent`，底色只由外层 `.dv-groupview`
  提供。
- **会话数据不按安装版本隔离**：dev / 安装版共用 `~/.rpi/agent`（默认
  `sessions/` + `profiles/<name>/sessions/`）与 AppData 偏好
  （`lastSessionPath`），所以安装版会显示 dev 的旧会话并从上次会话恢复。
  想干净启动需换 `RPI_CODING_AGENT_DIR` 或另做 per-install 数据根。
- **管道会话过滤补 `Router:`**：`isBotModePlumbingTitle` 增加
  `Router: ` 前缀（canonical group driver 的自动路由会话）。侧栏过滤 +
  `lastSessionPath` 不再记录它；启动恢复发现旧记录指向它时清空记录，
  避免打开内部英文 prompt。
- **图标**：`npx tauri icon public/brand/logo.png --fit cover` 生成
  `src-tauri/icons`（安装器/exe/任务栏用 Mirach 品牌图，不再是默认图）。
  NSIS 还要 `bundle.windows.nsis.installerIcon/uninstallerIcon` 显式指向
  `icons/icon.ico`（否则安装器壳仍是 NSIS 默认图标），并有品牌
  `headerImage`/`sidebarImage`。
- **任务栏/通知中心 AUMID**：`main()` 启动即
  `SetCurrentProcessExplicitAppUserModelID("com.mirach.harness")`，与 Tauri
  NSIS 写进快捷方式的 `${BUNDLEID}` 一致；`pi_notify` / `pi_notify_test`
  的 `notify_rust` 也 `.app_id("com.mirach.harness")`。少了这步，任务栏
  分组/通知中心的图标会走无名 exe 的默认图。
- **GUI 子进程黑框**：宿主所有 `git` / `gh` / `tar` / `ssh` / `wsl` /
  `docker` spawn 一律 `crate::win_proc::HideConsole::hide_console()`
  （Windows `CREATE_NO_WINDOW`）。新增 `Command::new` 时同一规则，否则
  软件打开/审查刷新会闪控制台黑框。
- **版本**：`package.json` / `package-lock.json` / `tauri.conf.json` /
  `Cargo.toml` 全部 **0.1.4**。
- **Win10 灰框 → 运行期撤投影（0.1.4 最终）**：Win10 系没有
  `DWMWA_BORDER_COLOR` / 圆角属性，tao 的 undecorated-shadow inset 只露出
  经典 6-7px 灰框架。`main.rs::apply_shadow_policy` 用 `RtlGetVersion`
  （`dwBuildNumber < 22000`，不受 manifest 兼容层谎报影响）判定 Win10 系，
  在**任何 set_size 之前** `set_shadow(false)` 整个撤掉系统投影（主窗 setup、
  设置窗 builder、`wire_window` 三处调用，幂等）；Win11 无操作，conf 的
  `shadow:true` 与 DWM 投影照常。此前试过的 `FILL_FRAME_WITH_SHELL` /
  `WM_NCPAINT` 填壳色**已撤除**（覆盖投影 + 顶线黑线，用户否决）。
- **空预览页签**：启动时剪掉 `preview` / `preview:*` 且 `params.filePath`
  为空的存档面板；打开页和标签条 `+` 菜单移除「预览」入口（文件树单击
  文件仍走 preview-opener 按路径新建）。`openPagePanel('preview')` 直接
  console.error 拒绝，不再生成永远空白的页签。
- **窗口四周灰边 / 投影（2026-11-27 实报，最终口径）**：`decorations:false +
  shadow:true` 时 tao 预留 undecorated-shadow 非客户 inset（150% DPI 约
  6-7px），DWM 投影就画在这圈里——用户看到的"左右下灰边"是**投影在窗口
  矩形内的渐变**。**不要**把 `rgrc[0]` 铺满窗口矩形（WebView2 子窗不跟着
  长，底部黑带），也**不要**在 WM_NCPAINT 里 FillRect（投影被覆盖 + 黑线）。
  最终做法：保留 tao inset/投影，只把 `DWMWA_BORDER_COLOR` 从
  `COLOR_NONE` 改为外壳色 `0x00EFEEE9`（`BORDER_SHELL`，1px 描边融进
  壳色）；`top_line` 仍只吃顶部 1px。**Win10 系例外**：`apply_shadow_policy`
  运行期 `set_shadow(false)` 撤整圈投影（用户 2026-11-27 定稿："检测系统
  版本，不支持的比如 win10 就禁用掉阴影"）；Win11 保留投影。
- **设置页第二次关闭失灵（2026-11-27）**：设置窗 `hide()` 不卸载 React 树，
  `useOverlayExit` 的 `closedRef` 第一次关闭后永久 true → 再开点 ✕ 直接
  返回。`useOverlayExit` 暴露 `reset()`；`SettingsOverlay` 在
  `variant === 'window'` 时监听 `focus` / `visibilitychange` 复位
  （隐藏窗重新显示会 focus）。不要再把 `closedRef` 改成永久锁。
- **桌面快捷方式**：Tauri 原生只在 finish 页勾选 `createDesktop` 或
  silent/passive 时创建（用户"桌面怎么没有图标"）。`src-tauri/nsis/hooks.nsh`
  的 `NSIS_HOOK_POSTINSTALL` 无条件 `CreateOrUpdateDesktopShortcut`（幂等，
  保留 AUMID），并在 `tauri.conf.json` 的 `bundle.windows.nsis.installerHooks`
  挂上。默认安装目录（currentUser）= `%LOCALAPPDATA%\Mirach Harness`。

## 2026-11-28（二十五）v0.1.8：对话丢失四根因 + 会话层 P0 对齐（当前有效）

用户："我这老是丢会话，各种问题"。v0.1.7 的多会话改造**只过了单测、没实机
验证**，实装是坏的。逐层挖出并修复：

### 四个真根因（1e12cbd，实机验收过）
1. **actor 永不启动（最底层）**：`getOrCreateActor` 的启动判据
   `getSnapshot().status !== 'active'` 是错的——xstate v5 里未启动 actor 的
   公开 status 也是 `'active'`（内部 `_processingStatus` 才是 NotStarted）→
   所有 `send()` 被静默丢弃 → 投影恒空。改**无条件 `actor.start()`**（v5
   幂等）。以后不许可回退这个判据。
2. **队列选择器无限循环**：`useSessionQueueItems` 返回新 `[]` →
   `getSnapshot should be cached` → Maximum update depth → 整壳被错误边界
   打掉。改模块级 `EMPTY_QUEUE` + `selectQueueItems` + 回归测试。
   **任何 zustand/useSyncExternalStore 选择器都不允许返回新对象/数组**。
3. **统计条塞进 asChild**：`ComposerStatsLine` 在 `AttachmentDropzone asChild`
   内（Radix Slot 只收单子元素）→ 启动即崩。已移出。**asChild 内只放单元素**。
4. **发送路由 500**：前端发 `threadId: "main:<id>"`，`agui.rs` 只认精确
   `"main"` → 主窗发送被当分栏、`side_open` 撞主柄 → HTTP 500。Rust 改
   `main` / `main:` 前缀归主柄；`side_open` 拒绝 `main:` 前缀。

### 切换与长会话（8f21037 + 本批）
- `switchToThreadPath` 里遗留的 `pi_interrupt` 块**真正删除**（v0.1.7 只改
  注释没删代码）；`interruptedBySwitch` 死变量一并清。
- HYDRATE 对账（hermes reconciliation 的最小对偶）：保留 incoming 缺的
  ① `user-*` 乐观消息 ② run 在途时的本 run 段（且保住 `currentRunId`，
  否则后续增量被"run 外丢弃"规则吞掉）③ createdAt 晚于文件页尾的实时行。
- `appendUser` 按 `submissionId` 幂等（drain 重试/重放不双气泡）。

### P0 会话层落地（本批，hermes 研究对照表见 docs/HANDOFF 附记）
- **`send-outbox.ts`**：Enter 提交点同步落盘（journalSend）→ POST 成功
  retire；切回该会话时未退场条目恢复为草稿文本（不自动重发）。POST
  失败保留 → 恢复面。删除会话清键。
- **`session-work-store.ts`**：busy 双源（actor streaming + `pi_lane_busy`
  2s 轮询）；`lastEventAt` 心跳；停浪 90s console 可见（节流）；流对账改
  "busy 保流"；actor 淘汰谓词加 `!isSessionBusy`（busy 永不驱逐）。
- **`session-resume-state.ts`**：打开失败自动退避重试（1s→2s→4s→8s，4 次），
  耗尽 latch + 错误条"点会话行手动重试"；手动点行清 latch 重计数（hermes
  resume-latches 语义：只有显式请求能清）。

### 0.1.9 追加（aa9a366，同批全做完）
- 删除 tombstone（session-catalog，60s TTL + 失败回滚）✅
- drain 失败预算（MAX 4，停放 + 成功重新武装）✅
- not-found 快速失败（不空转退避重试）✅
- profile 切换清理（非焦点 actor/流/工作态作废）✅

### 还没做（下一批，按 hermes 对照清单排序）
- 水合 `lastEventId` 水位裁剪（entryId 持久身份本轮已生效：TurnMessage.id
  = pi entryId；turn-actor 按 id/时间戳对账）。
- per-session 状态灯（needs-input 优先级）——需 per-session 审批注册表，
  与"后台审批"同批。
- 多窗单写者（Web Locks；宿主当前只开设置窗，聊天多窗未启用）。
- owner 路由（多连接 dispatcher；宿主单引擎，风险低排后）。
- 滚动位接线验证（thread-scroll-store 恢复请求的视口消费者）。
- aui 0.15.38 升级 + 表情反应等 WIP 仍在 stash（`wip-after-0105`）。

## 2026-11-28（二十六）v0.1.10：标题回填 / 拖拽护栏 / 每会话面板抽屉 / 每会话句柄并行 run / 统计投影（当前有效）

用户四条（"刚打开侧栏会话名还是新会话 / 选中文字还能拖出来 / 表情反应是干什么的 /
统计条数据源能不能补"）+ 两个研究课题（右侧面板跟随会话、并行 run）落地。

### 1. 启动侧栏 "新会话" = 历史未命名会话标题回填（hermes「建会话即命名」对偶）

- 事实：pi 的会话名只有 `set_name` 写过才有；宿主自动命名（maybeAutoNameSession）
  只在 **POST 成功**后触发、尾页水合（hasMore）还主动跳过——所以大量历史会话在
  侧栏回落 `New Chat`（`sessionDisplayName` = piName ?? derivedTitle ?? 'New Chat'，
  而 derivedTitle 只对**焦点会话**算）。
- 新 IPC：`pi_session_first_user(path)`（Rust 扫 JSONL 头部，只认
  `kind=entry/type=message/role=user`，string content 或 text parts 拼接；
  上限 20000 行 / 4MB——超出只是停扫返回 None）+ `pi_session_rename_at_path(path, name)`
  （**非活动**会话按路径写名：`JsonlSessionStorage::load` 可写重放；
  活动会话 / 句柄在场（mains/side）拒绝——lease 会撞）。
- 前端 `session-title-backfill.ts`：启动链末尾（refreshThreads 之后）对
  **未命名**（piName 空）非活动会话按最近修改序补 ≤12 条（`MAX_PER_RUN`）：
  读首条 user 文本 → `deriveTitle` → `nextTitleInLineage` → 先落显示层
  `setDerivedTitle`（rename 失败也不停 New Chat）→ 落名；成功 >0 再 refreshThreads。
  失败逐条 console.error、下次启动重试（attempted 只记本次运行）。
- **"Bot Chat"/档案名污染不改名**（只处理空名）：Bot Chat 是管道会话的隐藏锚，
  改名会让它露进侧栏；那两个由 `sessionDisplayName` 降级显示。
- `isPlaceholderSessionName` 逻辑没动；hermes 旧改名语境不同的地方（服务端建会话
  即命名）现在由本回填补齐。

### 2. 选中文字拖拽 + 落点浮层 = document 捕获相 foreign-drag 护栏

- 根因（上一轮 `onWillDragPanel` 选区守卫无效的实锤）：dockview 的落点浮层
  与 `onUnhandledDragOver` **只看 dragenter，不校验 dataTransfer 里有没有它自己的
  payload**；文字选区拖拽是**原生 HTML5 drag**，根本不经过 dockview 的页签
  pointerdown → `onWillDragPanel` 永远不触发（而且它还会在"先选文字再拖页签"时误伤）。
- 修复（`dockview-shell.tsx`）：document 捕获相 `dragstart` 按**拖拽源**分类——
  `closest('.dv-tab, [draggable="true"]')`（dockview 页签 / 审查文件树行）放行，
  其余（选中文字/图片等原生拖拽）`preventDefault()` 直接取消拖拽会话；
  `foreignNativeDrag` 标记同步进 `onWillShowOverlay` / `onUnhandledDragOver` /
  `onWillDrop` 三处拒绝（双保险）。dragend/drop 复位。
- 验收判据：消息正文选区拖动不出现幽灵、不出现落点框；页签拖出分栏仍然工作。

### 3. 每会话右侧面板抽屉（ZCode side pane / hermes preview tabs 对偶）

- 研究事实：ZCode side pane tab 带 owner 戳、可见性按会话过滤（tab 集合是
  workspace 内存池，折叠/完整视图按 owner）；hermes `$visiblePreviewTabs` 只渲染
  焦点会话的签（"a session switch swaps the drawer; hidden tabs stay"），
  `PreviewTab.sessionId + pinned`，**栏几何/开合是全局**（paneStates）。
- 实现 `session-panel-layout.ts`（localStorage `mirach.harness.panelLayout.v1`，
  LRU 50，单会话 ≤32KB）：
  - **会话域面板** = preview*/review/terminal*/subagent/plan-detail/agent-directory/
    workflow-run*（切会话换）；**全局** = files/routines/radio/bots 栏/open 锚/
    plugin-workspace（不动）。对象参数（payload）或 >8KB 的面板**不持久化**
    （console.info 可见地跳过，面板本身不关）。
  - `captureSessionPanels`（写入端）+ `applySessionPanels`（**差量手术**：
    先补开、后摘旧、恢复 active 签、锚生命周期；不用 fromJSON——几何属全局）。
- `dockview-shell.tsx` 接线：订阅 `sessionCatalog.activeId`——切走先 capture 到
  旧会话，再 apply 新会话；**无记录 = 空抽屉**；首次见到某会话（boot/新会话创建）
  是 **seed**（把当前集合记成它的抽屉），升级首启不无故关掉用户已开的面板。
  apply 期间 `applyingPanelsRef` 静默（handlePanelAdded/Removed 跳过——避免
  "末签关闭=关栏"在拆除中间态误关栏）；`onDidLayoutChange` 的 debounce 里
  持续 capture（跳过 apply 窗口）；删除会话 → `deleteSessionPanels`。
- 栏宽/列序/开合仍全局（与 hermes 一致）。

### 4. 并行 run = 引擎主路径每会话句柄表（mains）+ 前端按会话键寻址

- 研究事实：切会话不打断其实**已可用**（旧句柄进 retired 保租约），但有三个真
  缺口：① 任一 `main:<id>` POST（含后台 drain）都抢 `live` 槽 → 两个 POST
  交错时 A 的 prompt 可能读到 B 的句柄（串跑竞态）；② `pi_lane_busy`/`pi_interrupt`
  只认精确 "main"（传键会静默落到 side 分支）；③ retired 驱逐会 release 在跑
  run 的租约。
- Rust（`pi_session.rs`）：
  - `EngineShared` 新增 `mains: HashMap<id, Arc<HarnessLive>>` + `mains_order`
    + `focused_main`；**`live` 退化为焦点镜像**（既有 `live()` 调用面零改动）。
  - `focus_handle`（置焦点，旧焦点**留 mains 不 retire**）/ `park_main`
    （入表 + **cap 12 驱逐，跳过 busy**——busy 探测在锁外；全 busy 允超限并
    console 可见）/ `handle_for_thread`（`main:<id>` → mains 精确寻址；
    `main` → 焦点）。
  - `install_live` / `open_session`（先查 mains，命中直接置焦点）/ `discard_session`
    （只清焦点，句柄留表）/ `side_open`（**句柄移交**给窗格，不再重建）/
    `delete_session`（摘 mains + release 租约）。
  - 新面：`prompt_for_thread` / `prompt_with_content_for_thread` /
    `interrupt_thread` / `steer_for_thread` / `lane_busy_for`（旧无键版本
    全部保留并转调 "main"）。
- agui.rs：主线程 create 步统一 `open_session`（幂等上台）；prompt 步走
  `prompt_for_thread(&route_thread)` —— **A 的 prompt 永远落 A 的句柄**。
- main.rs：`pi_lane_busy` / `pi_interrupt` 三分支（main / main:<id> / side）；
  `pi_steer` 加 `thread`。
- 前端：`session-work-store` 的 `laneBusy` 全局单布尔 → **按会话**（`setLaneBusy(key, busy)`）；
  2s 轮询遍历（焦点键 + actor 注册表键）逐个 `pi_lane_busy({thread})`（失败每键只记一次）；
  焦点发送判断 / drainQueue / steer / 停止钮 / 状态面板 Stop 全部带
  `sessionThreadKey(...)`；侧栏工作点 = actorStreaming **或** laneBusy。

### 5. DSH 统计条数据源 = `pi_session_stats` 持久投影

- 事实：session JSONL **本来就逐步落 usage**（assistant 条目 `usage.input/output/
  cacheRead/cacheWrite/reasoning`，实测 BBT/deepseek 会话每步都有）→ DSH
  `sessionStats` 的宿主对偶可以做真数据源。
- Rust `session_stats_projection(path?)`（stat 校验缓存）：折叠整条日志
  ——turns（user 条数）/ steps（assistant 条数）/ toolCalls / 各 token /
  `ttftMs`（operation_started → 本轮首条 assistant 的平均）/ `wallMs`
  （首末 timestamp 跨度）/ costTotal。无会话 = `Ok(None)`。
- `ComposerStatsLine`：投影优先（口径注明"会话日志全量投影"），缺席退回屏幕
  折叠（DSH deriveStats 兜底，口径注明）；**输出速度仍是本轮 run 口径**
  （投影没有逐 run 时长，不冒充整会话平均）；缓存写入/推理/成本有真值才显示。

### 顺带
- `session-work-store.test` 更新（按会话独立）；`thread-list` 工作点双源。
- 死代码：`hasNonCollapsedSelection` 删除（换成 `foreignNativeDrag` 分类）；
  `retire_previous` 仅剩 side/兜底路径。

### 补记：Tailwind 任意值里的 calc（2026-11-28 实锤）

- `max-w-[max(330px,calc(100cqw-176px))]` 是**无效 CSS**（calc 的减号两侧
  必须有空格），浏览器整条声明丢弃 → 群聊宽度约束静默消失（用户"左右间距
  限制也没有"的成因之一）。Tailwind 任意值写法 = 下划线代空格：
  `calc(100cqw_-_176px)`。同类值改完记得在 dist CSS 里 grep 一次确认规则
  真的产出。

## 2026-11-28（二十七）writer lease 自伤 / 上下文中文化 / 统计条入栏底间距 / 面板内容跟随会话 / 工作区重复组 / 启动页粒子落点（当前有效）

用户："为什么我发送消息就出错？输入框里上下文显示为什么是英文，有和 zcode 的
对齐吗？输入框下面的第几轮组件不要占用间距，在输入框和栏底中间的间距里放就好。
之前说的面板栏的事情也没解决，看 zcode 和 hermes 的做法，他们是切换会话的时候
面板的内容也跟着换了" + "启动页头像的粒子位置和落点位置对不上。左侧栏为什么能
显示两个一模一样的工作区？hermes 是怎么做的，这个一直没解决掉" + "不要自己编
简单版的做法"。

### 1. `JSONL storage writer lease has been released` = park_main 同句柄误释放

- 根因：`EngineShared::park_main`（切会话时把旧焦点句柄放回 `mains`）只要槽位里
  已有同 id 值就 `release_retired_harness(&old)`——而**切会话的常规路径放回去的
  就是同一个 Arc**（`focus_handle` 从 mains 拿走、park 回来）。这一放把刚切走的
  会话写权废掉 → 下次给它发消息：`JSONL storage writer lease has been released;
  reopen the session`（用户截图实锤）。
- 修：`Arc::ptr_eq(&old, &handle)` 判等——同句柄 = 重新入表（**绝不释放**），
  只有同 id **不同**句柄（真重建）才释放。实机：连切两个会话再切回发消息，正常
  回复无错误。

### 2. 上下文明细 = 上游 Elements + 中文 labels（最小放宽）

- `elements/context-breakdown.tsx` 加可选 `labels?: {title, headroom, usageSuffix}`；
  不传 = 上游 en 原文（上游更新此文件 diff 不冲突）。
- `context-display.tsx`：`getContextSegments` 改 `{key, label}`（key 稳定、label 中文
  = 输入 / 缓存命中 / 输出 / 推理），`SEGMENT_TINTS` 按 key；弹层传
  `{title:'上下文', headroom:'剩余空间'}`。实机弹层文本：
  `上下文 | 395,646 / 1,000,000 | 输入 891 | 缓存命中 394,752 | 输出 3 | 剩余空间 604,354`。
  旧 tooltip 的 `% full` / `Context usage` 同步中文化。

### 3. 统计条（第 N 轮 · …）**不占布局**：绝对定位于输入卡下方的 pb 区

- 从 `composer-wired.tsx` 摘除（**不要再挂回行内**——会重新撑出一条 ~20px 行高）；
  改挂 `thread.aui.tsx` footer 的内容列内：`absolute inset-x-4 top-full mt-0.5`。
  footer 是 `pb-6`（24px，窗口 minWidth 1280 > md 断点），20px 行高压在间距里。
  实机：卡片底 1022 / 统计条 1025..1046 / footer 底 1046——与栏底齐平、不挤对话。

### 4. 面板栏**内容**跟随会话（ZCode 侧栏 = 任务 workspace；hermes = 会话级布局）

- 事实：`workspaceRootStore`（文件树/审查共用的单一真相）此前只跟随文件树里的
  手动选目录，切会话不动 → 从别的项目切回来面板还停在旧目录。
- `dockview-shell.tsx` 新增 `syncWorkspaceRootForSession`（订阅 sessionCatalog 的
  activeId 变化）：目标根 = 会话所属**活跃项目**的第一个根 → 否则会话 `cwd`；
  草稿态不动。与面板抽屉（`session-panel-layout`，换集合）正交：这个换内容。
- `hermes-file-tree-pane.tsx` 补 `workspaceRootStore.subscribe`（此前只在挂载时读
  一次 store；`resolveRoot` 会回写解析后的根，用 cwd 判等防自触发）。审查面板
  本来就订阅 workspaceRootStore，自动跟随。实机：点 Administrator 组里的会话 →
  localStorage root `G:\mirach-harness` → `C:\Users\Administrator`；切回 → 回去。

### 5. 左侧栏两个同名工作区 = 项目桶 + cwd 兜底桶（hermes 只有项目桶）

- hermes 真相（`app/chat/sidebar/projects/workspace-groups.ts`）：**每一行都归一个
  项目桶**——backend `owners` 命中 → 否则 cwd/repo_root 按 `project.folders` 做
  **最长前缀**匹配（`liveSessionProjectId`）→ 都没有才是 `NO_PROJECT_ID`（Home）。
  没有独立的 "cwd 分组" 维度。
- 宿主此前：有 projectId → `pj:` 桶；没有 → `w:<cwd>` 桶（标签 = 末段）。索引在
  项目登记前建的旧行没有 projectId → 同一个文件夹出现「Administrator」（项目名）
  + 「Administrator」（cwd 末段）两个组（用户实报，一直没解决）。
- 修：`ProjectGroupRef` 加 `roots`（PiProject 结构性满足）；`groupEntriesByProject`
  对无 projectId 的行做 `projectIdForCwd`（Windows 大小写/斜杠归一 + 最长前缀，
  **软删项目不吸行**）→ 落回 `pj:<id>`。`w:` 桶只留给 cwd 不落任何项目根的行。
  实机（用户同一份数据）：只剩一个 Administrator 组头（48 行）+ mirach-harness（3 行）。

### 6. 启动页粒子 logo 落点差 25px = ParticleText `min-height:240px` + FLIP 覆盖 translateY

- 实测量测（`?connecting=1` 预览 + CDP，1800×1056）：`.particle-text` 自带
  `min-height: 240px`，而两处宿主容器都比 240 矮（word-box 190 / logo 盒 92）：
  word 画布 240 高（绝对定位、从盒顶开始）→ **墨迹画在盒中线下方 25px**；
  logo 画布 240 高但被 flex 居中 → 墨迹居中。旧实现用 `translateY(25px)` 把
  logo 盒追到文字墨迹中线——而接力 FLIP 的末态 transform **整体替换**它 →
  落点 = base 中心 + dy = rail 中心 − 25px（**logo 落在左栏 logo 上方 25px**，
  用户："粒子位置和落点位置对不上"）。
- 修三层（全部实测）：
  1. `launch.css`：`.launch-overlay__logo-particles.particle-text`（className 挂在
     ParticleText 根上，不能写后代选择器）与 `.launch-overlay__particles > .particle-text`
     加 `min-height: 0`——与开场标识 `.aui-intro-particle` 同一处方。量测后
     word ink 中线 = 盒中线 = 516，`logoOffsetY` 自然归 0。
  2. `ParticleText` 图片模式采样方 = `min(w,h)` **满格**（原 ×0.94）：粒子 logo
     与同盒位图 logo 同尺寸（原 88/95 = 6% 小，交叉淡入会"长大"）。
  3. `launch-overlay.tsx`：FLIP 用**未变换基座中心**（rect 中心 − `logoOffsetY`）
     算位移（`runHandoff` deps 加 `logoOffsetY`）——以后任何墨迹偏移都不会再让
     落点漂。
- 验收：预览页复刻 runHandoff 公式平移后 `errLogo = {dx:0, dy:0, dw:0}`、
  `errWord.dx=0, dy=0`；真冷启动截图：品牌行 logo 与 MIRACH 同高同中线、飞行帧
  两者一起飞向左上、结束无跳变。

### 门禁（本轮）
`npx tsc --noEmit` 改动文件 0 新增错误 / `npm test` **1181 过（102 文件）** /
`cargo test` **747 过 1 ignored** / `cargo check` 0 错。新增回归用例：
`session-projects.test.ts` 的「无 projectId 的行按 cwd 落进活跃项目根」与
「软删项目不吸无归属行」。

## 2026-11-28（二十八）发送链路四根因（对照 hermes/ZCode）· 队列成唯一可见面 · 工作区重复组 · 启动页 logo 比例（当前有效）

用户："两个消息什么都没回，也没有错误提示，直接被吃，切换会话又出来了，还是之前的毛病" +
"回复了三段，是错误的，最新的回复，点击分叉，fork 分叉的位置也是错误的" +
"插话排队加入队列完全都是错的什么都没显示，应该在输入框上面显示排队的话，然后点击发送能
直接发送，还能退回来修改" + "启动页的 logo 再大一点，和主页的 logo 和文字比例一样就行"。

### 1. 发送链路四个根因（已修，均有单测/实机）

- **切会话窗口内发送**：`switchToThreadPath` 乐观选中 → 300-500ms 防抖 → `pi_open_session`
  → `hydrateTranscriptTail`（文件页**整表替换**）。窗口内 POST 的消息随后被水合覆盖 →
  "界面上被吃、切走再切回又出现"。修：`switchSettledRef` 落定闸（乐观选中那一帧就建
  promise，open+水合 or 失败回滚时 resolve），`onNew` 先 `await waitForSwitchSettled(20s)`。
- **POST 落点漂移**：`postRun` 闭包里三处 `sessionThreadKey(currentThreadIdRef.current)`
  在 `await` 之后求值（POST body / 发件箱退场 / drain 预算）→ 切走了记到别的会话。修：
  `sendKey`/`sessionIdAtSend` 在发起点同步捕获，全闭包用它；`postRun` 第 4 参显式传键。
- **同会话并发提交**：drain 与用户 Enter 各自查 `lane_busy` 都看到空闲 → 两个 POST，
  引擎 lane 只收一个，另一个失败留下空 assistant 段（用户报"回复了三段"）。修：
  每会话提交闸 `acquireSubmit/releaseSubmit`（hermes `acquireSubmitInFlight` 对偶，
  30s TTL）+ `drainInFlightRef` 也计入"忙"。
- **水合与乐观行对账**：此前只认 `user-` 前缀，队列 drain 的 `queued-*` 行会被水合抹掉
  （与"排队消息发出去不显示"同源）。修：两前缀都保留。

### 2. 失败/空的 assistant 段

- `RUN_STARTED` 无条件 append 一条 assistant 段；被拒/失败的 POST 不写内容 → 空段。
  修：`RUN_ERROR` 时若尾段**无任何可见内容**（非空 text/thinking、工具/图片部件）就删
  （`hasVisibleTurnContent`），有部分流式则保留。hermes 的正面解法是**懒创建**
  （`message.start` 只置忙，首条 delta 才建气泡）——留给下一轮结构性对齐。
- **fork 锚定**：宿主原为"投影里第 N 条 user + 文本比对"（序号会被多出来的乐观行顶偏）。
  修：`ForkRequest.entryId`（水合行的 durable entry id）优先按 id fork，乐观行才退回
  序号+文本（ZCode `{rowId, entityId}` / hermes durable row id 的对偶）。

### 3. 队列 = 运行中提交的唯一可见面（用户口径）

- 实锤：存量 `mirach:interaction-behavior = "guide"` → 运行中提交走**静默 pi_steer**，
  界面上什么都不留（用户"什么都没显示"）。现在**一律先入队**（`onNew` 的忙分支），
  guide 仅表示"入队后再自动点一次引导"（`steerQueuedNow`，失败则条目留在队列 + 错误条）；
  存量 guide 一次性迁移为 queue（标记 `mirach:interaction-behavior.v2`）。
- **`activeKey` 从未同步的实锤**：store 注释写"runtime 随 currentThreadId 同步"，但
  `setActiveKey` 只有测试在调 → 面板永远读 `main:__new__` 桶，入队在 `main:<id>` 下
  ⇒ 排队消息在界面上完全不显示。修：runtime `useEffect([currentThreadId])` 同步。
- 面板 `queued-messages.tsx`（hermes QueuePanel + ZCode ConversationQueuePanel 的宿主形态）：
  输入框**上方**、**队列非空即渲染**（旧官方元素在 `!isRunning` 时整块消失）。每行：
  序号 + 预览 + `引导当前回合`（仅运行中）/ `立即发送（中断当前回合）` / `退回来修改` /
  `移除`。立即发送 = `promote` 到队首 + `pi_interrupt`（忙时）+ `drainQueue`；
  退回修改 = 出队 + `setComposerTextHandler` 把文本放回输入框并聚焦。
- 实机（sleep-25 长回合）：排队 3 条 → 「退回来修改」后队列 2 条且输入框拿到原文；
  「立即发送」→ 条目出队、run 立即开跑、用户消息进投影；剩余条目在收尾后自动 drain；
  assistant 段数 3→4→5（**一轮一段**，无空段）。

### 4. 侧栏两个同名工作区

- 索引/项目注册的两套桶：`pj:<id>`（标签 = 项目名）+ `w:<cwd>`（标签 = 末段）。旧行
  没有 projectId（项目登记前建的）→ 同目录出两个同名组。修：`ProjectGroupRef.roots` +
  `projectIdForCwd`（hermes `liveSessionProjectId`：活跃项目根**最长前缀**、软删项目不吸行）
  → 无 projectId 的行并进项目桶；`w:` 只留给不落任何项目根的行。实机：只剩一个
  Administrator 组头 + mirach-harness。

### 5. 启动页 logo 与主页同比例

- 左栏实测 logo 45px : "Mirach" 墨迹 26px ≈ **1.73**；启动页 logo 盒 = 字标墨迹高 ×
  该比例（运行时用 `measureRailLogoTextRatio()` 从真实元素重量，缺省 1.73）。实机
  1800×1056：字标墨迹 94 → logo 盒 161（粒子墨迹 158），中线与字标一致。
- 上一轮的两处根因保留：`.particle-text` 的 `min-height: 240px` 必须覆盖（否则墨迹
  偏盒中线 25px）+ FLIP 补偿 `logoOffsetY`。

### 6. dev 自身"软件自己重启"= vite HMR full-reload

- 实锤抓栈：`Page.frameRequestedNavigation reason=reload` ← `@vite/client:881`
  （`handleMessage` 的 `full-reload` 分支）← 服务端 `{type:"full-reload"}`（无 path，
  = @tailwindcss/vite 的 `hotUpdate` 直发）。触发源 = 引擎每轮都在会话 cwd 写
  `.rpi/sessions/*.jsonl(.lock)`。修：`vite.config.ts` 的 `server.watch.ignored` 加
  `**/.rpi/**`、`**/*.log`。实机：连续发送 3 条 + 长回合，`navType=navigate`、
  `performance.now()` 不归零（不再重载）。

### 门禁
`npx tsc --noEmit` 改动文件 0 新增错误；`npm test` / `cargo test`（747）见提交说明。
新增回归用例：`turn-actor.test.ts`（失败 run 撤空段 ×2、`queued-*` 水合保留）、
`session-projects.test.ts`（cwd 落项目根 ×2）。

### 2026-11-28（二十八·补）用户四条：logo 去粒子 / 悬停 50% / 群聊/对话实机 / 宿主侧审查

- **启动页 logo 不再有粒子**（用户："logo 不要粒子效果了，衔接不好"）：`.launch-overlay__brand`
  里删掉 ParticleText 图片模式，只剩常显位图（`opacity: 1`）；`logoAssembled` 状态与
  `.launch-overlay--logo-assembled` / `.launch-overlay__logo-particles` CSS 一并删除。
  MIRACH 字标仍是粒子。接力闸门 = `textComplete && wordInkHeight !== null && logoDwell`
  （定尺后停 450ms）。实机：logo 盒 159×159、img opacity 1、与字标中线一致（518）。
- **悬停高亮 = 50% 透明度**（用户："软件里的悬停高亮是纯色，应该 50% 透明度"）：
  `tokens.css` 的 `--hover-wash: #f1f4f8` → `rgba(241, 244, 248, 0.5)`（暗色档原本就是
  rgba 0.12）。实机 computed = `rgba(241, 244, 248, 0.5)`。
- **宿主审查新发现（已修）**：`pi_get_messages_page` 读的是引擎**当前 live 会话**的分页
  （`messages_page` → `self.live()`），不是按 sessionId 读——双对话分栏 / 机器人面板 /
  群聊驱动的 `pi_open_session` 在两次调用之间换掉 live 会话时，水合会把**别的会话的尾页**
  写进本 actor（"切一次会话内容变了/串台"）。`hydrateTranscriptTail` 增加**身份校验**：
  返回后 `pi_get_state().sessionId` 与期望不符 → 丢弃本次结果（行保持选中，再交互重水合）。
  `hydratingFor` 的 seq 守卫只覆盖"又发起新水合"，覆盖不到外部切换。
- **实机（本轮）**：普通对话连发 + 队列（3 条 → 退回修改回填输入框 → 立即发送 → 余项自动
  drain，assistant 一轮一段）；群聊房间发「大家各自回一句「到」」→ 驱动第 1 轮按成员轮转
  （风格和 工作中 → 二万人 工作中）、回复逐条落进房间、无失败提示。
- 还差的结构性对齐（下一轮）：assistant 气泡懒创建（hermes `message.start` 只置忙）、
  会话打开失败不回滚选中、`pi_get_fork_points` 改 entry 清单（服务端校验顺序）、
  Stop 后队列暂停 + 继续。

### 2026-11-28（二十八·再补）接力跳动的真因（量测顺序）/ 队列回原生元素 / 高亮 20%

- **启动页 logo 最后跳一下（已修，实机 JUMP dx=dy=dw=0.0）**：落位动画是
  `animation: launch-enter-group 680ms … both` + `animation-delay: var(--launch-enter-delay)`——
  `both` 填充让**延迟期间就套用 from 关键帧**（translate ±64/48 + scale .97）。
  旧 `runHandoff` 先加 `launch-reveal-active` 再量 `railMark.getBoundingClientRect()`，
  量到的是组还在位移中的矩形 → FLIP 落点偏几十像素，遮罩卸下后真实 logo 在终位
  → "跳一下"。修：**量测移到加 active 之前**（此刻组无 transform，rect 即终位）；
  目标尺寸改用 `offsetWidth/offsetHeight`（不受 transform 影响）；卸载延迟改为
  `max(HANDOFF_MS, 末栏 delay+680)+60`（否则真实品牌在组还在位移时就出现）。
  审查报告其余采纳项：`onComplete` 改 `useCallback`（怕粒子重启）、`useState` 惰性
  初值、`clearRevealAttrs` 一并清组上的 `--launch-enter-*`、`runHandoff` 开头防御性
  clear 旧 timer、目标缺失走新的 **`fade` 阶段**（opacity 过渡 180ms 后再卸载，
  不再是"注释说淡出、代码硬卸载"）。
- **队列回 assistant-ui 原生元素**（用户："队列的横幅不用，有原生的 ui 就用 ass
  原生的"）：`elements/message-queue.tsx` 加最小放宽——`running: string | null`
  （null = 不画运行中胶囊，用户不要那条横幅）、`labels`（zh 文案）、
  `onSendNow`/`onEdit`（宿主两个行内动作，布局沿用同一 ghostButton）。
  `queued-messages.tsx` 变薄壳：数据 + 桥接 + 中文 labels，UI 全是上游的。
  实机：`[data-slot=message-queue]` 原生元素、无 animate-ping 横幅、
  行内 [立即发送（中断当前回合）][退回来修改][移除排队消息]、头部 "1 条排队 / 当前回合结束后自动发送"。
- **高亮 20% 透明度**（用户："悬停高亮和选中高亮都改成 20% 透明度"）：
  `--hover-wash: rgba(241,244,248,.2)`、`--select-wash: rgba(227,234,242,.2)`
  （暗色档都 raff 0.2）。实机 computed 一致。

### 2026-11-28（二十九）runtime 审查报告逐条核对（采纳项已修）

对上一份 runtime 审查报告逐条验证（报告基于截断文件，若干条是假阳性）。**采纳并已修**：
- **P0-2 drain 先出队后查闸会丢消息**：`drainQueue` 改为**先 `acquireSubmit` 再 `takeFirst`**，
  拿不到闸 = 焦点侧有 POST 在飞 → 队列保持原样、500ms 重试；`postRun` 加 `gateHeldByCaller`
  参数（调用方持闸时不再 acquire，释放仍由 postRun 的 finally 统一做）。
- **P0-3 驱逐/丢弃 actor 不关流**：流注册表从实例 `useRef` 提到**模块级 `streamRegistry`**
  （与 actorRegistry 同生命周期），`getOrCreateActor` 驱逐与 `dropActor` 都 `closeStreamFor(k)`；
  不关的后果 = 旧流喂已 stop 的 actor + 该 key 再打开时 `openStream` 见"已有流"直接 return
  （新 actor 永远收不到事件 = 切回来空白）。HMR 重挂载不再双开流。
- **P1-4 自动命名可能改名到别的会话**：`maybeAutoNameSession(expectedSessionId)`，
  `postRun` 传 `sessionIdAtSend`，活动会话不符即跳过（错误可见）。
- **P1-6 messageCount 回填错会话**：`pi_get_state` 返回后校验 `sessionId === activeId`，
  不符只跳过本次回填（**不能 return**——后面还有登记表合并/项目补登记）。
- **P1-5 bot owner 首帧恒 null**：新增 `botsStore.subscribe` 重算 `$hostFocusedSessionOwner`
  （此前只在 currentThreadId 变化时算，启动恢复的 bot 会话要等用户切一次才有 owner）。
- **P1-7/P1-8 switchProfile 焦点 actor 不停 + 闭包旧键**：不再跳过焦点键、去掉闭包里的
  `focusedThreadKey` 判断，所有 actor 一律停 + 关流（随后 `teardownToNewChat` 重建哨兵）。
- **P1-9 普通 New Chat 缺桥重置**：`ensureDraftSession` 的普通路径补
  `resetSessionScopedBridges(id)` + `branchBridge.requestRefresh()`。
- **P1-10 后台 drain 是 postRun 的精简复制**：改为**共用 `postRun`**（`postRunRef` 转发，
  因为该 effect 定义在 postRun 之前）；`postRun` 的 `sessionIdAtSend` 改为**从键解**
  （`main:<id>` → id），后台键也能取对自己的 sessionPath；闸顺序同 P0-2。
- **P1-11 POST 无超时 → 闸 TTL 过期后并发**：加**心跳续期**（POST 在飞每 5s 刷新闸时间戳，
  上限 60 分钟）。**没有**加 60s abort——agui POST 直到 run 结束才返回，短超时会杀长 run。
- **P2**：`sweepEmptyBotChats` 的 `catch{}` 改为 error 可见；`workspaceRequest` effect 去掉
  body 未用的依赖；驱逐排序键 `lastEventId` → `actorLastUsed`（跨会话不可比）。
- **假阳性**（报告基于截断副本）：`switchSettledRef` 从未赋值 / `waitForSwitchSettled` 从未被调
  —— 实际都已接线（本次再把 `postRun` 也接上，覆盖 drain/onReload/onEdit 三个入口）；
  `hydratedKeys` 只写不读（2507 行在读）；`profileForSession`/`lastUserMessage` 未调用（都在用）。

## 2026-11-29（二十五）v0.1.13：文件预览按 DSH 重做 + 启动页 logo 突变 + 审查 P0/P1 批次

### 文件预览面板（DSH `ui-sidebar-textpreview` 移植 + 宿主扩展）

- **外壳/正文逐项照 DSH `TextPreview.tsx` + `TextPreview.module.css`**：
  面板 body 即 surface，**不再有背景容器**（用户实报"在面板栏中有背景容器"）；
  路径行 = 12px tertiary + 0.5px 下边线 + 行尾 24×24 工具钮（hover 才染色）；
  正文 mono 13px / 行高 1.6 / `white-space: pre`，文本模式逐行一 div
  （`data-preview-line`，给"跳到某行"导航留锚点）。
- **DSH 只有两个钮**：换行（`state.wrap`）与重新加载。**「文本 ↔ 代码」与
  「用默认程序打开 / 在文件管理器中显示」是宿主扩展**（DSH Host 侧没有外开入口），
  不要再写成"移植自 DSH"。
- `CodePreview` 新增 `bare` prop（`.cp-card.cp-bare`：去底色/外边距/圆角）——
  面板内嵌时不再套一层代码卡；`CodePreview` 自己的分块窗口化/预算降级不变。
- 格式分流：图片、**pdf（WebView2 内建阅读器，iframe 喂 data URL，实测可渲染）**、
  音频/视频（原生 media）、html（WebPreview）、文本/代码、二进制提示。
  文本解码改 `TextDecoder('utf-8', { fatal: true })`：非法 UTF-8 = 二进制，
  其余错误如实报（此前一律可能误判）。
- **「N 个文件已更改」的行是按钮**：`openFileFromToolPath`（相对路径按会话 cwd
  拼绝对）→ 单实例 preview 面板；工具 chip 与本入口共用同一条链。
- **审查面板**选中文件头补「用默认程序打开 / 在文件管理器中显示」；无行级 diff
  的空态文案说明这两个出口（二进制/改名/子模块此前没有任何可点的地方）。
- **文件树**右键菜单补「用默认程序打开（文件）/ 在文件管理器中显示」。
- 新 IPC：`fs_open_path`（`explorer <path>`，默认程序）与 `fs_reveal_path`
  （`raw_arg("/select,\"<path>\"")`——explorer 的私有解析要求同一 argv 元素，
  分开传含空格路径会被截断）。两者都校验**绝对路径 + 存在**。

### 启动页：接力前 logo 无过渡突变（用户："先缩小一圈，而且是直接变小"）

- **根因（逐帧采样实锤）**：盒子先按 CSS 兜底 `clamp(88px,18vh,176px)` 画，
  量测完成后内联 width/height 直接覆盖成墨迹比例值（本机 176 → 159）——
  10% 的无过渡突变正好落在 `logoDwell`（接力前 450ms），观感是"卡了一下的跳闪"。
- **修法 = 布局槽位与视觉尺寸解耦**：盒子边长固定 `max(CSS 兜底, 量测值)`，
  从第一帧起不变（字标不再被挤动）；量测值只写 img；img **定尺后才淡入**
  （`.launch-overlay__brand-img--pending` opacity 0 → 200ms）。量测失败（-1）
  仍放行（否则 logo 永远不出现）。
- **FLIP 的源尺寸/中心改用 img 的 rect**（此前用盒子 offsetWidth）：槽位固定后
  用盒子宽会让落点小一截、卸载时再跳。实测落点 dx=dy=dw=0。

### 审查报告 P0/P1 批次（thread / turn-actor / runtime）

- thread P0：RUN_ERROR 裁空 assistant 段后，错误卡被 `lastRole !== 'assistant'`
  门禁整块藏掉（裁段正是为它服务的场景）→ 只按 `isRunning` 让位；尾行是 user
  时重试走 `startRun({ parentId })`，`onReload` 侧归一化 `msg-<entryId>-user` 再比。
- thread P1：自动重试 effect 补 `stale` dep；`StoppedRunRow` 的 dismissed 在
  `interrupted` 清掉后复位（此前 Discard 一次就再也不显示）。
- turn-actor P0：乐观 `user-*`/`queued-*` 行与文件行 id 永不相等 → 同一条消息
  出现两遍且落在末尾。现在按**归一化文本 + 5min 时间窗**对账（文件行胜出），
  存活行按 `createdAt` 归位（有 3 条回归测试）。
- runtime：丢提交闸时**放回队列**（此前只打日志 → 消息消失）；`ensureDraftSession`
  单飞；会话内容加载防抖从 `setTimeout(fn)`（=0ms，等于没防抖）改为真实 250ms；
  `teardownToNewChat`/切环境清 `engineAttaching` 与 `resumeRetryTimers`；
  手动 Reconnect 先关全部流再对账；**哨兵键 `main:__new__` 绝不入队**（draining
  判据按会话，用 `drainKeyRef`）；压缩横幅在 RUN_FINISHED/RUN_ERROR 收尾。
- **滚动恢复**：内容异步落进视口，请求到达时 `scrollHeight` 还是空的 → 按帧等待，
  但**只在目标真的变了才滚 + 100ms 节流**。逐帧 `scrollTo` 会持续制造 scroll
  事件，assistant-ui Viewport 每次 setState → `Maximum update depth exceeded`
  整页只剩背景图 + 一行错误（2026-11-29 实机崩页，已用 stash 二分定位）。
  采样归属改为当前活动会话（此前只在 restore 请求时更新 → 切会话后 300ms 内的
  滚动会记到旧会话键）。
- **选择器纪律再确认**：`useAuiState` 返回 `{text, entryId}` 新对象 =
  `getSnapshot should be cached` 无限重渲染。只返回原始值，派生值在组件体算。

### 发布

- 版本 0.1.13；GitHub Release `v0.1.13` 三件套：`Mirach.Harness_0.1.13_x64-setup.exe`
  + `.sig` + `latest.json`（`platforms.windows-x86_64.{signature,url}`）。
- 构建：`TAURI_SIGNING_PRIVATE_KEY=%USERPROFILE%\.tauri\mirach-updater.key
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD="" npx tauri build --config
  src-tauri/tauri.prod.conf.json --config '{"build":{"beforeBuildCommand":"npx vite build"}}'`。
- 发布脚本形态见 `E:\Temp\mirach-release-0113.js`（`git credential fill` 取 token，
  已存在则复用 release / 跳过同名资产，最后回读 `releases/latest/download/latest.json` 校验版本）。
- **已发布**：`v0.1.13`（https://github.com/HQZ1111/mirach-harness/releases/tag/v0.1.13，
  资产 = `Mirach.Harness_0.1.13_x64-setup.exe` 120,809,510 B + `.exe.sig` 448 B + `latest.json`；
  `releases/latest/download/latest.json` 回读 = version 0.1.13）。上一版 = v0.1.11（**0.1.12 从未发版**）。
- **`.sig` 的形态**：Tauri 当前产物是**base64 编码的 minisign 文本**（解码后以
  `untrusted comment: signature from tauri secret key` 开头）；`latest.json` 的
  `signature` 字段就填**文件原文**（别再按明文 minisign 校验——0.1.13 首次脚本因此误报）。

## 2026-11-29（二十六）远程连接 / 群聊远程 bot / 安装器：真源事实基线（开工前必读）

用户口径（本轮）：「先在做远程连接的部分，hermes 除了本地还有另外三种连接方式；安装器
移植的不完整、安装流程不一样、还是原生的安装窗口；群聊怎么加远程的 bot」。用户决策：
**安装器真移植 MSIX**；远程连接范围 = 群聊远程 bot 全链路 + 连接管理三种模式补齐 +
主窗口跑远端网关 + 远程 bot 的聊天/消息（四项全做）。

### hermes 真源事实（两份子代理报告，行号可复查）

**连接**（`apps/desktop/src/global.d.ts`）：
- `DesktopConnectionKind = 'cloud' | 'local' | 'remote' | 'ssh'`（:1301）——除本地恰好三种。
  运行态只分 local/remote：cloud 收敛成 remote（`remoteKind: 'cloud'|'ssh'|'url'`，:1141-1149）。
- 注册表条目字段：`{id, kind, label, url?, authMode?'oauth'|'token', org?, host?, user?, port?,
  keyPath?, remoteHermesPath?, remoteProfile?, tokenSet, tokenPreview, headerNames?, installId?}`
  （:1305-1330）；写入载荷另有 `token? / allowPlainTextToken? / headers?`（:1348-1370）。
  **hermes 的 `host` 是复合串 `user@host:port`**（归一化 `normalizeSshConfig`：
  `electron/connection-config.ts:445-492`），宿主现在是 user/host/port 三个独立字段。
- 宿主**已有**对应物：`src-tauri/src/pi_connections.rs`（v2 注册表 + keyring token +
  local/remote/cloud/ssh 四类 + 真测试）、`src/contrib/mirach-connections/connections-registry.tsx`
  （列表/内联编辑器/测试/设主）、`gateway-settings.tsx` 内嵌该注册表、`startup-connection-gate.tsx`
  首启选择。**缺的字段**：`remoteHermesPath / headerNames(headers) / installId`；
  缺的流程：URL 探测自动判定 authMode（hermes `use-remote-probe.ts:60-78` 500ms 防抖 + OAuth）、
  `~/.ssh/config` 主机解析（`hermes:ssh-config:hosts|resolve`）。
- **SSH 语义差异（重要）**：hermes SSH = 在远端**启动已有的** hermes
  （`remote-lifecycle.ts:1142` `serve --isolated --host 127.0.0.1 --port 0`）+ 隧道；
  **远端没装 = 报错并给手动安装命令，绝不代为安装**（`remote-lifecycle.ts:265-272` /
  `windows-remote-lifecycle.ts:158`）。宿主现在是 `pi_ssh::ensure_tunnel` 起
  `ssh -N -L` 到固定 `gatewayPort`（假定远端已在跑）。
- 会话聚合：主进程把主后端 + 远程 profile + 各注册网关的行拼成一份，行上打
  `connection_id`（`electron/profile-session-routing.ts:119-140`、`main.ts:15454-15520`），
  侧栏按 `[connectionId, profile]` 分组（`gateway-group-model.ts:44-82`，菜单文案
  「网关与配置」）。宿主对偶：`pi_sessions_index` 的 `profile` 标签 + `grouping='gateway'`
  （已实现，见 AGENTS.md 第六节）。
- 传输：**渲染层每个 `(connectionId, profile)` 一条 WS JSON-RPC**（`store/gateway.ts:606-707`，
  OAuth 源每次 connect 前 mint 一次性 ticket）；REST 走主进程 `hermes:api` 转发。
  **没有通用的 `host.rpc` 转发**。宿主对偶 = `pi_gateway_call`（WS）+ `pi_peer_call`（HTTP 面）。

**群聊成员 / 跨网关群聊**：
- 成员引用 = `(connectionId, targetProfile)`；房间内 key：本地 = 裸 profile 名，
  远程 = `<connectionId>::<name>`（`group-membership.ts:52-58`）；成员描述符随房间记录落盘
  （:409-475）。宿主房间成员已带 `target.{peer_id, installation_id}`（pi_groups store）。
- 建群候选 = **全量并集名册**（活动网关 `profiles.list` × Desktop `host.agents()` 合并，
  `data.ts:955-966/1041+`），过滤 `seatableGroupBots`（`canonical-group-capabilities.ts:339-359`）：
  非当前连接的行只要 `peerReachable`（:197-207）就能选；当前连接的行必须在权威网关
  `groups.capabilities.seatable_profiles` 里。
- 运行期：Desktop 只把 `groups.send` 发给**房主网关**（`canonical-group-workspace.tsx:515`），
  远程成员由**网关↔网关**跑回合；Desktop 只做 bootstrap：对成员自己的网关
  `groups.peer.invite` 拿 grant → 回 home `groups.peer.register` 绑定
  （`canonical-group-peers.ts:170-229`；grant 24h / horizon 30 天）。
- 硬门槛：房主须 `driver===true && persistent_process===true && methods 含 groups.peer.register`
  （`canonical-group-capabilities.ts:253-257`）；每个远程成员机器要过 `room_link` 自证
  （协议 v2、`link_modes` 含 `direct`、`persistent_process===true`、**text-only**、
  target_profile 匹配、installation_id/catalog 一致，`canonical-group-peers.ts:37-73`）。
  成员数 2–6；离线机器的成员不能增删（`group-chat-view-members.tsx:109-120`）。
- **宿主现状**：`pi_peer.rs:2243+` 的 `groups.capabilities` 自报
  `driver:false, persistent_process:false` —— 按上面的判据，mirach 机器**当不了被 pin 的
  远程成员、也不满足当房主**（mirach↔mirach 自洽靠自家 canonical-group-driver + `pi_peer_runs.rs`）。
  这是"群聊加远程 bot"要补的第一处。

**安装器（用户已选：真移植 MSIX）**：
- hermes 桌面端 Windows 目标**只有 MSIX**：`electron-builder.config.cjs:238` `target: ['msix']`
  （store/out-of-store 两套 identity，`msixAppIdWithOrg` / `OUT_OF_STORE_PUBLISHER`，
  `setBuildNumber:false`），更新走 `.appinstaller` 源（`update-feed.cjs`）。宿主现在是
  Tauri NSIS 向导（`bundle.targets:['nsis']`）——**"还是原生的安装窗口"即此**。
- 另有 `apps/bootstrap-installer`（Tauri 应用 `Hermes Setup`，`com.nousresearch.hermes.setup`，
  welcome/progress/success/failure 四屏、`decorations:true` 880×620），装**本机引擎**：
  解析下载 `install.ps1/install.sh`，跑 stage JSON 协议（`bootstrap-runner.ts:688-727,953-980`）；
  桌面端把它当更新器调用（`hermes-setup.exe --update`，`main.ts:4322-4326`）。
  首启另有主窗口内浮层二选一（连接已有 / 本机安装，`desktop-install-overlay.tsx:444-504`）。
- 移植 MSIX 需要的现实条件：受信任的代码签名证书（商店外 MSIX 必须签名，否则用户要手动信任
  自签证书）+ Windows SDK 的 `makeappx/signtool` + 一份 `AppxManifest.xml` + `.appinstaller`
  更新源。**开工前先确认证书来源**（没有证书时只能自签并写明"需手动信任"）。

## 2026-11-30 v0.1.13：统计条/网关页/对话渲染按上游真源对齐（当前有效）

用户四连：「统计条组件直接拿 dsh 的啊…上下文的环都大的出去了，这一条的位置也没在中间」
+「hermes 的设置网关页也不一样，我们比它多了很多的东西，也没做岛屿卡片的样式」
+「设置页的好多内容的按钮都没在右边，而且图标有的放在了按钮的文字上面」
+「对话流程用的 zcode 的，现在也不对了，对话显示全是乱的，思考内容也不显示了，
对齐显示流程，状态管理，完整的全链对齐」。

### 参考源更新（先做，再做实现）

- **DSH 上游 master@841f76d（2026-11-28）**：`G:\dsh-master\packages\client\**`
  （用 GitHub tree API + jsDelivr CDN 下载；`git fetch`/codeload 在本机被 reset，
  **别再走 git 协议**）。安装版 `G:\dsh\resources\app.asar` 里也带未压缩源码
  （`node_modules/@deepseek-ai/dsh-client-ui-*/src`），可作交叉核对。
- **hermes**：`D:\hermes-agent-main` **本来就是上游 main 最新**（抽样 40 个 .tsx
  与 jsDelivr 的 main 逐字节相同），不需要换。
- **ZCode**：本地 `G:\ZCode-main` 是 v3.18.2（11-12），已更新为
  **v4.0.0**（tag v4.0.0，2026-11-2x）→ `G:\ZCode-v4.0.0\packages\{ui,desktop,web}\src`
  （3899 个文件；jsDelivr 对个别文件名 403 → 用 GitHub contents API 补）。
  对话渲染的真源是 `packages/ui/src/v4/`（ConversationTurnGroup /
  conversationAssistantWorkItems / conversationTurnRenderUnits / ToolCallBlocks/ToolSummaryRow）。

### 统计条 = DSH `conversation.composer.dock` 逐字（ComposerStatsLine 重写）

- **结构**：一行三组 = 仪表药丸（轮/步 + tok/s → 时间弹层）｜数据库药丸
  （总数 tok + 缓存命中 → token 弹层）｜上下文环 + 百分比（→ 占用面板）。
  上下文环**在统计行里**（DSH master `InputBar` 的 `.dock` 同时渲染
  `renderSlot('conversation.composer.dock')` 与 `<ContextMeter/>`）——不是输入框
  动作组。此前放在动作组再挪进来都算对了一半，2026-11-30 按上游定稿。
- **尺寸（全部绝对 px，不写 rem 工具类）**：行 `justify-center; gap:12px;
  padding-top:4px; min-height:22px`；药丸 `font 12px/20px`、`gap:6px`、
  `padding:1px 8px`、`border-radius:8px`（DSH `--dsw-radius-sm`）、图标 14px、
  透明底 + `--text-3`，hover/展开 `--hover-wash` + `--text-2`。
  **宿主的 rem 基数 15px**：`gap-3/px-2/rounded-lg/gap-1.5` 会变成 11.25/7.5/
  7.5/5.625px——统计条里一律 `gap-[12px]`/`px-[8px]`/`rounded-[8px]`/
  `gap-[6px]`/`pt-[4px]`，实测 DOM 必须正好是 12/8/8/6/4。
- **文案/格式（DSH token-format 等价）**：轮步=`{turns} 轮 {steps} 步`
  （**中间没有分隔点**，步数后才有 `·` + tok/s）；token=`12.2K / 517K / 1.2M`
  （**大写 K/M，≥100 取整、<100 一位小数**）；缓存命中按 DSH
  `formatCacheHitPercent`（**部分命中绝不四舍五入成 100**，99.9/99.99…）；
  时长=`45.2秒 / 2分42秒`；tok/s ≥10 取整、<10 一位小数。
- **弹层**：皮肤按 `stat-dialog.module.css`（16px 内距 / 12px 文字 / 标题带
  右侧读数 / 标题下 0.5px 线 / dl 两列 76px + 右对齐）。会话统计行 =
  模型用时 / 工具调用用时 / 首 token 平均（TTFT）/ 输出速度（TPS），0 值行
  不显示、没有一行时药丸退化成静态读数（DSH PlainPill）；Token 行 = 缓存命中 /
  未缓存输入 / 缓存读取 / 缓存写入（非 0 才显示）/ 输出。**不再有「生成中…」、
  口径脚注、会话跨度、成本、推理**（那些是宿主自造，DSH 没有）。
- **上下文面板**：DSH 的 `上下文已用 {X}%` + `~已用 / 窗口` + 占用条；
  宿主没有 `contextBreakdown` 的启发式三段数据，按 DSH 的"breakdown 缺席"
  分支只画单色总条，不编造系统/工具/消息分布。窗口未知（models.json 缺
  contextWindow）时药丸显示「窗口未知」，面板里保留唯一的设置入口
  （`modelCatalogStore.setContextWindow`）——这是宿主必需的偏差。
- **Rust `pi_session_stats`（`fold_stats_projection`）口径修正**：
  · `totalTokens` = `input + cached + cacheWrite + output`（旧值漏了缓存两桶，
    这就是"显示的内容不一样"的根因；与 DSH billedInput+output、pi
    `total_tokens` 同式）；
  · 新增 `llmMs`（逐步：步骤起点→末帧求和；步骤起点 = 首步
    operation_started / 后续步上一条 tool_result）与 `toolMs`（步骤结束→
    tool_result 落盘，逐结果相加，与 DSH `toolMs` 同口径）；
  · `ttftMs` 改为**首帧 − 步骤起点**（旧实现用 assistant 条目时间戳 = 末帧，
    实际是整步时长，冒充 TTFT）。
- **位置**：composer 与统计条在 thread 里包成
  `[data-slot='aui_composer-stats-group']`（组内无 gap，统计条自带 4px 上距）；
  `panes.css` 的 `.aui-thread-viewport-footer:has([data-slot='composer-stats-line'])`
  把底部间距收成 4px（DSH `.root:has([data-composer-stats])` 同规则）。
  实机测量：card→stats 0 + 统计条 4px 内距、footer 底 4px、药丸高 22px。

### 设置页

- **核心连接 = 只有 hermes 原版 + 岛屿卡片**（用户实拍对比"我们比它多很多"）：
  `src/app/settings/gateway-settings.tsx` 现在只渲染
  `PortedGatewaySettings embedded`（一张 `.set-section` 岛卡）+ 连接注册表
  （另一张）。宿主专属的「AG-UI 端点」「启动与连接」「引擎网络」**迁到新页
  「基础设置 → 引擎」**（`src/app/settings/engine-settings.tsx` +
  settings-overlay 的 `activeSection === 'engine'` 分支；引擎网络那段与安全页
  共享 settings 文档状态，留在 overlay 里接）。导航新增 `engine`（ServerCog）。
- **岛屿卡片**：镜像页 `SettingsContent flow` 不再自带 `px-5 pb-6`（宿主
  `.set-section` 卡已有 16px 内距，两份叠加会变 36px 的"卡里缩一圈"）。
- **按钮右对齐**：`.set-actions` 默认 `justify-content:flex-end` + `flex-wrap`；
  带 `> .set-sub-title` 的标题行 `space-between`（标题左、按钮右）；
  `.set-row > .set-actions` / `.set-acct-field-control` 加 `margin-left:auto`
  （换行后也贴右缘——"打开目录/更改/恢复默认"原来掉在左缘就是这个）。
- **图标不再压文字**：`.set-btn` 改 `inline-flex; align-items:center; gap:6px`
  （preflight 把 svg 设 block，非 flex 按钮里图标会换行到文字上面）。
  另补 `.set-btn--ghost` / `.set-btn--primary`（persona 在用的双横线写法此前
  没有 CSS 定义，样式被静默丢弃）。

### 对话渲染（ZCode v4.0.0 全链对齐的第一批结构修正）

- **非空正文并进当前组，不打断折叠头**（2026-11-30 用户定稿，最终口径）：
  用户："zcode 是一个折叠头，里面是思考、查阅、等工具，现在会被输出消息
  打断；子智能体等出现的时候，可以被打断，这个 zcode 就是。" → 模型在两次
  工具之间输出的说明文字属于**同一段过程**，随过程一起折叠；**子代理/委托
  工具、未归类工具（submit_plan/MCP/工具目录查询…）、图片/文件部件仍是边界**
  （可以打断）。空文本/空思考剔除且不断组。`buildWorkSummaryItems` 的 text
  分支 = `current ? push : inline`——不要再改回"text 是边界"（那会产生多个
  「已执行 N」头，正是用户报的"被打断"）。
- **摘要组 <2 行摊平**（`work-parts.aui.tsx::WorkItems`）：ZCode
  `ConversationAssistantWorkContent` 只在 `group.items.length >= 2` 时建
  `ConsecutiveSummaryGroup`；单行直接渲染（单个思考行不被统计头藏掉）。
  ≥2 行的组仍默认收起（ZCode `useState(false)` 同判据），运行中组头滚动当前项。
  实机（2026-11-30）：一整轮工作段里只剩 **一个**「已执行 18 命令」组头，
  展开按序是 思考/正文/工具…（此前是「已执行 4/2/2/…」多个头被正文切开）。
- 实机（CDP）：展开末轮后 `reasoningRows=1→2`、组内思考行可见、8 个
  「已执行 N 命令」组与正文行按原顺序交错；未展开时只有「已工作 4 分 36 秒」。
- **未做的全链**：ZCode v4 的 protocol-rows（`ConversationRow`/turn render
  units）是另一套数据层，宿主仍是 assistant-ui parts + XState 对账；
  这次只对齐可观察的显示规则（正文边界/单组摊平/默认开合）。后续要"状态管理"
  也逐字对齐需要迁移 row 模型，单独立项。

### 追加：设置页间距/输入框几何（2026-11-30 二轮，用户问"卡片的上下间距/
输入框文字的上下间距对吗"）

实机（CDP）量的值与参照对照：

| 项 | 改前 | 改后 | 参照 |
|---|---|---|---|
| 版本与更新 英雄区→首卡 | 40px（= pb8 + mb16 + gap16） | **24px**（pb8 + gap16） | hermes `pt-6 pb-2` + `mt-4` = 24 |
| 卡片→卡片（同节内） | 16px（`.set-section` 的 gap） | 16px | hermes 网格 `gap-3` = 12（宿主节间距更大一点） |
| **兄弟节卡片间距** | **0px（贴死）** | **16px** | `.set-scroll` 补 `gap: var(--settings-section-gap)`（2026-11-30 用户："设置页右边的卡片上下没有间距"——单节页面被节内 gap 掩盖，核心连接/引擎这类两卡页面直接贴住） |
| 标题（未共卡）→上一卡 | 24px（gap16 + mt8） | 24px | hermes SectionHeading `pt-2` + 上一块 `mt-4` |
| 共卡标题（岛屿头）→卡 | 0（同卡） | 0 | 宿主岛屿样式 |
| 卡内行上下 padding | 12px | 12px | hermes `ListRow py-3` |
| 标题→说明 | 2px | **4px** | hermes `mt-1` |
| `.set-field` 标签垂直位置 | 对齐"输入框+说明"整列中线（有说明时低 ~16px） | **标签 line-height:30px 与输入框文字同线** | —（宿主 bug） |
| `.set-input/.set-select` | 28px / padding 0 8px / 12px·18px | **30px / 0 10px / 12px·16px** | hermes `controlVariants` default（30px、12/16、左右 10px） |

- 已知残留差异（未改，等用户定）：移植 hermes 页的输入框圆角 2.5px、宿主
  输入框 8px（`--radius-control`）；「外观」字体选择框是 hermes `h-9 text-sm`
  拷贝，在 15px 根下 = 34px/13.125px（hermes 本尊 36px/14px，比例一致）。

## 2026-11-30（三）会话传输/状态层：单连接多路流 + 断档重水合 + 权威整段（当前有效）

用户："全做，zcode 是整个显示，我这老是断开。" 根因与修复（照 ZCode
`conversationProjectionStore` 的三条纪律：snapshot 整体替换、delta 只在序号
衔接时应用、断档不猜不补偿）：

- **根因 1（断开）**：前端每会话一条 EventSource（焦点 + 全部后台 streaming，
  上限 ACTOR_CAP=12）。Chromium 同源 HTTP/1.1 只开 **6 条连接**，第 7 条起
  永远 CONNECTING——"后台会话老是断开/不更新"。
- **根因 2（静默丢事件）**：`reduceAguiEvent` 无条件 `lastEventId = id`，
  SSE 缓冲淘汰/半开连接造成的跳号永远不可见（对话"少字/少段"）；per-thread
  缓冲 cap 2000 对长 run 太小。
- **根因 3（思考合并/行无身份）**：pi 的 `message_id`（durable entry id）在
  映射器里被丢弃；ThinkingStart/End 未映射，多段思考并进一个 part。
- **修复**：
  1. 引擎新增 **`GET /ag-ui/stream/all`**（多路流）：全局日志
     `GLOBAL_BUFFER_CAP=20000`，帧 = `{thread, seq, event}`，SSE id = 全局
     序号；per-thread 缓冲 `BUFFER_CAP` 2000→8000。旧 `/ag-ui/stream` 保留
     兼容（测试仍覆盖）。
  2. 前端 **单条 EventSource**（模块级 `muxState`）：按 thread 分发给对应
     actor；不再 per-session 开/关流（单个 actor 驱逐/删除也不关流）。
     `closeMuxStream()` 只用于手动重连。
  3. **断档纪律**：`seq > lastEventId + 1`（且 lastEventId>0）→ 丢弃该帧 +
     `resyncThread(key)`：`pi_stream_cursor(thread)` 取水位 →
     `hydrateTranscriptTail` → `SEEK` 到水位。**不要再写无条件推进游标**。
  4. **事件身份**（`map_agent_event`）：`MessageStart → MESSAGE_START
     {role, entryId, text}`；Text/ThinkingDelta 带 `entryId + contentIndex`；
     `ThinkingStart/End → THINKING_TEXT_MESSAGE_START/END`；`ToolCallStart/
     End` 带 `toolCallId/toolName/args`；`MessageEnd → TEXT_MESSAGE_END
     {entryId}`。
  5. **`RUN_CONTENT` 权威整段**（`AgentEnd` 时随 RUN_FINISHED 之前下发）：
     本 run 全部 assistant 消息（含每次工具迭代）一次给全；前端
     `turn-actor` 的 `RUN_CONTENT` 分支按 `toolCallId` 并回工具结果/计时后
     **整段重建当前 run 段**——delta 丢了也在 run 收尾校准（ZCode
     `row.upserted` 整行覆盖）。**不得改成按单条 MessageEnd 替换**（一个
     run 有多条 assistant 消息，单条替换会抹掉前几步的文本/工具调用）。
- **实机验证（2026-11-30）**：新会话流式回复中途 CDP 离线 4s 再恢复 →
  最终显示文本与 session JSONL 的 assistant 文本逐字一致（287 字）；
  整页 reload 后 2 turns 完整重新水合（含结尾总结句）。
- **乐观 overlay 已分离（2026-11-30 三）：`TurnContext.optimistic`** = ZCode
  `optimisticCommands` 的对偶：USER_SUBMIT 只写 overlay（`messages` 尾部
  显示），**不写 durable**；HYDRATE 是**整段替换**（规则 1），只有
  `id === currentRunId` 的在途 run 段按 run 身份保留，其余 incoming 之外的
  行一律丢弃（旧 createdAt 插位 / 文本+5min 窗口对账已删除）。overlay 靠
  权威 user 行同文本命中消解；显示排位按 createdAt（快照无时间戳 = 追加）。
  回归测试 `turn-actor.test.ts` 的「乐观 overlay」两条锁住语义。
- **仍未做**：rows/turn-units 仍是 assistant-ui parts 派生（ZCode v4 的
  protocol-rows 是另一套数据层，迁移单独立项）。

### 追加（2026-11-30 四）：确定性乐观消解 + 设置控件圆角统一

- **MESSAGE_START 回执消费**（`turn-actor.ts`）：引擎的
  `MessageStart{role:user, entryId, text}` 现在回填到 overlay 行的
  `confirmedEntryId`；HYDRATE 时**按 id 精确消解**（不再依赖文本+时间窗），
  文本匹配只作为没有回执时的回退。回归测试「MESSAGE_START 回执」一条。
- **设置内容区控件圆角统一**：`.set-content .desktop-input-chrome {
  border-radius: var(--radius-control) }`——移植页输入框（上游 2.5px）与宿主
  输入框（8px）在同一设置窗里不再两种圆角；几何/字号保持上游（30px、12/16）。
- 测试会话（我建的 `2026-11-30T05-29-04…jsonl`）已从用户数据目录删除。

### 追加（2026-11-30 五）：行模型落地（方案A）+ 右键菜单叠层 + 设置卡间距 10

> 上一节「仍未做：rows/turn-units 仍是 assistant-ui parts 派生」**已完成**。

- **行模型 = `src/components/assistant-ui/conversation-rows.ts`**（纯函数）：
  ZCode `ConversationRow` 的宿主投影。三条结构规则照抄：row 自包含 /
  结构变化换整行、文本增长 append / turn 是 row 上的标签。`rowId` 口径 =
  durable identity：实时块行 `<entryId>:<contentIndex>`（pi MessageStart/
  Update 的 message_id + content_index），历史块行 `<messageId>:<partIndex>`。
  **合成 id（`run:`/`rc:`）不冒充 durable**——`rowsToParts` 遇合成 entry
  不产 rowId，视图 key 退回下标。
  - `upsertRow`：同 rowId 整行替换；新行按「entry 首见序 + entry 内
    contentIndex 升序」插入（thinking index 0 后到也插到 text 1 之前）。
  - `replaceTurnRows` / `mergeRuntimeToolFacts`：RUN_CONTENT 整表替换按
    toolCallId 并回工具 result/isError/计时。
  - `splitTurnRows` / `buildTurnUnits`：ZCode `segmentHistoryRows` /
    `segmentFollowingRows` 的投影（最后一条非空正文留在折叠区外）。
    `work-segment.ts::splitWorkParts` **已删除**（work-parts 改消费
    `rowsFromParts + buildTurnUnits`）。
- **turn-actor 行表**（`TurnContext.runRows` + `runEntryIds`）：
  - TEXT/THINKING/TOOL 增量全部走行 upsert；`MESSAGE_START`（assistant）
    记录 entryId 到达序；`RUN_CONTENT` 按**同一 entryId** 重建行
    （`<entryId>:<contentIndex>`），视图 key 不因整段替换漂移；行表投影回
    `messages` 尾段（单 text 行仍保持字符串形状，旧测试/契约不变）。
  - 无身份旧事件（测试/旧引擎）走与旧实现等价的启发式（当前答案段 =
    最后一个工具行之后），并**不产 rowId**。
  - `TOOL_CALL_START` 先落工具行（entryId+contentIndex），CUSTOM
    tool_execution start 只补 args/计时（同 toolCallId 不重复）。
- **视图消费**（`elements/work-parts.aui.tsx`）：部件 → `rowsFromParts`
  （保序 1:1，reasoning→thinking）→ `buildTurnUnits` 取切分；分组/预览 key
  全部改用 `rowId`（`work-summary.ts::summaryPartKey`、`previewKeyFor`、
  `PartLeafAt`）。`pi-hydrate` 给历史部件补 `<messageId>:<partIndex>`，
  `convertTurnMessage` 透传 rowId（text/reasoning/tool-call 三型）。
- **实机（2026-11-30）**：整页 reload 后 70 条历史消息正常渲染（work
  segment / reasoning / tool-summary 槽位齐全）；新消息真实 run 返回
  「收到」、统计条正常、无错误卡（模型回复已落在当前会话里）。
- **测试**：`conversation-rows.test.ts`（23 条）+ turn-actor 新增「行身份」
  4 条（乱序块落位 / TOOL_CALL_START 身份 / RUN_CONTENT entryId 对齐 +
  工具结果保留 / 旧事件不产 rowId）+ pi-hydrate 2 条（rowId 补全与透传）。

### 追加（2026-11-30 六）：右键菜单叠层修复（机器人页实报）

- **症状**（用户："机器人页的右键，和悬停人名的右键弹窗会重合"）：
  机器人行菜单开着时在菜单上再右键 → 全局应用菜单（新建会话/命令面板/
  隐藏左侧栏…）**叠在行菜单上**，两个 `role=menu` 同时在场且交叠（CDP
  实拍两菜单矩形相交）。根因 = 菜单内容 portal 到 body，不在行根内，
  `resolveContextMenuScope` 判成 `app`。
- **修复**：`context-menu-scope.ts` 新增第四种 scope `layer` +
  `CONTEXT_MENU_LAYER_SELECTOR = '[role="menu"], [data-menu-portal],
  [data-radix-popper-content-wrapper]'`：右键落在已打开的菜单/弹层里 →
  `preventDefault` 后**什么都不做**（不叠应用菜单，也不放行 WebView2 原生
  菜单）。优先级 editable > layer > owned > app。main.tsx capture 监听加
  `layer` 分支。回归测试 3 条（layer / layer>owned / editable>layer）。
- 实机验证：行菜单上再右键 → 只剩行菜单；应用菜单上再右键 → 不叠不跳；
  面板背景/聊天区右键 → 应用菜单照常。
- **设置页卡片上下间距 = 10px**（用户："间距太大了，10就行"）：只改
  `.set-scroll` 的 `gap`（10px）；`.set-section` 内部 gap 仍是
  `--settings-section-gap`（16px，岛卡标题与正文拼卡依赖它）。实机
  `.set-scroll` computed gap = 10px、相邻节矩形间距 = 10。

### 追加（2026-11-30 七）：在途快照修复（item 3）+ 外观页 Combobox 高度

- **断档 mid-run 自愈（引擎在途快照）**：此前断档重水合只能等 RUN_CONTENT
  （run 收尾）才补齐在途那条 assistant 消息——文件里没有流式中的消息。
  现在：
  - 引擎（`agui.rs`）：POST 的事件循环在每条 `MessageUpdate` 上把
    `{runId, entryId, message: assistant_json(partial)}` 存进
    `AguiState.partials`（thread → 快照，最新一份）；`AgentEnd` 与起跑
    失败分支清除。**不碰会话锁**（快照来自事件流，不是读 live session）。
  - IPC：新命令 `pi_stream_partial(thread?)` → `{runId, entryId, message}`
    或 `null`（无在跑消息）。
  - 前端：`resyncThread`（断档重水合）在文件水合 + SEEK 之后取快照，
    `RUN_PARTIAL {entryId, blocks}` 进轮次机——`applyRunPartial` 用
    `assistantBlocksToRows` 按 entryId 重建该条消息的行（其余 entry 的
    行保留、工具结果按 toolCallId 并回），**断档期间丢的增量立即补齐**。
    run 外到达（快照过期/竞态）= 丢弃 + console.warn。
    `conversation-rows.ts::replaceEntryRows` 是单 entry 的整表替换。
  - 实机（2026-11-30）：测试会话发「数到 30」——流式期间
    `pi_stream_partial` 返回 `{entryId, message.content}`（textLen 99），
    run 收尾后返回 `null`（AgentEnd 清除）；测试会话文件已删除。
  - 已知边界：**整页 reload 期间的在途消息**仍等 RUN_CONTENT 出现
    （新 actor 的 `currentRunId === null`，RUN_PARTIAL 不猜测 run 身份）。
- **外观页字体 Combobox 高度**（`app/settings/combobox-input.tsx`）：共享
  `Input` 默认 `h-9`（宿主根字体 15px 下 = 34px），与 `.set-input` 30px
  同排高出一截；输入框加 `h-[30px]`（twMerge 覆盖 h-9）。实机量：聊天字体
  / 终端字体输入框 = 30px。
- 门禁：`npm test` **1224 过（103 文件）** / `cargo test` **756 过 / 1
  ignored** / 改动文件 tsc 0 新增错误。

### 追加（2026-11-30 八）：状态管理审计 + accepted-input 宽限自愈 + 端到端核验

- **ZCode 状态管理层对照审计**（用户问"状态管理抄完了吗"）——核心三条规则 +
  行模型 + overlay + 多会话 actor 注册表**已抄完并实机验证**：
  snapshot 整段替换（HYDRATE）/ delta 仅衔接时应用（mux seq 连续性 +
  游标去重）/ 断档不猜（丢弃帧 + resyncThread 携水位重水合）/ 行模型
  （conversation-rows + RUN_CONTENT 整表替换 + RUN_PARTIAL 在途快照）/
  optimistic overlay（optimisticCommands 对偶）/ actor 注册表（ACTOR_CAP=12、
  后台流、busy 不驱逐）。
  **未抄的 ZCode 运维边角**（宿主已有部分对偶，其余 n/a）：
  - per-session `status` 机（connecting/live/error/closed + retry()）+
    lastError —— 宿主由 session-work store（actorStreaming/laneBusy/停浪探针）
    + boot 启动页承担大部分；**没有**独立的会话级 status 条（分栏失败重连
    静默，已有注释在案）。
  - **accepted-input 宽限自愈（本次补齐）**：见下。
  - recovery flight 的有界退避与起因分类（宿主 resyncThread 已有同键去重；
    退避分类未抄）；runtime 换代重试 [250,1000,3000] —— 宿主 in-process
    引擎无换代，不适用。
  - snapshot 的 plan 目录 / turn navigator 失效代际 —— 宿主无对应功能。
  - ConversationRowPool（行对象池）—— 宿主 stabilizeMessages 引用复用，
    语义等价。
- **accepted-input 宽限自愈**（`runtime.tsx::armAcceptedInputGrace`，ZCode
  `ACCEPTED_INPUT_PROJECTION_GRACE_MS = 2000` 对偶）：POST 受理后 2s 内
  无任何权威反馈（currentRunId 未变、游标未推进、session-work lastEventAt
  未刷新）→ 携水位重订阅（resyncThread）；到 8s 仍无反馈且**没有其他会话
  在跑** → 可见错误条「消息已发送，但引擎没有开始运行（连接可能半开）——
  可重试」（别的会话在跑 = 排队等待，只 console.warn，不误报）。
- **端到端核验（2026-11-30 实机）**：
  - **图片理解 ✅**：新会话直接 POST `/ag-ui` 带截图（base64 PNG，212KB）→
    回复准确描述 Mirach 界面（"三栏布局：左侧导航…中间机器人列表…右侧
    WORK SPACE"）。注意：直接 POST 不经过 UI 时 mux 事件无处可投（该会话
    actor 未建）——UI 路径的图片发送（composer 附件）未单独实测。
  - **压缩真触发 ✅**：用户会话 JSONL 里 compaction 记录 217 处
    （模型/引擎侧真实触发，横幅与 stats 面已接线）。
  - **用量成本真数字 ⚠️**：会话 usage 的 `cost.total` 全为 0 —— **provider
    （BBT 代理）不回传成本**，不是宿主丢字段；token 数字真实（407,916 input）。
    成本页显示 0 是"如实"，不做假数。
  - **自动命名**：入口 `maybeAutoNameSession`（POST 成功后、`titling.auto_title`
    门控）+ 会话重命名 IPC 已接线；LLM 命名段未单独立项实测（需 UI 路径
    新会话首条消息）。
  - 测试会话（01a22c2f…、01a22bda…）已从用户数据目录删除。

### 追加（2026-11-30 九）：状态面板移到输入框上方 + 文件/@ 引用主题色

- **状态面板位置（用户："新版本的状态面板也更新了，对话右上角的，现在在输入框
  上面，整个移过来"）**：`ConversationStatusPanel` 不再挂在
  `assistant-thread-pane` 的会话容器右上角浮层，改为挂在
  `thread.aui.tsx` 的 composer 栈内（`QueuedMessagesPanel` 之后、
  composer+统计条组之前；`data-slot="aui_status-panel-row"`），
  普通文档流、右对齐到内容列右缘——mini 胶囊/panel 卡片都在输入框上方，
  展开即向上占位。
  - 面板 wrapper 从 `absolute top-0 right-4 z-20 pt-4` 改成
    `relative z-20 flex w-full justify-end`。
  - `resolveStatusPanelShift` 的浮层让位停用（thread.aui 里 `statusPanelShift`
    恒 `{offset:false, topClearance:'none'}`，顶部 `pt-14` 余隙类删除）：
    正文列不再左移、首屏不再留胶囊余隙。`statusPanelStore` 保留显示策略与
    mounted（列头隐藏按钮 / composer 徽标展开请求继续消费）。
  - `assistant-thread-pane.tsx` 的挂载已移除（主窗与会话分栏都由 Thread 内部
    渲染，不再重复）。
- **对话里的可点击文件 = 主题色（2026-11-30 用户："可以点击打开的用主题色区分，
  可点击态"）**：
  - 工具行文件 chip（`tool-renderers.aui.tsx` 的 `aui_file_chip`，read/edit/
    write 三型）→ `text-(--brand)` + hover 下划线；
  - 回合文件清单行（`aui_turn-file-summary-row` 的路径）→ `text-(--brand)`；
  - 折叠 change 摘要的文件名（`CollapsedChangeLabel`，仅 `onOpen` 可点击时）
    → `text-(--brand)`；非可点击保持 `text-foreground`。
- **@ 引用同口径**：消息里的 directive chip（`aui-directive-chip`，`@name`
  提及）在 `ui-primitives.css` 统一 `color: var(--brand)`。
- **状态管理（本轮）**：面板从浮层改流式后，让位状态机（offset/topClearance）
  不再参与布局；accepted-input 宽限自愈已在上一节。**仍缺**：会话级
  status 机（connecting/live/error/closed + retry 按钮面）与自动命名的
  **LLM 总结段**（现只有规则段 deriveTitle；LLM 段需要一次性 provider 调用
  面，单独立项）。
- 门禁：`npm test` 1224 过（103 文件）/ 改动文件 tsc 0 新增错误。

### 追加（2026-11-30 十）：状态面板按 ZCode 4.0 重新移植 = 输入框上方胶囊行

- **真源**：公共 `zai-org/ZCode` main 停在 2026-11-23（a4b4445）**不含此新版**；
  实际新版 = 本机 **ZCode 4.0 桌面版**（`D:\zcode\resources\app.asar` 解包后的
  `out/renderer/assets/styles-*.js`）。新版的 `ConversationStatusPanel` 已整体
  重写为 **composer 状态胶囊行**，不是旧的右上角浮层：
  - 行：`data-testid="composer-status-row"`，`flex items-center justify-center
    gap-2 pb-4 empty:hidden`，位于 **composer 上方**（`@container ... px-3`）；
  - 胶囊（`data-status-capsule`）：`h-8` 全圆角、`border-[0.5px]`、输入面
    背景 + backdrop-blur、`pl-2 pr-2.5 text-ui-base`；结构 = 图标 + 标签
    （`data-capsule-label`，溢出 mask）+ 次要读数（`data-status-capsule-secondary`）；
  - 点击 → `side=top align=center` 的 **popover**（w-80、限高滚动、rounded-xl
    p-2）；胶囊 id = goal / todo / git / activity；行溢出时 todo/git/activity
    收成纯图标（ResizeObserver）。
- **宿主实现（2026-11-30）**：`conversation-status-panel.tsx` 的 `Impl` 渲染体
  整体替换为胶囊行（`StatusCapsule` 组件 + 四个胶囊），数据仍走既有
  `buildStatusPanelModel`（goal/sessionPlans/plan/jobs/agents/workflows/git），
  popover 内容复用既有分区组件（Git/Goal/SessionPlans/Plan/Terminal/Workflow/
  Agent）。旧的 auto/panel/mini 显示策略菜单、浮层 shell、让位机全部退役；
  `statusPanelStore` 只保留 `hidden`（列头开关）与 mounted。
  - 实机：胶囊行在输入框上方（git 胶囊 y=878 / 输入框 y=938），「37 个文件
    +2941 −1179」点开 popover 正常。
  - **与新版仍有差距（下一步）**：新版 git 胶囊 popover = 改动文件列表
    （每行可点开预览 + 「查看所有更改」）；活动胶囊 popover = 运行中
    bash/工作流/子代理行（停止按钮 + 计时 + 已结束结果行）。宿主当前复用
    既有分区组件，内容等价但结构未逐项对齐。
- 门禁：npm test 1224 过 / 改动文件 tsc 0 新增错误。

### 追加（2026-11-30 十一）：状态胶囊行对齐新版 + rpi 侧缺概念已提 issue

- **git 胶囊 popover 对齐新版**（`GitCapsuleContent`）：打开时经
  `desktopGit().review.list(cwd,'uncommitted',null)`（`fs_git_review_list`）
  拉改动文件列表——每行 = 文件名 + `+A −R`，点击走 `openFilePreview`
  打开代码查看器；底部「查看所有更改」（`data-testid="status-git-view-all"`）
  开审查面板。实机：胶囊「37 个文件 +3067 −1179」→ popover 列表
  （AGENTS.md +407 −13 / agui.rs +393 −59 …）。
- **rpi 侧缺的概念 → issue #489**（按仓库规矩"先 issue 后 PR"）：
  `bigfish1913/pi-rust#489` = session 级 **workflow-run registry**
  （runId/status/actors/取消面，ZCode 有 `snapshot.workflowRuns`，rpi 只能
  从 plan/dispatch 工具调用猜）+ **task change summary**
  （本会话/本任务改动文件摘要 `{files,additions,deletions}`，ZCode CLI 投影，
  rpi 无此概念、宿主只能 `git diff --numstat HEAD` 看整个工作区）。
  PR（rpi 实现两个查询面 + 测试）是该 issue 的下一步。

### 追加（2026-11-30 十二）：胶囊溢出收图标 + 活动 popover 直接展开

- 胶囊行溢出（新版 hiddenLabels 语义）：`composer-status-row` 上 ResizeObserver
  量 `scrollWidth > clientWidth` → `data-compact`，todo/git/activity 胶囊自动收成
  **纯图标**（标签 `invisible absolute w-max` 保留读数），goal 不收（主标识）。
- 活动胶囊 popover：终端/工作流/智能体三分区改为**直接展开**（`open` 恒 true，
  收起头不再挡行），与新版 popover 直接列运行行的结构一致。
- rpi 侧 #489 的 **PR 仍未提**（issue 已提；引擎侧实现属于独立一轮：
  会话级 workflow-run registry + task change summary 查询面 + 测试）。

### 交接（2026-11-30 十三）：rpi #489（引擎侧）留给下一轮

- **已完成（本机宿主侧，全部实机验证）**：ZCode 4.0 状态胶囊行（goal/todo/git/
  activity + popover、git 改动文件列表、溢出收图标、活动分区直展）。
- **待做（引擎侧，独立一轮）**：按 https://github.com/bigfish1913/pi-rust/issues/489
  在 rpi 实现两个 session 级查询面——
  1. `workflow_runs`（runId/status/startedAt/endedAt/actors/cancellable + 取消面；
     现宿主只能从 plan/dispatch 工具调用猜）；
  2. `task_change_summary`（本任务/本会话改动 `{files,additions,deletions}` +
     逐文件 `{path,added,removed,status}`；现宿主只能 `git diff --numstat HEAD`
     看整工作区）。
  路径建议：汇总面放 `crates/rpi-cli/src/agent_session.rs`（session 持工具结果），
  diff 计数复用 `rpi-tools::edit_diff::generate_diff_string`；查询面按 #489 的
  JSON 形状导出，补单测；PR 走 GitHub API（与 #409/#414 同流程，凭据在
  Windows Credential Manager，`E:\Temp\gh-auth-run.ps1` 可读；**不回显 token**）。
- 宿主接入点（PR 合入后）：`pi_session.rs` 加读面 → `conversation-status-panel
  -model.ts` 的 git 胶囊改用 task summary（本任务改动）并保留 worktree 作为
  回退；活动胶囊的 workflow 行改用 registry。

### 追加（2026-11-30 十四）：rpi 侧 task change summary 已实现并提 PR

- **引擎改动**（`G:\pi-rust-main`，本地已落）：新模块
  `crates/rpi-agent/src/task_changes.rs` + `lib.rs` 导出——
  `task_change_summary(&[AgentMessage]) -> TaskChangeSummary`
  （`{files, additions, deletions, items:[{path,added,removed}]}`）：
  遍历 assistant 的 `Content::ToolCall`（edit/hashline_edit/ast_edit/write/
  multiedit）配对 toolResult，从 `details.diff`（`generate_diff_string` 产物）
  数 `+/-` 行、按路径聚合（首见序、路径归一化）；`diff_skipped` 回退写入
  content 行数、否则如实 0/0；失败结果与非变更工具不计。5 条单测
  （`cargo test -p rpi-agent --lib task_changes` 全过）。
- **PR**：https://github.com/bigfish1913/pi-rust/pull/490（branch
  `feat/task-change-summary`，base main@`06a87fb`，走 GitHub API 发布；
  首轮 CI 因 rustfmt 失败 → 已 rustfmt 重发 commit `ca862a3` 重跑）。
  issue #489 已回帖标注 part A（workflow-run registry）另行 PR。
- 宿主接入（PR 合入后）：`conversation-status-panel-model.ts` 的 git 胶囊改读
  task summary（本任务改动），worktree diff 保留为回退。

### 追加（2026-11-30 十五）：PR #490 CI 全绿 + 胶囊文案对齐

- `bigfish1913/pi-rust#490`（task change summary）**全部检查通过**：Cargo test /
  Cargo check（win+linux）/ tool-program（ubuntu/macos/windows）/ Rust 1.88 /
  Platform startup（5 平台）/ Windows installer / extension compatibility /
  Offline resource regression。首轮唯一失败 = `cargo fmt --check`（rustfmt
  折行差异）→ 本地 rustfmt 重排（commit `ca862a3`）后全绿。
- 状态胶囊文案对齐 ZCode 4.0 zh 目录：todo = 处理中/已完成/待处理（按 plan
  状态）；git = `N 个文件变更`；activity = 活跃中/活跃；goal 状态词
  已完成/验证中/已暂停/未达成。
- **#489 part A（workflow-run registry）仍未实现**：需会话级 registry + 取消面
  （orchestrator 扩展域），另起 PR。宿主接入 task summary 等 #490 合入后做
  （git 弹窗的「本会话文件」预选/标记）。

### 追加（2026-11-30 十六）：#489 part A 的归属查明（orchestrator 闭源）

- `pi-rust/rpi-package` main 里**没有** `packages/rpi-orchestrator/`（公开树
  packages 列表：rpi-acp…rpi-tts，唯独没有 orchestrator）——该扩展以二进制发布，
  工作流 run 记录无法由本仓库 PR 暴露。已把该发现 + 核心侧 registry API 草案
  （WorkflowRunRecord/WorkflowActor/upsert/list/request_cancel，挂 session、
  事件流变更信号）回帖到 #489（issuecomment-7280160494），等维护者决定是否要
  这个原语；**不先提投机 API PR**。
- 因此 part A 的落地路径：核心原语（如维护者同意）→ 扩展侧接入（闭源侧）→
  宿主读面接 `conversation-status-panel-model` 的 activity 胶囊。

### 追加（2026-11-30 十七）：宿主接入 task summary（#489 part B 消费面）

- **读面**：`pi_task_change_summary`（`pi_session.rs::task_change_summary`）——
  引擎当前会话的全部消息（与 `pi_get_messages` 同源、命中同一派生缓存），
  只取 `kind: "assistant"|"tool_result"`（wire 是 **snake_case**：`tool_result`，
  不是 `toolResult`；`user/custom` 跳过不是兜底是投影范围），逐条
  `from_value::<AssistantMessage|ToolResultMessage>` 后跑
  `rpi_agent::task_change_summary`。实机：会话 01a1dda7 → 2 文件 +76 −32。
- **桥**：`task-changes-store.ts`（strict parse + `normalizeTaskPath` +
  `isTaskPath` 后缀匹配——工具路径常是绝对路径，git 列表是仓库相对路径）。
- **消费**：git 胶囊 popover 的改动文件行打「本任务」徽标（ZCode
  `activeTaskChangeSummary` 的宿主对偶）；刷新挂既有 `cwd/isRunning/activeId`
  效应。
- **踩坑（hooks 顺序）**：溢出检测的 `useRef/useState/useEffect` 最初放在
  Impl 的早退之后（`if (!model.hasContent) return null`），`hasContent`
  翻转时 hooks 数量变化 → 整页「Rendered more hooks than during the previous
  render」。**所有 hook 必须在任何 return 之前**——这条在镜像组件上尤其容易犯
  （组件里天然有多个早退闸门）。
- 门禁：宿主 `cargo test` 756 过 / `npm test` 1224 过 / 改动文件 tsc 0 新增错误；
  app 重建后实机验证徽标（runtime.tsx | 本任务 | +216 −105）。

### 追加（2026-11-30 十八）：#489 part A 原语已实现并提 PR #491

- **引擎改动**（`G:\pi-rust-main`，本地已落）：新模块
  `crates/rpi-harness/src/workflow_runs.rs` + `lib.rs` 导出——
  `WorkflowRunRegistry`（`upsert` 整条替换 / `list` 按 (started_at, run_id) 稳定序 /
  `get` / `request_cancel` 仅记意图（幂等，非可取消/终态/未知拒绝）/
  `take_cancel_requests` FIFO 排空 / `forget`）+ 记录形状
  `WorkflowRunRecord{runId,title,status,startedAt,endedAt,resultPreview,actors,cancellable,cancelRequested}`
  （camelCase + deny_unknown_fields）+ `WorkflowActor{sessionId,name,status}`；
  上限 `MAX_RUNS=64`，先淘汰最老**终态**记录、活 run 永不淘汰。5 条单测本地全过
  （`cargo test -p rpi-harness --lib workflow_runs`）。
- **PR**：https://github.com/bigfish1913/pi-rust/pull/491（branch
  `feat/workflow-run-registry`，base main@06a87fb，GitHub API 发布）。
  **刻意没挂进 `AgentHarness`**——PR 里问了维护者 per-session 共享状态该挂哪里
  （harness 字段 vs 扩展 host context），挂点定了再接 orchestrator（闭源侧）。
- issue #489 已回帖（issuecomment-7281207567）。
- 宿主接入（等合入）：activity 胶囊的 workflow 行改用 registry；当前仍是
  plan/dispatch 工具调用派生。

### 追加（2026-11-30 十九）：会话级 status 机其实已在场（审计更正）

盘点「状态管理还剩什么」时发现宿主**已有**与 ZCode `conversationProjectionStore.status`
对偶的完整四相机：`connection-store.ts`（online / reconnecting / connecting /
dropped + attempts）+ 手动 Reconnect（`requestReconnect` → runtime 关掉多路流
重开）+ thread.aui 顶部连接横幅消费同一 store。此前我说"没有独立的会话级
status 条"是**错的**（把 `connectionBridge` 漏算了）。
- 宿主只有**一条多路 SSE**（`/ag-ui/stream/all`），全局连接相位即会话相位；
  ZCode 的 per-session status 是它"多网关连接"模型的产物，本宿主无对偶缺口
  （单会话断档由 `resyncThread` + accepted-input 宽限自愈覆盖，失败
  console.error 可见）。
- 一度起草的 `session-connection-store.ts` 已删除（重复真相，违反单一真相）。

### 追加（2026-11-30 二十）：LLM 标题段 + 一次文件误删与恢复（重要教训）

- **LLM 标题段（hermes title_generator 第二段，本机新功能）**：
  - 引擎读面 `pi_task_change_summary` 之外的 `pi_generate_title`（`src-tauri/
    src/pi_title.rs`）：取首条 user + 首条 assistant 文本 → 复用引擎 provider 链
    （`rpi_cli::provider::resolve` + `rpi_harness::compaction::
    complete_simple_with_retries`，与压缩摘要同源）→ 返回 ≤48 字标题；
    **显式带 api_key（models.json）+ max_tokens 512 + reasoning=Off**——
    实机踩坑：deepseek-v4.1 在 64 token 预算下把整段烧在 thinking 块上
    （stop=Length, blocks=["thinking"] → 空标题）。防串台：显式 sessionId 必须
    等于引擎活动会话，否则 Err。4 条单测（摘录/清洗）。
  - 前端：`session-title-backfill.ts::upgradeSessionTitleWithLlm`（llmAttempted
    每会话一次；只在"仍是规则标题 + 活动会话未切走"时覆盖；失败保留规则标题并
    console 可见）；两个命名路径都触发——`nameFocusedSessionIfUnnamed`（文件首条
    user，覆盖新/历史会话）与 `maybeAutoNameSession`（POST 后，actor 有文本时）。
    旁路不 await（不占提交闸）。
  - 实机：`pi_generate_title` 直调返回「排查仓库构建脚本隐患」「查找仓库未完成
    待办事项」；前端命名链的 gate 诊断日志已加（焦点命名跳过原因可见）。
- **事故与恢复（2026-11-30 23:2x）**：用 node 脚本做「按 index 切片替换」改
  `runtime.tsx` 时，`indexOf('void (async () => {')` 命中了**文件里更早的**
  同名模式 + 注释搜索串未命中 → 切片起点算成 0，**删掉前 ~1350 行**（含整个
  mux/SSE 重写）。Vite 无源码缓存；git 只有 HEAD（不含那批未提交改动）。
  **恢复路径 = ZCode 自身的 Edit 工具产物**：
  `C:\Users\Administrator\.zcode\cli\artifacts\sess_<id>\*.json` 里每次 Edit
  都带 `files[].beforeContent`（完整旧文件）+ `structuredPatch`——取最新一条
  runtime.tsx 的 beforeContent（19:28 版，已含 mux/RUN_PARTIAL/runRows/grace
  助手），补上其后两次编辑（grace 调用 + LLM 段改共享 helper）即恢复。已核对：
  tsc 0 错 / npm test 1224 过 / 实机消息流与回复正常。**教训：改大文件只用
  Edit 工具或带唯一锚点的字符串替换；永远不要用"第一个 indexOf 切片"做整段
  替换。**

### 追加（2026-12-01 一）：按 ZCode/hermes 规范拆分 runtime.tsx（agent-stream.ts）

- **规范依据（实测两家源码行数）**：ZCode/hermes **大组件可以大**（SessionPane
  6964、ConversationComposer 3166、ConversationStatusPanel 2292、hermes
  `app/chat/sidebar/index.tsx` 2075），但**逻辑层必须独立成模块**（ZCode
  `conversationProjectionStore.ts` 1746 / `conversationTurnRenderUnits.ts` 759、
  hermes `hooks/use-background-sync.ts` 1643 / `use-gateway-boot.ts` 1827）。
  对照本仓：`thread.aui.tsx` 2696 < 上游同类、`conversation-status-panel.tsx`
  2293 ≈ 上游 2292（**不动**）；只有 `runtime.tsx` 越界（组件 + 模块级设施混装）。
- **本次拆分**：新建 `assistant-ui/agent-stream.ts`（254 行）——多会话 actor
  注册表（`actorRegistry/getOrCreateActor/dropActor/freshTurnContext`）、单条
  多路 SSE 模块态（`muxState/closeMuxStream`）、accepted-input 宽限自愈
  （`armAcceptedInputGrace`）、断档重水合（`resyncThread`，含 `pi_stream_partial`
  在途快照修复）。全部是**跨渲染生命周期**的模块级事实，搬出后 runtime.tsx
  只留组件编排：**3419 → 3213 行**。
- 验证：改动文件 tsc 0 错 / `npm test` 1224 过 / 应用 reload 正常（无渲染错误）。
- **未拆（有意）**：组合根剩余 ~3200 行（useEffect/回调编排）不再硬切——继续
  切会制造跨模块隐式依赖；若后续要动，按 hermes 的 hooks 目录式拆
  （`use-send-pipeline` / `use-session-restore`），每步单独一轮、tsc+tests+实机收口。

### 追加（2026-12-01 二）：#491 已合并（上游改进后）+ 上游 main 前进

- **PR #491（workflow-run registry 原语）已 merged**（无评论，维护者直接合）；
  **上游在合并时改进了语义**（已把本地树对齐到上游版本，
  `crates/rpi-harness/src/workflow_runs.rs` 9.8KB → 11.5KB）：
  - `upsert` 现在**保留待处理取消意图**：同 run 的活记录更新时
    `cancel_requested` 由「旧记录已请求 ∧ 新记录 cancellable ∧ 非终态」重算；
  - 新记录变**终态或不可取消**时，把该 runId 从 `cancel_queue` 里**撤回**
    （避免对已结束的 run 派发停止）；
  - 新增两条测试：`live_owner_updates_keep_a_cancel_request_deduplicated`、
    `terminal_or_non_cancellable_updates_withdraw_queued_intents`。
    本地全过（7/7：5 原有 + 2 上游）。
- **#490（part B task change summary）仍 open/blocked**，等 review（无评论）。
- **上游 main 已前进**：`06a87fb` → `51a0211`（含 #493 等）；本地树基准仍是
  `301c98c` + 本地补丁层。**下一次引擎同步 = 301c98c → 51a0211 全量对账**
  （按「pi 升级」节的流程：抓树 → robocopy /MIR → 重放 14 文件补丁层 → 冲突逐条
  处理 → cargo check/test），单独立一轮。
- part A 的**挂载点仍未定**（PR 里问过、维护者没答就合了）：下一步可在
  `AgentHarness` 上挂 `Arc<WorkflowRunRegistry>` + 会话查询面，让扩展 host 能拿到
  ——待维护者表态或作为 follow-up PR 提交。

### 追加（2026-12-01 三）：引擎全量对账（6d69712 → 51a0211）——已侦察，待专轮执行

**本轮只做了侦察与准备（不动树）**，因为这是 300+ 文件、含 5 处补丁层冲突的
真合并，需要一整轮做完并 cargo check/test 收口：

- 本地树基准 = `6d69712`（0.29.0）+ 补丁层；上游 main = `51a0211`（11-30，
  含 #491/#493 等）。**95 个提交 / ≥300 文件**（compare API 单页封顶 300，
  第 1 页 291 个在 `crates/rpi-agent|rpi-ai|rpi-cli|rpi-extensions|rpi-harness`，
  **还有第 2 页**要拉）。
- 侦察产物（已存）：`E:/Temp/upstream-compare-6d69712-51a0211.json`（第 1 页）。
- **本地 git 镜像 `E:\Temp\pi-rust-upstream` 已失效**（main 停在 `0c6e713`，
  比本地基准还旧；HTTPS fetch 到 GitHub 被 reset）→ 对账只能走 **GitHub API /
  jsDelivr 逐文件下载**（`download-tree.mjs` 已具备 worker 池 + 前缀过滤）。
- **补丁层冲突面（5 处，需手解）**：`crates/rpi-cli/src/{cdn.rs,
  prebuilt_extensions.rs, session.rs, settings.rs}` +
  `crates/rpi-extensions/src/loader.rs`（上游改 + 我们补丁改）。补丁档 =
  `E:/Temp/rpi-local-patches-20261126.patch`（15 文件；另有未跟踪测试
  `approval_gate` per-session / `rpi_plan_mode` 副本 / bash+powershell 描述等）。
- **2026-12-06 追加补丁档** `E:/Temp/rpi-local-patches-20261206-session-mirror.patch`
  （1 文件 `crates/rpi-harness/src/session/session.rs`：可选镜像 journal 钩子，
  见（六十五）；重放顺序在 20261126 补丁之后）。
- **执行顺序（下一轮）**：① 拉 compare 第 2 页并合并列表 → ② 用 51a0211 的
  tree JSON 只下 `crates/**` + 顶层 Cargo.toml/lock（跳过 docs/CI/skills）→
  ③ 写进 G:\pi-rust-main（删 removed）→ ④ `git apply --3way` 补丁档并解 5 处
  冲突 → ⑤ `cargo check -p rpi-cli --all-targets` + `cargo test`（含
  `agent_dir_home`）+ 宿主 `cargo check`/`cargo test` → ⑥ 实机跑一轮对话。

### 追加（2026-12-01 四）：引擎同步已执行（0.29.0/6d69712 → 0.34.0/33f7db5c）＋补丁层裁剪到 11 文件

用户先拍板：**find/grep/ls 跟随上游删除**（#460 已整个移除，不改回）。
同步流程与结论如下（树已落、check 过；测试/宿主收口中）：

- **目标**：上游 main = `33f7db5c`（比侦察时的 51a0211 又前进：#505 mutation
  preview 边界、#506 TUI、#507 revert）。引擎版本 0.29.0 → **0.34.0**。
- **通道**：git HTTPS 到 GitHub 仍被 reset；**codeload tarball 可用**
  （`https://codeload.github.com/bigfish1913/pi-rust/tar.gz/<sha>`，9.26MB，
  单线程 ~15–35KB/s、**不支持 Range**（`curl -C -` → rc=33），一次拉完 ~5min）。
  落树 = 解包 → `robocopy /MIR`（排除 `.git`/`target`/`.runtime-tests.tmp`；
  **git-bash 里必须 `MSYS2_ARG_CONV_EXCL='*'`**，否则 `/MIR` 被 MSYS 当路径转成
  `D:/Git/MIR`）→ 提交 `sync upstream main@33f7db5c`。
- **上游三条破坏性变更（都已按口径处理）**：
  - **#460 `fix(tools)!: remove standalone tool APIs`**：find/grep/ls/image
    工具与 API 整体删除（"文件查找用执行环境或自定义工具"）。宿主 2026-11-19
    的注册 + 描述补丁全部作废 → **跟随删除**；引擎内置 = `read/bash/edit/
    write/docs`（Windows 另有 powershell）。宿主侧同步清理：能力目录
    `pi_capabilities.rs` 的「文件」组去掉 ls/find、「搜索」组（只有 grep）整个
    删除，`DEFAULT_ENABLED_TOOLS` 同步；tool-renderers 的 grep/find 分支保留
    但不触发。
  - **#507 revert #490**：task change summary（442a708c）合并后被
    `revert(agent): remove session task change summary` 撤下。维护者口径 =
    任务边界与改动聚合**归呈现它的客户端**。→ 聚合搬进宿主：
    `src-tauri/src/task_changes.rs`（引擎版逐行移植 + 5 测试），
    `pi_session.rs::task_change_summary` 改调本地模块，IPC wire 不变；引擎补丁
    层删 `rpi-agent/src/task_changes.rs` + lib.rs export。
  - **#491 已合并**：`rpi-harness/src/workflow_runs.rs` 上游自带（本地换成了
    上游改进版）→ 补丁层删除。
- **裁剪后补丁层（11 文件 +958/−81）**：`approval_gate.rs`（per-session 审批
  模式）、`args.rs`（`exclude_skills`）、`session.rs`（两处 skills 过滤 +
  `execution_env()` shellPath 接线 + 2 测试）、`settings.rs`（shellPath 文档
  "已消费"）、`cdn.rs`（300s 每请求超时）、`prebuilt_extensions.rs`（60s 超时
  挪进 `install_client()`；GC 警告移除保留）、`loader.rs`（`rpi_plan_mode`
  每会话副本——上游已把 loader 重构成 open/register 两段并新增
  `SessionImages`（Original/Staged/Shared，`load_session_mixed_staged` 注释
  就是"同进程多会话独立插件全局"），副本挂在 `SessionImages::Original` 分支；
  **上游的 staged/shared API 是这条需求的通用解，宿主以后可考虑改用**）、
  `os_env.rs`（Windows shell 发现重建：`RPI_BASH_PATH`/拒绝 WSL/git 安装根/
  UTF-8 子环境/Result 化 probe；**保留上游 CommandTransport 与 argv→
  Stdio::null 的 stdin 处理**，不再拆上游机制；`ShellConfig`/`CommandTransport`
  派生 Debug）、`tools/read.rs`（描述）、`tests/bash.rs`、
  `tests/bash_windows_shell.rs`（新文件）。
- **门禁口径更新**：新编译器对**上游** `rpi-cli/src/host/service.rs` 吐
  `recursion-depth-exceeding-limit`（"previously accepted, being phased out"，
  系编译器新 lint，非我们代码）→ 引擎 gate 改为
  `RUSTFLAGS="-D warnings -A recursion-depth-exceeding-limit" cargo check -p rpi-cli --all-targets`。
- **上游 PR 候选 → 已提**（2026-12-01 晚，base = main@c9da29f2）：
  - issue **#513** + PR **#515**：`fix: honor shellPath and make Windows bash
    discovery WSL-safe`（session.rs execution_env + os_env.rs 发现重建 +
    两组测试；5 文件 +567/−61）。注意：上游 `with_shell_path` 的唯一消费方是
    `host/bindings.rs` 的 host-profile 路径，普通 session 路径此前确实零消费
    （settings doc "not consumed yet" 是实话）。
  - issue **#514** + PR **#516**：`fix(cli): give archive downloads their own
    timeout budget`（cdn 300s + install_client 60s，2 文件 +12/−1）。
  - 发布事故两则：① `/git/commits/{sha}` 的 tree 在**顶层**（不是
    `.commit.tree`，那是 REST `/commits/{sha}` 的形状）；② 生成 PR 文件的
    JS 脚本里 raw string 转义少了一层 → `{"shellPath": "C:Windows..."}` 变成
    单反斜杠 → JSON 解析失败 → 本地复验照样过不了（`exec("true")` 直接成功）。
    **发 PR 前必须把 PR 变体在树里换装跑一遍 fmt+check+测试**（本轮就是这么

- **引擎树已追到上游 head**：`sync upstream main@c9da29f2 (0.35.0 release prep + docs)`
  （commit `3fca028`；仅 CHANGELOG/README/lock/embedded-docs 9 文件，版本 0.35.0）。
- **宿主前端门禁**：`npx vitest run` = **103 文件 / 1224 用例全绿**（能力目录
  清理后）。

#### 真模型专项（2026-12-01 晚，部分完成；凭据可用：BBT / deepseek-v4.1-flash，thinking=max）

- **自动命名两段修好（commit `dca90b5`，实机双 bug）**：
  ① `maybeAutoNameSession` 读闭包捕获的 `actorRef`——new chat 流程里发送
  用的 actor（sendKey 派生）与渲染期 actorRef 不是同一绑定，闭包拿到旧键
  actor → 新会话命名**恒跳过**（pi 名一直到下次 reload 才由文件回填补上）。
  改为按 `sessionThreadKey(sessionId)` 从 `actorRegistry` 取 + optimistic
  显示层回退（新会话首条 user 只进 overlay）；派生标题（runtime.tsx:551）
  同改。② `pi_title` 预算 512 被服务端默认思考烧光（models.json 没给自定义
  provider 配 `thinkingFormat`，引擎只在 Deepseek 格式下才发
  `thinking:{type:disabled}`）→ **2048**。实机：发送后 4s 出规则名（含谱系
  `#3`）→ LLM 段升级为「Rust所有权移动拷贝区别」。
- **thinking 落盘 + UI**：assistant content = `["thinking","text"]`，对话里
  「思考 / 持续了几秒」折叠块正常。
- **usage 真数字**：input/output/cacheRead/reasoning/totalTokens 全真
  （27.2K、缓存命中 99%）；自定义端点无价目 → cost 全 0（如实，不造假）。
- **工具真数据形状 + 审批链路**：bash 的 toolCall 参数完整、Git Bash 真输出
  （UTF-8 中英混排正常）、审批卡「允许一次」可答后 run 续跑；#460 之后模型
  探索确实走 bash（上游意图如此）。
- **图片理解（commit `d3dbcd0`，抓到真断点并修掉）**：实机 read 一张 PNG，
  模型只收到「Read image file [image/png]」占位文本——引擎按 `model.input`
  门控（不含 Image 就不下发图片附件），而 models.json 只写 id/contextWindow
  时 input 默认 `[text]`。**宿主的模型目录回填再补一列**：解析 models.dev 的
  `modalities.input`（含 image）与 `attachment` → `images` 表（同 id 多
  provider 取多数派，平票 false；旧格式缓存在 TTL 内也强制重拉一次），
  `build_harness_with` 与 context_window 同款补缺。实机复验：read 的
  tool_result 现在带 `image/png:17556B` 图像块。**后端是否真喂像素取决于
  provider/代理**——BBT deepseek-v4.1-flash 的表现像拿不到视觉（改走 bash/
  powershell 像素分析作答），换真视觉模型即可。
- **未验**：压缩真触发（要长会话场景）。
- 测试会话 4 条已清理；**删除活动会话会被引擎拒绝（"先切走"）**——换会话
  后再删。

#### hermes 更新盘点与移植（2026-12-01 晚；快照 0f602c5f → main 81bf0e95）

上游 hermes 前进 3360 提交。按域盘点（树 diff，非 all-diff）：
- **bots 插件**（plugins/hermes-bots/）：5 文件改动——canonical-chat.ts（+394，
  注册表健壮性重写 #130980/#98383：exact-title 索引查询、旧网关全量扫描、
  空表谎言的 live probe、ensureCanonicalChat/mountFreshCanonical）、
  roster-actions.ts（+26：确认不了注册表就**抛错**，删 host.newChat 兜底）、
  group-chat-view.tsx（+1：approvalScope:'per-profile'）、两个测试。
  **已移植并实机验证**（commit `2438656`，点 bot 行落 canonical「Bot Chat」）。
  连带把 SDK 面补齐：SessionListRow 计数键（bridge 早已回 message_count）、
  ctx.i18n.t 必需、focusOpenWorkspaceSession 上游 3 参签名（宿主恒返 null =
  没前置，插件落回权威打开）、notify=NotificationInput + action/secondaryAction
  真渲染按钮（toast-host/animated-toast-stack）、ack/markUnread 补 profileHint、
  host 去掉 as const（上游 host 可变更）。tsc 基线 1308 → 1289。
- **会话管理面（已盘点，未动，按依赖分档）**：
  - 不依赖新 RPC，可直接照抄：store/session-card-wait.ts（新，卡片等待的会话
    不被驱逐 + 注意力点）、session-states/session-focus/dead-session-prune 的
    相应小改、store/prompts.ts 的 approval-kinds 重构（152 行+新测试）、
    thread/plugin-card.tsx + system-message 接入（ctx.post_card 卡片）、
    composer-queue/agent-notices/model-presets/profile-dot-state/remote-override
    小改、settings/constants+delegation-route-draft+settings-manifest。
  - **依赖 hermes 侧 RPC/平台面，宿主暂无对偶**：presence 套件（client.activity
    + electron 空闲时钟）、transitions 套件（host.setProfileBackend 计划内重启）、
    inbox 套件（inbox.list/read，cron 完成箱）、gateway.ts+162 与
    gateway-registry-state（HMR 全局态容器）。这些要先定宿主对偶再动，别硬抄。
  - agent/*.py（runtime_session_store 等）= hermes 的 Python 后端，宿主无对偶，
    不移植。
- 复盘产物：E:/Temp/hermes-tree-{main,base}.json、E:/Temp/hermes-main/**（51 个
  变更文件快照）。下次续盘直接用这两个树 diff。

#### 会话管理全量移植（2026-12-01 夜，commit `7165aa6`）

用户定稿：**不要最小对偶/简单版，能完整移植就完整移植；不允许"兜底"写法**
（曾把 tsconfig 写成 [宿主, mirror] 候选列表——被否：每条导入只能有一个显式
目标）。按此重做，镜像图从"按需子集"推到"可编译的完整图"：

- **五个目标文件换上游 main 全量、零 tsc 错误**：session-states(3050 行，
  卡片等待 `$sessionsWaitingOnCard` + `sessionNeedsInput` 接入驱逐/注意力点)、
  session-focus(109，`$lastApprovalContentPane`/plugin-workspace 面)、
  dead-session-prune(316，fresh draft scope 不驱逐)、prompts(704，
  approval-kinds 重构)、session-card-wait(20，新)。
- **依赖闭包 vendor ~215 文件**（session-tile-identity/order、provider-wait、
  preview-ownership/status、project-tree、transcript-tail-cache、
  session-owner-holds、composer-queue/outbox、session-pin-sync、clarify、
  server-requests、lib/pool、lib/session-timer-since、app/session/hooks/**…）；
  **`@hermes/shared` 包 50 文件整棵 vendor + index.ts 换上游版**。
- **宿主对偶壳 → 上游全量（镜像内零宿主消费者，活体零影响）**：
  store/profile(67→1285)、store/session(67→~2600)、store/gateway(198→2341)、
  store/composer、store/layout、api/client、api/* 18 个、desktop-metrics、
  session-unread、session-owner-resolution、hermes.ts、mirror 版 platform/
  notifications。**判据：镜像文件用上游真身；宿主 duel 只保留"宿主确实要提供
  的那个实现"**。
- **镜像导入显式化 ~700 条**：`@/x` 逐条判定（宿主有该文件且它是对偶实现 →
  保持；否则改写为 `@/hermes-mirror/x`），**含动态 `import('@/x')`**
  （漏动态导入曾在活体链上炸 vite："Failed to resolve import"）。宿主
  `src/contrib/types.ts` 按上游语义补 `WorkspaceMode`；`src/lib/platform.ts`
  并入上游 8 个函数（宿主自有 isMobilePlatform 保留）。
- 门禁：tsc **1308 → 477（-64%）**；vitest 103/1224 全绿；实机 reload +
  roster smoke 通过（无新增 console 错误）。353 文件 +116k/-964 行。
- **残余 477 的分类与下一轮配方**：① sdk-upstream/index.ts(45) = 上游 SDK
  参考副本自身；② hermes-bots/i18n.ts(14) 等 = 基线既有（非本轮引入）；
  ③ 最大一类 = "宿主 duel 模块面不匹配"（browser-transport/desktop-fs/
  browser-saved-connections 等）→ 配方：把该条导入改指 mirror + vendor
  上游模块（同本轮做法）；④ `@/global`(31) = 上游 app 级全局，需查上游
  真实位置后定（可能是 electron preload 注入）。

#### 继续清残余（2026-12-01 深夜，commit `af8acdd`）：类型宇宙合并 + @/global 断链

**配方沉淀（清残余就按这个来）**：
- 镜像文件（src/hermes-mirror/**）= 上游真身：缺模块 → vendor；指了宿主子集模块
  → **显式改指 mirror**（静态与动态 import 都要）。
- 宿主对偶（src/contrib、src/types/hermes-connections、src/hermes-shim/global、
  src/lib/platform…）= **按上游语义补全**（补类型体/函数体，不做壳）。
- 一条导入只有一个显式目标；**候选列表 [host, mirror] 是兜底，禁止**。
- 数错误用 tsc 聚合，但注意：**语法错会让 tsc 提前收工**（数字假性变好——本轮
  一次 431→1 的假象就是这么来的）。
- 大轮后**必跑 vitest + 实机 reload**：hermes-shim/store/translucency 依赖镜像
  storage——镜像并非全休眠，缺模块会挂活体链（本轮 vitest 挂 1 文件即此）。

本轮：33 处 `@/global` 断链 → 新桶 `src/hermes-mirror/global.ts`（11 类型逐字
上游 + 7 类型 re-export 宿主对偶）；宿主对偶 7 个类型声明体换上游全量
（HermesApiRequest 补 upload、HermesConnection 补 nativeOverlayWidth 等）；
`@hermes/shared/*` 子路径映射（tsconfig+vite）；sdk-upstream 纳入显式改写；
补 vendor 48 文件。**tsc 477 → 400**；vitest 103/1224 绿；实机绿。

**残余 400 的分类（下一轮）**：
- **HermesDesktopBridge 缺上游桥方法（63 处）**：宿主桥**实现面**问题，不是类型
  问题——逐条判定"能真做的就做"（如 stageFileForAttach 映射宿主附件流）、
  "宿主没有的"（如 getPluginWsUrl：宿主无插件 ws 通道）如实记录不实现，镜像
  调用点保留可见错误。
- lib/desktop-git(41)、lib/desktop-fs(16)、use-composer-actions(14)、
  bots-i18n(14，基线既有)、sdk-upstream(13+，参考副本) 等下钻。

#### 桥面补齐 + 决策表（2026-12-01 深夜二，commit 见下）

**真做了四个**（宿主有真话可说才提供；type 在 `src/hermes-shim/global.ts`、
实现在 `src/hermes-shim/bridge.ts`）：
- `localModelsEnabled: false`——宿主没有 hermes 的本地模型栈（引擎走云端
  provider），false 是事实。
- `getOnBattery` / `onBatteryChanged`——渲染进程 Battery Status API
  （WebView2=Chromium）；API 不可用抛错，不假装"否"。
- `notify`——宿主通知 store（应用内 toast + 权限时系统通知）。
- `preparedSubmissions`——**新 Rust module `pi_journal.rs`**：群聊发送日志的
  原子读改写（进程级 Mutex + 临时文件 rename），这正是上游把 journal 放主进程
  的理由（多窗口排序）；损坏文件 = Err 不当空日志（规矩 12）。2 条 Rust 测试。

**决策表（其余 55 处桥方法缺口，逐条有结论、不是遗忘）**：
| 档 | 成员 | 结论 |
|---|---|---|
| 功能未接 | `hud.*`(7) | 宿主 HUD 窗口是**明确未接的骨架**（windows.ts 注释）；桥方法不先于功能——功能轮接时一并做 |
| 平台不适用 | `getGatewayWsUrlFor`/`getGatewayFileStreamUrl`/`getAudioWsUrl`/`getPluginWsUrl`(10)、`spellcheckDictionary`(2)、`getVersion`(2，electronVersion/nodeVersion 必填无宿主真值) | 宿主无网关 ws/electron，**永久不提供**（保留可见错误） |
| 休眠调用方的服务 | 附件家族（`getPathForFile`/`stageFileForAttach`/`getStagedFile*`/`saveClipboardImage`/`savePastedText`/`saveImageBuffer`/`selectSavePath`≈15）、preview 家族（`openPreviewInBrowser`/`normalizePreviewTarget`/signins≈12）、`desktopMetrics`(2，`takeRendererCrashes` 无 crash 记录器) | 调用方全是宿主不渲染的镜像 UI；**有活体面用到再按同配方真做**（本表即 backlog） |

`profile.rememberConnection/importConnections`(7) 同为休眠 store 的 electron-main
持久化胶水，并入"休眠调用方"档。

#### 残余清到 263（2026-12-01 深夜三，commit 8ce7afe；基线 1308 → 263，-80%）

同配方继续，本批三件事：
1. **宿主桥类型面补全**（`src/hermes-shim/global.ts`）：
   - 真实现 4 个（见上一节：localModelsEnabled=false / Battery / notify /
     preparedSubmissions = Rust `pi_journal.rs`）；
   - **批量补声明 24 个**镜像调用但宿主未实现的成员——类型逐字取自上游
     global.d.ts、**运行时留 undefined**（本文件既有约定：调用点全部 `?.`
     feature-detect，absence 是诚实的"本宿主不实现它"）。hud / gateway-ws 族 /
     spellcheckDictionary / 附件暂存族 / preview 族 / desktopMetrics 都在此档；
     有活体面真正用到时按配方做真实现（AGENTS 决策表即 backlog）；
   - `git` 成员从 `unknown` 换成**上游全量 `HermesDesktopGit` 接口**——
     desktop-git.ts 的 41 条隐式 any 一次全消（对象字面量重新拿到上下文类型）。
2. **镜像类型桶再生成**（`src/hermes-mirror/global.ts`）：脚本一次性生成
   （35 声明 + 7 re-export 宿主对偶，含传递引用闭包）。**教训：别往桶里
   append**——截断块（同名前缀吃掉块尾）与重复标识符的连环坑；要改整体重生成。
   上游抽取的通用陷阱：`export type X = ... // 注释` 的尾行 endsWith(';') 判错
   会吞掉后续几百行（去注释后再判）。
3. 宿主对偶补回被前次替换误删的 `DesktopConnectionConfigInput`；
   `@/hermes-mirror/global` 的 host import 清单扩到 22 名。

**脚本教训（写死）**：heredoc 里生成的 JS，**字符串里的 `\s` 会变 `s`**
（`new RegExp('^\s+')` 静默不匹配，还查不出）——脚本只用**正则字面量**或纯
字符串判断（startsWith/includes），别在字符串里写反斜杠转义。

门禁：vitest 103/1224 绿；实机绿；tsc 263。残余全是逐文件类型漂移（镜像休眠
代码为主；bots-i18n 14 条为基线既有），desktop-git 已清零、desktop-fs 个位数；
继续按同配方下钻。

**续（commit 44d1a3c，tsc 263 → 251）**：宿主桥 14 个松散占位签名
（`Record<string, unknown>`/`Promise<unknown>`/`Promise<void>`）换上游精确成员
型（openWindow/openSessionWindow/openBrowserWindow/openExternal 等）；
connectionsRegistry.onChanged 实现改为透传事件 detail；`react-router` 映射到
宿主已有 shim（tsconfig+vite）；npm 装 `dompurify@3.4.17`+`blobatar@2.7.0`
（上游同版本，镜像真依赖）；**streamdown 族有意不装**（绑 hermes 的
assistant-ui 版本线，装了会动宿主 assistant-ui 的 peer 链）。

**残余 251 的下一批（配方已固化）**：① 相对模块缺失（`./youtube-embed` 等
embed 家族、`./resume-verdicts`）——vendor-rel 脚本（注意：脚本要纯字符串
判定，上次顶层 await 版又踩转义）；② 逐文件类型漂移（preview-annotate/
screen-pane/use-model-menu-controller/default-profile/pane-tab…，全部 <15 条）；
③ bots-i18n 14 条（基线既有）。

#### 下一步（宿主）：runtime.tsx hooks 拆分——已勘察，专门一轮再做

`src/components/assistant-ui/runtime.tsx`（3213 行）还要拆
`use-send-pipeline` / `use-session-restore`，本日拆到一半勘察清楚后**主动
停手**（硬拆会留假边界，正是上次事故的文件）：

- 发送管线候选簇 = 提交闸（`acquireSubmit/releaseSubmit/isSubmitInFlight`）+
  `postRun`（1259-1406）+ `drainQueue`（2232-2318）+ `maybeAutoNameSession`
  （1185-1257）+ `postRunRef`（1076）。
- 卡点：2s 周期 effect（1106-1174）同时干三件事——`reconcileStreams()`、
  每键 `pi_lane_busy` 轮询、后台 drain（含 `postRunRef` 前向引用）。拆 drain
  必须先把这三个副作用拆成独立 effect/hook，否则边界是假的。
- 验收路线：备份 → 新建 `send-pipeline.ts`（`useSendPipeline(deps)`）→
  runtime.tsx 只留装配 → `npx tsc --noEmit`（改动文件无新增错误）→ `npm test`
  （基线 103/1224）→ CDP 实机一发一收 + 后台 drain（A 发消息、切走 B，A 的排队
  消息仍在 2s 对账里续发）。
    抓到的）。

#### 测试收口（同日）

- 引擎：`cargo check -p rpi-cli --all-targets`（上面 RUSTFLAGS）**绿**；
  `agent_dir_home` 5/5 绿；rpi-extensions 264/264+1 ignored 绿；
  rpi-tools 165 过 / **1 失败**；rpi-cli lib 1418 过 / **6 失败**；
  rpi-harness lib 564 过 / **10 失败**。
- **17 条失败全部是上游的 Windows 平台缺口，与补丁层无关**（已做对照实验：
  换回纯上游 `os_env.rs` 后 rpi-tools 那条同样失败）：
  - rpi-harness 10 条（`agent_harness::host_admission::tests::*`）+
    rpi-cli 1 条：`CommitUncertain("Failed to synchronize session history:
    physical journal synchronization is unsupported on this platform")`
    ——新的物理日志同步不支持 Windows；
  - rpi-cli 5 条（`host::profile::tests::*`）：测试夹具硬编码
    `"shell": "/bin/sh"`，Windows 上不是绝对路径 → `profile shell path must
    be absolute`；
  - rpi-tools 1 条（`stdin_transport_tests::
    stdin_transport_drains_output_while_sending_the_script`）：Windows 管道下
    3s 预算内喂不完 2MB stdin（直连 bash 实测 0.24s，管道/排空实现层面超时）。
  - 根因清晰：上游 `Cargo test` CI **只在 ubuntu-latest 跑**
    （`.github/workflows/ci.yml`），Windows 侧测试长期无人踩。
- 宿主：`cargo check` 绿（两处 0.34 API 适配：`AgentEvent::MessageUpdate` 的
  `assistant_message_event` 现在 `&Box<...>` → match 改 `&**`；测试构造改
  `Box::new(ev)`）。`cargo test` **765 过 / 0 失败 / 1 ignored**；实机重建后
  跑了一轮真模型对话（CDP 发「只回复：ok」→ 助手回 `ok`，messageCount 15→16、
  busy 落回 false）——同步链路端到端可用。


## 2026-12-02（二）残余清到 110：单一类型宇宙全面收口（本批要点，下一会话必读）

> 承接 cdef9ee（251）之后：本批从 222 一路清到 **110**（0 语法错），门禁
> vitest 103/1224 绿、cargo 未动、实机 vite 200。commits 见本批。

### 六条"单一宇宙"收口（都是同一类病的不同面）

1. **`@hermes/shared` 整包重同步 + 拍平**：上游真源是 `apps/shared/src/**`
   （GitHub trees API 拉 81 个文件）。落盘必须**拍平 `src/` 一层**到
   `src/shared/*`（第一次没拍平写进 `src/shared/src/` 导致新导出找不到）。
   包元数据（package.json/.npmrc/eslint/tsconfig）不要落。
2. **镜像内重复共享包删除**：`src/hermes-mirror/shared/`（33 文件的旧副本）
   与 `src/shared` 是两个类标识 → 别处 base 别名就会静默不等价
   （`JsonRpcGatewayClient` 私有成员判等）。已全量改指 `@hermes/shared`
   并删目录。**shim/hermes.ts 的 HermesGateway 也要指 api/client 的真身类**。
3. **mirror 的 UI 文件导入要指镜像真身**：`@/components/ui/{badge,tooltip,…}`
   宿主也有替身（54 行的 Radix 精简版 vs 上游 425 行带 Tip/TipHintLabel）——
   镜子文件一律 `@/hermes-mirror/components/ui/*`（镜像早就有逐字真身）。
4. **宿主 SDK 类型面（`src/sdk/types.ts`）全部改 re-export**：
   RpcEvent=`GatewayEvent as RpcEvent`(shared)、PluginContext/PetSayOptions/
   PluginNativeNotificationInput=`@/hermes-mirror/contrib/plugin`、
   ChatEmptyProps=`@/hermes-mirror/lib/chat-empty`（带 sessionId）、
   PluginProfileRoute=`@/sdk-upstream/profile-request`、
   Plugin*Options=`@/sdk-upstream`、SessionListRow 等=`gateway-contract.generated`。
   **不要手写"只保留 bots 用到字段"的近似体**——上游字段一多就逐条漂移。
5. **i18n 三件套缺键**：上游会加键（daybreak 族、chat.attachFailed/
   dropFilesMore、modelPicker.usage* 族）。补法 = types.ts 契约 + en + zh 三处；
   zh 文案照抄上游 zh.ts（Daybreak 上游自己就没翻）。
6. **alias 前缀匹配顺序**：字符串 alias 是 prefix 匹配，`'@hermes/shared'`
   会先吃掉 `'@hermes/shared/i18n'` → 解析失败（vitest 实测 1 文件红）。
   子路径条目必须排在裸名**前面**；vitest.config.ts 曾整缺 @hermes/shared 表。
   漏配的症状 = "Cannot find package '@hermes/shared/i18n'"。

### 其它已做

- 宿主 `lib/middle-click.ts` 换上游全量手势实现（auxclick 精简版在 Windows
  的滚动容器里永远收不到 auxclick；`isMetaClose` 上游语义是**左键+metaKey**）。
- `tsconfig.json` lib → ES2024（`Promise.withResolvers`）。
- 依赖新增（上游 desktop 同款）：`streamdown@2.7.0`、`@streamdown/code@1.1.1`、
  `pele@1.13.0`、`@assistant-ui/react-streamdown@0.3.23`（**0.3.23 而非上游钉的
  0.3.7**——0.3.7 peer 要 assistant-ui ^0.14，宿主是 0.15 线；0.3.23 peer
  正是 ^0.15.0）。
- `regen-barrel.mjs` 加固：EXTRA_UP（electron 类型源）、单行 type 别名快路径、
  `}` 终止、宿主对偶名自动 import、闭包扫描剥注释、wanted 名合法性过滤。
  **教训重放**：heredoc 写 JS 一律纯字符串/正则字面量，别写 `\s`。

### 残余 110 的下一批形状（下会话直接继续）

per-file 3-5 条，全部是宿主对偶类型窄：`store/native-notifications`（notify
kinds）、`session-sweep`（sessions API hidden/profile）、`model-picker` 与
`use-composer-actions`（i18n 缺键）、`message-equivalence`（ChatMessage
pluginCard）、`connections`（setLastUsed）、`coding-status`（lib/desktop-git
窄）、`sandboxed-frame`/`preview-document-frame`/`titlebar-controls`/`contrib/types`。
同配方：抓上游真源 → 宿主对偶改全量或改指镜像真身。

### 2026-12-02（三）镜像树补全波（覆盖翻倍，按 per-file 漂移继续）

承接上一批（110）验完 `app/contrib/types.ts` 的 `'../chat'` 链后，把镜像缺的
上游模块**整树补齐**（循环配方：tsc 日志 → vendor-abs（@/ 缺失 + 导入改指）／
vendor-rel2（**相对缺失，已加 `../` 支持 + posix 归一化**）→ rewrite → 再 tsc，
直到缺失归零）。本轮新增 ~160 个上游文件（chat/composer/thread 组件族、
profiles 对话框、command-center、sdk/profile-backend 等）。

- 工具增量：`E:\Temp\vendor-abs.mjs`（按 tsc 日志批量 vendor+改指）、
  `vendor-rel2.mjs` 修了两处（candidates 需 statSync.isFile——目录会被
  readFileSync EISDIR；`../` 支持）。
- 新增依赖（上游同款）：`@xterm/addon-webgl@0.19.0`、`use-stick-to-bottom@1.1.6`、
  `frimousse@0.4.0`。
- **截图坑**：`apps/desktop/src/sdk/index.ts` 等文件里 `'../../../shared/src/x'`
  这种越出 src 根的相对导入，vendor 后必须改指 `@hermes/shared/x`（上游的
  apps/shared 已整包 vendor 到 src/shared）。
- **删除历史脏文件**：`src/hermes-mirror/app/command-center`（一个 7165aa6
  时期误存的 GitHub 目录清单 JSON，一直是文件不是目录）。
- 教训传承：`@/components/ui/*` 在镜像文件里一律指 `@/hermes-mirror/...`；
  `@/components/Backdrop` 大小写与宿主 `backdrop.tsx` 碰撞（TS1149）也用镜像
  真身解决。
- 新基线：**tsc 309**（缺失模块 0；新增文件带出各自的宿主对偶漂移，与 110
  时期同配方逐文件清）。门禁 vitest 103/1224 绿。

### 2026-12-02（四）残余 309 → 148：assistant-ui 0.15 适配 + 桥面第三批 + i18n 双批

- **assistant-ui 版本线真相**：上游 hermes 0.14.29（0.14 自带 useAui 系新 API），
  宿主 0.15.22 **移除了 0.14 的 legacy hooks**（useMessageRuntime/useThreadRuntime）。
  镜像文件的适配口径（仅两处文件、4 个调用点，非业务改写）：
  `useMessageRuntime()` → `useAui().message`；`useThreadRuntime()` → `useAui().thread`；
  `threadRuntime.getMessageById(id)` → `threadRuntime.message({ id })`；
  `.composer.beginEdit()` → `.composer().beginEdit()`（0.15 的 composer 是方法）。
- **桥面第三批成员**（global.d.ts 逐字、运行时缺席）：petOverlay 全块、
  setProfileBackend/confirmSet/clear/confirmClear、chatOnboarding、onConnectionApplied、
  onPowerResume、terminal 全块、logsRoot；类型 DesktopBootProgress/UpdateHoldWire
  （electron/update-hold-types.ts 进 EXTRA_UP）、DesktopProfileBackend{Input,Target,Confirm}、
  WindowSizeMode（electron/window-size-types.ts 进 EXTRA_UP）、PetOverlay*（来自
  store/pet-overlay 镜像真身）。桶现 55 声明 + 7 re-export。
- **i18n 新结构**：approval 文案上游已拆独立文件（`i18n/en_approval.ts` +
  `zh_approval.ts` + `types_approval.ts`，类型 `ApprovalCopy`）——en/zh/types
  三处的内联 approval 块已替换为 `approval: enApproval/zhApproval/ApprovalCopy`。
  error 卡片键（errorHideDetails/errorDetailsCopy/errorCopyRaw/errorContinue/
  errorOpenProviderSettings/errorOpenSetupGuide/errorSetupGuideLink/
  errorOpenModelSettings/errorStartNewChatLink/errorChooseModelLink/
  errorRetryAtResetShort/errorRateLimitResetBody）三件套补齐；
  switchingProfile/switchingProfileSlow/switchProfileFailed、runHere/sandboxed、
  launch{Command,Remote,Env,Cwd} 同批。
- **脚本化**：`repoint-ui-imports.mjs`（镜像文件 @/components/ui/* 一律改指
  镜像真身，每波 vendor 后跑）；`vendor-abs.mjs`（按 tsc 日志 @/ 缺失批量
  vendor+改指）；vendor-rel2 已支持 ../ + posix 归一化。
- 新基线：**tsc 148**（0 缺失模块；单文件簇 ≤4），vitest 103/1224 绿。

### 2026-12-02（五）残余 148 → 102：最后一公里的半边

- assistant-ui 0.15 补充适配：`useComposerRuntime()` → `useAui().composer`（最后一处
  0.14 legacy hook，use-composer-draft）。
- ChatMessage 类型换新（PluginCard/storedTail/stoppedTurn 等上游新增字段）；
  `lib/chat-messages` barrel 与 `plugin-card` 模块同步；transcript-directive 换新
  （ClaimedDirective/useDirectiveClaimed）。
- 桥面继续补：`screenshot`（ScreenshotApi 逐字存 hermes-shim/screenshot-api.ts）、
  `oauthLogin/LogoutConnectionConfig` 转必选（上游 required 且宿主运行时存在）、
  `sanitizeWorkspaceCwd` 返回 `{cwd, sanitized}`、probe/testConnectionConfig 必选。
- i18n：webappHostTitle/debugShareConfirm+Desc 等补键；ErrorCardCopy 的
  title/body 改 2 参签名（provider, model——上游 2026-12 的形态）。
- 宿主对偶修：shim `AgentProfileRoute = string` → re-export 镜像真型
  （SessionOwnerRoute 对象）；mirror routes.ts/native-notifications.ts 换新
  （INBOX_ROUTE + 'inbox' 通知类别）；focus.ts 换新（takeUnclaimedTypedChars/claimed）；
  browser-transport 两 frame 改指镜像真身。
- 新基线：**tsc 102**（单文件簇 ≤2，0 缺失模块），vitest 103/1224 绿。

### 2026-12-02（六）残余 102 → 63：i18n 整目录同步 + 桥面第四批

- **i18n 整目录同步**：上游 i18n 已模块化（en_*/zh_*/types_* 共 325 个 .ts），
  整目录同步到 `src/hermes-mirror/i18n/`（en.ts/zh.ts/types.ts 被上游版覆盖——
  之前的补键都被上游最新版包含）。overlay-gaps.json 也补了（测试夹具）。
  **教训**：别再逐个补键——先整目录同步，剩余个别键（skills.hub.picker*、
  settings.plugins.enable/disable）再单补。
- **桥面第四批**：requestMicrophoneAccess（必选 + 真实现 getUserMedia）、
  getEmbedHostOrigin?、saveTextFileAs?、probeLocalBackend?、revalidateConnection?。
- **宿主库单宇宙**：mirror 文件对 `@/lib/keybinds/combo`、`use-keybind-hint`、
  `voice-stop-word`、`desktop-git`、`@/contrib/types` 的引用全部改指镜像真身
  （17 文件）；combo/focus/chrome/sidebar-nav/system-actions/en_error_codes 等
  换新（AltGraph 处理、SIDEBAR_FOCUS_VISIBLE、INBOX_ROUTE 都随之上线）。
- 新基线：**tsc 63**（0 缺失模块），vitest 103/1224 绿。

### 2026-12-02（七）残余 63 → 28：桥面收口与"缺席即声明可选"

- **桥面第五批**：getConnection（必选 + 投掷明确错误：宿主无 REST 网关面）、
  writeClipboard（必选 + navigator.clipboard 真实现，Promise<boolean>）、
  applyConnectionConfig 必选、getGatewayWsUrl 成员（ResolveGatewayWsUrlDeps
  不再"无共同属性"）、wakeIndicator/notifySupported/assumeFreshInstall/claimAmbientCue。
- **20 个宿主不实现的桥成员统一声明为可选**（上游 required → 本宿主 `?`，
  调用点一律 `?.()` feature-detect；AGENTS 既有约定）。连带把 12 个 mirror
  调用点补了 `?.`（含 desktop-fs 的 4 处显式 throw 守卫——规矩 11 不静默）。
- **宿主库/类型单宇宙**：mirror 4 文件换新（connectors/data/keys、
  onboarding-presence、desktop-metrics、plugin-packages——invalidateAllConnectors
  等新导出）；use-media-query 改指镜像；DesktopAuthProvider 补进
  types/hermes-connections；sdk-upstream 的 frozen ReadableAtom 补 eq；
  runtime-loader 的 os.notify 包装（string kind → NotificationKind 映射）。
- 新基线：**tsc 28**（0 缺失模块），vitest 103/1224 绿。

### 2026-12-02（八）**tsc 归零**：1308 → 0（全量移植批次完成）

最后一公里（28 → 0）的关键修法与模板，后续遇到同类直接照做：

- **宿主 SDK 面换真身**：`sdk/index.ts` 的 `createBudgetedLoop`/`LruCache` 直接
  re-export 镜像实现（宿主旧副本缺 keys()/新签名）；`Streamdown` 从别名
  MessageTextContent 换成真实 `streamdown` 包导出（0.15 的 props 兼容）；
  `resolveSiblingWsUrl` 宿主桩升级为上游 3 参签名（无 sibling 端点 = 明确抛错）。
- **组件 props 跟上上游新形状**：`ConnectionGlyph` 支持 `connection:{kind}` +
  `cloud` 类型；`sdk/message-text` 的 `MessageTextContentProps` 已含
  decorateText/media/previewOnly；`zoomable-image` 改指镜像 `dialog`（宿主
  dialog 缺 bodyClassName/chrome/overlayClassName）。
- **LruCache.keys()** / **composer-queue 的 LockManager 泛型显式 cast** /
  **windows openWindow 守卫** / **browser-saved-connection-oauth 从 registry
  回查 id**（宿主保存面只回 {registry}）。
- **镜像文件新鲜度**：shared-metrics/model-presets/model-status-label/
  sibling-ws-url/gateway-ws-url/renderer-loop-pause/lru-cache/zoomable-image/
  confidence 全量换新；`@/lib/renderer-loop-pause` 等宿主 stub 一律改指镜像。
- **i18n**：整目录同步后仅余单键补丁（skills.hub.picker*、plugins.enable/disable）。

**门禁现状（2026-12-02 定稿）**：`npx tsc --noEmit` = **0 错误**（hermes-mirror
历史基线 1308 已归零）；`npm test` = 103 文件 / 1224 全绿；`cargo test` 未动
（756 过 / 1 ignored）；vite dev HTTP 200。此后任何新增镜像文件按同配方
（缺失→vendor、漂移→指镜像真身、宿主缺→可选+feature-detect）维护。

### 2026-12-02（九）**实机白屏事故与修复：vite 别名的正确写法（必须背下来）**

- **事故**：上一批把 vite.config 的 alias 从对象改成“字符串子路径条目排前”，
  结果 `@hermes/shared/color` / `@hermes/shared/translucency` 在 vite 里解析
  失败（`Failed to resolve import ... Does the file exist?`）——启动链路
  （translucency-host）一挂，整个窗口白屏 = “软件没法打开”。
- **根因**：vite 的字符串 alias 是 `importee.replace(find, replacement)`：
  find=`@hermes/shared` 会把 `@hermes/shared/color` 拼成
  `.../src/shared/index.ts/color`；而 find=`@hermes/shared/`（带斜杠）在
  @rollup/plugin-alias 的匹配规则（exact 或 `find + '/'` 前缀）下**永远
  匹配不到**。vitest 的解析器恰好不同（能匹配带斜杠 find），所以测试绿、
  dev 白屏——**绝不能只靠 vitest 判断别名对不对**。
- **正确写法（vite + vitest 都适用）**：用**锚定正则**：
  `{ find: /^@hermes\/shared$/, replacement: .../src/shared/index.ts }`
  `{ find: /^@hermes\/shared\/(.*)$/, replacement: .../src/shared/ + '$1' }`。
  裸名与子路径用 `$`/`(.*)` 互斥；不要用带斜杠的字符串条目。
- **验证链**：vite dev 请求被改文件的转译结果（不是只看 HTML 200）+
  `npx vite build` 成功 + CDP 页面 DOM（app-shell/dv-groupview/侧栏文本）+
  截图。tsc/vitest 全绿不代表 dev 能跑。

### 2026-12-02（十）聊天显示补齐第一批（commit 6da5687）

按用户清单（聊天显示类：没有的补上、简易的补齐）：
- **富媒体嵌入已接线**：宿主 `components/markdown-text.tsx` 的 `a:` 组件对
  裸链接调上游 `detectEmbed` → `UrlEmbed`（YouTube/Spotify/Twitter/Instagram/
  TikTok/Vimeo/Maps/Pinterest）；`components/shiki/syntax-highlighter.tsx` 增加
  `svg`/`listing` 富围栏 → 上游 `SvgEmbed`/`ListingEmbed`（React.lazy 懒加载，
  mermaid 宿主原有）。
- **生图结果**：`tool-renderers.aui.tsx` 的 `generate_image` 分支在结果到达后
  直接渲染 `<img>`（从 result 的 url/image/dataUrl/path 提取），生成中维持
  `ImageGeneration` 脉冲占位。
- **视频直链**：markdown 裸链接 `.mp4/.webm/.mov/.m4v` → 原生 `<video>`。
- 核对结论（无需重复移植）：变更文件卡宿主 work-parts 已有 CodeDiff/
  ToolDiffStat；状态面板宿主 conversation-status-panel 已有；语音会话 UI 宿主
  已有 voice elements；Ask 卡宿主 ask-cards 为 pi ask_user 定制。
- 待接线/待评估：Clarify 升级（hermes pending/settled 数据面 vs pi ask_user）、
  plugin card（pi 无 post_card 数据面）、产物系统（全局+会话级）、语音增强
  8 模块。Setup-beat/theme-picker 依赖 hermes 的 setup/theme 工具，pi 无对应。

### 2026-12-02（十一）产物系统（全局+会话级）落地（commit 见下）

用户点名："产物移植过来，我还有会话级的聊天记录也是产物，一个全局，一个会话级"。
宿主对偶实现（不依赖 hermes preview store）：

- **`src/store/artifact-store.ts`**（新，zustand，记忆-only 照抄 hermes 语义）：
  身份 = (sessionId, slug[=kind:language:title])；同 slug 多版本（每产物 20 版、
  每会话 24 个上限）；相同 hash 不追加版本；transcript 是耐久副本、卡片渲染时
  重新注册（刷新后重建）。
- **检测**：复用上游 `lib/artifact-detect.ts`（HTML 文档 ≥160 字 / HTML 碎片
  ≥1200 / SVG ≥2000 / 代码 ≥48 行或 3000 字；mermaid/listing 等不参与）。
  `components/shiki/syntax-highlighter.tsx` 在线程会话上下文（useThreadSessionId）
  里检测：命中 → 渲染 ArtifactCard（点击=注册+选中+切「产物」视图），并 900ms
  防抖注册（流式只在停稳后落版本）。
- **面板**：`components/panes/artifacts-pane.tsx`——「全局 / 本会话」两档、
  列表（标题/类型/会话名/版本数/更新时间）+ 预览（code=CodePreview、html=
  sandbox iframe、svg=上游 SvgRenderer）；`main-view-store` 加 `'artifacts'`
  视图；侧栏「产物」入口从 available:false 改为真入口。
- 门禁：tsc 0 / vitest 1224 / vite build 通过 / 实机点「产物」两页签正常。

**待做（下一批）**：语音增强 8 模块（speech-text/tts-lease/voice-barge-in/
voice-client-direct/voice-level-meter/voice-playback/voice-stream/voice-tts-echo）
接入宿主 voice-live/auto-speak；Clarify 升级（hermes pending/settled 形态进 ask-cards）。

### 2026-12-02（十二）语音增强第一批：朗读文本清洗（commit 见下）

- `components/assistant-ui/speech-adapter.ts` 的 `speak(text)` 统一走上游
  `lib/speech-text.ts::sanitizeTextForSpeech`（去掉代码围栏/URL/文件名/表格转
  摘要），**自动朗读与手动朗读共用这一处**；清洗后为空 = 返回已结束 utterance
  （不读占位词）。
- 其余语音模块（tts-lease / voice-barge-in / voice-client-direct /
  voice-level-meter / voice-playback / voice-stream / voice-tts-echo）已在上游
  镜像里，待接线批次：需要和宿主 voice-live/auto-speak 的数据面逐项对齐
  （barge-in 要接 VoiceLiveSession 的电平分析；tts-echo 要接听写流；tts-lease
  要接朗读/对话互斥）。宿主现有 voice-live + stop-word 已覆盖基础实时对话。

### 2026-12-02（十三）产物系统按用户口径重做：全局（左栏，带筛选）+ 会话级（聊天记录钮）

用户纠正："产物系统做错了，左侧栏的和 hermes 一样，对话区的右上角有个聊天记录的
按钮是会话级的，两个样子一样的，但是全局的有人格和会话可以筛选"。

- `artifact-store` 增加 `viewMode: 'global' | 'session'` + `personaFilter` +
  `sessionFilter`；`setViewMode/setPersonaFilter/setSessionFilter`。
- **左侧栏「产物」= 全局页**：`ArtifactsPane` 全局模式，新增 **人格**（botsStore
  bot 名/标题）与 **会话**（sessionCatalog，先按人格收窄）两个筛选；同一列表 +
  预览（code=CodePreview / html=sandbox iframe / svg=上游 SvgRenderer）。
- **对话区右上角「聊天记录」= 会话级**：`components/layout/chat-history-button.tsx`
  从"消息摘要列表"改为**当前会话的产物列表**（同款行样式：类型/版本/时间/标题），
  点行 → 打开产物视图（会话模式）并选中；无产物显示"当前会话还没有产物"。
- 两个面共用同一个列表外观与预览数据源；差别只在筛选器（仅全局有）。
- 门禁：tsc 0 / vitest 1224 绿。实机待验（打开产物页应见人格/会话两个下拉）。

### 2026-12-02（十四）语音队列勘查：barge-in 依赖引擎协议（记录结论）

- 上游 `voice-barge-in.monitorSpeechDuringPlayback` 是**客户端自采麦克风**
  + MediaRecorder 的打断监视（onSpeech 要"立刻切播放"）。
- 宿主 `VoiceLiveSession` 只有 `speak`（把旁路文本发给引擎，音频由引擎回传）
  和 `setMuted`；**没有 interrupt / input_audio 打断事件**，客户端也没有在播的
  AudioBuffer 可掐。结论：barge-in 需要引擎侧协议（session.input_audio 打断或
  session.interrupt）或改由引擎自己处理，不是纯前端接线——下一轮先定协议归属。
- 已完成：speech-text 清洗（facaa37）、voice-tts-echo 回声抑制（592a3f7）。
- 其余可纯前端做的：tts-lease（朗读/对话互斥已有 guard，可补显式租约）、
  level-meter（面板电平，host analyser 已有数据）。

### 2026-12-02（十五）分叉锚点修 + 用户分叉删除 + 打断基线复位

- **分叉位置错误**（用户实报"点击不是从那个消息分叉"）：宿主 assistant 操作条的
  fork 目标此前是"本 assistant 之前最近的 user 消息"——hermes 的
  `onBranchInNewChat(messageId)` 是把**当前 assistant 消息 id** 交给 fork。
  已改为 `selfMessageId = s.message.id` + `entryIdFromMessageId(selfMessageId)`
  （user 序号/文本只留作无 entry id 的兜底校验）。
- **用户消息的 fork 按钮已删除**（hermes 只在 assistant 条有分支钮）。
- **打断基线复位**：gpt-live/moss-live 任一用户转写片段到达 → `notifyUserSpeech()`
  → voice-live-conversation 把 `spokenLengthRef = 0`（VAD/转写即视为打断，
  恢复说话不重念被打断的转述）。
- 门禁：tsc 0 / vitest 1224 绿。

### 2026-12-02（十六）语音队列收口结论

- **chained 模式的本地打断已存在于镜像真身**：`use-voice-conversation.ts`
  本来就 import `monitorSpeechDuringPlayback`（voice-barge-in）并在播报期开
  监听、trip 时砍 TTS（:411/:464/:533/:544）。宿主只要把该 hook 挂进 chained
  语音入口即可，无需自己写打断。
- gpt-live/moss-live 的打断走 vendor VAD + `notifyUserSpeech` 基线复位
  （5854686），与 hermes 同构。
- 语音队列剩余 = 纯可选增强（level-meter UI、tts-lease 显式租约），核心
  打断/回声/清洗已齐。

- **chained 挂载的前置缺口（2026-12-02 勘查）**：`voice-live-panel.tsx:154`
  对 chained 是"没有语音"的诚实报错；镜像 `useVoiceConversation` 的播报/听写
  走 `lib/voice-stream` / `lib/voice-playback` 的 `hermesApi`（gateway REST），
  宿主只有 Tauri IPC——挂载前需要一个 api 适配层（或给 host 端做 IPC 版
  STT/TTS）。不是纯 UI 挂载。

### 2026-12-02（十七）Clarify 升级方案勘查（下一轮的施工图）

- 目标：宿主 ask-cards（pi ask_user 数据面）换成 hermes 的 clarify 交互形态
  （多问题块 + 选项字母快捷键 + 自由文本 + 确认）。
- 可复用面：`clarify/core/question-block.tsx`（QuestionBlock）几乎纯组件——
  props = ClarifyQuestion + 选择回调；依赖只有 Textarea/useI18n/cn/类型。
  `clarify/parse.ts::readClarifyArgs/readClarifyResult` 可解析工具 args/result。
- 耦合点（需适配，不走 mirror store）：pending.tsx 顶层绑
  `$gateway`/gateway-reconnect/notifications；宿主用自身 askBridge 数据与
  sdk/answer 通道，故采用"只搬 core 交互件 + host 薄壳"（不是整文件复制）。
- 顺序：1) host ask-cards 内嵌 QuestionBlock（ask_user 的 questions 映射成
  ClarifyQuestion）；2) 确认条用 clarify/core/confirm-bar 形态；3) 键盘快捷键
  （submit-shortcut）接入。密而不繁，控制器仍是 ask-cards 现有状态机。

### 2026-12-02（十八）Clarify 卡落地：ask-cards 换 clarify core 交互件（施工图执行）

- **施工图（十七）已执行**：`src/components/assistant-ui/ask-cards.tsx` 重写为
  薄壳——交互件逐字用镜像 `clarify/core/*`（`QuestionBlock` / `ChoiceButton` /
  `ClarifyConfirmBar` / `useClarifyKeys` / `submit-shortcut`），控制器仍是
  原 ask-cards 状态机（per-question `{choices, draft}`、selected 与 other
  各自独立、取消 = `dismissed:true`）。**不是**整文件复制 pending.tsx：它绑
  `$gateway`/gateway-reconnect/notifications，宿主没有。
- **映射抽成纯函数** `ask-map.ts`（node 可测）：pi 选项
  `{label, description?}` → clarify 展示串 `label\n描述 (+ (Recommended))`，
  `labelByDisplay` 在提交时映射回**原始 label**（plugin 的 selected 必须是
  标题，不能带描述）；`multi` 只在有选项时成立；缺 id 合成 `q0…`。
- **键盘语义**（上游同款）：A.. 字母/1..N 选中、方向键移动（单选移走即清
  选择）、Enter 提交（有未答单选时跳过去）、Cmd/Ctrl+Enter 强制提交；
  `data-clarify-choices` 恒输出（含 0），`visibleClarifyCard` 能解析到卡片，
  输入框聚焦时 hook 让路（`isForeignKeystroke`）。
- **i18n 上下文**：AskCards 在自身子树挂 `I18nProvider configClient={null}`
  （语言 = `hostLocale()`，与 plugin-pane/cron-pane 同一份 `mirach:locale`
  判定）；主 thread 根没有 Provider，不挂会 `useI18n` 返回 undefined 崩。
- **令牌**：补 `--conversation-base-line-height: 1.375rem` /
  `--conversation-line-height`（上游 formulas）到 `hermes-tokens.css`——
  QuestionBlock 用 `leading-(--conversation-line-height)`，宿主此前没有。
- **dev 调试入口**：`ask-bridge.ts` 在 DEV 且 `typeof window !== 'undefined'`
  时挂 `window.__askBridge`（HMR 后模块 URL 带 `?t=`，页面里再 import 会拿到
  另一个 store，注入不可见；vitest node 环境靠 typeof 守卫）。
- **实机（CDP 9223，主窗真实 DOM）**：注入挂起项 → 卡渲染 1 题/2 选项/
  A·B 徽标/自由文本行/确认条（`E:\Temp\bootstrap-choice.png` 同目录的
  `ask-card.png`）；按 `A` 选中第一项、`Enter` 提交 → `pi_ask_response`
  收到的 selected = `["前端"]`（裸 label，非展示串）；多选卡两行
  `aria-pressed=true`、确认钮解禁、跳过发 `dismissed:true`。
- 门禁：tsc 0 / vitest **1231**（新增 `ask-map.test.ts` 4 条 +
  `ask-cards.render.test.tsx` 3 条 SSR 冒烟 / 共 105 文件）。

### 2026-12-02（十九）工具审批不再叠加成看不见的模态队列（按会话内联栈）

- **旧实现的三个病**（用户："工具审批怎么能叠加，好几个叠加审批叠加到一起
  什么问题？"）：① 全局 `approvalStore.items` + `fixed inset-0` 模态只渲染
  `items[0]`，并行工具的多条审批静默堆在模态后面（无总数、无剩余清单）；
  ② 任意**后台会话**的审批都盖住前台，用户对着看不见的上下文按「允许」；
  ③ 刷新/换窗即丢卡（工具只能等满 600s 被按拒绝处理）；失败也只
  console，卡片已被移除。
- **现在 = hermes `PendingApprovalStack` 的宿主最小形态**：
  - `approval-queue.ts` 按 **sessionId 分桶**（事件 payload 一直有
    `session_id`，旧 UI 丢了）；`reconcile` 以后端全量为准剪残留，应答
    在途的 id 有宽限。
  - `approval-stack.tsx` 挂在每个 thread 的 footer（scoped 分栏也挂，
    `ApprovalStack` 在 `!scoped` 门之外）：队首一张 + `第 1 / N 个` +
    剩余工具清单；会话 id 归一与 composer 同一条（pane 提供优先，
    占位 id → null）。
  - 引擎模态整体删除（`engine-bridges.tsx` 只留事件监听 → enqueue +
    OS 通知）。
  - 侧栏会话行 lead 圆点在待审批时换成 amber 脉冲点
    （`data-slot="aui_thread-list-item-approval"`，优先级高于 running/
    unread）——后台会话也能看见。
  - 会话删除时 `approvalQueue.clearSession(id)`。
- **Rust 补拉面**：`pi_approvals_pending`（`id/session_id/tool/args/
  created_ms` 全量投影，1.5s 对账）——只有 oneshot 表时刷新即失忆；
  decision/超时/事件发送失败都清元数据。单测
  `pending_approval_meta_tracks_and_forgets`。
- **实机（CDP）**：并行两 bash → 第一张内联卡（无模态）→ 允许后同一位置
  换第二张 → 两条命令都执行、收尾「两条命令已并行执行完成」；注入两条
  假审批 → `第 1 / 2 个` + 剩余清单；给**非活动会话**注入 → 前台无卡、
  该会话行 amber 点、其他行不动。
- **未移植（如实）**：hermes 的 CardStack 滑动拒绝、审批键位
  （approval-keys）、"本会话/永久允许"档位（引擎 gate 目前只回 allow/
  deny）。
- 门禁：tsc 0 / vitest **1236**（新增 queue 5 条）/ cargo test 770 过 / 1
  ignored（新增 1 条 pi_engine_bridges 元数据用例）。

### 2026-12-02（二十一）网关子页撤回：核心连接保持一页、名字不变

- 用户实测后定稿："还是改回之前的显示吧，名字不要变，在一页就行了。" 已
  `git revert 14b8df0`：导航改回「核心连接」（无子项）、`GatewaySettings`
  回到无 view 参数的单组件、连接表单与连接注册表同页（两张岛卡）。
- 保留结论备查：hermes 的 `gateway` 确有 `connection` / `devices` /
  `managed-updates` 三个子页（`other-subpages.ts`）；若以后恢复，直接把
  `14b8df0` 的 `managed-updates-settings.tsx` / `store/managed-updates.ts`
  拣回来即可（宿主仍缺 `connections.updateManaged` 引擎）。
- 实机：导航只剩「核心连接」、header 同名、`#gateway-connection-page` 与
  `#gateway-connections-registry` 同屏。门禁：tsc 0 / vitest 1236。

### 2026-12-02（二十二）真模型端到端补测：工具形状 / 图片理解 / 压缩 / 成本

- 本轮把待办 1「真模型端到端」中不需要外部条件的四项跑完（真实 BBT
  `deepseek-v4.1-flash`、真实审批与文件）：
  - **工具真数据形状**：bash 执行后卡片渲染「已执行 2 命令 / 执行成功，输出：
    shape-test-123」与结果代码块（`aui_work_summary` 族），非占位文。
  - **图片理解**：`public/brand/logo.png` 经附件通道（照片 data URL 块）发送，
    模型答「蓝底圆形头像风格的白描插画……只有蓝白两色」——图片块真到达
    provider。为 CDP 验证补了 dev 口 `window.__attachPath(path)`
    （`attachments.ts` 抽出 `attachmentFilesFromPaths`，与原生选择器同一套
    校验/预读；生产路径不变）。
  - **压缩真触发**：短会话（27K < keep_recent 窗口）压缩是**空摘要**
    （"No conversation content was provided"）——引擎语义，不是 bug；换
    5MB / 42 万 tok 的长会话 `pi_compact` 得到真实 `## Goal …` 摘要
    （tokensBefore 422,995、耗时 ~296s、字幕条出现「上下文已压缩」）。
  - **成本真数字**：`pi_usage_snapshot.costUsd` 一直在算但**页面从没渲染**
    （`formatCost` 是死代码）。Usage 页概览条补第 6 格「累计成本」（价目
    来自 models.json 的 cost；未配价目如实 `$0`），实机显示 `$0`。
- **thinking 流式仍未验成**：现有可用通道只有 deepseek flash（无 reasoning
  帧）；models.json 里的 `qwen3.8-flash-next` 实测 503
  `model_not_found (No available channel …)`，BBT 该分组没有这个模型。要验
  thinking 需换一个真推理模型并更新 models.json。
- 门禁：tsc 0 / vitest 1236。

### 2026-12-02（二十三）链式语音（chained）接通：音频 REST 适配 + hook 挂载

- 施工前置（AGENTS 十六：chained 挂载要 gateway REST 适配层）已做：
  - Rust `pi_voice_chained.rs`：`/api/audio/speak`（OpenAI `audio/speech`
    → data URL）与 `/api/audio/transcribe`（multipart → `audio/transcriptions`
    → text）。凭据链与 GPT-Live 相同（`voice.gpt_live.api_key` →
    `OPENAI_API_KEY`，base_url 同源），key 不进前端；模型/音色可用
    `voice.chained.{stt_model,tts_model,tts_voice}` 覆盖（缺省
    gpt-4o-mini-transcribe / gpt-4o-mini-tts / marin）。失败 Err 带状态码与
    响应片段；3 条单测（data URL 解析 ×2 / 配置默认值）。
  - 桥 `ROUTES`：`GET /api/audio/voice-config` 如实回 relay（不再 404
    触发「端点不存在」），speak/transcribe 转 IPC。
- 前端：`voice-chained-store` + `voice-chained-conversation`（镜像
  `useVoiceConversation` 真身挂载——打断/回声抑制/转写清洗/VAD 全在镜像里；
  onSubmit = `aui.thread.append`，STT = blob→dataURL→IPC，回复驱动 =
  `pendingResponse`）。列头语音钮 chained 分支先查
  `pi_voice_chained_status`，无 key 时红卡明说；字幕条
  `VoiceChainedPanel`（相位/静音/结束）挂 composer 上方。
- **顺手修真 bug**：`hermes-mirror/lib/voice-level-meter.ts` 引用的
  `voice-level-processor.ts`（AudioWorklet）在裁剪时丢了——一挂
  `useMicRecorder`，Vite import-analysis 直接 500，整页白屏
  （vite-overlay: "Failed to resolve import …?worker&url"）。已从上游逐字
  拷回。
- **实机（诚实路径）**：`pi_voice_chained_status` = unavailable + reason；
  speak 路由到达 Rust 并回「需要 OpenAI API key」；点语音钮（mode=chained）
  出现红卡「链式语音需要 OpenAI API key（设置 → 语音）」。**本机没有
  OpenAI key**，有 key 后的真语音往返还没跑；测试后 mode 已还原为
  moss-live（用户原有可用配置）。
- 门禁：tsc 0 / vitest 1236 / cargo test 773 过 1 ignored。

### 2026-12-02（二十四）语音收尾：tts-lease 端点 + 链式电平条

- `/api/audio/tts-lease`（hermes `POST /api/audio/tts-lease` 的对偶）：宿主 TTS
  是远端 OpenAI、没有本地模型驻留表 → 如实 `action:'noop'`、`leases:null`，
  租约信号照收（镜像 `tts-lease.ts` 的去重/串行逻辑原样可用；宿主目前只有
  镜像 composer 会调，未来接 read-aloud 时零改动）。
- 链式字幕条补**麦克风电平**：`useVoiceConversation` 本来就返回
  `levelStore`（AudioWorklet 电平），条上在 `status==='listening'` 时渲染
  轨道 + 绿色填充（`data-slot="voice-chained-level"`）。实机：强制 active →
  条出现、状态「聆听中」、电平随环境声在 1%~2% 间变化（真数据）。
- dev 口 `window.__voiceChained`（CDP 翻开关；无 key 时也能验 UI——按钮的
  就绪检查只在按钮分支里）。
- 门禁：tsc 0 / vitest 1236。

### 2026-12-02（二十五）用量成本闭环：价目编辑器 + 快照多根聚合

- **价目编辑**（用户无 key 轮次的替代项）：设置 → 模型 → 自定义端点的编辑
  表单新增「价目」四项（输入/输出/缓存读/缓存写，$/1M tokens），只写默认
  模型条目的 `cost`（serde 要求四项齐全——未填沿用旧值，再缺补 0）；留空
  不写。使用统计「累计成本」即按此累计。
- **真 bug：用量只扫 `%USERPROFILE%\.rpi\sessions`**。工作区 `.rpi/sessions`
  与 `profiles/*/sessions` 的会话整个不在统计里（实测：价目生效后引擎在
  会话里写了 `cost.total=0.0006`，页面恒 $0）。`pi_usage::session_roots()`
  改为多根聚合（env 覆盖仍优先；否则 user-home 树 + 本体 sessions +
  每个具名环境 sessions），同文件去重。修后同一份数据页面读到
  `累计成本 $0.05`、总量 450M / 模型 7.8M。
- **成本链路实测**（BBT/deepseek 配 2/8 示例价，模型配置在**进程启动时**
  加载——改价后必须重启宿主）：真 turn 的 usage.cost 由引擎算出
  （input 287 tok → $0.000574，output → $0.000024），快照/页面如实累加。
- 门禁：tsc 0 / vitest 1236 / cargo test 773 过 1 ignored。

### 2026-12-02（二十六）宿主壳 i18n 第一块：基础 + 左栏入口 / 设置导航

- 宿主界面原先全硬编码中文（`ui-prefs.ts` 头注亦如此写）。本轮建了宿主
  字典 `src/i18n/host.ts`：键 = 中文原文，`hostT(key)` 按 `mirach:locale`
  取 zh/en（zh-CN 外一律英文，未收录键原样返回）；`useHostT()` 订阅
  `mirach:locale-changed`（`setLocalePref` 新增派发）与跨窗口 storage，
  语言切换即时重渲染。
- 已迁移面：左栏入口条五项（新建会话/技能与工具/消息平台/产物/定时任务）、
  设置导航的组标题与全部项/子项标签、右栏 inset 标题、插件空态行。
  常规页语言行的生效范围说明改为如实（其余页面文案仍中文，按页续翻）。
- 镜像区文案不动：仍由镜像 i18n（`I18nProvider`）负责，宿主字典只服务
  宿主自有 chrome。
- 门禁：tsc 0 / vitest 1239（新增 hostT 3 条）。

### 2026-12-02（二十七）i18n 第二块：聊天输入与开场文案

- 字典新增 10 键：输入框占位（「输入消息，/ 指令，@ 成员…」/排队提示）、
  发送/停止生成/排队消息/添加附件/消息输入、附件失败前缀、两种开场
  （「有什么可以帮你的？」/「说点什么开始吧。」）。
- 迁移点：`composer-wired.tsx`（placeholder + 四个 aria/title）、
  `thread.aui.tsx` 两个空态欢迎组件（本体粒子 / 机器人脸）。
- **实机注意**：HMR 会先应用「用了 t 的模板」后应用「新增的 const t」，
  中间态报 `t is not defined` 进错误边界——`touch` 源文件强制重变换并
  reload 即恢复（不是代码错，tsc 是绿的）。
- 实机（en）：placeholder = "Message, / commands, @ members…"、机器人口
  空态 = "Say something to get started."、发送/附件 aria = Send / Add
  attachment；切回 zh 恢复。
- 门禁：tsc 0 / vitest 1239。

### 2026-12-02（二十八）i18n 第三块：侧栏段头/搜索/新建 + 时区默认项

- 字典新增：置顶 / 会话 / 结果 / 搜索会话 / 使用设备时区。迁移
  `thread-list.aui.tsx` 三处段头（置顶、会话、结果）、搜索 aria+placeholder、
  段头新建 aria/tooltip；常规页时区默认项文案。
- 实机（en）：段头 = Pinned / Chats，搜索 aria/placeholder = Search chats，
  新建按钮 aria = New chat；切回 zh 恢复。
- 同一 HMR 中间态陷阱复现（`t is not defined`）：`touch` 源文件 + reload
  即恢复（见（二十七））。
- 门禁：tsc 0 / vitest 1239。

### 2026-12-02（二十九）i18n 第四块：排队面板 / 审批卡 / 语音错误卡

- 字典新增 19 键：排队面板五个 label（`N 条排队` 拼接、发送时机、移除、
  立即发送、退回修改）、引擎审批卡（需要审批/工具想执行一次操作。/允许一次/
  拒绝/第/个）、扩展审批卡（扩展请求/批准/拒绝/取消）、语音错误卡
  （语音通话失败/知道了）。
- 实机（en）：审批卡 = "APPROVAL NEEDED / A tool wants to run once. /
  Allow once / Deny"；切回 zh 恢复。（注入前确认已打开会话——草稿
  占位 id 下 stack 不渲染。）
- 门禁：tsc 0 / vitest 1239。

### 2026-12-03（三十）i18n 第五块：活动状态面板分区标题

- 字典新增 10 键（状态 / 展开状态 / Git 工具 / 更改 / 进程 / 目标 /
  会话计划 / 计划 / 终端 / 智能体）；`conversation-status-panel.tsx` 用
  模块级 `T`（主组件每渲染同步 hostT）包住分区标题、胶囊文案与展开钮。
- 注意：`L` 里既有字符串也有函数值（`goalIteration(n)` /
  `agentsRunning(n)` 等）——`T(L.x)` 只适用于字符串，函数值保持
  `L.x(n)` 调用（本批踩过一次，tsc 会抓 TS2349）。
- 当前会话无 todo/git 数据时面板收成隐藏态，英文实测暂未取到（tsc +
  vitest 覆盖）；有状态数据时分区标题走 T。
- 门禁：tsc 0 / vitest 1239。

### 2026-12-03（三十一）i18n 第六块：停止横幅 / 错误行 / 引擎等待 / 重试行

- 字典新增 7 键：已停止、运行出错、会话打开失败、正在准备会话（引擎载入中）…、
  模型请求失败，/s 后自动重试（第/ 次）三段拼接。
- 迁移：StoppedRunRow（reason）、RunErrorRow（title）、EngineAttachHint、
  LiveRetryRow（label）。官方 StoppedRun 元素内的 Continue/Discard 本来就是
  上游英文键，不归宿主字典。
- 实机（en）：发消息 → 停止钮 = "Stop generating" → 横幅 = "Stopped"；
  切回 zh 恢复。
- 门禁：tsc 0 / vitest 1239。

### 2026-12-03（三十二）i18n 第七块：设置小节标题（28 个）

- 字典新增 28 个 set-sub-title 键（偏好 / 启动与窗口 / 电源与快捷键 / 链接 /
  智能体限制 / 数据存储 / 引擎网络 / 终端执行 / 思考与推理 / 消息队列 /
  重试 / 记忆层 / 上下文 / 原始配置 / 会话存储 / 完成提示音 / 密码库 /
  新增条目 / 密码管理器 / 全局快捷键 / 固定快捷键（只读）/ 运行信息 /
  工具集 / 技能 / 加载诊断 / 编辑端点 / 添加端点 / 引擎实现…）。
- 迁移点：settings-overlay 全部 h4 小节标题、updates/skills-tools 页标题、
  providers 的编辑/添加端点标题（各自挂 useHostT）。
- 实机 en：常规页标题 = Preferences / Startup & window / Links / Agent
  limits / Data storage；引擎页 = Engine network / Terminal execution。
  未覆盖：engine-settings 的 `G.endpointTitle`（AG-UI 端点，走组件常量）。
- 门禁：tsc 0 / vitest 1239。

### 2026-12-03（三十三）品牌收口：UI 文案里的 Hermes 全部换成 Mirach

- 用户："把hermes都换成mirach啊"。替换范围 = **用户可见文案**，不动代码
  标识与真实路径：
  - 镜像 i18n 目录 `zh*/en*.ts` 的 `Hermes/HERMES` → `Mirach`（718 处）；
    i18n 的键名同步（updateHermes / uninstallHermes / requiresHermes /
    sshHermesPath* / historyHermes / startingHermesDesktop 等 12 个键连同
    types*.ts 与调用点一起改名，避免 catalog/types 失配）。
  - 类型 `HermesApiRequest` / `HermesConnection` / `HermesGateway` →
    `Mirach*`（73 处 + 24 文件），shim/global 与 client 全链一致。
  - 宿主可见串：`（hermes 默认）`×4、安装浮层日志路径
    `%LOCALAPPDATA%\MirachHarness\logs\`、主题名「经典 Mirach」、镜像
    constants/client 的错误文案。
  - **保留**真实数据面名：`.hermes`/`~/.hermes` 路径、`hermes-mirror` /
    `hermes-shim` 目录名、`window.hermesDesktop`、`HERMES_*` 环境变量名。
- 实机（设置 → 核心连接）：本地网关「启动私有 Mirach 后端」、SSH
  「Mirach 会通过 SSH…」、注册表「每个 Mirach 网关 / Mirach Cloud」。
- 门禁：tsc 0 / vitest 1239。

### 2026-12-03（三十四）死代码拆除第一批：不可达文件 151 个

- 方法：临时脚本从唯一入口 `src/main.tsx` 做 import 可达性闭包（含静态 /
  动态 import、`@/`、`@hermes/shared`、`@hermes/plugin-sdk` 别名），不可达
  的 `.ts/.tsx` 即候选；`.d.ts`、worklet（`voice-level-processor.ts?worker&url`
  带 query，脚本会误判）保留。
- 删除 151 个不可达源文件（约 2.7 万行）+ 8 个随之失效的测试：
  · `components/assistant-ui/elements/` 77 个未被引用的展示件（activity-graph
    / agent-card / chart / data-table / tool-call 等——现役 UI 走的是
    `thread.aui` 自有件与 assistant-ui 官方件）；
  · `components/motion/` 15 个未挂载动效件与 `components/ui/` 8 个未用 shadcn
    件、`components/icons/github.tsx`、`panes/review/churn-bar.tsx`、
    `shiki/{highlight-cache,shiki-block,shiki-plain}`；
  · `hooks/` 2 个、`lib/` 8 个（agent-protocol / channel / browser-transport /
    presence-gate 等）、`hermes-shim/lib/keybinds` 与 3 个未接线 store；
  · `shared/` 9 个、`sdk-upstream/runtime.ts`、i18n 的 intro-de/es/fr/ja/zh-hant
    与 backend-packs（语言只剩 en/zh）、`contrib/mirach-connections/
    connections-registry.tsx`（设置页删除后无引用）、bot 测试工具 4 个。
- 复跑可达性：仅剩 4 个特殊文件不可达（上面保留项）。`tsc` 0、`vitest`
  104 文件 / 1202 过（-8 文件 / -37 条：都是被删代码自己的测试）。
  实机 reload 后界面正常、无模块 404/500。
- 未动：镜像的 `*.test.*` 仍有 123 个不在 vitest include 里（上游环境用例），
  它们被 tsc 类型检查，作为对照文档保留；下一步按「更新但未接线」清点，
  会连带删其测试。

### 2026-12-03（三十五）死代码拆除第二批：运行时不可达 393 个文件

- 第一批（三十四）的图是「编译可达」，把 `import type` 边也算数——`app/contrib/
  types.ts` 这类**类型枢纽**把整棵 ChatBar / 命令中心 / 模型菜单只以类型身份
  挂在活代码上（TS 编译后根本不打包）。第二批改用**运行时图**（剔除
  `import type` 与 `export type ... from`，保留动态 import），并把「仅被活文件
  类型引用」的目标做闭包保留，再删。
- 先剪三个类型枢纽：`app/chat/index.tsx`（ChatView）、`app/chat/sidebar/
  index.tsx`（ChatSidebar）、`app/chat/composer/index.tsx`（ChatBar）+
  `use-busy-input-mode.ts`；`app/contrib/types.ts` 重写成只剩
  `GatewayRequester`（`use-background-sync` 真运行时需要）。
- 删除 393 个运行时不可达文件（约 8 万行）：ChatBar 子树、命令中心、模型菜单
  面板、overlays 未被挂接的页面、store/lib/i18n 未消费件、themes 多皮肤等。
  被删测试 123 个从 git 恢复后筛选（其源仍在的留下），最终 vitest 104 文件不降。
- **恢复 3 个被误判的特例**（脚本覆盖不到）：`voice-level-processor.ts`
  （`?worker&url` query）、`translucency-host.ts`（main 的纯副作用 import
  在早期正则里漏掉）、`vite-env.d.ts` / `sdk/novnc-shim.d.ts`（ambient）。
- 第三遍复跑：仅剩 4 个保留特例；另有 229 个「仅被活代码类型引用」的文件
  按闭包保留（store/lib/i18n types 等），要再删需先把消费方改成局部类型。
- 门禁：tsc 0 / vitest 104 文件 1202 过 / 实机 reload 正常（真机发消息、
  设置页、语音条均在位）。

### 2026-12-03（三十六）令牌对齐：补 5 个 hermes --ui-*，悬停/选中改用 hermes 公式

- 用户："看我的令牌和 hermes 的 ui 令牌，补起我的，把悬停和选中高亮的颜色
  换成 hermes 的。" 对 `apps/desktop/src/styles.css` 全量 token 名做集合差：
  宿主缺 5 个，已按上游原式补进 `hermes-tokens.css`（light）并在
  `tokens.css` 暗色块做上游同位覆盖：
  `--ui-sash-hover-border`（accent 18% + stroke-tertiary）、
  `--ui-sash-hover-background`（accent 6%）、`--ui-tab-hover-darken`
  （2.5%，暗色 6%）、`--ui-widget-surface-background`（editor，暗色 88%+#000）、
  `--ui-chat-bubble-opaque-background`（editor）。
- `--hover-wash` / `--select-wash` 由固定灰 blue rgba 改为上游
  row-hover / row-active 公式（`ui-accent` 4%/8% + `ui-base` 3%/5% 的
  color-mix；主题 mix 令牌已有）。实际悬停 ≈ 蓝 6.9% alpha、选中 ≈ 12.6%。
- 卸载空目录 18 个（上一批删除留下的骨架）。门禁：tsc 0 / vitest 1202。

### 2026-12-03（三十七）i18n 第八块：引擎页（端点/令牌/状态）

- 字典新增 13 键（AG-UI 端点 + 说明、连接状态、监听地址、协议版本、访问
  token、显示/隐藏 token、复制端点/token 与两条复制成功、加载中…）。
  engine-settings 的 `G` 常量经 `t(G.x)` 输出。
- 实机 en：标题 = "AG-UI endpoint"、说明整段英文、字段名/按钮全英文；
  「已连接 / 启动与连接」等动态与说明段仍是中文（下一批）。
- 门禁：tsc 0 / vitest 1202。

### 2026-12-03（三十八）i18n 第九块：引擎连接态与启动入口

- 新增 5 键：已连接 ✓ / 引擎随应用启动并在本机监听… / 启动与连接 /
  已打开选择提示 / 浏览器直开只读说明。engine-settings 全部走 t()。
- 实机 en：连接状态 = "Connected ✓"、说明段英文、按钮 = "Startup &
  connection"；切回 zh 恢复。
- 门禁：tsc 0 / vitest 1202 / cargo test 773 过 1 ignored / cargo check 0 错。

### 2026-12-03（三十九）v0.1.14 发布（含本轮全部改动）

- 版本 0.1.14（package/lock、tauri.conf、Cargo.toml/lock）。构建带签名：
  `TAURI_SIGNING_PRIVATE_KEY=%USERPROFILE%\.tauri\mirach-updater.key` +
  `npx tauri build --config src-tauri/tauri.prod.conf.json --config
  '{"build":{"beforeBuildCommand":"npx vite build"}}'`——产物 121,695,508 B，
  `.sig` 448 B。
- 发布走 GitHub API（gh 不在 PATH；token 经 `git credential fill` 取，
  不落盘）：release `v0.1.14` 三件套 = setup.exe + .exe.sig + latest.json
  （签名原样，url 指向 release 资产），API 回读 latest.json 校验通过；
  `git push origin main` 成功（SSH）。
- 本机静默安装到 `G:\MirachHarnessTest2` 复验：FileVersion 0.1.14、启动
  出窗、Responding、无 crash.log（提示：bash 直跑 .exe /S 会卡在可见窗口，
  用 `powershell Start-Process -Wait -ArgumentList '/S','/D=...'`）。
- 门禁（发布前）：tsc 0 / vitest 104 文件 1202 过 / cargo test 773 过
  1 ignored / cargo check 0 错。

### 2026-12-03（四十）状态行补齐 ZCode 件：子代理瓦片脸 + 运行时刷新 + 跨环境 cwd

- 用户："从 zcode 复制的，几个文件变更和子智能体的胶囊没复制完吧，git 是假的。"
  对 ZCode 4.0 真源补齐三处：
  - **子代理瓦片脸**（`components/workflow-timeline/WorkflowAgentFace` 逐字
    移植到 `components/workflow-agent-face/`：face.tsx + motion.ts + 
    `styles/workflow-face.css`，`faceState` 的 StepRunStatus 改为本地
    FaceRunStatus）。智能体分区行头像由 BotIcon 换 WorkflowAgentFace
    （`status="running"`，名字散列身份色），摘要胶囊的纯子代理图标换
    `SubagentCollectionIcon`。
  - **运行时刷新**：git 变更与本任务摘要加入跑轮 2s 轮询（此前跑轮期间
    数字停住，用户读成"假"）；ZCode 是 file watcher 推送，宿主用轮询补。
  - **跨环境 cwd**：面板 cwd 在 catalog 作用域没有活动行时回落到
    `sessionsIndex` 的 cwd——跨配置档案打开会话（sidebar 只装当前 profile）
    时 git 分区/胶囊此前整个为空。
- 计数文案对齐：纯子代理 "N 运行"、混合后台 "N 后台"（ZCode
  runningAgentsValue / runningBackgroundTasksMiniValue）。
- 实机（G 工作区会话）：状态行显示「待处理 1/27 · 5 个文件变更 +26 −5 ·
  活跃中」，git 数字与 `fs_git_diff_stat` 一致。
- 门禁：tsc 0 / vitest 1202。

### 2026-12-03（四十一）v0.1.15 发布（状态行补齐批）

- 0.1.15：状态行子代理瓦片脸/轮询刷新/跨环境 cwd 三处修复。构建同前一版
  签名流程（121,699,520 B + 448 B sig），GitHub API 发布 tag `v0.1.15`，
  三件套上传并回读 latest.json（version=0.1.15）通过；main 已推送。
- 本机静默安装 `G:\MirachHarnessTest2`：FileVersion 0.1.15、启动
  Responding、无 crash.log。
- 门禁：tsc 0 / vitest 1202。

### 2026-12-03（四十二）活动胶囊计数/图标对齐 + 瓦片脸冒烟测试

- 活动胶囊不再固定「活跃中」：纯子代理 = SubagentCollectionIcon + `N 运行`，
  有终端作业 = ActivityIcon + `N 后台`（ZCode runningAgentsValue /
  runningBackgroundTasksMiniValue 同词）。实测跑 bash 显示「1 后台」。
- `workflow-agent-face/face.test.tsx` 3 条 SSR 冒烟（运行态扫描表情、身份色
  变量、集合图标 idle）。
- 门禁：tsc 0 / vitest 105 文件 1205 过。

### 2026-12-03（四十三）i18n 第十块：版本与更新页

- 更新卡/运行信息/数据目录全量接字典（31 键，含动态状态：当前版本、
  发现新版本、下载中、检查/安装失败前缀），statusText 用 hostT、JSX 用 t。
- 实机 en：Not checked yet / Check for updates / Update channel / Runtime
  info / Data directory 等全英文；切回 zh 恢复。
- 门禁：tsc 0 / vitest 105 文件 1205 过。

### 2026-12-03（四十四）四件实报修复：安装覆盖 / 文件树跟随 / bot 技能本地 / 加号菜单

- **安装器"没生效还是旧的"**：静默安装/PREINSTALL 不杀进程，旧 exe 被锁
  覆盖一半；`hooks.nsh` 新增 `NSIS_HOOK_PREINSTALL` `taskkill
  /IM mirach-harness.exe`，POSTINSTALL 同时写开始菜单快捷方式（`$SMPROGRAMS`
  指向 `$INSTDIR`，与桌面幂等）。
- **右侧文件树钉在 G 盘**：`syncWorkspaceRootForSession` 只认 catalog 行，
  跨 profile 会话没有行就保持旧树。回落到 `sessionsIndex` 的 cwd；New Chat
  跟随 `pendingCwd`、无则保持。实机：切到 C:\ 用户会话树跟 C:，切回 G 会话
  跟 G:\mirach-harness。
- **配置 bot 时的技能页还是旧的**：`skills-hub.tsx` 从远端 docs iframe +
  搜索回退改为**本地清单**（`pi_skills_search`，与主区同源，按 bot profile
  读 installed；`pi_skill_install/remove` 带 profile 写该 bot 的 home）。
- **输入框加号**：从"直接开文件对话框"改为 hermes `+` 菜单子集——文件… /
  文件夹…（目录选择后插入 `@路径`）/ 图片… / 粘贴图片（剪贴板位图）/
  URL…（prompt 插入）/ 提示词片段…（上游三条原文子菜单）/ 分隔线 /
  压缩上下文（运行中禁用）；`SessionMaintenanceBar` 与上方"压缩上下文"
  整条删除。实机菜单八项齐全。
- 门禁：tsc 0 / vitest 105 文件 1205 过。

### 2026-12-03（四十五）布局宽度稳定：面板栏取消上限 + 开关栏稳定器

- 用户：关闭一个栏左侧栏自己变最宽（撞 400 max）；面板栏本该无宽度限制；
  开关栏时其它栏宽度乱跳。
- **面板栏上限全部撤掉**：`column-ops` 的 factory open 锚、`ensurePanelsAnchor`、
  `normalizeColumns` 的 panels 分支、`open-page-actions` 的 files/terminal
  addPanel 均改 `maximumWidth: NO_MAXIMUM`（左栏仍保留 `RAIL_MAX_WIDTH`）。
  实机程序化拉到 600 通过（旧 max 400 会被夹回）。
- **开栏也要钉宽**（此前只有关栏钉）：末签关闭后再开面板 = dockview 比例
  摊分，实测左栏被顶到 400、新面板栏分到 533，且在稳定器启动前就被
  `onDidLayoutChange` 记成新目标。现在 `onDidAddPanel`：panels 域且
  `panelsHidden` 仍为 true（= 整栏从关闭态重建）先把 panels 目标宽复位到
  `panelsRailDefaultWidth()`，随后 `stabilizeRailWidths()`；任何 left/panels/chat
  增删都进稳定器（splitBusy 挡住期间的布局记账）。
- 实机（真实 `openPagePanel`，非裸 addPanel）：关闭全部面板前后
  left=300 不变；重开后面板栏回到默认 300、left 仍 300；600 宽关闭后重开
  也回 300。裸 `addPanel` 不带 position 会落进活动组（bots），不能当开栏
  验证面。
- 门禁：tsc 0 / vitest 105 文件 1205 过。

### 2026-12-03（四十六）v0.1.16 发布（四件实报修复 + 布局稳定批）

- 0.1.16：安装覆盖先杀旧进程/开始菜单、文件树跟随会话、bot 本地技能
  清单、加号 hermes 菜单、面板栏无上限与开关栏钉宽。签名构建
  121,704,509 B + 448 B sig，GitHub API 发布 tag `v0.1.16`，三件套上传并
  经 API 回读 latest.json（version=0.1.16）；main 已推送。
- 本机静默安装 `G:\MirachHarnessTest2`：FileVersion 0.1.16、启动
  Responding、开始菜单快捷方式存在、无 crash.log。
- **环境陷阱**：Git Bash 里裸 `python` 是 Windows Store 空桩（无输出、
  exit 49），文本改写/JSON 处理一律用 `py`；`python - <<EOF` 会静默什么都不做。
- 门禁：tsc 0 / vitest 105 文件 1205 过。

### 2026-12-03（四十七）delegate_task 继承通道不可用：旧 DLL 的 IndependentRun 编号过期

- 实报（会话 12:18 / 20:06）：模型回「delegate_task 不可用（宿主 runtime
  action id 24），已改用 subagent」——`subagent` 是子进程型工具，不会继承
  父 run 的模型/思考等级/工具/审批钩子，所以看着「起了」但通道是另一套。
- **根因**：随包 `rpi_subagents.dll` 是 2026-11-14 构建（375,296 B），当时
  SDK 还没有 `IndependentRun`，插件本地声明 **action 24**；引擎 0.35 的
  `RuntimeActionId::IndependentRun = 33`，24 已被 `ToolExecutionStart`
  占用 → 宿主按未知 action 拒绝。宿主 `create_independent_run` 本身没坏。
- **修复**：从 `pi-rust/rpi-extension` main（`packages/rpi-subagents`
  0.1.20，commit a282937）重建——工作区 `rpi-plugin-sdk` 由 crates.io
  `=0.31.0` 改为 **path 指向 `G:/pi-rust-main/crates/rpi-plugin-sdk`**
  （0.35，`cargo build --release -p rpi-subagents`，产物 438,272 B）。
  新 DLL 装进 `~/.rpi/agent/extensions/`，旧文件备份为
  `.official-0.1.1.bak`。
- **随包 zip 同步替换**：`src-tauri/bundled/rpi-extensions.zip` 里的
  `rpi_subagents.dll` 已换新（7z 更新，33.47 MB）。**只替换 zip 不够**：
  `seed_extensions` 见到已有任一 DLL 就整体跳过，老机器升级仍拿旧 DLL。
  新增一次性定向刷新：`SUBAGENT_DLL_MARKER`
  （`.mirach-bundled-rpi-subagents-0.1.20`）不在时，解包只覆盖
  `rpi_subagents.dll` 并写标记；其它 DLL（含本地补丁的 rpi_goal /
  rpi_background_tasks）不动。实机：故意还原旧 DLL + 删标记 → 重启 →
  日志「解出 1 个 DLL」、文件回到 438,272 B、标记生成；再跑
  delegate_task 返回 completed / exit 0。
- **详情页名册接错**：`subagent-detail-pane` 查的是已废弃的
  `agentHubBridge`（pi agent_hub，rpi 上恒 Err），所以运行中行也显示
  「名册里暂未找到」。改查 `childAgentsBridge`（`pi_child_agents`），运行
  行 payload 带 `childId`，详情页 2s 刷新，显示轮次/起止/错误。实机：
  sleep 300 子代理详情显示「运行中 · 用时 3 分 13 秒 · 0 轮」、起止时间。
- 门禁：tsc 0 / vitest 105 文件 1205 过 / cargo check 0 错。

### 2026-12-03（四十八）v0.1.17 发布（子代理继承通道修复批）

- 0.1.17：rpi_subagents 按 action 33 重建 + 随包 zip 替换 + 一次性定向
  刷新 + 详情页真名册。签名构建 121,735,499 B + 448 B sig；GitHub API
  发布 tag `v0.1.17`，三件套上传并回读 latest.json（version=0.1.17）；
  main 已推送。
- 本机静默安装 `G:\MirachHarnessTest2`：FileVersion 0.1.17、安装目录
  `bundled/rpi-extensions.zip` 内 DLL = 438,272 B 新版、启动 Responding、
  无 crash.log。
- **构建注意**：并行构建在 rpi-tools 上又撞 `STATUS_STACK_BUFFER_OVERRUN`
  （AGENTS 规矩 12）；`CARGO_BUILD_JOBS=1` 重跑通过（19m46s）。发布构建
  直接带这个环境变量，别等失败再重试。
- 门禁：tsc 0 / vitest 105 文件 1205 过 / cargo check 0 错。

### 2026-12-03（四十九）输入框上气泡跨会话串数据：状态投影全部按会话分桶

- 实报："不同会话显示一样"（待办之类的气泡）。根因 = 宿主五个状态桥
  （todo / jobs / plan-entries / child-agents / task-changes）都只有**一个
  全局投影**：后台 run 的 `tool_execution` 事件写同一格、切会话的慢响应
  也写同一格，切走还会把旧值留在屏幕上。
- **ZCode 对照**：`ConversationStatusPanel` 是纯 props 组件——todo/goal/
  plan/background/subagents/git/worktree/ended 计数全部由 `SessionPane`
  按当前会话快照传入（props 里连 `sessionPlans`、`runningSubagents`、
  `gitCwd` 都是会话作用域），不存在跨会话共享投影。
- 宿主对偶（`session-scoped-store.ts`）：每会话 `bySession` 桶 + `active`
  焦点 + `value`；`commit` 只同步焦点值，渲染读 `active === id ? value :
  empty`——切会话首帧就看不到上一个会话的气泡。桶上限 20（最旧淘汰）。
  todo/jobs/plan-entries/child-agents/task-changes 全部接入；事件面
  `dispatchToolDetails(name, value, threadKey)` 从 `main:<sessionId>` 取
  会话归属；badge / 子代理详情同步改焦点读取。
- **git 按 cwd 分桶**（ZCode 的 `gitCwd` 同语义）：同一工作区的会话看到
  同一份是对的，不同工作区不串。**goal** 是本地 state，切换先清空并在
  响应回来时核对发起会话。todo/计划/子代理等 panel 刷新与 2s/3s 轮询
  全部带 `activeId`。
- 有意保留的全局项：面板形态 override / 分区展开（UI 偏好，不是数据）、
  OS 通知（跨会话后台作业本就该通知）、`agent-hub-store`（旧桥，面板已
  不消费）。
- 单测：`session-scoped-store.test.ts` 4 条（切走首帧空、切回恢复缓存、
  后台不污染焦点、20 桶淘汰、todo/job 事件按 threadKey 隔离）。
- 实机：当前会话塞 todo → 气泡「待处理 0/1」；点新建会话 → 气泡消失；
  切到另一会话仍为空，原会话桶保留。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-03（五十）面板栏标签对齐 ZCode 方角签 + 文件树标题下空盒

- 用户："面板栏的标签是胶囊型的，现在也改成和zcode一样吧，还有文件树
  为什么标签下有个占位"。
- 标签按 ZCode `SidePaneTabTrigger.tsx` 逐条改：`rounded-lg`（8px，
  `--radius-control`）、高 28px（`--tab-height`）、`flex: 1 1 156px` +
  `width: 156px`（ZCode 的 `flex-[1_1_9.75rem]`，先有基宽再谈收缩，
  不是内容自适应，+ 号始终紧跟最后一个签）、`px 8px`；**标签条原有
  左边距不动**（用户："谁让你改边距了"：条 20 + 总览钮 32 = 签左缘 52，
  不跟 ZCode 的 21 去压总览钮）、+ 与签尾 20px（相对签位对齐 ZCode
  实测 19-20px）；文件树签补类型图标（ZCode 每个签都有类型图标，宿主此前只有终端）；**形状/显隐按 ZCode，高亮颜色仍用宿主令牌**：选中 = `--select-wash` + 前景色 +
  `0 1px 2px -1px` 轻投影，未选中 hover = `--hover-wash`。
- **✕ 显隐与 ZCode 逐条一致**：按钮始终渲染；选中签常显，非选中
  `opacity:0 + pointer-events:none`，只有该签 hover / focus-within 才显形
  （`right:4px`、16px 命中盒；图标 8px、`--text-3`，ZCode size-3 细线
  观感，dockview 默认 28 笔画路径太粗所以再收小）；**签内右侧实留 16+12px**（✕ 是 absolute，
  只在遮罩里渐隐不够——窄签上会直接压字，用户实报），标题遮罩同条件
  渐隐。实机：选中 op=1/pe=auto，非选中离悬停 op=0/pe=none，悬停
  op=1/pe=auto；选中签显示「文…  ✕」互不重叠。
- **文件树标签下的"占位"** = 头部 `padding-top: 20px` + 标题 `py-12px`
  + 路径副行，整块 94px；ZCode 头部只有工作区名（`py-1`）。头距改
  `--filetree-pad-y: 4px`、底距 `--filetree-head-gap: 8px`，标题 `py-0.5`，
  去掉路径副行——头部 42px，标题直接贴签条。
- 实机：签 `border-radius: 8px`、选中底 `rgb(0 0 0 / .1)`、选中签 ✕ 常显；
  文件树头部 42px（原 94px），无空盒。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-03（五十一）标签条块块感 / 空白拖拽 / 拖拽幽灵

- 用户："标签栏被分了很多块块""为什么能从右边空白区域拖出空白标签"
  "multiple panels 是什么""拖标签是个方形框"。
- **根因**：dockview 的 `.dv-void-container` 是 tab 条尾部空白，同时是
  **整组拖拽把手**；它默认 `flex-grow:1`，把 `.dv-tabs-container` 挤到
  120px，多个 156px 标签被压到 + 号下面，看起来一块叠一块。空白区拖动
  即拖整组，默认幽灵写英文 `Multiple Panels (N)`（N=1 也这么写）。
- **修复**：
  - void 收成 `flex:0 0 0; width:0`，标签吃回可用宽；空白不再能拖组
    （拖标签仍然正常）。
  - 标签基宽 96 / 下限 104（图标 18 + 三个中文字 + ✕ 的最小值），
    标签条放不下时横向滚动 + 两端箭头，不再压到 + 号。
  - 标题渐隐 20→8px（✕ 已有 28px 实位，20px 遮罩在窄签会把字全吃掉）。
  - `groupDragGhostComponent` 自定义组幽灵：单面板显示标题，多面板
    「N 个标签」，不再有 `Multiple Panels (1)`。
  - 单标签幽灵是 dockview 克隆 `.dv-tab` 挂到 body，父级作用域 CSS 全
    失效 → 144×75 空方框。加 `.dv-tab-ghost-drag` 的 `!important` 重排
    （156×28 签形、图标/标题/✕、投影）。
- **空白区与原生落点删除**（用户："还能拖拽的空白区域和落点……能删除吗"）：
  `.dv-void-container { pointer-events:none }`——尾部空白不再拖整组；原生
  `.dv-drop-target-anchor/-selection` 虚线框整组 `display:none`，落点逻辑
  保留（只藏视觉）。签拖到别的位置仍然有效，实机重排成功。
- **签被 + 压住**的补充根因：容器同时被左右滚动箭头挤窄时，激活签可能
  落在可视区外，中心命中到 + 号。`onDidActivePanelChange` +
  `onDidAddPanel` 统一 `scrollIntoView({inline:'center'})` 把激活签滚进
  可视区（tab 拖拽/点击恢复）。
- 实机：单签/多签拖拽幽灵都是签形；组幽灵 1 签=标题、3 签=「3 个标签」；
  空白拖动无幽灵、分组位置不变；拖签重排成功；落点无原生虚线。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-03（五十二）标签条不再滚动：等分宽度自适应

- 用户："标签页为什么能滚动，这是你自己加的吗？不要这个"——滚动是
  dockview/旧箭头方案的横向 overflow，不是 ZCode 的行为。
- 改成**永远不溢出**：`.dv-scrollable` 吃剩余宽（`flex:1 1 auto; min-width:0`），
  每个签 `flex:1 1 0; min-width:0; max-width:156`——所有签等分条宽，
  签多就一起变窄，没有 scrollWidth 溢出，`tab-strip-arrows` 自然不渲染。
- 窄签降级用 container query（签自身 `container-type:inline-size`）：
  <88px 先隐藏类型图标，<64px 取消 ✕ 的 28px 实留（只在悬停时覆盖）。
  激活签的 `scrollIntoView(center)` 保留，无滚动时无副作用。
- 实机：宽组签 156；300px 组两签各 94，`scrollWidth == clientWidth`，
  无箭头、无横向滚。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-03（五十三）标签标题显示不全

- 用户："什么标签的文字显示不全"：多签窄分配时，✕ 的 28px 实留 + 外层
  2px padding 把「文件树」挤成「文…」。
- 修：签基宽改 `flex: 1 1 auto`（按内容占比收缩，短标题优先保住）；
  外层 `.dv-tab` 横向 padding 归零、内层右距收到 10px（✕ 视觉只有 8px，
  仍不压字）；短标题（文件树）完整显示，长标题才省略。
- 仍会截断的长标题（如「定时任务」在 300px 三签组）挂原生 `title` 属性，
  悬停可读全名（onDidAddPanel + onDidTitleChange 跟随改标题）。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-04（五十四）标签内距 / 签间距定稿

- 用户："标签内的宽度大一点，给关闭按钮足够的位置，标签和标签间距10"。
- 签最小 100px（图标 + 三个中文字 + ✕ 的最小宽度）、右内距 28px
  （16px ✕ 命中盒 + 12px 间隙）、开关标签 `margin-right: 10px`。
- 100px 下「文件树」「定时任务」完整；「Administrator」等长标题省略并
  保留 title。多签超出条宽时恢复横向滚（箭头 + 激活签居中）。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-04（五十五）标签间距实为 10px（去掉 flex-grow）

- 用户："两个标签的间距都快100了"——签 `flex-grow:1` 且上限 156，宽栏
  把两个签各撑到 156，文字左对齐后看起来中间空了 100。
- 改 `flex: 0 1 auto`：签只占内容宽（下限 100、上限 156），签间距就是
  `margin-right:10px`；实测相邻签边界差 = 前签宽 + 10。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-04（五十六）签尺寸/遮罩按 DSH dockkit 对齐

- 用户："标签间距改成6，里面遮罩在对一下，文字被当，标签宽度不能自动
  撑开吗，看看dsh的"。照 `G:\dsh-master\...\ui-dockkit` 的 TabPanel：
  签 `flex:0 1 auto / min 80 / max 170 / padding 0 10`，签间距 6px
  （容器 gap，不是 margin）；✕ 20×20 / glyph14 / absolute right4 top4，
  **不占布局**；标题常态 fade 16px，✕ 显形时 fade 30→14，文字在钮下
  自然淡出而不是被盖住。
- 宽度自动撑开：`container-type` 让 CSS 拿不到固有宽，于是在 panel 加入 /
  标题变化时量 `content.scrollWidth + 20 (+18 若有类型图标)`，写
  `style.width`（clamp 80..170）；仍用 flex-shrink 让窄栏回落到 80。
  签间距 6px 实测、80px 下「文件树」「定时任务」完整。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-04（五十七）默认签换成自绘 PanelTabHeader（架构修正）

- 用户问"为什么哪个标签都显示不全、关闭钮还这么大，是架构问题吗"——
  **是**。此前一直是给 dockview 内建 `.dv-tab > .dv-default-tab` 打 CSS
  补丁：
  - dockview 内建 tab 的 `.dv-default-tab` 写死 `width:100%`，与 `width:auto`
    互为循环；我们又给 `.dv-tab` 加 `container-type:inline-size`（行内尺寸
    包含），固有宽彻底丢失 → 宽度只能靠 JS 写死/下限 80，字一长就截；
  - 关闭钮是 dockview 的 `role=button` + 28×28 **实心填充路径**，缩到
    14px 仍显粗大；DSH 是 14px 的 IconClose 组件；
  - 遮罩公式按“关闭钮压住标题 14px”写，短标题没占满时会从文字中间开始
    淡出，看起来被切。
- **架构修法**：`defaultTabComponent={PanelTabHeader}` 自绘 chip（标题
  flex、类型图标、✕ 20px/14 glyph/absolute right4、`useLayoutEffect` 用
  Range 量文字宽写外层 `.dv-tab` 80..170）。dockview 只保留外层拖拽/落点。
  标题遮罩改为只淡关闭钮实际覆盖的尾部（16→4），短标题完整。
- 签间距 6px（容器 gap），✕ 显隐仍是选中/悬停/聚焦。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-04（五十八）自绘签的圆角/文字/关闭钮收口

- 自绘 chip 首次漏了圆角（旧圆角在被替换的 `.dv-default-tab` 上）——
  补 `border-radius: var(--radius-control)`。
- 文字仍不全：✕ 无布局位时标题遮罩会切字。改为**右侧实留 28px**
  （16 ✕ + 12 间隙），标题不再走遮罩、短标题完整；宽度下限 96、
  量文字宽时 +38。✕ glyph 12px / `stroke-width:1.75`，20px 命中盒不变。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-04（五十九）恢复标签插入落点（2px 品牌色竖线）

- 前面整组隐藏了原生落点导致拖签无反馈。现只恢复**标签条内**的
  `.dv-drop-target-selection`：去背景/虚线框，用 `::before` 画 2px 品牌色
  竖线（left/right 各贴对应边缘，上下各缩 10，覆盖在签边界上）；内容区
  和整组落点仍隐藏。拖签实测竖线出现，重排正常。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-04（六十）bots 栏开合跳宽：initialWidth + 稳定器 + 宽度覆盖

- 实报："打开关闭机器人页，左侧栏变最大，右栏突然放最大然后回复"。
  根因 = `addPanel`/`removePanel` 先做整行重摊（无目标宽），下一帧才
  `setSize(260)` 或稳定器才钉回——中间帧左栏撞 max、面板栏吃满。
- 修：
  - bots `addPanel` 带 `initialWidth: readBotsWidth()`，首帧就是目标宽；
  - 稳定器覆盖 `region='bots'` 的增删（紫守左栏/面板栏）；
  - 新栏（chat 会话栏 / 插件工作区 / 面板）全部补 `initialWidth`，
    session-panel-layout 恢复面板的 `maximumWidth` 同步改 NO_MAXIMUM。
- **hermes 借鉴**（`components/pane-shell/tree/docked-width-churn.probe.test.ts`）：
  bots 是 dock 进 sessions 同一 zone 的页签、且每个 pane 存 `widthOverride`
  并在 churn 后恢复。宿主保持独立栏，但采纳 widthOverride：拖过 bots 宽
  写 `mirach.bots.width.v1`（240..360），关开栏恢复；布局事件里保存，
  不受 splitBusy 限制。
- 实机：开/关 bots 的 0/30/100/300/900/1500ms 采样，left=300/panels=300
  恒定；设 320 关开恢复 320。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-04（六十一）拖签落点可见性 + 撤掉滚动按钮

- 用户："拖标签的落点位置怎么不显示了，标签还有滚动的按钮"。
- 落点：①标签内插入线加粗到 3px、`z-index:10`（在幽灵之下仍可见）；
  ②**恢复内容区落点**（此前一并隐藏了）：`.dv-content-container` 内的
  selection 画品牌色 10% 底 + 55% 虚线框，拖到对话/内容区有明确目标。
- 滚动按钮：右箭头组件已返回 null，`rightHeaderActionsComponent` 整个撤掉；
  条只留总览 + 加号。
- 注意：同一组只有 1 张签时拖拽不会有插入线（插入位与自身相同，dockview
  不画），有 2 张以上才出现。
- 门禁：tsc 0 / vitest 106 文件 1209 过。

### 2026-12-05（六十二）拖拽落点框回归修复 + 会话行拖出分栏 + 分栏不再重排侧栏

- 用户："不是这个，标签内的高度和标签一样高就行，1px宽，我说的是分栏时候
  的显示出来的框" + "左侧栏的会话也没法拖出来分栏了"。
- **根因**：e7de919（12-03）加了
  `.dv-drop-target-anchor, .dv-drop-target-selection { display:none !important }`
  （当时自作主张"ZCode 的签拖预览已经够了"）。这两个类是 dockview 落点
  预览的全部三条路径：面板标签拖出分栏的内容区 sheet、**会话行跨面拖拽**
  （`session-drag.ts` 直接调 `contentDropTarget.showOverlay`，画的就是这个
  overlay）、浮动组/popout 的根级锚。与 2026-10-15 修过的是同一条症状
  （"拖出标签进行分栏时候的遮罩、虚线框，都没了"）。
  **不要再隐藏这两个类。**（五十九）（六十一）是在这条隐藏之上打的补丁，
  本节整体取代。
- 修（`flexlayout.css` 末尾「拖拽落点预览」节）：撤隐藏，恢复 dockview 原生
  渲染，几何不动（分栏位 = 目标的一半，center = 整块）；颜色走文件顶部既有
  的 `--dv-drag-over-*` 重映射。注意该重映射的选择器是
  `.dockview-host .dockview-theme-light, .dockview-host .dockview-theme-abyss`
  ——本来就同时覆盖根与外层 `.dv-shell`，特异性压过 dockview 自带的
  灰块/无边框，**不需要**再钉到 overlay 元素上（中途误判过一次，已回退）。
- 签插入线：`::before` **1px × `--tab-height`（28px）**、`top:50%` 居中，
  selection 自身透明、`transition:none`（左右换边不横穿半张签）；选择器
  `.dv-tab > .dv-drop-target-dropzone > .dv-drop-target-selection`。
- 浮动组/popout 的落点不走 in-place selection，而是根级锚
  `.dv-drop-target-anchor`（挂在 `.dv-shell` 下的 `.dv-drop-target-container`）：
  内容区分栏（带 `dv-drop-target-content`）与 header_space（`-center`）保持
  sheet；签插入同样只留 1px 线——**线必须画在盒内缘（left/right: 0）**：
  dockview 给锚加了 `contain: layout paint`，盒外 1px 的伪元素被裁掉
  （实测 `:-1px` 不显示）。
- 会话行拖出分栏：实测预览恢复、提交正常（松手后对话区按落点新开
  `session-…` 分栏）。丢的只是预览，同一条隐藏规则造成。
- **分栏不再同时重排侧栏**（新文件
  `src/components/panes/session-manage/cross-pane-release.ts` + 单测）：会话行
  是双机器并行（跨面 pointer 会话 + dnd-kit 排序，口径"释放落在谁的合法区
  就谁提交"），但排序侧碰撞判定是 `closestCenter`——指针在对话栏里松手时
  `over` 仍非空，dnd-kit 的 onDragEnd 照样 arrayMove，行被甩到离指针最近处
  （实测：拖「测试机器人」去分栏，行被排到列表顶部）。现在跨面机器提交时
  `markCrossPaneCommit()`，`thread-list.aui.tsx` 的 `commitReorder` 用
  `isCrossPaneRelease()`（500ms 窗口）放弃同一次松手。**用时间窗不用一次性
  旗标**：跨面提交后排序侧不一定来提交（`over` 恰好等于自己时不触发
  onReorder），旗标会漏到下一次合法排序上把它吞掉。侧栏内排序不受影响
  （实测仍提交）。hermes 同构代码（`sidebar/reorderable-list.tsx` +
  `session-row.tsx:405`）没有这层仲裁。
- 实机（CDP + OS 截图）：五方位 sheet、签插入线左右两向、浮动组内容锚/签锚、
  会话行 abort(Esc)/commit 均过；提交后侧栏序不变。
- **探针方法教训**：拖拽进行中调 `SetForegroundWindow` 抢前台，Windows 会按
  真实鼠标位置合成一次 pointermove，落点框被带偏（截图与探针数据不一致、
  截到"半截过渡带"的来源）。顺序必须是：先抢前台（`-FocusOnly`）→ 再拖 →
  截图时 `-NoFocus`。
- **探针副作用与还原**：会话行拖拽的提交测试在守卫落地前会经 dnd-kit 改写
  手动序（`session-meta.json` 的 `manualOrder`，Rust 层真相）。已通过应用
  自己的 store（页面内动态 import `session-catalog.ts` /
  `sidebar-view.ts` 调 `setManualOrder` / `claimManual`）还原到测试前顺序，
  布局键从快照还原（`layout.v10` 回 1214B）。`float-probe.mjs` /
  `session-drag.mjs` 每次运行都会覆盖 `layout-snapshot.json`——多轮探针前
  先另存一份。
- 遗留观察（未定论）：侧栏现在显示一行谱系子会话「└─ 请用两百字…」
  （11-28 的 fork，`parentSessionId` 指向「请用两百字…」，当前对话区的活动
  会话就是它）；今天早些时候的进程里这个位置只显示一行，冷启动/重载后
  两行都显示，原因未查明（今天没有任何会话内容文件被改动，只有锁文件）。
  会话行探针有过一次 `no-drop` 无预览，复跑 3 次未复现。
- hermes 对照（未移植）：`tree-group.tsx::ZoneDropOverlay` 是 hermes 的落点
  语言——拖拽期间每个可落 zone 一张安静虚线 sheet（inset 6px）、目标亮起
  并 150ms 滑向落点半区、悬停签条时让位给插入线。dockview 只画悬停目标；
  用户要的是把原框恢复，没有另起一套。
- 门禁：tsc 0 / vitest 107 文件 1210 过。

### 2026-12-05（六十三）src/ 代码去向报告（dead-code-report）+「状态搬 Rust」的数据结论

- 用户："27万也很多吧，能把真正用的拆分，没有用的删除吗？状态管理类的
  统一放在rust侧，这样纯ui的应该不多了"。
- 新脚本 `scripts/dead-code-report.mjs`（`npm run deadcode`；跑一次真实 Vite
  构建 `write:false`，约 1 分钟；`--list 桶名` 列文件；`--dump 文件` 导出逐
  文件明细）把 src 下每个 ts/tsx/css 分进**唯一**的桶。**v2 口径（当前）**——
  运行时可达只认 Rollup 模块图（`scripts/lib/build-graph.mjs` 在构建里挂只读
  插件取 `getModuleIds/getModuleInfo` 与各 chunk 的 `modules`），类型引用用
  TypeScript AST 补（`import type` / 内联 `type` 说明符 / `export type … from`
  / `import('x').T`）：
  · 在跑 1131 文件 / 27.0 万行（72%）：chunk.modules 里有渲染代码，进安装包；
  · 零代码 161 / 4.05 万行（11%）：被在跑代码 import、Rollup 也加载了，但
    整文件没渲染出一行（导出全被摇掉且无副作用；155 个/4.04 万行是镜像）；
  · 仅类型 228 / 4.4 万行（12%）：活代码只以类型身份引用，不进包；
  · 仅测试用 **0**；仅测试类型 7 / 0.12 万；测试 126 / 1.7 万（门禁 107 +
    非门禁上游对照 19，全在 `shared/`）；孤儿 0（出现即退出码 1）。
  在跑文件内部（估算，按顶层声明行）：interface/type 声明 1.27 万行 + 被
  Rollup 摇掉的导出声明 1.7 万行，真正进包的约 24 万行。
- **v1 的桶标签是错的（2026-12-05 当天更正）**：v1 用正则数 import，把
  `import { type X } from` 与类型位置的 `import('…').T` 当成运行时引用，于是
  报出「仅测试用 168 文件 / 4.5 万行」——实际那批是只被引用类型的文件，
  「仅测试用」根本不存在。教训：**运行时引用只能问打包器，类型引用只能问
  编译器，正则两头都不准**。
- **数据结论（v2）**：约 8.5 万行（23%）hermes 代码在运行时完全用不到，只是
  为了类型检查留在树里；处理办法见（六十四）「源码级摇树」。
- 在跑的 27 万行构成（按文件性质）：UI 组件 tsx 11.0 万（41%）/ 样式 0.9 万
  / 状态层 5.0 万（18%：镜像 nanostores 3.7 万 + 宿主 zustand·xstate·
  tanstack 1.2 万）/ 其他逻辑 8.7 万 / 文案语言包 1.4 万。按来源：镜像
  （hermes-mirror + hermes-shim + shared）16.1 万，宿主自有 10.9 万。
  大头：hermes-bots 插件一个 4.05 万；镜像 capabilities（技能/插件/连接器
  目录页）1.5 万；镜像 store 2.95 万；layout 0.66 万；motion 0.47 万；
  `runtime.tsx` 3,233 行。
- **「状态搬到 Rust 后纯 UI 就不多了」不成立**：宿主自有状态代码只有 60 个
  文件 1.2 万行（在跑代码的 4.5%），UI + 样式已占 44%。搬状态的价值在消灭
  「前端镜像 + 轮询对账」一类 bug（如 12-03 的"不同会话显示一样"），不在减
  行数；镜像那 3.7 万行 nanostores 只要还在用复制的 hermes 组件就删不掉。
- 分析脚本的踩坑（都导致第一版结论是错的）：①脚本工作目录不是仓库根时相对
  路径 `existsSync` 全假 → 导入一条都解析不到；②Windows `path.resolve` 出反
  斜杠，与清单的正斜杠键对不上 → 相对导入全丢；③heredoc 写含正则的 JS 吃
  反斜杠（12-02 已记过，再犯）→ 一律用写文件工具；④Rollup `ModuleInfo` 的
  字段是 `importedIds/dynamicallyImportedIds/importers`（没有 `imports` 数组），
  且带 `ast/code`，同进程连跑三次构建会 OOM → `build-graph.mjs` 默认起子
  进程、只回传小字段。**做这类统计先交叉验证再信结论。**
- 产品构建既有噪音（2026-12-05 已修）：`vite build` 曾报 esbuild CSS 警告
  （`conversation-background-work-trigger.tsx` 里两条 Tailwind v3 写法的任意
  容器查询变体，生成出嵌在类规则里的非法 `@container/composer …`）。已换成
  上游 ZCode 现行写法 `@max-[480px]/composer:hidden` / `@max-[480px]/composer:inline-flex`。
  **注意 Tailwind v4 会扫描仓库根的 AGENTS.md 等文档**：文档里只要出现
  完整的「变体:工具类」字面量就会进产物（修完源码后警告仍在，根因就是本文
  旧版本里抄了一句类名）——写文档时不要贴可被识别的候选类名。
- 门禁：src 未动（只加脚本与文档）；tsc 0 / vitest 107 文件 1210 过。

### 2026-12-06（六十四）源码级摇树：删掉「三种构建都未渲染」的代码，零代码文件转 .d.ts

用户："先把发现的问题先解决了，之前把整个hermes前端放进来了，我觉得很多代码都是用不到的啊"。

- 工具 `scripts/source-tree-shake.mjs`（`npm run shake -- <命令>`；`--dry` 只出计划）：
  · `exports` 删三种构建都未渲染的导出（Rollup `removedExports`；prod / dev
    （`mode=development`）/ probe（`VITE_PERF_PROBE=1`）**三者都**被摇掉才算死——
    dev 分支与性能探针分支在对应形态里是活的）。删完跑 tsc：门禁测试引用 →
    永久保留（state.protect）；活代码引用 → 本轮保留；本文件内局部引用 → 只去掉
    `export` 保留声明（state.unexport）；桶文件/转手模块里被摘掉的再导出项按
    记录（state.pruned）溯源，引用方被保下来时自动还原。
  · `locals` 删 tsc `noUnusedLocals` 证明从未被读的**顶层**局部声明与未用导入；
    初始化带副作用（call/new/await/赋值）或只被写入的不删；改错的文件整份还原。
  · `deadfiles` 三种构建都没渲染代码的文件：值引用图（import / `export … from` /
    动态 import / `vi.mock`，`import type` 不算）做不动点——引用方会留在树里
    （任一构建有渲染代码 / 门禁测试 / 被它们钉住的 dead 文件）目标就留作源码。
    其余用 tsc `emitDeclarationOnly` 一次出声明：有引用的写成同目录 `.d.ts`
    （带生成头注释），没人引用的直接删；最后清掉无引用的生成声明。不在门禁里的
    上游对照测试（`shared/**`，从不运行）值引用到待删代码时连测试一起删。
  · `verify` 跑 tsc + 构建对比；`baseline` 在动 src 之前记产物哈希；`resume`
    读完即删，用于回滚中途崩掉后续跑。
- 结果：`src` 1655 → 1490 个文件、37.4 万 → 30.3 万行（−18.9%）；删 312 个源
  文件（142 个换成 `.d.ts`、166 个直接删、其余是引用死代码的对照测试），净删
  8.7 万行。
- 门禁：tsc 0 / vitest 107 文件 1210 过（与被摇前一致）/ dev 实机 reload 正常
  （24 行会话、4 个面板、0 console error）。
- 产物等价性（一次性对比，未固化成工具）：按 Rollup chunk 的 `moduleHashes`
  对比 HEAD 与摇树后的产品构建——**新增模块 0**；仍渲染的模块里 86 个只有
  标识符去冲突 / chunk 引用占位符差异（抽查 `main.tsx` / `bots-store` / `sdk-host`
  归一化后逐字相同）；少渲染 30 个 src 模块 + 90 个 vendor 模块（都是被删死
  引用链带来的）；总体积 57.41MB → 56.34MB。chunk 分组会变（少了死动态 import
  的边界），**文件级 sha 对比不再适用**，要按 moduleHashes 比。
- **操作规矩**：
  · 带「类型声明（scripts/source-tree-shake.mjs 生成）」头的 `.d.ts` = 运行时
    代码已删的 hermes 模块。要它的运行时实现时**从上游真源重新 vendor**
    （`D:\hermes-agent-main`），不要手写；
  · 镜像文件现在是「按宿主实际引用裁剪过的上游副本」：以后同步上游先 vendor
    整文件，再跑 `shake`，不要手工 merge；
  · 跑之前 `git status` 必须干净；中途崩了用 `resume` 或 `git checkout -- src`
    重来；基线在 `%TEMP%\mirach-source-tree-shake\state.json`（换机/清临时目录
    后先 `shake baseline`）。
  · 删掉的模块里有 20 来个带模块级订阅/读写（connections / sidebar-archive /
    free-tier / onboarding-presence / slash-completion-cache / reactions-local /
    keybinds / native-notifications …），它们的副作用随死引用链一起消失——都是
    镜像侧网关/云/引导逻辑，宿主有自己的实现；真要用某个功能时从旧提交
    （`c56f181` 之前）或上游恢复对应文件，不要照着 d.ts 反推。
- 工具踩坑（都踩过，别再犯）：①`applyEdits` 相邻语句的删除区间在「上一条结尾 ~
  换行」处重叠，从后往前应用要截断终点（不然连删三条各多吃 2 个换行，把后面的
  `export` 切成 `port`）；②`ts.resolveModuleName` 第二个参数是**所在文件**不是
  目录，传目录会让相对导入全部解析失败；③`export` 被删光的文件会退化成脚本
  （顶层声明变全局）→ 补 `export {}`；④locals 对「只被写入从未被读」的变量也报
  未读 → 删前查写入点；⑤Rollup 的 `ModuleInfo` 字段是 `importedIds` /
  `dynamicallyImportedIds`（没有 `imports` 数组），同进程连跑三次构建会 OOM →
  构建一律走子进程、只回传小字段；⑥Tailwind v4 会扫 AGENTS.md，文档里贴完整
  「变体:类名」字面量会进产物。

### 2026-12-06（六十五）会话镜像库（redb / SQLite）+ 宿主 JSON 迁 redb

用户："这个不提 pr，直接换…会话存储换 Turso + redb，其他用 json 的也能按需换成这个"。

- **引擎侧只加一个可选镜像钩子**（本地补丁，1 个文件
  `rpi-harness/src/session/session.rs`；补丁文件
  `E:/Temp/rpi-local-patches-20261206-session-mirror.patch`，与 20261126
  补丁层并列重放）：
  · `SessionBinding` 增 `mirror_writer` + `set_mirror_writer()/mirror_writer()`；
  · `commit_entry_checked_unlocked` / `commit_record_checked_unlocked` /
    `append_record_and_entry_unlocked` / `append_record_entry_and_record_unlocked`
    在存储提交成功后，若装了 mirror 就把同一 entry/record 追加进 journal
    （失败传播，不吞）。
  · 与既有 `durable_writer` 分开：后者只在显式 `*_to_durable` 调用时用，
    **默认无 mirror = 行为与上游完全一致**，同步上游后重放这一个 patch。
- **宿主** `src-tauri/src/session_db.rs`：`attach_session_mirror(harness, home,
  session_id)` 在每次 harness 构建后挂载（`pi_session.rs::build_harness_impl`，
  前台与 bot 泳道共用）：
  · 后端 = 引擎 `rpi-durable` 的 `DurableBackend`：**redb**（缺省，纯 Rust）
    或 **sqlite**（复用宿主已有的 bundled rusqlite；libSQL/Turso 的 schema
    同形，要远程同步时把连接换成 `libsql` 即可，不用改表结构）；
  · 每会话一个库：`<home>/db/sessions/<sessionId>.redb|sqlite`，表
    `journal_frames`（sequence → JournalFrame JSON，序号由后端在单写事务里
    CAS 分配）；
  · 开关 `MIRACH_SESSION_DB=redb|sqlite|off`（缺省 redb）。打开/写入失败 =
    错误传播（规矩 12），不静默退回 JSONL-only；
  · 实机：启动后自动打开的会话生成 `~/.rpi/agent/db/sessions/01a2224d….redb`；
    发一条消息后 `cargo run --example session-db-dump -- <库>` 打出 15 帧
    （`session.record.operation_finished`，payload 里的会话 seq 95…135），
    同一会话的 JSONL 仍在写（兼容面）。
- **读取仍是 JSONL（引擎）**：DB 现在是每会话全量镜像，配合
  `Session::load_durable_entries/records` 可回放（索引/导出/损坏恢复）。
  要让 DB 成为唯一权威，下一步是写一个基于同一 journal 的
  `SessionStorage` 并在 `build_session` 里恢复——本次刻意不做，先把镜像
  跑稳；JSONL 是 pi CLI/TUI、迁移与备份的可移植面，不能先断。
- **宿主 JSON 迁 redb** `src-tauri/src/kv.rs`：`<app_data_dir>/kv.db`，表 `kv`
  `(store,key) -> bytes`，进程内按目录缓存 `Database` 句柄。`session_meta.rs`
  已迁到 `session-meta/blob`：首次读时把旧 `session-meta.json` 导入库并改名
  `.migrated` 留档（实机：kv.db 1.5MB、`session-meta.json.migrated` 4854B、
  侧栏 24 行正常）。其他 JSON（cron jobs / bot-meta / data-sync-devices…）
  用同一个 `kv::get/put/migrate_json_file` 逐个迁；**`data-dir.json` 不迁**
  （必须在 agent home 解析之前可读）。
- 门禁：`cargo check` 过；新增单测
  `session_db::tests::redb_journal_appends_with_cas_and_reloads_in_order`、
  `kv::tests::kv_roundtrip_and_json_migration`；dev 实机启动与 reload 正常。

### 2026-12-06（六十六）会话存储改库模式（MIRACH_SESSION_STORE=db）：机制已通，整应用启动仍崩

用户："不用json了啊，什么镜像"——目标 = 会话日志不再落 `.jsonl`，直接进库。

- **做法（不碰引擎 storage/replay 逻辑，只换 FileSystem）**：新增
  `rpi-tools::redb_fs`（feature `redb-fs`）= 一个把文件内容存在 redb 里的
  `FileSystem`（原子 append、按路径共享 Database、跨进程 writer lease + fence、
  truncate/rename/逻辑目录、稳定代 ReadFile/AppendFile）。`JsonlSessionStorage`
  的全部读写都走该 trait，因此 replay/reducer/租约/快照语义保持不变。
  · 引擎 `rpi-cli::session::session_fs(root, cwd)`：`MIRACH_SESSION_STORE=db`
    时返回 `<sessions root>/.store.redb` 的 RedbFs（进程内按库路径缓存），首次
    打开把根下既有 `*.jsonl`（**含 `.progress.jsonl` 边车**，read_snapshot 要求
    成对）导入库并改名 `.imported`；repo / storage / transition-snapshot 的构造
    点全部换成它。`--fork` 的路径 canonicalize 在 db 模式跳过。
  · 宿主 `session_db.rs` 增同款 `session_fs_for/scan_session_paths/read_text_db/
    file_meta_db`；`jsonl_repo_for` 改为 `Result` 并走该 fs；`list_sessions` 与
    `index_sessions` 在 db 模式从库键枚举（不再 read_dir）、头部/大小/mtime 从库
    取；`session_index::scan_root/read_session_header` 同样分支。
  · 补丁档：`E:/Temp/rpi-local-patches-20261206-session-mirror.patch`
    （会话镜像钩子 + redb fs + db 模式接线；重放在 20261126 之后）。
- **已验证**：
  · `rpi-harness` 的 `redb-fs` conformance 测试：create → append×2 → stats=2 →
    断言磁盘无 `.jsonl` → 从 redb 重开回读条目完整；
  · 真实库（`~/.rpi/sessions`，46 个会话）：独立探针 `JsonlSessionStorage::load`
    ×3、`read_snapshot` ×5 全部成功；
  · 单会话库帧：`cargo run --example session-db-dump` 打出 15 帧；
  · 默认模式（不设环境变量）= 原 JSONL 路径，应用正常（25 行会话、无错误浮层）。
- **未完成（硬阻塞）**：整应用以 `MIRACH_SESSION_STORE=db` 启动会在索引阶段
  （5 个根的扫描/快照都打完）之后 **SIGSEGV（exit 139）**，当时尚未定位。已排除：
  redb 同进程双开（返回 Err）、`read_snapshot` 本身（独立探针 OK）、存储层
  `load`（OK）。**后续见（六十七）：唯一相关异常 = 索引被插件轮询高频触发
  （3/s 到达 vs 单次 3–7s → 并发 6）；合流缓存 + 前缀读之后未再复现，db 仍
  opt-in——默认切 db 前先补多轮 run + 重启回归。**
- **模式切换注意**：默认（JSONL）与 db 模式互不同步——切到 db 会一次性导入并
  改名 `.jsonl.imported`（库已存在则不再导入，之后的 JSONL 便签不会追平）；
  切回默认需把 `.imported` 改回 `.jsonl`。两边的会话内容各自演进，别混用。

### 2026-12-06（六十七）db 会话存储：sqlite（Turso 同构）后端 + 索引合流缓存

> （六十八）已把 rusqlite 整个摘掉、sqlite 就是 libSQL 驱动；本节"rusqlite
> 驱动"的记述按当时状态保留。

（六十六）的 db 模式本轮补到可用；索引侧"插件轮询 × 全量重扫"的并发堆积
是整应用 segfault 前的唯一相关异常，已用合流缓存 + 前缀读压掉。

- **sqlite 后端**（`MIRACH_SESSION_BACKEND=redb|sqlite|turso|libsql`，缺省
  redb）：新文件 `crates/rpi-tools/src/sql_fs.rs`（feature `sql-fs`，bundled
  rusqlite）。同一 `FileSystem` 契约，表 `files(path,bytes,mtime)` / `dirs` /
  `leases`（`WITHOUT ROWID`），WAL + `BEGIN IMMEDIATE`（写事务即持久化边界，
  `sync_*` 无操作）。schema 与 libSQL/Turso 同形，换连接实现即远程同步。
  宿主 `session_db.rs::StoreFs{Redb,Sql}` 按后端分派，库文件
  `<root>/.store.redb|.store.sqlite`。
- **JSONL 契约的双后端一致性**：`rpi-harness` 的 `redb_fs_compat_tests` 加
  sqlite 版（feature `sql-fs`）：create → append → stats=2 → 磁盘无 `.jsonl`
  → 重开回读条目完整。两个后端都过。
- **首行 header 前缀读**（db 模式性能）：`read_session_header` /
  `read_first_line_store` 原先 `read_text_db` 读整块 blob（MB 级 × 46 会话），
  现为 `read_bytes_prefix_sync(key, 64KiB)`：sqlite 走 SQL `substr()`（整块
  不离开 SQLite），redb 无部分读、整值截断。前缀可能截断多字节字符 →
  `from_utf8_lossy` 补占位符；header 在截断点之前，不受影响。
- **索引合流缓存**（`main.rs::INDEX_SCAN_CACHE`）：`pi_sessions_index` 被
  host-rpc `session.list`（bots 插件轮询）以 ~2–3 次/秒调用，每次全量扫
  46+ 会话；db 模式单次 3–7s → 实测并发 6 个、队列无界增长。现在**同一
  `project_roots` 在 1.5s 内复用结果、锁内含扫描 = 单飞**。实机（sqlite，
  46 会话）p50 880ms → 1ms、p90 17ms；冷启动首扫仍在锁内完成。
  代价：新会话最晚 1.5s 才出现在索引里（动作路径自己的刷新不受影响）。
- **SIGSEGV 状态（如实）**：修复前 db 模式整应用曾 exit 139（索引阶段、64
  次调用后；无 panic、无 WER 事件、无 dump）。排除过：redb 同进程双开、
  `read_snapshot`/`load` 自身、存储层 conformance。唯一相关异常 = 上述并发
  堆积（6 路 × 40MB+ blob）。合流缓存 + 前缀读之后 **3×60s 实机未复现**，
  但因果未逐一证明（本机无 cdb/procdump）——**db 模式保持 opt-in**
  （`MIRACH_SESSION_STORE=db`），缺省仍是 JSONL；默认切 db 前先补一个真实
  多轮 run + 重启读回的回归。
- **补丁档（引擎，本地层）**：`E:/Temp/rpi-local-patches-20261206-db-store.patch`
  = 相对上游 `3fca028` 的**全量**本地 delta（11 文件 / 2155 行：镜像钩子 +
  redb_fs + sql_fs + 后端选择 + 双后端 conformance），**取代**
  `-session-mirror.patch`（后者只是它的子集）。同步上游时整档重放。
- **切回默认**：`.jsonl.imported` → `.jsonl` 改名（本轮已恢复 100 个文件，
  186 个 `.jsonl` 可用）；`.store.redb|.store.sqlite` 留着无碍。

### 2026-12-06（六十八）唯一 SQL 方言 = libSQL：rusqlite 全数摘除（生产级，不兜底）

用户："你来决定，不要做简单版的，要生产级的，不要兜底策略"。定案并落地：**应用
里只存在一个 SQLite 实现 = libSQL（Turso 自家引擎）**，`rusqlite` 与
`libsqlite3-sys` 从引擎与宿主的依赖图里完全删除（lockfile 中 0 条）。

- **为什么必须二选一**：libsql-ffi 与 libsqlite3-sys 都编译 bundled sqlite，
  C 符号 `sqlite3_*` 同名。谁先初始化决定全部调用的落点：libsql 先、rusqlite
  后用 → SIGSEGV（读到一半 139、位置漂移、无 panic）；rusqlite 先 → libsql 的
  `sqlite3_config(SERIALIZED)` 断言 abort。两者并存必然踩。
- **`rpi_tools::sql`（feature `libsql-fs`）= rusqlite 形状的同步外壳**：
  `Connection`（`parking_lot::ReentrantMutex` 串行——可重入成立
  `&transaction → &Connection`；其它线程在事务期间阻塞，等于 `&mut` 借用语义）、
  `Transaction`（Drop 未提交 = 回滚）、`Statement`/`Rows`/`MappedRows`、
  `params!`/`ToSql`/`FromSql`/`OptionalExtension`/`OpenFlags`/
  `TransactionBehavior`/`Error::SqliteFailure(code)`（约束冲突按低位码识别）。
  内部 `futures::executor::block_on`（本地驱动不依赖执行器）。**同步外壳不得在
  `futures::executor::block_on` 内层再调用**（内层 LocalPool panic）。
- **迁移面**：引擎 `host/**`（17 文件）、`rpi-durable` sqlite backend、宿主
  `pi_groups / pi_peer_runs / hosted_rooms/**`；导入行 `rusqlite::*` →
  `rpi_tools::sql::*`，`params![]`/裸 `[]` 参数改 `()`，`set_limit(LENGTH)`
  删除（libsql crate 不暴露；`MAX_RECORD_BYTES` 的 Rust 侧检查仍在）。
- **db 模式的会话面收口（本轮新发现的文件假设）**：`summarize_session_file`、
  `session_metadata_at`、`list_entries_sync`、fork/import 的 staged 拷贝与
  publish、TUI 的 import 源存在性、选择器 containment、锁检查全部按模式走
  （库内前缀/尾窗读、fs 内重命名、lease 表判锁）。配套补齐 fs 语义：入参统一
  `fs_key` 归一、`list_dir` 报 Directory、`create_dir(recursive)` 建祖先、
  `read_bytes_prefix_sync`/`read_bytes_range_sync`/`is_dir_sync`/
  `lease_held_sync`；写库的 mtime 改为**进程内单调递增**（毫秒同刻会导致排序
  平局）；进程内按归一化根共享一个 `Database`。
- **Windows 两处真修**（原本就红）：bucket 名编码先剥掉 `\\?\` 前缀并把
  `? * " < > |` 映射为 `-`（文件模式建目录 os error 123）；profile 的 shell
  支持非绝对路径（按 PATH 解析，Windows 试 `.exe`），解析不到才拒绝。
- **默认与开关**：`session_store_is_db()` 缺省 true，`MIRACH_SESSION_STORE=jsonl`
  显式回退；`MIRACH_SESSION_BACKEND=redb|sqlite`（turso|libsql 是 sqlite 的
  别名，均走 libSQL）；镜像 `MIRACH_SESSION_DB` 缺省关。文件 `.store.sqlite`
  （libSQL/SQLite 格式，旧 rusqlite 库可直接开）。
- **验证**：引擎 lib 1424 过 / 3 ignored；`experimental_durable_cli` 9 过
  （该组逐字节断言 JSONL 语义，固定用 `MIRACH_SESSION_STORE=jsonl`）；
  `native_durable` 那组 integration 仍是**既有** fixture 构建失败
  （plugin_stub.dll 未产出，与方言无关）；宿主 776 过；实机默认/turso 各 2×45s
  全活、0 索引错误、无 segv。
- **已知取舍**：libsql 本地驱动无 `set_limit`；`Rows` 立即物化（rusqlite 惰性）。
- **（补充）数据模型 / 索引 / 读写（2026-12-06 晚，问"都做完了吗"后的补齐）**：
  当时**没做完**——数据模型仍是 `files(path→bytes,mtime)` 的"一会话一 BLOB"，
  没有 entry 行级表；索引只有 path 主键，`file_meta` 要读整块、键列举全表扫；
  append 是读整块再整行写回。已补三件不改契约的：
  1. `files.size` 列（写入维护 + 旧库 `ALTER TABLE`/`UPDATE length(bytes)` 迁移），
     `file_meta_sync`/`exists` 改读列，不再加载 blob；
  2. `append_file` 改 SQL 侧 `CAST(bytes || CAST(?2 AS BLOB) AS BLOB)` +
     `size = size + n`（不再把 blob 搬进 Rust 再搬回；`||` 的结果类型是 TEXT，
     必须外层再 CAST 回 BLOB，否则 `FromValue<Vec<u8>>` 直接 unreachable panic）；
  3. 键/目录前缀扫改**主键区间**（`path >= p AND path < p+1`、redb 用 range 提前
     break），`list_file_keys_prefix_sync` 供索引使用；
  4. 单文件字节上限守卫 `rpi_tools::check_size`（默认 64 MiB，
     `MIRACH_FS_MAX_BYTES` 覆盖）：写/追加超限即 `Invalid`，不静默 OOM。
  **仍未做（下一轮）**：entry 行级表（session_id/seq/type/parent_id/payload 分离，
  替掉 JSONL 文本 blob）、按 seq 游标分页 + 骨架两阶段查询、"redb 热 + libSQL
  冷"的分层读（现状是二选一后端，不是缓存层）、`SELECT` 只取所需列。
  **→ 已由（六十九）补齐。**

### 2026-12-06（六十九）entry 行级表 + ord 分页 + redb 热层（当前有效）

用户："没做完，最核心的一条还在"——按数据模型层补齐，不再动 `FileSystem`
契约（replay/reducer/lease 零改动）。**段化是契约内语义，两个后端同一判据**
（`rpi_tools::jsonl_segment`），不是 libSQL 独有旁路。

- **表/键**：只有以 `.jsonl` 结尾的键走进 `entries(path, ord, seq, kind,
  entry_type, parent_id, bytes)` 行表（`PRIMARY KEY(path, ord)`），`files.bytes`
  留空、`size` 维护逻辑长度；`.jsonl.tmp`（原子发布暂存）、`.jsonl.imported`
  （留档）与杂项仍是 BLOB。redb 侧是 `entries` 表 + `segmented`/`sizes` 标记表。
- **不变量（按现有调用点逐条对齐）**：`append` 只插新行，撕裂尾行（无 `\n`）
  先合并并在补齐后重解析；`truncate` 按字节裁到行、改写跨界行、删后续行
  （含 `len=0`）；`rename` 按**目标后缀**段化/反段化（`.tmp→.jsonl` 发布、
  `.jsonl→.imported` 留档都会正确物化）；`remove` 同时删行；`exists` / `meta` /
  `file_info` / `list_dir` 走列/标记，不再加载 payload。
- **读**：整读是行拼接；前缀/尾窗按行覆盖（尾窗从尾部反向取）；新增
  `entry_skeleton_sync`（`ord/seq/kind/type/parent/长度`，无 payload）与
  `entry_page_sync(after_ord, limit)`（含 payload + 下一页游标），BLOB 旧文件
  在骨架/分页路径整块解析兜底（正确但慢）。宿主封装
  `session_db::{entry_skeleton_db, entry_page_db}`（分页入口，UI 消费方待接）。
- **单条上限**：`jsonl_segment::check_entry_size`（默认 16 MiB，
  `MIRACH_ENTRY_MAX_BYTES` 覆盖）逐行校验；整文件 64 MiB 守卫保留。超限 =
  `Invalid`，不静默截断。**旧 BLOB 会话首次 append 会一次性转行表**（此后不再
  整块重写）；转换时超限同样报错。
- **redb 热层（缺省后端）**：`rpi_tools::hot_fs::HotCacheFs`（缺省即
  hot；`MIRACH_SESSION_BACKEND=redb` 显式退回纯 redb）。冷库 = `.store.sqlite`
  唯一真相，热缓存 = `.store.redb`。只缓存
  ≤`MIRACH_HOT_MAX_BYTES`（默认 2 MiB）的整段读，缓存体 = `[mtime LE][bytes]`
  且命中要求与冷库当前 `(size, mtime)` 一致；写路径**冷写成功后**才失效热键，
  不存在热层更新的窗口。超过 256 个热文件按 mtime 最旧淘汰。元数据/前缀/
  区间/目录/租约恒走冷库。
- **踩过的真坑**：redb 的 `range((path, 0)..)` 上界不封口，`next_back()` 会取到
  排序更后的**别的文件**的行 → `last` 判空逻辑把 header 行覆盖（实机形状
  "line 1 is not a header"）。所有 tuple range 必须
  `(path, 0)..=(path, u64::MAX)`。另一个：`||` 拼接结果是 TEXT，必须
  `CAST(... AS BLOB)`（（六十八）已记）。
- **索引不再整篇回放**（`fast_message_count_db`）：骨架上的 entry 带
  `id/lane/leaf_id`，叶子 = 最后一条作用于 main 的事件（lane 行给显式
  `leafId`，带 `lane=main` 的 entry 自身推进叶子），沿 `parentId` 回溯数
  `type=message`，语义与引擎 `branch_overview("main")` 同值（分叉用例断言
  两边相等）。无 main lane / 旧行缺 `id` / 悬空 / 环 → 退回 `read_snapshot`。
  名字取引擎 `summarize_session_file`（头+尾窗，不整读）。
- **切 hot 不丢数据**：冷库缺失键从旧 redb/热缓存单向补齐
  （`import_missing_from_hot`，不覆盖、剥戳记、成功才写 `.redb-imported`
  标记）。戳记判据要求毫秒值 1e12..4e12 且载荷以 `{` 开头（裸 JSON 前 8
  字节 ≈4e18，单看 `>1e12` 会误剥）。库后端无目录行，键枚举走新增的
  `list_file_keys_recursive`。
- **双向可逆**：切到 sqlite 时也从 redb 补缺失；显式切回 redb 时从 sqlite
  补缺失（`.sqlite-imported`）。所有方向都只补缺失，不覆盖、可反复执行。
- **libsql 两个语义坑（默认切 hot 后才暴露）**：`list_dir` 原先把 dirs 行
  当普通 File 上报，仓库的递归列举看不到子目录（所有 selector 会话列不出）；
  已按 Directory 上报并与 redb 对齐。`create_dir` 原先忽略 recursive；已补
  祖先插入。**新后端直接复刻 redb 的目录语义，不要只实现文件面。**
- **redb 行表换名 `entries_v2`**（实机坑）：redb 按值类型校验表，给
  `entries` 加列后旧六字段表 `open_table` 直接报类型不符，所有写入失败
  （测试形状 `Kind(NotFound)`）。当前表名 `entries_v2`，open 时把 v1 / 过渡
  八字段旧表整表迁入并删旧表，失败留待下次 open 重试。libSQL 不需要。
- **旧行元数据一次性回填**：schema 迁移给 `entries` 加列后用 `meta` /
  redb `META` 的 `entries_backfilled` 标记各回填一次（重抽 `id/lane/leaf_id`，
  单条超限的行跳过并让该会话走回放）。**标记只在回填成功后写**。
- **自动命名的首个 user 文本也走骨架 + 单行分页**（`first_user_text_db`）：原
  `first_user_text_at_path` 用 `std::fs` 打开，db 模式根本没有文件（静默失败）。
  现在 db 模式按 ord 逐条取候选 payload，判据与 jsonl 分支相同（20k 条 / 4MiB
  上限）。这是分页读的首个真实 UI 消费方（`pi_session_first_user`）。
- **尾部预览（peek_session_tail）也按存储模式分流**：库模式骨架倒序取尾段、
  逐行分页取回后复用原父链裁剪（`finish_peek_chain`）；原实现纯 `std::fs`，
  db 模式必然失败。非库内路径（jsonl 文件）仍走文件版。
- **使用统计也按存储模式分流**：`collect_session_files` 对库内根走键列举、
  `ingest_file` 对库内会话整段取回后走原逐行聚合器。原实现纯 `std::fs`，
  默认 db 下页面必然空。实机探针 `MIRACH_DEBUG_USAGE=1`：47 会话 / 1331 轮 /
  443,388,649 tokens、0.65s 聚合完成。
- **验证**：rpi-tools 191 过 / 1 既有 os_env 3s 超时（基线同样红）；两个后端
  的段化往返（写/追加/前缀/尾窗/撕裂行/截断/双向 rename/骨架/分页/超限/旧
  BLOB 转换/元数据回填）全过；harness `redb_fs_compat_tests` 3/3；
  rpi-cli `session::` 94 过；`experimental_durable_cli` 9 过；宿主 785 过 /
  3 ignored（含分叉计数与引擎同值、首个 user 文本与尾部预览的分页读、
  双向后端补齐）；npm test 1210 过；
  实机 `hot` 后端 + 独立数据目录启动 60s 存活、AGUI 监听、无 panic。
- **引擎提交/补丁档**：`60c6371`；本地全量 delta =
  `E:/Temp/rpi-local-patches-20261206-entry-rows.patch`（相对上游 `3fca028`，
  11624 行，取代上一份 entry 前版本）。
- **实机迁移证据**：
  `MIRACH_DEBUG_DB=G:/mirach-harness/.rpi/sessions/.store.redb` 跑探针 →
  `OPEN OK keys=82`、首行骨架 `("header", Some("empty"), None)`（id 已从 v1 payload
  迁出），真实库无写失败。
- **真实 profile 根迁移**：`风格和/sessions` 经 `MIRACH_DEBUG_ROOT` 探针
  `IMPORTED keys=9`，`.store.sqlite` 落到 1.7MB、WAL 文件消失（开库截断）。
- **真实默认 hot 迁移**：`C:/Users/Administrator/.rpi/sessions/.store.sqlite`
  由 20MB 增到含 103 键（旧 sqlite 与 redb 并集），冷读探针
  `COLD OK keys=103`、键为真实会话；总根按缺省 hot 正常加载。
- **仍欠**：BLOB→行表转换、首次回填与首次后端补齐都是一次性成本；会话正文
  的打开/回放仍是整篇（分页接口已就绪，引擎 replay 尚未按页懒加载）。

## 2026-12-07（七十）切换会话不闪开场/不上下跳；发送失败必须可见（当前有效）

用户："会话没搞好的时候，发送什么都提示也没回复？错误提示呢？" +
"切换会话的时候内容打开会上下跳一下，还会出现开场标识的动画。"

- **切换抖动根因**：`switchToThreadPath` 里 `setEngineAttaching(true)` 放在
  `await peekTranscriptTail` 之后；点击到 peek 返回之间消息为空、又不在
  loading → `isNewChatView` 成立：布局按空对话**居中收缩**、还在第一帧真实
  挂载了一次开场 `ParticleText`（粒子动画），消息落地后再撑开。
- **修法**：`const warm = ...` 之后**同步** `setEngineAttaching(!warm)`
  （首帧前）；`Thread` 的 `isEmpty` 改由纯函数 `isEmptyLayout(newChat,
  attaching, historyLoading)` 判定，装配/加载期都不算空布局。骨架分支互斥
  （装配骨架优先，历史骨架只在非装配期），失败回滚只在仍是当前选中时执行
  并撤装配标记。新增 `thread-empty-layout.test.ts` 守卫。
- **发送静默根因**：`onNew` 抛 `MessageNotSentError`（endpoint 未就绪 / 建
  会话失败 / 附件不完整）只让 assistant-ui 回填草稿，**不显示任何文字**；
  `postRun` 在 endpoint 为空时直接 `return`。用户看到"点了什么也没发生"。
- **修法**：`onNew` 全路径 catch → 先 `errorBridge.setError` 再重抛（草稿/
  附件照旧回填，红条可见）；`postRun` 无 endpoint → 消息放回队列 + 可见错误，
  端点恢复后由 2s 对账续发。POST 非 2xx / RUN_ERROR 的既有可见链路不变。
- **验证**：`npx tsc --noEmit` 改动文件 0 新增错误；`npm test` 108 文件 /
  1212 用例全过；实机切换观感由用户验收（本机无 CDP）。

## 2026-12-07（七十一）libSQL 启动死锁根治：递归 CTE 是元凶（当前有效）

用户："软件进不去主页了" + "引擎加载失败"（启动页 45 秒超时，侧栏恒空），
随后要求"根治，不要简单版，要生产级"。

- **现象**：默认 hot 后主界面已渲染，但启动页看门狗 45s 报"启动超时：45 秒内
  未连上引擎事件流"；侧栏"暂无会话"；进程 35 线程 Wait / 1 Running；
  插桩显示连接锁 `conn got` / `conn drop` 计数失衡（一次查询拿到锁后
  `Rows::next()` 永不返回）。
- **隔离方法**：把真实库复制到临时目录，跑 8 线程 × 200 次的压测
  （`debug_stress_facts`，`MIRACH_DEBUG_COLD` + `--ignored`）：
  - `file_meta_sync`：0 死锁；`entry_skeleton_sync`：0 死锁；
  - `session_facts_sync` 的**递归 CTE**：8 线程**首轮全部挂死**。
- **根因**：libSQL 0.10 本地驱动对**递归 CTE + 并发结果流**会死锁
  （`query()` 返回后 `Rows::next()` 等不到唤醒）。这不是锁的问题——
  连接锁换 `futures::lock::Mutex`、去掉 open 里的 TRUNCATE checkpoint 都只是
  降低触发频率，没有根治。
- **根治**：`session_facts_async` 完全去掉递归 CTE——
  1. 计数在**骨架元数据**（`entry_skeleton_async`，只读 `SELECT ord,id,parent_id,...`）
     上做 Rust 回溯，与 redb 版同一算法；
  2. 名称取最近 16 条 fact 的**非递归**查询，倒序命中第一条 name fact；
  3. 同步面只保留 `block_on` 包装；宿主 list 用 async await，index 用 sync
     在运行时外执行。
  压测 `session_facts` 8×200：**全过，1.37s，0 死锁**。
- **其它保留项**：`futures::lock::Mutex`（执行器无关，仍比 tokio Mutex +
  block_on 稳）；open 不做 TRUNCATE checkpoint（交给 wal_autocheckpoint）；
  旧 BLOB 一次性转行表 `segments_migrated`；`pi_list_sessions` /
  `pi_sessions_index` 失败打印真实错误；临时诊断打印已全部删除。
- **默认**：hot 恢复缺省（sqlite 冷库 + redb 热缓存）；redb 可显式指定。
- **验证**：宿主 785 过 / 3 ignored；rpi-cli `session::` 94 过 / 2 ignored；
  rpi-tools 193 过 / 1 既有 os_env 超时。实机（hot 默认）：启动页正常退场、
  侧栏 54 行、无"暂无会话"、无 panic。
- **纪律**：libSQL 本地驱动**禁用递归 CTE**（后续任何复合查询要么拆成
  非递归 SELECT + Rust 计算，要么先压测再上）。压测入口保留：
  `MIRACH_DEBUG_COLD=<db> cargo test --lib --features libsql-fs -- debug_stress_facts -- --ignored --nocapture`
  （注意 `cargo test` 偶发不执行 ignored，可直接运行测试二进制）。

## 2026-12-07（七十二）切换会话"上下跳一下"：恢复请求只发一次 + 装配期不滚（当前有效）

用户："切换会话，会话显示会从上面或者下面跳一下位置。"

- **根因（两次校正）**：滚动恢复请求此前在切会话链上发了**三次**——
  warm 在 `open_session` 成功之后，cold 在 `peekTranscriptTail` 落投影之后、
  以及文件水合完成之后。每次 `requestRestore` 都会起一轮新的按帧校正；
  peek 的短内容与 hydrate 的长内容高度不同，用户看到的就是内容先定位到
  A 再被校正到 B（向上或向下跳）。
- **修法**：
  - `runtime.tsx::switchToThreadPath`：`setActive` / `setCurrentThreadId` /
    `showChat` 之后**同一拍**只发一次 `threadScrollBridge.requestRestore(id)`；
    warm/cold/peek/hydrate 路径上的三处重复请求全部删除。
  - `thread.aui.tsx`：恢复循环改 `useLayoutEffect`（绘制前校正）；新增
    `attachingRef`（每渲染刷新 `engineAttaching`）——装配期（骨架/open/
    hydrate 在途）**一帧都不应用滚动**，只等标记落下；高度连续 **2 帧**
    不变才 `consumeRestoreRequest`（单帧会在 peek→hydrate 空档误收工）；
    超时从"120 帧≈2s"改为 `performance.now()+8000`（流式长会话留足时间）。
- **验证**：全量 `npx tsc --noEmit` **0 错误**；`npm test` 108 文件 /
  1212 用例全过；实机（hot 默认，Vite HMR）在 3 个会话间往复切换，内容
  定位在各自持久化位置、无开场粒子、无中途第二次定位。

## 2026-12-07（七十三）侧栏列表的"第二真相"闸门：登记表只补存储确认存在的行（当前有效）

用户："会话不是只有一个真相源吗，会话没有了，列表从哪映射的？"（实机：
侧栏有一行点开报 `无法打开会话：会话库缺少 …\.jsonl`，而该文件/键在磁盘与
四个冷库里都不存在）。

- **现状（不是单源）**：内容真相 = 冷库 `files`/`entries`（hot redb 只是
  读缓存，写入永远落冷库，命中校验 `(size,mtime)`）；但侧栏行 = 三输入合并
  （`runtime.tsx` 的 `refreshThreads`）：
  1. `pi_list_sessions`（活动根冷库键）；
  2. `pi_sessions_index`（跨项目根/profile 冷库键）；
  3. `workspaceSessionIndex`（localStorage
     `mirach.harness.workspace-sessions.v1`）——`mergeWorkspaceSessionRows`
     把列表/索引都没有的 id 作为补行。
- **幽灵行根因**：登记表是第二份持久化行来源，只有删除成功路径才
  `remove(id)`（`runtime.tsx` onDelete）；文件/存储键因迁移、重建、外部
  删除或写入失败消失时，登记行永久保留，列表照画、点开才报错。
- **修法**：新增纯函数
  `filterConfirmedRegistryRecords(records, confirmedIds)`（
  `workspace-session-registry.ts`）：索引成功时只保留 `pi_list_sessions`
  基线 ∪ `pi_sessions_index` 里真实存在的 id；`confirmedIds === null`
  （索引拉取失败）保留全部——失败面已可见，不把失败伪装成空列表。
  `runtime.tsx` 在 `mergeWorkspaceSessionRows` 前接这道闸门。删除路径
  不变（仍 `remove(id)`）。
- **不要**把闸门做成"删 localStorage 记录"：会话可能因索引部分失败暂时
  不可见，渲染过滤可逆，删存档不可逆。
- **验证**：`npx tsc --noEmit` 0 错误；`npm test` 108 文件 / **1215 用例**
  全过（新增 3 条闸门用例）；实机切回本体触发 refreshThreads：幽灵行
  「只回答：1+1 等于几？」消失，真实行（54 个行按钮 / 27 会话，含
  「回复1」「只回答：2+2」）仍在。

## 2026-12-07（七十四）old 存储补齐的真相源方向 + 列表/恢复的坏键处理（当前有效）

（七十三）之后继续清存储线的边角，实机顺手复现了启动恢复报 `os error 2`。

- **对端补齐写错了目标（真 bug）**：`ensure_store` 的 hot 分支把
  `import_missing_from_hot(redb → composite)` 的 target 传成了 **composite**；
  `composite.exists` 命中热层 → 热层独有的键永远不会补进冷库（冷库是唯一
  真相，热层只是缓存）。修法：target 明确取**冷库**（`StoreFs::Hot` 的
  `cold`），redb/sqlite 分支仍写自身库。marker 改名
  `.redb-imported` → **`.redb-imported-cold`**（旧 marker 是错方向那一轮
  写的，必须让它重跑一次）。测试加断言：补齐后**直接开 sqlite 冷库**读
  到该键（此前只经 hot.read_text 断言，热层命中会冒充成功）。实机：启动
  后冷库 107 → 109 键，补回两条只在 redb 里的会话。
- **`pi_list_sessions` 不再一坏键全灭**：库模式逐键 `file_meta_db`，失败
  只跳过该键并 `eprintln`（键列举与 meta 之间有并发删除窗口）。旧实现
  `?` 掉整个列表，侧栏会整片回退旧快照。
- **peek 缺键语义**：库模式下键不在库、磁盘也没有 → 明确报
  `会话库缺少 <path>`；磁盘还有文件（未迁移/测试夹具）仍走文件版，不把
  两种缺失混成 `os error 2`。
- **删除当前会话清 `lastSessionPath`**：旧实现只清滚动/队列/草稿，启动
  恢复记录仍指向已删路径，下次启动必报一次"恢复上次会话失败"（启动
  catch 里本来就有 os error 2 清理，但删除时清掉更直接）。
- **验证**：cargo test **786 过** / 3 ignored；`npx tsc --noEmit` 0 错误；
  `npm test` 1215 全过；实机新二进制启动无恢复错误、侧栏 54 行、幽灵行
  仍被（七十三）闸门挡住。

## 2026-12-07（七十五）空会话落盘：create 即写 header + 删除在库模式已坏 + 清扫判据过期（当前有效）

用户："空会话为什么会落盘？看看逻辑"（侧栏出现 0 消息 New Chat 行）。

- **落盘来源（代码事实）**：会话在引擎 `session::build` 时立刻写 header +
  rpi_goal 扩展写 `goal-state` custom 条目，所以文件在**没有任何 message**
  时就已经存在（`messageCount` 仍为 0）。触发路径：`pi_create_bot_session`
  /`pi_ensure_main_session`（`ensureDraftSession` 在 POST **之前**执行）、
  bot canonical chat 的立即铸造。插件 draft（`host.newChat` +
  `workspaceOwnerKey`）确实不建会话，但非 draft 路径/首次发送仍会建。
- **为什么以前没收干净（三条）**：
  1. 唯一清理时机是“离开当前会话”的 `pruneEmptyCurrentSession`；**直接关
     进程**不经过它。
  2. 启动清扫只认 `name === 'Bot Chat'`——2026-11-25 起 `session.create`
     无标题（空名/New Chat），未命名空壳和锚被清的 canonical chat 全部漏掉。
  3. **`pi_delete_session` 在库模式从未成功**：无条件
     `std::fs::remove_file(path)`，而库模式磁盘上没有 `.jsonl`，恒
     `NotFound`。侧栏删除空会话、启动清扫都静默失败（只剩 console）。
- **修法**：
  - `delete_session` 库模式走 `session_root_of(path)` →
    `session_fs_for(root)` → `FileSystem::remove` 删**存储键** + 伴生键；
    jsonl 模式保持删文件。
  - 新增纯函数 `emptySessionVictims`（`empty-chat-sweep.ts`）：清扫判据
    收敛为**确认 0 消息（`messageCount` 必须是 number，null/缺失不删）+
    不在保护集**，不再按名字。保护集 = 活动/live + 发件箱/队列里仍有条目
    的 id（outbox 的 retire 会留空桶，必须看数组长度）；启动恢复目标不
    保护，删掉后清 `lastSessionPath`。
  - 启动链 `await sweepEmptyBotChats()`（原本 `void`）：先删完再走恢复与
    刷新，否则启动那轮 refreshThreads 会先把将删的行灌进列表（实机复现：
    清扫成功但行要等下一次刷新才消失）。
  - 诊断键 `mirach:last-empty-sweep` 记录 index 行数/保护集/victim ids；
    `session_db::debug_facts_one_real_file`（`MIRACH_DEBUG_FACTS`）保留。
- **验证**：cargo test 787 过 / 4 ignored（新增库模式删除用例）；tsc 0；
  npm test 1218 过（新增清扫判据 3 用例）。实机：手工向库塞一条 0 消息
  会话 → 启动后 `files/entries` 归零、首屏列表 0 条空行；上一轮 12 条
  空壳文件（6 会话）也已被历史清扫删掉。

## 2026-12-07（七十六）库模式 `std::fs` 假设的全面审计；回放耗时实测（当前有效）

（七十五）修掉 `delete_session` 后，按同一根因（库模式磁盘上没有 `.jsonl`）
审计了其余按路径操作的宿主面：

- **修掉**：
  - `file_stamp`：无条件 `std::fs::metadata` → 库模式改走
    `session_db::file_meta_db`。它供 `messages()`（derived_cache_key）、
    `session_stats_projection`、`snapshot_stats_cached` 三处使用——旧实现
    在库模式一律 Err，消息派生/统计条会直接失败。
  - `snapshot_stats` / `fold_stats_projection`：`std::fs::read_to_string` →
    新 `read_session_text`（库模式 `read_text_db`，文件模式原样）。
  - `sessions_usage` 的存在性判断：`Path::exists()` → `session_exists`
    （库模式看键）。旧实现库模式恒跳过，用量面恒空。
  - `pi_get_session_messages`（静态面板/侧窗/插件按路径读历史）：改走
    `pi_session::read_session_text`。
  - `first_user_text_at_path`：库内无键且盘上也无文件 → 明说
    `会话库缺少 <path>`，不落 `os error 2`。
  - `list_sessions`：库模式不再先 `read_dir(base)`（目录可不存在，
    `ensure_store` 会建；先读会把库内有会话误判成空表）。
- **验证**：cargo test 788 过 / 5 ignored（新增库模式 usage 统计读用例）；
  cargo check 0 错误；实机启动正常。
- **回放耗时实测**（`session_db::debug_replay_real_file`，
  `MIRACH_DEBUG_REPLAY=<path>` + `--ignored`）：11.7MB / 2042 消息debug
  构建整段 replay **1035ms**，2.27MB 也同量级——比 2026-11 记录的 4.9s 低，
  引擎 lazy replay 的收益优先级下调（打开已有 peek 秒开兜底）。

## 2026-12-07（七十七）`fs_list` 库模式映射存储键（当前有效）

`workspace-session-registry::resolveSessionPath` 用 `fsList(会话目录)` 按
`_<id>.jsonl` 后缀定位会话文件；库模式目录里没有 `.jsonl`，旧实现恒失败
（只在 `pi_list_sessions` 恰好命中前的回退里可见）。

- `fs.rs` 新增 `session_store_root_for`（从目录向上找含 `.store.*` 的根）与
  `list_session_store_dir`：命中会话根时，`fs_list` 按存储键合成直接子项
  （子目录 + `.jsonl` 文件），**并 union 磁盘上未迁移的 jsonl**（伴生
  `.lock/.progress.jsonl` 不列）；其余目录仍走原 `read_dir`。
- 测试锁上移到 `session_db::test_env_lock()`，`fs` 与 `session_db` 的库模式
  测试共用（后端 env 是进程级的）。
- **验证**：cargo test 789 过 / 5 ignored（新增 store 键 + 磁盘并集用例）；
  实机启动正常。

## 2026-12-07（七十八）审批跨句柄收集：后台会话也能点 needs-input（当前有效）

v0.1.7 起后台 run 不会被切走杀掉，但 `pi_pending_approvals` 只读 **live**
句柄的邮箱——后台会话走到审批点时，条目留在它自己的 retired/mains 邮箱里，
侧栏看不到、`$workingSessionIds` 语义缺失（AGENTS 旧边界：「后台会话无
busy 投影」的后半）。

- `pending_approvals` 改为遍历 **live + mains + retired** 的 ui_dialog 邮箱，
  每个条目带 `sessionPath`（handle → 行归属）；`retain_dialogs` 用"任一邮箱
  仍 pending"做并集，避免只按 live 清掉后台条目。无句柄 = 清理空表。
- `approval-bridge`：`PendingUiRequest.sessionPath?`；`samePending` 把它纳入
  结构比较（路径变化也要通知）。新增纯函数 `pendingForSession`：卡片只画
  **当前会话**的审批（路径大小写/分隔符归一；无 sessionPath 的旧行照旧；当前
  路径未知时不过滤）。
- 侧栏 `needsInput` 判定：`m.id === needsInputThreadId` **或**行的 path 命中
  pending 的 sessionPath 集（后台行按路径点亮）。`profile-rail` 的
  needs-input 计数同样按 pending.sessionPath → catalog 行 → profile 归组，
  不再只看"当前活动会话"。
- **验证**：cargo test 789 过 / 5 ignored；tsc 0；npm test 110 文件 / 1221 过
  （新增 pendingForSession 3 条）；实机启动正常。**跨句柄审批已实机验证**：
  会话 A 触发 bash 审批 → 切到会话 B（卡片隐藏、A 行 orange needs-input、
  A 后台保持运行）→ 切回 A 卡片仍在 →「允许一次」→ 工具执行、输出 hello、
  行点恢复。

## 2026-12-07（七十九）失效登记行修剪（七十三的收尾，当前有效）

（七十三）让失效登记行不再显示，但记录一直留在 localStorage。本批在启动
清扫里加修剪：索引**成功扫描过**（root.exists 且 error=null）的根里、索引
已不存在的 id → `workspaceSessionIndex.remove(id)`；no-path 记录与未扫描根
（盘断开/新环境）保留（"没扫到"≠"没有"）。

- 纯函数 `unconfirmedRegistryIds(records, indexedIds, scannedPrefixes)`
  （路径 `/`+小写归一），runtime 只负责 remove；bot 双锚指向未索引 id 也
  一并清空（悬空身份，下次点击重铸）。
- 诊断键 `mirach:last-empty-sweep` 加 `pruned` 计数；**注意该键存于
  localStorage 的 UTF-16 值**（读 leveldb 时按 latin1 找 ASCII key、UTF-16
  解码 value 才能看到）。
- **验证**：tsc 0；npm test 110 文件 / 1224 过（新增 3 条修剪判据）；实机
  重启 marker `pruned:0`（当前登记表已无失效行）。

## 2026-12-07（八十）断档重水合的水位裁剪：快照已覆盖的帧只推游标（当前有效）

`resyncThread` 旧流程「先取水位 → 水合 → SEEK(旧水位) → RUN_PARTIAL」有个
窗口：水合 await 期间 mux 仍在投递缓冲帧，这些帧先 reduce 再被 HYDRATE 整段
替换，随后重放又可能把已落盘内容再 reduce 一遍（气泡重复/顺序错）。

- **actor**：`TurnContext.seekDedupe?: {until, ids:Set<messageId>}`；
  `SEEK` 可带 `dedupeUntil/skipIds`（普通 SEEK 置 null）；
  新增 `SEEK_SKIP`（只把 lastEventId 单调推进到 id，不 reduce——不推进会让
  下一帧跳号 → 反复重水合）。
- **mux 投递**：帧到达先过 `shouldSkipReplayFrame(dedupe, seq, messageId)`
  （seq ≤ until 且 messageId 已在快照 → 丢；无 messageId 的 run/tool 帧
  照常 reduce，因为 HYDRATE 清了 runRows，需要它们重建在途段）。
- **resync**：水合成功后再取一次水位作 `dedupeUntil`，`skipIds` = 水合后
  投影里的 message id 集；SEEK 直接拨到后水位（之前已投递的帧为此前窗口
  覆盖）。后水位获取失败退回前水位（旧行为，可能重复）。
- **验证**：tsc 0；npm test 110 文件 / 1229 过（新增 turn-actor 3 条 SEEK
  语义 + shouldSkipReplayFrame 2 条）；实机启动正常。真实断档（流中拔连接）
  的观感验收留待真模型批。

## 2026-12-07（八十一）assistant-ui 0.15.22 → 0.15.38 升级（当前有效）

stash `wip-after-0105` 里的依赖升级部分先单独落地（WIP 的 composer 改造/
emojibase 资产**未**一起进，stash 保留）。升级面（package.json）：
`@assistant-ui/react` 0.15.38、`react-generative-ui` 0.1.12、
`react-markdown` 0.14.26、`react-mcp` 0.1.29、`react-syntax-highlighter`
0.14.7、`react-ui` 0.2.1（新）、`store` 0.3.25；`overrides` 钉
`@assistant-ui/tap` **0.9.27**（0.9.18 的 getSnapshot 死循环教训见工具链表）。

- 代码零改动即通过：`npx tsc --noEmit` 0 错误、`npm test` 111 文件 /
  1229 过、`npx vite build` 成功。实机 dev：首屏曾空白——原因是 vite 重启后
  首次 **依赖预优化**（cold optimize）尚未完成，页面 reload 一次后完整渲染；
  之后重启应用直接正常（Admin/会话树/输入卡/统计条都在）。
- **dev 排障提示**：升级依赖后先 `npm run dev` 等它把 optimize 跑完再开
  WebView；`vite build` 不能证明运行时 dep 正常（它是构建期 bundle）。

## 2026-12-07（八十四）表情反应与 emojibase 资产整体撤除（当前有效）

用户："没用，删除吧"。`git revert e5b86f1 a6561de` 完整回退两批：
- UI/store（`elements/message-reactions.tsx`、`message-reactions-store{,.test}.ts`）；
- `vite.config.ts` 的 `mirach:emojibase-assets` 插件与 `emojibase-data`
  devDependency（`npm install` 同步移除 node_modules 条目）。
- 原因记录（避免再捡回来）：pi 无 `message.react`，动作是纯本地标记，模型
  不感知也不回应，与已有 👍/👎 feedback 语义重叠；等引擎有反应面再考虑。
- 验证：tsc 0、npm test 111 文件 / 1229 过（回退后仍全绿——revert 自带用例
  一并移除）。

## 2026-12-07（八十五）数据库收尾：上游 PR + usage 分页读（当前有效）

- **上游化已启动**：引擎存储批已在新分支 `feat/session-entry-rows`（base
  `main@f7e6452`，47 文件 9397 行）以单提交重建，`cargo check -p rpi-cli
  --all-targets` 过、rpi-cli session 93/2 ignored、rpi-tools 168（1 条既有
  os_env 3s 超时）。已推送 fork `HQZ1111/pi-rust`，issue **#550**、PR
  **#551**。本地引擎树仍 detach 在 `60c6371`（含宿主补丁层：approval
  session_mode 等，latest main 没有），宿主编译用这棵树；**同步到 PR 分支
  时必须重放补丁层**。
- **`pi_usage::ingest_file` 库模式改分页**（`entry_page_db` **1024 行/页**，
  行缓冲跨页拼接，尾部残行照旧解析）——不再整篇 `read_text`；文件模式不变。
  256 行/页实测比整读慢 3 倍（1.8s vs 0.65s，页查询开销），1024 行/页回到
  0.70s 且内存有界。实机探针 `MIRACH_DEBUG_USAGE`：47 会话 / 444.8M tok /
  1374 轮，0.70s，数与前次一致；测试 pi_usage 9 过 / 1 ignored；宿主全量
  790 过 / 5 ignored；tsc 0。
- **幽灵键自动修复**：`ensure_store(hot)` 的后台任务在冷库 `files` 行存在但
  `entries` 为空时，若热层还有带戳记副本则剥戳记回灌冷库（`repair_dangling_entries`）；
  测试 `hot_repair_restores_missing_cold_entries`。当前实测 dangling 0 条。
- **超大热库一次性 compaction（PR 追加提交 b6b3b91）**：>64 MiB 的旧全量
  redb 在首次 open 时 compact 一次并在 META 标记，正常启动零成本；测试造
  空闲页断言文件缩小。宿主要等 PR 合并 + 重放补丁层后才会用上。
- **无 downgrade（重要）**：回退到旧引擎会读 `files.bytes`，段化后该列为空 →
  旧二进制把会话看成空文件。回滚必须先恢复 `.store.sqlite` 备份（或先跑行表
  →BLOB 的降级脚本，尚未写）。
- **仍欠（已知、非阻塞）**：宿主引擎树仍 detach `60c6371`，与 PR 分支有 API
  漂移（approval session_mode 等补丁层），合并后需重放补丁层再同步。

## 2026-12-07（八十六）切换会话跳闪根因：assistant-ui 自带 threadSwitch 到底 + 内存收敛（当前有效）

用户："切换会话，会话从上面跳下来，有跳闪。切换会话不是极度流畅。"

- **根因（trace 实测）**：assistant-ui `ThreadViewport` 的
  `scrollToBottomOnThreadSwitch` / `scrollToBottomOnInitialize` **默认 true**，
  切换或首条消息出现时它自己 `scrollTo(bottom)`，既不读持久化位置又比宿主恢复
  早一帧。trace：att=1 时 top 从 0 被抬到 426（h 长高），att 落下后再被我们
  校正——两段位移。
- **修法**：Viewport 显式 `scrollToBottomOnThreadSwitch={false}` /
  `scrollToBottomOnInitialize={false}`（滚动归 thread-scroll 恢复独占）；
  恢复循环**内容一出现就滚**（骨架空高时仍等），并把 `messageCount` 入
  layout effect 依赖——消息提交的同一 commit 在绘制前按新高度滚，不等下一帧。
- **trace 验证**（`top/h/c/att` 逐帧）：热切换 回复1 top 恒 14303
  （h−client 底部）；112 条会话 top 恒 8793；不再出现 0→底部。调试 overlay
  验完已撤（恢复流程本身保留）。
- **内存**：actor 注册表原来 12 个各背整段投影（1469/2042 条会话各一份）。
  现在切换离开时对消息 >160 的旧 actor `TRIM_HISTORY keep=120`（历史未丢，
  hasMore/往返页仍在），ACTOR_CAP 12→8。实测 dev renderer 空闲基线仍约
  450MB（V8+dev bundle/sourcemap 为主，非历史增长）；宿主进程空闲 ~93MB。
  **生产包才有可比性**，dev 数字不作回归基线。

### 内存补充实测（同日）

- 同一二进制、同一数据：dev renderer **420–450MB WS**，生产 bundle
  `vite build` + `vite preview` **271MB**；宿主空闲 81–93MB。**dev 的 ~150MB
  是 Vite/React Compiler 源码与 sourcemap 开销，不是泄漏**。总 private
  （13 个 WebView 进程含 GPU）生产 ~529MB；连开 6 个会话后 +39MB（新 DOM），
  离开会话的 TRIM 已生效（1469 条会话离开后只留 120）。
- 首屏水合页 `TRANSCRIPT_PAGE_SIZE` 256→**128**（大会话首次挂载的 DOM/投影
  减半，历史靠「显示更早」补；小会话不变）。
- 想更低只能上消息虚拟化（现在 assistant-ui 全量渲染 DOM）；单列。

### 追加：去掉切换骨架/载入文案，预览点击即起飞

用户："先出现一个虚拟的框，然后内容再跳出来落位" + "显示会话载入中，为什么微信
没这些"。

- 冷切换的 peek 从防抖回调里提到**点击同一拍**（防抖仍只管 open/hydrate
  的连点节流）；预览落投影后骨架/提示自然让位。
- 装配期不再画历史骨架（`showAttachSkeleton` 分支删除，函数与用例留着）；
  `EngineAttachHint` 只在消息仍为空时显示——有内容就不再报"正在准备会话"。
- 消息列外层按 `restoreRequest` 先 opacity-0，落位后 150ms 淡入：内容直接
  出现在落点，不再"闪现再挪"。
- 实机 400ms 内已显示目标会话内容（WS probe），无框、无载入字。

## 2026-12-08（八十七）切会话输入区上下弹：草稿恢复改 layout effect + 统计行占位（当前有效）

用户："切会话，输入框下面的统计条会消失出现，输入框也会上下跳位置"（随后更正：
"不是统计条，是整体往上一下再落回来"）。trace（footer 高度 + 输入框 top）确认
根因是**草稿恢复时机**：

- 旧恢复跑在 passive `useEffect`：切换首帧先按旧会话的多行草稿渲染输入卡，
  之后 setText 新草稿/空串把高度改掉；输入卡底边固定，高度收缩 = 整块先上
  再落回。现在恢复拆到 `useLayoutEffect`（同 commit 内重渲染，首帧就是新会话
  高度），防抖 stash 留在 passive effect。
- 统计行（`ComposerStatsLine`）无读数时不再整行抽掉：有活动会话就保留
  `min-h-[22px]+pt` 空行（仅 New Chat 不渲染），切换/统计加载期高度不抖。
- trace 复测：从 4 行草稿会话切到空草稿会话，footer 高度与输入框 top 全程
  不变；调试 overlay 已撤。

### 追加二：输入卡高度改过渡

逐帧 trace 在常见切换（长短、有无草稿、有无后台任务）里 footer/输入框 top 均恒定，
用户仍感知"拱一下"，多半是**目标会话带草稿时首帧直接变高**。输入 textarea 加
`transition-[height] 150ms ease-out`（`motion-reduce` 关闭）：草稿切换/换行的高度
变化变成平滑插值，不再瞬间抬顶。

### 追加三（冷会话专用根因）：装配结束前不再收工

用户补精确条件："只有没切换过的会话"——冷路径先 peek 短内容、后 hydrate 整段
替换并补更早历史。旧收工只看"高度两帧稳定"，peek 刚画完就消费请求并揭幕；
hydrate 一到内容高度大变而恢复已结束 → 内容从上/下弹。现在装配期**持续校正
但不收工**，`attaching` 落下后再数两帧稳定才消费（透明层保持到那时）。

### 追加四：载入提示改绝对浮层 + 延迟 300ms

`EngineAttachHint` 之前是 footer 文档流一行：冷开首帧空内容时出现、预览落地即
消失，闪一下「正在准备会话」并带一行高度变化。现在延迟 300ms 才显示（快预览
完全不出现），且绝对定位在输入卡上方（`-top-6`，pointer-events-none），出现/
消失都不改文档流高度；footer 原位置删除。

### 追加五：冷会话输入框上弹的真根因 = 开场建议容器吃掉 footer 间距

用户补的"只有没切换过的会话"精确指向**装配窗口**（peek 之前消息为空）：
`ThreadSuggestions` 的门控是 `isNewChatView && composer.isEmpty`，而
`isNewChatView` 在装配窗口照样为真 → 建议容器（无建议时 h=0）挂进 footer，
把 footer 的 `gap-4`（16px）变成一条空行，整段输入区被顶上去；消息落地/
装配结束后容器卸载，输入区再落回。trace（footer top + 输入框 top）实锤：
出现帧 composerTop −15、hostH +15，随后复原。

- 门控改为 `isEmpty`（= 新对话 && 非装配 && 非历史加载，与开场标识、居中
  布局同一闸）：真正的新建会话照常出建议（实机 `data-empty=true` 且容器在场），
  冷切换不再挂 0 高度容器。**不要再按 `isNewChatView` 单独门控 footer 里的
  开场件**。
- 实机复测（重启后 16 个冷会话逐个切）：输入框 top 全程不变；剩下的位移只有
  ①目标会话带草稿时输入卡经 150ms 过渡长高（预期）②状态面板数据到达后在
  输入框上方占位（上缘变高，输入框不动）。
- **调试副作用**：会话库是 redb（`E:\.store.redb`），写租约行带 10 分钟 TTL
  （`LEASE_TTL_MS`），进程被 `taskkill /F` 时 `Drop` 不跑 → 该会话最长 10 分钟
  报 `Failed to acquire writer lease`（打开失败会进 resume 重试，composer 的
  草稿随之反复恢复/清空，别误判成草稿 bug）。正常退出不受影响。

## 2026-12-08（八十八）切会话链路审计：去掉无逻辑的等待与二次渲染（当前有效）

用户："切换会话为什么还是没有微信流畅！正在加载会话是不是多余的显示，切换会话和内容显示之间有哪些步骤，有多余的没有逻辑和状态没有。"

**结论：显示链路里原本有 5 段纯等待/重复工作，没有一段是必要的。** 逐帧
trace（点击→内容可见）从 ~2100ms 降到 ~270–340ms，attaching 提示不再出现。

原来的链路（冷会话）：点击 → await profile 跟随 → await `pi_get_state`
判空会话（都在换屏前）→ 换屏 → 250ms 防抖 → `pi_peek_session_tail`
（库模式逐条 message 各发一次 `entry_page(ord,1)`，128 条 = 128 次库事务，
实测 424ms）→ 内容 **opacity-0 藏着**（恢复循环 rAF 首步、且装配期不收工）
→ `pi_open_session` 建 harness → hydrate 再读同一页并**整段重渲染** →
恢复结束才淡入。

改动（按段）：

1. **profile 跟随不再挡换屏**：并行发起，runner 里 open 前才 await（home
   归属要定，预览按路径走与 profile 无关）。
2. **判空会话不再发 `pi_get_state`**：换屏路径改用本端投影
   （`hydratedKeys` + actor 消息数）判空的 `pruneEmptyWarmSession`；只剪已热
   会话，在途水合的下次离开再剪。显式路径（New Chat / 切环境）仍走 IPC 版。
3. **防抖改前沿**：单击立即开跑；250ms 是冷却窗，只对连点顺延（`lastStart`
   + 剩余窗口 setTimeout），不再让每次单击白等。
4. **peek 改尾部窗口**：`session_db::entry_tail_db` 用 ord 倍增 + 二分定位
   末条，一次取回 `limit+32` 条（含 tool/custom，父链裁剪要跨）；前端预览页
   `PEEK_PAGE_SIZE=48`（只铺一屏）。IPC 实测 16–25ms（原来 424ms）。
5. **取消隐形揭幕**：消息列去掉 `restoreRequest` 的 opacity-0；恢复循环的
   第一步改成 layout effect 内**同步** `scrollTo`（内容进 DOM 的同一 commit，
   绘制前就落在目标位）。「加载会话」提示（`EngineAttachHint`）随之自然消失
   （300ms 延迟 + 空消息才显示），只在慢 open 时兜底。
6. **水合不再整段重替换**：`previewCoverage(previewIds, pageIds)` 判定——
   逐条相同 = 跳过 HYDRATE；页尾相同只在头部 PREPEND；对不上才重水合。
   第二次重建 128 条消息 + 重渲染（实测 300ms+）从常见路径上消失。

留下的步骤（都有消费方）：换屏（乐观选中）→ peek 首屏 → open 建 harness
（发送/审批/事件要靠它）→ 水合补分页元数据（同上，不重渲染）→ 恢复滚动。
**「正在加载会话」不是多余功能，只是以前被慢 peek + 隐形揭幕拖到可见；现在
正常切换看不到，慢会话仍如实提示。**

### 追加一：跳闪的剩余两源（空帧 + 重试回切）与修法

用户："切换没打开过的会话，内容会跳闪一下"。逐帧录屏/trace 发现两段独立成因：

1. **空白帧**：换线程与预览并行，线程先被换成空会话 → 旧内容瞬间消失、
   白 ~0.2–0.5s 再出新内容。现在**对话区换线程推迟到预览落地**（`swapThread`，
   apply 与 `setCurrentThreadId` 同 commit；400ms 超时兜底、被更新的点击取代
   则让位）。侧栏高亮不跟着晚：行的 `data-active` 由 `catalogActive ||
   auiActive` 直接写在 `ThreadListItemPrimitive.Root` 上（原语的 isActive 跟
   线程，会晚）。
2. **重试回切（active 来回跳）**：同一会话被**并发打开**时，构建中的句柄不在
   live/mains/retired/side 任一表里，第二个调用再 build → 撞 writer lease
   （"already held"）→ resume 重试反复回切该会话。StrictMode 双跑启动恢复
   必现；生产里侧栏/机器人页同拍打开也会。修法 = `EngineShared.opening`
   （路径 → 闸）在 `open_session` 入口串行化，拿闸后重查各表复用。
- 另两条小项：恢复循环的 100ms 滚动节流遇高度变化（PREPEND/水合）**破例
  立即校正**；viewport 加 `overflow-anchor: none`（浏览器原生锚定会和
  layout effect 的同步 scrollTo 叠加成闪）。
- 预览保底一屏：`finish_peek_chain` 裁轮首时至少留 `min(limit,24)` 条
  （末轮过短会只画 1–2 条、随后水合前插又从顶部跳走）。

**租约残留的正确清理口**：宿主实际用的是 libSQL 库（`<会话根>/.store.sqlite`
的 `leases` 表），清 redb 无效。`MIRACH_DEBUG_STORE=<…/.store.sqlite> cargo
test clear_leases_sqlite`（`session_db` 的调试用例）；`taskkill /F` 之后
清一次再启动，否则启动恢复会进上面第 2 条的重试回切。

## 2026-12-09 页面骨架令牌 / 产物页换 Library / 收敛审计（当前有效）

### 新页面布局规则（用户定稿，违反 = 又一页不一样）

- **唯一来源 = `tokens.css`「页面骨架」段 + `styles/page-frame.css` 的
  `HostPage` 原语**（`src/components/layout/host-page.tsx`：`HostPage`
  / `HostPageHead` / `HostPageTabs` / `HostPageScroll`）。新页面不许再写
  `px-4` / `pt-[21px]` / `max-w-3xl` 这类一次性值。
- 几何：页头第一行上边距 `--page-pad-top`（由顶带标签中线
  `--page-band-center: 48` 与标题行高算出）；横向留白 `--page-pad-x`
  继承左栏内容线 `--rail-gutter`；列宽上限 `--page-column-max`；
  页签条高/间距/圆角全是 `--page-tab*` 令牌。
- `HostPage` 的 `band`（关闭钮等）**绝对定位**在顶带里，不占文档流；
  页签是第一个流内子元素，正好落在标签中线。
- 上游自带 PageHeader 的页面（Library）允许 `bare` + 上游页面类：只
  消费 `--page-*` 顶距/内容线，不得再写一份自己的页头。

### 产物页 = 上游 Library（宿主壳内）

- `artifacts-pane.tsx` 两个页签：**资料库**（镜像 `app/library/` 逐字）
  + **生成物**（宿主保留的 code/html/svg 预览）。旧的宿主
  `store/artifact-store.ts` 已删，生成物注册表唯一真相 =
  镜像 `store/artifacts.ts` 的 `$artifactRegistry`（transcript 卡片
  `upsertArtifact`，`chat-history-button` 同源读取）。
- Library 依赖的上游 redesign CSS 是 `:root[data-shell='portal']` 门控的：
  页面挂载期在根上打 `data-shell=portal`（卸载还原），并显式 import
  `app/redesign/tokens/index.css` 与 `portal-pages.css`。不要把它删成常驻
  ——聊天壳其余部分没有按 portal 排版过。
- 媒体缩略图走宿主桥 `readFileDataUrl`（Rust `fs_read_data_url`）；
  缺桥时 WebView2 不认裸 file 路径，卡片全成 "Image unavailable"。
- 数据面：`hermes-shim` 的 `listAllProfileSessions` /
  `getSessionMessages` 已实接 `pi_sessions_index` /
  `pi_get_session_messages`（last_active = 秒）；bots 名册走
  `getAgentRoster` + `/api/profiles/list` 桥（BotPreset → ui_meta）。

### Graphify 收敛审计（2026-12-09）

- 代码图 `src/graphify-out/`（gitignored）。`god-nodes` 暴露的重复
  `cn()` 已收敛：`src/lib/utils.ts` 只再导出镜像实现；`src/lib/remote-url.ts`
  同理。
- 删除无引用死文件：`shared/{provider-names,slash-input,slash-score,interpolation}.ts`、
  `shared/node/prompt-history.ts`、`sdk/capabilities-views.tsx`。
- 有意保留的双份：宿主设置页（`src/app/settings/*`，上游壳未接管、
  用户自己做）、宿主 UI kit 与镜像 kit（变体不同）、
  `desktop-install-overlay`（宿主 bootstrap 流分叉）。
- **bots 只有一套实现**：UI = 镜像 `plugins/hermes-bots/**`，由
  `src/plugins/bundled.ts` 注册；宿主只提供数据桥（host-rpc / botsStore /
  `sdk/host.ts`）与后台 canonical 群聊驱动。没有旧的第二套 bots 组件。

## 2026-12-10 页面列对齐 / 定时任务内嵌 / 消息平台接线（当前有效）

- **页头与页签必须和内容列同左缘**：`.host-page` 的 `--page-column-pad`
  按列宽居中计算，`HostPageHead` / `HostPageTabs` 统一消费；Library 的
  stage 自带一层 `--page-pad-x`，页签再补同量并去掉 `scrollbar-gutter:
  both-edges`。卡片的 -24 出血在宿主内收平（margin 0，padding 12）。
- **Library 页签行上边距** = 标签中线减半个页签高再减 4（卡片顶起算），
  关闭钮在 band 同一中线；`host-page__band` 绝对定位不占流。
- **定时任务**：CronView 在宿主是 workspace 整页，必须包
  `RouteTileContext.Provider value`（OverlayView 走 inTile 变体，relative
  满高），否则 `fixed inset-0` 盖住左栏、宽度塌成 292。内嵌 page 的
  顶距/横距由 `[data-overlay-surface][data-in-tile]` 补 `--page-pad-top`
  与 `--page-pad-x`。
- **消息平台已接线**（页面 + 目录 + 本地凭据）：入口 `messaging` 视图 →
  `messaging-pane.tsx`（portal 令牌 + zh i18n）。数据面 =
  `hermes-shim/hermes.ts` 的 `getMessagingPlatforms` /
  `updateMessagingPlatform` / `getPairing`，存
  `localStorage['mirach:messaging.v1']`（按 profile）。引擎没有连接器
  进程：`gateway_running` 恒 false、聊天不会真的收发；目录安装如实报
  "宿主暂不能安装消息插件"。**不要**把它写成已连通。

- 2026-12-10 补：消息平台呈现必须走**新版 portal 形态**（`MessagingView embedded`
  + 页面期间临时 `$shellChoice.set(true)`，卸载还原）；经典 master-detail 是旧页。
  二维码 onboarding 由 shim 本地模拟（8s 转 ready、apply 写 allowed ids），
  页面顶带明确标注“未接引擎连接器、暂不实际收发”。开关/保存已验证落
  `mirach:messaging.v1`。

- 2026-12-10 补二：**`src/sdk/index.ts` 必须显式 `export { host } from './host'`**
  覆盖镜像 SDK 的 host。镜像 host.request 依赖 hermes `$connection`，宿主
  没有 → 名册 `Hermes gateway unavailable`、机器人行点了没反应；host.ts 是
  宿主真相（host-rpc / botsStore）。机器人行从整页打开会话时
  `host.openSession` 先 `mainViewStore.showChat()`，否则会话在隐藏的
  main 视图后面打开。
- Routines 新建/编辑 = 页面右侧**内联列**（`RoutineSheet` 在宿主分支
  `routines-sheet-inline`，不再用覆盖全窗的 Radix sheet/遮罩；Esc 仍关闭，
  窄屏转上下布局）。agentLayout 的浮层仅作对照保留。

- 2026-12-10 补三：**消息平台已有真实 Telegram 连接器**
  （`src-tauri/src/pi_messaging.rs`）：配置 `~/.rpi/agent/messaging.json`，
  IPC `pi_messaging_state` / `pi_messaging_update`；token+enabled 时后台
  线程 long-poll getUpdates，按 chat 建 `messaging/sessions/tg-<chat>.jsonl`
  会话并回发。微信/QQ/钉钉/Slack/Discord/WhatsApp 仍只有目录与本地凭据
  （卡片初始为中文平台在前）。前端口径 = `pi_messaging_*`，不再写
  localStorage。消息平台页头用 `HostPageHead`（标题+说明），不再用顶带
  覆盖页面工具栏；内容线与其他页一致。
- Routines 空态不再套灰背景卡；机器人页继续用 hermes 原 roster 页
  （不是新页面），SDK host 覆盖后名册/点击均恢复。

- 2026-12-10 补四：**QQ 官方机器人（WS 网关）与钉钉 Stream 机器人也已真接**
  （`pi_messaging.rs`）：QQ appId/secret → token → gateway WS identify →
  C2C/群 @ 消息；钉钉 clientId/secret → stream 连接 → CALLBACK + sessionWebhook
  回复。协议实现都在宿主侧，不需要公网 IP。微信（公众号回调需公网）仍只有
  目录+本地凭据。凭据 key：`QQ_ALLOWED_USERS` / `DINGTALK_ALLOWED_USERS`
  （逗号分隔，空=不限）。
- 机器人页改为**新版整页**：主区视图 `bots`（`bots-page-pane.tsx`，
  HostPage 页头 + PluginPane 挂 `hermes-bots:pane`），左栏 Mirach 打开整页，
  不再弹窄侧栏；点机器人行仍回聊天。
- 产物页签行补两层内容线（scroll + stage 各 20），与标题/卡片同左缘；
  Routines 空态去灰底。

- 2026-12-10 生产化 hardening：连接器按 chat 串行（writer lease 冲突）、
  消息 id 去重（1000 条环形）、配置原子写（json.tmp + rename）、
  配置代际变化让长连接立即重建、失败写 `error_message` 并在卡片/抽屉显示
  ErrorBanner（成功即清）。已知未做：微信协议（需公网回调）、富媒体
  （只收发文本）、按平台指定 provider/model（用默认解析）、双开实例
  不选举单 leader。二维码仍为本地 8s 模拟 ready。

- 2026-12-10 补五：微信改成**个人号本地桥**（不走公众号）：配置
  `WECHAT_BRIDGE_URL`（+可选 Bearer `WECHAT_BRIDGE_TOKEN`），桥契约
  `GET /messages?since=N → [{id,chat_id,sender,text}]`、`POST /send
  {chat_id,text}`（WeChatFerry/Wechaty sidecar 包一层即可）；同样有
  按 chat 串行/去重/错误条。机器人页标题按新版叫「对话」，打开时
  `closeBotsPanel()` 关掉旧侧栏，不再双页并存。

- 2026-12-10 更正：机器人**不是主区整页**（对照她开着的 Hermes 截图：
  点左侧「对话」= 中栏列表 + 右侧聊天并存）。宿主对偶 = 左栏 Mirach
  弹出「对话」栏（标题已改「对话」），聊天仍在右侧同一 workspace；
  自造 `bots-page-pane` 已删。面板内 roster 仍是 hermes 的组件。
- 微信说明更正：**个人微信本地桥**（WECHAT_BRIDGE_URL/TOKEN），
  不是公众号。

- 2026-12-10 对话面板（新版对偶）：中栏 `bots` 面板改为宿主
  `bots-chat-panel`——按 `SessionCatalogEntry.profile` 分组（bot 会话仍落
  各自 `profiles/<name>/sessions`，**存储位置未变**；canonical `Bot Chat`
  仍是该 profile 下同名会话），过滤 `Bot Chat`/`Group: ` 等管道会话，
  点机器人头开最新对话/新开，点具体会话打开。原插件 roster 仍用于
  群聊/例程贡献。面板标题「对话」。

- 2026-12-10 定稿：**不要机器人页/独立面板**。左栏会话下面固定一个可折叠
  「智能体」段（`bots-sidebar-section.tsx`，内容 = hermes roster 贡献，
  展开即群聊和成员；标题行自绘，roster 自带标题用 CSS 隐藏），Mirach
  文字只开合该段；启动时延迟 `closeBotsPanel()` 清掉旧存档面板。会话存储
  不变：仍是 `profiles/<name>/sessions`。

- 2026-12-10 最终回退：先**退回原来的机器人页/面板**（用户定稿）。
  Mirach = 开合独立「机器人」栏，插件 roster 原样；左栏智能体段与
  BotsChatPanel 已删，标题回到「机器人」。

- 2026-12-10 补：机器人首次聊天（无 canonical、无 bot.cwd）在
  `session.create` 里先弹系统目录选择「选择工作区位置」，取消才走默认；
  建会话用 cwdOverride。空对话开场**去掉 ParticleText**：普通新会话一行
  「Mirach」文字、bot 会话一行 bot 名（avatar 仍在），问候语不变；
  开场标识设置开关仍生效（`data-slot=aui_intro_text`）。

- 2026-12-10 更正：机器人首次开聊**不弹目录框**。第一次点成员 = 回
  New Chat 草稿（`pendingBotChatStore` 记 bot），输入框上方「选择文件夹」
  自己选；首条消息建会话后才补 `session.title='Bot Chat'` 与双锚。
  「Bot Chat」= hermes 的 canonical 永久隐藏会话（一 bot 一条，按
  profile+标题定位），不是可见列表项；草稿建完后后续点击走既有 lookup。

- 2026-12-10 更正：开场标识**保留原 ParticleText 组件**（不是删掉）。
  普通新会话 text="MIRACH"，bot 会话 text=bot 名——只有一个粒子组件，
  切换成员只换文字；bot 头像仍在。

- 2026-12-10 再更正：机器人空态也**去掉头像**，只留粒子字标（文字=bot 名）
  + 问候语。

- 2026-12-10 配置档案菜单收敛：左下角档案弹层成员下面只留**一个
  「Agents 管理」入口**（全部档案/管理/新建/导入四项删除），点击进入
  新版 hermes 的 Agents 页（`agents-page-pane`：`/profiles` = 目录，
  `?agentProfile=` = AgentSettingsView，owner 由 route 解析），页内
  「打开对话」回聊天。主区新增 `agents` 视图。

- 2026-12-10：Agents 页去掉右上角 PageHero 波浪图效果（overview 与
  子页两处），内容直接从面包屑/标题起排。

- 2026-12-10 标签条改浏览器式：标题与 ✕ 同行（✕ 常驻占位、只渐隐），
  标题 ellipsis，签不收缩（`flex: 0 0 auto`），标签条自身横向滚动/箭头，
  文字不再被 ✕ 压掉。不再用绝对定位 ✕ + 右侧 28px 预留。

- 2026-12-10 标签继续对齐浏览器：图标/文字中心逐像素同轴（实测
  iconCenter = textCenter = 47.5），标签在宽度不足时按 flex-shrink
  收缩并用省略号，放不下才横向滚动；最小 56、最大 200。

- 2026-12-10 输入框窄宽度折叠：模式芯片/思考档位/模型选择器都按
  `@max-xl|lg/composer` 容器查询收成 28px 图标钮（文字 span 隐藏/模型
  无图时给 CPU 占位图标），不再把长文字挤出输入卡；发送/语音保持图标。

- 2026-12-10：对照正在运行的新版 Hermes「对话」页确认——**不再自动出现
  例行任务面板**（新版没有该侧标签，定时任务走左栏入口）。dockview 的
  routines 同步改为只负责收掉（含旧存档），不再 addPanel。机器人行右键
  菜单与新版同源（同一个 bot-row `ContextMenu`：打开聊天/新标签/屏幕/
  自动打开/置顶/隐藏/复制/编辑/删除），无需另做。

- 2026-12-10：Agents 页重复人两次的根因 = `getAgentRoster` 没回
  `primaryConnectionId: 'local'`，merge 不知道 profiles.list 已代表本机
  来源。已补；目录恢复为一套（本机 3 人 + AI accounts 行）。

- 2026-12-10：收紧为单一真相——本机 agent 只由 `profiles.list`
  （botsStore 投影）出，`getAgentRoster` 只补远程连接（本机行过滤掉），
  `primaryConnectionId` 仍标 local。两个 API 是上游多网关契约，不是两份
  数据：宿主都读同一个 botsStore。

## 2026-12-11 截图插件（磁盘插件 + 随包 sniplite，当前有效）

用户先问"D:\sniplite-main 能做成插件吗"，随后纠偏："插件只是前端显示与否吗？
插件要发给其他客户端能按需安装，卸载，关闭。看看 rpi 的插件是怎么做的"。
最终形态 = **hermes 桌面插件（磁盘门）**，不是常驻内置插件，也不是 rpi 原生
DLL——rpi 的 native extension 注册的是引擎命令/工具，拿不到宿主 composer UI；
hermes 的磁盘插件就是单文件 plugin.js（runtime-loader 热加载、inventory 可见、
可开关/卸载），UI 由宿主 SDK 提供。

- 插件源 = `src/hermes-mirror/plugins/screenshot/plugin.js`（和 radio/kanban 同目录）。
  **开发树插件根 = 这个源码目录**（`plugin_runtime::root_dir` 的 debug 分支），
  保存即被 loader 扫到；打包版才落 `<app_data_dir>/desktop-plugins`，资源映射
  `../src/hermes-mirror/plugins/screenshot/plugin.js → bundled/plugins/...`
  负责随包。安装 = 把 plugin.js 放进插件根（或插件页「安装插件文件…」），
  卸载 = 删除目录（`uninstallDiskPlugin`），其他客户端拿同一个文件即可。
- 首次启动 seed 一次（`seed_plugin`，marker `.screenshot-plugin-seeded`）；
  之后**删除插件目录 = 卸载**（runtime-loader 1.5s 扫描自动 dispose + 移除行），
  **放回 plugin.js = 安装并默认启用**——重启不复活已删的。插件页另有
  「插件文件夹」（fs_reveal_path，dev = 源码目录、prod = app_data）与
  「安装插件文件…」（dialog → `plugin_runtime_import`，id 取源码声明）两个
  入口，给别的客户端的插件文件直接装。
- 行内：未装 = 安装按钮；已装 = 开关 + 卸载。关闭/卸载都会注销热键；输入框
  加号菜单入口按 `records.screenshot?.status === 'loaded'` 隐藏。
- 收音机在镜像里本来就是单文件 `plugins/radio/plugin.js`（defaultEnabled
  false，dev 根会扫到、可在插件清单开关）；宿主另有同位窗格 UI。
- **bots 也已磁盘插件化**：`node scripts/build-bots-plugin.mjs` 把
  `plugin.tsx` 打成 `plugins/hermes-bots/plugin.js`（约 580KB）。宿主 import
  过的那 30 个 bots 模块由 esbuild 标成 external `@host/...`，生成
  `hermes-shim/contrib/host-modules.generated.ts` 静态登记，runtime-loader
  用**每模块独立 global 的 blob shim**指回同一实例（nanostores atom 不能有
  第二份）；React/ReactDOM 复用宿主单例。改 bots 源码后必须重跑
  `npm run build:plugins`（`npm run build` 已前置）。bundled.ts 只剩
  bots 记录 loaded/disabled → 面板/群聊驱动联动和 MCP 刷新。
- 插件只 import `@hermes/plugin-sdk`；宿主门 = `host.screenshot`
  （available / subscribeHotkey / captureToComposer，`src/sdk/host.ts`）。
  不要给磁盘插件加 `@tauri-apps/api` 裸导入（loader 只允许 SDK/react，
  多文件也不支持）。
- sniplite 本体：MIT portable v1.7.5 + LICENSE 在 `bundled/sniplite`；
  资源目录只读，`ensured_exe` 复制到 `app_local_data_dir/sniplite` 再启动。
  调用 `capture --wait --json --once --clip --out <目录带尾分隔符>`（尾分隔
  符必带，否则目录名被当文件名）；退出码 6 = 取消。
- 热键 = Win32 RegisterHotKey Alt+A 独立线程（插件 register 时
  `pi_screenshot_hotkey_start`，dispose 时 `pi_screenshot_hotkey_stop`
  PostThreadMessage(WM_QUIT)）；BUSY 串行；结束拉主窗前；截图存
  `%TEMP%/mirach-captures` 清三天前文件；有输入框走
  `attachmentFilesFromPaths` 附件链，无输入框提示已在剪贴板。