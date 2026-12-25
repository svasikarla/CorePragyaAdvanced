/**
 * POST /api/automations/trigger
 *
 * Internal endpoint called (fire-and-forget) after any KB insert.
 * Guarded by CRON_SECRET so it cannot be called by external clients.
 */
import { NextRequest, NextResponse, after } from "next/server";
import { runAutomationsForEntry, type EntryContext } from "@/lib/automations/executor";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let entry: EntryContext;
  try {
    entry = await req.json();
    if (!entry.entryId || !entry.userId || !entry.sourceType) throw new Error();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  // Run automations after returning the response while keeping the function alive
  after(async () => {
    try {
      await runAutomationsForEntry(entry);
    } catch (err) {
      console.error("[automations/trigger] executor error:", err);
    }
  });

  return NextResponse.json({ queued: true });
}
