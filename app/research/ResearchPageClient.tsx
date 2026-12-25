"use client";

import { useResearchStore } from "@/store/research-store";
import ResearchForm from "@/components/research/ResearchForm";
import AgentMonitor from "@/components/research/AgentMonitor";
import ReportViewer from "@/components/research/ReportViewer";
import { ResearchLeftRail } from "@/components/research/ResearchLeftRail";
import { ResearchRightPanel } from "@/components/research/ResearchRightPanel";
import AppLayout from "@/components/layout/AppLayout";
import { StudioShell, type StudioTab } from "@/components/agents-ui/StudioShell";
import { FlaskConical } from "lucide-react";

interface Props {
  accessToken: string | null;
  user?: any;
}

// ── CorePragya light-theme CSS variables for the research module ──────────────
const RESEARCH_THEME: React.CSSProperties = {
  ["--cp-research-bg" as string]: "#f8fafc",
  ["--cp-research-surface" as string]: "#ffffff",
  ["--cp-research-panel" as string]: "#f1f5f9",
  ["--cp-research-border" as string]: "#e2e8f0",
  ["--cp-research-text" as string]: "#1e293b",
  ["--cp-research-text-secondary" as string]: "#475569",
  ["--cp-research-muted" as string]: "#94a3b8",
  ["--cp-research-accent" as string]: "#4f46e5",
  ["--cp-research-status-idle" as string]: "#94a3b8",
  ["--cp-research-status-running" as string]: "#f59e0b",
  ["--cp-research-status-done" as string]: "#16a34a",
  ["--cp-research-status-error" as string]: "#dc2626",
};

type TabId = "config" | "agents" | "report";

export default function ResearchPageClient({ accessToken, user }: Props) {
  const { activeTab, setActiveTab, job, resetJob, config } = useResearchStore();

  const agentStatus: StudioTab<TabId>["status"] =
    job?.status === "done"
      ? "done"
      : job?.status === "error"
      ? "error"
      : job?.status === "running" || job?.status === "queued"
      ? "running"
      : undefined;

  const tabs: StudioTab<TabId>[] = [
    { id: "config", label: "Configure" },
    { id: "agents", label: "Live Progress", disabled: !job, status: agentStatus },
    { id: "report", label: "Report", disabled: !job?.report, status: job?.report ? "done" : undefined },
  ];

  return (
    <AppLayout user={user}>
      <StudioShell
        title="Research Intelligence"
        subtitle="Multi-agent AI research pipeline · Web search · Export"
        icon={<FlaskConical className="h-5 w-5" />}
        iconBgClass="bg-gradient-to-br from-indigo-500 to-violet-600 shadow-indigo-500/20"
        historyHref="/research/history"
        newLabel="New Research"
        onNew={job ? resetJob : undefined}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        leftRail={<ResearchLeftRail activeTab={activeTab} job={job} config={config} />}
        rightRail={<ResearchRightPanel activeTab={activeTab} job={job} config={config} />}
      >
        <div style={RESEARCH_THEME}>
          {activeTab === "config" && (
            <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-700 mb-5">
                Research Configuration
              </h2>
              <ResearchForm />
            </div>
          )}

          {activeTab === "agents" && (
            <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-700 mb-5">
                Agent Progress
              </h2>
              <AgentMonitor accessToken={accessToken} />
            </div>
          )}

          {activeTab === "report" && (
            <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-sm">
              <ReportViewer />
            </div>
          )}
        </div>
      </StudioShell>
    </AppLayout>
  );
}
