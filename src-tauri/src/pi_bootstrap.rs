//! 首次启动的连接选择 = hermes 的 **first-run setup gate**（宿主对偶）。
//!
//! hermes 事实（`apps/desktop/electron/main.ts` 的
//! `promptFirstRunSetupChoice` / `hideFirstRunSetupChoice` /
//! `createFirstRunSetupGate`）：
//!
//! - 桌面端启动时若后端还是 `kind === 'bootstrap-needed'`（本机没装
//!   hermes-agent），**主进程先不继续**，推一条
//!   `{type:'setup-choice', active:true, platform, activeRoot, local, bundled}`
//!   给渲染层；安装浮层的 setup-choice 屏显示两张卡：
//!   「连接到现有 Mirach」→ `FirstRunRemoteSetup`（`remote-setup/first-run.tsx`）与
//!   「使用本机（install / use / bundled）」→ `continueBootstrapLocal()`。
//! - 选本机 = 放行本地 bootstrap；选远程 = `applyConnectionConfig` 落连接后
//!   `abandonForRemoteApply` 放行。两条路都会 `hideFirstRunSetupChoice()` ——
//!   推一条 `{type:'setup-choice', active:false}`，浮层消失。
//!
//! 宿主对偶（2026-11-29）：
//!
//! - 宿主没有"本机没装引擎"这个状态（引擎是随包的 Rust，`local:'bundled'`），
//!   所以**闸门条件 = 还没有记录过启动选择**：`<agent_dir>/bootstrap.json`
//!   不存在且本机数据目录是全新的（没有既有会话/设置）。
//! - 选择落的标记就是上面那个文件 `{choice, completedAt, ...}`。**已经在用的
//!   机器（有会话或 settings.json）一次性补写为 `choice:"local"` 并标注
//!   `legacy:true`** —— 否则升级后每个老用户都会突然撞上首次启动屏。
//! - 「选本机」= 真的做一次准备（`pi_profiles::ensure_profile_dirs(None)`：
//!   建 home + 种随包技能/扩展，幂等），再写标记、推 `active:false`。
//! - 「选远程」= 前端 `applyConnectionConfig` 已把连接写进注册表并设为主；
//!   这里的 [`pi_bootstrap_mark_remote`] 只负责记标记 + 推 `active:false`。
//! - 设置页「启动与连接」按钮 = [`pi_bootstrap_reset`]：删标记并推
//!   `active:true`（事件是 `app.emit`，所有窗口都收得到，主窗浮层据此打开）。
//!
//! 数据目录跟随 `pi_paths::agent_dir()`（设置页「数据目录」改过的路径同样生效）。

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

/// `bootstrap.json`（数据目录根）。
pub const BOOTSTRAP_FILE: &str = "bootstrap.json";
/// 推给前端的 bootstrap 事件通道（载荷 = hermes `DesktopBootstrapEvent` 同形）。
pub const BOOTSTRAP_EVENT: &str = "mirach:bootstrap-event";
/// 记录里的"等用户选"哨兵：设置页重置首启屏时写入（不是已选值）。
const CHOICE_PENDING: &str = "none";

/// 记录下来的启动选择。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapRecord {
    /// `"local"` | `"remote"`（写下去就是词面值，读回来不强校验）。
    pub choice: String,
    /// Unix ms。
    pub completed_at: u64,
    /// 升级兼容补写的标记（老用户没经过首次启动屏）。
    #[serde(default)]
    pub legacy: bool,
}

/// hermes `DesktopBootstrapSetupChoice` 同形。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupChoice {
    pub platform: String,
    pub active_root: String,
    /// 本机卡代表什么：`none` = 需要安装；`installed` / `bundled` = 已有可用本机。
    pub local: String,
    pub bundled: bool,
}

/// hermes `DesktopBootstrapState` 同形（浮层只读这几个字段；stages/log 走事件）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapState {
    pub active: bool,
    pub manifest: Option<serde_json::Value>,
    pub stages: serde_json::Map<String, serde_json::Value>,
    pub error: Option<String>,
    pub log: Vec<serde_json::Value>,
    pub started_at: Option<u64>,
    pub completed_at: Option<u64>,
    pub setup_choice: Option<SetupChoice>,
    pub unsupported_platform: Option<serde_json::Value>,
    pub bundled: bool,
}

impl BootstrapState {
    fn idle() -> Self {
        Self {
            active: false,
            manifest: None,
            stages: serde_json::Map::new(),
            error: None,
            log: Vec::new(),
            started_at: None,
            completed_at: None,
            setup_choice: None,
            unsupported_platform: None,
            bundled: true,
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// hermes 用 node 的 `process.platform`（`win32` / `darwin` / `linux`）；
/// Rust 的 `std::env::consts::OS` 在 Windows 上是 `windows`，这里对齐 hermes 词面。
fn platform_label() -> String {
    match std::env::consts::OS {
        "windows" => "win32".to_string(),
        other => other.to_string(),
    }
}

fn record_path() -> Result<PathBuf, String> {
    Ok(crate::pi_paths::agent_dir()?.join(BOOTSTRAP_FILE))
}

fn read_record() -> Result<Option<BootstrapRecord>, String> {
    let path = record_path()?;
    match std::fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str::<BootstrapRecord>(&text)
            .map(Some)
            .map_err(|e| format!("启动选择记录损坏（{}）: {e}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("读取启动选择记录失败 {}: {e}", path.display())),
    }
}

fn write_record(choice: &str, legacy: bool) -> Result<(), String> {
    let path = record_path()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("数据目录创建失败 {}: {e}", parent.display()))?;
    }
    let record = BootstrapRecord {
        choice: choice.to_string(),
        completed_at: now_ms(),
        legacy,
    };
    let text = serde_json::to_string_pretty(&record)
        .map_err(|e| format!("启动选择序列化失败: {e}"))?;
    std::fs::write(&path, text).map_err(|e| format!("写入启动选择失败 {}: {e}", path.display()))
}

/// 本机数据目录是否"已经用过"（升级兼容判据）。
///
/// 用既有产物而不是另立标记：引擎/设置页写过 `settings.json`，或会话目录里
/// 已经有会话文件 —— 两者任一成立就说明这台机器早就跑过宿主。
fn home_looks_used(home: &std::path::Path) -> bool {
    if home.join("settings.json").is_file() {
        return true;
    }
    let sessions = home.join("sessions");
    match std::fs::read_dir(&sessions) {
        Ok(entries) => entries.flatten().next().is_some(),
        Err(_) => false,
    }
}

/// 记录是否已经"落定"（用户真选过）。`none` = 等选择的哨兵，不算落定。
fn is_settled(record: &BootstrapRecord) -> bool {
    record.choice != CHOICE_PENDING
}

fn setup_choice(home: &std::path::Path) -> SetupChoice {    SetupChoice {
        platform: platform_label(),
        active_root: home.display().to_string(),
        // 引擎随包（`pi_bundled`），不是"需要下载安装"的形态。
        local: "bundled".to_string(),
        bundled: true,
    }
}

fn emit(app: &tauri::AppHandle, payload: serde_json::Value) {
    use tauri::Emitter;
    if let Err(e) = app.emit(BOOTSTRAP_EVENT, payload) {
        // 规矩 12：推不出去不能静默——事件是浮层的唯一驱动面。
        eprintln!("[bootstrap] 事件推送失败: {e}");
    }
}

/// 首屏快照。浮层挂载时先调它，之后靠 `mirach:bootstrap-event` 增量。
///
/// 三种落点：
/// - 记录是 `local` / `remote` → 已选过，什么都不显示；
/// - 记录是 `none`（用户点了「启动与连接」重置，等选择）→ 显示选择屏；
/// - 没有记录 → 老机器补写 legacy，新机器显示选择屏。
///
/// 记录损坏：把错误放进 `error` 字段（浮层有失败屏，用户看得见），
/// **不**当成"没有记录"去覆盖那份坏文件。
#[tauri::command]
pub fn pi_bootstrap_state() -> Result<BootstrapState, String> {
    let home = crate::pi_paths::agent_dir()?;

    let mut state = BootstrapState::idle();
    match read_record() {
        Err(e) => {
            eprintln!("[bootstrap] {e}");
            state.error = Some(e);
            Ok(state)
        }
        Ok(Some(record)) if is_settled(&record) => Ok(state),
        Ok(Some(_)) => {
            // 显式重置过：不跑 legacy 判定（否则老机器上又立刻被补写成 local）。
            state.setup_choice = Some(setup_choice(&home));
            Ok(state)
        }
        Ok(None) => {
            if home_looks_used(&home) {
                // 升级兼容：老用户一次性补写"已选本机"，不再打扰。
                write_record("local", true)?;
                eprintln!(
                    "[bootstrap] 本机数据目录 {} 已有既有数据 —— 补写启动选择为 local（legacy）",
                    home.display()
                );
                return Ok(state);
            }
            state.setup_choice = Some(setup_choice(&home));
            Ok(state)
        }
    }
}

/// 「使用本机」：真准备一次数据目录（幂等）+ 记标记 + 关浮层。
#[tauri::command]
pub fn pi_bootstrap_continue_local(app: tauri::AppHandle) -> Result<(), String> {
    // 真正的工作面：建本体 home + 种随包技能/扩展（`pi_bundled::seed_home`）。
    crate::pi_profiles::ensure_profile_dirs(None)?;
    write_record("local", false)?;
    emit(&app, serde_json::json!({ "type": "setup-choice", "active": false }));
    Ok(())
}

/// 「连接到现有 Mirach」成功落表后调用：只记标记 + 关浮层。
///
/// 连接本体由前端 `applyConnectionConfig`（`pi_connections_save` +
/// `set_primary`）负责，这里不重复写注册表。
///
/// **幂等**：已经有真实选择（`local` / `remote`）时什么都不做 —— 否则在
/// 设置页新增第二条远端连接会把已选的启动方式改掉。`none`（重置后等选择）
/// 允许落成 `remote`。前端桥正是靠这个语义把 `applyConnectionConfig`
/// 包一层后无条件调它。
#[tauri::command]
pub fn pi_bootstrap_mark_remote(app: tauri::AppHandle) -> Result<bool, String> {
    if let Some(record) = read_record()? {
        if is_settled(&record) {
            return Ok(false);
        }
    }
    write_record("remote", false)?;
    emit(&app, serde_json::json!({ "type": "setup-choice", "active": false }));
    Ok(true)
}

/// 用户关掉浮层但没做选择：本次会话收起来，**不写标记**（下次启动还会问）。
#[tauri::command]
pub fn pi_bootstrap_cancel(app: tauri::AppHandle) -> Result<bool, String> {
    emit(&app, serde_json::json!({ "type": "setup-choice", "active": false }));
    Ok(true)
}

/// 重新打开首启屏（设置页「启动与连接」）：把记录改成 `none`（等选择）+
/// 推 `active:true`。
///
/// **不能直接删记录**：删了以后 `pi_bootstrap_state` 的老机器判定
/// （`home_looks_used`）会立刻把它补写成 `local`，用户刚点的重置就被吞掉
/// （2026-11-29 实机踩到：重置返回 ok，下次快照又是"已选本机"）。
/// `none` 是显式哨兵，状态机据此跳过 legacy 补写、继续显示选择屏。
///
/// 事件走 `app.emit`（全窗口广播），所以从设置窗点按钮也能让主窗浮层打开。
#[tauri::command]
pub fn pi_bootstrap_reset(app: tauri::AppHandle) -> Result<(), String> {
    write_record(CHOICE_PENDING, false)?;
    let home = crate::pi_paths::agent_dir()?;
    let choice = setup_choice(&home);
    emit(
        &app,
        serde_json::json!({
            "type": "setup-choice",
            "active": true,
            "platform": choice.platform,
            "activeRoot": choice.active_root,
            "local": choice.local,
            "bundled": choice.bundled
        }),
    );
    Ok(())
}

/// 调试日志目录（浮层的「日志」入口）。目录不存在就建出来再打开。
#[tauri::command]
pub fn pi_bootstrap_reveal_logs() -> Result<(), String> {
    let dir = crate::pi_paths::agent_dir()?.join("logs");
    std::fs::create_dir_all(&dir).map_err(|e| format!("日志目录创建失败 {}: {e}", dir.display()))?;
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("打开日志目录失败 {}: {e}", dir.display()))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err(format!("当前平台不支持在文件管理器中打开：{}", dir.display()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn platform_matches_node_vocabulary() {
        let p = platform_label();
        #[cfg(windows)]
        assert_eq!(p, "win32");
        assert!(!p.is_empty());
    }

    #[test]
    fn record_round_trip_shape_is_camel_case() {
        let record = BootstrapRecord {
            choice: "local".into(),
            completed_at: 42,
            legacy: true,
        };
        let json = serde_json::to_value(&record).expect("serialize");
        assert_eq!(json["choice"], "local");
        assert_eq!(json["completedAt"], 42);
        assert_eq!(json["legacy"], true);
        // 旧文件（没有 legacy 字段）也要能读回来。
        let parsed: BootstrapRecord =
            serde_json::from_str(r#"{"choice":"remote","completedAt":7}"#).expect("parse");
        assert_eq!(parsed.choice, "remote");
        assert!(!parsed.legacy);
    }

    #[test]
    fn idle_state_serializes_with_camel_case_and_no_choice() {
        let state = BootstrapState::idle();
        let json = serde_json::to_value(&state).expect("serialize");
        assert_eq!(json["active"], false);
        assert_eq!(json["setupChoice"], serde_json::Value::Null);
        assert_eq!(json["unsupportedPlatform"], serde_json::Value::Null);
        assert_eq!(json["stages"], serde_json::json!({}));
        assert_eq!(json["bundled"], true);
    }

    #[test]
    fn setup_choice_reports_bundled_local_card() {
        let choice = setup_choice(std::path::Path::new("C:\\agent"));
        let json = serde_json::to_value(&choice).expect("serialize");
        assert_eq!(json["local"], "bundled");
        assert_eq!(json["bundled"], true);
        assert_eq!(json["activeRoot"], "C:\\agent");
    }

    #[test]
    fn pending_sentinel_is_not_a_settled_choice() {
        let pending = BootstrapRecord {
            choice: CHOICE_PENDING.into(),
            completed_at: 1,
            legacy: false,
        };
        assert!(!is_settled(&pending), "none = 等选择，不能被当成已选");
        for choice in ["local", "remote"] {
            let settled = BootstrapRecord {
                choice: choice.into(),
                completed_at: 1,
                legacy: false,
            };
            assert!(is_settled(&settled));
        }
    }

    #[test]
    fn home_looks_used_detects_settings_and_sessions() {
        let dir = std::env::temp_dir().join(format!("mirach-bootstrap-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("mkdir");
        assert!(!home_looks_used(&dir));

        std::fs::write(dir.join("settings.json"), "{}").expect("write settings");
        assert!(home_looks_used(&dir));

        std::fs::remove_file(dir.join("settings.json")).expect("rm settings");
        std::fs::create_dir_all(dir.join("sessions")).expect("mkdir sessions");
        assert!(!home_looks_used(&dir), "空 sessions 目录不算用过");
        std::fs::write(dir.join("sessions").join("s1.jsonl"), "{}\n").expect("write session");
        assert!(home_looks_used(&dir));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
