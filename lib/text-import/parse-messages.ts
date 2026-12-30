/**
 * Pure parser for message extracts, WhatsApp chat exports (.txt), and plain text notes.
 * Safe to run in both browser and server environments (no Node-only imports).
 */

export interface ParsedMessage {
  dateIso: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  rawText: string;
}

export interface MonthOption {
  key: string; // YYYY-MM
  label: string; // e.g. "Dec 2026"
  count: number;
}

export interface MessageDateFilter {
  mode: 'all' | 'last30' | 'month' | 'range';
  monthKey?: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
}

export interface FilteredMessageResult {
  text: string;
  cleanedText: string;
  messageCount: number;
  urls: string[];
  dateRange: { start: string; end: string } | null;
  suggestedTitle: string | null;
}

export interface ParsedMessageText {
  isWhatsAppFormat: boolean;
  messageCount: number;
  urls: string[];
  cleanedText: string;
  suggestedTitle: string | null;
  dateRange: { start: string; end: string } | null;
  messages: ParsedMessage[];
  availableMonths: MonthOption[];
}

export const TEXT_IMPORT_MAX_BYTES = 2 * 1024 * 1024; // 2 MB upload limit
export const TEXT_IMPORT_MAX_LLM_CHARS = 15_000;
export const TEXT_IMPORT_MIN_CHARS = 10;

// Android: "30/12/2026, 09:15 - Sender: text" or "12/30/26, 9:15 AM - Sender: text"
const WHATSAPP_ANDROID_RE =
  /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\s*[-–]\s*/;

// iOS: "[30/12/2026, 9:15:30 AM] Sender: text"
const WHATSAPP_IOS_RE =
  /^\[(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\]\s*/;

// System/placeholder lines commonly emitted by WhatsApp exports
const MEDIA_PLACEHOLDER_RE = /<(?:Media omitted|image omitted|video omitted|audio omitted|sticker omitted|document omitted|GIF omitted)>/gi;
const INVISIBLE_MARKS_RE = /[\u200e\u200f\u202a-\u202e\ufeff\u0000]/g;

const RAW_URL_RE = /https?:\/\/[^\s<>"{}|\\^`]+/gi;
const TRAILING_PUNCT_RE = /[.,;:!?'")\]}]+$/;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref_src']);

function matchWhatsAppHeader(line: string): { p1: number; p2: number; year: number; rawDate: string } | null {
  const trimmed = line.trim();
  const m = trimmed.match(WHATSAPP_ANDROID_RE) || trimmed.match(WHATSAPP_IOS_RE);
  if (!m) return null;
  const p1 = Number(m[1]);
  const p2 = Number(m[2]);
  const rawYear = Number(m[3]);
  const year = m[3].length === 2 ? 2000 + rawYear : rawYear;
  const rawDate = `${m[1]}/${m[2]}/${m[3]}`;
  return { p1, p2, year, rawDate };
}

function detectDateOrder(lines: string[]): 'DMY' | 'MDY' {
  for (const line of lines) {
    const h = matchWhatsAppHeader(line);
    if (!h) continue;
    if (h.p1 > 12 && h.p2 <= 12) return 'DMY';
    if (h.p2 > 12 && h.p1 <= 12) return 'MDY';
  }
  return 'DMY';
}

function toIsoDate(p1: number, p2: number, year: number, order: 'DMY' | 'MDY'): string | null {
  const day = order === 'DMY' ? p1 : p2;
  const month = order === 'DMY' ? p2 : p1;
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/**
 * Strip unbalanced trailing punctuation (e.g. "https://example.com/foo)." -> "https://example.com/foo")
 * while keeping balanced parentheses used by Wikipedia URLs.
 */
function trimTrailingPunctuation(raw: string): string {
  let url = raw.replace(/[.,;:!?'"]+$/, '');
  while (url.endsWith(')') || url.endsWith(']') || url.endsWith('}')) {
    const close = url[url.length - 1];
    const open = close === ')' ? '(' : close === ']' ? '[' : '{';
    const openCount = url.split(open).length - 1;
    const closeCount = url.split(close).length - 1;
    if (closeCount > openCount) {
      url = url.slice(0, -1).replace(/[.,;:!?'"]+$/, '');
    } else {
      break;
    }
  }
  return url.replace(TRAILING_PUNCT_RE, (match) => {
    const withoutClosing = match.replace(/[)\]}]/g, '');
    return withoutClosing.length === match.length ? '' : match;
  });
}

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
 * Strips invisible Unicode marks, null bytes (from UTF-16 glitches), and media placeholders.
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
      if (line.trim() !== '') return true;
      const prevBlank = idx > 0 && arr[idx - 1].trim() === '';
      return !prevBlank;
    })
    .join('\n')
    .trim();
}

/**
 * Truncate text for LLM summarization. For WhatsApp/chat exports (oldest-first),
 * keep the most recent messages at the end aligned on a newline boundary.
 */
export function truncateForLLM(
  text: string,
  isWhatsAppFormat: boolean,
  maxChars: number = TEXT_IMPORT_MAX_LLM_CHARS
): { text: string; truncated: boolean; truncatedFrom: 'start' | 'end' | null } {
  if (text.length <= maxChars) {
    return { text, truncated: false, truncatedFrom: null };
  }
  if (isWhatsAppFormat) {
    let slice = text.slice(-maxChars);
    const firstNewline = slice.indexOf('\n');
    if (firstNewline > 0 && firstNewline < maxChars / 2) {
      slice = slice.slice(firstNewline + 1);
    }
    return { text: slice.trim(), truncated: true, truncatedFrom: 'end' };
  }
  return { text: text.slice(0, maxChars), truncated: true, truncatedFrom: 'start' };
}

function stripWhatsAppPrefix(line: string): string {
  let stripped = line.replace(WHATSAPP_ANDROID_RE, '').replace(WHATSAPP_IOS_RE, '');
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
 * Parse a text file or pasted message snippet for preview, date filtering, URL extraction, and note cleanup.
 */
export function parseMessageText(rawText: string, fileName?: string): ParsedMessageText {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(INVISIBLE_MARKS_RE, '');
  const lines = normalized.split('\n');
  const order = detectDateOrder(lines);

  let whatsAppLines = 0;
  let firstDate: string | null = null;
  let lastDate: string | null = null;
  const messages: ParsedMessage[] = [];
  let currentMsg: ParsedMessage | null = null;

  for (const line of lines) {
    const header = matchWhatsAppHeader(line);
    if (header) {
      whatsAppLines++;
      if (!firstDate) firstDate = header.rawDate;
      lastDate = header.rawDate;

      const dateIso = toIsoDate(header.p1, header.p2, header.year, order);
      if (dateIso) {
        currentMsg = {
          dateIso,
          monthKey: dateIso.slice(0, 7),
          rawText: line,
        };
        messages.push(currentMsg);
      } else {
        currentMsg = null;
      }
    } else if (currentMsg) {
      currentMsg.rawText += `\n${line}`;
    }
  }

  const nonEmptyLines = lines.filter((l) => l.trim().length > 0).length;
  const isWhatsAppFormat = whatsAppLines >= 2 || (whatsAppLines === 1 && nonEmptyLines <= 3);
  const messageCount = isWhatsAppFormat
    ? whatsAppLines
    : normalized.split(/\n{2,}/).filter((p) => p.trim().length > 0).length;

  const monthCounts = new Map<string, number>();
  if (isWhatsAppFormat) {
    for (const msg of messages) {
      monthCounts.set(msg.monthKey, (monthCounts.get(msg.monthKey) || 0) + 1);
    }
  }
  const availableMonths: MonthOption[] = [...monthCounts.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, count]) => ({ key, label: formatMonthLabel(key), count }));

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
    messages: isWhatsAppFormat ? messages : [],
    availableMonths,
  };
}

function getLocalIsoDaysAgo(days: number, referenceDate: Date = new Date()): string {
  const d = new Date(referenceDate.getTime() - days * 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Filter a parsed message export by date/month. Non-WhatsApp text returns unchanged for 'all'.
 */
export function filterMessageText(
  parsed: ParsedMessageText,
  filter: MessageDateFilter,
  referenceDate: Date = new Date()
): FilteredMessageResult {
  if (!parsed.isWhatsAppFormat || parsed.messages.length === 0 || filter.mode === 'all') {
    const text = parsed.messages.length > 0
      ? parsed.messages.map((m) => m.rawText).join('\n')
      : parsed.cleanedText;
    return {
      text,
      cleanedText: parsed.cleanedText,
      messageCount: parsed.messageCount,
      urls: parsed.urls,
      dateRange: parsed.dateRange,
      suggestedTitle: parsed.suggestedTitle,
    };
  }

  let selected: ParsedMessage[];
  let titleSuffix = '';

  if (filter.mode === 'last30') {
    const cutoff = getLocalIsoDaysAgo(30, referenceDate);
    selected = parsed.messages.filter((m) => m.dateIso >= cutoff);
    titleSuffix = 'Last 30 days';
  } else if (filter.mode === 'month' && filter.monthKey) {
    selected = parsed.messages.filter((m) => m.monthKey === filter.monthKey);
    titleSuffix = formatMonthLabel(filter.monthKey);
  } else if (filter.mode === 'range') {
    selected = parsed.messages.filter((m) => {
      if (filter.startDate && m.dateIso < filter.startDate) return false;
      if (filter.endDate && m.dateIso > filter.endDate) return false;
      return true;
    });
    titleSuffix =
      filter.startDate && filter.endDate
        ? `${filter.startDate} – ${filter.endDate}`
        : filter.startDate
        ? `From ${filter.startDate}`
        : filter.endDate
        ? `Up to ${filter.endDate}`
        : 'Filtered';
  } else {
    selected = parsed.messages;
  }

  const text = selected.map((m) => m.rawText).join('\n');
  const cleanedText = cleanMessageText(text);
  const urls = extractUrlsFromText(text);
  const dateRange =
    selected.length > 0
      ? { start: selected[0].dateIso, end: selected[selected.length - 1].dateIso }
      : null;
  const baseTitle = parsed.suggestedTitle
    ? parsed.suggestedTitle.replace(/\s*\([^)]*\)$/, '').trim()
    : 'Messages';
  const suggestedTitle = titleSuffix ? `${baseTitle} (${titleSuffix})` : parsed.suggestedTitle;

  return {
    text,
    cleanedText,
    messageCount: selected.length,
    urls,
    dateRange,
    suggestedTitle,
  };
}
