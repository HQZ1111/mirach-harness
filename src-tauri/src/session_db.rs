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
        let db = Database::create(path).map_err(|e| {
            BackendError::Invalid(format!("打开会话库失败 {}: {e}", path.display()))
        })?;
        Ok(Self { db: Arc::new(db) })
    }

    fn last_sequence(
        table: &impl ReadableTable<u64, &'static [u8]>,
    ) -> Result<Option<u64>, BackendError> {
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
        for row in table
            .iter()
            .map_err(|e| BackendError::Invalid(format!("扫会话帧失败: {e}")))?
        {
            let (_, value) =
                row.map_err(|e| BackendError::Invalid(format!("读会话帧失败: {e}")))?;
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
    home.join("db")
        .join("sessions")
        .join(format!("{session_id}.{extension}"))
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
            let journal =
                RedbJournal::open(&path).map_err(|e| format!("会话库打开失败(redb): {e}"))?;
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
        let second = backend
            .append(mutation("session.entry.x"), Some(2))
            .unwrap_err();
        assert!(matches!(second, BackendError::Conflict { .. }));
        let second = backend
            .append(mutation("session.entry.x"), Some(1))
            .unwrap();
        assert_eq!(second.sequence, 2);
        let frames = backend.load().unwrap();
        assert_eq!(
            frames.iter().map(|f| f.sequence).collect::<Vec<_>>(),
            vec![1, 2]
        );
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

    /// 跨 await 持久的覆盖（调用方负责用 [`restore`] 还原）。
    pub fn swap(db: bool) -> Option<bool> {
        DB.with(|cell| cell.replace(Some(db)))
    }

    pub fn restore(previous: Option<bool>) {
        DB.with(|cell| cell.set(previous));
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

/// 跨模块测试共用的后端环境变量锁（`MIRACH_SESSION_BACKEND` 是进程级的）。
#[cfg(test)]
pub(crate) fn test_env_lock() -> std::sync::MutexGuard<'static, ()> {
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// 会话存储是否在「库模式」（与引擎同判据：缺省 = 磁盘 JSONL）。
/// 宿主 `main()` 在本进程里显式 `MIRACH_SESSION_STORE=db`（应用的数据已经在
/// 库里，且要继续用库），所以只有宿主测试/裸引擎会走到缺省 false。
/// 测试可线程局部覆盖。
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
        Err(_) => std::env::var("MIRACH_SESSION_BACKEND").is_ok(),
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
/// libSQL 单连接 + 并发 block_on 会互拖：计数/事实读取进程内串行。
static COUNT_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Clone)]
enum StoreFs {
    Redb(Arc<rpi_tools::redb_fs::RedbFs>),
    Turso(Arc<rpi_tools::libsql_fs::TursoFs>),
    Hot {
        hot: Arc<rpi_tools::redb_fs::RedbFs>,
        cold: Arc<rpi_tools::libsql_fs::TursoFs>,
        composite: Arc<rpi_tools::hot_fs::HotCacheFs>,
    },
}

impl StoreFs {
    fn as_fs(&self) -> Arc<dyn rpi_tools::FileSystem> {
        match self {
            StoreFs::Redb(fs) => Arc::clone(fs) as Arc<dyn rpi_tools::FileSystem>,
            StoreFs::Turso(fs) => Arc::clone(fs) as Arc<dyn rpi_tools::FileSystem>,
            StoreFs::Hot { composite, .. } => {
                Arc::clone(composite) as Arc<dyn rpi_tools::FileSystem>
            }
        }
    }
    /// 主键区间前缀扫（会话根/分桶），不再全表列举后在 Rust 过滤。
    fn list_prefix(&self, prefix: &str) -> Result<Vec<String>, String> {
        match self {
            StoreFs::Redb(fs) => fs
                .list_file_keys_prefix_sync(prefix)
                .map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs
                .list_file_keys_prefix_sync(prefix)
                .map_err(|e| e.to_string()),
            StoreFs::Hot { cold, .. } => cold
                .list_file_keys_prefix_sync(prefix)
                .map_err(|e| e.to_string()),
        }
    }
    /// 行表骨架（不含 payload）：两阶段查询的第一阶段。
    fn entry_skeleton(
        &self,
        key: &str,
    ) -> Result<Vec<rpi_tools::jsonl_segment::EntryMetaRow>, String> {
        match self {
            StoreFs::Redb(fs) => fs.entry_skeleton_sync(key).map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.entry_skeleton_sync(key).map_err(|e| e.to_string()),
            StoreFs::Hot { cold, .. } => cold.entry_skeleton_sync(key).map_err(|e| e.to_string()),
        }
    }
    /// 按 `ord` 游标分页（含 payload）：只读请求的那一段。
    fn entry_page(
        &self,
        key: &str,
        after_ord: u64,
        limit: usize,
    ) -> Result<(Vec<rpi_tools::jsonl_segment::EntryRow>, Option<u64>), String> {
        match self {
            StoreFs::Redb(fs) => fs
                .entry_page_sync(key, after_ord, limit)
                .map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs
                .entry_page_sync(key, after_ord, limit)
                .map_err(|e| e.to_string()),
            StoreFs::Hot { cold, .. } => cold
                .entry_page_sync(key, after_ord, limit)
                .map_err(|e| e.to_string()),
        }
    }
    fn read_text(&self, key: &str) -> Result<Option<Vec<u8>>, String> {
        match self {
            StoreFs::Redb(fs) => fs.read_bytes_sync(key).map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.read_bytes_sync(key).map_err(|e| e.to_string()),
            StoreFs::Hot { cold, .. } => cold.read_bytes_sync(key).map_err(|e| e.to_string()),
        }
    }
    /// 同步写（导入/探针；FileSystem 的异步写面走 `as_fs`）。hot 后端写冷库，
    /// 并尽力清掉热副本（清不掉只会多一次冷读，不会读到陈数据）。
    fn write(&self, key: &str, bytes: &[u8]) -> Result<(), String> {
        match self {
            StoreFs::Redb(fs) => fs.write_bytes_sync(key, bytes).map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.write_bytes_sync(key, bytes).map_err(|e| e.to_string()),
            StoreFs::Hot { hot, cold, .. } => {
                cold.write_bytes_sync(key, bytes)
                    .map_err(|e| e.to_string())?;
                let _ = futures::executor::block_on(rpi_tools::FileSystem::remove(
                    &**hot, key, false, true, None,
                ));
                Ok(())
            }
        }
    }
    /// 前缀读取（会话索引只取首行 header，不把整块 blob 搬进内存）。
    fn prefix(&self, key: &str, max: usize) -> Result<Option<Vec<u8>>, String> {
        match self {
            StoreFs::Redb(fs) => fs
                .read_bytes_prefix_sync(key, max)
                .map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs
                .read_bytes_prefix_sync(key, max)
                .map_err(|e| e.to_string()),
            StoreFs::Hot { cold, .. } => cold
                .read_bytes_prefix_sync(key, max)
                .map_err(|e| e.to_string()),
        }
    }
    fn meta(&self, key: &str) -> Result<Option<(u64, i64)>, String> {
        match self {
            StoreFs::Redb(fs) => fs.file_meta_sync(key).map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.file_meta_sync(key).map_err(|e| e.to_string()),
            StoreFs::Hot { cold, .. } => cold.file_meta_sync(key).map_err(|e| e.to_string()),
        }
    }
    fn fast_facts(
        &self,
        key: &str,
    ) -> Result<(Option<Option<String>>, u64), String> {
        match self {
            StoreFs::Redb(fs) => fs.session_facts_sync(key).map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.session_facts_sync(key).map_err(|e| e.to_string()),
            StoreFs::Hot { cold, .. } => cold.session_facts_sync(key).map_err(|e| e.to_string()),
        }
    }
    /// async 面（必须在运行时里 await，内部不再套 futures block_on）。
    async fn fast_facts_async(
        &self,
        key: &str,
    ) -> Result<(Option<Option<String>>, u64), String> {
        match self {
            StoreFs::Redb(fs) => fs.session_facts_async(key).await.map_err(|e| e.to_string()),
            StoreFs::Turso(fs) => fs.session_facts_async(key).await.map_err(|e| e.to_string()),
            StoreFs::Hot { cold, .. } => {
                cold.session_facts_async(key).await.map_err(|e| e.to_string())
            }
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
    let backend = crate::session_db::session_store_backend();
    let store = if backend == "sqlite" {
        StoreFs::Turso(Arc::new(
            rpi_tools::libsql_fs::TursoFs::open(&db, root)
                .map_err(|e| format!("session store {}: {e}", db.display()))?,
        ))
    } else if backend == "hot" {
        let hot_path = session_hot_path(root);
        let hot = Arc::new(
            rpi_tools::redb_fs::RedbFs::open(&hot_path, root)
                .map_err(|e| format!("session cache {}: {e}", hot_path.display()))?,
        );
        let cold = Arc::new(
            rpi_tools::libsql_fs::TursoFs::open(&db, root)
                .map_err(|e| format!("session store {}: {e}", db.display()))?,
        );
        let composite = Arc::new(rpi_tools::hot_fs::HotCacheFs::new(
            Arc::clone(&hot) as Arc<dyn rpi_tools::FileSystem>,
            Arc::clone(&cold) as Arc<dyn rpi_tools::FileSystem>,
        ));
        StoreFs::Hot {
            hot,
            cold,
            composite,
        }
    } else {
        StoreFs::Redb(Arc::new(
            rpi_tools::redb_fs::RedbFs::open(&db, root)
                .map_err(|e| format!("session store {}: {e}", db.display()))?,
        ))
    };
    if fresh {
        import_jsonl_root(root, &store)?;
    }
    // 目标库已有内容时，对端库补齐放后台：一个 40MB 根的内联迁移会把
    // 45s 启动看门狗耗死，其它 root 的 ensure_store 也全被缓存锁串行卡住。
    // 测试里仍同步（断言紧跟 ensure_store）。标记幂等，后台只补缺失键。
    let prefix = format!(
        "{}/",
        root.to_string_lossy().replace('\\', "/").trim_end_matches('/')
    );
    let populated = !store.list_prefix(&prefix).unwrap_or_default().is_empty();
    guard.insert(db, store.clone());
    drop(guard);

    let (marker_name, source_path, source_is_redb) = match backend {
        "redb" => (".sqlite-imported", root.join(".store.sqlite"), false),
        // hot 的对端是 redb，但补齐的**目标必须是冷库本身**：composite 的
        // exists 会命中热层，热层已有的键就不会落冷库（2026-12-07 修：
        // 旧实现把 target 写成 composite，热层独有的键永远补不进真相源）。
        _ => (".redb-imported-cold", session_hot_path(root), true),
    };
    let target_fs: Arc<dyn rpi_tools::FileSystem> = match &store {
        StoreFs::Hot { cold, .. } => Arc::clone(cold) as Arc<dyn rpi_tools::FileSystem>,
        other => other.as_fs(),
    };
    if source_path.exists() {
        let marker = root.join(marker_name).to_string_lossy().replace('\\', "/");
        if store.meta(&marker).ok().flatten().is_none() {
            let job_root = root.to_path_buf();
            let job = move || {
                let opened = if source_is_redb {
                    rpi_tools::redb_fs::RedbFs::open(&source_path, &job_root)
                        .map(|fs| Arc::new(fs) as Arc<dyn rpi_tools::FileSystem>)
                } else {
                    rpi_tools::libsql_fs::TursoFs::open(&source_path, &job_root)
                        .map(|fs| Arc::new(fs) as Arc<dyn rpi_tools::FileSystem>)
                };
                let Ok(source) = opened else {
                    eprintln!("[session] 对端库打开失败 {}", source_path.display());
                    return;
                };
                if let Err(e) = futures::executor::block_on(
                    rpi_tools::hot_fs::import_missing_from_hot(
                        source.as_ref(),
                        target_fs.as_ref(),
                        &marker,
                    ),
                ) {
                    eprintln!("[session] 对端库补齐失败：{e}");
                }
            };
            if populated && !cfg!(test) {
                std::thread::spawn(job);
            } else {
                job();
            }
        }
    }
    // 热层坏了冷库行表（条目缺失）时尽力回灌：hot 副本带 8 字节戳记，
    // 冷库只有 files 行没有 entries 的键 = Index/打开都会失败（幽灵键）。
    if matches!(store, StoreFs::Hot { .. }) {
        let job_store = store.clone();
        let job_root = root.to_path_buf();
        let job = move || match repair_dangling_entries(&job_store, &job_root) {
            Ok(0) => {}
            Ok(repaired) => eprintln!("[session] 修复 {repaired} 个条目缺失的会话键"),
            Err(e) => eprintln!("[session] 条目缺失修复失败：{e}"),
        };
        if populated && !cfg!(test) {
            std::thread::spawn(job);
        } else {
            job();
        }
    }
    Ok(store)
}

/// 冷库里有 `files` 行但 `entries` 为空的键（幽灵键）：若热层还有带戳记的
/// 副本，剥掉戳记写回冷库。返回修复条数。只处理可解析的戳记副本。
fn repair_dangling_entries(store: &StoreFs, root: &Path) -> Result<usize, String> {
    let StoreFs::Hot { hot, cold, .. } = store else {
        return Ok(0);
    };
    let prefix = format!(
        "{}/",
        root.to_string_lossy().replace('\\', "/").trim_end_matches('/')
    );
    let keys = cold
        .list_file_keys_prefix_sync(&prefix)
        .map_err(|e| e.to_string())?;
    let mut repaired = 0usize;
    for key in keys {
        if key.ends_with(".progress.jsonl") || key.ends_with(".lock") {
            continue;
        }
        match cold.entry_skeleton_sync(&key) {
            Ok(rows) if rows.is_empty() => {}
            // 读失败也试一次修复（骨架坏了和缺失同一后果）
            Ok(_) => continue,
            Err(_) => {}
        }
        let Ok(Some(raw)) = hot.read_bytes_sync(&key) else {
            continue;
        };
        let bytes: &[u8] = if raw.len() > 9
            && raw[8] == b'{'
            && i64::from_le_bytes(raw[..8].try_into().unwrap_or_default())
                .clamp(1_000_000_000_000, 4_000_000_000_000)
                == i64::from_le_bytes(raw[..8].try_into().unwrap_or_default())
        {
            &raw[8..]
        } else {
            &raw
        };
        cold.write_bytes_sync(&key, bytes).map_err(|e| e.to_string())?;
        repaired += 1;
    }
    Ok(repaired)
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
/// rusqlite 的 C 符号冲突，宿主已整体去 rusqlite——turso 就是 libsql 驱动）
/// | hot（sqlite 冷库 + redb 热会话缓存；冷库是唯一真相）。
pub fn session_store_backend() -> &'static str {
    match std::env::var("MIRACH_SESSION_BACKEND")
        .ok()
        .map(|value| value.trim().to_ascii_lowercase())
        .as_deref()
    {
        Some("sqlite") | Some("sqlite3") | Some("turso") | Some("libsql") => "sqlite",
        Some("redb") => "redb",
        // 缺省 = hot（冷库 sqlite 是唯一真相，redb 只做热缓存）。
        _ => "hot",
    }
}

pub fn session_store_path(root: &Path) -> PathBuf {
    root.join(if session_store_backend() == "redb" {
        ".store.redb"
    } else {
        ".store.sqlite"
    })
}

pub fn session_hot_path(root: &Path) -> PathBuf {
    root.join(".store.redb")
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
                let written = store.write(&key, &bytes);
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
        root.to_string_lossy()
            .replace('\\', "/")
            .trim_end_matches('/')
    );
    let mut keys = store.list_prefix(&prefix)?;
    keys.retain(|k| k.ends_with(".jsonl") && !k.ends_with(".progress.jsonl"));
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

/// 库模式下取会话骨架（ord/seq/kind/type/parent，不含 payload）。
/// 打开会话的树形结构只需要这一层，payload 按需走 [`entry_page_db`]。
#[allow(dead_code)] // 宿主分页读取的入口（下一层 UI 消费方接入前只有测试用）。
pub fn entry_skeleton_db(
    path: &Path,
) -> Result<Vec<rpi_tools::jsonl_segment::EntryMetaRow>, String> {
    let root = session_root_of(path);
    let store = ensure_store(&root)?;
    let key = path.to_string_lossy().replace(char::from(92), "/");
    let out = store.entry_skeleton(&key);
    out
}

/// 库模式下按 `ord` 游标分页取行（含 payload）；`None` = 已到末尾。
#[allow(dead_code)]
pub fn entry_page_db(
    path: &Path,
    after_ord: u64,
    limit: usize,
) -> Result<(Vec<rpi_tools::jsonl_segment::EntryRow>, Option<u64>), String> {
    let root = session_root_of(path);
    let store = ensure_store(&root)?;
    let key = path.to_string_lossy().replace('\\', "/");
    store.entry_page(&key, after_ord, limit)
}

/// 库模式下 header 行的会话 id（只读前缀一行，不搬 payload）。
pub fn header_id_db(path: &Path) -> Result<Option<String>, String> {
    let root = session_root_of(path);
    let store = ensure_store(&root)?;
    let key = path.to_string_lossy().replace(char::from(92), "/");
    let Some(bytes) = store.prefix(&key, 64 * 1024)? else {
        return Ok(None);
    };
    let text = String::from_utf8_lossy(&bytes);
    let first = text.lines().next().unwrap_or("");
    let value: serde_json::Value =
        serde_json::from_str(first).map_err(|e| format!("会话 header 解析失败: {e}"))?;
    Ok(value
        .get("id")
        .and_then(|v| v.as_str())
        .map(str::to_string))
}

/// 库模式的**尾部窗口**读取（含 payload，最多 `want` 行）：
/// 返回 `(rows, reached_start)`。
///
/// 骨架 `entry_skeleton` 要整表扫一遍（40 万条会话是几十万行）；尾读只关心
/// 最后 `want` 条，用 ord 倍增 + 二分定位末条再取一次即可（每步都是
/// `entry_page` 的单行探测，约 O(log n) 次）。
pub fn entry_tail_db(
    path: &Path,
    want: usize,
) -> Result<(Vec<rpi_tools::jsonl_segment::EntryRow>, bool), String> {
    let root = session_root_of(path);
    let store = ensure_store(&root)?;
    let key = path.to_string_lossy().replace(char::from(92), "/");
    let probe = |ord: u64| -> Result<Option<u64>, String> {
        // 返回 >= ord 的第一行的真实 ord（没有行 = None）。
        let (rows, _) = store.entry_page(&key, ord, 1)?;
        Ok(rows.first().map(|row| row.meta.ord))
    };
    // 1) 倍增找空探测点 `hi`（ord 的条目数目不会超过行数，字节数当不了上界，
    //    所以纯倍增，上限 2^25）。
    let Some(mut max_ord) = probe(0)? else {
        return Ok((Vec::new(), true));
    };
    let mut hi: u64 = 256;
    while let Some(ord) = probe(hi)? {
        max_ord = ord;
        hi = hi.saturating_mul(2);
        if hi > (1 << 25) {
            return Err(format!("会话条目数异常（>{hi}）"));
        }
    }
    // 2) 二分 [max_ord+1, hi) 里的第一个空 ord。
    let mut lo = max_ord.saturating_add(1);
    while lo < hi {
        let mid = lo + (hi - lo) / 2;
        match probe(mid)? {
            Some(ord) => {
                max_ord = ord;
                lo = mid + 1;
            }
            None => hi = mid,
        }
    }
    // 3) 从窗口起点一次取回。
    let start = max_ord.saturating_sub(want.saturating_sub(1) as u64);
    let (rows, _) = store.entry_page(&key, start, (max_ord - start + 1) as usize)?;
    Ok((rows, start == 0))
}

/// 一次读取取（名称, 主分支 message 数）——索引/列表的单一入口。
/// 名称与计数同源同锁，不再分别调 skeleton + summarize（四次进出连接）。
/// async 版（调用方已在引擎运行时里时用；内部 `await`，不嵌套执行器）。
pub async fn fast_session_facts_db_async(
    path: &Path,
) -> Result<(Option<Option<String>>, u64), String> {
    if !session_store_is_db() {
        return Err("jsonl mode".into());
    }
    let root = session_root_of(path);
    // 调用方应已 `session_fs_for(根)` 预热过缓存；这里命中即返回。
    let store = ensure_store(&root)?;
    let key = path.to_string_lossy().replace('\\', "/");
    store.fast_facts_async(&key).await
}

pub fn fast_session_facts_db(
    path: &Path,
) -> Result<(Option<Option<String>>, u64), String> {
    let _count_guard = COUNT_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    if !session_store_is_db() {
        return Err("jsonl mode".into());
    }
    let root = session_root_of(path);
    let store = ensure_store(&root)?;
    let key = path.to_string_lossy().replace('\\', "/");
    store.fast_facts(&key)
}

/// 库模式下按**骨架**算主分支 `messageCount`，不整篇回放。
///
/// 语义与引擎 `branch_overview("main")` 一致：取最新 `lane=main` 行的
/// `leafId`，沿 `parentId` 回溯到根，数 `type=message` 的 entry。
/// 任一处不具备（旧行无 `id`、无 main lane、悬空/环、解析异常）就返回 Err，
/// 调用方退回 `read_snapshot` 全回放（正确性优先）。
pub fn fast_message_count_db(path: &Path) -> Result<u64, String> {
    // libSQL 单连接 + 多次并发 block_on 实测会互相拖住；计数本来就要逐个
    // 跑，进程内串行化最稳（缓存命中后基本不再进来）。
    let _count_guard = COUNT_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    if !session_store_is_db() {
        return Err("jsonl mode".into());
    }
    let skeleton = entry_skeleton_db(path)?;
    // 叶子 = 最后一条**作用于 main 的事件**：lane 行给显式 leafId（可 null），
    // 带 lane=main 的 entry 自身成为新叶子（回放里 entry 推进 lane 指针，
    // 但不一定写 lane 行）。
    let mut leaf: Option<&str> = None;
    let mut has_main_lane = false;
    for row in &skeleton {
        match row.kind.as_str() {
            "lane" if row.lane.as_deref() == Some("main") => {
                has_main_lane = true;
                leaf = row.leaf_id.as_deref();
            }
            "entry" if row.lane.as_deref() == Some("main") => {
                if let Some(id) = row.id.as_deref() {
                    leaf = Some(id);
                }
            }
            _ => {}
        }
    }
    if !has_main_lane && leaf.is_none() {
        return Err("no main lane row".into());
    }
    let mut nodes: std::collections::HashMap<&str, (Option<&str>, bool)> =
        std::collections::HashMap::new();
    for row in &skeleton {
        if row.kind != "entry" {
            continue;
        }
        let Some(id) = row.id.as_deref() else {
            return Err("entry without id (pre-migration row)".into());
        };
        nodes.insert(
            id,
            (row.parent_id.as_deref(), row.entry_type.as_deref() == Some("message")),
        );
    }
    let mut cursor = leaf;
    let mut seen = std::collections::HashSet::new();
    let mut count = 0u64;
    while let Some(id) = cursor {
        if !seen.insert(id) {
            return Err("branch cycle".into());
        }
        let Some((parent, is_message)) = nodes.get(id) else {
            return Err(format!("dangling branch id {id}"));
        };
        if *is_message {
            count += 1;
        }
        cursor = *parent;
    }
    Ok(count)
}

/// 库模式下取**文件顺序首条 user 文本**（非活动会话自动命名的原料）。
///
/// 骨架只筛 `entry/message`，再按 `ord` 分页取那一条 payload——不整篇回放。
/// 与 jsonl 分支同判据：20 000 条 / 4 MiB 上限，非 JSON、非 user、无文本都跳过。
pub fn first_user_text_db(path: &Path) -> Result<Option<String>, String> {
    if !session_store_is_db() {
        return Err("jsonl mode".into());
    }
    let skeleton = entry_skeleton_db(path)?;
    let mut total = 0usize;
    for (index, row) in skeleton.iter().enumerate() {
        if index >= 20_000 || total > 4 * 1024 * 1024 {
            return Ok(None);
        }
        total += row.len as usize;
        if row.kind != "entry" || row.entry_type.as_deref() != Some("message") {
            continue;
        }
        let (rows, _) = entry_page_db(path, row.ord, 1)?;
        let Some(line) = rows.first() else {
            continue;
        };
        let Ok(value) = serde_json::from_slice::<serde_json::Value>(&line.bytes) else {
            continue;
        };
        let Some(message) = value.get("message") else {
            continue;
        };
        if message.get("role").and_then(|v| v.as_str()) != Some("user") {
            continue;
        }
        let text = match message.get("content") {
            Some(serde_json::Value::String(s)) => s.clone(),
            Some(serde_json::Value::Array(items)) => {
                let mut out = String::new();
                for item in items {
                    if item.get("type").and_then(|v| v.as_str()) != Some("text") {
                        continue;
                    }
                    if let Some(t) = item.get("text").and_then(|v| v.as_str()) {
                        out.push_str(t);
                    }
                }
                out
            }
            _ => String::new(),
        };
        return Ok(if text.is_empty() { None } else { Some(text) });
    }
    Ok(None)
}

#[cfg(test)]
mod store_tests {
    use super::*;

    /// 后端选择是进程级环境变量：并行测试必须串行化，否则一个用例的
    /// remove_var 会让另一个用例的后缀解析落到默认后端。
    /// 锁本体在顶层，`fs.rs` 的库模式测试共用同一把。
    fn lock_backend() -> std::sync::MutexGuard<'static, ()> {
        crate::session_db::test_env_lock()
    }

    /// 引擎整段回放耗时探针：`MIRACH_DEBUG_REPLAY=<session path>` + `--ignored`。
    #[test]
    #[ignore]
    fn debug_replay_real_file() {
        let _guard = lock_backend();
        let Ok(path) = std::env::var("MIRACH_DEBUG_REPLAY") else {
            return;
        };
        std::env::remove_var("MIRACH_SESSION_BACKEND");
        test_mode_db(|| {
            let path = std::path::PathBuf::from(path);
            let root = session_root_of(&path);
            let fs = session_fs_for(&root).unwrap();
            let start = std::time::Instant::now();
            let storage = futures::executor::block_on(
                rpi_harness::session::jsonl::JsonlSessionStorage::read_snapshot(
                    fs,
                    &path.to_string_lossy(),
                    std::sync::Arc::new(rpi_harness::session::SystemClock),
                    std::sync::Arc::new(rpi_harness::session::DefaultIdGenerator::new()),
                ),
            );
            println!("REPLAY ms={} ok={}", start.elapsed().as_millis(), storage.is_ok());
        });
    }

    /// 单文件事实探针：`MIRACH_DEBUG_FACTS=<session path>` + `--ignored`。
    #[test]
    #[ignore]
    fn debug_facts_one_real_file() {
        let _guard = lock_backend();
        let Ok(path) = std::env::var("MIRACH_DEBUG_FACTS") else {
            return;
        };
        std::env::remove_var("MIRACH_SESSION_BACKEND");
        test_mode_db(|| {
            let path = std::path::PathBuf::from(path);
            match fast_session_facts_db(&path) {
                Ok((name, count)) => println!("FACTS ok name={name:?} count={count}"),
                Err(e) => println!("FACTS err {e}"),
            }
        });
    }

    /// 真实根的手工探针：`MIRACH_DEBUG_ROOT=<sessions root>` + `--ignored`。
    /// 以默认 hot 打开该根并打印补齐后的键数（供实机验证用）。
    #[test]
    #[ignore]
    fn debug_import_real_root() {
        let _guard = lock_backend();
        let Ok(root) = std::env::var("MIRACH_DEBUG_ROOT") else {
            return;
        };
        let root = std::path::PathBuf::from(root);
        std::env::remove_var("MIRACH_SESSION_BACKEND");
        test_mode_db(|| {
            let store = ensure_store(&root).unwrap();
            let prefix = format!("{}/", root.to_string_lossy().replace('\\', "/"));
            let keys = store.list_prefix(&prefix).unwrap();
            println!("IMPORTED keys={}", keys.len());
            let marker = root.join(".redb-imported-cold").to_string_lossy().replace('\\', "/");
            assert!(store.meta(&marker).unwrap().is_some(), "marker missing");
        });
    }

    /// 统计面在库模式走存储（file_stamp/整读都曾无条件 std::fs）。
    #[test]
    fn usage_stats_read_from_db_in_store_mode() {
        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
        test_mode_db(|| {
            let root =
                std::env::temp_dir().join(format!("mirach-usage-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            std::fs::create_dir_all(root.join("--C--tmp--")).unwrap();
            store_cache().lock().unwrap().clear();
            let key = root
                .join("--C--tmp--")
                .join("u.jsonl")
                .to_string_lossy()
                .replace(char::from(92), "/");
            let body = concat!(
                "{\"kind\":\"header\",\"version\":4,\"id\":\"u\"}\n",
                "{\"kind\":\"entry\",\"type\":\"message\",\"message\":{\"role\":\"assistant\",\"usage\":{\"totalTokens\":7,\"input\":3,\"cost\":{\"total\":0.5}}}}\n"
            );
            let store = ensure_store(&root).unwrap();
            store.write(&key, body.as_bytes()).unwrap();
            let engine = crate::pi_session::PiEngine::new();
            let usage = engine.sessions_usage(&[key.clone()]).unwrap();
            assert_eq!(usage[&key]["totalTokens"], 7);
            let projection = engine.session_stats_projection(Some(&key)).unwrap().unwrap();
            // 投影的 totalTokens = input + cached + cache_write + output（3）。
            assert_eq!(projection["totalTokens"], 3);
            std::env::remove_var("MIRACH_SESSION_BACKEND");
            store_cache().lock().unwrap().clear();
            let _ = std::fs::remove_dir_all(&root);
        });
    }

    /// 库模式删除必须删存储键（磁盘无 .jsonl，旧实现必报 NotFound）。
    #[test]
    fn delete_session_removes_db_key() {
        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
        test_mode_db(|| {
            let root =
                std::env::temp_dir().join(format!("mirach-delete-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            std::fs::create_dir_all(root.join("--C--tmp--")).unwrap();
            store_cache().lock().unwrap().clear();
            let key = root
                .join("--C--tmp--")
                .join("gone.jsonl")
                .to_string_lossy()
                .replace(char::from(92), "/");
            let store = ensure_store(&root).unwrap();
            store.write(&key, b"{\"kind\":\"header\"}\n").unwrap();
            assert!(store.read_text(&key).unwrap().is_some());
            let engine = crate::pi_session::PiEngine::new();
            engine.delete_session(&key).unwrap();
            assert!(store.read_text(&key).unwrap().is_none());
            std::env::remove_var("MIRACH_SESSION_BACKEND");
            store_cache().lock().unwrap().clear();
            let _ = std::fs::remove_dir_all(&root);
        });
    }

    /// 库模式下键不存在：必须报"会话库缺少"，不能退回磁盘报 `os error 2`。
    #[test]
    fn peek_missing_db_key_reports_store_missing() {
        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
        test_mode_db(|| {
            let root =
                std::env::temp_dir().join(format!("mirach-peek-miss-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            std::fs::create_dir_all(root.join("--C--tmp--")).unwrap();
            store_cache().lock().unwrap().clear();
            let path = root.join("--C--tmp--").join("gone.jsonl");
            let err = crate::pi_session::peek_session_tail(&path.to_string_lossy(), 8).unwrap_err();
            assert!(err.contains("会话库缺少"), "unexpected error: {err}");
            std::env::remove_var("MIRACH_SESSION_BACKEND");
            store_cache().lock().unwrap().clear();
            let _ = std::fs::remove_dir_all(&root);
        });
    }

    /// sqlite 后端（Turso/libSQL 同构 schema）的宿主读面：写 → 前缀读 →
    /// 元数据 → 整读 → 扫描。库键与宿主索引的路径键同形（`\` 归一成 `/`）。
    #[test]
    fn sqlite_store_roundtrips_prefix_and_meta() {
        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
        test_mode_db(|| {
            let root =
                std::env::temp_dir().join(format!("mirach-sql-store-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            let dir = root.join("--C--tmp--");
            std::fs::create_dir_all(&dir).unwrap();
            let path = dir.join("s.jsonl");
            let key = path.to_string_lossy().replace(char::from(92), "/");
            let body = b"{\"kind\":\"header\"}\n{\"kind\":\"entry\"}\n";
            let store = ensure_store(&root).unwrap();
            store.write(&key, body).unwrap();
            assert_eq!(
                store.prefix(&key, 16).unwrap().unwrap().as_slice(),
                &body[..16]
            );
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

    /// 骨架 + ord 游标分页在两个后端都成立（宿主只读可视段，不整块拉）。
    fn assert_skeleton_and_pages(backend: &str) {
        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", backend);
        test_mode_db(|| {
            let root = std::env::temp_dir().join(format!(
                "mirach-store-rows-{}-{backend}",
                std::process::id()
            ));
            let _ = std::fs::remove_dir_all(&root);
            let dir = root.join("--C--tmp--");
            std::fs::create_dir_all(&dir).unwrap();
            let path = dir.join("rows.jsonl");
            let key = path.to_string_lossy().replace(char::from(92), "/");
            let header = "{\"kind\":\"header\",\"version\":4}\n";
            let body = format!(
                "{header}{{\"kind\":\"entry\",\"seq\":1,\"type\":\"message\"}}\n{{\"kind\":\"entry\",\"seq\":2,\"type\":\"message\"}}\n"
            );
            let store = ensure_store(&root).unwrap();
            store.write(&key, body.as_bytes()).unwrap();

            let skeleton = entry_skeleton_db(&path).unwrap();
            assert_eq!(skeleton.len(), 3);
            assert_eq!(skeleton[0].kind, "header");
            assert_eq!(skeleton[1].entry_type.as_deref(), Some("message"));

            let (page, next) = entry_page_db(&path, 0, 2).unwrap();
            assert_eq!(page.len(), 2);
            assert_eq!(
                page[1].bytes,
                b"{\"kind\":\"entry\",\"seq\":1,\"type\":\"message\"}\n"
            );
            let cursor = next.expect("more rows after page");
            let (page, next) = entry_page_db(&path, cursor, 5).unwrap();
            assert_eq!(page.len(), 1);
            assert_eq!(next, None);
            assert_eq!(page[0].meta.seq, Some(2));

            std::env::remove_var("MIRACH_SESSION_BACKEND");
            let _ = std::fs::remove_dir_all(&root);
        });
    }

    #[test]
    fn redb_store_skeleton_and_pages() {
        assert_skeleton_and_pages("redb");
    }

    /// 调试：清掉 sqlite/libSQL 库里的残留写租约（强制结束的进程不会走 Drop）。
    /// `MIRACH_DEBUG_STORE=<…/.store.sqlite> cargo test clear_leases_sqlite`。
    #[test]
    fn clear_leases_sqlite() {
        let Ok(path) = std::env::var("MIRACH_DEBUG_STORE") else {
            return;
        };
        let conn = rpi_tools::sql::Connection::open(&path).unwrap();
        let n = conn.execute("DELETE FROM leases", ()).unwrap();
        eprintln!("cleared {n} leases");
    }

    /// 尾窗定位：大库只回最后 want 行（reached_start=false），小库整段回。
    #[test]
    fn redb_store_tail_window_is_bounded() {
        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", "redb");
        test_mode_db(|| {
            let root = std::env::temp_dir().join(format!("mirach-store-tail-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            let dir = root.join("--C--tmp--");
            std::fs::create_dir_all(&dir).unwrap();
            let path = dir.join("tail.jsonl");
            let key = path.to_string_lossy().replace(char::from(92), "/");
            let mut body = String::from("{\"kind\":\"header\",\"version\":4,\"id\":\"s1\"}\n");
            for seq in 1..=300 {
                body.push_str(&format!(
                    "{{\"kind\":\"entry\",\"seq\":{seq},\"type\":\"message\"}}\n"
                ));
            }
            let store = ensure_store(&root).unwrap();
            store.write(&key, body.as_bytes()).unwrap();

            let (rows, reached_start) = entry_tail_db(&path, 40).unwrap();
            assert!(!reached_start);
            assert_eq!(rows.len(), 40);
            assert_eq!(rows.last().unwrap().meta.seq, Some(300));
            assert_eq!(rows.first().unwrap().meta.seq, Some(261));
            assert_eq!(header_id_db(&path).unwrap().as_deref(), Some("s1"));

            // 窗口大于整库：整段返回且 reached_start。
            let (rows, reached_start) = entry_tail_db(&path, 10_000).unwrap();
            assert!(reached_start);
            assert_eq!(rows.len(), 301);

            std::env::remove_var("MIRACH_SESSION_BACKEND");
            let _ = std::fs::remove_dir_all(&root);
        });
    }

    #[test]
    fn sqlite_store_skeleton_and_pages() {
        assert_skeleton_and_pages("sqlite");
    }

    /// hot 后端：写走冷库并清热副本；骨架/分页走冷库行表。
    #[test]
    fn hot_store_skeleton_pages_and_write_invalidation() {
        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", "hot");
        test_mode_db(|| {
            let root =
                std::env::temp_dir().join(format!("mirach-store-hot-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            let dir = root.join("--C--tmp--");
            std::fs::create_dir_all(&dir).unwrap();
            let path = dir.join("h.jsonl");
            let key = path.to_string_lossy().replace(char::from(92), "/");
            let store = ensure_store(&root).unwrap();
            store
                .write(&key, b"{\"kind\":\"header\",\"version\":4}\n")
                .unwrap();
            assert_eq!(
                store.read_text(&key).unwrap().unwrap(),
                b"{\"kind\":\"header\",\"version\":4}\n"
            );
            // 第二次写覆盖后必须读到新内容（热层失效生效）。
            store
                .write(&key, b"{\"kind\":\"header\",\"version\":4,\"id\":\"n\"}\n")
                .unwrap();
            assert!(store
                .read_text(&key)
                .unwrap()
                .unwrap()
                .ends_with(b"\"n\"}\n"));
            assert_eq!(store.entry_skeleton(&key).unwrap().len(), 1);
            let (page, next) = store.entry_page(&key, 0, 1).unwrap();
            assert_eq!(page.len(), 1);
            assert_eq!(next, None);
            assert!(
                session_hot_path(&root).exists(),
                "hot cache file must exist"
            );
            std::env::remove_var("MIRACH_SESSION_BACKEND");
            let _ = std::fs::remove_dir_all(&root);
        });
    }

    /// 骨架分支计数必须与引擎 `branch_overview("main")` 同值：造一个真分叉
    /// （e1→e2→e3，再 move main 回 e1 追加 e4），分支 = e1+e4 = 2。
    #[tokio::test(flavor = "current_thread")]
    async fn fast_message_count_matches_engine_on_fork() {
        use rpi_harness::session::jsonl::{JsonlSessionStorage, JsonlV4Header};
        use rpi_harness::session::memory::{CounterIdGenerator, FakeClock};
        use rpi_harness::session::types::{ProvisionedEntry, ProvisionedKind, SessionStorage};

        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", "redb");
        let previous_mode = mode_override::swap(true);
        {
            let root =
                std::env::temp_dir().join(format!("mirach-fast-count-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            let dir = root.join("--C--tmp--");
            std::fs::create_dir_all(&dir).unwrap();
            let path = dir.join("fork.jsonl");
            let key = path.to_string_lossy().replace(char::from(92), "/");
            let fs = session_fs_for(&root).unwrap();
            let clock = Arc::new(FakeClock::new());
            let ids = Arc::new(CounterIdGenerator::new());
            let header = JsonlV4Header::new(
                "fast-count".into(),
                1,
                "C:\\tmp".into(),
                None,
                None,
                None,
            );
            let storage =
                JsonlSessionStorage::create(fs, &key, header, clock.clone(), ids.clone())
                    .await
                    .unwrap();
            let message = |id: &str| ProvisionedEntry {
                id: id.into(),
                kind: ProvisionedKind::Message {
                    message: rpi_ai::UserMessage::new("x", 1).into(),
                    terminate: None,
                },
            };
            for id in ["e1", "e2", "e3"] {
                storage.append_entry(message(id), "main").await.unwrap();
            }
            storage.move_lane("main", Some("e1")).await.unwrap();
            storage.append_entry(message("e4"), "main").await.unwrap();

            let engine = storage.branch_overview("main").await.unwrap();
            let fast = fast_message_count_db(&path).unwrap();
            assert_eq!(fast, engine.message_count);
            assert_eq!(fast, 2, "branch e1->e4 only");
            drop(storage);

            std::env::remove_var("MIRACH_SESSION_BACKEND");
            let _ = std::fs::remove_dir_all(&root);
        }
        mode_override::restore(previous_mode);
    }

    /// 自动命名走骨架 + 单行分页：跳过 assistant，取文件顺序首条 user 文本；
    /// 空文本视为 null。
    #[tokio::test(flavor = "current_thread")]
    async fn first_user_text_uses_paged_read() {
        use rpi_harness::session::jsonl::{JsonlSessionStorage, JsonlV4Header};
        use rpi_harness::session::memory::{CounterIdGenerator, FakeClock};
        use rpi_harness::session::types::{ProvisionedEntry, ProvisionedKind, SessionStorage};

        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", "redb");
        let previous_mode = mode_override::swap(true);
        {
            let root = std::env::temp_dir().join(format!("mirach-first-user-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            let dir = root.join("--C--tmp--");
            std::fs::create_dir_all(&dir).unwrap();
            let path = dir.join("title.jsonl");
            let key = path.to_string_lossy().replace(char::from(92), "/");
            let fs = session_fs_for(&root).unwrap();
            let clock = Arc::new(FakeClock::new());
            let ids = Arc::new(CounterIdGenerator::new());
            let header = JsonlV4Header::new("title".into(), 1, "C:\\tmp".into(), None, None, None);
            let storage =
                JsonlSessionStorage::create(fs, &key, header, clock.clone(), ids.clone())
                    .await
                    .unwrap();
            let text = |text: &str| ProvisionedEntry {
                id: format!("e-{text}"),
                kind: ProvisionedKind::Message {
                    message: rpi_ai::UserMessage::new(text, 1).into(),
                    terminate: None,
                },
            };
            storage
                .append_entry(
                    ProvisionedEntry {
                        id: "model".into(),
                        kind: ProvisionedKind::ModelChange {
                            provider: "p".into(),
                            model_id: "m".into(),
                        },
                    },
                    "main",
                )
                .await
                .unwrap();
            storage.append_entry(text("hello title"), "main").await.unwrap();
            storage.append_entry(text("second"), "main").await.unwrap();
            drop(storage);

            assert_eq!(
                first_user_text_db(&path).unwrap().as_deref(),
                Some("hello title")
            );
            assert_eq!(
                crate::pi_session::PiEngine::first_user_text_at_path(&key)
                    .unwrap()
                    .as_deref(),
                Some("hello title")
            );

            std::env::remove_var("MIRACH_SESSION_BACKEND");
            let _ = std::fs::remove_dir_all(&root);
        }
        mode_override::restore(previous_mode);
    }

    /// 尾部预览在库模式按骨架倒序 + 单行分页取回（不再是 std::fs）。
    #[tokio::test(flavor = "current_thread")]
    async fn peek_tail_reads_db_by_pages() {
        use rpi_harness::session::jsonl::{JsonlSessionStorage, JsonlV4Header};
        use rpi_harness::session::memory::{CounterIdGenerator, FakeClock};
        use rpi_harness::session::types::{ProvisionedEntry, ProvisionedKind, SessionStorage};

        let _guard = lock_backend();
        std::env::set_var("MIRACH_SESSION_BACKEND", "redb");
        let previous_mode = mode_override::swap(true);
        {
            let root = std::env::temp_dir().join(format!("mirach-peek-db-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            let dir = root.join("--C--tmp--");
            std::fs::create_dir_all(&dir).unwrap();
            let path = dir.join("peek.jsonl");
            let key = path.to_string_lossy().replace(char::from(92), "/");
            let fs = session_fs_for(&root).unwrap();
            let clock = Arc::new(FakeClock::new());
            let ids = Arc::new(CounterIdGenerator::new());
            let header = JsonlV4Header::new("peek".into(), 1, "C:\\tmp".into(), None, None, None);
            let storage =
                JsonlSessionStorage::create(fs, &key, header, clock.clone(), ids.clone())
                    .await
                    .unwrap();
            for text in ["one", "two", "three"] {
                storage
                    .append_entry(
                        ProvisionedEntry {
                            id: format!("e-{text}"),
                            kind: ProvisionedKind::Message {
                                message: rpi_ai::UserMessage::new(text, 1).into(),
                                terminate: None,
                            },
                        },
                        "main",
                    )
                    .await
                    .unwrap();
            }
            drop(storage);

            let peek = crate::pi_session::peek_session_tail(&key, 5).unwrap();
            assert_eq!(peek["sessionId"].as_str(), Some("peek"));
            assert_eq!(peek["messages"].as_array().unwrap().len(), 3);
            assert_eq!(peek["entryIds"].as_array().unwrap().len(), 3);
            assert_eq!(peek["leafId"].as_str(), Some("e-three"));
            assert_eq!(peek["hasMore"].as_bool(), Some(false));

            std::env::remove_var("MIRACH_SESSION_BACKEND");
            let _ = std::fs::remove_dir_all(&root);
        }
        mode_override::restore(previous_mode);
    }

    /// 幽灵键修复：冷库 files 行在、entries 被清空，热层有副本 → 回灌。
    #[test]
    fn hot_repair_restores_missing_cold_entries() {
        let _guard = lock_backend();
        let root = std::env::temp_dir().join(format!("mirach-hot-repair-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("--C--tmp--")).unwrap();
        let key = root
            .join("--C--tmp--")
            .join("ghost.jsonl")
            .to_string_lossy()
            .replace(char::from(92), "/");
        let body = b"{\"kind\":\"header\",\"id\":\"ghost\"}\n";
        test_mode_db(|| {
            std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
            store_cache().lock().unwrap().clear();
            let cold = ensure_store(&root).unwrap();
            cold.write(&key, body).unwrap();
            // 手工制造幽灵：只删行表，留 files 行。
            let StoreFs::Turso(fs) = &cold else {
                panic!("sqlite store expected")
            };
            fs.debug_exec(&format!(
                "DELETE FROM entries WHERE path = '{}'",
                key.replace('\'', "''")
            ))
            .unwrap();
            assert!(cold.entry_skeleton(&key).unwrap().is_empty());
            // 先写导入 marker：隔离对端补齐，只让修复任务起作用。
            cold.write(
                &root
                    .join(".redb-imported-cold")
                    .to_string_lossy()
                    .replace('\\', "/"),
                b"1",
            )
            .unwrap();
            drop(cold);

            // 热层副本（raw redb 不带戳记）。
            std::env::set_var("MIRACH_SESSION_BACKEND", "redb");
            store_cache().lock().unwrap().clear();
            let hot = ensure_store(&root).unwrap();
            hot.write(&key, body).unwrap();
            drop(hot);

            // 开 hot：ensure_store 的修复任务把热副本写回冷库。
            std::env::set_var("MIRACH_SESSION_BACKEND", "hot");
            store_cache().lock().unwrap().clear();
            let _ = ensure_store(&root).unwrap();

            std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
            store_cache().lock().unwrap().clear();
            let cold = ensure_store(&root).unwrap();
            assert_eq!(cold.read_text(&key).unwrap().unwrap(), body);

            std::env::remove_var("MIRACH_SESSION_BACKEND");
            store_cache().lock().unwrap().clear();
            let _ = std::fs::remove_dir_all(&root);
        });
    }

    /// 切到 hot 时把旧 redb 的会话补进冷库；冷库已有的键不被旧副本覆盖。
    #[test]
    fn hot_import_fills_cold_without_overwriting() {
        let _guard = lock_backend();
        let root = std::env::temp_dir().join(format!("mirach-hot-import-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let dir = root.join("--C--tmp--");
        std::fs::create_dir_all(&dir).unwrap();
        let key_a = dir.join("a.jsonl").to_string_lossy().replace(char::from(92), "/");
        let key_b = dir.join("b.jsonl").to_string_lossy().replace(char::from(92), "/");
        test_mode_db(|| {
            // 1) sqlite 冷库先有一条 A。
            std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
            store_cache().lock().unwrap().clear();
            let cold = ensure_store(&root).unwrap();
            cold.write(&key_a, b"{\"kind\":\"header\",\"id\":\"a\",\"c\":1}\n").unwrap();
            drop(cold);

            // 2) 旧 redb 里有旧 A 和独有 B。
            std::env::set_var("MIRACH_SESSION_BACKEND", "redb");
            store_cache().lock().unwrap().clear();
            let old = ensure_store(&root).unwrap();
            old.write(&key_a, b"{\"kind\":\"header\",\"id\":\"a\",\"c\":0}\n").unwrap();
            old.write(&key_b, b"{\"kind\":\"header\",\"id\":\"b\"}\n").unwrap();
            drop(old);

            // 3) 切 hot：只补缺失的 B，A 保持冷库内容。
            std::env::set_var("MIRACH_SESSION_BACKEND", "hot");
            store_cache().lock().unwrap().clear();
            let hot = ensure_store(&root).unwrap();
            assert!(hot.read_text(&key_a).unwrap().unwrap().ends_with(b"\"c\":1}\n"));
            assert_eq!(
                hot.read_text(&key_b).unwrap().unwrap(),
                b"{\"kind\":\"header\",\"id\":\"b\"}\n"
            );
            assert!(hot.meta(&root.join(".redb-imported-cold").to_string_lossy().replace(char::from(92), "/")).unwrap().is_some());
            // 补齐必须落**冷库真相源**（不能只靠热层命中冒充成功）。
            drop(hot);
            std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
            store_cache().lock().unwrap().clear();
            let cold = ensure_store(&root).unwrap();
            assert_eq!(
                cold.read_text(&key_b).unwrap().unwrap(),
                b"{\"kind\":\"header\",\"id\":\"b\"}\n"
            );
            drop(cold);
            std::env::remove_var("MIRACH_SESSION_BACKEND");
            let _ = std::fs::remove_dir_all(&root);
        });
    }

    /// 反向：切回 redb 时把 sqlite 独有会话补过来，redb 已有键不覆盖。
    #[test]
    fn redb_imports_missing_from_sqlite() {
        let _guard = lock_backend();
        let root = std::env::temp_dir().join(format!("mirach-redb-import-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let dir = root.join("--C--tmp--");
        std::fs::create_dir_all(&dir).unwrap();
        let key_a = dir.join("a.jsonl").to_string_lossy().replace(char::from(92), "/");
        let key_c = dir.join("c.jsonl").to_string_lossy().replace(char::from(92), "/");
        test_mode_db(|| {
            std::env::set_var("MIRACH_SESSION_BACKEND", "redb");
            store_cache().lock().unwrap().clear();
            let redb = ensure_store(&root).unwrap();
            redb.write(&key_a, b"{\"kind\":\"header\",\"id\":\"a\",\"c\":0}\n").unwrap();
            drop(redb);

            std::env::set_var("MIRACH_SESSION_BACKEND", "sqlite");
            store_cache().lock().unwrap().clear();
            let sqlite = ensure_store(&root).unwrap();
            sqlite.write(&key_a, b"{\"kind\":\"header\",\"id\":\"a\",\"c\":1}\n").unwrap();
            sqlite.write(&key_c, b"{\"kind\":\"header\",\"id\":\"c\"}\n").unwrap();
            drop(sqlite);

            std::env::set_var("MIRACH_SESSION_BACKEND", "redb");
            store_cache().lock().unwrap().clear();
            let back = ensure_store(&root).unwrap();
            assert!(back.read_text(&key_a).unwrap().unwrap().ends_with(b"\"c\":0}\n"));
            assert_eq!(
                back.read_text(&key_c).unwrap().unwrap(),
                b"{\"kind\":\"header\",\"id\":\"c\"}\n"
            );
            assert!(back
                .meta(&root.join(".sqlite-imported").to_string_lossy().replace(char::from(92), "/"))
                .unwrap()
                .is_some());
            std::env::remove_var("MIRACH_SESSION_BACKEND");
            let _ = std::fs::remove_dir_all(&root);
        });
    }
}
