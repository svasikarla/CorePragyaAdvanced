"use client"

import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase/client"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Lightbulb, Clock, Plus, BarChart3, PieChart, TrendingUp, Network, ArrowRight } from "lucide-react"
import AIInsights from "@/components/dashboard/AIInsights"
import { fetchKnowledgeEntries, KnowledgeStats } from "@/lib/knowledge-utils"
import AppLayout from "@/components/layout/AppLayout"
import KnowledgeDisplay from "@/components/knowledge/KnowledgeDisplay"
import Link from "next/link"
import KnowledgeCharts from "@/components/knowledge/KnowledgeCharts"
import TrendingTopics from "@/components/dashboard/TrendingTopics"
import type { TrendingTopic } from "@/components/dashboard/TrendingTopics"
import TrendingNewsFeed from "@/components/dashboard/TrendingNewsFeed"
import { STUDIO_NAV_ITEMS } from "@/components/layout/nav-config"
import { cn } from "@/lib/utils"

function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return "Good morning"
  if (hour < 17) return "Good afternoon"
  return "Good evening"
}

export default function Dashboard() {
  const [user, setUser] = useState<any>(null)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [knowledgeStats, setKnowledgeStats] = useState<KnowledgeStats>({
    totalEntries: 0,
    categoryCounts: {},
    recentEntries: [],
    topCategory: 'None',
    topCategoryCount: 0
  })
  const [aiInsights, setAiInsights] = useState<string[]>([])
  const [trendingTopics, setTrendingTopics] = useState<TrendingTopic[]>([])
  const [insightsLoading, setInsightsLoading] = useState(false)
  const router = useRouter()

  const fetchDeepInsights = async (token: string) => {
    setInsightsLoading(true)
    try {
      const res = await fetch('/api/generate-insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      })
      if (res.ok) {
        const data = await res.json()
        setAiInsights(data.insights || [])
        setTrendingTopics(data.trending_topics || [])
      }
    } catch (error) {
      console.error('Error fetching deep insights:', error)
    } finally {
      setInsightsLoading(false)
    }
  }

  useEffect(() => {
    const getUser = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()

        if (!session) {
          router.push('/login')
          return
        }

        setUser(session.user)
        setAccessToken(session.access_token)
        await fetchKnowledgeStats(session.user.id)
        fetchDeepInsights(session.access_token)
      } catch (error) {
        console.error('Error getting user session:', error)
        router.push('/login')
      } finally {
        setLoading(false)
      }
    }

    getUser()
  }, [router])

  const fetchKnowledgeStats = async (userId: string) => {
    try {
      const { stats, error } = await fetchKnowledgeEntries(userId)

      if (error) {
        console.error('Error fetching knowledge stats:', error)
        return
      }

      setKnowledgeStats(stats || {
        totalEntries: 0,
        categoryCounts: {},
        recentEntries: [],
        topCategory: 'None',
        topCategoryCount: 0
      })
    } catch (error) {
      console.error('Error in fetchKnowledgeStats:', error)
    }
  }

  const recentEntries = knowledgeStats?.recentEntries || []
  const userName = user?.user_metadata?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || 'there'

  return (
    <AppLayout user={user}>
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6 space-y-6 pb-12">

        {/* Compact Personalized Header */}
        <div className="relative overflow-hidden rounded-2xl border border-indigo-200/60 bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 shadow-sm">
          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-white tracking-tight">
                {getGreeting()}, {userName}
              </h1>
              <p className="mt-1 text-indigo-100 text-sm">
                {knowledgeStats.totalEntries > 0
                  ? `${knowledgeStats.totalEntries} saved entries across ${Object.keys(knowledgeStats.categoryCounts).length} categories.`
                  : "Start capturing knowledge or launch an AI studio below."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-9 px-3.5 rounded-lg border-white/25 bg-white/10 text-white hover:bg-white/20 backdrop-blur-sm"
                asChild
              >
                <Link href="/knowledge-graph">
                  <Network className="mr-1.5 h-4 w-4" />
                  Graph
                </Link>
              </Button>
              <Button
                size="sm"
                className="h-9 px-4 rounded-lg bg-white text-indigo-700 hover:bg-indigo-50 font-semibold shadow-sm"
                asChild
              >
                <Link href="/knowledge-base">
                  <Plus className="mr-1.5 h-4 w-4" />
                  Add Knowledge
                </Link>
              </Button>
            </div>
          </div>
        </div>

        {/* AI Studios Quick Launch */}
        <section aria-label="AI Studios">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              AI Studios
            </h2>
            <span className="text-xs text-slate-400 hidden sm:inline">
              Press <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500">⌘K</kbd> anytime to jump
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            {STUDIO_NAV_ITEMS.map((studio) => {
              const Icon = studio.Icon
              return (
                <Link
                  key={studio.href}
                  href={studio.href}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm hover:border-indigo-200 hover:shadow-md transition-all duration-150"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className={cn("grid h-8 w-8 place-items-center rounded-lg", studio.accentClass)}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-800 group-hover:text-indigo-700 transition-colors">
                      {studio.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {studio.description}
                    </p>
                  </div>
                </Link>
              )
            })}
          </div>
        </section>

        {/* Knowledge Overview */}
        {!loading && user && (
          <div className="space-y-6 animate-in fade-in duration-300">

            {/* Stat Cards Row */}
            <KnowledgeDisplay stats={knowledgeStats} compact={true} />

            {/* Main Content: Feed + Analytics side by side */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">

              {/* Left: Trending News Feed - 2 columns wide */}
              {accessToken && (
                <div className="xl:col-span-2">
                  <TrendingNewsFeed accessToken={accessToken} />
                </div>
              )}

              {/* Right: Analytics + Themes stacked */}
              <div className="xl:col-span-1 space-y-5">

                {/* Knowledge Analytics */}
                <Card className="border-slate-200/80 bg-white shadow-sm flex flex-col">
                  <CardHeader className="pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                        <BarChart3 className="h-4 w-4" />
                      </div>
                      <div>
                        <CardTitle className="text-sm font-semibold text-slate-900">Knowledge Analytics</CardTitle>
                        <CardDescription className="text-xs">Distribution across your library</CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 flex-1 flex flex-col justify-center">
                    {knowledgeStats.totalEntries > 0 ? (
                      <div className="h-[260px] w-full">
                        <KnowledgeCharts stats={knowledgeStats} />
                      </div>
                    ) : (
                      <div className="text-center py-8 flex flex-col items-center justify-center">
                        <div className="h-10 w-10 rounded-full bg-slate-50 flex items-center justify-center mb-2.5 border border-slate-100">
                          <PieChart className="h-5 w-5 text-slate-300" />
                        </div>
                        <p className="text-sm font-medium text-slate-700">No analytics yet</p>
                        <p className="mt-1 text-xs text-slate-500">Import a URL or PDF to visualize topics.</p>
                        <Button variant="outline" size="sm" className="mt-3 h-8 text-xs" asChild>
                          <Link href="/knowledge-base">Add first entry</Link>
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Knowledge Themes */}
                <Card className="border-slate-200/80 bg-white shadow-sm flex flex-col">
                  <CardHeader className="pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-700">
                        <TrendingUp className="h-4 w-4" />
                      </div>
                      <div>
                        <CardTitle className="text-sm font-semibold text-slate-900">Knowledge Themes</CardTitle>
                        <CardDescription className="text-xs">Detected patterns in saved items</CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex-1 overflow-y-auto max-h-[280px] pt-4">
                    <TrendingTopics userId={user.id} trendingTopics={trendingTopics} insightsLoading={insightsLoading} />
                  </CardContent>
                </Card>

              </div>
            </div>

            {/* Bottom Row: AI Insights + Recent Activity */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">

              {/* AI Insights - spans 2 cols */}
              <Card className="xl:col-span-2 border-slate-200/80 bg-white shadow-sm">
                <CardHeader className="pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                      <Lightbulb className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle className="text-sm font-semibold text-slate-900">Deep AI Insights</CardTitle>
                      <CardDescription className="text-xs">Synthesized patterns from your saved knowledge</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-5">
                  {knowledgeStats.totalEntries > 0 ? (
                    <AIInsights
                      insights={aiInsights}
                      loading={insightsLoading}
                      onRefresh={() =>
                        supabase.auth
                          .getSession()
                          .then(({ data: { session } }) => session && fetchDeepInsights(session.access_token))
                      }
                    />
                  ) : (
                    <div className="text-center py-8 flex flex-col items-center justify-center">
                      <div className="h-10 w-10 rounded-full bg-slate-50 flex items-center justify-center mb-2.5 border border-slate-100">
                        <Lightbulb className="h-5 w-5 text-slate-300" />
                      </div>
                      <p className="text-sm font-medium text-slate-700">Ready to synthesize insights</p>
                      <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                        Add a few entries to your Knowledge Base to uncover cross-topic themes.
                      </p>
                      <Button variant="outline" size="sm" className="mt-3 h-8 text-xs" asChild>
                        <Link href="/knowledge-base">Go to Knowledge Base</Link>
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Recent Activity */}
              <Card className="xl:col-span-1 border-slate-200/80 bg-white shadow-sm flex flex-col">
                <CardHeader className="pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-700">
                      <Clock className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle className="text-sm font-semibold text-slate-900">Recent Activity</CardTitle>
                      <CardDescription className="text-xs">Latest saved items</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-5 flex-1">
                  {recentEntries.length > 0 ? (
                    <div className="relative border-l border-slate-200 ml-2 space-y-5 pb-1">
                      {recentEntries.slice(0, 6).map((entry) => (
                        <div key={entry.id} className="relative pl-5 group/item">
                          <div className="absolute w-2.5 h-2.5 bg-white border-2 border-indigo-400 rounded-full -left-[5.5px] top-1.5 group-hover/item:border-indigo-600 transition-colors" />
                          <h4 className="text-sm font-medium text-slate-800 leading-snug line-clamp-2 group-hover/item:text-indigo-700 transition-colors">
                            {entry.title}
                          </h4>
                          <div className="flex items-center gap-2 mt-1.5">
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {entry.category}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {new Date(entry.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                            </span>
                          </div>
                        </div>
                      ))}

                      {recentEntries.length > 6 && (
                        <div className="relative pl-5 pt-1">
                          <Button variant="link" className="text-xs text-slate-500 hover:text-indigo-600 p-0 h-auto" asChild>
                            <Link href="/knowledge-base">View complete library &rarr;</Link>
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-center py-8 flex flex-col items-center justify-center h-full">
                      <div className="h-10 w-10 rounded-full bg-slate-50 flex items-center justify-center mb-2.5 border border-slate-100">
                        <Clock className="h-5 w-5 text-slate-300" />
                      </div>
                      <p className="text-sm font-medium text-slate-700">No activity yet</p>
                      <p className="mt-1 text-xs text-slate-500">Your timeline will fill up as you save items.</p>
                    </div>
                  )}
                </CardContent>
              </Card>

            </div>
          </div>
        )}
      </div>
    </AppLayout>
  )
}
