import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({}),
}));

import { createRateLimiter } from './rate-limiting';

describe('createRateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-30T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('matches /api/v1/* wildcard limit and keeps hourly TTL past 60 seconds', () => {
    const userKey = 'device:test_prefix_1';
    const path = '/api/v1/digest';

    for (let i = 0; i < 12; i++) {
      const result = createRateLimiter(userKey, path);
      expect(result.isLimited).toBe(false);
      expect(result.limit).toBe(12);
    }

    // 13th request immediately is rate-limited
    expect(createRateLimiter(userKey, path).isLimited).toBe(true);

    // Advance 2 minutes — previously CACHE_TTL=60s silently reset the bucket!
    vi.advanceTimersByTime(2 * 60 * 1000);
    expect(createRateLimiter(userKey, path).isLimited).toBe(true);

    // Advance past 1 hour — window resets cleanly
    vi.advanceTimersByTime(59 * 60 * 1000);
    const afterHour = createRateLimiter(userKey, path);
    expect(afterHour.isLimited).toBe(false);
    expect(afterHour.remaining).toBe(12);
  });

  it('uses exact endpoint limit for /api/process-text', () => {
    const result = createRateLimiter('user-pt-test', '/api/process-text');
    expect(result.isLimited).toBe(false);
    expect(result.limit).toBe(10);
  });
});
