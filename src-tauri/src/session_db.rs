//! 会话库（session DB）——把会话记录镜像进嵌入式数据库。
//!
//! 背景与边界（2026-12-06）：
//! - 引擎的权威存储仍是 JSONL（`JsonlSessionRepo`）；本模块通过会话上的
//!   **mirror writer**（引擎本地补丁 `Session::set_mirror_writer`）把每一次
//!   entry/record 提交**同时**写进这里，JSONL 继续写给引擎/pi CLI/TUI 用。
//! - 后端 = 引擎 `rpi-durable` 的 journal 契约（`DurableBackend`）：纯 Rust 的
//!   redb（默认）或 SQLite（复用宿主已有的 bundled rusqlite）。两者都是
//!   append-only + CAS，序列由后端分配，和引擎自己的 durable 存储同一套形状。
//! - 每个会话一个库文件：`<home>/db/sessions/<sessionId>.redb|sqlite`。会话删
//!   除/归档由宿主决定，这里不自动清理。
//! - 开关：环境变量 `MIRACH_SESSION_DB` = `redb`（缺省）| `sqlite` | `off`。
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
    /// 环境开关：缺省 redb；`off`/`none` 关闭。
    pub fn from_env() -> Result<Option<Self>, String> {
        match std::env::var("MIRACH_SESSION_DB").ok().as_deref() {
            None | Some("") | Some("redb") => Ok(Some(Self::Redb)),
            Some("sqlite") => Ok(Some(Self::Sqlite)),
            Some("off") | Some("none") => Ok(None),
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
