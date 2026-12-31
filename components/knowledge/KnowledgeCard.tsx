import React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Globe, Mail, Lightbulb, Trash2, ChevronRight, Bookmark } from "lucide-react";
import Link from "next/link";
import { SafeHighlightedText } from "./EnhancedHighlightedText";
import { LoadingOverlay } from "./LoadingStates";
import { KEYBOARD_KEYS } from "../../lib/accessibility-utils";

// Search Highlighting Component
interface HighlightedTextProps {
  text: string;
  searchQuery: string;
}

const HighlightedText = ({ text, searchQuery }: HighlightedTextProps) => {
  if (!searchQuery || !text) return <span>{text}</span>;

  const regex = new RegExp(`(${searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  const parts = text.split(regex);

  return (
    <span>
      {parts.map((part, index) =>
        regex.test(part) ? (
          <mark key={index} className="bg-yellow-200 text-yellow-900 px-1 rounded">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </span>
  );
};

// Summary Bullets Component
interface SummaryBulletsProps {
  summaryJson: any;
}

const SummaryBullets = ({ summaryJson }: SummaryBulletsProps) => {
  // If summaryJson is not available, fall back to plain text
  if (!summaryJson) {
    return null;
  }

  let allPoints: string[] = [];

  if (summaryJson.key_points && Array.isArray(summaryJson.key_points))
    allPoints = [...allPoints, ...summaryJson.key_points.map(String)];
  if (summaryJson.main_points && Array.isArray(summaryJson.main_points))
    allPoints = [...allPoints, ...summaryJson.main_points.map(String)];
  if (summaryJson.bullet_points && Array.isArray(summaryJson.bullet_points))
    allPoints = [...allPoints, ...summaryJson.bullet_points.map(String)];
  if (summaryJson.points && Array.isArray(summaryJson.points))
    allPoints = [...allPoints, ...summaryJson.points.map(String)];

  if (allPoints.length === 0 && typeof summaryJson.summary === 'string') {
    const summaryPoints = summaryJson.summary
      .split(/[•\-\*]\s*/)
      .filter((p: string) => p.trim().length > 0)
      .map((p: string) => p.trim());
    if (summaryPoints.length > 1) allPoints = summaryPoints.slice(1);
  }

  const uniquePoints = [...new Set(allPoints)].slice(0, 3);
  if (uniquePoints.length === 0) return null;

  return (
    <div className="space-y-1.5">
      {uniquePoints.map((point: string, index: number) => (
        <div key={index} className="flex items-start">
          <div className="h-1.5 w-1.5 rounded-full bg-indigo-500 mt-2 mr-2.5 shrink-0"></div>
          <p className="text-sm text-slate-600 leading-relaxed">{point}</p>
        </div>
      ))}
    </div>
  );
};

interface KnowledgeEntry {
  id: string;
  title: string;
  summary: string;
  summaryJson?: any;
  category: string;
  type: string;
  source: string;
  date: string;
}

interface KnowledgeCardProps {
  entry: KnowledgeEntry;
  searchQuery: string;
  onReadMore: (entry: KnowledgeEntry) => void;
  onDelete: (id: string) => void;
  onBookmark?: (id: string) => void;
  isBookmarked?: boolean;
  getCategoryColor: (category: string) => string;
  getCategoryColorValue: (category: string) => string;
  isDeleting?: boolean;
}

export const KnowledgeCard = React.memo(function KnowledgeCard({
  entry,
  searchQuery,
  onReadMore,
  onDelete,
  onBookmark,
  isBookmarked = false,
  getCategoryColorValue,
  isDeleting = false
}: KnowledgeCardProps) {
  // Handle keyboard navigation for the card
  const handleCardKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === KEYBOARD_KEYS.ENTER || event.key === KEYBOARD_KEYS.SPACE) {
      event.preventDefault();
      onReadMore(entry);
    }
  };
  return (
    <LoadingOverlay isVisible={isDeleting} message="Deleting...">
      <Card
        className="overflow-hidden flex flex-col h-full border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-indigo-200 transition-colors duration-150 group"
        tabIndex={0}
        role="article"
        aria-label={`Knowledge entry: ${entry.title}`}
        onKeyDown={handleCardKeyDown}
      >
        <CardHeader className="p-5 pb-2 space-y-2.5">
          <div className="flex justify-between items-start gap-2">
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: getCategoryColorValue(entry.category) }}
                  />
                  {entry.category}
                </span>
              </div>
              <CardTitle
                className="text-base font-semibold text-slate-900 leading-snug group-hover:text-indigo-700 transition-colors cursor-pointer line-clamp-2"
                onClick={() => onReadMore(entry)}
              >
                <SafeHighlightedText text={entry.title} searchQuery={searchQuery} />
              </CardTitle>
            </div>

            <div className="flex items-center shrink-0 -mr-1.5">
              {onBookmark && (
                <Button
                  variant="ghost"
                  size="icon"
                  className={`h-8 w-8 transition-opacity ${isBookmarked ? "text-amber-500 opacity-100" : "text-slate-400 hover:text-amber-500 hover:bg-amber-50 opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"}`}
                  onClick={(e) => { e.stopPropagation(); onBookmark(entry.id); }}
                  aria-label={isBookmarked ? "Remove bookmark" : "Bookmark"}
                >
                  <Bookmark className={`h-4 w-4 ${isBookmarked ? "fill-amber-500" : ""}`} aria-hidden="true" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-slate-400 hover:text-red-600 hover:bg-red-50 transition-opacity opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(entry.id);
                }}
                aria-label={`Delete ${entry.title}`}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-5 pt-2 flex-grow">
          <div className="text-sm text-slate-600 leading-relaxed line-clamp-4">
            {entry.summaryJson ? (
              <SummaryBullets summaryJson={entry.summaryJson} />
            ) : (
              <p>
                <SafeHighlightedText text={entry.summary} searchQuery={searchQuery} />
              </p>
            )}
          </div>
        </CardContent>

        <CardFooter className="p-5 pt-0 pb-4 mt-auto border-t border-slate-100 bg-slate-50/50">
          <div className="w-full flex items-center justify-between text-xs text-slate-500 pt-3">
            <div className="flex items-center gap-2.5">
              <span className="flex items-center gap-1.5" title="Source Type">
                {entry.type === "url" ? (
                  <Globe className="h-3.5 w-3.5 text-slate-400" />
                ) : entry.type === "email" ? (
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <Lightbulb className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span className="font-medium text-slate-600">
                  {entry.type === "url" ? "Web" : entry.type === "email" ? "Email" : "Note"}
                </span>
              </span>
              <span className="text-slate-300">·</span>
              <span className="tabular-nums">{new Date(entry.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
            </div>

            <Button
              variant="ghost"
              size="sm"
              className="h-auto p-0 text-indigo-600 hover:text-indigo-700 hover:bg-transparent font-medium group/btn"
              onClick={() => onReadMore(entry)}
            >
              Read <ChevronRight className="ml-0.5 h-3.5 w-3.5 transition-transform group-hover/btn:translate-x-0.5" />
            </Button>
          </div>
        </CardFooter>
      </Card>
    </LoadingOverlay>
  );
});
