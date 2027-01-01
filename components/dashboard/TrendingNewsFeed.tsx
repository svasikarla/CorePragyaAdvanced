"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Flame,
  RefreshCw,
  Loader2,
  ExternalLink,
  X,
  ChevronDown,
  Sparkles,
  Clock,
  Rss,
} from "lucide-react";
import Link from "next/link";
import { getCategoryTheme } from "@/lib/category-colors";

interface TrendingArticle {
  id: string;
  title: string;
  summary_text: string;
  source_ref: string;
  source_name: string | null;
  category: string;
  relevance_score: number | null;
  relevance_snippet: string | null;
  published_at: string | null;
  created_at: string;
  composite_score: number;
  is_new: boolean;
}

interface TrendingNewsFeedProps {
  accessToken: string;
}

function timeAgo(dateStr: string): string {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function getFaviconUrl(sourceRef: string): string {
  try {
    const hostname = new URL(sourceRef).hostname;
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=16`;
  } catch {
    return "";
  }
}

export default function TrendingNewsFeed({ accessToken }: TrendingNewsFeedProps) {
  const [articles, setArticles] = useState<TrendingArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [total, setTotal] = useState(0);

  const fetchArticles = useCallback(
    async (pageNum: number, category: string | null, append: boolean) => {
      try {
        const params = new URLSearchParams({ page: String(pageNum), limit: "5" });
        if (category) params.set("category", category);

        const res = await fetch(`/api/trending-feed?${params}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          const msg = body?.error || `Server error (${res.status})`;
          setError(msg);
          return;
        }

        setError(null);
        const data = await res.json();

        if (append) {
          setArticles((prev) => [...prev, ...(data.articles || [])]);
        } else {
          setArticles(data.articles || []);
        }
        setHasMore(data.has_more || false);
        setTotal(data.total || 0);
        if (data.categories) setCategories(data.categories);
      } catch (err) {
        console.error("Error fetching trending feed:", err);
        setError(err instanceof Error ? err.message : "Failed to load feed");
      }
    },
    [accessToken]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchArticles(1, selectedCategory, false).finally(() => setLoading(false));
  }, [fetchArticles, selectedCategory]);

  const handleRefresh = async () => {
    setRefreshing(true);
    // Trigger RSS ingestion first, then refresh the feed
    try {
      await fetch("/api/ingest-rss", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      // Ingestion failure is non-blocking
    }
    setPage(1);
    await fetchArticles(1, selectedCategory, false);
    setRefreshing(false);
  };

  const handleLoadMore = async () => {
    setLoadingMore(true);
    const nextPage = page + 1;
    await fetchArticles(nextPage, selectedCategory, true);
    setPage(nextPage);
    setLoadingMore(false);
  };

  const handleCategoryFilter = (cat: string | null) => {
    setSelectedCategory(cat);
    setPage(1);
  };

  const handleDismiss = async (articleId: string) => {
    // Optimistic removal
    setArticles((prev) => prev.filter((a) => a.id !== articleId));
    try {
      await fetch("/api/trending-feed/dismiss", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ articleId }),
      });
    } catch (err) {
      console.error("Dismiss failed:", err);
    }
  };

  // Loading skeleton
  if (loading) {
    return (
      <Card className="border-orange-100/60 shadow-lg shadow-orange-900/5">
        <CardHeader className="pb-4 border-b border-orange-50">
          <div className="flex items-center space-x-3">
            <Skeleton className="h-10 w-10 rounded-xl" />
            <div className="space-y-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-3 w-60" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-6 space-y-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </CardContent>
      </Card>
    );
  }

  const hasArticles = articles.length > 0;

  return (
    <Card className="overflow-hidden border-slate-200/80 bg-white">
      {/* Header */}
      <CardHeader className="pb-4 border-b border-slate-100">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-teal-50 text-teal-700">
              <Flame className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900">
                Trending Now
              </CardTitle>
              <CardDescription className="text-xs">
                AI-curated feed ranked by your interests.
                {total > 0 && (
                  <span className="ml-1.5 text-slate-700 font-medium tabular-nums">{total} articles</span>
                )}
              </CardDescription>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
              className="h-8 text-xs gap-1.5 border-slate-200 hover:bg-slate-50 hover:text-slate-900 rounded-lg"
            >
              {refreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {refreshing ? "Refreshing..." : "Refresh"}
            </Button>
          </div>
        </div>

        {/* FR-21: Category filter tabs */}
        {categories.length > 1 && (
          <div className="flex flex-wrap gap-1.5 mt-4 pt-3 border-t border-slate-100">
            <button
              onClick={() => handleCategoryFilter(null)}
              className={`text-xs font-medium px-2.5 py-1 rounded-md transition-colors ${
                !selectedCategory
                  ? "bg-teal-700 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
              }`}
            >
              All
            </button>
            {categories.slice(0, 8).map((cat) => {
              const theme = getCategoryTheme(cat);
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => handleCategoryFilter(cat)}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-slate-400 ${
                    isActive ? theme.active : theme.badge
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: isActive ? '#ffffff' : theme.dot }}
                  />
                  {cat}
                </button>
              );
            })}
          </div>
        )}
      </CardHeader>

      {/* Article List */}
      <CardContent className="p-4 sm:p-5">
        {hasArticles ? (
          <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
            {articles.map((article) => {
              const catTheme = getCategoryTheme(article.category);
              return (
              <div
                key={article.id}
                className="group/card relative border border-slate-200/80 rounded-xl p-4 hover:border-slate-300 hover:bg-slate-50/40 transition-colors bg-white"
              >
                {/* Top row: badges + score */}
                <div className="flex items-center justify-between mb-2 pr-6">
                  <div className="flex items-center gap-2">
                    {/* FR-20: Newest badge */}
                    {article.is_new && (
                      <Badge className="bg-emerald-50 hover:bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[11px] px-2 py-0 font-medium shadow-none">
                        New
                      </Badge>
                    )}
                    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${catTheme.badge}`}>
                      <span
                        className="h-1.5 w-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: catTheme.dot }}
                      />
                      {article.category}
                    </span>
                  </div>
                  {article.relevance_score != null && (
                    <span className="inline-flex items-center justify-center h-5 min-w-[1.5rem] px-1.5 rounded-md bg-teal-50 text-[11px] font-medium text-teal-800 tabular-nums">
                      {Math.round(article.relevance_score * 10) / 10}
                    </span>
                  )}
                </div>

                {/* FR-17: Headline (clickable) */}
                <a
                  href={article.source_ref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block group/link"
                >
                  <h3 className="text-sm font-semibold text-slate-900 leading-snug mb-1.5 line-clamp-2 group-hover/link:text-teal-800 transition-colors">
                    {article.title}
                    <ExternalLink className="inline-block ml-1.5 h-3 w-3 text-slate-400 group-hover/link:text-teal-700 transition-colors" />
                  </h3>
                </a>

                {/* Article summary */}
                {article.summary_text && article.summary_text !== article.title && (
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 mb-2">
                    {article.summary_text}
                  </p>
                )}

                {/* FR-17: Source name + favicon + time ago */}
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  {article.source_ref && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={getFaviconUrl(article.source_ref)}
                      alt=""
                      className="w-3.5 h-3.5 rounded-sm"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  )}
                  <span className="font-medium text-slate-600">
                    {article.source_name || new URL(article.source_ref).hostname}
                  </span>
                  <span className="text-slate-300">·</span>
                  <Clock className="h-3 w-3 text-slate-400" />
                  <span>{timeAgo(article.published_at || article.created_at)}</span>
                </div>

                {/* FR-06: AI relevance snippet */}
                {article.relevance_snippet && (
                  <div className="flex items-start gap-2 mt-2.5 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100">
                    <Sparkles className="h-3.5 w-3.5 text-teal-700 mt-0.5 flex-shrink-0" />
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {article.relevance_snippet}
                    </p>
                  </div>
                )}

                {/* FR-22: Dismiss button */}
                <button
                  onClick={() => handleDismiss(article.id)}
                  className="absolute top-3 right-3 opacity-100 md:opacity-0 md:group-hover/card:opacity-100 focus:opacity-100 transition-opacity p-1 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600"
                  title="Not interested"
                  aria-label="Dismiss article"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              );
            })}

            {/* FR-18: Load More */}
            {hasMore && (
              <div className="flex justify-center pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="text-xs gap-2 rounded-lg border-slate-200 hover:bg-slate-50"
                >
                  {loadingMore ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  {loadingMore ? "Loading..." : "Load More Articles"}
                </Button>
              </div>
            )}
          </div>
        ) : error ? (
          /* Error state */
          <div className="text-center py-12 flex flex-col items-center justify-center">
            <div className="h-12 w-12 rounded-full bg-red-50 flex items-center justify-center mb-3 border border-red-100">
              <Flame className="h-5 w-5 text-red-500" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">Could not load feed</h3>
            <p className="mt-1.5 text-xs text-red-600 max-w-sm mx-auto leading-relaxed font-mono">
              {error}
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
              Make sure the trending feed migration has been applied and the server is running.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4 rounded-lg border-slate-200"
              onClick={() => {
                setError(null);
                setLoading(true);
                fetchArticles(1, selectedCategory, false).finally(() => setLoading(false));
              }}
            >
              <RefreshCw className="mr-2 h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        ) : (
          /* Empty state */
          <div className="text-center py-12 flex flex-col items-center justify-center">
            <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center mb-3 border border-slate-200/70">
              <Rss className="h-5 w-5 text-slate-500" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">No trending articles yet</h3>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
              Subscribe to RSS feeds and run ingestion to populate your personalized news feed.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4 rounded-lg border-slate-200"
              asChild
            >
              <Link href="/knowledge-base/subscriptions">
                <Rss className="mr-2 h-3.5 w-3.5" />
                Manage Feeds
              </Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
