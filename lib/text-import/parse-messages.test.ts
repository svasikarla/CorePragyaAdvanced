import { describe, it, expect } from 'vitest';
import {
  extractUrlsFromText,
  normalizeUrlForDedup,
  cleanMessageText,
  parseMessageText,
} from './parse-messages';

describe('parse-messages', () => {
  describe('normalizeUrlForDedup', () => {
    it('lowercases host, removes fragment, and trims trailing slash', () => {
      expect(normalizeUrlForDedup('https://Example.COM/article/#section-2')).toBe(
        'https://example.com/article'
      );
    });

    it('keeps root slash and query string intact', () => {
      expect(normalizeUrlForDedup('https://example.com/?a=1')).toBe('https://example.com/?a=1');
    });

    it('strips www. prefix and tracking parameters', () => {
      expect(
        normalizeUrlForDedup('https://www.example.com/post?utm_source=wa&b=2&fbclid=xyz&a=1')
      ).toBe('https://example.com/post?a=1&b=2');
    });

    it('returns trimmed input on invalid URLs', () => {
      expect(normalizeUrlForDedup('  not-a-url  ')).toBe('not-a-url');
    });
  });

  describe('extractUrlsFromText', () => {
    it('extracts and deduplicates URLs while stripping trailing punctuation', () => {
      const text = [
        'Check https://example.com/post-1).',
        'Also read https://example.com/post-1/ and https://example.com/post-2, please!',
        'Wikipedia: https://en.wikipedia.org/wiki/AI_(disambiguation).',
      ].join('\n');

      expect(extractUrlsFromText(text)).toEqual([
        'https://example.com/post-1',
        'https://example.com/post-2',
        'https://en.wikipedia.org/wiki/AI_(disambiguation)',
      ]);
    });

    it('ignores non-http URLs and invalid hostnames', () => {
      const text = 'ftp://files.example.com/a mailto:test@example.com http://localhost/test https://valid.dev/ok';
      expect(extractUrlsFromText(text)).toEqual(['https://valid.dev/ok']);
    });

    it('strips invisible WhatsApp LTR/RTL marks around links', () => {
      const text = 'Link: \u200ehttps://example.org/clean\u200f';
      expect(extractUrlsFromText(text)).toEqual(['https://example.org/clean']);
    });
  });

  describe('cleanMessageText', () => {
    it('removes media omitted placeholders, invisible marks, and excess blank lines', () => {
      const raw = 'Line 1\u200e\r\n<Media omitted>\r\n\r\n\r\nLine 2';
      expect(cleanMessageText(raw)).toBe('Line 1\n\nLine 2');
    });
  });

  describe('parseMessageText', () => {
    it('detects Android WhatsApp export format, counts messages, and finds date range', () => {
      const sample = [
        '28/12/2026, 09:15 - Alex: Interesting post https://example.com/a',
        '28/12/2026, 09:18 - Alex: <Media omitted>',
        '29/12/2026, 21:04 - Alex: Follow up https://example.com/b',
      ].join('\n');

      const result = parseMessageText(sample);
      expect(result.isWhatsAppFormat).toBe(true);
      expect(result.messageCount).toBe(3);
      expect(result.dateRange).toEqual({ start: '28/12/2026', end: '29/12/2026' });
      expect(result.urls).toEqual(['https://example.com/a', 'https://example.com/b']);
      expect(result.suggestedTitle).toBe('Messages (28/12/2026 – 29/12/2026)');
      expect(result.cleanedText).not.toContain('<Media omitted>');
    });

    it('detects iOS WhatsApp export format', () => {
      const sample = [
        '[29/12/2026, 8:05:12 AM] Me: Read this https://news.ycombinator.com/item?id=1',
        '[29/12/2026, 8:06:00 AM] Me: Good summary of retrieval methods',
      ].join('\n');

      const result = parseMessageText(sample);
      expect(result.isWhatsAppFormat).toBe(true);
      expect(result.messageCount).toBe(2);
      expect(result.dateRange).toEqual({ start: '29/12/2026', end: '29/12/2026' });
      expect(result.urls).toEqual(['https://news.ycombinator.com/item?id=1']);
    });

    it('handles plain text notes with no URLs and prefers filename for title', () => {
      const sample = 'Meeting takeaway: focus on shipping capture before digest.\n\nSecond paragraph.';
      const result = parseMessageText(sample, 'product_notes.txt');

      expect(result.isWhatsAppFormat).toBe(false);
      expect(result.messageCount).toBe(2);
      expect(result.urls).toEqual([]);
      expect(result.suggestedTitle).toBe('product notes');
    });
  });
});
