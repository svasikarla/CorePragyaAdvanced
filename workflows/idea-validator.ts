import { defineHook, sleep } from "workflow";
import {
  scope,
  minePain,
  cluster,
  evaluate,
  redTeam,
  scoreAndReport,
  setStatus,
  fail,
} from "@/lib/idea-validator/steps";

export const gate1 = defineHook<{ clusterIds: string[] }>();

export async function ideaValidatorWorkflow(jobId: string) {
  "use workflow";
  try {
    const { queries } = await scope(jobId);

    // One dead source must not kill the run
    const mined = await Promise.allSettled(
      queries.map((q, i) => minePain(jobId, `miner-${i}`, q))
    );
    if (mined.every((m) => m.status === "rejected")) {
      throw new Error("Every source failed");
    }
    await cluster(jobId);

    // Gate 1: waits without using compute, expires after 30 days
    using hook = gate1.create({ token: `idea:${jobId}:gate1` });
    await hook.getConflict(); // registers the hook before the UI can submit
    await setStatus(jobId, "awaiting_input", "gate1");
    const choice = await Promise.race([hook, sleep("30 days").then(() => null)]);
    if (!choice) {
      await setStatus(jobId, "cancelled", "gate1");
      return;
    }

    await setStatus(jobId, "running", "evaluate");
    await Promise.all(choice.clusterIds.map((id) => evaluate(jobId, id)));
    await Promise.all(choice.clusterIds.map((id) => redTeam(jobId, id)));
    await scoreAndReport(jobId);
    await setStatus(jobId, "done", "report");
  } catch (err) {
    await fail(jobId, err instanceof Error ? err.message : "Job failed");
  }
}
