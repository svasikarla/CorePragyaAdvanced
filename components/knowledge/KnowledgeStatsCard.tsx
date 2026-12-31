import { KnowledgeStats } from "@/lib/knowledge-utils"
import { Database, BookOpen, BarChart, TrendingUp } from "lucide-react"

interface KnowledgeStatsCardProps {
  stats: KnowledgeStats;
  compact?: boolean;
}

export default function KnowledgeStatsCard({ stats, compact = false }: KnowledgeStatsCardProps) {
  const totalEntries = stats?.totalEntries || 0;
  const topCategory = stats?.topCategory || 'None';
  const topCategoryCount = stats?.topCategoryCount || 0;
  const recentEntries = stats?.recentEntries || [];
  const categoryCount = Object.keys(stats?.categoryCounts || {}).length;

  const lastUpdated = recentEntries.length > 0
    ? new Date(recentEntries[0].created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : 'No entries';

  const cards = [
    {
      label: "Total Entries",
      value: totalEntries,
      icon: Database,
      iconWrap: "bg-indigo-50 text-indigo-600",
    },
    {
      label: "Top Category",
      value: topCategory !== 'None' ? topCategory : '--',
      subtitle: topCategoryCount > 0 ? `${topCategoryCount} entries` : undefined,
      icon: BookOpen,
      iconWrap: "bg-slate-100 text-slate-600",
    },
    {
      label: "Categories",
      value: categoryCount,
      icon: TrendingUp,
      iconWrap: "bg-slate-100 text-slate-600",
    },
    {
      label: "Last Updated",
      value: lastUpdated,
      icon: BarChart,
      iconWrap: "bg-slate-100 text-slate-600",
    },
  ];

  return (
    <div className={`grid gap-4 ${compact ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'}`}>
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300/80"
        >
          <div className={`${compact ? 'p-4' : 'p-5'} flex items-start justify-between gap-3`}>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">{card.label}</p>
              <p className={`${compact ? 'text-xl' : 'text-2xl'} font-semibold text-slate-900 tracking-tight tabular-nums truncate leading-tight mt-1.5`}>
                {typeof card.value === 'number' ? card.value.toLocaleString() : card.value}
              </p>
              {card.subtitle && (
                <p className="text-xs text-slate-500 mt-1 tabular-nums">{card.subtitle}</p>
              )}
            </div>
            <div className={`flex-shrink-0 ${compact ? 'h-9 w-9' : 'h-10 w-10'} ${card.iconWrap} rounded-lg flex items-center justify-center`}>
              <card.icon className="h-4 w-4" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
