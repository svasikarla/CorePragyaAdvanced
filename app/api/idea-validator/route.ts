import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { start } from "workflow/api";
import { ideaValidatorWorkflow } from "@/workflows/idea-validator";
import { ideaValidatorConfigSchema } from "@/types/idea-validator";
import { getAuthenticatedUser } from "@/lib/idea-validator/auth";
import { ideaStore } from "@/lib/idea-validator/store";

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = ideaValidatorConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const config = parsed.data;
    if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(config.domain + config.targetUser)) {
      return NextResponse.json({ error: "Invalid input content" }, { status: 400 });
    }

    const jobId = nanoid(10);
    await ideaStore.createJob(jobId, user.id, config);

    const run = await start(ideaValidatorWorkflow, [jobId]);
    await ideaStore.setRunId(jobId, run.runId);

    return NextResponse.json({ jobId, runId: run.runId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to start Idea Validator";
    console.error("[api/idea-validator] POST error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
