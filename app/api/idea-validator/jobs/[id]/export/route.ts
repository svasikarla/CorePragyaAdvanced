import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/idea-validator/auth";
import { buildMarkdownReport } from "@/lib/idea-validator/scoring";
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
    if (!detail.job.report) {
      return NextResponse.json({ error: "Report is not ready yet" }, { status: 409 });
    }

    const md = buildMarkdownReport(detail.job.report, detail.evidence);
    const filename = `idea-validator-${id}.md`;
    return new NextResponse(md, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to export report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
