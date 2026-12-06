//! 会话库（session DB）——把会话记录镜像进嵌入式数据库。
//!
//! 背景与边界（2026-12-06）：
//! - 引擎的权威存储仍是 JSONL（`JsonlSessionRepo`）；本模块通过会话上的
//!   **mirror writer**（引擎本地补丁 `Session::set_mirror_writer`）把每一次
//!   entry/record 提交**同时**写进这里，JSONL 继续写给引擎/pi CLI/TUI 用。
//! - 后端 = 引擎 `rpi-durable` 的 journal 契约（`DurableBackend`）：纯 Rust 的
//!   redb（默认）或 libSQL（Turso 引擎，本地文件）。两者都是
//!   append-only + CAS，序列由后端分配，和引擎自己的 durable 存储同一套形状。
//! - 每个会话一个库文件：`<home>/db/sessions/<sessionId>.redb|sqlite`。会话删
//!   除/归档由宿主决定，这里不自动清理。
//! - 开关：环境变量 `MIRACH_SESSION_DB` = `redb` | `sqlite` | `off`（缺省关：
//!   库模式本身就是权威存储，镜像只重复写一份）。
//!   打开失败是错误（不静默退回 JSONL-only）。
//!
//! 读取（DB 作权威）之前先走通镜像：`Session::load_durable_entries/records`
//! 已能按帧还原条目/记录，宿主可据此做导出、索引与恢复校验。

use std::path::{Path, PathBuf};
use std::sync::Arc;

use redb::{Database, ReadableTable, TableDefinition};
use rpi_durable::storage::{BackendError, DurableBackend, JournalFrame, JournalMutation};
use rpi_harness::agent_harness::AgentHarness;
use rpi_harness::session::durable_adapter::{DurableSessionWriter, SharedDurableSessionWriter};

/// 帧表：sequence（后端分配）→ JournalFrame JSON。
const FRAMES: TableDefinition<'static, u64, &'static [u8]> = TableDefinition::new("journal_frames");

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionDbBackend {
    Redb,
    Sqlite,
}

impl SessionDbBackend {
    /// 环境开关：**缺省关**（库模式本身就是权威存储，镜像只会重复写一份）；
    /// 显式 `redb` / `sqlite` 打开，`off`/`none` 关闭。
    pub fn from_env() -> Result<Option<Self>, String> {
        match std::env::var("MIRACH_SESSION_DB").ok().as_deref() {
            None | Some("") | Some("off") | Some("none") => Ok(None),
            Some("redb") => Ok(Some(Self::Redb)),
            Some("sqlite") => Ok(Some(Self::Sqlite)),
            Some(other) => Err(format!(
                "MIRACH_SESSION_DB 只能是 redb | sqlite | off，收到 {other:?}"
            )),
        }
    }
}

/// redb 版 journal 后端。写入走单写事务：读当前头 → CAS 校验 → 分配序号 → 落帧。
pub struct RedbJournal {
    db: Arc<Database>,
}

impl RedbJournal {
    pub fn open(path: &Path) -> Result<Self, BackendError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| BackendError::Invalid(format!("创建会话库目录失败: {e}")))?;
        }
        let db = Database::create(path)
            .map_err(|e| BackendError::Invalid(format!("打开会话库失败 {}: {e}", path.display())))?;
        Ok(Self { db: Arc::new(db) })
    }

    fn last_sequence(table: &impl ReadableTable<u64, &'static [u8]>) -> Result<Option<u64>, BackendError> {
        Ok(table
            .iter()
            .map_err(|e| BackendError::Invalid(format!("扫会话库失败: {e}")))?
            .next_back()
            .transpose()
            .map_err(|e| BackendError::Invalid(format!("扫会话库失败: {e}")))?
            .map(|(k, _)| k.value()))
    }
}

impl DurableBackend for RedbJournal {
    fn load(&mut self) -> Result<Vec<JournalFrame>, BackendError> {
        let txn = self
            .db
            .begin_read()
            .map_err(|e| BackendError::Invalid(format!("读会话库事务失败: {e}")))?;
        let table = match txn.open_table(FRAMES) {
            Ok(table) => table,
            Err(redb::TableError::TableDoesNotExist(_)) => return Ok(Vec::new()),
            Err(e) => return Err(BackendError::Invalid(format!("打开会话帧表失败: {e}"))),
        };
        let mut frames: Vec<JournalFrame> = Vec::new();
        for row in table.iter().map_err(|e| BackendError::Invalid(format!("扫会话帧失败: {e}")))? {
            let (_, value) = row.map_err(|e| BackendError::Invalid(format!("读会话帧失败: {e}")))?;
            let frame: JournalFrame = serde_json::from_slice(value.value())
                .map_err(|e| BackendError::Invalid(format!("解码会话帧失败: {e}")))?;
            frame.validate()?;
            let expected = frames
                .last()
                .map_or(Some(1), |previous| previous.sequence.checked_add(1))
                .ok_or_else(|| BackendError::Invalid("会话序列溢出".into()))?;
            if frame.sequence != expected {
                return Err(BackendError::Invalid("会话序列不连续".into()));
            }
            frames.push(frame);
        }
        Ok(frames)
    }

    fn append(
        &mut self,
        mutation: JournalMutation,
        expected_sequence: Option<u64>,
    ) -> Result<JournalFrame, BackendError> {
        mutation.validate()?;
        let txn = self
            .db
            .begin_write()
            .map_err(|e| BackendError::Invalid(format!("写会话库事务失败: {e}")))?;
        let frame = {
            let mut table = txn
                .open_table(FRAMES)
                .map_err(|e| BackendError::Invalid(format!("打开会话帧表失败: {e}")))?;
            let current = Self::last_sequence(&table)?;
            if current != expected_sequence {
                return Err(BackendError::Conflict {
                    expected: expected_sequence,
                    actual: current,
                });
            }
            let frame = JournalFrame {
                sequence: current
                    .unwrap_or(0)
                    .checked_add(1)
                    .ok_or_else(|| BackendError::Invalid("会话序列溢出".into()))?,
                timestamp: mutation.timestamp,
                kind: mutation.kind,
                payload: mutation.payload,
            };
            frame.validate()?;
            let bytes = serde_json::to_vec(&frame)
                .map_err(|e| BackendError::Invalid(format!("编码会话帧失败: {e}")))?;
            table
                .insert(frame.sequence, bytes.as_slice())
                .map_err(|e| BackendError::Invalid(format!("写会话帧失败: {e}")))?;
            frame
        };
        txn.commit()
            .map_err(|e| BackendError::Invalid(format!("提交会话库事务失败: {e}")))?;
        Ok(frame)
    }

    fn head(&mut self) -> Result<Option<u64>, BackendError> {
        let txn = self
            .db
            .begin_read()
            .map_err(|e| BackendError::Invalid(format!("读会话库事务失败: {e}")))?;
        match txn.open_table(FRAMES) {
            Ok(table) => Self::last_sequence(&table),
            Err(redb::TableError::TableDoesNotExist(_)) => Ok(None),
            Err(e) => Err(BackendError::Invalid(format!("打开会话帧表失败: {e}"))),
        }
    }
}

/// 会话库文件路径（每会话一个库）。
pub fn session_db_path(home: &Path, backend: SessionDbBackend, session_id: &str) -> PathBuf {
    let extension = match backend {
        SessionDbBackend::Redb => "redb",
        SessionDbBackend::Sqlite => "sqlite",
    };
    home.join("db").join("sessions").join(format!("{session_id}.{extension}"))
}

/// 给刚建好的 harness 挂上镜像会话库；返回库文件路径（关闭时 None）。
pub(crate) fn attach_session_mirror(
    harness: &AgentHarness,
    home: &Path,
    session_id: &str,
) -> Result<Option<PathBuf>, String> {
    let Some(backend) = SessionDbBackend::from_env()? else {
        return Ok(None);
    };
    let path = session_db_path(home, backend, session_id);
    match backend {
        SessionDbBackend::Redb => {
            let journal = RedbJournal::open(&path).map_err(|e| format!("会话库打开失败(redb): {e}"))?;
            let writer = DurableSessionWriter::open_for_session(journal, session_id)
                .map_err(|e| format!("会话库写入器打开失败(redb): {e}"))?;
            harness
                .session()
                .set_mirror_writer(Some(SharedDurableSessionWriter::new(writer)));
        }
        SessionDbBackend::Sqlite => {
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).map_err(|e| format!("创建会话库目录失败: {e}"))?;
            }
            let journal = rpi_durable::storage::sqlite::SqliteBackend::open(&path)
                .map_err(|e| format!("会话库打开失败(sqlite): {e}"))?;
            let writer = DurableSessionWriter::open_for_session(journal, session_id)
                .map_err(|e| format!("会话库写入器打开失败(sqlite): {e}"))?;
            harness
                .session()
                .set_mirror_writer(Some(SharedDurableSessionWriter::new(writer)));
        }
    }
    Ok(Some(path))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mutation(kind: &str) -> JournalMutation {
        JournalMutation {
            timestamp: 1,
            kind: kind.into(),
            payload: serde_json::json!({"ok": true}),
        }
    }

    #[test]
    fn redb_journal_appends_with_cas_and_reloads_in_order() {
        let dir = std::env::temp_dir().join(format!("mirach-session-db-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("s.redb");
        let mut backend = RedbJournal::open(&path).unwrap();
        assert_eq!(backend.head().unwrap(), None);
        let first = backend.append(mutation("session.entry.x"), None).unwrap();
        assert_eq!(first.sequence, 1);
        let second = backend.append(mutation("session.entry.x"), Some(2)).unwrap_err();
        assert!(matches!(second, BackendError::Conflict { .. }));
        let second = backend.append(mutation("session.entry.x"), Some(1)).unwrap();
        assert_eq!(second.sequence, 2);
        let frames = backend.load().unwrap();
        assert_eq!(frames.iter().map(|f| f.sequence).collect::<Vec<_>>(), vec![1, 2]);
        // 重开后头号仍在（redb 单写者持锁，先放掉第一个实例）
        drop(backend);
        let mut reopened = RedbJournal::open(&path).unwrap();
        assert_eq!(reopened.head().unwrap(), Some(2));
        let _ = std::fs::remove_dir_all(&dir);
    }
}

// ── 会话存储模式（缺省 = 库；MIRACH_SESSION_STORE=jsonl 回退）──
// 引擎的 session::build 按同一开关把会话 IO 切到库；宿主这边的 repo /
// 快照 / 扫描也必须用同一份库，否则两边看不到彼此。**判据必须与引擎
// （rpi-cli::session::session_store_is_db）逐字一致。**

#[cfg(test)]
mod mode_override {
    use std::cell::Cell;

    thread_local! {
        static DB: Cell<Option<bool>> = const { Cell::new(None) };
    }

    /// 测试内**线程局部**强制模式：cargo test 每个用例一个线程，避免全局 env
    /// 在并行用例间互相踩（读写两侧都会读到覆盖值）。
    pub fn with<R>(db: bool, body: impl FnOnce() -> R) -> R {
        let previous = DB.with(|cell| cell.replace(Some(db)));
        let out = body();
        DB.with(|cell| cell.set(previous));
        out
    }

    pub fn current() -> Option<bool> {
        DB.with(Cell::get)
    }
}

#[cfg(test)]
pub fn test_mode_jsonl<R>(body: impl FnOnce() -> R) -> R {
    mode_override::with(false, body)
}

#[cfg(test)]
pub fn test_mode_db<R>(body: impl FnOnce() -> R) -> R {
    mode_override::with(true, body)
}

/// 会话存储是否在「库模式」（缺省 = 是）。测试可线程局部覆盖。
pub fn session_store_is_db() -> bool {
    #[cfg(test)]
    if let Some(db) = mode_override::current() {
        return db;
    }
    match std::env::var("MIRACH_SESSION_STORE") {
        Ok(value) => !matches!(
            value.trim().to_ascii_lowercase().as_str(),
            "jsonl" | "file" | "off" | "0" | "false"
        ),
        Err(_) => true,
    }
}

/// 会话文件路径 = `<root>/<bucket>/<id>.jsonl` → 反推会话根。
pub fn session_root_of(session_path: &Path) -> PathBuf {
    session_path
        .ancestors()
        .nth(2)
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."))
}

/// 打开的存储实例（同步索引访问要具体类型；FileSystem 用 as_fs）。
#[derive(Clone)]
enum StoreFs {
    Redb(Arc<rpi_tools::redb_fs::RedbFs>),
    Turso(Arc<rpi_tools::libsql_fs::TursoFs>),
}

impl StoreFs {
    fn as_fs(&self) -> Arc<dyn rpi_tools::FileSystem> {
        match self {
            StoreFs::Redb(fs) => Arc::clone(fs) as Arc<dyn rpi_tools::FileSystem>,
            StoreFs::Turso(fs) => Arc::clone(fs) as Arc<dyn rpi_tools::FileSystem>,
        }
    }
    fn list_keys(&self) -> Result<Vec<String>, String> {
        match self {
            StoreFs::Redb(fs) => fs.list_file_keys_sync().map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.list_file_keys_sync().map_err(|e| e.to_string()),
        }
    }
    fn read_text(&self, key: &str) -> Result<Option<Vec<u8>>, String> {
        match self {
            StoreFs::Redb(fs) => fs.read_bytes_sync(key).map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.read_bytes_sync(key).map_err(|e| e.to_string()),
        }
    }
    /// 同步写（导入/探针；FileSystem 的异步写面走 `as_fs`）。
    fn write(&self, key: &str, bytes: &[u8]) -> Result<(), String> {
        match self {
            StoreFs::Redb(fs) => fs.write_bytes_sync(key, bytes).map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.write_bytes_sync(key, bytes).map_err(|e| e.to_string()),
        }
    }
    /// 前缀读取（会话索引只取首行 header，不把整块 blob 搬进内存）。
    fn prefix(&self, key: &str, max: usize) -> Result<Option<Vec<u8>>, String> {
        match self {
            StoreFs::Redb(fs) => fs.read_bytes_prefix_sync(key, max).map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.read_bytes_prefix_sync(key, max).map_err(|e| e.to_string()),
        }
    }
    fn meta(&self, key: &str) -> Result<Option<(u64, i64)>, String> {
        match self {
            StoreFs::Redb(fs) => fs.file_meta_sync(key).map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.file_meta_sync(key).map_err(|e| e.to_string()),
        }
    }
}

type StoreCache = std::sync::Mutex<std::collections::HashMap<PathBuf, StoreFs>>;

fn store_cache() -> &'static StoreCache {
    static CACHE: std::sync::OnceLock<StoreCache> = std::sync::OnceLock::new();
    CACHE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

/// 打开/取回某个会话根的库（进程内按库路径缓存；首次导入既有 .jsonl）。
fn ensure_store(root: &Path) -> Result<StoreFs, String> {
    let mut guard = store_cache()
        .lock()
        .map_err(|_| "session store cache poisoned")?;
    std::fs::create_dir_all(root).map_err(|e| format!("sessions root {}: {e}", root.display()))?;
    let db = session_store_path(root);
    if let Some(store) = guard.get(&db) {
        return Ok(store.clone());
    }
    let fresh = !db.exists();
    let store = if crate::session_db::session_store_backend() == "sqlite" {
        StoreFs::Turso(Arc::new(
            rpi_tools::libsql_fs::TursoFs::open(&db, root)
                .map_err(|e| format!("session store {}: {e}", db.display()))?,
        ))
    } else {
        StoreFs::Redb(Arc::new(
            rpi_tools::redb_fs::RedbFs::open(&db, root)
                .map_err(|e| format!("session store {}: {e}", db.display()))?,
        ))
    };
    if fresh {
        import_jsonl_root(root, &store)?;
    }
    guard.insert(db, store.clone());
    Ok(store)
}

/// 会话根的 FileSystem（db 模式 = redb 库；否则 = OS 环境）。
pub fn session_fs_for(root: &Path) -> Result<Arc<dyn rpi_tools::FileSystem>, String> {
    if !session_store_is_db() {
        return Ok(Arc::new(rpi_tools::os_env::OsExecutionEnv::with_cwd(
            root.to_path_buf(),
        )));
    }
    Ok(ensure_store(root)?.as_fs())
}

/// 会话库文件（放在会话根里，随根走）。
/// 库后端：MIRACH_SESSION_BACKEND = redb（缺省）| sqlite（Turso/libSQL 同构
/// schema；turso|libsql 是它的别名——见 AGENTS（六十八）：libsql crate 与
/// rusqlite 的 C 符号冲突，宿主已整体去 rusqlite——turso 就是 libsql 驱动）。
pub fn session_store_backend() -> &'static str {
    match std::env::var("MIRACH_SESSION_BACKEND")
        .ok()
        .map(|value| value.trim().to_ascii_lowercase())
        .as_deref()
    {
        Some("sqlite") | Some("sqlite3") | Some("turso") | Some("libsql") => "sqlite",
        _ => "redb",
    }
}

pub fn session_store_path(root: &Path) -> PathBuf {
    root.join(if session_store_backend() == "sqlite" {
        ".store.sqlite"
    } else {
        ".store.redb"
    })
}

/// 一次性导入根下既有 `.jsonl`，文件改名 `.imported`（留档）。
pub fn import_jsonl_root(root: &Path, store: &StoreFs) -> Result<(), String> {
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
                continue;
            }
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
            if !name.ends_with(".jsonl") || name.ends_with(".progress.jsonl") {
                continue;
            }
            // 进度边车是存储的一部分（read_snapshot 要求成对），一并进库。
            for src in [
                path.clone(),
                PathBuf::from(format!("{}.progress.jsonl", path.display())),
            ] {
                if !src.exists() {
                    continue;
                }
                let bytes =
                    std::fs::read(&src).map_err(|e| format!("import {}: {e}", src.display()))?;
                let key = src.to_string_lossy().replace('\\', "/");
                let written = match store {
                    StoreFs::Redb(fs) => fs.write_bytes_sync(&key, &bytes).map_err(|e| e.to_string()),
                    StoreFs::Turso(fs) => fs.write_bytes_sync(&key, &bytes).map_err(|e| e.to_string()),
                };
                written.map_err(|e| format!("import {}: {e}", src.display()))?;
                let _ = std::fs::rename(&src, format!("{}.imported", src.display()));
            }
        }
    }
    Ok(())
}

/// 库模式下列出 root 下全部会话文件的绝对路径。
pub fn scan_session_paths(root: &Path) -> Result<Vec<PathBuf>, String> {
    if !session_store_is_db() {
        return Ok(Vec::new());
    }
    let store = ensure_store(root)?;
    let prefix = format!(
        "{}/",
        root.to_string_lossy().replace('\\', "/").trim_end_matches('/')
    );
    let mut keys = store.list_keys()?;
    keys.retain(|k| {
        k.starts_with(&prefix) && k.ends_with(".jsonl") && !k.ends_with(".progress.jsonl")
    });
    Ok(keys.into_iter().map(PathBuf::from).collect())
}

/// 库模式下同步读取一个会话文件（索引/头部解析用）。
pub fn read_text_db(path: &Path) -> Result<String, String> {
    let root = session_root_of(path);
    let store = ensure_store(&root)?;
    let key = path.to_string_lossy().replace('\\', "/");
    let bytes = store
        .read_text(&key)?
        .ok_or_else(|| format!("会话库缺少 {}", path.display()))?;
    String::from_utf8(bytes).map_err(|e| format!("会话不是 UTF-8: {e}"))
}

/// 库模式下读文件前缀（会话 header 用；大文件不整块搬）。
pub fn read_text_prefix_db(path: &Path, max: usize) -> Result<String, String> {
    let root = session_root_of(path);
    let store = ensure_store(&root)?;
    let key = path.to_string_lossy().replace(char::from(92), "/");
    let bytes = store
        .prefix(&key, max)?
        .ok_or_else(|| format!("会话库缺少 {}", path.display()))?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// 库模式下同步取 (size, mtime)。
pub fn file_meta_db(path: &Path) -> Result<(u64, i64), String> {
    let root = session_root_of(path);
    let store = ensure_store(&root)?;
    let key = path.to_string_lossy().replace('\\', "/");
    store
        .meta(&key)?
        .ok_or_else(|| format!("会话库缺少 {}", path.display()))
}

#[cfg(test)]
mod store_tests {
    use super::*;

    /// sqlite 后端（Turso/libSQL 同构 schema）的宿主读面：写 → 前缀读 →
    /// 元数据 → 整读 → 扫描。库键与宿主索引的路径键同形（`\` 归一成 `/`）。
    #[test]
    fn sqlite_store_roundtrips_prefix_and_meta() {
        std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
        test_mode_db(|| {
        let root = std::env::temp_dir().join(format!("mirach-sql-store-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let dir = root.join("--C--tmp--");
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("s.jsonl");
        let key = path.to_string_lossy().replace(char::from(92), "/");
        let body = b"{\"kind\":\"header\"}\n{\"kind\":\"entry\"}\n";
        let store = ensure_store(&root).unwrap();
        store.write(&key, body).unwrap();
        assert_eq!(store.prefix(&key, 16).unwrap().unwrap().as_slice(), &body[..16]);
        assert_eq!(store.meta(&key).unwrap().unwrap().0, body.len() as u64);
        assert_eq!(
            read_text_prefix_db(&path, 16).unwrap(),
            String::from_utf8_lossy(&body[..16])
        );
        assert_eq!(store.read_text(&key).unwrap().unwrap().len(), body.len());
        let scanned = scan_session_paths(&root).unwrap();
        assert_eq!(scanned.len(), 1);
        assert_eq!(scanned[0].file_name().unwrap(), "s.jsonl");
        std::env::remove_var("MIRACH_SESSION_BACKEND");
        let _ = std::fs::remove_dir_all(&root);
        });
    }
}
