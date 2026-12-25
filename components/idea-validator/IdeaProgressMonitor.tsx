"use client";

import type { IdeaJobDetail } from "@/types/idea-validator";
import { CheckCircle2, Loader2, AlertCircle, Circle, PauseCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  detail: IdeaJobDetail | null;
  onGoToGate1: () => void;
  onGoToShortlist: () => void;
}

export function IdeaProgressMonitor({ detail, onGoToGate1, onGoToShortlist }: Props) {
  if (!detail) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-sm">
        <p className="text-sm text-slate-500">Start a validation run to see live agent progress.</p>
      </div>
    );
  }

  const { job, agents, evidence, clusters } = detail;

  return (
    <div className="space-y-5">
      {/* Status Banner */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            {job.status === "awaiting_input" ? (
              <PauseCircle className="h-5 w-5 text-amber-500" />
            ) : job.status === "done" ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            ) : job.status === "error" || job.status === "cancelled" ? (
              <AlertCircle className="h-5 w-5 text-red-500" />
            ) : (
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            )}
            <h2 className="text-base font-semibold text-slate-900 capitalize">
              {job.status === "awaiting_input"
                ? "Paused at Gate 1 — Your turn"
                : job.status === "done"
                ? "Shortlist complete"
                : job.status === "error"
                ? "Validation failed"
                : job.status === "cancelled"
                ? "Run cancelled or expired"
                : `Running stage: ${job.stage}`}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {evidence.length} evidence item{evidence.length === 1 ? "" : "s"} saved ·{" "}
            {clusters.length} problem cluster{clusters.length === 1 ? "" : "s"} ·{" "}
            {job.tokens_used.toLocaleString()} tokens used
          </p>
          {job.error && (
            <p className="mt-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {job.error}
            </p>
          )}
        </div>

        {job.status === "awaiting_input" && (
          <Button onClick={onGoToGate1} className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 shrink-0">
            Choose problems
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}
        {job.status === "done" && (
          <Button onClick={onGoToShortlist} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 shrink-0">
            View shortlist
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Agent rows */}
      <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-sm divide-y divide-slate-100">
        {agents.map((agent) => (
          <div key={agent.agent_id} className="flex items-center justify-between gap-3 px-5 py-3.5">
            <div className="flex items-center gap-3 min-w-0">
              {agent.status === "done" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              ) : agent.status === "running" ? (
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />
              ) : agent.status === "error" ? (
                <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
              ) : (
                <Circle className="h-4 w-4 text-slate-300 shrink-0" />
              )}
              <span className="text-sm font-medium text-slate-800 truncate">{agent.name}</span>
            </div>
            <span className="text-xs text-slate-500 truncate max-w-[260px]">
              {agent.note ?? agent.status}
            </span>
          </div>
        ))}
      </div>

      {/* Scoper Kill Criteria */}
      {job.scope && job.scope.kill_criteria.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
            Kill criteria set by Scoper
          </h3>
          <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
            {job.scope.kill_criteria.map((kc, i) => (
              <li key={i}>{kc}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
