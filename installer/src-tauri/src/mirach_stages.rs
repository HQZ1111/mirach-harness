//! **Mirach 原生 stage 提供者**（2026-11-29）。
//!
//! hermes 的 `bootstrap.rs` 把"一个 stage 做什么"外包给 `install.ps1 -Stage NAME`，
//! stage 列表也来自 `install.ps1 --manifest`。宿主没有可下载的引擎安装脚本（rpi 编译进
//! 桌面包），所以这一层换成这里：**stage 列表固定 + 每步纯 Rust 执行**，但对上仍然给出
//! 与 hermes 完全相同的两个契约（`events.rs`）：
//!
//! - `Manifest { stages: Vec<StageInfo>, protocol_version }`
//! - 每个 stage 的 `StageResultPayload { stage, ok, skipped, reason, data }`
//!
//! 于是 `store.ts` / 四屏路由 / 进度与日志 UI **一个字都不用改**。
//!
//! ## stage 语义（与 hermes 的 install.ps1 stage 一一对应）
//!
//! | stage | hermes 对应 | mirach 做什么 |
//! |---|---|---|
//! | `payload` | `python`/`uv`/`repo`（装引擎） | 把随包的桌面端 payload 铺到 `%LOCALAPPDATA%\MirachHarness\app` |
//! | `shortcuts` | `cli`/`desktop`（装快捷方式/注册） | 开始菜单 + 桌面快捷方式（WScript.Shell，AUMID 留空则不写） |
//! | `data-dir` | `config`（写配置） | 确保数据根与 `data-dir.json` 的父目录存在（**不覆盖已有配置**） |
//! | `done` | `verify` | 写安装 marker（`marker.rs`，幂等） |
//!
//! ## 诚实纪律（规矩 12）
//!
//! payload 缺失 / 解包失败 / 快捷键创建失败 **一律返回 `ok:false` + reason**，
//! 不静默跳过、不假装成功。`payload` 目前要求安装器被打进 `payload/MirachHarness.zip`
//! （Tauri `bundle.resources`）——没有就是明确的"安装包不完整"，而不是装了半个应用。

use std::path::{Path, PathBuf};

use serde_json::json;
use tauri::AppHandle;

use crate::events::{Manifest, StageInfo, StageResultPayload};

/// 安装 stage 列表（顺序即执行顺序）。`payload` 依赖随包资源，缺了会明确失败。
pub fn manifest() -> Manifest {
    Manifest {
        stages: vec![
            stage("payload", "安装应用文件", "install", false),
            stage("shortcuts", "创建快捷方式", "install", false),
            stage("data-dir", "准备数据目录", "config", false),
            stage("done", "完成", "verify", false),
        ],
        // hermes install.ps1 当前协议版本（`events.rs::Manifest` 同字段）。
        protocol_version: Some(1),
    }
}

fn stage(name: &str, title: &str, category: &str, needs_user_input: bool) -> StageInfo {
    StageInfo {
        name: name.to_string(),
        title: title.to_string(),
        category: category.to_string(),
        needs_user_input,
    }
}

/// 默认安装根（与清单 `%LOCALAPPDATA%\MirachHarness` 一致）。
pub fn default_install_root() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| {
            // 没有 LOCALAPPDATA（非 Windows 会话）：退回临时目录并**明确记录**，
            // 安装位置不静默猜。
            eprintln!("[mirach-setup] LOCALAPPDATA 不可用——安装根退回 temp 目录");
            std::env::temp_dir()
        });
    base.join("MirachHarness")
}

/// 解析安装根：用户选择（欢迎屏「更改…」传上来的绝对路径）优先，
/// 缺省/空串 = [`default_install_root`]。相对路径直接拒绝——安装器的
/// 落点必须由用户显式决定，不按当前工作目录猜。
pub fn resolve_install_root(override_dir: Option<&str>) -> Result<PathBuf, String> {
    let Some(raw) = override_dir.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(default_install_root());
    };
    let path = PathBuf::from(raw);
    if !path.is_absolute() {
        return Err(format!("安装位置必须是绝对路径：{raw}"));
    }
    Ok(path)
}

/// 数据根（与主应用 `%APPDATA%\com.mirach.harness` 一致，见 `src-tauri/src/data_dir.rs`）。
pub fn data_root() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .map(|p| p.join("com.mirach.harness"))
        .unwrap_or_else(|| std::env::temp_dir().join("com.mirach.harness"))
}

/// 执行一个 stage。`root` = 安装根（用户选择或默认，见
/// [`resolve_install_root`]）；`log` 收原始行（UI 的日志区与
/// `bootstrap-installer.log`）。
pub fn run_stage(
    app: &AppHandle,
    name: &str,
    root: &Path,
    log: &dyn Fn(&str),
) -> StageResultPayload {
    match name {
        "payload" => stage_payload(app, root, log),
        "shortcuts" => stage_shortcuts(root, log),
        "data-dir" => stage_data_dir(log),
        "done" => stage_done(root, log),
        other => StageResultPayload {
            stage: other.to_string(),
            ok: false,
            skipped: false,
            reason: Some(format!("未知 stage: {other}（mirach 原生安装器没有这一项）")),
            data: None,
        },
    }
}

// ── payload ────────────────────────────────────────────────────────────────

/// 安装器随包的桌面端 payload：`<resources>/payload/MirachHarness.zip`。
/// 解包到 `<root>\app`（幂等：先清空旧 `app` 目录）。
fn stage_payload(app: &AppHandle, root: &Path, log: &dyn Fn(&str)) -> StageResultPayload {
    let app_dir = root.join("app");
    let zip = match payload_zip(app) {
        Ok(path) => path,
        Err(reason) => return fail("payload", reason),
    };
    log(&format!("[payload] 安装包: {}", zip.display()));
    if let Err(e) = reset_dir(&app_dir) {
        return fail("payload", format!("无法准备安装目录 {}: {e}", app_dir.display()));
    }
    // 解包走系统 tar（Windows 10+ 自带 bsdtar，zip 也认）——与主仓
    // `pi_bundled.rs` 解随包扩展同一个决定：不引新依赖、不自写 zip 解析。
    let status = std::process::Command::new("tar")
        .args(["-xf", &zip.to_string_lossy(), "-C", &app_dir.to_string_lossy()])
        .status();
    match status {
        Ok(s) if s.success() => {
            log(&format!("[payload] 解包完成 → {}", app_dir.display()));
            StageResultPayload {
                stage: "payload".into(),
                ok: true,
                skipped: false,
                reason: None,
                data: Some(json!({ "app_dir": app_dir.to_string_lossy() })),
            }
        }
        Ok(s) => fail(
            "payload",
            format!("解包失败（tar exit {:?}）: {}", s.code(), zip.display()),
        ),
        Err(e) => fail("payload", format!("无法执行 tar 解包: {e}")),
    }
}

/// 找随包 payload：Tauri `bundle.resources` 落在 resource_dir 下。
///
/// 正式安装器要能**单 exe 分发**（用户只下载一个安装页）：release 构建把
/// payload 直接嵌进二进制；资源目录里有同名文件时仍优先用文件（开发/调试
/// 可以热换 payload，不必重编）。
fn payload_zip(app: &AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    let dir = app
        .path()
        .resource_dir()
        .map_err(|e| format!("读不到安装器资源目录: {e}"))?;
    let candidate = dir.join("payload").join("MirachHarness.zip");
    if candidate.is_file() {
        return Ok(candidate);
    }
    #[cfg(not(debug_assertions))]
    {
        const EMBEDDED: &[u8] = include_bytes!("../payload/MirachHarness.zip");
        let temp = std::env::temp_dir().join(format!(
            "mirach-setup-payload-{}.zip",
            env!("CARGO_PKG_VERSION")
        ));
        let needs_write = temp
            .metadata()
            .map(|m| m.len() as usize != EMBEDDED.len())
            .unwrap_or(true);
        if needs_write {
            std::fs::write(&temp, EMBEDDED)
                .map_err(|e| format!("无法展开内嵌 payload 到 {}: {e}", temp.display()))?;
        }
        return Ok(temp);
    }
    #[allow(unreachable_code)]
    Err(format!(
        "安装包不完整：缺少 {}（构建时需把桌面端产物打进 bundle.resources 的 payload/）",
        candidate.display()
    ))
}

// ── shortcuts ──────────────────────────────────────────────────────────────

/// 开始菜单 + 桌面快捷方式（WScript.Shell；指向铺好的 `Mirach Harness.exe`）。
/// 不写 AUMID（hermes 的 AUMID 是它自己的 AppUserModelID，宿主没有注册）。
fn stage_shortcuts(root: &Path, log: &dyn Fn(&str)) -> StageResultPayload {
    let app_dir = root.join("app");
    let exe = app_dir.join("Mirach Harness.exe");
    if !exe.is_file() {
        return fail(
            "shortcuts",
            format!("找不到应用可执行文件 {}（payload stage 未完成？）", exe.display()),
        );
    }
    let mut created: Vec<String> = Vec::new();
    for target in shortcut_targets() {
        if let Some(parent) = target.parent() {
            if let Err(e) = std::fs::create_dir_all(parent) {
                return fail("shortcuts", format!("无法创建 {}: {e}", parent.display()));
            }
        }
        let ps = format!(
            "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('{}');$s.TargetPath='{}';$s.WorkingDirectory='{}';$s.Save()",
            ps_escape(&target.to_string_lossy()),
            ps_escape(&exe.to_string_lossy()),
            ps_escape(&app_dir.to_string_lossy()),
        );
        let out = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &ps])
            .output();
        match out {
            Ok(o) if o.status.success() => {
                log(&format!("[shortcuts] 已创建 {}", target.display()));
                created.push(target.to_string_lossy().into_owned());
            }
            Ok(o) => {
                return fail(
                    "shortcuts",
                    format!(
                        "创建快捷方式失败 {}: {}",
                        target.display(),
                        String::from_utf8_lossy(&o.stderr).trim()
                    ),
                )
            }
            Err(e) => return fail("shortcuts", format!("无法执行 powershell: {e}")),
        }
    }
    StageResultPayload {
        stage: "shortcuts".into(),
        ok: true,
        skipped: false,
        reason: None,
        data: Some(json!({ "shortcuts": created })),
    }
}

fn shortcut_targets() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(appdata) = std::env::var_os("APPDATA").map(PathBuf::from) {
        out.push(
            appdata
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("Mirach Harness.lnk"),
        );
    }
    if let Some(profile) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
        out.push(profile.join("Desktop").join("Mirach Harness.lnk"));
    }
    out
}

// ── data-dir ───────────────────────────────────────────────────────────────

/// 数据目录：只**确保父目录存在**，不写/不覆盖用户的 `data-dir.json`
/// （主应用 `data_dir.rs::apply_early` 读它；首次启动没有该文件 = 用默认数据根）。
fn stage_data_dir(log: &dyn Fn(&str)) -> StageResultPayload {
    let dir = data_root();
    match std::fs::create_dir_all(&dir) {
        Ok(()) => {
            log(&format!("[data-dir] 就绪 {}", dir.display()));
            StageResultPayload {
                stage: "data-dir".into(),
                ok: true,
                skipped: false,
                reason: None,
                data: Some(json!({ "data_dir": dir.to_string_lossy() })),
            }
        }
        Err(e) => fail("data-dir", format!("无法创建数据目录 {}: {e}", dir.display())),
    }
}

// ── done ───────────────────────────────────────────────────────────────────

/// 收尾：写安装标记（`marker.rs` 的幂等机制），让 `--update` 交接能识别已装版本。
fn stage_done(root: &Path, log: &dyn Fn(&str)) -> StageResultPayload {
    let marker = root.join(".mirach-setup.json");
    let installed_at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let body = json!({
        "installed_at": installed_at,
        "install_root": root.to_string_lossy(),
        "version": env!("CARGO_PKG_VERSION"),
    });
    match std::fs::write(&marker, body.to_string()) {
        Ok(()) => {
            log(&format!("[done] 标记写入 {}", marker.display()));
            StageResultPayload {
                stage: "done".into(),
                ok: true,
                skipped: false,
                reason: None,
                data: Some(json!({ "marker": marker.to_string_lossy() })),
            }
        }
        Err(e) => fail("done", format!("无法写入安装标记 {}: {e}", marker.display())),
    }
}

// ── 小工具 ─────────────────────────────────────────────────────────────────

fn fail(stage: &str, reason: String) -> StageResultPayload {
    StageResultPayload {
        stage: stage.to_string(),
        ok: false,
        skipped: false,
        reason: Some(reason),
        data: None,
    }
}

fn reset_dir(dir: &Path) -> std::io::Result<()> {
    if dir.exists() {
        std::fs::remove_dir_all(dir)?;
    }
    std::fs::create_dir_all(dir)
}

/// PowerShell 单引号字符串转义（`'` → `''`）。
fn ps_escape(value: &str) -> String {
    value.replace('\'', "''")
}

// ── Tauri 命令 ─────────────────────────────────────────────────────────────

/// 默认安装位置（欢迎屏「安装位置」一行显示它；用户改了就走
/// `start_bootstrap` 的 `install_root` 参数）。
#[tauri::command]
pub fn get_default_install_root() -> String {
    default_install_root().to_string_lossy().into_owned()
}
