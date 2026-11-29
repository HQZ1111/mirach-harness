# installer 交接（四屏验收卡在哪、下一步怎么查）

## 已确认的事实（2026-11-29 实机，均在本机 Windows 11 实测）

1. **构建成功**：`installer/src-tauri/target/release/Mirach-Setup.exe`（8.19 MB，release 2m41s 增量）。
   `payload/MirachHarness.zip`（121.0 MB）已拷到 exe 旁（`tauri build --no-bundle` 不铺
   `bundle.resources`，而 Windows 上 `resource_dir()` = exe 目录）。
2. **进程能启动，但从不创建窗口**：
   - `Start-Process` 后进程存活（`alive=True`），
   - **Win32 `EnumWindows` 枚举该 pid 的顶层窗口 = 0 个**（不是"隐藏窗口"），
   - UIA `RootElement` 下同样 0 个元素，30s 轮询无窗口出现。
   - **改不改 `LOCALAPPDATA`/`APPDATA`/`USERPROFILE` 行为一致**（隔离环境与真实环境都无窗口），
     所以不是环境变量覆盖导致的。
3. **SxS 启动失败已修**（`3c4481f`）：真因是清单里进了非 ASCII 字节（中文注释），
   清单资源按 ANSI 写盘 → `无效的 Xml 语法` → 进程起不来。清单现在必须纯 ASCII。
4. **启动捷径已关**（`lib.rs` 的 `FAST_PATH_ADAPTED=false`）：hermes 那段
   "`<hermes_home>/hermes-agent` 已装 → 暗中拉起桌面端 → 安装器退出"是按 hermes 布局写的，
   宿主落点是 `%LOCALAPPDATA%\MirachHarness\app`，未适配前一律走可见安装流程。

## 卡点（下一步的排查顺序）

进程活着但一个窗口都没有 = **卡在 `lib.rs::run()` 里、Tauri 建窗之前**。按嫌疑排序：

1. **`paths::init_logging()`**（run() 第一行）：`tracing_appender` + 日志目录创建；
   拿不到日志目录/文件锁时可能阻塞。验证：临时把 `let _guard = paths::init_logging();`
   注释掉重编，看窗口是否出现。
2. **`paths::copy_self_to_hermes_home()`**（paths.rs:149）：把安装器自身拷进 `hermes_home`，
   若在启动路径上被同步调用且目标目录不可写/被占用，会卡住。
3. **WebView2 初始化**：`tauri::Builder::…run()` 里创建 WebView2 环境。若 WebView2 Runtime
   缺失，Tauri 通常是报错退出而不是挂死，但不排除卡在环境创建。
4. **`AppState::new(mode)`**：用的是 `tokio::sync::Mutex`；若某处 `blocking_lock()` 在非
   tokio 线程上调用会死锁。

**最快的定位方式**：`npx tauri build --debug` 后**从控制台**运行 exe（debug 构建保留
console），`tracing` 输出会直接打在终端里，能看到最后一条日志停在哪个阶段。

## 四屏验收脚本（已备好，卡点解决后直接跑）

`E:\Temp\uia-setup2.ps1`：轮询 30s 等窗口 → 列出按钮 → 只点**启用且名字匹配
install/begin/continue/next** 的 → 等 30s 抓 UI 文本 → 核对落地物
（`MirachHarness\app\Mirach Harness.exe`、`.mirach-setup.json`、`com.mirach.harness`、
桌面与开始菜单 `.lnk`），全程隔离在 `E:\Temp\setup-test`，结束杀进程。

## 已完成的部分（提交链）

`e0f62ae` 整树移植 → `50234d1` 品牌身份 → `08751ff` NativeHost（payload/shortcuts/
data-dir/done + 与 hermes 同契约事件，`MIRACH_SETUP_SCRIPT_HOST=1` 可回退脚本路径）→
`7a9f94e` 首构建成功 + 解三处单仓耦合 + payload 拷 exe 旁 → `3c4481f` 清单 ASCII 铁律 →
`ef4469b` 启动捷径定位 → 本轮 `FAST_PATH_ADAPTED=false` + 本文件。
