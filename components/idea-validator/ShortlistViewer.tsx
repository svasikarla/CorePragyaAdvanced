"use client";

import { useRouter } from "next/navigation";
import { useMvpDocsStore } from "@/store/mvp-docs-store";
import { useTechResearchStore } from "@/store/tech-research-store";
import {
  CRITERION_LABELS,
  type IdeaJobDetail,
  type IdeaReportCluster,
} from "@/types/idea-validator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileStack,
  Cpu,
  ShieldAlert,
} from "lucide-react";

interface Props {
  detail: IdeaJobDetail;
  accessToken: string | null;
}

export function ShortlistViewer({ detail, accessToken }: Props) {
  const router = useRouter();
  const report = detail.job.report;

  if (!report) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-sm">
        <p className="text-sm text-slate-500">Shortlist report is not ready yet.</p>
      </div>
    );
  }

  const evidenceMap = new Map(detail.evidence.map((e) => [e.id, e]));

  const sendToMvpDocs = (cluster: IdeaReportCluster) => {
    const briefParts = [
      `Problem: ${cluster.title}`,
      "",
      cluster.summary,
      "",
      `Target user: ${report.target_user}`,
      `Domain: ${report.domain}`,
      `Idea Validator score: ${cluster.total.toFixed(1)} / 5.0 (${cluster.evidence_count} evidence items)`,
    ];
    const contextParts = [
      `Red Team kill case (key risks to address in MVP scope):\n${cluster.kill_case}`,
      cluster.assumptions.length > 0
        ? `\nUnvalidated assumptions (scored 1): ${cluster.assumptions.map((c) => CRITERION_LABELS[c]).join(", ")}`
        : "",
    ];

    const mvpStore = useMvpDocsStore.getState();
    mvpStore.resetJob();
    mvpStore.setConfig({
      productBrief: briefParts.join("\n").slice(0, 4000),
      targetAudience: report.target_user.slice(0, 200),
      additionalContext: contextParts.join("\n").slice(0, 1500),
    });
    router.push("/mvp-docs");
  };

  const sendToTechResearch = (cluster: IdeaReportCluster) => {
    const requirement = `Build an MVP addressing: ${cluster.title}. ${cluster.summary}`.slice(
      0,
      1000
    );
    const constraints = [
      detail.job.config.constraints,
      `Key Red Team risk: ${cluster.kill_case.split("\n")[0] ?? ""}`,
    ]
      .filter(Boolean)
      .join(" | ")
      .slice(0, 500);

    const techStore = useTechResearchStore.getState();
    techStore.resetJob();
    techStore.setConfig({ requirement, constraints });
    router.push("/tech-research");
  };

  const handleExport = async () => {
    if (!accessToken) return;
    const res = await fetch(`/api/idea-validator/jobs/${detail.job.id}/export`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `idea-validator-${detail.job.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header summary + disclaimer */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Badge variant="outline">
              {report.evidence_summary.verified_web} web quotes found
            </Badge>
            <Badge variant="outline">
              {report.evidence_summary.user_input} user inputs
            </Badge>
            {report.evidence_summary.contradictions > 0 && (
              <Badge variant="outline" className="border-red-200 text-red-700 bg-red-50">
                {report.evidence_summary.contradictions} contradicting
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500">{report.disclaimer}</p>
        </div>

        <Button variant="outline" size="sm" onClick={handleExport} className="gap-1.5 shrink-0">
          <Download className="h-3.5 w-3.5" />
          Export Markdown
        </Button>
      </div>

      {/* Shortlist Cards with side-by-side Red Team Case */}
      {report.shortlist.map((cluster, idx) => (
        <div
          key={cluster.cluster_id}
          className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-sm"
        >
          {/* Card header */}
          <div className="border-b border-slate-100 p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                  {idx + 1}
                </span>
                <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                  {cluster.title}
                </h2>
                <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-sm font-bold tabular-nums text-indigo-700">
                  {cluster.total.toFixed(1)} / 5.0
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">{cluster.summary}</p>
              {cluster.assumptions.length > 0 && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-medium text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {cluster.assumptions.length} assumption{cluster.assumptions.length === 1 ? "" : "s"} scored 1 due to missing evidence
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => sendToTechResearch(cluster)}
                className="gap-1.5 text-xs"
              >
                <Cpu className="h-3.5 w-3.5" />
                Send to Tech Research
              </Button>
              <Button
                size="sm"
                onClick={() => sendToMvpDocs(cluster)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 text-xs"
              >
                <FileStack className="h-3.5 w-3.5" />
                Send to MVP Docs
              </Button>
            </div>
          </div>

          {/* Side-by-side: Scores + Evidence | Red Team Case */}
          <div className="grid grid-cols-1 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
            {/* Left 3 cols: Criterion scores */}
            <div className="lg:col-span-3 p-5 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Criterion scores & evidence
              </h3>
              <div className="space-y-3">
                {cluster.scores.map((s) => (
                  <div key={s.criterion} className="rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-slate-800">
                          {CRITERION_LABELS[s.criterion]}
                        </span>
                        {s.is_assumption && (
                          <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Assumption
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold tabular-nums text-slate-800">
                        {s.effective_score}/5
                        {s.is_assumption && s.score !== 1 && (
                          <span className="ml-1 font-normal text-slate-400 line-through">
                            {s.score}
                          </span>
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{s.rationale}</p>
                    {s.evidence_ids.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {s.evidence_ids.map((eid) => {
                          const ev = evidenceMap.get(eid);
                          if (!ev) return null;
                          if (ev.source_url) {
                            return (
                              <a
                                key={eid}
                                href={ev.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-100"
                              >
                                {ev.kind}
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            );
                          }
                          return (
                            <span
                              key={eid}
                              className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600"
                            >
                              {ev.kind}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Right 2 cols: Red Team Case */}
            <div className="lg:col-span-2 p-5 bg-red-50/30">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-red-700 mb-3">
                <ShieldAlert className="h-4 w-4" />
                Red Team case (to kill it)
              </h3>
              <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                {cluster.kill_case}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
