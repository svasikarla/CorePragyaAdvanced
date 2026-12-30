import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';

const {
  mockGetAuthUser,
  mockFrom,
  mockInsert,
  mockSingle,
  mockCreateCompletion,
  mockRecordTokenUsage,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockFrom: vi.fn(),
  mockInsert: vi.fn(),
  mockSingle: vi.fn(),
  mockCreateCompletion: vi.fn(),
  mockRecordTokenUsage: vi.fn(),
}));

vi.mock('next/server', () => ({
  NextResponse: {
    json: vi.fn((data, options) => ({ ...data, status: options?.status || 200 })),
  },
  after: vi.fn((fn) => fn),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getUser: mockGetAuthUser },
    from: mockFrom,
  }),
}));

vi.mock('@/lib/ai-clients', () => ({
  getLLMProvider: () => ({ createCompletion: mockCreateCompletion }),
  getModelForProvider: vi.fn((m) => m),
}));

vi.mock('@/lib/rate-limiting', () => ({
  recordTokenUsage: mockRecordTokenUsage,
}));

function createTestFile(content: string, name: string, type: string): File {
  const file = new File([content], name, { type });
  if (typeof file.text !== 'function') {
    file.text = () => Promise.resolve(content);
  }
  return file;
}

describe('POST /api/process-text', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null });

    mockFrom.mockReturnValue({ insert: mockInsert });
    mockInsert.mockReturnValue({
      select: vi.fn().mockReturnValue({ single: mockSingle }),
    });
    mockSingle.mockImplementation(async () => {
      const inserted = mockInsert.mock.calls[0]?.[0];
      return { data: { id: 'kb-note-1', ...inserted }, error: null };
    });

    mockCreateCompletion.mockResolvedValue({
      content: JSON.stringify({
        title: 'AI Summary Note',
        summary_text: 'Concise summary of the pasted messages.',
        summary_json: {
          key_points: ['Point 1', 'Point 2'],
          main_ideas: ['Idea 1'],
          insights: ['Insight 1'],
        },
        category: 'Technology',
      }),
      usage: { input_tokens: 100, output_tokens: 50 },
    });
  });

  it('returns 401 when Authorization header is missing', async () => {
    const req = new Request('http://localhost/api/process-text', { method: 'POST' });
    const res = (await POST(req)) as any;
    expect(res.status).toBe(401);
  });

  it('returns 400 when text is too short', async () => {
    const req = new Request('http://localhost/api/process-text', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'hi' }),
    });
    const res = (await POST(req)) as any;
    expect(res.status).toBe(400);
  });

  it('saves pasted text JSON as source_type="note" scoped to user', async () => {
    const req = new Request('http://localhost/api/process-text', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: '29/12/2026, 10:00 - Me: Notes about local LLMs and https://example.com/llm\n<Media omitted>',
        sourceRef: 'WhatsApp notes',
      }),
    });

    const res = (await POST(req)) as any;
    expect(res.status).toBe(200);
    expect(res.success).toBe(true);
    expect(res.urlsFound).toBe(1);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        source_type: 'note',
        source_ref: 'WhatsApp notes',
        title: 'AI Summary Note',
        category: 'Technology',
      })
    );
    expect(mockInsert.mock.calls[0][0].raw_text).not.toContain('<Media omitted>');
    expect(mockRecordTokenUsage).toHaveBeenCalledWith('user-123', '/api/process-text', 'claude-3-haiku', 100, 50);
  });

  it('accepts multipart .txt file upload and respects user title', async () => {
    const formData = new FormData();
    formData.append(
      'file',
      createTestFile('Long enough meeting notes to summarize cleanly.', 'meeting.txt', 'text/plain')
    );
    formData.append('title', 'Custom Title');

    const req = new Request('http://localhost/api/process-text', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
    });
    req.formData = async () => formData;
    Object.defineProperty(req, 'headers', {
      value: new Headers({
        Authorization: 'Bearer token',
        'content-type': 'multipart/form-data; boundary=test',
      }),
    });

    const res = (await POST(req)) as any;
    expect(res.status).toBe(200);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        source_type: 'note',
        source_ref: 'meeting.txt',
        title: 'Custom Title',
      })
    );
  });

  it('rejects non-text file uploads even when MIME is empty', async () => {
    const formData = new FormData();
    formData.append('file', createTestFile('binary-data', 'image.png', ''));

    const req = new Request('http://localhost/api/process-text', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
    });
    req.formData = async () => formData;
    Object.defineProperty(req, 'headers', {
      value: new Headers({
        Authorization: 'Bearer token',
        'content-type': 'multipart/form-data; boundary=test',
      }),
    });

    const res = (await POST(req)) as any;
    expect(res.status).toBe(400);
  });

  it('falls back gracefully when AI response is invalid JSON', async () => {
    mockCreateCompletion.mockResolvedValue({ content: 'not json at all', usage: { input_tokens: 5, output_tokens: 5 } });

    const req = new Request('http://localhost/api/process-text', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'A fallback note with enough content to store properly.' }),
    });

    const res = (await POST(req)) as any;
    expect(res.status).toBe(200);
    expect(res.data.summary_text).toContain('A fallback note');
    expect(res.data.category).toBe('Other');
  });
});
