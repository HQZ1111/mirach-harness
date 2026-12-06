//! 会话库转储（运维/冒烟用）：`cargo run --example session-db-dump -- <会话库文件> [--count]`
//!
//! 读的是镜像会话库（`<home>/db/sessions/<id>.redb`）。库被运行中的应用以写
//! 者身份持锁，所以先拷一份再读：本工具打开副本，逐帧打印 sequence/kind/时间。

use std::path::PathBuf;

use redb::{Database, ReadableTable, TableDefinition};
use rpi_durable::storage::JournalFrame;

const FRAMES: TableDefinition<'static, u64, &'static [u8]> = TableDefinition::new("journal_frames");

fn main() -> Result<(), String> {
    let mut args = std::env::args().skip(1);
    let path = args.next().map(PathBuf::from).ok_or("用法: session-db-dump <库文件> [--count]")?;
    let count_only = args.any(|a| a == "--count");
    let copy = std::env::temp_dir().join(format!(
        "session-db-dump-{}-{}.redb",
        std::process::id(),
        path.file_stem().and_then(|s| s.to_str()).unwrap_or("s")
    ));
    std::fs::copy(&path, &copy).map_err(|e| format!("复制库失败 {}: {e}", path.display()))?;
    let db = Database::open(&copy).map_err(|e| format!("打开副本失败: {e}"))?;
    let txn = db.begin_read().map_err(|e| e.to_string())?;
    let table = match txn.open_table(FRAMES) {
        Ok(table) => table,
        Err(redb::TableError::TableDoesNotExist(_)) => {
            println!("0 frames");
            let _ = std::fs::remove_file(&copy);
            return Ok(());
        }
        Err(e) => return Err(e.to_string()),
    };
    let mut frames = Vec::new();
    for row in table.iter().map_err(|e| e.to_string())? {
        let (_, value) = row.map_err(|e| e.to_string())?;
        let frame: JournalFrame =
            serde_json::from_slice(value.value()).map_err(|e| format!("解码失败: {e}"))?;
        frames.push(frame);
    }
    println!("{} frames", frames.len());
    if !count_only {
        for frame in frames {
            let payload = serde_json::to_string(&frame.payload).unwrap_or_default();
            println!("[{}] {} {} {}", frame.sequence, frame.kind, frame.timestamp, &payload[..payload.len().min(160)]);
        }
    }
    drop(table);
    let _ = std::fs::remove_file(&copy);
    Ok(())
}
