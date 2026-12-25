"use client";

import { useState } from "react";
import AppLayout from "@/components/layout/AppLayout";
import { StudioShell, type StudioTab } from "@/components/agents-ui/StudioShell";
import { useToast } from "@/components/ui/use-toast";
import { useContentCreationStore } from "@/store/content-creation-store";
import { useContentCreationSSE } from "@/hooks/use-content-creation-sse";
import { ContentCreationForm } from "@/components/content-creation/ContentCreationForm";
import { ContentAgentMonitor } from "@/components/content-creation/ContentAgentMonitor";
import { ContentPlatformViewer } from "@/components/content-creation/ContentPlatformViewer";
import { ContentLeftRail } from "@/components/content-creation/ContentLeftRail";
import { ContentRightPanel } from "@/components/content-creation/ContentRightPanel";
import { FileEdit } from "lucide-react";

interface Props {
  accessToken: string | null;
  user?: any;
}

type TabId = "config" | "agents" | "content";

export default function ContentCreationPageClient({ accessToken, user }: Props) {
  const { activeTab, setActiveTab, job, jobId, resetJob, setJob, setJobId, config } =
    useContentCreationStore();
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  useContentCreationSSE(jobId, accessToken);

  async function handleSubmit(token: string) {
    const config = useContentCreationStore.getState().config;
    setIsLoading(true);

    try {
      const res = await fetch("/api/content-creation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(config),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to start content creation");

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
        title: "Could not start content creation",
        description: err instanceof Error ? err.message : "Failed to start content creation",
      });
    } finally {
      setIsLoading(false);
    }
  }

  const canViewContent = job?.status === "done" && job.content_pieces?.length;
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
    { id: "content", label: "Content", disabled: !canViewContent, status: canViewContent ? "done" : undefined },
  ];

  return (
    <AppLayout user={user}>
      <StudioShell
        title="Content Studio"
        subtitle="Multi-platform research, outline, draft & optimization pipeline"
        icon={<FileEdit className="h-5 w-5" />}
        iconBgClass="bg-gradient-to-br from-rose-500 to-pink-600 shadow-rose-500/20"
        historyHref="/content-creation/history"
        newLabel="New Content"
        onNew={job ? resetJob : undefined}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        leftRail={<ContentLeftRail activeTab={activeTab} job={job} config={config} />}
        rightRail={
          <ContentRightPanel
            activeTab={activeTab}
            job={job}
            config={config}
            accessToken={accessToken}
          />
        }
      >
        {activeTab === "config" && (
          <ContentCreationForm
            onSubmit={handleSubmit}
            accessToken={accessToken}
            isLoading={isLoading}
          />
        )}

        {activeTab === "agents" && <ContentAgentMonitor job={job} />}

        {activeTab === "content" && canViewContent && job && (
          <ContentPlatformViewer job={job} accessToken={accessToken} />
        )}
      </StudioShell>
    </AppLayout>
  );
}
