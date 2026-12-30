import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockCreate, mockOpenAICtor } = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockOpenAICtor: vi.fn(),
}));

vi.mock('@anthropic-ai/sdk', () => ({
  Anthropic: vi.fn(),
}));

vi.mock('openai', () => ({
  default: class MockOpenAI {
    chat = { completions: { create: mockCreate } };
    constructor(opts: unknown) {
      mockOpenAICtor(opts);
    }
  },
  AzureOpenAI: vi.fn(),
}));

import {
  GeminiProvider,
  FallbackLLMProvider,
  type LLMProvider,
} from './llm-provider';

describe('GeminiProvider & FallbackLLMProvider', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.GEMINI_MODEL;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('configures OpenAI SDK against Gemini OpenAI-compatible endpoint', async () => {
    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: '{"ok":true}' } }],
      usage: { prompt_tokens: 12, completion_tokens: 8 },
    });

    const provider = new GeminiProvider('gem-key');
    expect(mockOpenAICtor).toHaveBeenCalledWith({
      apiKey: 'gem-key',
      baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    });

    const res = await provider.createCompletion({
      model: 'openai/gpt-oss-20b',
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 500,
    });

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-3.5-flash-lite',
        max_tokens: 500,
      })
    );
    expect(res).toEqual({
      content: '{"ok":true}',
      usage: { input_tokens: 12, output_tokens: 8 },
    });
  });

  it('returns primary response when Groq succeeds without calling Gemini', async () => {
    const primary: LLMProvider = {
      getProviderName: () => 'groq',
      createCompletion: vi.fn().mockResolvedValue({ content: 'groq-ok' }),
    };
    const fallback: LLMProvider = {
      getProviderName: () => 'gemini',
      createCompletion: vi.fn(),
    };

    const wrapper = new FallbackLLMProvider(primary, fallback);
    const res = await wrapper.createCompletion({
      model: 'openai/gpt-oss-20b',
      messages: [{ role: 'user', content: 'hello' }],
    });

    expect(res.content).toBe('groq-ok');
    expect(fallback.createCompletion).not.toHaveBeenCalled();
  });

  it('falls back to Gemini with translated model when primary throws', async () => {
    const primary: LLMProvider = {
      getProviderName: () => 'groq',
      createCompletion: vi.fn().mockRejectedValue(new Error('429 rate limited')),
    };
    const fallback: LLMProvider = {
      getProviderName: () => 'gemini',
      createCompletion: vi.fn().mockResolvedValue({ content: 'gemini-ok' }),
    };

    const wrapper = new FallbackLLMProvider(primary, fallback);
    const res = await wrapper.createCompletion({
      model: 'openai/gpt-oss-20b',
      messages: [{ role: 'user', content: 'hello' }],
    });

    expect(res.content).toBe('gemini-ok');
    expect(fallback.createCompletion).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gemini-3.5-flash-lite' })
    );
  });

  it('falls back to Gemini when primary returns empty content', async () => {
    const primary: LLMProvider = {
      getProviderName: () => 'groq',
      createCompletion: vi.fn().mockResolvedValue({ content: '   ' }),
    };
    const fallback: LLMProvider = {
      getProviderName: () => 'gemini',
      createCompletion: vi.fn().mockResolvedValue({ content: 'gemini-recovered' }),
    };

    const wrapper = new FallbackLLMProvider(primary, fallback);
    const res = await wrapper.createCompletion({
      model: 'openai/gpt-oss-120b',
      messages: [{ role: 'user', content: 'hello' }],
    });

    expect(res.content).toBe('gemini-recovered');
    expect(fallback.createCompletion).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gemini-3.8-flash' })
    );
  });

  it('throws descriptive combined error when both Groq and Gemini fail', async () => {
    const primary: LLMProvider = {
      getProviderName: () => 'groq',
      createCompletion: vi.fn().mockRejectedValue(new Error('groq down')),
    };
    const fallback: LLMProvider = {
      getProviderName: () => 'gemini',
      createCompletion: vi.fn().mockRejectedValue(new Error('gemini quota')),
    };

    const wrapper = new FallbackLLMProvider(primary, fallback);
    await expect(
      wrapper.createCompletion({
        model: 'openai/gpt-oss-20b',
        messages: [{ role: 'user', content: 'hello' }],
      })
    ).rejects.toThrow('groq failed (groq down); fallback gemini also failed (gemini quota)');
  });
});
