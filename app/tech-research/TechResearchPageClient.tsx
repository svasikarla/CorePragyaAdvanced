"use client";

import { useState } from "react";
import { useTechResearchStore } from "@/store/tech-research-store";
import { useTechResearchSSE } from "@/hooks/use-tech-research-sse";
import { TechResearchForm } from "@/components/tech-research/TechResearchForm";
import { AgentMonitor } from "@/components/tech-research/AgentMonitor";
import { TechReportViewer } from "@/components/tech-research/TechReportViewer";
import { TechLeftRail } from "@/components/tech-research/TechLeftRail";
import { TechRightPanel } from "@/components/tech-research/TechRightPanel";
import AppLayout from "@/components/layout/AppLayout";
import { StudioShell, type StudioTab } from "@/components/agents-ui/StudioShell";
import { useToast } from "@/components/ui/use-toast";
import { Cpu } from "lucide-react";

interface Props {
  accessToken: string | null;
  user?: any;
}

type TabId = "config" | "agents" | "report";

export default function TechResearchPageClient({ accessToken, user }: Props) {
  const { activeTab, setActiveTab, job, jobId, resetJob, setJob, setJobId, config } =
    useTechResearchStore();
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  useTechResearchSSE(jobId, accessToken);

  async function handleSubmit(token: string) {
    const config = useTechResearchStore.getState().config;
    setIsLoading(true);

    try {
      const res = await fetch("/api/tech-research", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(config),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to start research");

      setJobId(data.jobId);
      setJob({
        id: data.jobId,
        user_id: "",
        status: "queued",
        config,
        agents: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      setActiveTab("agents");
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not start tech research",
        description: err instanceof Error ? err.message : "Failed to start research",
      });
    } finally {
      setIsLoading(false);
    }
  }

  const canViewReport = job?.status === "done" && job.report;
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
    { id: "report", label: "Report", disabled: !canViewReport, status: canViewReport ? "done" : undefined },
  ];

  return (
    <AppLayout user={user}>
      <StudioShell
        title="Technical Research"
        subtitle="Compare solutions, weigh trade-offs & generate architecture blueprints"
        icon={<Cpu className="h-5 w-5" />}
        iconBgClass="bg-gradient-to-br from-blue-500 to-indigo-600 shadow-blue-500/20"
        historyHref="/tech-research/history"
        newLabel="New Research"
        onNew={job ? resetJob : undefined}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        leftRail={<TechLeftRail activeTab={activeTab} job={job} config={config} />}
        rightRail={<TechRightPanel activeTab={activeTab} job={job} config={config} />}
      >
        {activeTab === "config" && (
          <TechResearchForm
            onSubmit={handleSubmit}
            accessToken={accessToken}
            isLoading={isLoading}
          />
        )}

        {activeTab === "agents" && <AgentMonitor job={job} />}

        {activeTab === "report" && canViewReport && (
          <TechReportViewer
            report={job.report!}
            jobId={jobId!}
            accessToken={accessToken}
          />
        )}
      </StudioShell>
    </AppLayout>
  );
}
