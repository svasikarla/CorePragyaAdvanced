import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockCallLLMWithUsage, mockAddTokens, MockFatalError } = vi.hoisted(() => {
  class FakeFatalError extends Error {
    constructor(message: string) {
      super(message);
      this.name = "FatalError";
    }
  }
  return {
    mockCallLLMWithUsage: vi.fn(),
    mockAddTokens: vi.fn(),
    MockFatalError: FakeFatalError,
  };
});

vi.mock("workflow", () => ({
  FatalError: MockFatalError,
}));

vi.mock("@/lib/research/llm-adapter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/research/llm-adapter")>();
  return {
    ...actual,
    callLLMWithUsage: mockCallLLMWithUsage,
  };
});

vi.mock("@/lib/idea-validator/store", () => ({
  ideaStore: {
    addTokens: mockAddTokens,
  },
}));

vi.mock("@/lib/shared/index-to-kb", () => ({
  indexArtifactToKB: vi.fn(),
}));

import {
  DEFAULT_WEIGHTS,
  scoperOutputSchema,
  painMinerOutputSchema,
  type IdeaValidatorConfig,
} from "@/types/idea-validator";
import { hashEvidence, quoteIsReal, totalScore } from "@/lib/idea-validator/scoring";
import { filterVerifiedQuotes, runTrackedLLM } from "@/lib/idea-validator/steps";

const BASE_CONFIG: IdeaValidatorConfig = {
  domain: "Dental clinic follow-ups",
  targetUser: "Clinic practice managers",
  skills: "Full-stack TypeScript",
  budget: "$500/mo",
  constraints: "Solo builder",
  weights: DEFAULT_WEIGHTS,
  provider: "anthropic",
  model: "claude-sonnet-4-6",
  tokenCap: 5000,
  indexToKB: false,
};

describe("Idea Validator scoring & verification", () => {
  it("scores missing-evidence criteria as 1 so gaps never lift an idea rank", () => {
    const wellEvidenced = totalScore(
      [
        { criterion: "pain", score: 4, evidence_ids: ["e1"] },
        { criterion: "willingness_to_pay", score: 4, evidence_ids: ["e2"] },
        { criterion: "market", score: 3, evidence_ids: ["e3"] },
        { criterion: "feasibility", score: 4, evidence_ids: ["e4"] },
        { criterion: "defensibility", score: 3, evidence_ids: ["e5"] },
        { criterion: "founder_fit", score: 4, evidence_ids: ["e6"] },
      ],
      DEFAULT_WEIGHTS
    );

    const gappyIdea = totalScore(
      [
        { criterion: "pain", score: 5, evidence_ids: ["e1"] },
        { criterion: "willingness_to_pay", score: 5, evidence_ids: [] }, // no evidence -> scored 1
        { criterion: "market", score: 5, evidence_ids: [] }, // no evidence -> scored 1
        { criterion: "feasibility", score: 5, evidence_ids: [] },
        { criterion: "defensibility", score: 5, evidence_ids: [] },
        { criterion: "founder_fit", score: 5, evidence_ids: [] },
      ],
      DEFAULT_WEIGHTS
    );

    expect(wellEvidenced).toBe(3.8);
    expect(gappyIdea).toBe(2.0);
    expect(wellEvidenced).toBeGreaterThan(gappyIdea);
  });

  it("verifies real quotes and rejects altered or invented quotes", () => {
    const source =
      "We spend at least four hours every Friday manually chasing unpaid invoices in spreadsheets and emailing clients twice.";
    expect(
      quoteIsReal("four hours every Friday manually chasing unpaid invoices", source)
    ).toBe(true);
    expect(
      quoteIsReal("five hours every Monday chasing invoices", source)
    ).toBe(false);
    expect(quoteIsReal("too short", source)).toBe(false);

    const { verified, dropped } = filterVerifiedQuotes(
      [
        { quote: "manually chasing unpaid invoices in spreadsheets", source_url: "https://example.com/1" },
        { quote: "we happily pay $500 a month for this invented quote", source_url: "https://example.com/1" },
      ],
      new Map([["https://example.com/1", source]])
    );
    expect(verified).toHaveLength(1);
    expect(dropped).toBe(1);
  });

  it("produces deterministic content hashes for idempotent repeated steps", () => {
    const h1 = hashEvidence("complaint", "  “Too   slow” to reconcile! ", "HTTPS://EXAMPLE.COM/A");
    const h2 = hashEvidence("complaint", '"too slow" to reconcile!', "https://example.com/a");
    expect(h1).toBe(h2);
  });

  it("rejects incomplete/invalid JSON outputs via Zod", () => {
    expect(() =>
      scoperOutputSchema.parse({ queries: ["only one query"] })
    ).toThrow();
    expect(() =>
      painMinerOutputSchema.parse({
        evidence: [{ quote: "short", source_url: "not-a-url" }],
      })
    ).toThrow();
  });
});

describe("runTrackedLLM token cap enforcement", () => {
  beforeEach(() => vi.clearAllMocks());

  it("records token usage and throws FatalError when cap is exceeded", async () => {
    mockCallLLMWithUsage.mockResolvedValue({
      content: '{"ok":true}',
      usage: { input_tokens: 4000, output_tokens: 2000 },
    });
    mockAddTokens.mockResolvedValue(6000);

    await expect(
      runTrackedLLM("job-1", BASE_CONFIG, "sys", "user")
    ).rejects.toThrow(/Token cap exceeded/);

    expect(mockAddTokens).toHaveBeenCalledWith("job-1", 6000);
  });

  it("returns content when usage is within token cap", async () => {
    mockCallLLMWithUsage.mockResolvedValue({
      content: '{"ok":true}',
      usage: { input_tokens: 1000, output_tokens: 500 },
    });
    mockAddTokens.mockResolvedValue(1500);

    const content = await runTrackedLLM("job-1", BASE_CONFIG, "sys", "user");
    expect(content).toBe('{"ok":true}');
  });
});
