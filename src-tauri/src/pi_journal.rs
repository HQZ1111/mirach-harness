//! 群聊发送日志（`window.hermesDesktop.preparedSubmissions` 的宿主对偶）。
//!
//! 上游把这份 journal 放在 Electron **主进程**（`electron/…prepared-submissions`），
//! 理由写在 bots 插件里：多个窗口要「先读后写」地比较替换同一条记录，渲染进程
//! 的锁排不了不同窗口的序（`canonical-group-send.ts` 注释）。宿主是单进程多窗
//! 口——Rust 侧一把进程级 Mutex + 临时文件 rename 就能给出真正的原子性，
//! 语义与上游一致：
//!
//! - `read` 返回整份 journal（缺失 = `{}`，空日志是事实不是错误）；
//! - `update(key, entry|null)` 读-改-写（entry=null 删键）；
//! - `cas(key, expected, entry|null)` 仅当当前值 `== expected`（null = 无此键）
//!   才替换，返回 `{applied, current}`（current = 操作后的值）。
//!
//! 文件落 `%APPDATA%\com.mirach.harness\prepared-submissions.json`（与
//! `data-dir.json`/`app-prefs.json` 同根；这是宿主 UI 状态，不归 agent home）。

use std::path::PathBuf;
use std::sync::Mutex;

use serde_json::{Map, Value};

/// 与 `data_dir.rs` / app-prefs 同根的应用配置目录。
const APP_DIR_NAME: &str = "com.mirach.harness";
const JOURNAL_FILE: &str = "prepared-submissions.json";

/// 进程级串行化：宿主所有窗口共用同一个 Rust 进程，这把锁就是上游 Electron
/// main 的单线程队列。持锁期间完成「读文件 → 比较 → 写文件」。
static JOURNAL_LOCK: Mutex<()> = Mutex::new(());

fn journal_path() -> Result<PathBuf, String> {
    let appdata = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("LOCALAPPDATA").map(PathBuf::from))
        .ok_or("无法定位 %APPDATA%（用户 Roaming 目录）")?;
    Ok(appdata.join(APP_DIR_NAME).join(JOURNAL_FILE))
}

/// 读整份 journal 为对象。文件缺失 = 空对象（首次使用）；损坏 = Err（规矩 12：
/// 不把坏文件当空日志——那会让已准备好的发送记录静默丢失、重复发送）。
fn read_map(path: &PathBuf) -> Result<Map<String, Value>, String> {
    match std::fs::read_to_string(path) {
        Ok(raw) if raw.trim().is_empty() => Ok(Map::new()),
        Ok(raw) => match serde_json::from_str::<Value>(&raw) {
            Ok(Value::Object(map)) => Ok(map),
            Ok(other) => Err(format!(
                "发送日志格式非法（{}）：顶层应为对象，实际 {}",
                path.display(),
                match other {
                    Value::Null => "null",
                    Value::Bool(_) => "bool",
                    Value::Number(_) => "number",
                    Value::String(_) => "string",
                    Value::Array(_) => "array",
                    Value::Object(_) => unreachable!(),
                }
            )),
            Err(e) => Err(format!(
                "发送日志解析失败 {}: {e}；请修复或删除该文件",
                path.display()
            )),
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Map::new()),
        Err(e) => Err(format!("发送日志读取失败 {}: {e}", path.display())),
    }
}

/// 原子替换整份 journal（临时文件 + rename；复用 pi_settings 的写盘纪律，
/// 但此处内容本身就是 JSON 对象，直接序列化）。
fn write_map(path: &PathBuf, map: &Map<String, Value>) -> Result<(), String> {
    let parent = path.parent().unwrap_or_else(|| std::path::Path::new("."));
    std::fs::create_dir_all(parent)
        .map_err(|e| format!("发送日志目录创建失败 {}: {e}", parent.display()))?;
    let mut contents =
        serde_json::to_string_pretty(map).map_err(|e| format!("发送日志序列化失败: {e}"))?;
    contents.push('\n');
    let tmp = parent.join(format!("{JOURNAL_FILE}.tmp-{}", std::process::id()));
    std::fs::write(&tmp, contents.as_bytes())
        .map_err(|e| format!("发送日志写入失败 {}: {e}", tmp.display()))?;
    std::fs::rename(&tmp, path)
        .map_err(|e| format!("发送日志替换失败 {}: {e}", path.display()))
        .inspect_err(|_| {
            let _ = std::fs::remove_file(&tmp);
        })
}

/// 文本值 → JSON Value（入口在 wire 上是字符串：上游 `read`/`update`/`cas` 传的
/// 都是 JSON.stringify 后的记录）。
fn parse_entry(entry: &str, what: &str) -> Result<Value, String> {
    serde_json::from_str(entry).map_err(|e| format!("发送日志记录解析失败（{what}）: {e}"))
}

#[tauri::command(async)]
pub fn pi_prepared_submissions_read() -> Result<String, String> {
    let _guard = JOURNAL_LOCK.lock().map_err(|_| "发送日志锁中毒".to_string())?;
    let path = journal_path()?;
    let map = read_map(&path)?;
    let mut text =
        serde_json::to_string(&Value::Object(map)).map_err(|e| format!("发送日志序列化失败: {e}"))?;
    text.push('\n');
    Ok(text)
}

#[tauri::command(rename_all = "camelCase", async)]
pub fn pi_prepared_submissions_update(key: String, entry: Option<String>) -> Result<(), String> {
    let _guard = JOURNAL_LOCK.lock().map_err(|_| "发送日志锁中毒".to_string())?;
    let path = journal_path()?;
    let mut map = read_map(&path)?;
    match entry {
        Some(raw) => {
            map.insert(key, parse_entry(&raw, "update")?);
        }
        None => {
            map.remove(&key);
        }
    }
    write_map(&path, &map)
}

/// 仅当 `key` 当前值恰为 `expected`（null = 无此键）时替换为 `entry`（null = 删键）。
/// `current` = 操作后的实际值（JSON 文本，null = 键不存在）。
#[tauri::command(rename_all = "camelCase", async)]
pub fn pi_prepared_submissions_cas(
    key: String,
    expected: Option<String>,
    entry: Option<String>,
) -> Result<Value, String> {
    let _guard = JOURNAL_LOCK.lock().map_err(|_| "发送日志锁中毒".to_string())?;
    let path = journal_path()?;
    let mut map = read_map(&path)?;
    let expected_value = match &expected {
        Some(raw) => Some(parse_entry(raw, "cas.expected")?),
        None => None,
    };
    let current = map.get(&key).cloned();
    let matches = match (&current, &expected_value) {
        (None, None) => true,
        (Some(cur), Some(exp)) => cur == exp,
        _ => false,
    };
    if matches {
        match entry {
            Some(raw) => {
                map.insert(key.clone(), parse_entry(&raw, "cas.entry")?);
            }
            None => {
                map.remove(&key);
            }
        }
        write_map(&path, &map)?;
    }
    let current_after = map.get(&key).cloned();
    Ok(serde_json::json!({
        "applied": matches,
        "current": current_after.map(|v| serde_json::to_string(&v)).transpose().map_err(|e| format!("发送日志序列化失败: {e}"))?,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 每个测试用独立的 journal 路径（写盘 + 读回），不依赖 %APPDATA%。
    fn temp_journal(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mirach-journal-test-{tag}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir.join(JOURNAL_FILE)
    }

    fn cas_at(path: &PathBuf, key: &str, expected: Option<&str>, entry: Option<&str>) -> Value {
        let _guard = JOURNAL_LOCK.lock().unwrap();
        let mut map = read_map(path).unwrap();
        let expected_value = expected.map(|e| parse_entry(e, "t").unwrap());
        let current = map.get(key).cloned();
        let matches = match (&current, &expected_value) {
            (None, None) => true,
            (Some(cur), Some(exp)) => cur == exp,
            _ => false,
        };
        if matches {
            match entry {
                Some(raw) => {
                    map.insert(key.to_string(), parse_entry(raw, "t").unwrap());
                }
                None => {
                    map.remove(key);
                }
            }
            write_map(path, &map).unwrap();
        }
        serde_json::json!({
            "applied": matches,
            "current": map.get(key).map(|v| serde_json::to_string(v).unwrap()),
        })
    }

    #[test]
    fn cas_applies_only_on_exact_match_and_reports_current() {
        let path = temp_journal("cas");
        let _ = std::fs::remove_file(&path);
        // 无此键 + expected null → 应用
        let out = cas_at(&path, "k1", None, Some(r#"{"a":1}"#));
        assert_eq!(out["applied"], true);
        assert_eq!(out["current"], r#"{"a":1}"#);
        // 期望不匹配 → 不应用，current 仍是现值
        let out = cas_at(&path, "k1", Some(r#"{"a":2}"#), Some(r#"{"a":3}"#));
        assert_eq!(out["applied"], false);
        assert_eq!(out["current"], r#"{"a":1}"#);
        // 恰好匹配 → 应用
        let out = cas_at(&path, "k1", Some(r#"{"a":1}"#), None);
        assert_eq!(out["applied"], true);
        assert_eq!(out["current"], Value::Null);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn corrupt_journal_is_an_error_not_an_empty_log() {
        let path = temp_journal("corrupt");
        std::fs::write(&path, b"not json").unwrap();
        let err = read_map(&path).unwrap_err();
        assert!(err.contains("解析失败"), "{err}");
        let _ = std::fs::remove_file(&path);
    }
}
