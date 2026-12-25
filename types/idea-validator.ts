import { z } from "zod";
import type { Provider } from "@/types/research";

// ── Criteria & Weights ────────────────────────────────────────────────────────

export const CRITERIA = [
  "pain",
  "willingness_to_pay",
  "market",
  "feasibility",
  "defensibility",
  "founder_fit",
] as const;

export type Criterion = (typeof CRITERIA)[number];

export const CRITERION_LABELS: Record<Criterion, string> = {
  pain: "Pain Intensity",
  willingness_to_pay: "Willingness to Pay",
  market: "Market Size & Timing",
  feasibility: "Feasibility",
  defensibility: "Defensibility",
  founder_fit: "Founder Fit",
};

export const DEFAULT_WEIGHTS: Record<Criterion, number> = {
  pain: 5,
  willingness_to_pay: 5,
  market: 3,
  feasibility: 3,
  defensibility: 2,
  founder_fit: 2,
};

export const DEFAULT_TOKEN_CAP = 120_000;

export const weightsSchema = z.object({
  pain: z.number().int().min(1).max(5),
  willingness_to_pay: z.number().int().min(1).max(5),
  market: z.number().int().min(1).max(5),
  feasibility: z.number().int().min(1).max(5),
  defensibility: z.number().int().min(1).max(5),
  founder_fit: z.number().int().min(1).max(5),
});

export const ideaValidatorConfigSchema = z.object({
  domain: z.string().min(3).max(400),
  targetUser: z.string().min(3).max(400),
  skills: z.string().max(600).default(""),
  budget: z.string().max(200).default(""),
  constraints: z.string().max(600).default(""),
  weights: weightsSchema.default(DEFAULT_WEIGHTS),
  provider: z.enum(["anthropic", "openai", "groq"]).default("anthropic"),
  model: z.string().min(1).default("claude-sonnet-4-6"),
  tokenCap: z.number().int().min(10_000).max(500_000).default(DEFAULT_TOKEN_CAP),
  indexToKB: z.boolean().optional().default(true),
});

export type IdeaValidatorConfig = z.infer<typeof ideaValidatorConfigSchema> & {
  provider: Provider;
};

// ── Agent Output Zod Schemas ──────────────────────────────────────────────────

export const scoperOutputSchema = z.object({
  queries: z.array(z.string().min(5).max(200)).length(3),
  angles: z.array(z.string().min(3).max(200)).min(1).max(3).default([]),
  kill_criteria: z.array(z.string().min(5).max(300)).min(1).max(6),
  search_notes: z.string().max(500).optional().default(""),
});
export type ScoperOutput = z.infer<typeof scoperOutputSchema>;

export const painMinerItemSchema = z.object({
  quote: z.string().min(15).max(600),
  source_url: z.string().url(),
  published_at: z.string().nullable().optional(),
  stance: z.enum(["supports", "contradicts"]).default("supports"),
});
export const painMinerOutputSchema = z.object({
  evidence: z.array(painMinerItemSchema).max(15),
});
export type PainMinerOutput = z.infer<typeof painMinerOutputSchema>;

export const clusterItemSchema = z.object({
  slug: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/),
  title: z.string().min(4).max(160),
  summary: z.string().min(15).max(1000),
  evidence_ids: z.array(z.string().min(1)).min(1),
});
export const clustererOutputSchema = z.object({
  clusters: z.array(clusterItemSchema).min(1).max(8),
});
export type ClustererOutput = z.infer<typeof clustererOutputSchema>;

export const evaluatorEvidenceItemSchema = z.object({
  kind: z.enum(["competitor", "why_now"]),
  stance: z.enum(["supports", "contradicts"]).default("supports"),
  quote: z.string().min(15).max(600),
  source_url: z.string().url(),
  published_at: z.string().nullable().optional(),
});

export const evaluatorScoreSchema = z.object({
  criterion: z.enum(CRITERIA),
  score: z.number().int().min(1).max(5),
  rationale: z.string().min(10).max(600),
  evidence_ids: z.array(z.string()).default([]),
});

export const evaluatorOutputSchema = z.object({
  new_evidence: z.array(evaluatorEvidenceItemSchema).max(10).default([]),
  scores: z.array(evaluatorScoreSchema).min(1).max(6),
});
export type EvaluatorOutput = z.infer<typeof evaluatorOutputSchema>;

export const redTeamOutputSchema = z.object({
  kill_case: z.string().min(30).max(2000),
  weakest_criterion: z.enum(CRITERIA).optional(),
  key_risks: z.array(z.string().min(5).max(300)).min(1).max(5).default([]),
  what_would_disprove_it: z.string().max(600).optional().default(""),
});
export type RedTeamOutput = z.infer<typeof redTeamOutputSchema>;

// ── Gate 1 Request Schema ─────────────────────────────────────────────────────

export const gate1PayloadSchema = z.object({
  clusterIds: z.array(z.string().uuid()).min(1).max(3),
  userNotes: z.string().max(4000).optional().default(""),
  pastedEvidence: z
    .array(
      z.object({
        clusterId: z.string().uuid().optional().nullable(),
        quote: z.string().min(15).max(1500),
        sourceUrl: z.string().url().optional().or(z.literal("")).nullable(),
        stance: z.enum(["supports", "contradicts"]).default("supports"),
      })
    )
    .max(10)
    .optional()
    .default([]),
});
export type Gate1Payload = z.infer<typeof gate1PayloadSchema>;

// ── Database / API View Models ────────────────────────────────────────────────

export type IdeaJobStatus =
  | "queued"
  | "running"
  | "awaiting_input"
  | "done"
  | "error"
  | "cancelled";

export type IdeaAgentStatus = "idle" | "running" | "done" | "error";

export type EvidenceKind =
  | "complaint"
  | "competitor"
  | "why_now"
  | "user_input"
  | "interview"
  | "test_result";

export interface IdeaAgentRow {
  job_id: string;
  agent_id: string;
  name: string;
  status: IdeaAgentStatus;
  note: string | null;
  updated_at: string;
}

export interface IdeaEvidenceRow {
  id: string;
  job_id: string;
  cluster_id: string | null;
  kind: EvidenceKind;
  stance: "supports" | "contradicts";
  quote: string;
  source_url: string | null;
  published_at: string | null;
  verified: boolean;
  content_hash: string;
  created_at: string;
}

export interface IdeaScoreRow {
  cluster_id: string;
  criterion: Criterion;
  score: number;
  rationale: string;
  evidence_ids: string[];
}

export interface IdeaClusterRow {
  id: string;
  job_id: string;
  slug: string;
  title: string;
  summary: string;
  selected: boolean;
  total: number | null;
  kill_case: string | null;
}

export interface IdeaReportCluster {
  cluster_id: string;
  slug: string;
  title: string;
  summary: string;
  total: number;
  kill_case: string;
  evidence_count: number;
  assumptions: Criterion[];
  scores: Array<{
    criterion: Criterion;
    score: number;
    effective_score: number;
    rationale: string;
    evidence_ids: string[];
    is_assumption: boolean;
  }>;
}

export interface IdeaReport {
  generated_at: string;
  domain: string;
  target_user: string;
  weights: Record<Criterion, number>;
  kill_criteria: string[];
  evidence_summary: {
    total_found: number;
    verified_web: number;
    user_input: number;
    contradictions: number;
  };
  shortlist: IdeaReportCluster[];
  disclaimer: string;
}

export interface IdeaJobRow {
  id: string;
  user_id: string;
  run_id: string | null;
  status: IdeaJobStatus;
  stage: string;
  config: IdeaValidatorConfig;
  scope: ScoperOutput | null;
  report: IdeaReport | null;
  tokens_used: number;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface IdeaJobDetail {
  job: IdeaJobRow;
  agents: IdeaAgentRow[];
  clusters: IdeaClusterRow[];
  evidence: IdeaEvidenceRow[];
  scores: IdeaScoreRow[];
}
