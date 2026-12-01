//! 会话标题（LLM 段）——hermes `title_generator` 两段式的第二段（2026-11-30）。
//!
//! 规则段（前端 `deriveTitle`：首行截 48 字 + 谱系编号）即时出标题；本命令在
//! 首轮结束后**再调一次模型**，用「首条用户消息 + 首条助手回复」生成更贴题的
//! 短标题。复用引擎自己的 provider 解析与一次性补全面
//! （`rpi_cli::provider::resolve` + `rpi_harness::compaction::
//! complete_simple_with_retries`，与压缩摘要同一条链）——wire / 凭据 /
//! provider 怪癖全由引擎处理，宿主不自己拼 HTTP。
//!
//! 失败 = `Err` 上抛（前端保留规则标题并 console 可见）；**没有可用摘录**
//! （没有 user 文本 / 首轮还没落盘）→ `Ok(None)`，从不造假标题。

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tauri::State;

use crate::agui::AguiState;
use crate::pi_session::{list_runtime, on_big_stack};

/// 摘录上限（每条消息截断字符数）：标题只需开题信息，不喂整轮。
const EXCERPT_CHARS: usize = 600;
/// 标题字符上限（ZCode/hermes 同档 48；再长侧栏也放不下）。
const TITLE_MAX_CHARS: usize = 48;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// 消息文本：string 内容原样；blocks 拼接 text 块（其余块忽略）。
fn text_of(content: &Value) -> Option<String> {
    if let Some(text) = content.as_str() {
        return Some(text.to_string());
    }
    let blocks = content.as_array()?;
    let mut out = String::new();
    for block in blocks {
        if let Some(text) = block.get("text").and_then(Value::as_str) {
            out.push_str(text);
        }
    }
    if out.trim().is_empty() {
        None
    } else {
        Some(out)
    }
}

fn truncate(text: &str, limit: usize) -> String {
    let trimmed = text.trim();
    if trimmed.chars().count() <= limit {
        return trimmed.to_string();
    }
    trimmed.chars().take(limit).collect::<String>() + "…"
}

/// 首条 user 文本 + 首条 assistant 文本（各自截断）。没有 user 文本 = None。
pub(crate) fn title_excerpt(messages: &[Value]) -> Option<(String, Option<String>)> {
    let mut user_text: Option<String> = None;
    let mut assistant_text: Option<String> = None;
    for message in messages {
        let role = message.get("role").and_then(Value::as_str).unwrap_or("");
        let Some(content) = message.get("content") else {
            continue;
        };
        match role {
            "user" if user_text.is_none() => user_text = text_of(content),
            "assistant" if assistant_text.is_none() => {
                if let Some(text) = text_of(content) {
                    if !text.trim().is_empty() {
                        assistant_text = Some(text);
                    }
                }
            }
            _ => {}
        }
    }
    let user_text = user_text?;
    Some((
        truncate(&user_text, EXCERPT_CHARS),
        assistant_text.map(|text| truncate(&text, EXCERPT_CHARS)),
    ))
}

/// 清洗模型输出：首行、去包裹引号/markdown 修饰、截断上限。纯空 → None。
pub(crate) fn clean_title(raw: &str) -> Option<String> {
    let first_line = raw.lines().find(|line| !line.trim().is_empty())?;
    let cleaned = first_line
        .trim()
        .trim_matches(|c| matches!(c, '"' | '\'' | '“' | '”' | '‘' | '’'))
        .trim_start_matches(['#', '*', '-', ' ', '：', ':'])
        .trim()
        .trim_end_matches(['。', '.', '：', ':'])
        .trim()
        .to_string();
    if cleaned.is_empty() {
        return None;
    }
    Some(truncate(&cleaned, TITLE_MAX_CHARS))
}

/// 生成会话标题（LLM 段）。`sessionId` 显式给出时必须与引擎活动会话一致
/// （命名发生在首轮结束后的活动会话上；切走了就放弃，防串台）。
#[tauri::command(rename_all = "camelCase", async)]
pub fn pi_generate_title(
    state: State<'_, Arc<AguiState>>,
    session_id: Option<String>,
) -> Result<Option<String>, String> {
    let state_snapshot = state.engine.state()?;
    let active = state_snapshot
        .get("sessionId")
        .and_then(Value::as_str)
        .map(str::to_string);
    if let Some(want) = session_id.as_deref().filter(|s| !s.is_empty()) {
        if active.as_deref() != Some(want) {
            return Err(format!(
                "自动命名：目标会话不是活动会话（want={want} got={active:?}）"
            ));
        }
    }
    let messages = state.engine.messages()?;
    let list = messages.as_array().cloned().unwrap_or_default();
    let Some((user_text, assistant_text)) = title_excerpt(&list) else {
        return Ok(None);
    };
    let home = crate::pi_profiles::active_home(&state.engine)?;
    let prompt = format!(
        "请为下面这段对话起一个简短、具体的中文标题。要求：不超过 16 个字；\
         不要引号、标点或 markdown；只输出标题本身。\n\n用户：{user_text}\n助手：{}",
        assistant_text.unwrap_or_else(|| "（本轮尚未回复）".to_string())
    );
    let title = on_big_stack(move || -> Result<String, String> {
        list_runtime().block_on(async move {
            let resolved = rpi_cli::provider::resolve(&home, None, None, None, None, None)
                .map_err(|e| format!("自动命名：模型解析失败（{e}）"))?;
            let context = rpi_ai::types::Context::new(vec![rpi_ai::types::Message::User(
                rpi_ai::types::UserMessage {
                    role: rpi_ai::types::UserRole,
                    content: rpi_ai::types::UserContent::Text(prompt),
                    timestamp: now_ms(),
                },
            )]);
            // 凭据必须显式带在 options 上（与压缩摘要同一条链：provider 句柄
            // 不持 key，`api_key` 是请求级参数）。models.json 有就传；
            // 没有则留 None 让 provider 走 env 回退（anthropic 等）。
            let api_key = crate::pi_login::stored_api_key(&home, resolved.provider.id())
                .map_err(|e| format!("自动命名：凭据读取失败（{e}）"))?;
            // 显式关思考 + 给足预算。**预算为什么是 2048**：models.json 里没给
            // 这些自定义 provider 配 `thinkingFormat`，引擎映射不到 DeepSeek 的
            // `thinking:{type:disabled}`（openai_completions.rs 只在
            // `thinking_format == Deepseek` 时才发禁用体）——`reasoning: Off`
            // 对这类端点等于"不加参数"，服务端默认思考照样烧预算（实机：
            // 512 全被 thinking 块吃掉，stop=Length、无文本）。标题是一次小
            // 补全，2048 让思考完还能落标题；真没文本仍报错可见。
            let options = rpi_ai::provider::SimpleStreamOptions {
                api_key,
                max_tokens: Some(2048),
                temperature: Some(0.2),
                reasoning: Some(rpi_ai::types::ThinkingLevel::Off),
                ..Default::default()
            };
            let message = rpi_harness::compaction::complete_simple_with_retries(
                Arc::clone(&resolved.provider),
                resolved.model.clone(),
                context,
                options,
                None,
            )
            .await;
            if matches!(message.stop_reason, rpi_ai::types::StopReason::Error) {
                return Err(format!(
                    "自动命名：模型返回错误（{}）",
                    message.error_message.unwrap_or_default()
                ));
            }
            let text: String = message
                .content
                .iter()
                .filter_map(|block| match block {
                    rpi_ai::types::Content::Text(text) => Some(text.text.clone()),
                    _ => None,
                })
                .collect();
            clean_title(&text).ok_or_else(|| {
                let kinds: Vec<&str> = message
                    .content
                    .iter()
                    .map(|block| match block {
                        rpi_ai::types::Content::Text(_) => "text",
                        rpi_ai::types::Content::Thinking(_) => "thinking",
                        rpi_ai::types::Content::ToolCall(_) => "toolCall",
                        _ => "other",
                    })
                    .collect();
                format!(
                    "自动命名：模型输出为空（stop={:?} blocks={kinds:?}）",
                    message.stop_reason
                )
            })
        })
    })??;
    Ok(Some(title))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn excerpt_takes_first_user_and_assistant_texts() {
        let messages = vec![
            json!({ "role": "user", "content": "帮我看看这个仓库的构建脚本" }),
            json!({ "role": "assistant", "content": [{ "type": "text", "text": "我先看一下。" }] }),
            json!({ "role": "user", "content": "第二问" }),
        ];
        let (user, assistant) = title_excerpt(&messages).expect("excerpt");
        assert_eq!(user, "帮我看看这个仓库的构建脚本");
        assert_eq!(assistant.as_deref(), Some("我先看一下。"));
    }

    #[test]
    fn excerpt_requires_a_user_message() {
        let messages = vec![json!({ "role": "assistant", "content": "只有回复" })];
        assert!(title_excerpt(&messages).is_none());
    }

    #[test]
    fn excerpt_truncates_long_texts() {
        let long = "字".repeat(EXCERPT_CHARS + 50);
        let messages = vec![json!({ "role": "user", "content": long })];
        let (user, _) = title_excerpt(&messages).expect("excerpt");
        assert_eq!(user.chars().count(), EXCERPT_CHARS + 1); // 截断 + …
        assert!(user.ends_with('…'));
    }

    #[test]
    fn clean_title_strips_wrapping_and_markdown() {
        assert_eq!(clean_title("\"构建脚本排查\"").as_deref(), Some("构建脚本排查"));
        assert_eq!(clean_title("## 构建脚本排查。").as_deref(), Some("构建脚本排查"));
        assert_eq!(clean_title("   \n  ").as_deref(), None);
        let long = "标".repeat(TITLE_MAX_CHARS + 10);
        assert_eq!(
            clean_title(&long).map(|t| t.chars().count()),
            Some(TITLE_MAX_CHARS + 1)
        );
    }
}
