import { createClient } from "@supabase/supabase-js";
import type {
  IdeaAgentRow,
  IdeaAgentStatus,
  IdeaClusterRow,
  IdeaEvidenceRow,
  IdeaJobDetail,
  IdeaJobRow,
  IdeaJobStatus,
  IdeaReport,
  IdeaScoreRow,
  IdeaValidatorConfig,
  ScoperOutput,
  Criterion,
  EvidenceKind,
} from "@/types/idea-validator";

function getAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export const INITIAL_AGENTS: Array<{ agent_id: string; name: string }> = [
  { agent_id: "scoper", name: "Scoper" },
  { agent_id: "miner-0", name: "Pain Miner 1" },
  { agent_id: "miner-1", name: "Pain Miner 2" },
  { agent_id: "miner-2", name: "Pain Miner 3" },
  { agent_id: "clusterer", name: "Clusterer" },
  { agent_id: "evaluator", name: "Evaluators" },
  { agent_id: "red-team", name: "Red Team" },
  { agent_id: "report", name: "Scoring & Report" },
];

export const ideaStore = {
  async createJob(
    id: string,
    userId: string,
    config: IdeaValidatorConfig
  ): Promise<IdeaJobRow> {
    const db = getAdmin();
    const now = new Date().toISOString();
    const { data, error } = await db
      .from("idea_jobs")
      .insert({
        id,
        user_id: userId,
        status: "queued",
        stage: "scope",
        config,
        tokens_used: 0,
        created_at: now,
        updated_at: now,
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to create idea job: ${error?.message ?? "no row returned"}`);
    }

    const agentRows = INITIAL_AGENTS.map((a) => ({
      job_id: id,
      agent_id: a.agent_id,
      name: a.name,
      status: "idle" as const,
      note: null,
      updated_at: now,
    }));
    const { error: agentErr } = await db.from("idea_agents").insert(agentRows);
    if (agentErr) {
      console.error("[idea-validator] failed to seed agents:", agentErr.message);
    }

    return data as IdeaJobRow;
  },

  async setRunId(jobId: string, runId: string): Promise<void> {
    const { error } = await getAdmin()
      .from("idea_jobs")
      .update({ run_id: runId, updated_at: new Date().toISOString() })
      .eq("id", jobId);
    if (error) throw new Error(`Failed to save run_id: ${error.message}`);
  },

  async getJob(jobId: string): Promise<IdeaJobRow | null> {
    const { data, error } = await getAdmin()
      .from("idea_jobs")
      .select("*")
      .eq("id", jobId)
      .maybeSingle();
    if (error) throw new Error(`Failed to fetch idea job: ${error.message}`);
    return (data as IdeaJobRow) ?? null;
  },

  async getJobDetail(jobId: string): Promise<IdeaJobDetail | null> {
    const db = getAdmin();
    const job = await this.getJob(jobId);
    if (!job) return null;

    const [{ data: agents }, { data: clusters }, { data: evidence }] = await Promise.all([
      db.from("idea_agents").select("*").eq("job_id", jobId),
      db.from("idea_clusters").select("*").eq("job_id", jobId).order("total", { ascending: false, nullsFirst: false }),
      db.from("idea_evidence").select("*").eq("job_id", jobId).order("created_at", { ascending: true }),
    ]);

    const clusterRows = (clusters ?? []) as IdeaClusterRow[];
    const clusterIds = clusterRows.map((c) => c.id);
    let scoreRows: IdeaScoreRow[] = [];
    if (clusterIds.length > 0) {
      const { data: scores } = await db
        .from("idea_scores")
        .select("*")
        .in("cluster_id", clusterIds);
      scoreRows = (scores ?? []) as IdeaScoreRow[];
    }

    const orderMap = new Map(INITIAL_AGENTS.map((a, i) => [a.agent_id, i]));
    const sortedAgents = ((agents ?? []) as IdeaAgentRow[]).sort(
      (a, b) => (orderMap.get(a.agent_id) ?? 99) - (orderMap.get(b.agent_id) ?? 99)
    );

    return {
      job,
      agents: sortedAgents,
      clusters: clusterRows,
      evidence: (evidence ?? []) as IdeaEvidenceRow[],
      scores: scoreRows,
    };
  },

  async listJobs(userId: string, limit = 30): Promise<IdeaJobRow[]> {
    const { data, error } = await getAdmin()
      .from("idea_jobs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(`Failed to list idea jobs: ${error.message}`);
    return (data ?? []) as IdeaJobRow[];
  },

  async deleteJob(jobId: string): Promise<void> {
    const { error } = await getAdmin().from("idea_jobs").delete().eq("id", jobId);
    if (error) throw new Error(`Failed to delete idea job: ${error.message}`);
  },

  async updateJob(
    jobId: string,
    patch: Partial<{
      status: IdeaJobStatus;
      stage: string;
      scope: ScoperOutput;
      report: IdeaReport;
      error: string | null;
    }>
  ): Promise<void> {
    const { error } = await getAdmin()
      .from("idea_jobs")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", jobId);
    if (error) throw new Error(`Failed to update idea job: ${error.message}`);
  },

  async setAgent(
    jobId: string,
    agentId: string,
    name: string,
    status: IdeaAgentStatus,
    note?: string | null
  ): Promise<void> {
    const { error } = await getAdmin()
      .from("idea_agents")
      .upsert(
        {
          job_id: jobId,
          agent_id: agentId,
          name,
          status,
          note: note ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "job_id,agent_id" }
      );
    if (error) throw new Error(`Failed to upsert idea agent: ${error.message}`);
  },

  async addTokens(jobId: string, tokens: number): Promise<number> {
    const safeTokens = Math.max(0, Math.round(tokens));
    const { data, error } = await getAdmin().rpc("add_idea_tokens", {
      p_job_id: jobId,
      p_tokens: safeTokens,
    });
    if (error) throw new Error(`Failed to record idea tokens: ${error.message}`);
    return Number(data ?? 0);
  },

  async upsertEvidence(
    rows: Array<{
      job_id: string;
      cluster_id?: string | null;
      kind: EvidenceKind;
      stance: "supports" | "contradicts";
      quote: string;
      source_url?: string | null;
      published_at?: string | null;
      verified: boolean;
      content_hash: string;
    }>
  ): Promise<IdeaEvidenceRow[]> {
    if (rows.length === 0) return [];
    // Deduplicate within batch on content_hash so Postgres upsert doesn't clash
    const unique = [...new Map(rows.map((r) => [r.content_hash, r])).values()];
    const { data, error } = await getAdmin()
      .from("idea_evidence")
      .upsert(unique, { onConflict: "job_id,content_hash", ignoreDuplicates: false })
      .select("*");
    if (error) throw new Error(`Failed to upsert idea evidence: ${error.message}`);
    return (data ?? []) as IdeaEvidenceRow[];
  },

  async getEvidence(jobId: string): Promise<IdeaEvidenceRow[]> {
    const { data, error } = await getAdmin()
      .from("idea_evidence")
      .select("*")
      .eq("job_id", jobId)
      .order("created_at", { ascending: true });
    if (error) throw new Error(`Failed to fetch idea evidence: ${error.message}`);
    return (data ?? []) as IdeaEvidenceRow[];
  },

  async upsertClusters(
    rows: Array<{ job_id: string; slug: string; title: string; summary: string }>
  ): Promise<IdeaClusterRow[]> {
    if (rows.length === 0) return [];
    const unique = [...new Map(rows.map((r) => [r.slug, r])).values()];
    const { data, error } = await getAdmin()
      .from("idea_clusters")
      .upsert(unique, { onConflict: "job_id,slug" })
      .select("*");
    if (error) throw new Error(`Failed to upsert idea clusters: ${error.message}`);
    return (data ?? []) as IdeaClusterRow[];
  },

  async getClusters(jobId: string): Promise<IdeaClusterRow[]> {
    const { data, error } = await getAdmin()
      .from("idea_clusters")
      .select("*")
      .eq("job_id", jobId);
    if (error) throw new Error(`Failed to fetch idea clusters: ${error.message}`);
    return (data ?? []) as IdeaClusterRow[];
  },

  async linkEvidenceToCluster(evidenceIds: string[], clusterId: string): Promise<void> {
    if (evidenceIds.length === 0) return;
    const { error } = await getAdmin()
      .from("idea_evidence")
      .update({ cluster_id: clusterId })
      .in("id", evidenceIds);
    if (error) throw new Error(`Failed to link evidence to cluster: ${error.message}`);
  },

  async markSelectedClusters(jobId: string, selectedIds: string[]): Promise<void> {
    const db = getAdmin();
    await db.from("idea_clusters").update({ selected: false }).eq("job_id", jobId);
    if (selectedIds.length > 0) {
      const { error } = await db
        .from("idea_clusters")
        .update({ selected: true })
        .eq("job_id", jobId)
        .in("id", selectedIds);
      if (error) throw new Error(`Failed to mark selected clusters: ${error.message}`);
    }
  },

  async upsertScores(
    rows: Array<{
      cluster_id: string;
      criterion: Criterion;
      score: number;
      rationale: string;
      evidence_ids: string[];
    }>
  ): Promise<void> {
    if (rows.length === 0) return;
    const unique = [
      ...new Map(rows.map((r) => [`${r.cluster_id}:${r.criterion}`, r])).values(),
    ];
    const { error } = await getAdmin()
      .from("idea_scores")
      .upsert(unique, { onConflict: "cluster_id,criterion" });
    if (error) throw new Error(`Failed to upsert idea scores: ${error.message}`);
  },

  async getScoresForClusters(clusterIds: string[]): Promise<IdeaScoreRow[]> {
    if (clusterIds.length === 0) return [];
    const { data, error } = await getAdmin()
      .from("idea_scores")
      .select("*")
      .in("cluster_id", clusterIds);
    if (error) throw new Error(`Failed to fetch idea scores: ${error.message}`);
    return (data ?? []) as IdeaScoreRow[];
  },

  async updateCluster(
    clusterId: string,
    patch: Partial<{ total: number; kill_case: string; selected: boolean }>
  ): Promise<void> {
    const { error } = await getAdmin()
      .from("idea_clusters")
      .update(patch)
      .eq("id", clusterId);
    if (error) throw new Error(`Failed to update idea cluster: ${error.message}`);
  },
};
