import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';

const {
  mockGetAuthUser,
  mockFrom,
  mockSelect,
  mockEq,
  mockIn,
  mockOrder,
  mockLimit,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockFrom: vi.fn(),
  mockSelect: vi.fn(),
  mockEq: vi.fn(),
  mockIn: vi.fn(),
  mockOrder: vi.fn(),
  mockLimit: vi.fn(),
}));

vi.mock('next/server', () => ({
  NextResponse: {
    json: vi.fn((data, options) => ({ ...data, status: options?.status || 200 })),
  },
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getUser: mockGetAuthUser },
    from: mockFrom,
  }),
}));

describe('POST /api/check-urls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ data: { user: { id: 'owner-1' } }, error: null });

    mockFrom.mockReturnValue({ select: mockSelect });
    mockSelect.mockReturnValue({ eq: mockEq });
    mockEq.mockReturnValue({ in: mockIn });
    mockIn.mockReturnValue({ order: mockOrder });
    mockOrder.mockReturnValue({ limit: mockLimit });
    mockLimit.mockResolvedValue({
      data: [
        { source_ref: 'https://Example.com/saved/' },
        { source_ref: 'https://blog.dev/post#top' },
      ],
      error: null,
    });
  });

  it('returns 401 when auth header is missing', async () => {
    const req = new Request('http://localhost/api/check-urls', { method: 'POST' });
    const res = (await POST(req)) as any;
    expect(res.status).toBe(401);
  });

  it('returns 400 when urls array is missing', async () => {
    const req = new Request('http://localhost/api/check-urls', {
      method: 'POST',
      headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const res = (await POST(req)) as any;
    expect(res.status).toBe(400);
  });

  it('scopes query to authenticated user and detects normalized duplicates', async () => {
    const req = new Request('http://localhost/api/check-urls', {
      method: 'POST',
      headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        urls: [
          'https://example.com/saved',
          'https://blog.dev/post',
          'https://newsite.org/article',
        ],
      }),
    });

    const res = (await POST(req)) as any;
    expect(res.status).toBe(200);
    expect(mockEq).toHaveBeenCalledWith('user_id', 'owner-1');
    expect(res.existing).toEqual([
      'https://example.com/saved',
      'https://blog.dev/post',
    ]);
  });
});
