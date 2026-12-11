# 前端代码地图与收敛报告

生成时间：2026-12-11。数据源：真实 Vite/Rollup 构建图 + TypeScript AST 引用图（`npm run deadcode`），**逐文件清单**见 `frontend-inventory.csv`（分类、行数、可达性、引用者、导出数、首段注释）。

## 分类总览

“在跑”= 进安装包；孤儿 = 不被任何模块引用；零代码 = 被加载但没有渲染代码；仅类型 = 只以类型身份引用。

| 分类 | 文件 | 行数 | 在跑→孤儿（本次已删） | 零代码 | 仅类型 |
|---|---:|---:|---:|---:|---:|
| 国际化 | 389 | 82540 | 0 | 1 | 38 |
| 状态 | 291 | 72640 | 5 | 28 | 45 |
| 聊天UI | 325 | 67626 | 0 | 2 | 75 |
| 应用入口 | 208 | 58571 | 3 | 3 | 22 |
| 聊天 | 234 | 52934 | 0 | 15 | 179 |
| 库 | 325 | 50366 | 0 | 25 | 33 |
| 设置 | 175 | 47896 | 9 | 1 | 2 |
| 插件 | 130 | 45126 | 26 | 0 | 1 |
| 能力 | 126 | 30532 | 1 | 1 | 2 |
| 其他组件 | 92 | 25511 | 2 | 5 | 15 |
| 窗格 | 133 | 23489 | 0 | 0 | 0 |
| 共享 | 51 | 15938 | 0 | 8 | 0 |
| 会话 | 37 | 13772 | 0 | 6 | 18 |
| 基础UI | 97 | 11669 | 0 | 1 | 5 |
| 宿主桥 | 69 | 9373 | 27 | 1 | 3 |
| 样式 | 13 | 8483 | 0 | 0 | 0 |
| 布局 | 30 | 7621 | 0 | 0 | 1 |
| 窗格壳 | 23 | 7258 | 0 | 5 | 6 |
| 插件SDK | 23 | 6157 | 0 | 12 | 1 |
| 浮层 | 12 | 5994 | 0 | 0 | 0 |
| 桥API | 17 | 5958 | 0 | 4 | 6 |
| 壳 | 27 | 5532 | 0 | 0 | 9 |
| 聊天组件 | 41 | 5174 | 1 | 0 | 11 |
| 其他 | 26 | 4883 | 0 | 1 | 5 |
| 贡献模型 | 27 | 4054 | 0 | 2 | 1 |
| 主题 | 18 | 3425 | 2 | 1 | 1 |
| 产物库 | 8 | 2534 | 0 | 0 | 0 |
| SDK契约 | 7 | 882 | 0 | 0 | 0 |
| Electron | 7 | 627 | 1 | 0 | 3 |

## 本次删除（48 个不可达文件）

- 设置页遗留：`appearance-overview(.css/.tsx)`、`appearance-search`、`chat-font-setting`、`interface-mode-settings`、`minimize-to-tray-setting`、`pet-settings`、`simplified-agent-feedback`、`terminal-font-setting`（宿主已有自己的设置页）。
- 未使用的宿主桥/状态模块（`hermes-shim/store/*` 等 15 个）、`components/language-switcher`、`pet-thumb`、`syntax-diff`、`themes/install`、`themes/vscode`、`store/portal-*`、`store/zoom|tours|user-bubble-transparency`、`app/hooks/use-debounced`。
- 保留的“孤儿”只有三类：`plugins/hermes-bots/**`（esbuild 插件入口图，Rollup 看不见）、`electron/preview-reach.ts`（`.e2e.mts` 使用）、`connections-sheet.css`（CSS `@import`）。

## 冗余文件（同类重复）

- `*-desktop` 变体：`lib/{clipboard,completion-sound,desktop-git,icons,voice-stop-word}-desktop`、`sdk/desktop-*`、`contrib/desktop-contract.d.ts` —— 与宿主版职责不同，先保留；命名可再收。
- `sdk-upstream/` 与 `sdk/desktop-contract.ts` 有重叠类型，但前者是纯 `.d.ts` 契约，保留。
- `src/graphify-out/` 是过期代码图谱快照（当前树已大幅变化），不参与构建。

## 行级收敛候选（按被 Rollup 摇掉的导出数排序）

| 导出数 | 文件 | 样例 |
|---:|---|---|
| 125 | lib/icons-desktop.ts | Activity, AlertCircle, AlertTriangle, Archive, ArchiveOff, ArrowBarToDown |
| 92 | store/layout.ts | SIDEBAR_DEFAULT_WIDTH, SIDEBAR_MAX_WIDTH, FILE_BROWSER_DEFAULT_WIDTH, FILE_BROWSER_MIN_WIDTH, FILE_BROWSER_MAX_WIDTH, SIDEBAR_FILTERED_PAGE_SIZE |
| 69 | components/pane-shell/tree/store.ts | $treeDragging, SESSION_TILE_DRAG, NEW_SESSION_DRAG, undismissTreePanes, beginLayoutHydration, endLayoutHydration |
| 46 | store/projects.ts | getProjectTreeConnectionId, enterProject, projectRootCwd, goToProject, resolveNewSessionCwd, followEnteredProjectCwd |
| 45 | store/portal-projects.ts | PORTAL_PROJECT_NAME_MAX, $portalCreateProjectDialog, armPortalProjectNewChat, markPendingPortalProjectLeftArmed, claimPendingPortalProjectSession, openPortalCreateProjectDialog |
| 43 | store/composer.ts | revokeDiscardedAttachmentPreviews, $composerTerminalSelections, $voiceConversationStartRequest, createComposerAttachmentOccurrenceId, requestVoiceConversationStart, takeVoiceConversationStart |
| 41 | store/preview.ts | decodePreviewTabs, getPreviewScope, previewTabIdsVisibleTo, previewTabOwnerProfile, preferredVisibleTabId, adoptDraftPreviewTabs |
| 40 | store/prompts.ts | withSpaceRuns, approvalKindFields, approvalNamesNothing, accessTarget, networkTarget, networkTargetName |
| 33 | app/shell/titlebar.ts | PORTAL_RAIL_TOP_DRAG, PORTAL_CHAT_BAR_HEIGHT, windowTopDragInset, TITLEBAR_DRAG_HANDLE_WIDTH, MACOS_TRAFFIC_LIGHTS_HEIGHT, TITLEBAR_CONTROL_SIZE |
| 29 | api/config.ts | bindConfigReadOrigin, peekConfigReadOrigin, retainConfigReadOrigin, resolveConfigWriteScope, getStatus, getLogs |
| 27 | store/composer-queue.ts | serverOwnsComposerQueue, getFrozenQueuedTransport, setFrozenQueuedTransport, clearFrozenQueuedTransport, resetFrozenQueuedTransportsForTests, queuedEntryHasTerminalChips |
| 26 | app/chat/composer/focus.ts | getVisibleComposerSurfaceId, markActiveComposer, releaseActiveComposer, getActiveComposer, takeUnclaimedTypedChars, requestComposerInsertAcked |
| 25 | lib/desktop-slash-commands.ts | rememberDesktopCommandsCatalog, submittedDesktopSlashName, desktopCatalogAdvertises, desktopRetiredSlashNotice, canonicalDesktopSlashCommand, resolveDesktopCommand |
| 25 | store/review.ts | REVIEW_PANE_ID, $reviewCommitDefault, $reviewTreeMode, toggleReviewTreeMode, $reviewMaxChurn, $reviewShipBusy |
| 24 | store/desktop-metrics.ts | routeArea, noticeIdForToast, slowFrameBucket, longFrameBucket, ACTIVE_IDLE_GAP_MS, noteAreaClosed |
| 23 | store/live-sync.ts | $sessionsChangeTick, $projectsChangeTick, $petChange, $gatewayReadyAt, $sessionsChangeNotice, $projectsChangeNotice |
| 22 | components/ui/sidebar.tsx | Sidebar, SidebarContent, SidebarFooter, SidebarGroupAction, SidebarGroupLabel, SidebarHeader |
| 22 | store/onboarding.ts | resetBootRaceWindowForTests, refreshOnboardingProviders, requestDesktopOnboarding, consumePendingCredentialWarning, peekPendingProviderOAuth, clearPendingProviderOAuth |
| 20 | store/gateway.ts | $activeGatewayRoute, gatewayRouteState, configureGatewayRegistry, emitLocalGatewayEvent, dispatchPrimaryServerRequest, setPrimaryGateway |
| 19 | lib/chat-runtime.ts | createClientSessionState, markReasoningEffortPending, NEW_SESSION_TITLE, coerceGatewayText, coerceThinkingText, isImageGenerationTool |
| 18 | api/sessions.ts | listSessions, resetSidebarBatchCapability, scanSessionPullRequests, listSidebarSessions, setSessionArchived, setSessionPinnedRemote |
| 18 | app/chat/sidebar/projects/workspace-groups.ts | baseName, DEFAULT_BRANCH_LABEL, laneSwitchTarget, isDetachedSession, branchLaneId, sessionRecency |
| 18 | hermes-shim/hermes.ts | getMcpCatalog, installMcpCatalogEntry, OAUTH_LONG_POLL_SECONDS, PROMPT_SUBMIT_REQUEST_TIMEOUT_MS, cancelHermesUpdate, getLatestSessionMessages |
| 17 | lib/desktop-fs.ts | setDesktopFsRemotePicker, desktopFsRequestRouteKey, readDesktopDir, writeDesktopFileText, createRemoteDir, readDesktopFileDataUrlLocalFirst |
| 17 | store/sidebar-snapshot.ts | SIDEBAR_SNAPSHOT_VERSION, SIDEBAR_SNAPSHOT_MAX_ROWS, SIDEBAR_SNAPSHOT_MAX_SCOPES, sidebarSnapshotMachineKey, sidebarSnapshotScopeKey, sidebarSnapshotScopeForProfile |

注意：被摇掉 ≠ 一定可删。以下情况要保留：插件 SDK 面（`sdk/*`）、broker/桥接模块的对外 API、动态按字符串调用的模块、测试夹具。

## 建议执行顺序

1. 先处理上表中 **非 SDK/非桥接** 的顶层导出（`lib/icons-desktop`、`store/layout`、`components/pane-shell/tree/store`、`store/projects`）。
2. 再用 `rg` 复核每个符号在插件/测试/字符串里是否出现，零引用才删声明。
3. 删除后跑 `tsc` + `npm test` + `vite build`（门禁已在本轮删除后全绿）。