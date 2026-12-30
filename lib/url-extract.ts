/**
 * Helpers for extracting clean titles, article text, and public YouTube oEmbed metadata.
 */

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&([a-z]+);/gi, (match, name) => {
      const replacement = NAMED_ENTITIES[name.toLowerCase()];
      return replacement !== undefined ? replacement : match;
    });
}

export function extractTitleFromHtml(html: string, fallbackUrl: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (match?.[1]) {
    const cleaned = decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim();
    if (cleaned) return cleaned;
  }
  const ogMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  if (ogMatch?.[1]) {
    const cleaned = decodeHtmlEntities(ogMatch[1]).replace(/\s+/g, ' ').trim();
    if (cleaned) return cleaned;
  }
  try {
    return new URL(fallbackUrl).hostname || 'Untitled Page';
  } catch {
    return 'Untitled Page';
  }
}

function stripHtmlTagsToText(htmlFragment: string): string {
  let text = htmlFragment
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside\b[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  text = decodeHtmlEntities(text);
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Prefer semantic <article> or <main> content over full-page chrome (menus, headers, footers).
 */
export function extractTextFromHtml(html: string): string {
  try {
    const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
    if (articleMatch?.[1]) {
      const articleText = stripHtmlTagsToText(articleMatch[1]);
      if (articleText.length >= 200) return articleText;
    }

    const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
    if (mainMatch?.[1]) {
      const mainText = stripHtmlTagsToText(mainMatch[1]);
      if (mainText.length >= 200) return mainText;
    }

    // Fallback: remove <header> boilerplate too when reading full body
    const withoutHeader = html.replace(/<header\b[\s\S]*?<\/header>/gi, ' ');
    return stripHtmlTagsToText(withoutHeader);
  } catch {
    return html.substring(0, 15000);
  }
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,15}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,15}$/.test(v)) return v;
      const pathMatch = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{6,15})/);
      if (pathMatch?.[1]) return pathMatch[1];
    }
    return null;
  } catch {
    return null;
  }
}

export function isYouTubeUrl(rawUrl: string): boolean {
  return extractYouTubeVideoId(rawUrl) !== null;
}

export interface YouTubeOEmbedInfo {
  title: string;
  authorName: string;
  authorUrl?: string;
  thumbnailUrl?: string;
  canonicalUrl: string;
}

/**
 * Fetch public YouTube metadata using YouTube's official oEmbed API
 * (watch pages often return HTTP 429 to datacenter IPs).
 */
export async function fetchYouTubeOEmbed(rawUrl: string): Promise<YouTubeOEmbedInfo | null> {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
  const res = await fetch(oembedUrl, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const json = (await res.json()) as Record<string, unknown>;
  const title = typeof json.title === 'string' ? json.title.trim() : '';
  if (!title) return null;
  return {
    title,
    authorName: typeof json.author_name === 'string' ? json.author_name.trim() : 'YouTube',
    authorUrl: typeof json.author_url === 'string' ? json.author_url : undefined,
    thumbnailUrl: typeof json.thumbnail_url === 'string' ? json.thumbnail_url : undefined,
    canonicalUrl,
  };
}
