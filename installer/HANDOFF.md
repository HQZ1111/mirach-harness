# installer 交接（四屏已跑通；下一步：真机安装 + paths 换血）

## 已确认的事实（2026-11-29 实机，Win11 26200）

1. **四屏验收 PASS（隔离环境 `E:\Temp\setup-test`，纯 UI 自动化点击）**
   - 欢迎屏 `[ INSTALL ]` → 进度屏 4 stage（payload 1.16s / shortcuts 3.0s /
     data-dir 0s / done 0s，全部 Succeeded）→ 成功屏 `[ LAUNCH ]`；进程 1s 内出窗。
   - 落地物全部成立：`<iso>\LocalAppData\MirachHarness\app\Mirach Harness.exe`（140 MB）
     + `app\bundled\{skills, rpi-extensions.zip}` + `.mirach-setup.json`
     （`{"install_root", "installed_at", "version":"0.1.13"}`）+
     `AppData\com.mirach.harness` + 桌面/开始菜单 `.lnk`（target 指向 app 里的 exe）。
   - 日志：`%LOCALAPPDATA%\MirachHarness\logs\bootstrap-installer.log`（本轮已换血，
     与安装落点同根）。**隔离环境的 LOCALAPPDATA 覆盖对日志无效**——
     `dirs::data_local_dir()` 走 `SHGetKnownFolderPath`，忽略环境变量；隔离测试时
     日志会写到真实用户目录，这是已知现象，不是 bug。stage 落地物（payload/
     shortcuts/data-dir）走 `std::env::var_os`，隔离覆盖有效。
2. **"进程活着但永远没窗口"的卡点 = 清单两条非法 XML + 一条被删的依赖**
   （细节见 `installer/README.md`「清单铁律」）：
   - 注释里有非 ASCII（中文）→ 激活上下文失败：`并行配置不正确 / 无效的 Xml 语法`；
   - 注释里有 `--`（XML 注释非法）→ 同样报 `无效的 Xml 语法`；
   - 删掉 `Microsoft.Windows.Common-Controls v6` 清单依赖 → `TaskDialogIndirect`
     静态导入解析不到（comctl32 5.82 没这个导出）→ 加载器抛硬错误。**硬错误对话框
     属于 csrss.exe，不属于失败的进程**：按 pid 枚举窗口恒 0，读起来像"卡在 Tauri
     建窗前"，其实一行应用代码都没执行，日志自然也没有。
   **结论：hermes 原版清单的 v6 依赖必须保留，注释必须纯 ASCII 且不含 `--`。**
3. **本轮补的宿主适配（只动"地址/logo"，其余照抄 hermes）**
   - `bootstrap.rs::resolve_hermes_desktop_exe`：先认 Mirach 布局
     `<root>/app/Mirach Harness.exe`，再回落 hermes electron 布局（debug 脚本路径）；
     `hermes_is_installed` 认 `.mirach-setup.json` 或 `.hermes-bootstrap-complete`；
     LAUNCH 失败文案改成"重跑安装器修复安装"。
   - `src-tauri/Cargo.toml` version `0.0.0` → `0.1.13`（marker 的 version 由此而来）。
   - `paths.rs` 换血：默认 home `%LOCALAPPDATA%\MirachHarness`（日志同根）、
     staged 安装器 `Mirach-Setup.exe`、更新标记 `.mirach-update-in-progress`、
     `MIRACH_HOME` / `MIRACH_DATA_DIR_SUFFIX`、macOS/Linux `~/.mirach`。
     **`$HERMES_HOME` 有意不认**——本机用户环境变量就设了
     `HERMES_HOME=%LOCALAPPDATA%\hermes`，留 fallback 会把 Mirach 的日志/staged
     安装器写进 hermes 的 home（实测踩过）。保留 hermes 名的只有
     `.hermes-bootstrap-complete`（hermes 脚本路径标记）与 `marker.rs` 的
     `hermes-update.lock`（update_lock.py 契约）；Rust 标识符仍叫 `hermes_home()` 等。
   - 四屏文案：welcome `MIRACH`、progress `Setting up Mirach`、success
     `Mirach is ready` + 开始菜单提示（删掉不存在的 `hermes desktop` 命令）。
   - **壳（用户 2026-11-29 定稿）**：`components/install-shell.tsx` —— 无系统标题栏
     （`decorations:false`）、1280×820 / min 1280×600（与主页同尺寸）、直角、
     白底同令牌；**左右 1/3 + 2/3**（`aside w-1/3`，用户："右边要宽一点"）；
     **左半**整张品牌图 `public/splash.png`（`logo.png` 是同一幅裁成圆的，用户指定
     用整图）做成**岛屿卡片**：8px 内距 + `--radius-pane`(25px) + `--shadow-pane`；
     **右半**左上角只有「版本 0.1.13」（不显示 "Mirach Harness" 文字）+ 四屏
     （共用一个 `max-w-4xl` 内容框 + `pt-[26vh]`，切页无缝）；
     右上角一颗 **✕ 关闭钮**（图形 16px，32px 命中盒，圆形悬停底 `--hover-wash`，
     用户："不是红点，就是❌号，悬停点击是圆形的框"）。左半与右半标题行 = 拖动带
     （44px，`data-tauri-drag-region`）。
   - **阴影只用黑色档**（用户："阴影没出来啊" → "把图片的阴影改成黑色啊"）：
     `styles.css` 的 `--shadow-pane` 取主仓 `:root.dark` 同一令牌的黑色取值
     `rgba(0,0,0,.45)/.35`（亮色档 8% 在白底上几乎看不见）；卡片用**内联
     `boxShadow`**——Tailwind 任意值 `shadow-(--shadow-pane)` 在这里不产出任何样式
     （实测）。壳本身不加阴影/描边（用户："改回来，只要图片有阴影"）。
   - **大字号字标用宿主字体令牌**（用户："中间的字不用 hermes 的，用我的令牌中的文字"）：
     welcome/success/failure 的 `font-['Collapse']` → `.install-display` →
     `--font-family`（styles.css 照抄主仓 tokens.css 的字族）。
   - **安装位置可选**（用户："安装位置在哪选？"——此前固定不可选）：
     `StartBootstrapArgs.install_root` + `mirach_stages::resolve_install_root`
     （绝对路径校验）；`run_stage(app, name, root, log)` 全链传 root；新命令
     `get_default_install_root`；欢迎屏「安装位置 <path> [更改…] [恢复默认]」
     （系统目录对话框，plugin-dialog），选择随 start_bootstrap 传入，只存本次会话。

## 本机模拟预览（不真装）

```
npx tauri dev --config E:\Temp\tauri-dev-fake.json
# 该 config 只覆盖 build.devUrl = http://127.0.0.1:5175/?fake=install
```
- 真 Tauri 窗口（880×620、白底中文），点「安装」走 **假进度**（4 段与真机一致），
  点「启动」只提示「预览模式：不执行启动」——不写系统、不装任何东西。
- 浏览器对照预览（无标题栏，922×640 页面）：`vite --port 5177` +
  `http://127.0.0.1:5177/?fake=install`（hermes 原版同样方法：D 盘
  `apps/bootstrap-installer` 的 `npm run dev` + `?fake=install`）。
- 提词：fake 模式只在 `import.meta.env.DEV` 下生效；正式包没有假进度。

## 真机（不隔离）验收 2026-11-29 ✅

用户确认后跑过一次真实安装（`npx tauri dev` 默认配置 = 真 pipeline）：

- 事前备份：`E:\Temp\installer-real-backup\`（桌面 + 开始菜单两个 .lnk；原桌面
  target 是 `G:\MirachHarnessTest\mirach-harness.exe`）。
- 结果：欢迎屏（安装位置 `%LOCALAPPDATA%\MirachHarness`）→ 4 stage → `MIRACH IS READY`；
  `app\` 167 MB、`.mirach-setup.json` = `{install_root, installed_at, version:"0.1.13"}`；
  桌面与开始菜单 .lnk **都已重指到** `%LOCALAPPDATA%\MirachHarness\app\Mirach Harness.exe`；
  `[ 启动 ]` 拉起安装版宿主（140 MB exe，版本 0.1.13）——单实例守卫下若 dev 实例在跑，
  安装版会静默让位（正常行为，先关 dev 再验）。
- **dev 模式的坑**：`payload_zip` 找的是 `resource_dir()/payload/MirachHarness.zip`，
  dev 下 resource_dir = `src-tauri/target/debug`，Tauri 不会把 `bundle.resources`
  拷过去 → 真 pipeline 首跑报「安装包不完整：缺少 …\target\debug\payload\MirachHarness.zip」。
  测试办法：`cp src-tauri/payload/MirachHarness.zip src-tauri/target/debug/payload/`
  再点「重试安装」。**正式安装包没有这个问题**（bundle.resources 会随包落地）。

## 下一步（按优先级）

1. ~~**真机装一次**~~ **已完成（见上）**。发布前若要再跑，记得先备份 .lnk。
   历史备注：会写真实桌面 `Mirach Harness.lnk`，**可能覆盖现有 NSIS 安装
   （G:\MirachHarnessTest）的同名快捷方式** —— 跑之前先跟用户确认。
2. **应用内安装浮层**（用户 2026-11-29 指定）：**已移植进宿主**——
   `src/components/desktop-install-overlay.tsx`（hermes 逐字，793 行）+ 本地卡片 +
   `install-overlay/remote-setup/*`（完整远程连接表单，非占位）；数据面 = 宿主桥
   `window.hermesDesktop` 的 `getBootstrapState/onBootstrapEvent/continueBootstrapLocal/
   cancelBootstrap/resetBootstrap` + 远程连接四件套（`pi_connections_probe` 新 IPC /
   save+set_primary / OAuth 如实报错）。dev 预览 `?install=1|progress|failed`。
   **还没做**：真实 bootstrap 数据面（目前只有 dev 假桥；宿主首次运行的真实 stage =
   seed_home 那套，要接成 manifest/stage 事件）。
3. **图标**：`src-tauri/icons/*` 仍是 hermes 图标（含 `icon.icon` 的 mac 变体）；
   `public/nous-girl.png` 已不再被引用，可删。
4. **macOS 启动捷径**：`handoff_before_appkit` 只在 macOS 生效（Windows 死代码），
   做 mac 包时按 `.app` 布局重写判定与拉起。`FAST_PATH_ADAPTED=false` 保留无害。
5. **`--update` 预热**：原生路径目前**不**执行 `copy_self_to_hermes_home()`
   （那在 hermes 脚本分支），所以 `%LOCALAPPDATA%\MirachHarness\Mirach-Setup.exe`
   还没被 staged。等宿主内更新确定切到本安装器（`--update`）时再补这一步。
6. **主机内更新链路**：宿主「检查更新」目前是 tauri-plugin-updater + NSIS；
   是否切换到本安装器由用户口径决定，别自己接。

## 复现/验收脚本

- `E:\Temp\setup-accept3.ps1`：隔离 env（LOCALAPPDATA/APPDATA/USERPROFILE →
  `E:\Temp\setup-test`）→ 启动 → 按**最大可见窗口**取 Tauri Window → 点 `[ INSTALL ]`
  → 轮询文件系统直到 marker + 数据目录出现 → 截图 + 落地物核对 + 日志 tail。
- 两个已踩的坑：
  - 窗口选择不能取"pid 的第一个 UIA 子窗口"——`Tao Thread Event Target` 是空标题桩窗，
    会拿到 0 个按钮；要挑可见窗口里面积最大的。
  - 排查"进程活着没窗口"必须枚举**全桌面 `#32770`**（硬错误框属 csrss）。

## 提交链

`e0f62ae` 整树移植 → `50234d1` 品牌身份 → `08751ff` NativeHost（stage 提供者）→
`7a9f94e` 首构建 + 解三处单仓耦合 → `3c4481f` 清单 ASCII → `4bc343c` FAST_PATH 关闭 →
本轮：清单 v6 恢复（真根因）+ LAUNCH 解析 Mirach 布局 + 四屏文案 + 版本号。
