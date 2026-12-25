import { createHash } from "crypto";
import { CRITERIA, type Criterion, type IdeaReport, type IdeaEvidenceRow } from "@/types/idea-validator";

export interface ScoreInput {
  criterion: Criterion;
  score: number;
  evidence_ids: string[];
}

/**
 * Deterministic weighted scoring in code.
 * Any criterion without cited evidence scores 1 ("Assumption"),
 * so evidence gaps can never lift an idea's rank.
 */
export function totalScore(
  scores: ScoreInput[],
  weights: Record<Criterion, number>
): number {
  let sum = 0;
  let weight = 0;
  for (const c of CRITERIA) {
    const s = scores.find((x) => x.criterion === c);
    const effective = s && s.evidence_ids.length > 0 ? clampScore(s.score) : 1;
    const w = Math.max(0, weights[c] ?? 0);
    sum += effective * w;
    weight += w;
  }
  if (weight === 0) return 1;
  return Math.round((sum / weight) * 10) / 10;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(5, Math.max(1, Math.round(value)));
}

const clean = (t: string) =>
  t
    .toLowerCase()
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Rejects quotes the model invented or altered.
 * Quote must be at least 15 normalized chars and appear verbatim in sourceText.
 */
export function quoteIsReal(quote: string, sourceText: string): boolean {
  const q = clean(quote);
  return q.length >= 15 && clean(sourceText).includes(q);
}

/**
 * Stable hash for idempotent evidence upserts on (job_id, content_hash).
 */
export function hashEvidence(kind: string, quote: string, sourceUrl?: string | null): string {
  const normalized = `${kind}|${clean(quote)}|${(sourceUrl ?? "").trim().toLowerCase()}`;
  return createHash("sha256").update(normalized).digest("hex").slice(0, 32);
}

/**
 * Normalize a date string from search results into ISO YYYY-MM-DD or null.
 */
export function normalizeDate(raw?: string | null): string | null {
  if (!raw || raw === "unknown") return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

/**
 * Render an Idea Validator report to clean Markdown for download and KB indexing.
 */
export function buildMarkdownReport(
  report: IdeaReport,
  evidence: IdeaEvidenceRow[]
): string {
  const evMap = new Map(evidence.map((e) => [e.id, e]));
  const lines: string[] = [
    `# Idea Validator Report: ${report.domain}`,
    "",
    `**Target user:** ${report.target_user}`,
    `**Generated:** ${new Date(report.generated_at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`,
    `**Evidence found:** ${report.evidence_summary.total_found} total (${report.evidence_summary.verified_web} verified web quotes, ${report.evidence_summary.user_input} user inputs, ${report.evidence_summary.contradictions} contradicting)`,
    "",
    `> **Note:** ${report.disclaimer}`,
    "",
  ];

  if (report.kill_criteria.length > 0) {
    lines.push("## Kill Criteria", "");
    for (const kc of report.kill_criteria) {
      lines.push(`- ${kc}`);
    }
    lines.push("");
  }

  lines.push("## Shortlisted Problems", "");

  report.shortlist.forEach((item, idx) => {
    lines.push(`### ${idx + 1}. ${item.title} — Score: ${item.total.toFixed(1)} / 5.0`, "");
    lines.push(item.summary, "");

    if (item.assumptions.length > 0) {
      lines.push(`**Assumptions (scored 1 due to missing evidence):** ${item.assumptions.join(", ")}`, "");
    }

    lines.push("#### Red Team Case (Strongest Argument to Kill It)", "", item.kill_case, "");

    lines.push("#### Criterion Scores", "", "| Criterion | Score | Effective | Rationale | Evidence |", "|---|---|---|---|---|");
    for (const s of item.scores) {
      const refs =
        s.evidence_ids.length > 0
          ? s.evidence_ids
              .map((id) => {
                const ev = evMap.get(id);
                if (!ev) return id.slice(0, 6);
                return ev.source_url ? `[${ev.kind}](${ev.source_url})` : ev.kind;
              })
              .join(", ")
          : "Assumption (none)";
      const safeRationale = s.rationale.replace(/\|/g, "\\|").replace(/\n+/g, " ");
      lines.push(`| ${s.criterion} | ${s.score}/5 | ${s.effective_score}/5 | ${safeRationale} | ${refs} |`);
    }
    lines.push("");
  });

  lines.push("## Evidence Appendix", "");
  for (const ev of evidence) {
    const src = ev.source_url ? ` (${ev.source_url})` : "";
    const tag = ev.stance === "contradicts" ? "CONTRADICTS" : "SUPPORTS";
    lines.push(`- **[${ev.kind} · ${tag}${ev.verified ? " · verified" : ""}]** "${ev.quote}"${src}`);
  }

  return lines.join("\n");
}
