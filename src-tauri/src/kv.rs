//! 宿主键值库（redb）——把宿主自己的 JSON 小文件按需搬进嵌入式库。
//!
//! 背景（2026-12-06）：用户要求「会话存储换 DB，其他用 JSON 的也能按需换」。
//! 会话正文的权威存储在引擎侧（见 `session_db.rs` 的镜像方案）；宿主自己的
//! 几百 KB 级 JSON（会话管理元数据、后续的 cron/机器人登记等）没有事务、
//! 每次全量读改写，适合同一个纯 Rust 的 redb 库。
//!
//! 形状：
//! - 一个库文件 `<dir>/kv.db`，一张表 `kv`：`(store, key) -> bytes`。
//! - `store` = 业务名（如 `session-meta`），`key` = 条目名（当前各 store 都
//!   是单个 `blob` 文档；以后要按条存就换 key）。
//! - 迁移 = 首次读：JSON 文件存在 → 解析 → 写库 → 原文件改名 `.migrated`
//!   （保留可回滚的副本）。之后只读写库。
//!
//! 进程内按目录缓存 `Database` 句柄：redb 同一文件重复 `create` 会因持锁
//! 失败，缓存也省掉每次开关库的开销。

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use redb::{Database, ReadableTable, TableDefinition};

const KV: TableDefinition<'static, (&'static str, &'static str), &'static [u8]> =
    TableDefinition::new("kv");

fn dbs() -> &'static Mutex<HashMap<PathBuf, Arc<Database>>> {
    static DBS: OnceLock<Mutex<HashMap<PathBuf, Arc<Database>>>> = OnceLock::new();
    DBS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn open(dir: &Path) -> Result<Arc<Database>, String> {
    let dir = dir
        .canonicalize()
        .or_else(|_| {
            std::fs::create_dir_all(dir)?;
            dir.canonicalize()
        })
        .map_err(|e| format!("kv 目录解析失败 {}: {e}", dir.display()))?;
    let path = dir.join("kv.db");
    let mut guard = dbs().lock().map_err(|_| "kv 句柄表锁中毒")?;
    if let Some(db) = guard.get(&path) {
        return Ok(Arc::clone(db));
    }
    let db = Arc::new(
        Database::create(&path).map_err(|e| format!("打开 kv 库失败 {}: {e}", path.display()))?,
    );
    guard.insert(path, Arc::clone(&db));
    Ok(db)
}

/// 读一条；不存在返回 None（错误仍然 Err）。
pub fn get(dir: &Path, store: &str, key: &str) -> Result<Option<Vec<u8>>, String> {
    let db = open(dir)?;
    let txn = db.begin_read().map_err(|e| format!("kv 读事务失败: {e}"))?;
    let table = match txn.open_table(KV) {
        Ok(table) => table,
        Err(redb::TableError::TableDoesNotExist(_)) => return Ok(None),
        Err(e) => return Err(format!("kv 表打开失败: {e}")),
    };
    let value = table
        .get((store, key))
        .map_err(|e| format!("kv 读取失败: {e}"))?
        .map(|v| v.value().to_vec());
    Ok(value)
}

/// 写一条（redb 单写事务，单写者语义）。
pub fn put(dir: &Path, store: &str, key: &str, value: &[u8]) -> Result<(), String> {
    let db = open(dir)?;
    let txn = db.begin_write().map_err(|e| format!("kv 写事务失败: {e}"))?;
    {
        let mut table = txn
            .open_table(KV)
            .map_err(|e| format!("kv 表打开失败: {e}"))?;
        table
            .insert((store, key), value)
            .map_err(|e| format!("kv 写入失败: {e}"))?;
    }
    txn.commit().map_err(|e| format!("kv 提交失败: {e}"))
}

/// 删除一条；返回是否真的删了。
pub fn delete(dir: &Path, store: &str, key: &str) -> Result<bool, String> {
    let db = open(dir)?;
    let txn = db.begin_write().map_err(|e| format!("kv 写事务失败: {e}"))?;
    let removed = {
        let mut table = txn
            .open_table(KV)
            .map_err(|e| format!("kv 表打开失败: {e}"))?;
        // 先落成一个 Option 再 drop 守卫：守卫借用 table，块尾表达式会在
        // table 析构之后才 drop 临时值（E0597）。
        let guard = table
            .remove((store, key))
            .map_err(|e| format!("kv 删除失败: {e}"))?;
        let removed = guard.is_some();
        drop(guard);
        removed
    };
    txn.commit().map_err(|e| format!("kv 提交失败: {e}"))?;
    Ok(removed)
}

/// 列出某 store 的全部键（排序）。
pub fn keys(dir: &Path, store: &str) -> Result<Vec<String>, String> {
    let db = open(dir)?;
    let txn = db.begin_read().map_err(|e| format!("kv 读事务失败: {e}"))?;
    let table = match txn.open_table(KV) {
        Ok(table) => table,
        Err(redb::TableError::TableDoesNotExist(_)) => return Ok(Vec::new()),
        Err(e) => return Err(format!("kv 表打开失败: {e}")),
    };
    let mut out = Vec::new();
    for row in table.iter().map_err(|e| format!("kv 扫表失败: {e}"))? {
        let (k, _) = row.map_err(|e| format!("kv 扫表失败: {e}"))?;
        let (s, key) = k.value();
        if s == store {
            out.push(key.to_string());
        }
    }
    out.sort();
    Ok(out)
}

/// 一次性迁移：JSON 文件存在 → 写入 `store/blob` → 原文件改名 `.migrated`。
/// 返回库里已有的那把（迁移后就是它）。文件不存在且库里也没有 → None。
pub fn migrate_json_file(dir: &Path, store: &str, json_path: &Path) -> Result<Option<Vec<u8>>, String> {
    if let Some(existing) = get(dir, store, "blob")? {
        return Ok(Some(existing));
    }
    if !json_path.exists() {
        return Ok(None);
    }
    let content = std::fs::read(json_path)
        .map_err(|e| format!("迁移读取失败 {}: {e}", json_path.display()))?;
    if content.is_empty() {
        return Ok(None);
    }
    put(dir, store, "blob", &content)?;
    let migrated = json_path.with_extension("json.migrated");
    std::fs::rename(json_path, &migrated)
        .map_err(|e| format!("迁移改名失败 {}: {e}", migrated.display()))?;
    Ok(Some(content))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kv_roundtrip_and_json_migration() {
        let dir = std::env::temp_dir().join(format!("mirach-kv-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(get(&dir, "session-meta", "blob").unwrap(), None);
        put(&dir, "session-meta", "blob", b"{\"a\":1}").unwrap();
        assert_eq!(get(&dir, "session-meta", "blob").unwrap().unwrap(), b"{\"a\":1}");
        assert_eq!(keys(&dir, "session-meta").unwrap(), vec!["blob".to_string()]);

        // 迁移：JSON 文件 → 库 → 原文件改名为 .migrated
        let json = dir.join("other.json");
        std::fs::write(&json, b"{\"b\":2}").unwrap();
        let migrated = migrate_json_file(&dir, "other", &json).unwrap().unwrap();
        assert_eq!(migrated, b"{\"b\":2}");
        assert!(!json.exists());
        assert!(dir.join("other.json.migrated").exists());
        assert_eq!(get(&dir, "other", "blob").unwrap().unwrap(), b"{\"b\":2}");
        assert!(delete(&dir, "session-meta", "blob").unwrap());
        assert_eq!(get(&dir, "session-meta", "blob").unwrap(), None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
