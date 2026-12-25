"use client";

import { create } from "zustand";
import { RESEARCH_MODELS } from "@/lib/research/models";
import {
  DEFAULT_TOKEN_CAP,
  DEFAULT_WEIGHTS,
  type IdeaJobDetail,
  type IdeaValidatorConfig,
} from "@/types/idea-validator";

export type IdeaValidatorTab = "config" | "progress" | "gate1" | "shortlist";

interface IdeaValidatorStore {
  config: IdeaValidatorConfig;
  jobId: string | null;
  detail: IdeaJobDetail | null;
  activeTab: IdeaValidatorTab;

  setConfig: (updates: Partial<IdeaValidatorConfig>) => void;
  setJobId: (jobId: string | null) => void;
  setDetail: (detail: IdeaJobDetail | null) => void;
  setActiveTab: (tab: IdeaValidatorTab) => void;
  resetJob: () => void;
}

export const useIdeaValidatorStore = create<IdeaValidatorStore>((set) => ({
  config: {
    domain: "",
    targetUser: "",
    skills: "",
    budget: "",
    constraints: "",
    weights: { ...DEFAULT_WEIGHTS },
    provider: "anthropic",
    model: RESEARCH_MODELS.anthropic[0].id,
    tokenCap: DEFAULT_TOKEN_CAP,
    indexToKB: true,
  },
  jobId: null,
  detail: null,
  activeTab: "config",

  setConfig: (updates) =>
    set((state) => ({ config: { ...state.config, ...updates } })),
  setJobId: (jobId) => set({ jobId }),
  setDetail: (detail) => set({ detail }),
  setActiveTab: (activeTab) => set({ activeTab }),
  resetJob: () => set({ jobId: null, detail: null, activeTab: "config" }),
}));
