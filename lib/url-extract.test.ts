import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  decodeHtmlEntities,
  extractTitleFromHtml,
  extractTextFromHtml,
  extractYouTubeVideoId,
  isYouTubeUrl,
  fetchYouTubeOEmbed,
} from './url-extract';

describe('url-extract', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('decodeHtmlEntities', () => {
    it('decodes named, decimal, and hex entities', () => {
      expect(decodeHtmlEntities('&quot;AI&quot; &amp; Co&#39;s &#x2014; Next&nbsp;Gen')).toBe(
        '"AI" & Co\'s — Next Gen'
      );
    });
  });

  describe('extractTitleFromHtml', () => {
    it('decodes entities and handles attributes/newlines in title tags', () => {
      const html = '<html><head><title lang="en">\n  &quot;That era&quot; is behind us\n</title></head></html>';
      expect(extractTitleFromHtml(html, 'https://example.com')).toBe('"That era" is behind us');
    });

    it('falls back to og:title or hostname', () => {
      const html = '<meta property="og:title" content="OG &amp; Title" />';
      expect(extractTitleFromHtml(html, 'https://example.com')).toBe('OG & Title');
      expect(extractTitleFromHtml('<html></html>', 'https://news.example.com/a')).toBe('news.example.com');
    });
  });

  describe('extractTextFromHtml', () => {
    it('prefers <article> content over nav/header/footer noise', () => {
      const bodyText = 'This is a real article about software engineering and modern AI tools. '.repeat(6);
      const html = `
        <html>
          <body>
            <header>Menu Item 1 Menu Item 2 Sign In Subscribe</header>
            <nav>Home Tech Sports</nav>
            <article><p>${bodyText}</p></article>
            <footer>Copyright 2026 Cookie Policy</footer>
          </body>
        </html>`;
      const extracted = extractTextFromHtml(html);
      expect(extracted).toContain('real article about software engineering');
      expect(extracted).not.toContain('Menu Item 1');
      expect(extracted).not.toContain('Cookie Policy');
    });

    it('falls back to <main> when <article> is absent', () => {
      const mainText = 'Main documentation section describing deployment and configuration steps. '.repeat(6);
      const html = `<header>Top Nav</header><main>${mainText}</main><footer>Footer</footer>`;
      const extracted = extractTextFromHtml(html);
      expect(extracted).toContain('Main documentation section');
      expect(extracted).not.toContain('Top Nav');
    });
  });

  describe('YouTube helpers', () => {
    it('extracts video IDs from youtu.be, watch, shorts, and embed URLs', () => {
      expect(extractYouTubeVideoId('https://youtu.be/dJ0jGkzyATg?si=abc')).toBe('dJ0jGkzyATg');
      expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=5FeEVWrJgAg&t=10')).toBe('5FeEVWrJgAg');
      expect(extractYouTubeVideoId('https://youtube.com/shorts/mCnTuesNenw?si=xyz')).toBe('mCnTuesNenw');
      expect(isYouTubeUrl('https://youtu.be/8HVwFgct87M')).toBe(true);
      expect(isYouTubeUrl('https://example.com/video')).toBe(false);
    });

    it('fetches public metadata via YouTube oEmbed', async () => {
      const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          title: 'GitHub Trending Today #65',
          author_name: 'Github Awesome',
          author_url: 'https://www.youtube.com/@GithubAwesome',
          thumbnail_url: 'https://i.ytimg.com/vi/dJ0jGkzyATg/hqdefault.jpg',
        }),
      } as Response);

      const info = await fetchYouTubeOEmbed('https://youtu.be/dJ0jGkzyATg?si=abc');
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('https://www.youtube.com/oembed?url='),
        expect.any(Object)
      );
      expect(info).toEqual({
        title: 'GitHub Trending Today #65',
        authorName: 'Github Awesome',
        authorUrl: 'https://www.youtube.com/@GithubAwesome',
        thumbnailUrl: 'https://i.ytimg.com/vi/dJ0jGkzyATg/hqdefault.jpg',
        canonicalUrl: 'https://www.youtube.com/watch?v=dJ0jGkzyATg',
      });
    });
  });
});
