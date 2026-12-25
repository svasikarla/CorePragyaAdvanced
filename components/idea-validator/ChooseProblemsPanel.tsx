"use client";

import { useState } from "react";
import type { IdeaJobDetail } from "@/types/idea-validator";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Check, ExternalLink, Loader2, ArrowRight, Plus, Trash2 } from "lucide-react";

interface PastedItem {
  quote: string;
  sourceUrl: string;
  stance: "supports" | "contradicts";
}

interface Props {
  detail: IdeaJobDetail;
  onSubmitGate1: (payload: {
    clusterIds: string[];
    userNotes: string;
    pastedEvidence: Array<{ quote: string; sourceUrl: string | null; stance: "supports" | "contradicts" }>;
  }) => Promise<void>;
  isSubmitting: boolean;
}

export function ChooseProblemsPanel({ detail, onSubmitGate1, isSubmitting }: Props) {
  const isOpen = detail.job.status === "awaiting_input";
  const initialSelected = detail.clusters.filter((c) => c.selected).map((c) => c.id);
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelected);
  const [userNotes, setUserNotes] = useState("");
  const [pastedItems, setPastedItems] = useState<PastedItem[]>([]);

  const toggle = (id: string) => {
    if (!isOpen) return;
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  const addPastedRow = () => {
    setPastedItems((prev) => [...prev, { quote: "", sourceUrl: "", stance: "supports" }]);
  };

  const updateRow = (index: number, patch: Partial<PastedItem>) => {
    setPastedItems((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const removeRow = (index: number) => {
    setPastedItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    if (!isOpen || selectedIds.length === 0 || isSubmitting) return;
    const validEvidence = pastedItems
      .filter((p) => p.quote.trim().length >= 15)
      .map((p) => ({
        quote: p.quote.trim(),
        sourceUrl: p.sourceUrl.trim() || null,
        stance: p.stance,
      }));
    await onSubmitGate1({ clusterIds: selectedIds, userNotes, pastedEvidence: validEvidence });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Gate 1: Choose 1 to 3 problems to evaluate
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          {isOpen
            ? "This run is paused without using compute (expires in 30 days). You can safely close your browser and return anytime. Add pasted text from customer notes, forums, or docs below—no PDF upload in Release 1."
            : "This gate is closed. Showing the clusters found during discovery."}
        </p>
      </div>

      {/* Cluster Cards */}
      <div className="grid grid-cols-1 gap-4">
        {detail.clusters.map((cluster) => {
          const isSelected = selectedIds.includes(cluster.id);
          const linkedEvidence = detail.evidence.filter((e) => e.cluster_id === cluster.id);
          return (
            <div
              key={cluster.id}
              role="button"
              tabIndex={0}
              onClick={() => toggle(cluster.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggle(cluster.id);
                }
              }}
              className={`rounded-2xl border p-5 transition-all cursor-pointer ${
                isSelected
                  ? "border-indigo-600 bg-indigo-50/30 ring-1 ring-indigo-600 shadow-sm"
                  : "border-slate-200/80 bg-white hover:border-slate-300 shadow-sm"
              } ${!isOpen ? "cursor-default" : ""}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-semibold text-slate-900">{cluster.title}</h3>
                    <Badge variant="outline" className="text-[11px] font-medium">
                      {linkedEvidence.length} evidence item{linkedEvidence.length === 1 ? "" : "s"}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{cluster.summary}</p>
                </div>

                <div
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border transition-colors ${
                    isSelected
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-300 bg-white"
                  }`}
                >
                  {isSelected && <Check className="h-4 w-4" />}
                </div>
              </div>

              {linkedEvidence.length > 0 && (
                <ul className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                  {linkedEvidence.slice(0, 4).map((ev) => (
                    <li key={ev.id} className="text-xs text-slate-600 flex items-start gap-2">
                      <span
                        className={`mt-0.5 inline-flex shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          ev.stance === "contradicts"
                            ? "bg-red-50 text-red-700"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {ev.stance === "contradicts" ? "Against" : "Pain"}
                      </span>
                      <span className="flex-1">
                        &ldquo;{ev.quote}&rdquo;
                        {ev.source_url && (
                          <a
                            href={ev.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="ml-1.5 inline-flex items-center gap-0.5 text-indigo-600 hover:underline"
                          >
                            source <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {/* Paste Own Evidence */}
      {isOpen && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Add your own evidence (optional)</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Remove personal names before pasting interview notes or customer messages.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="iv-gate1-notes">General notes or observations</Label>
            <Textarea
              id="iv-gate1-notes"
              value={userNotes}
              onChange={(e) => setUserNotes(e.target.value)}
              placeholder="Paste observations from support tickets, communities, or personal domain experience..."
              rows={3}
              maxLength={4000}
            />
          </div>

          <div className="space-y-3">
            {pastedItems.map((row, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={row.stance}
                    onChange={(e) =>
                      updateRow(idx, { stance: e.target.value as "supports" | "contradicts" })
                    }
                    className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700"
                  >
                    <option value="supports">Supports pain</option>
                    <option value="contradicts">Contradicts / weak pain</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    className="text-slate-400 hover:text-red-600"
                    aria-label="Remove pasted evidence"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <Textarea
                  value={row.quote}
                  onChange={(e) => updateRow(idx, { quote: e.target.value })}
                  placeholder="Paste verbatim quote (min 15 characters)..."
                  rows={2}
                />
                <Input
                  value={row.sourceUrl}
                  onChange={(e) => updateRow(idx, { sourceUrl: e.target.value })}
                  placeholder="Optional source URL (https://...)"
                />
              </div>
            ))}

            <Button type="button" variant="outline" size="sm" onClick={addPastedRow} className="gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" />
              Add pasted quote
            </Button>
          </div>
        </div>
      )}

      {isOpen && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-slate-500">
            Selected <span className="font-semibold text-slate-800">{selectedIds.length}</span> of 3 max
          </p>
          <Button
            onClick={handleSubmit}
            disabled={selectedIds.length === 0 || isSubmitting}
            className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Resuming...
              </>
            ) : (
              <>
                Evaluate & Red Team
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
