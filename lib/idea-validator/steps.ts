import { FatalError } from "workflow";
import { callLLMWithUsage, parseJSON } from "@/lib/research/llm-adapter";
import { searchWebOrThrow } from "@/lib/research/search/tavily";
import { indexArtifactToKB } from "@/lib/shared/index-to-kb";
import {
  CRITERIA,
  DEFAULT_TOKEN_CAP,
  DEFAULT_WEIGHTS,
  clustererOutputSchema,
  evaluatorOutputSchema,
  painMinerOutputSchema,
  redTeamOutputSchema,
  scoperOutputSchema,
  type IdeaJobStatus,
  type IdeaReport,
  type IdeaReportCluster,
  type IdeaValidatorConfig,
} from "@/types/idea-validator";
import {
  CLUSTERER_SYSTEM,
  EVALUATOR_SYSTEM,
  PAIN_MINER_SYSTEM,
  RED_TEAM_SYSTEM,
  SCOPER_SYSTEM,
} from "./prompts";
import {
  buildMarkdownReport,
  hashEvidence,
  normalizeDate,
  quoteIsReal,
  totalScore,
} from "./scoring";
import { ideaStore } from "./store";

// ── Shared helpers (exported for unit tests) ──────────────────────────────────

export async function runTrackedLLM(
  jobId: string,
  config: IdeaValidatorConfig,
  system: string,
  userMessage: string,
  maxTokens = 2048
): Promise<string> {
  const { content, usage } = await callLLMWithUsage({
    provider: config.provider,
    model: config.model,
    system,
    messages: [{ role: "user", content: userMessage }],
    temperature: 0.2,
    max_tokens: maxTokens,
  });

  const used = (usage?.input_tokens ?? 0) + (usage?.output_tokens ?? 0);
  const cap = config.tokenCap ?? DEFAULT_TOKEN_CAP;
  const total = await ideaStore.addTokens(jobId, used);
  if (total > cap) {
    throw new FatalError(`Token cap exceeded (${total} > ${cap})`);
  }

  return content;
}

export function filterVerifiedQuotes<
  T extends { quote: string; source_url: string }
>(
  items: T[],
  sourceContentByUrl: Map<string, string>
): { verified: T[]; dropped: number } {
  const verified: T[] = [];
  let dropped = 0;

  for (const item of items) {
    const sourceText = sourceContentByUrl.get(item.source_url);
    if (sourceText && quoteIsReal(item.quote, sourceText)) {
      verified.push(item);
    } else {
      dropped++;
    }
  }

  return { verified, dropped };
}

function wrapSourceData(
  results: Array<{ title: string; url: string; date: string; content: string }>
): string {
  const body = results
    .map(
      (r, i) =>
        `[${i + 1}] Title: ${r.title}\nURL: ${r.url}\nPublished: ${r.date}\nContent: ${r.content.slice(0, 1800)}`
    )
    .join("\n\n---\n\n");
  return `<source_data>\n${body}\n</source_data>`;
}

// ── Workflow Steps (each with "use step" on its own line) ─────────────────────

export async function setStatus(
  jobId: string,
  status: IdeaJobStatus,
  stage: string
): Promise<void> {
  "use step";
  await ideaStore.updateJob(jobId, { status, stage });
}

export async function fail(jobId: string, message: string): Promise<void> {
  "use step";
  await ideaStore.updateJob(jobId, {
    status: "error",
    error: message.slice(0, 500),
  });
}

export async function scope(jobId: string): Promise<{ queries: string[] }> {
  "use step";
  const job = await ideaStore.getJob(jobId);
  if (!job) throw new FatalError(`Idea job ${jobId} not found`);
  const config = job.config;

  await ideaStore.updateJob(jobId, { status: "running", stage: "scope" });
  await ideaStore.setAgent(jobId, "scoper", "Scoper", "running", "Designing search angles");

  try {
    // Save founder inputs as verified user_input evidence so founder_fit & budget cite real rows
    const userInputs: Array<{ quote: string }> = [
      { quote: `Target user: ${config.targetUser}` },
    ];
    if (config.skills.trim()) userInputs.push({ quote: `Founder skills: ${config.skills.trim()}` });
    if (config.budget.trim()) userInputs.push({ quote: `Budget & resources: ${config.budget.trim()}` });
    if (config.constraints.trim()) userInputs.push({ quote: `Constraints: ${config.constraints.trim()}` });

    await ideaStore.upsertEvidence(
      userInputs.map((u) => ({
        job_id: jobId,
        kind: "user_input" as const,
        stance: "supports" as const,
        quote: u.quote,
        source_url: null,
        published_at: null,
        verified: true,
        content_hash: hashEvidence("user_input", u.quote, null),
      }))
    );

    const prompt = [
      `Domain: ${config.domain}`,
      `Target user: ${config.targetUser}`,
      `Skills: ${config.skills || "Not specified"}`,
      `Budget: ${config.budget || "Not specified"}`,
      `Constraints: ${config.constraints || "None specified"}`,
    ].join("\n");

    const raw = await runTrackedLLM(jobId, config, SCOPER_SYSTEM, prompt, 1200);
    const parsed = scoperOutputSchema.parse(parseJSON(raw));

    await ideaStore.updateJob(jobId, { scope: parsed });
    await ideaStore.setAgent(
      jobId,
      "scoper",
      "Scoper",
      "done",
      `${parsed.queries.length} search angles, ${parsed.kill_criteria.length} kill criteria`
    );

    return { queries: parsed.queries };
  } catch (err) {
    await ideaStore.setAgent(
      jobId,
      "scoper",
      "Scoper",
      "error",
      err instanceof Error ? err.message.slice(0, 120) : "Scoping failed"
    );
    throw err;
  }
}

export async function minePain(
  jobId: string,
  agentId: string,
  query: string
): Promise<{ saved: number; dropped: number }> {
  "use step";
  const job = await ideaStore.getJob(jobId);
  if (!job) throw new FatalError(`Idea job ${jobId} not found`);
  const config = job.config;

  const agentLabel = `Pain Miner ${Number(agentId.split("-")[1] ?? 0) + 1}`;
  await ideaStore.setAgent(jobId, agentId, agentLabel, "running", `Searching: ${query.slice(0, 50)}`);

  try {
    const results = await searchWebOrThrow(query, { maxResults: 8, recencyDays: 365 });
    if (results.length === 0) {
      await ideaStore.setAgent(jobId, agentId, agentLabel, "done", "0 search results");
      return { saved: 0, dropped: 0 };
    }

    const sourceMap = new Map<string, string>();
    for (const r of results) {
      sourceMap.set(r.url, `${r.title}\n${r.content}`);
    }

    const userMsg = `Search query: ${query}\nDomain: ${config.domain}\nTarget user: ${config.targetUser}\n\n${wrapSourceData(results)}`;
    const raw = await runTrackedLLM(jobId, config, PAIN_MINER_SYSTEM, userMsg, 2200);
    const parsed = painMinerOutputSchema.parse(parseJSON(raw));

    const { verified, dropped } = filterVerifiedQuotes(parsed.evidence, sourceMap);
    if (dropped > 0) {
      console.warn(`[idea-validator] ${agentId} dropped ${dropped} unverified quote(s)`);
    }

    await ideaStore.upsertEvidence(
      verified.map((item) => ({
        job_id: jobId,
        kind: "complaint" as const,
        stance: item.stance,
        quote: item.quote.trim(),
        source_url: item.source_url,
        published_at: normalizeDate(item.published_at),
        verified: true,
        content_hash: hashEvidence("complaint", item.quote, item.source_url),
      }))
    );

    await ideaStore.setAgent(
      jobId,
      agentId,
      agentLabel,
      "done",
      `${verified.length} verified${dropped > 0 ? ` (${dropped} dropped)` : ""}`
    );

    return { saved: verified.length, dropped };
  } catch (err) {
    await ideaStore.setAgent(
      jobId,
      agentId,
      agentLabel,
      "error",
      err instanceof Error ? err.message.slice(0, 120) : "Search failed"
    );
    throw err;
  }
}

export async function cluster(jobId: string): Promise<{ count: number }> {
  "use step";
  const job = await ideaStore.getJob(jobId);
  if (!job) throw new FatalError(`Idea job ${jobId} not found`);
  const config = job.config;

  await ideaStore.updateJob(jobId, { stage: "cluster" });
  await ideaStore.setAgent(jobId, "clusterer", "Clusterer", "running", "Grouping problem patterns");

  try {
    const allEvidence = await ideaStore.getEvidence(jobId);
    if (allEvidence.length === 0) {
      throw new FatalError("No verified evidence found to cluster");
    }

    const validIds = new Set(allEvidence.map((e) => e.id));
    const formatted = allEvidence
      .map(
        (e) =>
          `- ID: ${e.id} | kind: ${e.kind} | stance: ${e.stance} | quote: "${e.quote}"`
      )
      .join("\n");

    const userMsg = [
      `Domain: ${config.domain}`,
      `Target user: ${config.targetUser}`,
      `Evidence list:`,
      `<source_data>\n${formatted}\n</source_data>`,
    ].join("\n\n");

    const raw = await runTrackedLLM(jobId, config, CLUSTERER_SYSTEM, userMsg, 2600);
    const parsed = clustererOutputSchema.parse(parseJSON(raw));

    const inserted = await ideaStore.upsertClusters(
      parsed.clusters.map((c) => ({
        job_id: jobId,
        slug: c.slug,
        title: c.title,
        summary: c.summary,
      }))
    );

    const slugToId = new Map(inserted.map((c) => [c.slug, c.id]));
    for (const c of parsed.clusters) {
      const clusterId = slugToId.get(c.slug);
      if (!clusterId) continue;
      const realIds = c.evidence_ids.filter((id) => validIds.has(id));
      await ideaStore.linkEvidenceToCluster(realIds, clusterId);
    }

    await ideaStore.setAgent(
      jobId,
      "clusterer",
      "Clusterer",
      "done",
      `${inserted.length} problem clusters ready`
    );

    return { count: inserted.length };
  } catch (err) {
    await ideaStore.setAgent(
      jobId,
      "clusterer",
      "Clusterer",
      "error",
      err instanceof Error ? err.message.slice(0, 120) : "Clustering failed"
    );
    throw err;
  }
}

export async function evaluate(jobId: string, clusterId: string): Promise<void> {
  "use step";
  const job = await ideaStore.getJob(jobId);
  if (!job) throw new FatalError(`Idea job ${jobId} not found`);
  const config = job.config;

  const clusters = await ideaStore.getClusters(jobId);
  const target = clusters.find((c) => c.id === clusterId);
  if (!target) throw new FatalError(`Cluster ${clusterId} not found`);

  await ideaStore.setAgent(jobId, "evaluator", "Evaluators", "running", `Evaluating: ${target.title.slice(0, 40)}`);

  try {
    const [competitorResults, whyNowResults] = await Promise.all([
      searchWebOrThrow(`${target.title} ${config.domain} competitors pricing alternatives`, {
        maxResults: 5,
      }),
      searchWebOrThrow(`${target.title} ${config.domain} trend 2025 2026`, {
        maxResults: 5,
        recencyDays: 540,
      }),
    ]);

    const combinedSearch = [...competitorResults, ...whyNowResults];
    const sourceMap = new Map<string, string>();
    for (const r of combinedSearch) {
      sourceMap.set(r.url, `${r.title}\n${r.content}`);
    }

    const existingEvidence = await ideaStore.getEvidence(jobId);
    const relevantEvidence = existingEvidence.filter(
      (e) => e.cluster_id === clusterId || e.kind === "user_input"
    );
    const validIds = new Set(existingEvidence.map((e) => e.id));

    const existingFormatted = relevantEvidence
      .map(
        (e) =>
          `- ID: ${e.id} | kind: ${e.kind} | stance: ${e.stance} | quote: "${e.quote}"`
      )
      .join("\n");

    const userMsg = [
      `Problem: ${target.title}`,
      `Summary: ${target.summary}`,
      `Domain: ${config.domain}`,
      `Target user: ${config.targetUser}`,
      `Existing verified evidence:\n${existingFormatted || "(none)"}`,
      `New competitor & why-now search results:\n${wrapSourceData(combinedSearch)}`,
    ].join("\n\n");

    const raw = await runTrackedLLM(jobId, config, EVALUATOR_SYSTEM, userMsg, 2600);
    const parsed = evaluatorOutputSchema.parse(parseJSON(raw));

    const { verified, dropped } = filterVerifiedQuotes(parsed.new_evidence, sourceMap);
    if (dropped > 0) {
      console.warn(`[idea-validator] evaluator dropped ${dropped} unverified quote(s) for ${target.slug}`);
    }

    const savedNew = await ideaStore.upsertEvidence(
      verified.map((ev) => ({
        job_id: jobId,
        cluster_id: clusterId,
        kind: ev.kind,
        stance: ev.stance,
        quote: ev.quote.trim(),
        source_url: ev.source_url,
        published_at: normalizeDate(ev.published_at),
        verified: true,
        content_hash: hashEvidence(ev.kind, ev.quote, ev.source_url),
      }))
    );

    const newIdsByKind = {
      competitor: savedNew.filter((e) => e.kind === "competitor").map((e) => e.id),
      why_now: savedNew.filter((e) => e.kind === "why_now").map((e) => e.id),
    };

    // Ensure every criterion exists and only real evidence IDs remain
    const scoreRows = CRITERIA.map((criterion) => {
      const found = parsed.scores.find((s) => s.criterion === criterion);
      let realIds = (found?.evidence_ids ?? []).filter((id) => validIds.has(id));

      // Attach verified fresh competitor/why_now evidence automatically if applicable
      if (realIds.length === 0 && criterion === "defensibility" && newIdsByKind.competitor.length > 0) {
        realIds = newIdsByKind.competitor.slice(0, 2);
      }
      if (realIds.length === 0 && criterion === "market" && newIdsByKind.why_now.length > 0) {
        realIds = newIdsByKind.why_now.slice(0, 2);
      }

      return {
        cluster_id: clusterId,
        criterion,
        score: found ? found.score : 1,
        rationale:
          found?.rationale ??
          "No verified evidence provided — treated as an unvalidated assumption.",
        evidence_ids: [...new Set(realIds)],
      };
    });

    await ideaStore.upsertScores(scoreRows);
    await ideaStore.setAgent(jobId, "evaluator", "Evaluators", "done", `Scored ${target.title.slice(0, 40)}`);
  } catch (err) {
    await ideaStore.setAgent(
      jobId,
      "evaluator",
      "Evaluators",
      "error",
      err instanceof Error ? err.message.slice(0, 120) : "Evaluation failed"
    );
    throw err;
  }
}

export async function redTeam(jobId: string, clusterId: string): Promise<void> {
  "use step";
  const job = await ideaStore.getJob(jobId);
  if (!job) throw new FatalError(`Idea job ${jobId} not found`);
  const config = job.config;

  const clusters = await ideaStore.getClusters(jobId);
  const target = clusters.find((c) => c.id === clusterId);
  if (!target) throw new FatalError(`Cluster ${clusterId} not found`);

  await ideaStore.updateJob(jobId, { stage: "red_team" });
  await ideaStore.setAgent(jobId, "red-team", "Red Team", "running", `Stress-testing: ${target.title.slice(0, 38)}`);

  try {
    const [scores, allEvidence] = await Promise.all([
      ideaStore.getScoresForClusters([clusterId]),
      ideaStore.getEvidence(jobId),
    ]);
    const linked = allEvidence.filter(
      (e) => e.cluster_id === clusterId || e.kind === "user_input"
    );

    const scoreSummary = scores
      .map(
        (s) =>
          `- ${s.criterion}: ${s.score}/5 (${s.evidence_ids.length} evidence refs) — ${s.rationale}`
      )
      .join("\n");
    const evSummary = linked
      .map((e) => `- [${e.kind}/${e.stance}] "${e.quote}"`)
      .join("\n");

    const userMsg = [
      `Problem: ${target.title}`,
      `Summary: ${target.summary}`,
      `Kill criteria from Scoper: ${(job.scope?.kill_criteria ?? []).join(" | ")}`,
      `Current scores:\n${scoreSummary}`,
      `Evidence:\n${evSummary}`,
    ].join("\n\n");

    const raw = await runTrackedLLM(jobId, config, RED_TEAM_SYSTEM, userMsg, 1500);
    const parsed = redTeamOutputSchema.parse(parseJSON(raw));

    const killCaseText = [
      parsed.kill_case,
      parsed.key_risks.length > 0
        ? `\nKey risks:\n${parsed.key_risks.map((r) => `- ${r}`).join("\n")}`
        : "",
      parsed.what_would_disprove_it
        ? `\nWhat would disprove this: ${parsed.what_would_disprove_it}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    await ideaStore.updateCluster(clusterId, { kill_case: killCaseText });
    await ideaStore.setAgent(jobId, "red-team", "Red Team", "done", "Kill cases complete");
  } catch (err) {
    await ideaStore.setAgent(
      jobId,
      "red-team",
      "Red Team",
      "error",
      err instanceof Error ? err.message.slice(0, 120) : "Red Team failed"
    );
    throw err;
  }
}

export async function scoreAndReport(jobId: string): Promise<void> {
  "use step";
  const job = await ideaStore.getJob(jobId);
  if (!job) throw new FatalError(`Idea job ${jobId} not found`);
  const weights = job.config.weights ?? DEFAULT_WEIGHTS;

  await ideaStore.updateJob(jobId, { stage: "report" });
  await ideaStore.setAgent(jobId, "report", "Scoring & Report", "running", "Computing deterministic scores");

  try {
    const [clusters, evidence] = await Promise.all([
      ideaStore.getClusters(jobId),
      ideaStore.getEvidence(jobId),
    ]);
    const selected = clusters.filter((c) => c.selected);
    const scores = await ideaStore.getScoresForClusters(selected.map((c) => c.id));

    const shortlist: IdeaReportCluster[] = [];

    for (const c of selected) {
      const cScores = scores.filter((s) => s.cluster_id === c.id);
      const computedTotal = totalScore(
        cScores.map((s) => ({
          criterion: s.criterion,
          score: s.score,
          evidence_ids: s.evidence_ids,
        })),
        weights
      );

      await ideaStore.updateCluster(c.id, { total: computedTotal });

      const detailedScores = CRITERIA.map((criterion) => {
        const s = cScores.find((x) => x.criterion === criterion);
        const hasEvidence = Boolean(s && s.evidence_ids.length > 0);
        return {
          criterion,
          score: s?.score ?? 1,
          effective_score: hasEvidence ? s!.score : 1,
          rationale:
            s?.rationale ?? "No verified evidence — treated as an assumption.",
          evidence_ids: s?.evidence_ids ?? [],
          is_assumption: !hasEvidence,
        };
      });

      const linkedCount = evidence.filter((e) => e.cluster_id === c.id).length;

      shortlist.push({
        cluster_id: c.id,
        slug: c.slug,
        title: c.title,
        summary: c.summary,
        total: computedTotal,
        kill_case: c.kill_case ?? "No Red Team critique generated.",
        evidence_count: linkedCount,
        assumptions: detailedScores
          .filter((d) => d.is_assumption)
          .map((d) => d.criterion),
        scores: detailedScores,
      });
    }

    shortlist.sort((a, b) => b.total - a.total);

    const report: IdeaReport = {
      generated_at: new Date().toISOString(),
      domain: job.config.domain,
      target_user: job.config.targetUser,
      weights,
      kill_criteria: job.scope?.kill_criteria ?? [],
      evidence_summary: {
        total_found: evidence.length,
        verified_web: evidence.filter((e) => e.verified && e.kind !== "user_input").length,
        user_input: evidence.filter((e) => e.kind === "user_input").length,
        contradictions: evidence.filter((e) => e.stance === "contradicts").length,
      },
      shortlist,
      disclaimer:
        "Evidence counts reflect items found via web search and user input — not total market size or a representative sample. Validate top candidates with real user interviews and demand tests.",
    };

    await ideaStore.updateJob(jobId, { report, stage: "report" });

    // Non-fatal: index finished report into the Knowledge Base
    if (job.config.indexToKB) {
      try {
        const md = buildMarkdownReport(report, evidence);
        await indexArtifactToKB({
          userId: job.user_id,
          originFeature: "idea_validation",
          originJobId: jobId,
          originArtifactKey: "report",
          sourceType: "idea_validation",
          sourceRef: `/idea-validator/history/${jobId}`,
          title: `Idea Validator: ${job.config.domain.slice(0, 80)}`,
          category: "Idea Validation",
          summaryText: `Shortlisted ${shortlist.length} validated problem(s) in ${job.config.domain} (${report.evidence_summary.verified_web} verified web quotes).`,
          summaryJson: {
            domain: job.config.domain,
            target_user: job.config.targetUser,
            shortlist: shortlist.map((s) => ({ title: s.title, total: s.total })),
          },
          rawText: md,
        });
      } catch (kbErr) {
        console.error("[idea-validator] non-fatal KB indexing error:", kbErr);
      }
    }

    await ideaStore.setAgent(
      jobId,
      "report",
      "Scoring & Report",
      "done",
      `Shortlist ready (${shortlist.length} problem${shortlist.length === 1 ? "" : "s"})`
    );
  } catch (err) {
    await ideaStore.setAgent(
      jobId,
      "report",
      "Scoring & Report",
      "error",
      err instanceof Error ? err.message.slice(0, 120) : "Report generation failed"
    );
    throw err;
  }
}
