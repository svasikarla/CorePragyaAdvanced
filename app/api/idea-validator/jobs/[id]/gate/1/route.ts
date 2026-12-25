import { NextRequest, NextResponse } from "next/server";
import { HookNotFoundError } from "workflow/errors";
import { gate1 } from "@/workflows/idea-validator";
import { gate1PayloadSchema } from "@/types/idea-validator";
import { getAuthenticatedUser } from "@/lib/idea-validator/auth";
import { hashEvidence } from "@/lib/idea-validator/scoring";
import { ideaStore } from "@/lib/idea-validator/store";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  // 1. Signed in and owns the job
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const job = await ideaStore.getJob(id);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  if (job.user_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // 2. Job status must be awaiting_input
  if (job.status !== "awaiting_input") {
    return NextResponse.json(
      { error: "This step is no longer open." },
      { status: 409 }
    );
  }

  // 3. Validate 1–3 cluster IDs and verify all belong to this job
  let payload;
  try {
    const body = await request.json();
    const parsed = gate1PayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid Gate 1 submission" },
        { status: 400 }
      );
    }
    payload = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const uniqueClusterIds = [...new Set(payload.clusterIds)];
  if (uniqueClusterIds.length < 1 || uniqueClusterIds.length > 3) {
    return NextResponse.json(
      { error: "Choose between 1 and 3 problems to evaluate." },
      { status: 400 }
    );
  }

  const jobClusters = await ideaStore.getClusters(id);
  const validClusterIds = new Set(jobClusters.map((c) => c.id));
  if (!uniqueClusterIds.every((cid) => validClusterIds.has(cid))) {
    return NextResponse.json(
      { error: "One or more selected problems do not belong to this job." },
      { status: 400 }
    );
  }

  // 4. Save pasted evidence & mark selected clusters before resuming
  const evidenceToSave: Array<{
    job_id: string;
    cluster_id?: string | null;
    kind: "user_input";
    stance: "supports" | "contradicts";
    quote: string;
    source_url?: string | null;
    published_at: null;
    verified: boolean;
    content_hash: string;
  }> = [];

  if (payload.userNotes.trim().length >= 15) {
    evidenceToSave.push({
      job_id: id,
      cluster_id: uniqueClusterIds.length === 1 ? uniqueClusterIds[0] : null,
      kind: "user_input",
      stance: "supports",
      quote: payload.userNotes.trim().slice(0, 1500),
      source_url: null,
      published_at: null,
      verified: true,
      content_hash: hashEvidence("user_input", payload.userNotes, null),
    });
  }

  for (const item of payload.pastedEvidence) {
    const safeClusterId =
      item.clusterId && validClusterIds.has(item.clusterId) ? item.clusterId : null;
    const url = item.sourceUrl?.trim() ? item.sourceUrl.trim() : null;
    evidenceToSave.push({
      job_id: id,
      cluster_id: safeClusterId,
      kind: "user_input",
      stance: item.stance,
      quote: item.quote.trim(),
      source_url: url,
      published_at: null,
      verified: true,
      content_hash: hashEvidence("user_input", item.quote, url),
    });
  }

  if (evidenceToSave.length > 0) {
    await ideaStore.upsertEvidence(evidenceToSave);
  }
  await ideaStore.markSelectedClusters(id, uniqueClusterIds);

  // 5. Resume workflow hook; 6. Map HookNotFoundError to 409
  try {
    await gate1.resume(`idea:${id}:gate1`, { clusterIds: uniqueClusterIds });
    return NextResponse.json({ resumed: true, clusterIds: uniqueClusterIds });
  } catch (err) {
    if (err instanceof HookNotFoundError || (err instanceof Error && err.name === "HookNotFoundError")) {
      return NextResponse.json(
        { error: "This step is no longer open." },
        { status: 409 }
      );
    }
    const message = err instanceof Error ? err.message : "Failed to resume workflow";
    console.error("[api/idea-validator/gate/1] resume error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
