//! 链式语音（chained）的宿主音频面（2026-12-02）。
//!
//! hermes 的 chained 模式 = 前端录一段音频 → 网关 `/api/audio/transcribe`
//! 转写 → agent turn → 回复文本 → 网关 `/api/audio/speak` 合成。宿主没有
//! gateway REST，本模块用现有桥的 route 表把这两个端点接到 Rust：一律走
//! OpenAI 音频 API（`audio/transcriptions` / `audio/speech`），凭据链与
//! GPT-Live 相同（`voice.gpt_live.api_key` → `OPENAI_API_KEY`，base_url
//! 也取 `voice.gpt_live.base_url`）——key 永不进前端。
//!
//! 模型/音色可从 settings.json 覆盖（`voice.chained.*`），缺省
//! `gpt-4o-mini-transcribe` / `gpt-4o-mini-tts` / `marin`。失败一律 Err
//! （带状态码与响应片段），由前端 `playSpeechText` / `onTranscribeAudio`
//! 的既有失败面呈现（规矩 12：不兜底）。

use base64::Engine as _;
use serde_json::{json, Value};

const CHAINED_SECTION: &str = "chained";
const DEFAULT_STT_MODEL: &str = "gpt-4o-mini-transcribe";
const DEFAULT_TTS_MODEL: &str = "gpt-4o-mini-tts";
const DEFAULT_TTS_VOICE: &str = "marin";
const DEFAULT_BASE_URL: &str = "https://api.openai.com/v1";

fn voice_section(settings: &Value) -> Value {
    settings.get("voice").cloned().unwrap_or(Value::Null)
}

fn chained_section(settings: &Value) -> Value {
    voice_section(settings)
        .get(CHAINED_SECTION)
        .cloned()
        .unwrap_or(Value::Null)
}

fn live_section(settings: &Value) -> Value {
    voice_section(settings)
        .get("gpt_live")
        .cloned()
        .unwrap_or(Value::Null)
}

/// `(api_key, base_url)`：与 pi_voice_live 同一条链（settings 的
/// `voice.gpt_live.*` → `OPENAI_API_KEY`）。
fn resolve_credentials(settings: &Value) -> (Option<String>, String) {
    let live = live_section(settings);
    let from_settings = live
        .get("api_key")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from);
    let api_key = from_settings.or_else(|| {
        std::env::var("OPENAI_API_KEY")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    });
    let base_url = live
        .get("base_url")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_BASE_URL)
        .trim_end_matches('/')
        .to_string();
    (api_key, base_url)
}

fn config_value(section: &Value, key: &str, default: &str) -> String {
    section
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default)
        .to_string()
}

/// `data:audio/webm;base64,…` → `(mime, bytes)`。坏 URL / 坏 base64 = Err。
pub(crate) fn parse_data_url(data_url: &str) -> Result<(String, Vec<u8>), String> {
    let rest = data_url
        .strip_prefix("data:")
        .ok_or("data URL 缺失 data: 前缀")?;
    let (meta, payload) = rest.split_once(',').ok_or("data URL 缺逗号分隔")?;
    let (mime, encoding) = meta.split_once(';').unwrap_or((meta, ""));
    let bytes = if encoding.eq_ignore_ascii_case("base64") {
        base64::engine::general_purpose::STANDARD
            .decode(payload)
            .map_err(|e| format!("data URL base64 解码失败: {e}"))?
    } else {
        payload.as_bytes().to_vec()
    };
    if bytes.is_empty() {
        return Err("data URL 内容为空".into());
    }
    Ok((mime.trim().to_string(), bytes))
}

fn extension_for(mime: &str) -> &'static str {
    match mime {
        "audio/mpeg" | "audio/mp3" => "mp3",
        "audio/wav" | "audio/x-wav" => "wav",
        "audio/ogg" => "ogg",
        "audio/mp4" | "audio/m4a" => "m4a",
        _ => "webm",
    }
}

fn api_key_or_err(settings: &Value) -> Result<(String, String), String> {
    let (api_key, base_url) = resolve_credentials(settings);
    let Some(api_key) = api_key else {
        return Err(
            "链式语音需要 OpenAI API key（OPENAI_API_KEY 或设置 → 语音里的 key）".into(),
        );
    };
    Ok((api_key, base_url))
}

/// 就绪判定（**永不返回 key**）。
pub fn chained_status() -> Result<Value, String> {
    let settings = crate::pi_settings::read_settings_document()?;
    let (api_key, base_url) = resolve_credentials(&settings);
    Ok(json!({
        "available": api_key.is_some(),
        "baseUrl": base_url,
        "reason": if api_key.is_some() {
            Value::Null
        } else {
            json!("链式语音需要 OpenAI API key（设置 → 语音）")
        },
    }))
}

/// 合成一段语音 → `{data_url, mime_type}`（mp3）。
pub fn speak(text: &str) -> Result<Value, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("TTS 文本为空".into());
    }
    let settings = crate::pi_settings::read_settings_document()?;
    let (api_key, base_url) = api_key_or_err(&settings)?;
    let section = chained_section(&settings);
    let model = config_value(&section, "tts_model", DEFAULT_TTS_MODEL);
    let voice = config_value(&section, "tts_voice", DEFAULT_TTS_VOICE);
    let body = json!({
        "model": model,
        "voice": voice,
        "input": text,
        "response_format": "mp3",
    });
    let resp = reqwest::blocking::Client::new()
        .post(format!("{base_url}/audio/speech"))
        .header("Authorization", format!("Bearer {api_key}"))
        .json(&body)
        .timeout(std::time::Duration::from_secs(120))
        .send()
        .map_err(|e| format!("TTS 请求失败: {e}"))?;
    let status = resp.status();
    if !status.is_success() {
        let detail: String = resp.text().unwrap_or_default().chars().take(600).collect();
        return Err(format!("TTS 失败（{status}）: {detail}"));
    }
    let bytes = resp
        .bytes()
        .map_err(|e| format!("TTS 响应读取失败: {e}"))?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(json!({
        "data_url": format!("data:audio/mpeg;base64,{encoded}"),
        "mime_type": "audio/mpeg",
        "provider": "openai",
        "model": model,
        "voice": voice,
    }))
}

/// 转写一段音频 → `{transcript}`。
pub fn transcribe(data_url: &str) -> Result<Value, String> {
    let (mime, bytes) = parse_data_url(data_url)?;
    let settings = crate::pi_settings::read_settings_document()?;
    let (api_key, base_url) = api_key_or_err(&settings)?;
    let section = chained_section(&settings);
    let model = config_value(&section, "stt_model", DEFAULT_STT_MODEL);
    let file_name = format!("clip.{}", extension_for(&mime));
    let part = reqwest::blocking::multipart::Part::bytes(bytes)
        .file_name(file_name)
        .mime_str(if mime.is_empty() { "audio/webm" } else { &mime })
        .map_err(|e| format!("音频 part 构造失败: {e}"))?;
    let form = reqwest::blocking::multipart::Form::new()
        .part("file", part)
        .text("model", model.clone());
    let resp = reqwest::blocking::Client::new()
        .post(format!("{base_url}/audio/transcriptions"))
        .header("Authorization", format!("Bearer {api_key}"))
        .multipart(form)
        .timeout(std::time::Duration::from_secs(90))
        .send()
        .map_err(|e| format!("STT 请求失败: {e}"))?;
    let status = resp.status();
    let text = resp.text().map_err(|e| format!("STT 响应读取失败: {e}"))?;
    if !status.is_success() {
        let detail: String = text.chars().take(600).collect();
        return Err(format!("STT 失败（{status}）: {detail}"));
    }
    let parsed: Value = serde_json::from_str(&text).map_err(|e| format!("STT 响应不是 JSON: {e}"))?;
    let transcript = parsed
        .get("text")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("");
    if transcript.is_empty() {
        return Err("STT 返回空转写".into());
    }
    Ok(json!({ "transcript": transcript, "provider": "openai", "model": model }))
}

// ── IPC ──────────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub fn pi_voice_chained_status() -> Result<Value, String> {
    chained_status()
}

#[tauri::command(async)]
pub fn pi_voice_chained_speak(text: String) -> Result<Value, String> {
    speak(&text)
}

#[tauri::command(async)]
pub fn pi_voice_chained_transcribe(data_url: String) -> Result<Value, String> {
    transcribe(&data_url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn data_url_decodes_base64_payload() {
        let (mime, bytes) = parse_data_url("data:audio/webm;base64,aGk=").expect("decode");
        assert_eq!(mime, "audio/webm");
        assert_eq!(bytes, b"hi");
        assert_eq!(extension_for(&mime), "webm");
    }

    #[test]
    fn data_url_rejects_bad_shapes() {
        assert!(parse_data_url("http://x/y").is_err());
        assert!(parse_data_url("data:audio/webm;base64,").is_err());
        assert!(parse_data_url("data:audio/webm;base64,@@@").is_err());
    }

    #[test]
    fn config_defaults_and_overrides() {
        let empty = json!({});
        assert_eq!(config_value(&empty, "tts_voice", DEFAULT_TTS_VOICE), "marin");
        let set = json!({ "tts_voice": " alloy ", "stt_model": "" });
        assert_eq!(config_value(&set, "tts_voice", DEFAULT_TTS_VOICE), "alloy");
        assert_eq!(config_value(&set, "stt_model", DEFAULT_STT_MODEL), DEFAULT_STT_MODEL);
    }
}
