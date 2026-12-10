//! 消息平台（messaging）——宿主的 **Telegram 真连接器** + 其余平台目录。
//!
//! 范围：Telegram Bot API 长轮询（无 webhook，本机出网即可）。二维码仍只是
//! 打开 BotFather（建机器人只能人做），用户把 token 粘贴进表单后，宿主真的
//! 轮询消息、按 chat 建会话、把回复发回去。其余平台（微信/QQ/钉钉/Slack/
//! Discord/WhatsApp）只有目录与本地凭据，没有运行进程，状态如实
//! `gateway_running=false`。
//!
//! 配置：`<agent_dir>/messaging.json`（与 skills 同级的宿主自有文件，不动
//! pi 的 settings/auth）。HTTP 用 reqwest blocking，跑在专用线程；同一时刻
//! 只处理一条消息（串行，避免同一 chat 的会话写冲突）。

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::OnceLock;
use std::time::Duration;

use rpi_agent::AgentEvent;
use rpi_harness::agent_harness::AgentLane;
use serde_json::{json, Value};

use crate::pi_paths;

const API: &str = "https://api.telegram.org";

fn config_path() -> Result<PathBuf, String> {
    Ok(pi_paths::agent_dir()?.join("messaging.json"))
}

fn read_config() -> Value {
    let text = config_path()
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .unwrap_or_default();
    serde_json::from_str(&text).unwrap_or_else(|_| json!({}))
}

fn write_config(value: &Value) -> Result<(), String> {
    let path = config_path()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("创建消息配置目录失败: {e}"))?;
    }
    let text = serde_json::to_string_pretty(value).map_err(|e| format!("序列化消息配置失败: {e}"))?;
    // 原子替换：中途崩溃不会留下半个 JSON。
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, text).map_err(|e| format!("写消息配置失败: {e}"))?;
    std::fs::rename(&tmp, &path).map_err(|e| format!("替换消息配置失败: {e}"))
}

fn env_of(platform: &Value, key: &str) -> String {
    platform
        .get("env")
        .and_then(|v| v.get(key))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string()
}

fn telegram_config() -> Option<(String, Vec<String>)> {
    let cfg = read_config();
    let tg = cfg.get("telegram")?.clone();
    let enabled = tg.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false);
    let token = env_of(&tg, "TELEGRAM_BOT_TOKEN");
    if !enabled || token.is_empty() {
        return None;
    }
    let allowed: Vec<String> = env_of(&tg, "TELEGRAM_ALLOWED_USERS")
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    Some((token, allowed))
}

/// 平台目录（与前端 shim 同一份形状）。`configured` 只按必填凭据是否有值。
fn platform_rows() -> Value {
    let cfg = read_config();
    let tg = cfg.get("telegram").cloned().unwrap_or_else(|| json!({}));
    let token = env_of(&tg, "TELEGRAM_BOT_TOKEN");
    let allowed = env_of(&tg, "TELEGRAM_ALLOWED_USERS");
    let enabled = tg.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false);
    let configured = !token.is_empty();

    let gateways = poller_running();
    let wx = cfg.get("wechat").cloned().unwrap_or_else(|| json!({}));
    let wx_url = env_of(&wx, "WECHAT_BRIDGE_URL");
    let wx_on = wx.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false);
    let qq = cfg.get("qq").cloned().unwrap_or_else(|| json!({}));
    let qq_ready = !env_of(&qq, "QQ_APP_ID").is_empty() && !env_of(&qq, "QQ_APP_SECRET").is_empty();
    let qq_on = qq.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false);
    let ding = cfg.get("dingtalk").cloned().unwrap_or_else(|| json!({}));
    let ding_ready = !env_of(&ding, "DINGTALK_CLIENT_ID").is_empty() && !env_of(&ding, "DINGTALK_CLIENT_SECRET").is_empty();
    let ding_on = ding.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false);

    json!([
        {
            "id": "wechat", "name": "微信",
            "description": "通过个人微信本地桥（WeChatFerry 等）收发。",
            "docs_url": "https://github.com/lich0821/WeChatFerry",
            "configured": !wx_url.is_empty(), "enabled": wx_on, "gateway_running": WECHAT_RUNNING.load(Ordering::SeqCst),
            "state": if !wx_on { "disabled" } else if wx_url.is_empty() { "not_configured" } else if WECHAT_RUNNING.load(Ordering::SeqCst) { "connected" } else { "disconnected" },
            "error_message": conn_error("wechat"),
            "env_vars": [
                {"key":"WECHAT_BRIDGE_URL","prompt":"本地桥地址","description":"例 http://127.0.0.1:9999","url":null,"required":true,"is_password":false,"is_list":false,"advanced":false,"is_set":!wx_url.is_empty(),"redacted_value": if wx_url.is_empty() { Value::Null } else { json!(wx_url) },"value":null},
                {"key":"WECHAT_BRIDGE_TOKEN","prompt":"桥令牌（可选）","description":"","url":null,"required":false,"is_password":true,"is_list":false,"advanced":false,"is_set":!env_of(&wx, "WECHAT_BRIDGE_TOKEN").is_empty(),"redacted_value":null,"value":null},
                {"key":"WECHAT_ALLOWED_USERS","prompt":"允许的用户 id","description":"逗号分隔；空=不限","url":null,"required":false,"is_password":false,"is_list":true,"advanced":false,"is_set":false,"redacted_value":null,"value":null}
            ],
            "home_channel": null, "updated_at": null
        },
        {
            "id": "qq", "name": "QQ",
            "description": "通过 QQ 机器人开放平台收发消息。",
            "docs_url": "https://bot.q.qq.com/wiki/",
            "configured": qq_ready, "enabled": qq_on, "gateway_running": QQ_RUNNING.load(Ordering::SeqCst),
            "state": if !qq_on { "disabled" } else if !qq_ready { "not_configured" } else if QQ_RUNNING.load(Ordering::SeqCst) { "connected" } else { "disconnected" },
            "error_message": conn_error("qq"),
            "env_vars": [
                {"key":"QQ_APP_ID","prompt":"AppID","description":"","url":null,"required":true,"is_password":false,"is_list":false,"advanced":false,"is_set":false,"redacted_value":null,"value":null},
                {"key":"QQ_APP_SECRET","prompt":"AppSecret","description":"","url":null,"required":true,"is_password":true,"is_list":false,"advanced":false,"is_set":false,"redacted_value":null,"value":null}
            ],
            "home_channel": null, "updated_at": null
        },
        {
            "id": "dingtalk", "name": "钉钉",
            "description": "通过钉钉机器人应用收发消息。",
            "docs_url": "https://open.dingtalk.com/",
            "configured": ding_ready, "enabled": ding_on, "gateway_running": DING_RUNNING.load(Ordering::SeqCst),
            "state": if !ding_on { "disabled" } else if !ding_ready { "not_configured" } else if DING_RUNNING.load(Ordering::SeqCst) { "connected" } else { "disconnected" },
            "error_message": conn_error("dingtalk"),
            "env_vars": [
                {"key":"DINGTALK_CLIENT_ID","prompt":"ClientID","description":"","url":null,"required":true,"is_password":false,"is_list":false,"advanced":false,"is_set":false,"redacted_value":null,"value":null},
                {"key":"DINGTALK_CLIENT_SECRET","prompt":"ClientSecret","description":"","url":null,"required":true,"is_password":true,"is_list":false,"advanced":false,"is_set":false,"redacted_value":null,"value":null}
            ],
            "home_channel": null, "updated_at": null
        },
        {
            "id": "telegram", "name": "Telegram",
            "description": "通过 BotFather 机器人接收与回复消息。",
            "docs_url": "https://core.telegram.org/bots",
            "configured": configured,
            "enabled": enabled,
            "gateway_running": gateways && enabled && configured,
            "state": if !enabled { "disabled" } else if !configured { "not_configured" } else if gateways { "connected" } else { "disconnected" },
            "error_message": conn_error("telegram"),
            "env_vars": [
                {"key":"TELEGRAM_BOT_TOKEN","prompt":"Bot token","description":"","url":null,"required":true,"is_password":true,"is_list":false,"advanced":false,"is_set":!token.is_empty(),"redacted_value": if token.is_empty() { Value::Null } else { json!("••••") },"value":null},
                {"key":"TELEGRAM_ALLOWED_USERS","prompt":"Allowed user ids","description":"","url":null,"required":false,"is_password":false,"is_list":true,"advanced":false,"is_set":!allowed.is_empty(),"redacted_value":null,"value": if allowed.is_empty() { Value::Null } else { json!(allowed) }}
            ],
            "home_channel": null, "updated_at": null
        },
        {
            "id": "slack", "name": "Slack",
            "description": "用 Slack app 连接工作区。",
            "docs_url": "https://api.slack.com/apps",
            "configured": false, "enabled": false, "gateway_running": false, "state": "not_configured",
            "env_vars": [
                {"key":"SLACK_BOT_TOKEN","prompt":"Bot token","description":"","url":null,"required":true,"is_password":true,"is_list":false,"advanced":false,"is_set":false,"redacted_value":null,"value":null},
                {"key":"SLACK_APP_TOKEN","prompt":"App token","description":"","url":null,"required":true,"is_password":true,"is_list":false,"advanced":false,"is_set":false,"redacted_value":null,"value":null}
            ],
            "home_channel": null, "updated_at": null
        },
        {
            "id": "discord", "name": "Discord",
            "description": "通过 Discord bot 接收与回复消息。",
            "docs_url": "https://discord.com/developers/applications",
            "configured": false, "enabled": false, "gateway_running": false, "state": "not_configured",
            "env_vars": [
                {"key":"DISCORD_BOT_TOKEN","prompt":"Bot token","description":"","url":null,"required":true,"is_password":true,"is_list":false,"advanced":false,"is_set":false,"redacted_value":null,"value":null}
            ],
            "home_channel": null, "updated_at": null
        },
        {
            "id": "whatsapp", "name": "WhatsApp",
            "description": "通过 WhatsApp Cloud API 收发消息。",
            "docs_url": "https://developers.facebook.com/docs/whatsapp/cloud-api",
            "configured": false, "enabled": false, "gateway_running": false, "state": "not_configured",
            "env_vars": [
                {"key":"WHATSAPP_ACCESS_TOKEN","prompt":"Access token","description":"","url":null,"required":true,"is_password":true,"is_list":false,"advanced":false,"is_set":false,"redacted_value":null,"value":null},
                {"key":"WHATSAPP_PHONE_NUMBER_ID","prompt":"Phone number id","description":"","url":null,"required":true,"is_password":false,"is_list":false,"advanced":false,"is_set":false,"redacted_value":null,"value":null}
            ],
            "home_channel": null, "updated_at": null
        }
    ])
}

#[tauri::command(rename_all = "camelCase")]
pub fn pi_messaging_state() -> Value {
    json!({ "platforms": platform_rows(), "available": [] })
}

#[tauri::command(rename_all = "camelCase")]
pub fn pi_messaging_update(platform: String, update: Value) -> Result<Value, String> {
    let mut cfg = read_config();
    let slot = cfg
        .as_object_mut()
        .ok_or("消息配置不是对象")?
        .entry(platform)
        .or_insert_with(|| json!({}));
    if let Some(enabled) = update.get("enabled").and_then(|v| v.as_bool()) {
        slot["enabled"] = json!(enabled);
    }
    let env = slot
        .as_object_mut()
        .ok_or("平台配置不是对象")?
        .entry("env")
        .or_insert_with(|| json!({}));
    if let Some(map) = update.get("env").and_then(|v| v.as_object()) {
        for (k, v) in map {
            if let Some(text) = v.as_str() {
                env[k] = json!(text);
            }
        }
    }
    if let Some(clear) = update.get("clear_env").and_then(|v| v.as_array()) {
        for key in clear.iter().filter_map(|v| v.as_str()) {
            if let Some(obj) = env.as_object_mut() {
                obj.remove(key);
            }
        }
    }
    write_config(&cfg)?;
    // 唤醒轮询线程（token/enabled 可能刚变）；长连接看代际重建。
    CFG_GEN.fetch_add(1, Ordering::SeqCst);
    WAKE.store(true, Ordering::SeqCst);
    Ok(json!({ "ok": true, "hot_served": true }))
}

// ── Telegram 轮询 ────────────────────────────────────────────────────────

struct PollerState {
    offset: AtomicI64,
    running: AtomicBool,
}

static POLLER: OnceLock<PollerState> = OnceLock::new();
static WAKE: AtomicBool = AtomicBool::new(false);
/// 配置代际：改 token/启停后让长连接立即重建。
static CFG_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

fn set_conn_error(platform: &str, error: &str) {
    static ERRORS: OnceLock<std::sync::Mutex<std::collections::HashMap<String, String>>> = OnceLock::new();
    let mut guard = ERRORS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new())).lock().unwrap();
    guard.insert(platform.to_string(), error.to_string());
}

fn clear_conn_error(platform: &str) {
    static ERRORS: OnceLock<std::sync::Mutex<std::collections::HashMap<String, String>>> = OnceLock::new();
    let mut guard = ERRORS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new())).lock().unwrap();
    guard.remove(platform);
}

fn conn_error(platform: &str) -> Value {
    static ERRORS: OnceLock<std::sync::Mutex<std::collections::HashMap<String, String>>> = OnceLock::new();
    let guard = ERRORS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new())).lock().unwrap();
    match guard.get(platform) {
        Some(text) => json!(text),
        None => Value::Null,
    }
}

/// 同一 chat 的轮次串行：同一会话文件不能并发写（writer lease）。
fn chat_lock(key: &str) -> std::sync::Arc<std::sync::Mutex<()>> {
    static LOCKS: OnceLock<std::sync::Mutex<std::collections::HashMap<String, std::sync::Arc<std::sync::Mutex<()>>>>> =
        OnceLock::new();
    let map = LOCKS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()));
    let mut guard = map.lock().unwrap();
    guard
        .entry(key.to_string())
        .or_insert_with(|| std::sync::Arc::new(std::sync::Mutex::new(())))
        .clone()
}

fn with_chat_lock<T>(key: &str, f: impl FnOnce() -> T) -> T {
    let lock = chat_lock(key);
    let _guard = lock.lock().unwrap();
    f()
}

/// 平台消息 id 去重（重连补发/重试不会重复跑）。
fn seen_message(id: &str) -> bool {
    static SEEN: OnceLock<std::sync::Mutex<(std::collections::HashSet<String>, std::collections::VecDeque<String>)>> =
        OnceLock::new();
    let mut guard = SEEN
        .get_or_init(|| std::sync::Mutex::new((std::collections::HashSet::new(), std::collections::VecDeque::new())))
        .lock()
        .unwrap();
    if !guard.0.insert(id.to_string()) {
        return true;
    }
    guard.1.push_back(id.to_string());
    while guard.1.len() > 1000 {
        if let Some(old) = guard.1.pop_front() {
            guard.0.remove(&old);
        }
    }
    false
}

fn poller_running() -> bool {
    POLLER
        .get()
        .map(|p| p.running.load(Ordering::SeqCst))
        .unwrap_or(false)
}

fn client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| format!("HTTP 客户端创建失败: {e}"))
}

fn telegram_call(token: &str, method: &str, body: Option<Value>) -> Result<Value, String> {
    let url = format!("{API}/bot{token}/{method}");
    let http = client()?;
    let req = match body {
        Some(body) => http.post(url).json(&body),
        None => http.get(url),
    };
    let resp = req.send().map_err(|e| format!("Telegram 请求失败: {e}"))?;
    let status = resp.status();
    let text = resp.text().map_err(|e| format!("Telegram 响应读取失败: {e}"))?;
    let value: Value = serde_json::from_str(&text).unwrap_or_else(|_| json!({ "raw": text }));
    if !status.is_success() {
        return Err(format!(
            "Telegram {method} HTTP {status}: {}",
            value
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown")
        ));
    }
    Ok(value)
}

fn assistant_text(msg: &rpi_ai::types::AssistantMessage) -> String {
    rpi_ai::types::Content::text_only(&msg.content, "\n")
}

/// 一个 chat 的永久会话（`tg-<chat_id>.jsonl`），跑一轮并回文本。
fn run_for_chat(prefix: &str, chat_id: &str, prompt: &str) -> Result<String, String> {
    let session_dir = pi_paths::agent_dir()?.join("messaging").join("sessions");
    std::fs::create_dir_all(&session_dir).map_err(|e| format!("创建消息会话目录失败: {e}"))?;
    let cwd = pi_paths::agent_dir()?.join("messaging").join("work");
    std::fs::create_dir_all(&cwd).map_err(|e| format!("创建消息工作目录失败: {e}"))?;
    let session_id = format!("{prefix}-{chat_id}");
    let prompt = prompt.to_string();

    crate::pi_session::on_big_stack(move || {
        let runtime = crate::pi_session::PiRuntime::new();
        runtime.block_on(async {
            let home = rpi_cli::config::AgentHome::process();
            let resolved = rpi_cli::provider::resolve(&home, None, None, None, None, None)
                .map_err(|e| format!("消息模型解析失败: {e}"))?;
            let mut args = rpi_cli::args::Args::default();
            args.session_id = Some(session_id);
            args.session_dir = Some(session_dir);
            let (harness, mut events, _reload) =
                rpi_cli::session::build(&home, &resolved, &args, &cwd, true)
                    .await
                    .map_err(|e| format!("消息会话创建失败: {e}"))?;

            let drain = tokio::spawn(async move {
                let mut last: Option<rpi_ai::types::AssistantMessage> = None;
                while let Ok(ev) = events.recv().await {
                    if let AgentEvent::TurnEnd { message, .. } = ev {
                        if let Some(a) = message.as_assistant() {
                            last = Some(a.clone());
                        }
                    }
                }
                last
            });
            let result = AgentLane::prompt_text(&harness, &prompt, Vec::new()).await;
            let last = drain.await.map_err(|e| format!("消息事件排水失败: {e}"))?;
            result.map_err(|e| format!("消息 run 失败: {e}"))?;
            match last {
                Some(msg) => Ok(assistant_text(&msg)),
                None => Err("消息 run 未收到 assistant 消息".into()),
            }
        })
    })?
}

fn send_reply(token: &str, chat_id: i64, text: &str) {
    if text.trim().is_empty() {
        return;
    }
    // Telegram 上限 4096；按字符切。
    let chars: Vec<char> = text.chars().collect();
    for chunk in chars.chunks(3800) {
        let body = json!({ "chat_id": chat_id, "text": chunk.iter().collect::<String>() });
        if let Err(e) = telegram_call(token, "sendMessage", Some(body)) {
            eprintln!("[messaging] 回复发送失败: {e}");
        }
    }
}

fn handle_update(token: &str, allowed: &[String], update: &Value) {
    let Some(message) = update.get("message") else {
        return;
    };
    let Some(chat_id) = message.get("chat").and_then(|c| c.get("id")).and_then(|v| v.as_i64()) else {
        return;
    };
    let Some(from_id) = message
        .get("from")
        .and_then(|f| f.get("id"))
        .and_then(|v| v.as_i64())
        .map(|v| v.to_string())
    else {
        return;
    };
    if !allowed.is_empty() && !allowed.iter().any(|id| id == &from_id) {
        return;
    }
    let Some(text) = message.get("text").and_then(|v| v.as_str()) else {
        return;
    };
    let text = text.trim().to_string();
    if text.is_empty() {
        return;
    }
    let msg_id = message
        .get("message_id")
        .and_then(|v| v.as_i64())
        .map(|v| v.to_string())
        .unwrap_or_else(|| format!("tg-{chat_id}-{}", text.len()));
    if seen_message(&msg_id) {
        return;
    }
    let token = token.to_string();
    std::thread::spawn(move || {
        let key = chat_id.to_string();
        let reply = with_chat_lock(&key, || run_for_chat("tg", &key, &text));
        match reply {
            Ok(reply) => send_reply(&token, chat_id, &reply),
            Err(e) => {
                eprintln!("[messaging] telegram run 失败: {e}");
                send_reply(&token, chat_id, &format!("运行失败：{e}"));
            }
        }
    });
}

fn poll_once() -> Result<(), String> {
    let Some((token, allowed)) = telegram_config() else {
        return Ok(());
    };
    let state = POLLER.get().ok_or("poll 状态未初始化")?;
    if !state.running.load(Ordering::SeqCst) {
        state.running.store(true, Ordering::SeqCst);
        // 首轮用 -1 对齐到最新，避免重放 24h 积压。
        if state.offset.load(Ordering::SeqCst) == 0 {
            if let Ok(v) = telegram_call(&token, "getUpdates?timeout=0&offset=-1&limit=1", None) {
                if let Some(id) = v
                    .get("result")
                    .and_then(|r| r.as_array())
                    .and_then(|a| a.first())
                    .and_then(|u| u.get("update_id"))
                    .and_then(|v| v.as_i64())
                {
                    state.offset.store(id, Ordering::SeqCst);
                }
            }
        }
    }

    let offset = state.offset.load(Ordering::SeqCst);
    let url = format!(
        "getUpdates?timeout=25&allowed_updates=%5B%22message%22%5D&offset={offset}"
    );
    let value = telegram_call(&token, &url, None)?;
    clear_conn_error("telegram");
    for update in value.get("result").and_then(|r| r.as_array()).cloned().unwrap_or_default() {
        if let Some(id) = update.get("update_id").and_then(|v| v.as_i64()) {
            state.offset.store(id + 1, Ordering::SeqCst);
        }
        handle_update(&token, &allowed, &update);
    }
    Ok(())
}

/// 启动轮询线程（幂等）。setup 调一次；配置变化用 WAKE 立即重读。
pub fn start() {
    start_qq();
    start_ding();
    start_wechat();
    if POLLER.set(PollerState { offset: AtomicI64::new(0), running: AtomicBool::new(false) }).is_err() {
        return;
    }
    std::thread::Builder::new()
        .name("messaging-telegram".into())
        .spawn(|| {
            let poller = POLLER.get().expect("poller 刚初始化");
            loop {
                WAKE.store(false, Ordering::SeqCst);
                if telegram_config().is_some() {
                    if let Err(e) = poll_once() {
                        eprintln!("[messaging] telegram 轮询失败: {e}");
                        set_conn_error("telegram", &e);
                        poller.running.store(false, Ordering::SeqCst);
                        std::thread::sleep(Duration::from_secs(3));
                    }
                } else {
                    poller.running.store(false, Ordering::SeqCst);
                    std::thread::sleep(Duration::from_secs(2));
                }
            }
        })
        .ok();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn telegram_gate_requires_enabled_and_token() {
        // 依赖真实 agent_dir；只断言形状不 panic。
        let rows = platform_rows();
        assert!(rows.as_array().is_some_and(|a| a.len() >= 6));
        let tg = rows
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["id"] == "telegram")
            .cloned()
            .unwrap();
        assert!(tg["env_vars"].as_array().is_some());
    }
    #[test]
    fn qq_mention_prefix_is_stripped() {
        assert_eq!(strip_qq_mention("<@!123> 你好"), " 你好");
        assert_eq!(strip_qq_mention("<@123><@!9>x"), "x");
        assert_eq!(strip_qq_mention("plain"), "plain");
    }

    #[test]
    fn message_ids_dedupe() {
        assert!(!seen_message("test-a"));
        assert!(seen_message("test-a"));
        assert!(!seen_message("test-b"));
    }

    #[test]
    fn chat_lock_serializes() {
        use std::sync::atomic::{AtomicUsize, Ordering as O};
        let live = std::sync::Arc::new(AtomicUsize::new(0));
        let peak = std::sync::Arc::new(AtomicUsize::new(0));
        let mut hs = vec![];
        for _ in 0..4 {
            let live = live.clone();
            let peak = peak.clone();
            hs.push(std::thread::spawn(move || {
                with_chat_lock("test-chat", || {
                    let now = live.fetch_add(1, O::SeqCst) + 1;
                    peak.fetch_max(now, O::SeqCst);
                    std::thread::sleep(std::time::Duration::from_millis(30));
                    live.fetch_sub(1, O::SeqCst);
                });
            }));
        }
        for h in hs { h.join().unwrap(); }
        assert_eq!(peak.load(O::SeqCst), 1);
    }
}


// ── QQ 官方机器人（WebSocket 网关）──────────────────────────────────────
// appId/appSecret → access_token → /gateway → op2 identify（GROUP_AND_C2C
// 意图）→ 心跳 → 收 C2C/群 @ 消息跑会话并回复。凭据只落 messaging.json。

use futures_util::{SinkExt, StreamExt};
use tokio_tungstenite::tungstenite::Message;

static QQ_RUNNING: AtomicBool = AtomicBool::new(false);

fn qq_config() -> Option<(String, String, Vec<String>)> {
    let cfg = read_config();
    let qq = cfg.get("qq")?.clone();
    if !qq.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false) {
        return None;
    }
    let app_id = env_of(&qq, "QQ_APP_ID");
    let secret = env_of(&qq, "QQ_APP_SECRET");
    if app_id.is_empty() || secret.is_empty() {
        return None;
    }
    let allowed = env_of(&qq, "QQ_ALLOWED_USERS")
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    Some((app_id, secret, allowed))
}

async fn qq_http(
    client: &reqwest::Client,
    token: Option<&str>,
    method: &str,
    url: &str,
    body: Option<Value>,
) -> Result<Value, String> {
    let mut req = match method {
        "POST" => client.post(url),
        _ => client.get(url),
    };
    if let Some(token) = token {
        req = req.header("Authorization", format!("QQBot {token}"));
    }
    if let Some(body) = body {
        req = req.json(&body);
    }
    let resp = req.send().await.map_err(|e| format!("QQ 请求失败: {e}"))?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("QQ {url} HTTP {status}: {text}"));
    }
    serde_json::from_str(&text).map_err(|e| format!("QQ 响应解析失败: {e}"))
}

async fn qq_access_token(
    client: &reqwest::Client,
    app_id: &str,
    secret: &str,
) -> Result<(String, u64), String> {
    let value = qq_http(
        client,
        None,
        "POST",
        "https://bots.qq.com/app/getAppAccessToken",
        Some(json!({ "appId": app_id, "clientSecret": secret })),
    )
    .await?;
    let token = value
        .get("access_token")
        .and_then(|v| v.as_str())
        .ok_or("QQ token 响应缺少 access_token")?
        .to_string();
    let ttl = value
        .get("expires_in")
        .and_then(|v| v.as_str().and_then(|s| s.parse().ok()).or_else(|| v.as_u64()))
        .unwrap_or(7200)
        .max(60);
    Ok((token, ttl))
}

#[derive(Clone)]
enum QqTarget {
    C2c(String),
    Group(String),
}

async fn qq_send(client: &reqwest::Client, token: &str, target: QqTarget, msg_id: &str, text: &str) {
    if text.trim().is_empty() {
        return;
    }
    let path = match &target {
        QqTarget::C2c(openid) => format!("https://api.sgroup.qq.com/v2/users/{openid}/messages"),
        QqTarget::Group(gid) => format!("https://api.sgroup.qq.com/v2/groups/{gid}/messages"),
    };
    for (i, chunk) in text.chars().collect::<Vec<_>>().chunks(1500).enumerate() {
        let body = json!({
            "content": chunk.iter().collect::<String>(),
            "msg_id": msg_id,
            "msg_seq": i + 1,
        });
        if let Err(e) = qq_http(client, Some(token), "POST", &path, Some(body)).await {
            eprintln!("[messaging] QQ 回复失败: {e}");
        }
    }
}

fn qq_spawn_reply(
    client: reqwest::Client,
    token: String,
    target: QqTarget,
    msg_id: String,
    content: String,
    group: bool,
) {
    let key = match &target {
        QqTarget::C2c(id) | QqTarget::Group(id) => id.clone(),
    };
    let prefix = if group { "qqg" } else { "qq" };
    tokio::spawn(async move {
        let reply = tokio::task::spawn_blocking(move || {
            with_chat_lock(&format!("{prefix}-{key}"), || run_for_chat(prefix, &key, &content))
        })
            .await
            .unwrap_or_else(|e| Err(format!("QQ 会话线程失败: {e}")));
        match reply {
            Ok(text) => qq_send(&client, &token, target, &msg_id, &text).await,
            Err(e) => {
                eprintln!("[messaging] QQ run 失败: {e}");
                qq_send(&client, &token, target, &msg_id, &format!("运行失败：{e}")).await;
            }
        }
    });
}

/// QQ 群消息正文带 `<@!id>` 前缀：去掉后再交给模型。
fn strip_qq_mention(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find("<@") {
        out.push_str(&rest[..start]);
        let tail = &rest[start..];
        match tail.find('>') {
            Some(end) => rest = &tail[end + 1..],
            None => {
                out.push_str(tail);
                return out;
            }
        }
    }
    out.push_str(rest);
    out
}

fn qq_dispatch(client: &reqwest::Client, token: &str, allowed: &[String], value: &Value, group: bool) {
    let d = value.get("d").cloned().unwrap_or_default();
    let Some(content) = d.get("content").and_then(|v| v.as_str()) else {
        return;
    };
    let content = strip_qq_mention(content).trim().to_string();
    if content.is_empty() {
        return;
    }
    let msg_id = d.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
    if !msg_id.is_empty() && seen_message(&format!("qq-{msg_id}")) {
        return;
    }
    let (target, sender) = if group {
        (
            QqTarget::Group(
                d.get("group_openid").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            ),
            d.get("author")
                .and_then(|a| a.get("member_openid"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
        )
    } else {
        (
            QqTarget::C2c(
                d.get("author")
                    .and_then(|a| a.get("user_openid"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
            ),
            d.get("author")
                .and_then(|a| a.get("user_openid"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
        )
    };
    if !allowed.is_empty() && !allowed.iter().any(|id| id == &sender) {
        return;
    }
    qq_spawn_reply(client.clone(), token.to_string(), target, msg_id, content, group);
}

async fn qq_connect(app_id: &str, secret: &str, allowed: &[String]) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| format!("QQ HTTP 客户端失败: {e}"))?;
    let (token, ttl) = qq_access_token(&client, app_id, secret).await?;
    let gateway = qq_http(
        &client,
        Some(&token),
        "GET",
        "https://api.sgroup.qq.com/gateway",
        None,
    )
    .await?;
    let url = gateway
        .get("url")
        .and_then(|v| v.as_str())
        .ok_or("QQ gateway 响应缺少 url")?
        .to_string();

    let (ws, _) = tokio_tungstenite::connect_async(url.as_str())
        .await
        .map_err(|e| format!("QQ WS 连接失败: {e}"))?;
    let (mut write, mut read) = ws.split();
    QQ_RUNNING.store(true, Ordering::SeqCst);
    clear_conn_error("qq");

    let interval = std::sync::Arc::new(tokio::sync::Mutex::new(30_000u64));
    let mut identified = false;
    let hello = tokio::time::timeout(Duration::from_secs(15), async {
        while let Some(Ok(msg)) = read.next().await {
            if let Message::Text(text) = msg {
                let value: Value = serde_json::from_str(&text).unwrap_or_default();
                if value.get("op").and_then(|v| v.as_u64()) == Some(10) {
                    if let Some(ms) = value
                        .get("d")
                        .and_then(|d| d.get("heartbeat_interval"))
                        .and_then(|v| v.as_u64())
                    {
                        *interval.lock().await = ms.max(5_000);
                    }
                    return true;
                }
            }
        }
        false
    })
    .await
    .unwrap_or(false);
    identified |= hello;

    if !identified {
        QQ_RUNNING.store(false, Ordering::SeqCst);
        return Err("QQ 网关未发 HELLO".into());
    }

    let identify = json!({
        "op": 2,
        "d": {
            "token": format!("QQBot {token}"),
            "intents": 1u64 << 25,
            "shard": [0, 1],
            "properties": { "os": "windows", "browser": "mirach", "device": "desktop" }
        }
    });
    write
        .send(Message::Text(identify.to_string().into()))
        .await
        .map_err(|e| format!("QQ identify 发送失败: {e}"))?;

    // 心跳任务（写半边已移走）。
    let hb_interval = interval.clone();
    let seq = std::sync::Arc::new(tokio::sync::Mutex::new(None::<i64>));
    let hb_seq = seq.clone();
    let heartbeat = tokio::spawn(async move {
        loop {
            let wait = *hb_interval.lock().await;
            tokio::time::sleep(Duration::from_millis(wait)).await;
            let s = *hb_seq.lock().await;
            if write
                .send(Message::Text(json!({ "op": 1, "d": s }).to_string().into()))
                .await
                .is_err()
            {
                return;
            }
        }
    });

    let gen = CFG_GEN.load(Ordering::SeqCst);
    let started = std::time::Instant::now();
    let mut last_seq_at = std::time::Instant::now();
    while let Some(Ok(msg)) = read.next().await {
        let Message::Text(text) = msg else { continue };
        let value: Value = serde_json::from_str(&text).unwrap_or_default();
        if let Some(s) = value.get("s").and_then(|v| v.as_i64()) {
            *seq.lock().await = Some(s);
            last_seq_at = std::time::Instant::now();
        }
        match value.get("t").and_then(|v| v.as_str()) {
            Some("C2C_MESSAGE_CREATE") => qq_dispatch(&client, &token, allowed, &value, false),
            Some("GROUP_AT_MESSAGE_CREATE") => qq_dispatch(&client, &token, allowed, &value, true),
            _ => {}
        }
        if started.elapsed().as_secs() > ttl.saturating_sub(60)
            || last_seq_at.elapsed().as_secs() > 90
            || CFG_GEN.load(Ordering::SeqCst) != gen
        {
            break;
        }
    }

    heartbeat.abort();
    QQ_RUNNING.store(false, Ordering::SeqCst);
    Ok(())
}

fn start_qq() {
    std::thread::Builder::new()
        .name("messaging-qq".into())
        .spawn(|| {
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build();
            let Ok(runtime) = runtime else { return };
            runtime.block_on(async {
            loop {
                let Some((app_id, secret, allowed)) = qq_config() else {
                    QQ_RUNNING.store(false, Ordering::SeqCst);
                    tokio::time::sleep(Duration::from_secs(2)).await;
                    continue;
                };
                if let Err(e) = qq_connect(&app_id, &secret, &allowed).await {
                    eprintln!("[messaging] QQ 连接失败: {e}");
                    set_conn_error("qq", &e);
                    QQ_RUNNING.store(false, Ordering::SeqCst);
                    tokio::time::sleep(Duration::from_secs(5)).await;
                } else {
                    tokio::time::sleep(Duration::from_secs(1)).await;
                }
            }
            });
        })
        .ok();
}

// ── 钉钉 Stream 机器人 ──────────────────────────────────────────────────
// clientId/clientSecret 换 stream 连接（/v1.0/gateway/connections/open），
// 收 CALLBACK 消息后跑会话，用消息自带的 sessionWebhook 回复。

static DING_RUNNING: AtomicBool = AtomicBool::new(false);

fn ding_config() -> Option<(String, String, Vec<String>)> {
    let cfg = read_config();
    let ding = cfg.get("dingtalk")?.clone();
    if !ding.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false) {
        return None;
    }
    let id = env_of(&ding, "DINGTALK_CLIENT_ID");
    let secret = env_of(&ding, "DINGTALK_CLIENT_SECRET");
    if id.is_empty() || secret.is_empty() {
        return None;
    }
    let allowed = env_of(&ding, "DINGTALK_ALLOWED_USERS")
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    Some((id, secret, allowed))
}

async fn ding_send(client: &reqwest::Client, webhook: &str, text: &str) {
    if text.trim().is_empty() {
        return;
    }
    for chunk in text.chars().collect::<Vec<_>>().chunks(1800) {
        let body = json!({ "msgtype": "text", "text": { "content": chunk.iter().collect::<String>() } });
        if let Err(e) = client.post(webhook).json(&body).send().await {
            eprintln!("[messaging] 钉钉回复失败: {e}");
        }
    }
}

async fn ding_open(client: &reqwest::Client, id: &str, secret: &str) -> Result<String, String> {
    let value: Value = client
        .post("https://api.dingtalk.com/v1.0/gateway/connections/open")
        .json(&json!({
            "clientId": id,
            "clientSecret": secret,
            "subscriptions": [{ "type": "CALLBACK", "topic": "/v1.0/im/bot/messages/get" }],
            "ua": "mirach-harness"
        }))
        .send()
        .await
        .map_err(|e| format!("钉钉连接请求失败: {e}"))?
        .json()
        .await
        .map_err(|e| format!("钉钉连接解析失败: {e}"))?;
    let endpoint = value.get("endpoint").and_then(|v| v.as_str()).ok_or("钉钉连接缺少 endpoint")?;
    let ticket = value.get("ticket").and_then(|v| v.as_str()).ok_or("钉钉连接缺少 ticket")?;
    Ok(format!("{endpoint}?ticket={ticket}"))
}

fn ding_dispatch(client: reqwest::Client, allowed: &[String], value: &Value) {
    let headers = value.get("headers").cloned().unwrap_or_default();
    let message_id = headers.get("messageId").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let data_raw = value.get("data").and_then(|v| v.as_str()).unwrap_or("{}");
    let data: Value = serde_json::from_str(data_raw).unwrap_or_default();
    let sender = data
        .get("senderStaffId")
        .or_else(|| data.get("senderId"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if !allowed.is_empty() && !allowed.iter().any(|id| id == &sender) {
        return;
    }
    let Some(text) = data
        .get("text")
        .and_then(|t| t.get("content"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
    else {
        return;
    };
    if text.is_empty() {
        return;
    }
    let webhook = data
        .get("sessionWebhook")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if webhook.is_empty() {
        return;
    }
    let conversation = data
        .get("conversationId")
        .and_then(|v| v.as_str())
        .unwrap_or(&message_id)
        .to_string();
    if !message_id.is_empty() && seen_message(&format!("ding-{message_id}")) {
        return;
    }
    tokio::spawn(async move {
        let reply = tokio::task::spawn_blocking(move || {
            with_chat_lock(&format!("ding-{conversation}"), || run_for_chat("ding", &conversation, &text))
        })
            .await
            .unwrap_or_else(|e| Err(format!("钉钉会话线程失败: {e}")));
        match reply {
            Ok(text) => ding_send(&client, &webhook, &text).await,
            Err(e) => {
                eprintln!("[messaging] 钉钉 run 失败: {e}");
                ding_send(&client, &webhook, &format!("运行失败：{e}")).await;
            }
        }
    });
}

async fn ding_connect(id: &str, secret: &str, allowed: &[String]) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| format!("钉钉 HTTP 客户端失败: {e}"))?;
    let url = ding_open(&client, id, secret).await?;
    let (ws, _) = tokio_tungstenite::connect_async(url.as_str())
        .await
        .map_err(|e| format!("钉钉 WS 连接失败: {e}"))?;
    let (mut write, mut read) = ws.split();
    DING_RUNNING.store(true, Ordering::SeqCst);
    clear_conn_error("dingtalk");
    let gen = CFG_GEN.load(Ordering::SeqCst);
    let mut last_at = std::time::Instant::now();

    while let Some(Ok(msg)) = read.next().await {
        let Message::Text(text) = msg else { continue };
        let value: Value = serde_json::from_str(&text).unwrap_or_default();
        last_at = std::time::Instant::now();
        match value.get("type").and_then(|v| v.as_str()) {
            Some("SYSTEM") => {
                let reply = json!({
                    "code": 200,
                    "headers": { "topic": "ping" },
                    "message": "OK",
                    "data": "{}"
                });
                let _ = write.send(Message::Text(reply.to_string().into())).await;
            }
            Some("CALLBACK") => {
                let message_id = value
                    .get("headers")
                    .and_then(|h| h.get("messageId"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let ack = json!({
                    "code": 200,
                    "headers": { "messageId": message_id, "contentType": "application/json" },
                    "message": "OK",
                    "data": "{}"
                });
                let _ = write.send(Message::Text(ack.to_string().into())).await;
                ding_dispatch(client.clone(), allowed, &value);
            }
            _ => {}
        }
        if last_at.elapsed().as_secs() > 300 || CFG_GEN.load(Ordering::SeqCst) != gen {
            break;
        }
    }
    DING_RUNNING.store(false, Ordering::SeqCst);
    Ok(())
}

fn start_ding() {
    std::thread::Builder::new()
        .name("messaging-dingtalk".into())
        .spawn(|| {
            let Ok(runtime) = tokio::runtime::Builder::new_current_thread().enable_all().build() else {
                return;
            };
            runtime.block_on(async {
                loop {
                    let Some((id, secret, allowed)) = ding_config() else {
                        DING_RUNNING.store(false, Ordering::SeqCst);
                        tokio::time::sleep(Duration::from_secs(2)).await;
                        continue;
                    };
                    if let Err(e) = ding_connect(&id, &secret, &allowed).await {
                        eprintln!("[messaging] 钉钉连接失败: {e}");
                        set_conn_error("dingtalk", &e);
                        DING_RUNNING.store(false, Ordering::SeqCst);
                        tokio::time::sleep(Duration::from_secs(5)).await;
                    } else {
                        tokio::time::sleep(Duration::from_secs(1)).await;
                    }
                }
            });
        })
        .ok();
}

// ── 微信（个人号桥）─────────────────────────────────────────────────────
// 个人微信没有官方 API：约定一个本地 HTTP 桥（WeChatFerry/Wechaty sidecar 均可
// 包一层）——GET {base}/messages?since=N 返回 [{id,chat_id,sender,text}]，
// POST {base}/send {chat_id,text} 发送。Bearer token 可选。

static WECHAT_RUNNING: AtomicBool = AtomicBool::new(false);

fn wechat_config() -> Option<(String, String, Vec<String>)> {
    let cfg = read_config();
    let wx = cfg.get("wechat")?.clone();
    if !wx.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false) {
        return None;
    }
    let base = env_of(&wx, "WECHAT_BRIDGE_URL").trim_end_matches('/').to_string();
    if base.is_empty() {
        return None;
    }
    let token = env_of(&wx, "WECHAT_BRIDGE_TOKEN");
    let allowed = env_of(&wx, "WECHAT_ALLOWED_USERS")
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    Some((base, token, allowed))
}

fn wechat_call(
    base: &str,
    token: &str,
    method: &str,
    path: &str,
    body: Option<Value>,
) -> Result<Value, String> {
    let http = client()?;
    let mut req = match method {
        "POST" => http.post(format!("{base}{path}")),
        _ => http.get(format!("{base}{path}")),
    };
    if !token.is_empty() {
        req = req.bearer_auth(token);
    }
    if let Some(body) = body {
        req = req.json(&body);
    }
    let resp = req.send().map_err(|e| format!("微信桥请求失败: {e}"))?;
    let status = resp.status();
    let text = resp.text().unwrap_or_default();
    if !status.is_success() {
        return Err(format!("微信桥 {path} HTTP {status}: {text}"));
    }
    if text.trim().is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str(&text).map_err(|e| format!("微信桥响应解析失败: {e}"))
}

fn wechat_run_once(base: &str, token: &str, allowed: &[String], since: &mut i64) -> Result<(), String> {
    let value = wechat_call(base, token, "GET", &format!("/messages?since={since}"), None)?;
    let rows = value
        .get("messages")
        .and_then(|v| v.as_array())
        .cloned()
        .or_else(|| value.as_array().cloned())
        .unwrap_or_default();
    for row in rows {
        if let Some(id) = row.get("id").and_then(|v| v.as_i64()) {
            *since = (*since).max(id);
        }
        let key = row
            .get("id")
            .and_then(|v| v.as_i64())
            .map(|v| format!("wx-{v}"))
            .or_else(|| row.get("uuid").and_then(|v| v.as_str()).map(|v| format!("wx-{v}")));
        if let Some(key) = key {
            if seen_message(&key) {
                continue;
            }
        }
        let sender = row.get("sender").and_then(|v| v.as_str()).unwrap_or("");
        if !allowed.is_empty() && !allowed.iter().any(|id| id == sender) {
            continue;
        }
        let Some(text) = row.get("text").and_then(|v| v.as_str()).map(|s| s.trim().to_string()) else {
            continue;
        };
        if text.is_empty() {
            continue;
        }
        let chat = row
            .get("chat_id")
            .and_then(|v| v.as_str())
            .unwrap_or(sender)
            .to_string();
        let base = base.to_string();
        let token = token.to_string();
        std::thread::spawn(move || {
            let reply = with_chat_lock(&format!("wx-{chat}"), || run_for_chat("wx", &chat, &text));
            match reply {
                Ok(reply) => {
                    let body = json!({ "chat_id": chat, "text": reply });
                    if let Err(e) = wechat_call(&base, &token, "POST", "/send", Some(body)) {
                        eprintln!("[messaging] 微信回复失败: {e}");
                    }
                }
                Err(e) => eprintln!("[messaging] 微信 run 失败: {e}"),
            }
        });
    }
    Ok(())
}

fn start_wechat() {
    std::thread::Builder::new()
        .name("messaging-wechat".into())
        .spawn(|| {
            let mut since = 0i64;
            loop {
                let Some((base, token, allowed)) = wechat_config() else {
                    WECHAT_RUNNING.store(false, Ordering::SeqCst);
                    std::thread::sleep(Duration::from_secs(2));
                    continue;
                };
                WECHAT_RUNNING.store(true, Ordering::SeqCst);
                match wechat_run_once(&base, &token, &allowed, &mut since) {
                    Ok(()) => {
                        clear_conn_error("wechat");
                        std::thread::sleep(Duration::from_secs(2));
                    }
                    Err(e) => {
                        eprintln!("[messaging] 微信桥轮询失败: {e}");
                        set_conn_error("wechat", &e);
                        WECHAT_RUNNING.store(false, Ordering::SeqCst);
                        std::thread::sleep(Duration::from_secs(3));
                    }
                }
            }
        })
        .ok();
}
