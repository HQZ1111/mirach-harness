# installer/ —— hermes `apps/bootstrap-installer` 整体移植（2026-11-29）

**来源**：`D:\hermes-agent-main\apps\bootstrap-installer`（逐字复制，未改写）。
hermes 侧定位 = **`Hermes Setup`**：一个**独立的 Tauri 2 应用**（不是 Electron 渲染层，
也不是 NSIS 向导），四屏（welcome / progress / success / failure）+ 实时日志 +
失败重试，驱动 `scripts/install.ps1`（Windows）/ `install.sh`（POSIX）的
**stage JSON 协议**；桌面端把同一二进制当**更新器**调用（`hermes-setup.exe --update`）。

用户口径（2026-11-29）："tauri 的安装器整个能拿来吧" → 是：同栈（Tauri 2 + React 19 +
Tailwind 4），依赖都在公共 npm（`@nous-research/ui` / `tw-shimmer` / `@tauri-apps/*`），
所以**整个应用先原样进树**，再逐项替换宿主自己的部分（见下）。

## 逐字复制的内容（不要重写）

- `src/app.tsx` + `src/routes/{welcome,progress,success,failure}.tsx`：四屏路由（无 react-router，`route` 状态机在 `src/app.tsx:29-32`）。
- `src/store.ts`：nanostores 状态 + 事件消费（`getBootstrapState` / `onBootstrapEvent`）。
- `src/components/*`、`src/lib/*`、`src/styles.css`、`src/theme.ts`。
- `src-tauri/src/bootstrap.rs`（stage 协议驱动）、`events.rs`（事件桥）、
  `marker.rs`（安装标记 / 幂等）、`powershell.rs`（Windows PowerShell 调用）、
  `paths.rs`。
- `src-tauri/tauri.conf.json`：**窗口 880×620、`decorations: true`**——这就是
  "自己画的安装窗口"（对比现在的 NSIS 向导）。

## 必须替换的宿主部分（hermes 专有，不替换跑不起来）

| 位置 | hermes 行为 | mirach 要做的 |
|---|---|---|
| `install_script.rs` | 解析并**下载** hermes 仓库的 `scripts/install.ps1`（commit pin：`ScriptSource::{DevCheckout,Bundled,Downloaded}`） | 宿主没有"引擎安装脚本"（rpi 引擎随桌面包编译在内）——换成宿主自己的 stage 提供者 |
| `src-tauri/hermes-setup.manifest` | Windows 清单（DPI/兼容性） | 改 Mirach 品牌 |
| `productName` / `identifier` / `[[bin]] name = "Hermes-Setup"` | Hermes / `com.nousresearch.hermes.setup` / `Hermes-Setup.exe` | `Mirach Harness Setup` / `com.mirach.harness.setup` / `Mirach-Setup.exe`（**bin 名改了才能跟主包共存**） |
| `public/nous-girl.png`、`src/components/brand-mark.tsx`、`icons/*` | Nous 品牌 | Mirach 品牌（主仓 `public/brand/logo.png` + `G:\MIRACH\src-tauri\icons`） |
| `Cargo.toml` 依赖版本（tauri 2.x） | hermes 钉 2.12/2.13 | 与本机可用版本对齐；**与主应用 src-tauri（tauri 3.0.0-alpha.4）互不影响**——两个独立 crate |

## 与主工程的关系（工程纪律）

- **独立 crate，不进主 workspace**：`installer/src-tauri` 有自己的 `Cargo.toml`，
  主仓 `src-tauri/rust-toolchain.toml`（nightly-2026-08-31）不适用于它。
- 根 `vite.config.ts` 的 `server.watch.ignored` 已加 `**/installer/**`（否则主开发
  服务器会盯着它的 `node_modules/target` 抖动）。
- 主应用的 NSIS/更新器链路（`tauri.conf.json` 的 `bundle.targets: ['nsis']` +
  minisign `latest.json`）**暂不动**——安装器的目标形态由用户口径决定（见 AGENTS.md
  二十六节：用户先选 MSIX，随后改口径为"整个拿来 hermes 的 Tauri 安装器"）。

## 下一步（未做）

1. 品牌替换 + `[[bin]]` 改名 + identifier。
2. **stage 提供者**替换：把 `install_script.rs` 的"下载 hermes install.ps1"换成
   宿主自己的安装步骤（候选：① 铺开 Mirach Harness 桌面版到 per-user 目录 +
   快捷方式 + 写 marker；② 复用 `pi_bundled::seed_home` 的种子语义）。
3. 构建验证：`installer/` 下 `npm install`（依赖为公共包）+ `npm run tauri:build`。

## 构建（本机实测记录，2026-11-29）

```bash
cd installer
node scripts/make-payload.mjs     # 生成 src-tauri/payload/MirachHarness.zip（实测 121.0 MB）
npm install                       # 依赖全在公共 npm
npm run tauri:build               # 产物：src-tauri/target/release/Mirach-Setup.exe
```

**`package.json` 的两处必要改动**（hermes monorepo 专属，不适用本仓）：
`name` 改为 `mirach-setup`；**删掉 `engines`**——hermes 用
`"npm": "npm is refused here: run pnpm install --frozen-lockfile at the repository root"`
硬拦 npm，本机没有那套 pnpm 约定，npm install 会直接 `EBADENGINE` 失败。

**必须串行编译**：`src-tauri/.cargo/config.toml` 已固定 `jobs = 1`（AGENTS.md 规矩 12）。
默认并行度在本机编 `which v6.0.3` 时炸出 `only metadata stub found for rlib dependency
core` + `can't find crate for std`（rustc 被 OOM 杀掉后的半成品元数据），串行后通过。

**payload 里是什么**：release 的 `mirach-harness.exe`（改名 `Mirach Harness.exe`）+
`bundled/`（随包技能与原生扩展 zip）。zip 根 = 目标 `%LOCALAPPDATA%\MirachHarness\app`，
因为主应用按 `<exe>/bundled/...` 找随包资源（见主仓 `pi_bundled.rs`）。`payload/` 已
加入 `installer/.gitignore`（121 MB 不进版本库）。

## 清单铁律（2026-11-29 实测，两条独立的"非法 XML"来源）

`src-tauri/mirach-setup.manifest` 一旦不是合法 XML，Windows 直接拒绝启动：

```
应用程序无法启动，因为应用程序的并行配置不正确
（事件日志 Provider=SideBySide：激活上下文生成失败 … 第 1 行 … 无效的 Xml 语法）
```

现象是**双击没有任何反应 / 进程瞬间退出**，很容易被误判成代码问题。本轮踩到两条：

1. **纯 ASCII**：清单是被按系统 ANSI 代码页写入 exe 资源的；注释里出现中文
   （UTF-8 字节与 `encoding="UTF-8"` 声明不符）即非法。中文说明一律写在本 README。
2. **注释里不能出现 `--`**（XML 规范：`--` 只允许出现在 `<!--` / `-->` 定界符里）。
   写"xxx -- 说明"这种破折号即非法。用 `;` `:` 或单破折号代替。

**提交前自检**（两条都查）：

```powershell
[xml]$x = Get-Content -Raw -Encoding UTF8 src-tauri/mirach-setup.manifest   # 应无异常
Select-String -Path src-tauri/mirach-setup.manifest -Pattern '--'          # 只应命中 <!-- / -->
```

### `Microsoft.Windows.Common-Controls v6` 依赖**不能删**（2026-11-29 真因）

同一天曾以"它在本机也解析不了"为由把这条 WinSxS 依赖从清单里删掉——**那是误判**：
当时所有激活上下文都因为上面的非法 XML 失败，任何依赖都"解析不了"，v6 本身在
WinSxS 里（`amd64_microsoft.windows.common-controls_6595b64144ccf1df_6.0.26100.*`）。
（旁证：本轮恢复 v6 依赖时又因注释里的 `--` 踩了同一个 SxS 报错，说明 v6 与 SxS
失败从来没有因果关系。）删掉 v6 后的现象是：进程启动、存活、**永不建窗**，
`paths::init_logging()` 连日志目录都没创建。真因：

```
（csrss.exe 所属的 #32770 对话框）
Mirach-Setup.exe - 无法找到入口
无法定位程序输入点 TaskDialogIndirect 于动态链接库 Mirach-Setup.exe 上。
```

依赖链里有个 crate 静态导入了 `TaskDialogIndirect`，**该入口点只存在于 comctl32 v6**；
没有清单依赖时加载器解析到 v5.82 → 导入失败 → Windows 抛硬错误。**这个对话框的窗口
属于 csrss.exe，不属于失败的进程**，所以按 pid 枚举窗口得到 0 个，看起来像"卡在
Tauri 建窗之前"，其实一行应用代码都没执行。排查这类"进程活着没窗口"必须枚举
**全桌面**的 `#32770` 对话框，不能只看自己的 pid。

**教训**：清单可以去掉 `Common-Controls` 的*视觉主题*依赖，但这个 exe 的导入表决定了
它必须声明 v6 依赖；删之前先查导入表（`dumpbin /imports` 或加载器报错）。

## 已做的品牌/身份替换（2026-11-29 本轮）

- `src-tauri/tauri.conf.json`：`productName = Mirach Harness Setup`、
  `identifier = com.mirach.harness.setup`、窗口标题、`shortDescription` /
  `longDescription` / `publisher` / `copyright` 全部换成 Mirach，`version = 0.1.13`
  （与主仓一致）。
- `src-tauri/Cargo.toml`：crate `mirach-setup`、`[[bin]] name = Mirach-Setup`、
  `[lib] name = mirach_setup_lib`（`src/main.rs` 的 `run()` 调用同步改名）。
- 清单：`src-tauri/hermes-setup.manifest` → `mirach-setup.manifest`
  （`assemblyIdentity = Mirach.Harness.Setup`、描述、`%LOCALAPPDATA%\MirachHarness`；
  `build.rs` 的 `include_str!` 同步），**`asInvoker`（不触发 UAC 安装器启发式）原样保留**。
- 品牌位：`src/components/brand-mark.tsx` 指向 `public/logo.png`
  （= 主仓 `public/brand/logo.png` 的拷贝）。
- `index.html` 的 `<title>`。
- **四屏文案换成 Mirach**（2026-11-29 四屏验收同日）：welcome 字标 `MIRACH` +
  "takes less than a minute."；progress `Setting up Mirach` / `Updating Mirach` +
  与真实 stage 一致的描述（解包/快捷方式/数据目录，不再说"下载依赖"）；
  success `Mirach is ready` + "从开始菜单快捷方式启动"（原文的 `hermes desktop`
  命令在宿主不存在，已删）。
- **LAUNCH/已装判定按 Mirach 布局**：`bootstrap.rs::resolve_hermes_desktop_exe`
  先认 `<install_root>/app/Mirach Harness.exe`（原生安装的落点），再回落 hermes
  electron 布局（`MIRACH_SETUP_SCRIPT_HOST=1` 调试路径用）；`hermes_is_installed`
  认 `.mirach-setup.json` **或** `.hermes-bootstrap-complete`；错误文案改为
  "重跑安装器修复安装"（不再指 `hermes desktop` CLI）。
- **`Cargo.toml version = 0.1.13`**（原 `0.0.0`）：`.mirach-setup.json` 的 `version`
  字段来自 `env!("CARGO_PKG_VERSION")`，装完的 marker 之前写的是 `0.0.0`。

## 启动捷径（macOS 专用；Windows 上是死代码）

`src-tauri/src/lib.rs::run()` 开头有一段 hermes 的**启动捷径**（"已装 → 拉起桌面端 →
安装器退出"）。2026-11-29 上一轮把它当成 Windows 无窗口的嫌疑并加了
`FAST_PATH_ADAPTED=false`——**方向错了**：

- 捷径的门是 `handoff_before_appkit(cfg!(target_os = "macos"), mode, force_setup)`，
  非 macOS 恒 `false`——**Windows 上这段从来不执行**，不可能造成无窗口。真正的
  无窗口根因见上面「`Common-Controls v6` 依赖不能删」。
- `FAST_PATH_ADAPTED=false` 保留无害（Windows 恒等），但要在做 macOS 包时按宿主布局
  改写：hermes 判定的是 `<hermes_home>/hermes-agent`，宿主落点是
  `%LOCALAPPDATA%\MirachHarness\app`，macOS 对应要按 `.app` 包位置重写判定与拉起命令。

**上一轮"隔离环境没落任何文件"的解释**：进程在加载器解析导入时就失败了（硬错误），
`main()` 从未执行，所以 `init_logging()` 的日志（`<hermes_home>/logs/bootstrap-installer.log`，
此处 home 还是 hermes 常量，见下）当然不会出现。不是路径/权限问题。

**落盘路径契约（2026-11-29 换血，`paths.rs`）**：默认 home
`%LOCALAPPDATA%\MirachHarness`（= 原生 stage 的 `install_root`，日志
`logs\bootstrap-installer.log`、staged 安装器 `Mirach-Setup.exe` 都在这里）；
环境变量 `MIRACH_HOME` / `MIRACH_DATA_DIR_SUFFIX`；更新标记
`.mirach-update-in-progress`；macOS/Linux 默认 `~/.mirach`。
**`$HERMES_HOME` 有意不认**：装了 hermes 的机器会设它（本机实测
`HERMES_HOME=%LOCALAPPDATA%\hermes`），拿它当 fallback 会让 Mirach 安装器的
日志/staged 安装器写进 hermes 的 home。
**有意保留 hermes 名的两处**：`.hermes-bootstrap-complete`（hermes 脚本路径的
完成标记，`MIRACH_SETUP_SCRIPT_HOST=1` 时才写）与 `marker.rs` 的
`hermes-update.lock` 锁名（`hermes_cli/update_lock.py` 契约，宿主无其它读者）；
Rust 标识符仍叫 `hermes_home()` 等（逐字移植的命名，落盘值已换）。

**未换的（下一轮）**：`src-tauri/icons/*` 仍是 hermes 图标（含 `icon.icon` 的 mac
变体）；`public/nous-girl.png` 暂留（已不再被引用）；`store.ts` 里
`FAKE_*_STAGES` 与 `~/.hermes` 默认串只服务浏览器 fake 预览（无 Tauri 时），可留。

## stage 提供者替换（2026-11-29 已实现 NativeHost）

**hermes 的契约（照抄不动的那部分）**——`src-tauri/src/events.rs` + `bootstrap.rs`：

- 先跑 `install.ps1 --manifest`，stdout 最后一行 JSON = `Manifest { stages: Vec<StageInfo>,
  protocol_version }`（`events.rs:25-29`）；
- worker 逐 stage 调 `install.ps1 -Stage NAME -NonInteractive -Json`，每个 stage 回
  `StageResultPayload { stage, ok, skipped, reason, data }`（`events.rs:31-42`）；
- 事件面 `BootstrapEvent::{Manifest, Stage, Log, Complete, Failed, UnsupportedPlatform,
  SetupChoice}`，前端 `store.ts` 消费、四屏路由渲染——**这一层全部保留**。

**已实现**：`src-tauri/src/mirach_stages.rs` + `bootstrap.rs::run_native_bootstrap`。

- `run_bootstrap` 开头分流：默认走原生流程；`MIRACH_SETUP_SCRIPT_HOST=1` 时保留 hermes
  的 `install.ps1` 路径（对照/调试用）。
- 原生 stage 表（顺序执行，事件与 hermes 脚本路径逐字段相同）：
  `payload`（把 `<resources>/payload/MirachHarness.zip` 用系统 `tar` 解到
  `%LOCALAPPDATA%\MirachHarness\app`）→ `shortcuts`（开始菜单 + 桌面 `.lnk`，
  WScript.Shell）→ `data-dir`（只建 `%APPDATA%\com.mirach.harness` 父目录，
  **不覆盖**用户已有的 `data-dir.json`）→ `done`（写 `.mirach-setup.json` 标记）。
- 诚实纪律：payload 缺失 / tar 失败 / 快捷方式失败 **一律 `ok:false` + 明确 reason**
  （UI 四屏的 failed 页照常显示），不静默跳过。
- **构建前提**：`payload/MirachHarness.zip` 必须打进 `bundle.resources`
  （已加进 `tauri.conf.json` 的 `bundle.resources`；用 `node scripts/make-payload.mjs`
  生成——内容 = release 的 `mirach-harness.exe`（改名 `Mirach Harness.exe`）+ `bundled/`
  随包资源，zip 根布局即目标 `%LOCALAPPDATA%\MirachHarness\app`，因为主应用按
  `<exe>/bundled/...` 找随包技能/扩展）。

**要替换的只有"stage 从哪来、谁执行"**。mirach 没有可下载的引擎安装脚本（rpi 编译进
桌面包），所以 `install_script::resolve()`（`install_script.rs:1-40` 的
`ScriptSource::{DevCheckout,Bundled,Downloaded}` + commit pin）在 mirach 形态下不适用。

**建议的最小改法（下一轮实现）**：在 `bootstrap.rs` 的 worker 里把"执行一个 stage"抽成
一个内部接口（两种实现），stage 列表与事件面不变：

| 实现 | 何时用 | 做什么 |
|---|---|---|
| `ScriptHost`（hermes 原样） | 保留 | 调 `install.ps1 -Stage`（现有代码路径） |
| `NativeHost`（新增） | mirach（默认） | 固定 stage 列表，纯 Rust 执行：`payload`（把桌面包铺到 `%LOCALAPPDATA%\MirachHarness`）→ `shortcuts`（开始菜单/桌面快捷方式 + AUMID）→ `data-dir`（写 `data-dir.json` / 复用主仓 `pi_bundled::seed_home` 的种子语义）→ `done`（写 marker） |

payload 来源两选一（实现时定，path A 更贴近"per-user 安装器"语义）：
A. **随安装器打包**：把 `Mirach Harness_<ver>_x64-setup.exe` 的产物目录（或 NSIS 解包结果）
   作为 Tauri `bundle.resources` 带在 `Mirach-Setup.exe` 里；
B. **下载**：从 GitHub Release 拉我们自己的资产（照 hermes 的 `Downloaded` 分支，含
   版本 pin 与哈希校验）。

`marker.rs` / `update.rs` / `paths.rs` / `powershell.rs` 的机制（幂等标记、`--update`
交接、日志落盘）**继续沿用**，只把路径常量换成 Mirach 的目录。
