import { describe, it, expect } from 'vitest';
import {
  parseRssItems,
  buildRssSummaryText,
  buildRssSummaryJson,
} from './parse-rss';

describe('parseRssItems', () => {
  it('parses RSS items, decodes HTML entities, and strips tags', () => {
    const xml = `
      <rss><channel>
        <item>
          <title><![CDATA[AI &amp; Search: What&#39;s Next]]></title>
          <description><![CDATA[<p>Read about <b>vector DBs</b> &amp; RAG.</p>]]></description>
          <link>https://example.com/post-1</link>
          <pubDate>Thu, 01 Jan 2027 00:00:00 GMT</pubDate>
        </item>
      </channel></rss>`;

    const items = parseRssItems(xml);
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({
      title: "AI & Search: What's Next",
      description: 'Read about vector DBs & RAG.',
      link: 'https://example.com/post-1',
      pubDate: '2027-01-01T00:00:00.000Z',
    });
  });

  it('parses Atom entries with link href attributes', () => {
    const xml = `
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>Atom Headline</title>
          <summary>Short Atom summary</summary>
          <link rel="alternate" href="https://example.com/atom-1" />
          <updated>2027-01-01T02:00:00Z</updated>
        </entry>
      </feed>`;

    const items = parseRssItems(xml);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Atom Headline');
    expect(items[0].description).toBe('Short Atom summary');
    expect(items[0].link).toBe('https://example.com/atom-1');
    expect(items[0].pubDate).toBe('2027-01-01T02:00:00.000Z');
  });

  it('skips entries with blank title or invalid/missing link', () => {
    const xml = `
      <rss><channel>
        <item><title>   </title><link>https://example.com/a</link></item>
        <item><title>No Link</title><description>Missing URL</description></item>
        <item><title>Bad Scheme</title><link>javascript:alert(1)</link></item>
        <item><title>Valid</title><link>https://example.com/valid</link></item>
      </channel></rss>`;

    const items = parseRssItems(xml);
    expect(items.map((i) => i.title)).toEqual(['Valid']);
  });
});

describe('buildRssSummaryText & buildRssSummaryJson', () => {
  it('prefers RSS description for summary_text and includes key_points in summary_json', () => {
    const item = {
      title: 'Headline',
      description: 'Detailed RSS description.',
      link: 'https://example.com/1',
      pubDate: null,
    };

    expect(buildRssSummaryText(item, 'Why this matters.')).toBe('Detailed RSS description.');
    expect(buildRssSummaryJson(item, 'My Feed', 'Why this matters.')).toEqual({
      title: 'Headline',
      type: 'rss_article',
      feed_name: 'My Feed',
      summary: 'Detailed RSS description.',
      key_points: ['Why this matters.'],
    });
  });

  it('falls back to relevance snippet, then title, when description is empty', () => {
    const item = {
      title: 'Headline Only',
      description: '',
      link: 'https://example.com/2',
      pubDate: null,
    };

    expect(buildRssSummaryText(item, 'AI relevance note.')).toBe('AI relevance note.');
    expect(buildRssSummaryText(item, '')).toBe('Headline Only');
    expect(buildRssSummaryJson(item, 'My Feed', '')).toEqual({
      title: 'Headline Only',
      type: 'rss_article',
      feed_name: 'My Feed',
      summary: 'Headline Only',
    });
  });
});
