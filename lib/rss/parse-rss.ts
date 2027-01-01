import { decodeHtmlEntities } from '@/lib/url-extract';

export interface ParsedRssItem {
  title: string;
  description: string;
  link: string;
  pubDate: string | null;
}

const MAX_SUMMARY_LENGTH = 500;

function cleanRssText(raw: string): string {
  const withoutCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const withoutTags = withoutCdata.replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function extractLink(block: string): string {
  const textLink = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
  if (textLink?.[1]) {
    const candidate = cleanRssText(textLink[1]);
    if (candidate) return candidate;
  }
  const attrLink =
    block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i) ||
    block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (attrLink?.[1]) {
    return decodeHtmlEntities(attrLink[1]).trim();
  }
  return '';
}

function extractDate(block: string): string | null {
  const match =
    block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) ||
    block.match(/<published[^>]*>([\s\S]*?)<\/published>/i) ||
    block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i);
  if (!match?.[1]) return null;
  const parsed = new Date(cleanRssText(match[1]));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Parse RSS <item> and Atom <entry> blocks, decoding HTML entities and skipping
 * entries without a non-empty title or valid http(s) link.
 */
export function parseRssItems(xml: string): ParsedRssItem[] {
  const items: ParsedRssItem[] = [];
  const blocks =
    xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ||
    xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ||
    [];

  for (const block of blocks) {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (!titleMatch?.[1]) continue;

    const title = cleanRssText(titleMatch[1]);
    const link = extractLink(block);
    if (!title || !isValidHttpUrl(link)) continue;

    const descMatch =
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) ||
      block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i) ||
      block.match(/<content[^>]*>([\s\S]*?)<\/content>/i);

    const description = descMatch?.[1] ? cleanRssText(descMatch[1]) : '';
    items.push({
      title,
      description,
      link,
      pubDate: extractDate(block),
    });
  }

  return items;
}

export function buildRssSummaryText(item: ParsedRssItem, relevanceSnippet?: string | null): string {
  const snippet = typeof relevanceSnippet === 'string' ? relevanceSnippet.trim() : '';
  const desc = typeof item.description === 'string' ? item.description.trim() : '';
  const chosen = desc || snippet || item.title;
  if (chosen.length <= MAX_SUMMARY_LENGTH) return chosen;
  return `${chosen.slice(0, MAX_SUMMARY_LENGTH - 3).trimEnd()}...`;
}

export function buildRssSummaryJson(
  item: ParsedRssItem,
  feedName: string,
  relevanceSnippet?: string | null
): Record<string, unknown> {
  const snippet = typeof relevanceSnippet === 'string' ? relevanceSnippet.trim() : '';
  const desc = typeof item.description === 'string' ? item.description.trim() : '';
  const summaryText = buildRssSummaryText(item, snippet);
  const keyPoints: string[] = [];
  if (snippet) {
    keyPoints.push(snippet);
  } else if (desc && desc !== item.title) {
    keyPoints.push(summaryText);
  }

  return {
    title: item.title,
    type: 'rss_article',
    feed_name: feedName,
    summary: summaryText,
    ...(keyPoints.length > 0 ? { key_points: keyPoints } : {}),
  };
}
