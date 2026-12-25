import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/idea-validator/auth";
import { ideaStore } from "@/lib/idea-validator/store";

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? 30);
    const limit = Number.isFinite(limitParam) ? Math.min(100, Math.max(1, limitParam)) : 30;
    const jobs = await ideaStore.listJobs(user.id, limit);
    return NextResponse.json({ jobs });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to list jobs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
