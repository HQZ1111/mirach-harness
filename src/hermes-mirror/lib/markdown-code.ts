import { normalize } from '@/lib/text'

const VALID_LANGUAGE_RE = /^[a-z0-9][a-z0-9+#-]*$/i
const NON_CODE_FENCE_LANGUAGES = new Set(['', 'text', 'plain', 'plaintext', 'md', 'markdown'])

const COMMON_CODE_LANGUAGES = new Set([
  'bash',
  'c',
  'cpp',
  'css',
  'diff',
  'go',
  'html',
  'java',
  'javascript',
  'js',
  'json',
  'jsx',
  'markdown',
  'md',
  'php',
  'python',
  'py',
  'ruby',
  'rust',
  'rs',
  'sh',
  'sql',
  'swift',
  'tsx',
  'ts',
  'typescript',
  'xml',
  'yaml',
  'yml'
])

interface CodeSignals {
  bulletLines: number
  codeSignals: number
  hasMarkdown: boolean
  proseLines: number
  trimmed: string
  urlLines: number
}

export function sanitizeLanguageTag(tag: string): string {
  const trimmed = tag.trim()
  const first = trimmed.split(/\s/, 1)[0] || ''

  return VALID_LANGUAGE_RE.test(first) && first.length <= 16 ? first.toLowerCase() : ''
}



function proseLineCount(body: string): number {
  return body.split('\n').filter(line => {
    const trimmed = line.trim()

    return Boolean(trimmed) && /^[A-Za-z0-9"'`*-]/.test(trimmed)
  }).length
}

const CODE_SIGNAL_RE = [
  /(^|\s)(const|let|var|function|class|import|export|return|if|for|while|switch)\b/gim,
  /=>|==|===|!=|!==|\{|\}|;|<\/?[a-z][^>]*>/gi,
  /^\s*(#include|SELECT|INSERT|UPDATE|DELETE|CREATE|DROP)\b/gim
]

function codeSignalCount(body: string): number {
  return CODE_SIGNAL_RE.reduce((total, pattern) => total + (body.match(pattern)?.length ?? 0), 0)
}

function codeSignals(body: string): CodeSignals {
  const trimmed = body.trim()
  const markdownSignals = (trimmed.match(/\*\*[^*]+\*\*/g) || []).length + (trimmed.match(/`[^`\n]+`/g) || []).length

  return {
    bulletLines: (trimmed.match(/^\s*[-*]\s+\S+/gm) || []).length,
    codeSignals: codeSignalCount(trimmed),
    hasMarkdown: markdownSignals > 0,
    proseLines: proseLineCount(trimmed),
    trimmed,
    urlLines: (trimmed.match(/^\s*https?:\/\/\S+\s*$/gim) || []).length
  }
}

// A sentence-ending punctuation mark followed by whitespace or end-of-line.
// Real wrapped prose has these; config/structured listings almost never do.
const SENTENCE_PUNCTUATION_RE = /[.!?](?:\s|$)/
// `Key: value` / `Key = value` — a settings/directive line with an explicit
// separator. Unambiguous config shape.
const CONFIG_SEPARATOR_LINE_RE = /^[A-Za-z0-9_][\w.-]*\s*[:=]\s*\S/
// A bare identifier that could be a config key (`Host`, `Port`, `HostName`,
// `API_KEY`). Used only for the short `Key value` directive form below.
const CONFIG_KEY_RE = /^[A-Za-z0-9_][\w.-]*$/

// True when a single line looks like a config directive rather than prose.
// Either an explicit `Key: value` / `Key = value`, or a short whitespace
// directive of 2-3 tokens led by an identifier (`Host example`, `Port 22`,
// `HostName 10.0.0.1`). The token cap is what separates it from prose — a
// real sentence line has more words than a config directive, so a
// punctuation-less prose fragment like `the quick brown fox jumps` (5 tokens)
// is NOT treated as config.
function isConfigDirectiveLine(line: string): boolean {
  const trimmed = line.trim()

  if (CONFIG_SEPARATOR_LINE_RE.test(trimmed)) {
    return true
  }

  const tokens = trimmed.split(/\s+/)

  return tokens.length >= 2 && tokens.length <= 3 && CONFIG_KEY_RE.test(tokens[0])
}

/**
 * True when a fenced block looks like structured / config / tabular text
 * rather than wrapped prose. Such blocks (SSH config, .env dumps, INI-style
 * settings, key/value listings) trip the prose heuristics' "3+ plain lines,
 * no JS/SQL tokens" rule and get their fence stripped — rendering as a flat
 * paragraph instead of a code block. This veto keeps them fenced.
 *
 * Two signals, biased toward keeping the fence when ambiguous:
 *   - ANY indented continuation line (leading whitespace before content):
 *     prose is not indented line-by-line, but config stanzas are
 *     (`Host x` / `    HostName y`).
 *   - No sentence-ending punctuation AND a majority of lines are
 *     `Key value` / `Key: value` directives (see isConfigDirectiveLine).
 */
export function isLikelyStructuredText(body: string): boolean {
  const lines = body.split('\n').filter(line => line.trim())

  if (lines.length < 2) {
    return false
  }

  if (lines.some(line => /^\s+\S/.test(line))) {
    return true
  }

  if (lines.some(line => SENTENCE_PUNCTUATION_RE.test(line.trim()))) {
    return false
  }

  const configLines = lines.filter(line => isConfigDirectiveLine(line)).length

  return configLines >= Math.max(2, Math.ceil(lines.length * 0.6))
}
export function isLikelyProseCodeBlock(language: string | undefined, code: string | undefined): boolean {
  const cleanLanguage = sanitizeLanguageTag(language || '')
  const signals = codeSignals(code || '')

  if (!signals.trimmed || signals.codeSignals >= 3) {
    return false
  }

  // A bullet list with markdown emphasis is prose even when it happens to be
  // structured; the config veto below is only meant to protect config/kv
  // listings, so let the bullet-prose case win first.
  if (signals.bulletLines >= 1 && (signals.hasMarkdown || signals.proseLines >= 2)) {
    return true
  }

  // Config / key-value / indented listings are code, not prose — never
  // unwrap them (SSH config, .env, INI, key/value tables).
  if (isLikelyStructuredText(code || '')) {
    return false
  }

  if (NON_CODE_FENCE_LANGUAGES.has(cleanLanguage)) {
    return signals.proseLines >= 3 && signals.codeSignals === 0
  }

  return !COMMON_CODE_LANGUAGES.has(cleanLanguage) && signals.proseLines >= 2 && signals.codeSignals <= 1
}
