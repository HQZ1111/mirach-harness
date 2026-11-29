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

**未换的（下一轮）**：`src/routes/*.tsx` 与 `src/store.ts` 里的英文 stage 文案仍是
hermes 原文；`src-tauri/icons/*` 仍是 hermes 图标（含 `icon.icon` 的 mac 变体）；
`public/nous-girl.png` 暂留（已不再被引用）。
