"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AppLayout from "@/components/layout/AppLayout";
import { StudioShell, type StudioTab } from "@/components/agents-ui/StudioShell";
import { useToast } from "@/components/ui/use-toast";
import {
  useIdeaValidatorStore,
  type IdeaValidatorTab,
} from "@/store/idea-validator-store";
import { IdeaValidatorForm } from "@/components/idea-validator/IdeaValidatorForm";
import { IdeaProgressMonitor } from "@/components/idea-validator/IdeaProgressMonitor";
import { ChooseProblemsPanel } from "@/components/idea-validator/ChooseProblemsPanel";
import { ShortlistViewer } from "@/components/idea-validator/ShortlistViewer";
import type { IdeaJobDetail } from "@/types/idea-validator";
import { Compass } from "lucide-react";

interface Props {
  accessToken: string | null;
  user?: any;
  initialJobId?: string | null;
}

export default function IdeaValidatorPageClient({
  accessToken,
  user,
  initialJobId = null,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const {
    jobId,
    detail,
    activeTab,
    setJobId,
    setDetail,
    setActiveTab,
    resetJob,
  } = useIdeaValidatorStore();

  const [isStarting, setIsStarting] = useState(false);
  const [isResuming, setIsResuming] = useState(false);

  const fetchDetail = useCallback(
    async (id: string, autoSwitch = false) => {
      if (!accessToken) return;
      try {
        const res = await fetch(`/api/idea-validator/jobs/${id}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) {
          if (res.status === 404 || res.status === 403) {
            setDetail(null);
            setJobId(null);
          }
          return;
        }
        const data = (await res.json()) as IdeaJobDetail;
        setDetail(data);

        if (autoSwitch) {
          if (data.job.status === "awaiting_input") setActiveTab("gate1");
          else if (data.job.status === "done" && data.job.report) setActiveTab("shortlist");
          else setActiveTab("progress");
        } else {
          // Gently transition when polling hits Gate 1 or Done
          if (data.job.status === "awaiting_input" && activeTab === "progress") {
            setActiveTab("gate1");
          } else if (data.job.status === "done" && data.job.report && activeTab === "progress") {
            setActiveTab("shortlist");
          }
        }
      } catch (err) {
        console.error("[idea-validator] poll error:", err);
      }
    },
    [accessToken, activeTab, setActiveTab, setDetail, setJobId]
  );

  // Resume from URL (?job=<id>) or route param ([id])
  useEffect(() => {
    const targetId = initialJobId ?? searchParams.get("job");
    if (targetId && targetId !== jobId) {
      setJobId(targetId);
      void fetchDetail(targetId, true);
    }
  }, [initialJobId, searchParams, jobId, setJobId, fetchDetail]);

  // Poll every 5 seconds while queued or running; stop at awaiting_input / terminal states
  const status = detail?.job.status;
  useEffect(() => {
    if (!jobId || !accessToken) return;
    if (status && status !== "queued" && status !== "running") return;

    const timer = setInterval(() => {
      void fetchDetail(jobId, false);
    }, 5000);

    return () => clearInterval(timer);
  }, [jobId, status, accessToken, fetchDetail]);

  const handleStart = async (token: string) => {
    const currentConfig = useIdeaValidatorStore.getState().config;
    setIsStarting(true);
    try {
      const res = await fetch("/api/idea-validator", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(currentConfig),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to start Idea Validator");

      setJobId(data.jobId);
      setDetail(null);
      setActiveTab("progress");
      router.replace(`/idea-validator?job=${encodeURIComponent(data.jobId)}`);
      await fetchDetail(data.jobId, false);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not start Idea Validator",
        description: err instanceof Error ? err.message : "Failed to start run",
      });
    } finally {
      setIsStarting(false);
    }
  };

  const handleGate1Submit = async (payload: {
    clusterIds: string[];
    userNotes: string;
    pastedEvidence: Array<{
      quote: string;
      sourceUrl: string | null;
      stance: "supports" | "contradicts";
    }>;
  }) => {
    if (!jobId || !accessToken) return;
    setIsResuming(true);
    try {
      const res = await fetch(`/api/idea-validator/jobs/${jobId}/gate/1`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to resume validation");

      toast({
        title: "Gate 1 submitted",
        description: "Evaluating selected problems and running Red Team critiques.",
      });
      setActiveTab("progress");
      await fetchDetail(jobId, false);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not resume Gate 1",
        description: err instanceof Error ? err.message : "Submission failed",
      });
    } finally {
      setIsResuming(false);
    }
  };

  const handleNew = () => {
    resetJob();
    router.replace("/idea-validator");
  };

  const canViewGate1 = Boolean(detail && detail.clusters.length > 0);
  const canViewShortlist = Boolean(detail?.job.report);

  const progressStatus: StudioTab<IdeaValidatorTab>["status"] =
    status === "done"
      ? "done"
      : status === "error" || status === "cancelled"
      ? "error"
      : status === "running" || status === "queued"
      ? "running"
      : undefined;

  const tabs: StudioTab<IdeaValidatorTab>[] = [
    { id: "config", label: "Configure" },
    { id: "progress", label: "Progress", disabled: !jobId, status: progressStatus },
    {
      id: "gate1",
      label: "Choose problems",
      disabled: !canViewGate1,
      status: status === "awaiting_input" ? "running" : canViewGate1 && detail?.clusters.some((c) => c.selected) ? "done" : undefined,
    },
    {
      id: "shortlist",
      label: "Shortlist",
      disabled: !canViewShortlist,
      status: canViewShortlist ? "done" : undefined,
    },
  ];

  return (
    <AppLayout user={user}>
      <StudioShell
        title="Idea Validator"
        subtitle="Evidence-first problem discovery, Gate 1 review, scoring & Red Team critique"
        icon={<Compass className="h-5 w-5" />}
        iconBgClass="bg-gradient-to-br from-emerald-500 to-teal-600 shadow-emerald-500/20"
        historyHref="/idea-validator/history"
        newLabel="New Validation"
        onNew={jobId ? handleNew : undefined}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      >
        {activeTab === "config" && (
          <IdeaValidatorForm
            onSubmit={handleStart}
            accessToken={accessToken}
            isLoading={isStarting}
          />
        )}

        {activeTab === "progress" && (
          <IdeaProgressMonitor
            detail={detail}
            onGoToGate1={() => setActiveTab("gate1")}
            onGoToShortlist={() => setActiveTab("shortlist")}
          />
        )}

        {activeTab === "gate1" && detail && (
          <ChooseProblemsPanel
            detail={detail}
            onSubmitGate1={handleGate1Submit}
            isSubmitting={isResuming}
          />
        )}

        {activeTab === "shortlist" && detail && (
          <ShortlistViewer detail={detail} accessToken={accessToken} />
        )}
      </StudioShell>
    </AppLayout>
  );
}
