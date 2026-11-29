# installer 交接（四屏已跑通；下一步：真机安装 + paths 换血）

## 已确认的事实（2026-11-29 实机，Win11 26200）

1. **四屏验收 PASS（隔离环境 `E:\Temp\setup-test`，纯 UI 自动化点击）**
   - 欢迎屏 `[ INSTALL ]` → 进度屏 4 stage（payload 1.16s / shortcuts 3.0s /
     data-dir 0s / done 0s，全部 Succeeded）→ 成功屏 `[ LAUNCH ]`；进程 1s 内出窗。
   - 落地物全部成立：`<iso>\LocalAppData\MirachHarness\app\Mirach Harness.exe`（140 MB）
     + `app\bundled\{skills, rpi-extensions.zip}` + `.mirach-setup.json`
     （`{"install_root", "installed_at", "version":"0.1.13"}`）+
     `AppData\com.mirach.harness` + 桌面/开始菜单 `.lnk`（target 指向 app 里的 exe）。
   - 日志：`%LOCALAPPDATA%\hermes\logs\bootstrap-installer.log`（⚠ home 常量仍是
     hermes，下一轮换）。**隔离环境的 LOCALAPPDATA 覆盖对它无效**——
     `dirs::data_local_dir()` 走 `SHGetKnownFolderPath`，忽略环境变量；隔离测试时
     日志会写到真实用户目录，这是已知现象，不是 bug。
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
   - 四屏文案：welcome `MIRACH`、progress `Setting up Mirach`、success
     `Mirach is ready` + 开始菜单提示（删掉不存在的 `hermes desktop` 命令）。

## 下一步（按优先级）

1. **真机装一次**（不做 env 隔离）：确认 `%LOCALAPPDATA%\MirachHarness\app` 落地、
   LAUNCH 能拉起宿主、桌面/开始菜单快捷方式可用；然后再决定是否发布。
2. **paths.rs 换血**：`hermes_home()` / `installer_dest()` / 日志目录 /
   `.hermes-update-in-progress` → `%LOCALAPPDATA%\MirachHarness`
   （staged 安装器改名 `Mirach-Setup.exe`）。`marker.rs` / `update.rs` / `lib.rs`
   的 `paths::` 调用会跟着变；`paths.rs` 自带单测（profile root 语义）要同步。
3. **图标**：`src-tauri/icons/*` 仍是 hermes 图标（含 `icon.icon` 的 mac 变体）；
   `public/nous-girl.png` 已不再被引用，可删。
4. **macOS 启动捷径**：`handoff_before_appkit` 只在 macOS 生效（Windows 死代码），
   做 mac 包时按 `.app` 布局重写判定与拉起。`FAST_PATH_ADAPTED=false` 保留无害。
5. **主机内更新链路**：宿主「检查更新」目前是 tauri-plugin-updater + NSIS；
   是否切换到本安装器（`--update`）由用户口径决定，别自己接。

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
