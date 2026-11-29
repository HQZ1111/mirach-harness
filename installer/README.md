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

## 清单编码铁律（2026-11-29 实测）

`src-tauri/mirach-setup.manifest` **必须保持纯 ASCII**。清单是被按系统 ANSI 代码页
写入 exe 资源的；一旦注释里出现中文（UTF-8 字节与 `encoding="UTF-8"` 声明不符），
Windows 直接拒绝启动：

```
应用程序无法启动，因为应用程序的并行配置不正确
（事件日志：激活上下文生成失败 … 第 1 行 … 无效的 Xml 语法）
```

现象是**双击没有任何反应 / 进程瞬间退出**，很容易被误判成代码问题（本轮就是这样，
绕了一圈才靠 `Get-WinEvent … SideBySide` 定到真因）。中文说明一律写在本 README，
不要写进 XML。另：原件里 `Microsoft.Windows.Common-Controls v6` 的硬 WinSxS 依赖
已去掉（同一轮排查中确认它在本机也解析不了）。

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

## 已知未适配的一处（2026-11-29 四屏验收时发现，下一步做）

`src-tauri/src/lib.rs::run()` 开头有一段**启动捷径**：

```rust
if handoff_before_appkit(cfg!(target_os = "macos"), mode, force_setup) {
    let install_root = paths::hermes_home().join("hermes-agent");
    if bootstrap::hermes_is_installed(&install_root) {
        bootstrap::spawn_installed_desktop(&install_root)?;   // 拉起桌面端
        return;                                              // 安装器直接退出
    }
}
```

它是**按 hermes 的目录布局写死的**（`<hermes_home>/hermes-agent` 里找桌面端）。
宿主的安装落点是 `%LOCALAPPDATA%\MirachHarness\app`（见 `mirach_stages.rs::install_root`），
所以这一段的判定与拉起命令都得换成宿主布局，否则在"已装过"的机器上会走捷径
（要么直接退出、要么去拉一个不存在的 hermes 桌面端）。

**隔离环境实测**：`Mirach-Setup.exe` 在 `LOCALAPPDATA/APPDATA/USERPROFILE` 指向
`E:\Temp\setup-test` 时**进程启动后很快退出、没有窗口、也没有落任何文件**；
`paths::init_logging()` 的日志（`<hermes_home>/logs/bootstrap-installer.log`）
同样没出现在隔离目录里。下一步：先在**不改环境变量**的正常用户环境跑一次拿到日志，
再按宿主布局改写上面这段捷径（`MirachHarness\app\Mirach Harness.exe`），然后重做四屏验收。

**未换的（下一轮）**：`src/routes/*.tsx` 与 `src/store.ts` 里的英文 stage 文案仍是
hermes 原文；`src-tauri/icons/*` 仍是 hermes 图标（含 `icon.icon` 的 mac 变体）；
`public/nous-girl.png` 暂留（已不再被引用）。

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
