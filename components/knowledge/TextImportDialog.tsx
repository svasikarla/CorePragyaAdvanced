"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { supabase } from "@/lib/supabase/client";
import {
  filterMessageText,
  parseMessageText,
  type MessageDateFilter,
  TEXT_IMPORT_MAX_BYTES,
  TEXT_IMPORT_MAX_LLM_CHARS,
  TEXT_IMPORT_MIN_CHARS,
} from "@/lib/text-import/parse-messages";
import {
  Upload,
  FileText,
  Link2,
  CheckCircle2,
  XCircle,
  Loader2,
  Square,
  MessageSquareText,
  StickyNote,
  AlertCircle,
  Calendar,
} from "lucide-react";

const MAX_REQUESTS_PER_MINUTE = 8; // Stay below /api/process-url limit of 10/min
const WINDOW_MS = 60_000;

type LinkStatus = "idle" | "existing" | "queued" | "processing" | "saved" | "error" | "skipped";

interface LinkItemState {
  url: string;
  selected: boolean;
  isExisting: boolean;
  status: LinkStatus;
  title?: string;
  category?: string;
  error?: string;
}

interface TextImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onEntryAdded: (entry: Record<string, unknown>) => void;
}

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export default function TextImportDialog({
  isOpen,
  onClose,
  onEntryAdded,
}: TextImportDialogProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cancelRef = useRef(false);
  const requestTimestampsRef = useRef<number[]>([]);
  const checkSeqRef = useRef(0);

  const [rawText, setRawText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"links" | "note">("links");
  const [isDragging, setIsDragging] = useState(false);

  // Date / month filter state (for WhatsApp exports)
  const [dateFilter, setDateFilter] = useState<MessageDateFilter>({ mode: "all" });

  // Links mode state
  const [linkItems, setLinkItems] = useState<LinkItemState[]>([]);
  const [isCheckingExisting, setIsCheckingExisting] = useState(false);
  const [dupCheckError, setDupCheckError] = useState<string | null>(null);
  const [isImportingLinks, setIsImportingLinks] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState<number | null>(null);
  const [importProgress, setImportProgress] = useState({ done: 0, total: 0, saved: 0, failed: 0 });

  // Note mode state
  const [noteTitle, setNoteTitle] = useState("");
  const [noteCategory, setNoteCategory] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);

  const parsed = useMemo(
    () => (rawText.trim() ? parseMessageText(rawText, fileName || undefined) : null),
    [rawText, fileName]
  );

  const filtered = useMemo(
    () => (parsed ? filterMessageText(parsed, dateFilter) : null),
    [parsed, dateFilter]
  );

  // Keep suggested title synced until user edits it manually
  useEffect(() => {
    if (!titleTouched) {
      setNoteTitle(filtered?.suggestedTitle || "");
    }
  }, [filtered?.suggestedTitle, titleTouched]);

  // Switch default tab once when content is newly parsed
  const hadContentRef = useRef(false);
  useEffect(() => {
    const hasContent = !!filtered;
    if (hasContent && !hadContentRef.current) {
      setActiveTab(filtered.urls.length > 0 ? "links" : "note");
    }
    hadContentRef.current = hasContent;
  }, [filtered]);

  // Reset state when dialog closes
  useEffect(() => {
    if (!isOpen) {
      cancelRef.current = true;
      setRawText("");
      setFileName(null);
      setDateFilter({ mode: "all" });
      setLinkItems([]);
      setIsCheckingExisting(false);
      setDupCheckError(null);
      setIsImportingLinks(false);
      setWaitSeconds(null);
      setImportProgress({ done: 0, total: 0, saved: 0, failed: 0 });
      setNoteTitle("");
      setNoteCategory("");
      setTitleTouched(false);
      setIsSavingNote(false);
      hadContentRef.current = false;
    } else {
      cancelRef.current = false;
    }
  }, [isOpen]);

  // Populate link items and check duplicates whenever filtered URLs change
  const urlsKey = filtered?.urls.join("\n") || "";
  useEffect(() => {
    if (!isOpen || isImportingLinks) return;
    const urls = filtered?.urls || [];
    setDupCheckError(null);
    if (urls.length === 0) {
      setLinkItems([]);
      return;
    }

    setLinkItems(
      urls.map((url) => ({
        url,
        selected: true,
        isExisting: false,
        status: "idle",
      }))
    );

    const seq = ++checkSeqRef.current;
    const timer = setTimeout(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;

        setIsCheckingExisting(true);
        const res = await fetch("/api/check-urls", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ urls }),
        });

        if (seq !== checkSeqRef.current) return;
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          setDupCheckError(errJson?.error || `Could not check duplicates (HTTP ${res.status})`);
          return;
        }
        const json = await res.json();
        const existingSet = new Set<string>(Array.isArray(json.existing) ? json.existing : []);

        setLinkItems((prev) =>
          prev.map((item) => {
            const exists = existingSet.has(item.url);
            return exists
              ? { ...item, isExisting: true, selected: false, status: "existing" }
              : { ...item, isExisting: false, selected: true, status: "idle" };
          })
        );
      } catch (err) {
        if (seq === checkSeqRef.current) {
          setDupCheckError(err instanceof Error ? err.message : "Could not check duplicates");
        }
      } finally {
        if (seq === checkSeqRef.current) setIsCheckingExisting(false);
      }
    }, 250);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlsKey, isOpen]);

  const handleFileSelected = useCallback(
    async (file: File | undefined) => {
      if (!file) return;

      const isAllowedExt = /\.(txt|md|markdown)$/i.test(file.name);
      const isAllowedMime =
        file.type === "text/plain" || file.type === "text/markdown";

      if (!isAllowedExt && !isAllowedMime) {
        toast({
          title: "Unsupported file type",
          description: "Please select a .txt or .md text file. (Unzip WhatsApp .zip exports first.)",
          variant: "destructive",
        });
        return;
      }

      if (file.size > TEXT_IMPORT_MAX_BYTES) {
        toast({
          title: "File too large",
          description: "Please upload a file smaller than 2 MB.",
          variant: "destructive",
        });
        return;
      }

      try {
        const text = await file.text();
        setFileName(file.name);
        setTitleTouched(false);
        setDateFilter({ mode: "all" });
        setRawText(text);
        hadContentRef.current = false;
      } catch {
        toast({
          title: "Could not read file",
          description: "Please try another text file or paste the content directly.",
          variant: "destructive",
        });
      }
    },
    [toast]
  );

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleFileSelected(file);
  };

  const toggleLinkSelection = (url: string) => {
    setLinkItems((prev) =>
      prev.map((item) => (item.url === url ? { ...item, selected: !item.selected } : item))
    );
  };

  const selectByFilter = (mode: "all" | "new" | "none") => {
    setLinkItems((prev) =>
      prev.map((item) => {
        if (mode === "all") return { ...item, selected: true };
        if (mode === "new") return { ...item, selected: !item.isExisting };
        return { ...item, selected: false };
      })
    );
  };

  const waitForRateLimitSlot = async () => {
    while (!cancelRef.current) {
      const now = Date.now();
      requestTimestampsRef.current = requestTimestampsRef.current.filter(
        (ts) => now - ts < WINDOW_MS
      );
      if (requestTimestampsRef.current.length < MAX_REQUESTS_PER_MINUTE) {
        setWaitSeconds(null);
        return;
      }
      const oldest = requestTimestampsRef.current[0];
      const remainingMs = Math.max(1000, WINDOW_MS - (now - oldest));
      setWaitSeconds(Math.ceil(remainingMs / 1000));
      await new Promise((r) => setTimeout(r, Math.min(1000, remainingMs)));
    }
    setWaitSeconds(null);
  };

  const handleImportLinks = async () => {
    const selectedUrls = linkItems.filter((i) => i.selected).map((i) => i.url);
    if (selectedUrls.length === 0) return;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      toast({
        title: "Authentication required",
        description: "Please sign in again to import links.",
        variant: "destructive",
      });
      return;
    }

    cancelRef.current = false;
    setIsImportingLinks(true);
    setImportProgress({ done: 0, total: selectedUrls.length, saved: 0, failed: 0 });

    const selectedSet = new Set(selectedUrls);
    setLinkItems((prev) =>
      prev.map((item) =>
        selectedSet.has(item.url)
          ? { ...item, status: "queued", error: undefined }
          : { ...item, status: item.isExisting ? "existing" : "skipped" }
      )
    );

    let saved = 0;
    let failed = 0;
    let done = 0;

    for (const url of selectedUrls) {
      if (cancelRef.current) break;

      await waitForRateLimitSlot();
      if (cancelRef.current) break;

      setLinkItems((prev) =>
        prev.map((item) => (item.url === url ? { ...item, status: "processing" } : item))
      );

      let succeeded = false;
      let lastError = "Failed to process URL";

      for (let attempt = 0; attempt < 2 && !cancelRef.current; attempt++) {
        try {
          requestTimestampsRef.current.push(Date.now());
          const response = await fetch("/api/process-url", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ url }),
          });

          if (response.status === 429 && attempt === 0) {
            const resetHeader = response.headers.get("X-RateLimit-Reset");
            const resetMs = resetHeader ? Number(resetHeader) - Date.now() : 10_000;
            const deadline = Date.now() + Math.min(65_000, Math.max(2_000, resetMs));
            while (!cancelRef.current && Date.now() < deadline) {
              const remainingMs = deadline - Date.now();
              setWaitSeconds(Math.ceil(remainingMs / 1000));
              await new Promise((r) => setTimeout(r, Math.min(1000, remainingMs)));
            }
            setWaitSeconds(null);
            continue;
          }

          const json = await response.json().catch(() => ({}));
          if (!response.ok || !json?.data) {
            lastError = json?.error || `HTTP ${response.status}`;
            break;
          }

          succeeded = true;
          saved++;
          onEntryAdded(json.data);
          setLinkItems((prev) =>
            prev.map((item) =>
              item.url === url
                ? {
                    ...item,
                    status: "saved",
                    isExisting: true,
                    selected: false,
                    title: json.data.title,
                    category: json.data.category,
                  }
                : item
            )
          );
          break;
        } catch (err) {
          lastError = err instanceof Error ? err.message : "Network error";
          break;
        }
      }

      if (!succeeded && !cancelRef.current) {
        failed++;
        setLinkItems((prev) =>
          prev.map((item) =>
            item.url === url ? { ...item, status: "error", error: lastError } : item
          )
        );
      }

      done++;
      setImportProgress({ done, total: selectedUrls.length, saved, failed });
    }

    setWaitSeconds(null);
    setIsImportingLinks(false);

    toast({
      title: cancelRef.current ? "Import stopped" : "Link import complete",
      description: `Saved ${saved} link${saved === 1 ? "" : "s"}${failed > 0 ? `, ${failed} failed` : ""}.`,
      variant: failed > 0 && saved === 0 ? "destructive" : "default",
    });
  };

  const handleSaveNote = async () => {
    const textPayload = dateFilter.mode === "all" ? rawText : (filtered?.text || "");
    const cleaned = filtered?.cleanedText || "";
    if (cleaned.length < TEXT_IMPORT_MIN_CHARS) {
      toast({
        title: "Text too short",
        description: `Please provide at least ${TEXT_IMPORT_MIN_CHARS} characters to save as a note.`,
        variant: "destructive",
      });
      return;
    }

    setIsSavingNote(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error("You must be signed in to save notes.");
      }

      const response = await fetch("/api/process-text", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          text: textPayload,
          title: noteTitle.trim() || undefined,
          category: noteCategory.trim() || undefined,
          sourceRef: fileName || "Pasted note",
        }),
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json?.data) {
        throw new Error(json?.error || "Failed to save note");
      }

      onEntryAdded(json.data);
      toast({
        title: "Note saved to Knowledge Base",
        description: json.truncated
          ? json.truncatedFrom === "end"
            ? "Saved and summarized the most recent 15,000 characters."
            : "Saved and summarized the first 15,000 characters."
          : "Your text extract has been summarized and saved.",
      });
      onClose();
    } catch (err) {
      toast({
        title: "Failed to save note",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setIsSavingNote(false);
    }
  };

  const selectedCount = linkItems.filter((i) => i.selected).length;
  const existingCount = linkItems.filter((i) => i.isExisting).length;
  const newCount = linkItems.length - existingCount;
  const progressPercent =
    importProgress.total > 0
      ? Math.round((importProgress.done / importProgress.total) * 100)
      : 0;
  const cleanedLength = filtered?.cleanedText.length || 0;
  const isBusy = isImportingLinks || isSavingNote;
  const latestMonth = parsed?.availableMonths[0] || null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isBusy && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-indigo-600" />
            Import Text or Message Extract
          </DialogTitle>
          <DialogDescription>
            Upload a <code className="text-xs">.txt</code> / <code className="text-xs">.md</code> file
            (such as a WhatsApp chat export) or paste messages directly. Filter by month, extract links, or save as a summarized note.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto pr-1 flex-1">
          {/* File upload dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-lg border-2 border-dashed p-3.5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isDragging
                ? "border-indigo-500 bg-indigo-50"
                : "border-slate-200 bg-slate-50/70 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-md bg-white border border-slate-200 flex items-center justify-center shrink-0">
                {fileName ? (
                  <FileText className="h-4 w-4 text-indigo-600" />
                ) : (
                  <Upload className="h-4 w-4 text-slate-500" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">
                  {fileName || "Drop a .txt or .md file here"}
                </p>
                <p className="text-xs text-slate-500">
                  Max 2 MB · Unzip WhatsApp .zip exports and upload the .txt file
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.markdown,text/plain,text/markdown"
                className="hidden"
                disabled={isBusy}
                onChange={(e) => {
                  void handleFileSelected(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                Choose File
              </Button>
              {(fileName || rawText) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => {
                    setFileName(null);
                    setRawText("");
                    setDateFilter({ mode: "all" });
                    setTitleTouched(false);
                    hadContentRef.current = false;
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          </div>

          {/* Paste textarea */}
          <div className="space-y-1.5">
            <label htmlFor="text-import-input" className="text-xs font-medium text-slate-600">
              Or paste messages / notes
            </label>
            <Textarea
              id="text-import-input"
              placeholder="Paste chat messages, meeting notes, or a list of links..."
              value={rawText}
              disabled={isBusy}
              onChange={(e) => setRawText(e.target.value)}
              rows={4}
              className="resize-y font-mono text-xs"
            />
          </div>

          {/* Date / Month filter for WhatsApp exports */}
          {parsed && parsed.availableMonths.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-slate-600 mr-1">
                  <Calendar className="h-3.5 w-3.5" />
                  Date filter:
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant={dateFilter.mode === "all" ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs"
                  disabled={isBusy}
                  onClick={() => {
                    setTitleTouched(false);
                    setDateFilter({ mode: "all" });
                  }}
                >
                  All ({parsed.messageCount})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={dateFilter.mode === "last30" ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs"
                  disabled={isBusy}
                  onClick={() => {
                    setTitleTouched(false);
                    setDateFilter({ mode: "last30" });
                  }}
                >
                  Last 30 days
                </Button>
                {latestMonth && (
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      dateFilter.mode === "month" && dateFilter.monthKey === latestMonth.key
                        ? "default"
                        : "outline"
                    }
                    className="h-7 px-2.5 text-xs"
                    disabled={isBusy}
                    onClick={() => {
                      setTitleTouched(false);
                      setDateFilter({ mode: "month", monthKey: latestMonth.key });
                    }}
                  >
                    {latestMonth.label} ({latestMonth.count})
                  </Button>
                )}
                {parsed.availableMonths.length > 1 && (
                  <select
                    aria-label="Filter by month"
                    disabled={isBusy}
                    value={dateFilter.mode === "month" ? dateFilter.monthKey || "" : ""}
                    onChange={(e) => {
                      setTitleTouched(false);
                      const val = e.target.value;
                      setDateFilter(val ? { mode: "month", monthKey: val } : { mode: "all" });
                    }}
                    className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
                  >
                    <option value="">Pick month...</option>
                    {parsed.availableMonths.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label} ({m.count})
                      </option>
                    ))}
                  </select>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant={dateFilter.mode === "range" ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs"
                  disabled={isBusy}
                  onClick={() => {
                    setTitleTouched(false);
                    setDateFilter({
                      mode: "range",
                      startDate: dateFilter.startDate || "",
                      endDate: dateFilter.endDate || "",
                    });
                  }}
                >
                  Range
                </Button>
              </div>
              {dateFilter.mode === "range" && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="flex items-center gap-1.5 text-slate-600">
                    From
                    <Input
                      type="date"
                      value={dateFilter.startDate || ""}
                      disabled={isBusy}
                      onChange={(e) =>
                        setDateFilter((prev) => ({ ...prev, mode: "range", startDate: e.target.value }))
                      }
                      className="h-7 w-36 text-xs"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-600">
                    To
                    <Input
                      type="date"
                      value={dateFilter.endDate || ""}
                      disabled={isBusy}
                      onChange={(e) =>
                        setDateFilter((prev) => ({ ...prev, mode: "range", endDate: e.target.value }))
                      }
                      className="h-7 w-36 text-xs"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Parse summary pills */}
          {parsed && filtered && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 text-indigo-700 px-2.5 py-1 font-medium">
                {parsed.isWhatsAppFormat ? "WhatsApp export detected" : "Plain text"}
              </span>
              <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 px-2.5 py-1">
                {filtered.messageCount}{" "}
                {parsed.isWhatsAppFormat
                  ? filtered.messageCount === 1 ? "message" : "messages"
                  : filtered.messageCount === 1 ? "block" : "blocks"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-700 px-2.5 py-1">
                <Link2 className="h-3 w-3" />
                {filtered.urls.length} {filtered.urls.length === 1 ? "link" : "links"}
              </span>
              {filtered.dateRange && (
                <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-600 px-2.5 py-1">
                  {filtered.dateRange.start === filtered.dateRange.end
                    ? filtered.dateRange.start
                    : `${filtered.dateRange.start} – ${filtered.dateRange.end}`}
                </span>
              )}
            </div>
          )}

          {/* Mode Tabs */}
          {parsed && filtered && (
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as "links" | "note")}
              className="w-full"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="links" disabled={isBusy}>
                  <Link2 className="h-3.5 w-3.5 mr-1.5" />
                  Extract Links ({filtered.urls.length})
                </TabsTrigger>
                <TabsTrigger value="note" disabled={isBusy}>
                  <StickyNote className="h-3.5 w-3.5 mr-1.5" />
                  Save as Note
                </TabsTrigger>
              </TabsList>

              <TabsContent value="links" className="space-y-3 pt-2">
                {linkItems.length === 0 ? (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-500">
                    No <code className="text-xs">http://</code> or <code className="text-xs">https://</code> links found
                    {dateFilter.mode !== "all" ? " in this date range" : ""}.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <div className="flex items-center gap-2">
                        {isCheckingExisting ? (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Checking duplicates...
                          </span>
                        ) : dupCheckError ? (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <AlertCircle className="h-3 w-3" />
                            {dupCheckError}
                          </span>
                        ) : (
                          <span>
                            {newCount} new{existingCount > 0 ? ` · ${existingCount} already saved` : ""}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={isImportingLinks}
                          onClick={() => selectByFilter("new")}
                        >
                          Select new
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={isImportingLinks}
                          onClick={() => selectByFilter("all")}
                        >
                          All
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={isImportingLinks}
                          onClick={() => selectByFilter("none")}
                        >
                          None
                        </Button>
                      </div>
                    </div>

                    {isImportingLinks && (
                      <div className="space-y-1.5 rounded-md border border-indigo-100 bg-indigo-50/50 p-2.5">
                        <div className="flex items-center justify-between text-xs text-indigo-900">
                          <span>
                            Importing {importProgress.done} / {importProgress.total}
                            {waitSeconds !== null ? ` · pausing ${waitSeconds}s for rate limit` : ""}
                          </span>
                          <span>{progressPercent}%</span>
                        </div>
                        <Progress value={progressPercent} className="h-2" />
                      </div>
                    )}

                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-md border border-slate-200">
                      {linkItems.map((item) => (
                        <div
                          key={item.url}
                          className="flex items-start gap-2.5 p-2.5 text-xs hover:bg-slate-50"
                        >
                          <Checkbox
                            checked={item.selected}
                            disabled={isImportingLinks}
                            onCheckedChange={() => toggleLinkSelection(item.url)}
                            className="mt-0.5"
                            aria-label={`Select ${item.url}`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-slate-800 truncate">
                              {item.title || formatHost(item.url)}
                            </p>
                            <p className="text-slate-500 truncate">{item.url}</p>
                            {item.error && (
                              <p className="text-red-600 mt-0.5 break-words">{item.error}</p>
                            )}
                          </div>
                          <div className="shrink-0 mt-0.5">
                            {item.status === "processing" && (
                              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                            )}
                            {item.status === "saved" && (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Saved
                              </span>
                            )}
                            {item.status === "existing" && (
                              <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5">
                                Already saved
                              </span>
                            )}
                            {item.status === "error" && (
                              <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                                <XCircle className="h-3.5 w-3.5" />
                                Failed
                              </span>
                            )}
                            {item.status === "queued" && (
                              <span className="text-slate-400">Queued</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </TabsContent>

              <TabsContent value="note" className="space-y-3 pt-2">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label htmlFor="note-title" className="text-xs font-medium text-slate-600">
                      Title (optional)
                    </label>
                    <Input
                      id="note-title"
                      placeholder="Auto-generated if left blank"
                      value={noteTitle}
                      disabled={isSavingNote}
                      onChange={(e) => {
                        setTitleTouched(true);
                        setNoteTitle(e.target.value);
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="note-category" className="text-xs font-medium text-slate-600">
                      Category (optional)
                    </label>
                    <Input
                      id="note-category"
                      placeholder="AI chooses automatically"
                      value={noteCategory}
                      disabled={isSavingNote}
                      onChange={(e) => setNoteCategory(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex items-start justify-between gap-2 text-xs text-slate-500">
                  <span>{cleanedLength.toLocaleString()} characters after cleanup</span>
                  {cleanedLength > TEXT_IMPORT_MAX_LLM_CHARS && (
                    <span className="inline-flex items-center gap-1 text-amber-700">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {parsed.isWhatsAppFormat
                        ? `Most recent ${TEXT_IMPORT_MAX_LLM_CHARS.toLocaleString()} chars will be stored & summarized`
                        : `First ${TEXT_IMPORT_MAX_LLM_CHARS.toLocaleString()} chars will be stored & summarized`}
                    </span>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          {isImportingLinks ? (
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                cancelRef.current = true;
              }}
            >
              <Square className="h-3.5 w-3.5 mr-1.5" />
              Stop Import
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={onClose} disabled={isSavingNote}>
              Cancel
            </Button>
          )}

          {activeTab === "links" ? (
            <Button
              type="button"
              onClick={handleImportLinks}
              disabled={!filtered || selectedCount === 0 || isImportingLinks || isCheckingExisting}
            >
              {isImportingLinks ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Importing...
                </>
              ) : (
                `Import ${selectedCount} ${selectedCount === 1 ? "Link" : "Links"}`
              )}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={handleSaveNote}
              disabled={!filtered || cleanedLength < TEXT_IMPORT_MIN_CHARS || isSavingNote}
            >
              {isSavingNote ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Summarizing &amp; Saving...
                </>
              ) : (
                "Save Note"
              )}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
