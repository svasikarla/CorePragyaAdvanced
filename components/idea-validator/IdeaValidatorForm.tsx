"use client";

import { useIdeaValidatorStore } from "@/store/idea-validator-store";
import { RESEARCH_MODELS } from "@/lib/research/models";
import { CRITERIA, CRITERION_LABELS, type Criterion } from "@/types/idea-validator";
import type { Provider } from "@/types/research";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Loader2, Sparkles, SlidersHorizontal } from "lucide-react";
import { useState } from "react";

interface Props {
  onSubmit: (token: string) => Promise<void>;
  accessToken: string | null;
  isLoading: boolean;
}

export function IdeaValidatorForm({ onSubmit, accessToken, isLoading }: Props) {
  const { config, setConfig } = useIdeaValidatorStore();
  const [showWeights, setShowWeights] = useState(false);

  const canSubmit =
    config.domain.trim().length >= 3 &&
    config.targetUser.trim().length >= 3 &&
    Boolean(accessToken) &&
    !isLoading;

  const handleProviderChange = (provider: Provider) => {
    setConfig({ provider, model: RESEARCH_MODELS[provider][0].id });
  };

  const handleWeightChange = (criterion: Criterion, value: number) => {
    setConfig({ weights: { ...config.weights, [criterion]: value } });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSubmit && accessToken) void onSubmit(accessToken);
      }}
      className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm"
    >
      <div>
        <h2 className="text-base font-semibold text-slate-900">Define your exploration space</h2>
        <p className="mt-1 text-xs text-slate-500">
          We&apos;ll search for real user complaints, cluster problems, and pause at Gate 1 so you choose which ideas to stress-test.
        </p>
      </div>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="iv-domain">Domain or market space *</Label>
          <Input
            id="iv-domain"
            value={config.domain}
            onChange={(e) => setConfig({ domain: e.target.value })}
            placeholder="e.g. Independent dental clinics managing patient follow-ups"
            maxLength={400}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="iv-user">Target user *</Label>
          <Input
            id="iv-user"
            value={config.targetUser}
            onChange={(e) => setConfig({ targetUser: e.target.value })}
            placeholder="e.g. Practice managers at 2–5 chair clinics"
            maxLength={400}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="iv-skills">Your skills & unfair advantages</Label>
            <Textarea
              id="iv-skills"
              value={config.skills}
              onChange={(e) => setConfig({ skills: e.target.value })}
              placeholder="Saved as user_input evidence for Founder Fit"
              rows={3}
              maxLength={600}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="iv-constraints">Constraints & anti-goals</Label>
            <Textarea
              id="iv-constraints"
              value={config.constraints}
              onChange={(e) => setConfig({ constraints: e.target.value })}
              placeholder="e.g. No heavy HIPAA enterprise sales, solo builder"
              rows={3}
              maxLength={600}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="iv-budget">Budget & runway</Label>
          <Input
            id="iv-budget"
            value={config.budget}
            onChange={(e) => setConfig({ budget: e.target.value })}
            placeholder="e.g. Bootstrapped, < $500/mo infra, 10 hrs/week"
            maxLength={200}
          />
        </div>
      </div>

      {/* Scoring Weights (collapsible) */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
        <button
          type="button"
          onClick={() => setShowWeights((s) => !s)}
          className="flex w-full items-center justify-between text-sm font-medium text-slate-700"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-slate-500" />
            Scoring weights (code-computed)
          </span>
          <span className="text-xs text-slate-400">{showWeights ? "Hide" : "Customize"}</span>
        </button>

        {showWeights && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {CRITERIA.map((c) => (
              <div key={c} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">{CRITERION_LABELS[c]}</span>
                  <span className="tabular-nums font-semibold text-indigo-700">
                    {config.weights[c]}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  value={config.weights[c]}
                  onChange={(e) => handleWeightChange(c, Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Provider & Model */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Provider</Label>
          <div className="flex gap-1.5">
            {(["anthropic", "openai", "groq"] as Provider[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handleProviderChange(p)}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium capitalize transition-colors ${
                  config.provider === p
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="iv-model">Model</Label>
          <select
            id="iv-model"
            value={config.model}
            onChange={(e) => setConfig({ model: e.target.value })}
            className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {RESEARCH_MODELS[config.provider].map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-100 pt-4">
        <label className="flex items-center gap-2.5 text-xs text-slate-600 cursor-pointer">
          <Switch
            checked={Boolean(config.indexToKB)}
            onCheckedChange={(checked) => setConfig({ indexToKB: checked })}
          />
          Save finished shortlist report to Knowledge Base
        </label>

        <Button
          type="submit"
          disabled={!canSubmit}
          className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Starting...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Find Problems
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
