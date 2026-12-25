"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AppLayout from "@/components/layout/AppLayout";
import { StudioShell } from "@/components/agents-ui/StudioShell";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { IdeaJobRow } from "@/types/idea-validator";
import { Compass, Trash2, ArrowRight, Loader2, Plus } from "lucide-react";

interface Props {
  accessToken: string | null;
  user?: any;
}

const STATUS_BADGE: Record<IdeaJobRow["status"], string> = {
  queued: "bg-slate-100 text-slate-600",
  running: "bg-indigo-50 text-indigo-700 border-indigo-200",
  awaiting_input: "bg-amber-50 text-amber-800 border-amber-200",
  done: "bg-emerald-50 text-emerald-700 border-emerald-200",
  error: "bg-red-50 text-red-700 border-red-200",
  cancelled: "bg-slate-100 text-slate-500",
};

export default function IdeaValidatorHistoryClient({ accessToken, user }: Props) {
  const { toast } = useToast();
  const [jobs, setJobs] = useState<IdeaJobRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch("/api/idea-validator/jobs", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setJobs(data.jobs ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDelete = async (id: string) => {
    if (!accessToken) return;
    try {
      const res = await fetch(`/api/idea-validator/jobs/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error("Delete failed");
      setJobs((prev) => prev.filter((j) => j.id !== id));
      toast({ title: "Validation run deleted" });
    } catch {
      toast({ variant: "destructive", title: "Could not delete run" });
    }
  };

  return (
    <AppLayout user={user}>
      <StudioShell
        title="Idea Validator History"
        subtitle="Resume paused Gate 1 runs or revisit past problem shortlists"
        icon={<Compass className="h-5 w-5" />}
        iconBgClass="bg-gradient-to-br from-emerald-500 to-teal-600 shadow-emerald-500/20"
        headerActions={
          <Button size="sm" asChild className="h-8 gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs">
            <Link href="/idea-validator">
              <Plus className="h-3.5 w-3.5" />
              New Validation
            </Link>
          </Button>
        }
      >
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin mr-2" />
            Loading runs...
          </div>
        ) : jobs.length === 0 ? (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-700">No validation runs yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Start an exploration to mine complaints and build an evidence-backed shortlist.
            </p>
            <Button size="sm" asChild className="mt-4 bg-indigo-600 hover:bg-indigo-700 text-white">
              <Link href="/idea-validator">Start first run</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm hover:border-indigo-200 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm font-semibold text-slate-900 truncate">
                      {job.config.domain}
                    </h2>
                    <Badge variant="outline" className={STATUS_BADGE[job.status]}>
                      {job.status === "awaiting_input" ? "Gate 1 ready" : job.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 truncate">
                    Target: {job.config.targetUser} · {job.tokens_used.toLocaleString()} tokens ·{" "}
                    {new Date(job.created_at).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="outline" size="sm" asChild className="h-8 text-xs gap-1">
                    <Link href={`/idea-validator/history/${job.id}`}>
                      {job.status === "awaiting_input" ? "Resume Gate 1" : "Open"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-slate-400 hover:text-red-600"
                    onClick={() => handleDelete(job.id)}
                    aria-label="Delete validation run"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </StudioShell>
    </AppLayout>
  );
}
