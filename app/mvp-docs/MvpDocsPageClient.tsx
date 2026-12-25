"use client";

import { useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { StudioShell, type StudioTab } from "@/components/agents-ui/StudioShell";
import { useToast } from "@/components/ui/use-toast";
import { useMvpDocsStore } from "@/store/mvp-docs-store";
import { useMvpDocsSSE } from "@/hooks/use-mvp-docs-sse";
import { MvpDocsForm } from "@/components/mvp-docs/MvpDocsForm";
import { MvpDocsAgentMonitor } from "@/components/mvp-docs/MvpDocsAgentMonitor";
import { MvpDocsViewer } from "@/components/mvp-docs/MvpDocsViewer";
import { MvpDocsLeftRail } from "@/components/mvp-docs/MvpDocsLeftRail";
import { MvpDocsRightPanel } from "@/components/mvp-docs/MvpDocsRightPanel";
import { FileStack } from "lucide-react";

interface Props {
  accessToken: string | null;
  user?: any;
}

type TabId = "config" | "agents" | "documents";

export default function MvpDocsPageClient({ accessToken, user }: Props) {
  const { activeTab, setActiveTab, job, jobId, resetJob, setJob, setJobId, config } =
    useMvpDocsStore();
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  useMvpDocsSSE(jobId, accessToken);

  async function handleSubmit(token: string) {
    const config = useMvpDocsStore.getState().config;
    setIsLoading(true);

    try {
      const res = await fetch("/api/mvp-docs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(config),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to start documentation build");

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
        title: "Could not start MVP docs build",
        description: err instanceof Error ? err.message : "Failed to start documentation build",
      });
    } finally {
      setIsLoading(false);
    }
  }

  const canViewDocs = job?.status === "done" && job.documents?.length;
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
    { id: "documents", label: "Documents", disabled: !canViewDocs, status: canViewDocs ? "done" : undefined },
  ];

  return (
    <AppLayout user={user}>
      <StudioShell
        title="MVP Documentation"
        subtitle="Brief → multi-agent product & technical doc bundle"
        icon={<FileStack className="h-5 w-5" />}
        iconBgClass="bg-gradient-to-br from-indigo-500 to-purple-600 shadow-indigo-500/20"
        historyHref="/mvp-docs/history"
        newLabel="New Bundle"
        onNew={job ? resetJob : undefined}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        leftRail={<MvpDocsLeftRail activeTab={activeTab} job={job} config={config} />}
        rightRail={
          <MvpDocsRightPanel
            activeTab={activeTab}
            job={job}
            config={config}
            accessToken={accessToken}
          />
        }
      >
        {activeTab === "config" && (
          <MvpDocsForm
            key="config"
            onSubmit={handleSubmit}
            accessToken={accessToken}
            isLoading={isLoading}
          />
        )}

        {activeTab === "agents" && (
          <div key="agents" className="animate-in fade-in slide-in-from-bottom-1 duration-200">
            <MvpDocsAgentMonitor job={job} />
          </div>
        )}

        {activeTab === "documents" && canViewDocs && job && (
          <div key="documents" className="animate-in fade-in slide-in-from-bottom-1 duration-200">
            <MvpDocsViewer job={job} accessToken={accessToken} />
          </div>
        )}
      </StudioShell>
    </AppLayout>
  );
}
