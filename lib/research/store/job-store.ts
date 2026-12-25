/**
 * Supabase-backed job store for research jobs.
 *
 * Uses the service role key to bypass RLS for server-side operations.
 * All public read access is governed by the RLS policy on research_jobs:
 *   users may only see their own jobs.
 */

import { createClient } from "@supabase/supabase-js";
import type { ResearchJob, JobSummary, AgentState } from "@/types/research";

function getAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

function toRow(job: ResearchJob) {
  return {
    id: job.id,
    user_id: job.user_id,
    status: job.status,
    config: job.config,
    agents: job.agents,
    evidence_package: job.evidence_package ?? null,
    report: job.report ?? null,
    error: job.error ?? null,
    created_at: job.created_at,
    updated_at: new Date().toISOString(),
  };
}

function fromRow(row: Record<string, unknown>): ResearchJob {
  return {
    id: row.id as string,
    user_id: row.user_id as string,
    status: row.status as ResearchJob["status"],
    config: row.config as ResearchJob["config"],
    agents: (row.agents as AgentState[]) ?? [],
    evidence_package: row.evidence_package as ResearchJob["evidence_package"],
    report: row.report as ResearchJob["report"],
    error: row.error as string | undefined,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

function fromRowSummary(row: Record<string, unknown>): JobSummary {
  return {
    id: row.id as string,
    user_id: row.user_id as string,
    status: row.status as ResearchJob["status"],
    config: row.config as ResearchJob["config"],
    agents: (row.agents as AgentState[]) ?? [],
    error: row.error as string | undefined,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

export const jobStore = {
  async set(id: string, job: ResearchJob): Promise<void> {
    const { error } = await getAdmin()
      .from("research_jobs")
      .upsert(toRow(job));
    if (error) throw new Error(`jobStore.set failed: ${error.message}`);
  },

  async get(id: string): Promise<ResearchJob | undefined> {
    const { data, error } = await getAdmin()
      .from("research_jobs")
      .select("*")
      .eq("id", id)
      .single();
    if (error || !data) return undefined;
    return fromRow(data as Record<string, unknown>);
  },

  async update(id: string, updates: Partial<ResearchJob>): Promise<void> {
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if ("status" in updates) patch.status = updates.status;
    if ("agents" in updates) patch.agents = updates.agents;
    if ("evidence_package" in updates)
      patch.evidence_package = updates.evidence_package ?? null;
    if ("report" in updates) patch.report = updates.report ?? null;
    if ("error" in updates) patch.error = updates.error ?? null;

    const { error } = await getAdmin()
      .from("research_jobs")
      .update(patch)
      .eq("id", id);
    if (error) throw new Error(`jobStore.update failed: ${error.message}`);
  },

  async updateAgent(
    jobId: string,
    agentId: string,
    agentUpdates: Partial<AgentState>
  ): Promise<void> {
    await this.updateAgents(jobId, [{ id: agentId, ...agentUpdates }]);
  },

  async updateAgents(
    jobId: string,
    updates: Array<{ id: string } & Partial<AgentState>>
  ): Promise<void> {
    if (updates.length === 0) return;
    const job = await this.get(jobId);
    if (!job) return;
    const patchMap = new Map(updates.map(({ id, ...rest }) => [id, rest]));
    const agents = job.agents.map((a) => {
      const patch = patchMap.get(a.id);
      return patch ? { ...a, ...patch } : a;
    });
    await this.update(jobId, { agents });
  },

  async countRunning(userId: string): Promise<number> {
    const now = new Date();
    const cutoff = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
    await getAdmin()
      .from("research_jobs")
      .update({
        status: "error",
        error: "Timed out. Please run again.",
        updated_at: now.toISOString(),
      })
      .eq("user_id", userId)
      .in("status", ["running", "queued"])
      .lt("updated_at", cutoff);

    const { count } = await getAdmin()
      .from("research_jobs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", ["running", "queued"])
      .gte("updated_at", cutoff);
    return count ?? 0;
  },

  async list(
    userId: string,
    options?: {
      status?: ResearchJob["status"];
      search?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<{ jobs: JobSummary[]; total: number }> {
    const limit = options?.limit ?? 20;
    const offset = options?.offset ?? 0;

    let query = getAdmin()
      .from("research_jobs")
      .select(
        "id, user_id, status, config, agents, error, created_at, updated_at",
        { count: "exact" }
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (options?.status) {
      query = query.eq("status", options.status);
    }
    if (options?.search) {
      query = query.ilike("config->>topic", `%${options.search}%`);
    }

    const { data, error, count } = await query;
    if (error) throw new Error(`jobStore.list failed: ${error.message}`);

    return {
      jobs: (data ?? []).map((r) => fromRowSummary(r as Record<string, unknown>)),
      total: count ?? 0,
    };
  },

  async delete(id: string, userId: string): Promise<void> {
    const { error } = await getAdmin()
      .from("research_jobs")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw new Error(`jobStore.delete failed: ${error.message}`);
  },
};
