import { NextRequest, NextResponse } from "next/server";
import { getRun } from "workflow/api";
import { getAuthenticatedUser } from "@/lib/idea-validator/auth";
import { ideaStore } from "@/lib/idea-validator/store";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const detail = await ideaStore.getJobDetail(id);
    if (!detail) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    if (detail.job.user_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json(detail);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch job";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const job = await ideaStore.getJob(id);
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    if (job.user_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (job.run_id && (job.status === "queued" || job.status === "running" || job.status === "awaiting_input")) {
      try {
        await getRun(job.run_id).cancel();
      } catch (cancelErr) {
        // Run may already have completed/cancelled; proceed with deletion
        console.warn(`[api/idea-validator] cancel skipped for run ${job.run_id}:`, cancelErr);
      }
    }

    await ideaStore.deleteJob(id);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete job";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
