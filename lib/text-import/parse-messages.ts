/**
 * Pure parser for message extracts, WhatsApp chat exports (.txt), and plain text notes.
 * Safe to run in both browser and server environments (no Node-only imports).
 */

export interface ParsedMessageText {
  isWhatsAppFormat: boolean;
  messageCount: number;
  urls: string[];
  cleanedText: string;
  suggestedTitle: string | null;
  dateRange: { start: string; end: string } | null;
}

export const TEXT_IMPORT_MAX_BYTES = 2 * 1024 * 1024; // 2 MB upload limit
export const TEXT_IMPORT_MAX_LLM_CHARS = 15_000;
export const TEXT_IMPORT_MIN_CHARS = 10;

// Android: "30/12/2026, 09:15 - Sender: text" or "12/30/26, 9:15 AM - Sender: text"
const WHATSAPP_ANDROID_RE =
  /^(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\s*[-–]\s*/;

// iOS: "[30/12/2026, 9:15:30 AM] Sender: text"
const WHATSAPP_IOS_RE =
  /^\[(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\]\s*/;

// System/placeholder lines commonly emitted by WhatsApp exports
const MEDIA_PLACEHOLDER_RE = /<(?:Media omitted|image omitted|video omitted|audio omitted|sticker omitted|document omitted|GIF omitted)>/gi;
const INVISIBLE_MARKS_RE = /[\u200e\u200f\u202a-\u202e\ufeff]/g;

const RAW_URL_RE = /https?:\/\/[^\s<>"{}|\\^`]+/gi;

const TRAILING_PUNCT_RE = /[.,;:!?'")\]}]+$/;

/**
 * Strip unbalanced trailing punctuation (e.g. "https://example.com/foo)." -> "https://example.com/foo")
 * while keeping balanced parentheses used by Wikipedia URLs.
 */
function trimTrailingPunctuation(raw: string): string {
  let url = raw.replace(/[.,;:!?'"]+$/, '');
  while (url.endsWith(')') || url.endsWith(']') || url.endsWith('}')) {
    const close = url[url.length - 1];
    const open = close === ')' ? '(' : close === ']' ? '[' : '{';
    const openCount = (url.split(open).length - 1);
    const closeCount = (url.split(close).length - 1);
    if (closeCount > openCount) {
      url = url.slice(0, -1).replace(/[.,;:!?'"]+$/, '');
    } else {
      break;
    }
  }
  return url.replace(TRAILING_PUNCT_RE, (match) => {
    // Only strip trailing paren/bracket if unbalanced; already handled above.
    const withoutClosing = match.replace(/[)\]}]/g, '');
    return withoutClosing.length === match.length ? '' : match;
  });
}

const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref_src']);

/**
 * Canonical form used solely for deduplication comparisons.
 */
export function normalizeUrlForDedup(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return trimmed;
    }
    parsed.hash = '';
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const port = parsed.port ? `:${parsed.port}` : '';
    let pathname = parsed.pathname;
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }
    for (const key of [...parsed.searchParams.keys()]) {
      if (key.toLowerCase().startsWith('utm_') || TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();
    const query = parsed.searchParams.toString();
    return `${parsed.protocol}//${host}${port}${pathname}${query ? `?${query}` : ''}`;
  } catch {
    return trimmed;
  }
}

/**
 * Extract unique, valid http/https URLs from arbitrary text while preserving order.
 */
export function extractUrlsFromText(text: string): string[] {
  const cleaned = text.replace(INVISIBLE_MARKS_RE, '');
  const matches = cleaned.match(RAW_URL_RE) || [];
  const seen = new Set<string>();
  const urls: string[] = [];

  for (const raw of matches) {
    const candidate = trimTrailingPunctuation(raw);
    if (!candidate) continue;

    let validated: URL;
    try {
      validated = new URL(candidate);
    } catch {
      continue;
    }

    if (validated.protocol !== 'http:' && validated.protocol !== 'https:') continue;
    if (!validated.hostname || !validated.hostname.includes('.')) continue;

    const dedupKey = normalizeUrlForDedup(validated.toString());
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    urls.push(candidate);
  }

  return urls;
}

/**
 * Lightly clean raw message export text for saving as a readable note.
 */
export function cleanMessageText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(INVISIBLE_MARKS_RE, '')
    .replace(MEDIA_PLACEHOLDER_RE, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line, idx, arr) => {
      // Collapse runs of 3+ blank lines down to 1 blank line
      if (line.trim() !== '') return true;
      const prevBlank = idx > 0 && arr[idx - 1].trim() === '';
      return !prevBlank;
    })
    .join('\n')
    .trim();
}

/**
 * Strip WhatsApp export prefix from a single line to help generate a readable title.
 */
function stripWhatsAppPrefix(line: string): string {
  let stripped = line.replace(WHATSAPP_ANDROID_RE, '').replace(WHATSAPP_IOS_RE, '');
  // Drop "Sender Name: " prefix if present
  const colonIdx = stripped.indexOf(': ');
  if (colonIdx > 0 && colonIdx < 48 && !stripped.slice(0, colonIdx).includes('http')) {
    stripped = stripped.slice(colonIdx + 2);
  }
  return stripped.trim();
}

function buildSuggestedTitle(
  cleanedText: string,
  fileName: string | undefined,
  isWhatsAppFormat: boolean,
  dateRange: { start: string; end: string } | null
): string | null {
  if (fileName) {
    const base = fileName.replace(/\.(txt|md|markdown)$/i, '').replace(/[_-]+/g, ' ').trim();
    if (base) return base.slice(0, 100);
  }

  if (isWhatsAppFormat && dateRange) {
    return dateRange.start === dateRange.end
      ? `Messages (${dateRange.start})`
      : `Messages (${dateRange.start} – ${dateRange.end})`;
  }

  const firstMeaningful = cleanedText
    .split('\n')
    .map((l) => (isWhatsAppFormat ? stripWhatsAppPrefix(l) : l.trim()))
    .find((l) => l.length > 0 && !/^https?:\/\//i.test(l));

  if (firstMeaningful) {
    return firstMeaningful.length > 80
      ? `${firstMeaningful.slice(0, 77).trim()}...`
      : firstMeaningful;
  }

  return null;
}

/**
 * Parse a text file or pasted message snippet for preview, URL extraction, and note cleanup.
 */
export function parseMessageText(rawText: string, fileName?: string): ParsedMessageText {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(INVISIBLE_MARKS_RE, '');
  const lines = normalized.split('\n');

  let whatsAppLines = 0;
  let firstDate: string | null = null;
  let lastDate: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(WHATSAPP_ANDROID_RE) || trimmed.match(WHATSAPP_IOS_RE);
    if (match) {
      whatsAppLines++;
      if (!firstDate) firstDate = match[1];
      lastDate = match[1];
    }
  }

  const nonEmptyLines = lines.filter((l) => l.trim().length > 0).length;
  const isWhatsAppFormat = whatsAppLines >= 2 || (whatsAppLines === 1 && nonEmptyLines <= 3);
  const messageCount = isWhatsAppFormat
    ? whatsAppLines
    : normalized.split(/\n{2,}/).filter((p) => p.trim().length > 0).length;

  const cleanedText = cleanMessageText(rawText);
  const urls = extractUrlsFromText(normalized);
  const dateRange = isWhatsAppFormat && firstDate && lastDate
    ? { start: firstDate, end: lastDate }
    : null;
  const suggestedTitle = buildSuggestedTitle(cleanedText, fileName, isWhatsAppFormat, dateRange);

  return {
    isWhatsAppFormat,
    messageCount,
    urls,
    cleanedText,
    suggestedTitle,
    dateRange,
  };
}
