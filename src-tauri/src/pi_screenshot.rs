//! 截图（2026-12-11 用户："D:\sniplite-main 这个能做成插件，像微信的截图
//! 工具吗"）。
//!
//! 使用随包 sniplite（MIT，portable x64，`bundled/sniplite/`）的 `capture`
//! CLI：`capture --wait --json --once --clip --out <临时目录>` 会弹出框选
//! 覆盖层，确认后返回 `{ok,file,...}`（退出码 6 = Esc 取消），图片同时进
//! 剪贴板。宿主负责：
//!   · 全局热键 Alt+A（Win32 RegisterHotKey，独立消息线程）→ 通知前端；
//!   · 首次使用时把 portable exe 复制到可写的 `app_local_data_dir/sniplite`
//!     （资源目录在 Program Files 下，portable 版会往 exe 旁写配置）；
//!   · 串行化（截图进行中再按热键报"进行中"），完成后把主窗拉回前台；
//!   · 读回 PNG 返回 data URL，前端把它当普通附件塞进输入框。
//!
//! 前端接线见 `src/components/assistant-ui/screenshot-bridge.tsx`。

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant, SystemTime};

use base64::Engine as _;
use serde::Serialize;
use tauri::{Emitter, Manager};

use crate::win_proc::HideConsole;

const HOTKEY_EVENT: &str = "mirach:screenshot-hotkey";
const HOTKEY_ERROR_EVENT: &str = "mirach:screenshot-hotkey-error";
const CAPTURE_TIMEOUT: Duration = Duration::from_secs(180);

static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotResult {
    pub cancelled: bool,
    pub path: Option<String>,
    pub data_url: Option<String>,
}

/// 随包/开发树里的 sniplite.exe。
fn source_exe(app: &tauri::AppHandle) -> Option<PathBuf> {
    if let Ok(dir) = app.path().resource_dir() {
        let p = dir.join("bundled").join("sniplite").join("sniplite.exe");
        if p.is_file() {
            return Some(p);
        }
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("bundled")
        .join("sniplite")
        .join("sniplite.exe");
    dev.is_file().then_some(dev)
}

/// portable 版把配置写在 exe 旁：复制到用户数据目录再由那里启动。
fn ensured_exe(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let source =
        source_exe(app).ok_or_else(|| "随包 sniplite.exe 不存在（旧安装包？）".to_string())?;
    let target_dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("截图目录不可用：{e}"))?
        .join("sniplite");
    std::fs::create_dir_all(&target_dir).map_err(|e| format!("创建截图目录：{e}"))?;
    let target = target_dir.join("sniplite.exe");
    let source_len = std::fs::metadata(&source).map(|m| m.len()).unwrap_or(0);
    let target_len = std::fs::metadata(&target)
        .map(|m| m.len())
        .unwrap_or(u64::MAX);
    if source_len != target_len {
        std::fs::copy(&source, &target).map_err(|e| format!("复制 sniplite：{e}"))?;
    }
    Ok(target)
}

fn captures_dir() -> Result<PathBuf, String> {
    let dir = std::env::temp_dir().join("mirach-captures");
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建截图画廊：{e}"))?;
    // 只留三天，避免临时目录无限增长。
    let cutoff = SystemTime::now() - Duration::from_secs(3 * 24 * 60 * 60);
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.modified().map(|m| m < cutoff).unwrap_or(false) {
                    let _ = std::fs::remove_file(entry.path());
                }
            }
        }
    }
    Ok(dir)
}

fn focus_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_focus();
    }
}

/// 前端/热键共用入口：弹框选，返回取消或 PNG（路径 + data URL）。
#[tauri::command]
pub async fn pi_screenshot_capture(app: tauri::AppHandle) -> Result<ScreenshotResult, String> {
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("截图进行中".into());
    }
    let result = tauri::async_runtime::spawn_blocking(move || capture_blocking(&app))
        .await
        .map_err(|e| format!("截图线程：{e}"));
    BUSY.store(false, Ordering::SeqCst);
    result?
}

fn capture_blocking(app: &tauri::AppHandle) -> Result<ScreenshotResult, String> {
    let exe = ensured_exe(app)?;
    let out = captures_dir()?;
    let cwd = exe.parent().unwrap_or(Path::new("."));
    // 尾分隔符 = 目录（否则 sniplite 会把目录名当文件名写成无扩展名图片）。
    let out_arg = format!("{}\\", out.display());
    let mut child = Command::new(&exe)
        .args([
            "capture", "--wait", "--json", "--once", "--clip", "--out", &out_arg,
        ])
        .current_dir(cwd)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .hide_console()
        .spawn()
        .map_err(|e| format!("启动 sniplite：{e}"))?;
    let deadline = Instant::now() + CAPTURE_TIMEOUT;
    let status = loop {
        match child
            .try_wait()
            .map_err(|e| format!("等待 sniplite：{e}"))?
        {
            Some(status) => break status,
            None if Instant::now() >= deadline => {
                let _ = child.kill();
                break child.wait().map_err(|e| format!("终止 sniplite：{e}"))?;
            }
            None => std::thread::sleep(Duration::from_millis(50)),
        }
    };
    focus_main(app);
    if status.code() == Some(6) {
        return Ok(ScreenshotResult {
            cancelled: true,
            path: None,
            data_url: None,
        });
    }
    let mut stdout = String::new();
    if let Some(mut pipe) = child.stdout.take() {
        let _ = pipe.read_to_string(&mut stdout);
    }
    if !status.success() {
        let mut stderr = String::new();
        if let Some(mut pipe) = child.stderr.take() {
            let _ = pipe.read_to_string(&mut stderr);
        }
        let text = stderr.trim();
        return Err(if text.is_empty() {
            format!("sniplite 退出码 {}", status.code().unwrap_or(-1))
        } else {
            text.to_string()
        });
    }
    let line = stdout
        .lines()
        .rev()
        .find(|line| !line.trim().is_empty())
        .ok_or_else(|| "sniplite 没有返回结果".to_string())?;
    let json: serde_json::Value =
        serde_json::from_str(line.trim()).map_err(|e| format!("截图结果解析：{e}"))?;
    if json.get("ok").and_then(|v| v.as_bool()) != Some(true) {
        return Err("截图未保存".into());
    }
    let path = json
        .get("file")
        .and_then(|v| v.as_str())
        .filter(|p| !p.is_empty())
        .ok_or_else(|| "截图结果没有文件路径".to_string())?
        .to_string();
    let bytes = std::fs::read(&path).map_err(|e| format!("读取截图：{e}"))?;
    let data_url = format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    );
    Ok(ScreenshotResult {
        cancelled: false,
        path: Some(path),
        data_url: Some(data_url),
    })
}

/// 热键可用性（前端用来决定是否显示入口）。
#[tauri::command]
pub fn pi_screenshot_available(app: tauri::AppHandle) -> bool {
    source_exe(&app).is_some()
}

/// 热键线程 id（插件停用时 PostThreadMessage(WM_QUIT) 退出该线程）。
static HOTKEY_THREAD: std::sync::Mutex<Option<u32>> = std::sync::Mutex::new(None);

#[cfg(windows)]
fn hotkey_loop(app: tauri::AppHandle) {
    use windows_sys::Win32::System::Threading::GetCurrentThreadId;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_NOREPEAT, VK_A,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, WM_HOTKEY};

    const ID: i32 = 0x4D53; // 'MS'
    unsafe {
        if RegisterHotKey(
            std::ptr::null_mut(),
            ID,
            MOD_ALT | MOD_NOREPEAT,
            VK_A as u32,
        ) == 0
        {
            let _ = app.emit_to("main", HOTKEY_ERROR_EVENT, "Alt+A 已被其它程序占用");
            *HOTKEY_THREAD.lock().unwrap() = None;
            return;
        }
        let tid = GetCurrentThreadId();
        *HOTKEY_THREAD.lock().unwrap() = Some(tid);
        let mut msg: MSG = std::mem::zeroed();
        loop {
            let ret = GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0);
            if ret <= 0 {
                break;
            }
            if msg.message == WM_HOTKEY && msg.wParam == ID as usize {
                let _ = app.emit_to("main", HOTKEY_EVENT, ());
            }
        }
        UnregisterHotKey(std::ptr::null_mut(), ID);
        if *HOTKEY_THREAD.lock().unwrap() == Some(tid) {
            *HOTKEY_THREAD.lock().unwrap() = None;
        }
    }
}

/// 插件启用时注册 Alt+A（幂等）。返回 false = 上一个线程还在退场或非 Windows。
#[tauri::command]
pub fn pi_screenshot_hotkey_start(app: tauri::AppHandle) -> Result<bool, String> {
    #[cfg(windows)]
    {
        for _ in 0..50 {
            if HOTKEY_THREAD.lock().map_err(|_| "热键锁中毒")?.is_none() {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        if HOTKEY_THREAD.lock().map_err(|_| "热键锁中毒")?.is_some() {
            return Ok(false);
        }
        std::thread::spawn(move || hotkey_loop(app));
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        Ok(false)
    }
}

#[tauri::command]
pub fn pi_screenshot_hotkey_stop() {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::{PostThreadMessageW, WM_QUIT};
        let tid = HOTKEY_THREAD.lock().ok().and_then(|mut slot| slot.take());
        if let Some(tid) = tid {
            unsafe {
                PostThreadMessageW(tid, WM_QUIT, 0, 0);
            }
        }
    }
}
// ── 磁盘插件模板（bundled/plugins/screenshot/plugin.js）─────────────────────
// 截图本体不是"随应用永远存在"的内置插件：它是可安装/可卸载的桌面插件，
// 其他客户端拿到 plugin.js 放进 desktop-plugins 也能用。这里只负责把随包
// 模板复制进插件目录（安装面）；卸载走通用的 plugin_runtime_uninstall。

fn bundled_plugin(app: &tauri::AppHandle, id: &str) -> Option<PathBuf> {
    if let Ok(dir) = app.path().resource_dir() {
        let p = dir
            .join("bundled")
            .join("plugins")
            .join(id)
            .join("plugin.js");
        if p.is_file() {
            return Some(p);
        }
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("src")
        .join("hermes-mirror")
        .join("plugins")
        .join(id)
        .join("plugin.js");
    dev.is_file().then_some(dev)
}

#[tauri::command]
pub fn pi_screenshot_plugin_installed(app: tauri::AppHandle) -> Result<bool, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("插件目录不可用：{e}"))?
        .join("desktop-plugins")
        .join("screenshot");
    Ok(dir.join("plugin.js").is_file())
}

/// 安装（覆盖）截图插件模板；前端随后 `discoverRuntimePlugins()` 热加载。
#[tauri::command]
pub fn pi_screenshot_plugin_install(app: tauri::AppHandle) -> Result<String, String> {
    let source = bundled_plugin(&app, "screenshot").ok_or_else(|| "随包截图插件模板不存在".to_string())?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("插件目录不可用：{e}"))?
        .join("desktop-plugins")
        .join("screenshot");
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建插件目录：{e}"))?;
    let target = dir.join("plugin.js");
    std::fs::copy(&source, &target).map_err(|e| format!("写入插件：{e}"))?;
    Ok(target.to_string_lossy().to_string())
}

/// 首次启动随包安装一次：之后用户删掉插件目录就是卸载，重启不再塞回来。
/// 重装 = 插件页「安装」按钮或把 plugin.js 放回插件目录。
pub fn seed_plugin(app: &tauri::AppHandle) {
    let Ok(base) = app.path().app_data_dir() else {
        return;
    };
    let Ok(root) = crate::plugin_runtime::root_dir(app) else {
        return;
    };
    for (id, marker_name) in [
        ("screenshot", ".screenshot-plugin-seeded"),
        ("hermes-bots", ".hermes-bots-plugin-seeded"),
    ] {
        let marker = base.join(marker_name);
        let dir = root.join(id);
        if dir.join("plugin.js").is_file() || marker.is_file() {
            // 目录已在（升级前装过/用户自己放回的）也记标记，删除后重启不复活。
            let _ = std::fs::write(&marker, b"1");
            continue;
        }
        match bundled_plugin(app, id) {
            Some(source) => {
                if let Err(e) = std::fs::create_dir_all(&dir)
                    .and_then(|_| std::fs::copy(&source, dir.join("plugin.js")))
                {
                    eprintln!("[screenshot] 随包插件 {id} 首次安装失败：{e}");
                    continue;
                }
                let _ = std::fs::write(&marker, b"1");
            }
            None => eprintln!("[screenshot] 随包插件 {id} 模板不存在，跳过安装"),
        }
    }
}
