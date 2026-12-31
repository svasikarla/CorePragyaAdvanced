"use client"

import { Lightbulb, RefreshCw, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"

interface AIInsightsProps {
  insights: string[]
  loading: boolean
  onRefresh: () => void
}

export default function AIInsights({ insights, loading, onRefresh }: AIInsightsProps) {
  return (
    <div>
      <div className="space-y-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-8 text-slate-500 gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            <p className="text-sm font-medium">Analyzing your knowledge base...</p>
          </div>
        ) : insights.length > 0 ? (
          insights.map((insight, index) => (
            <div
              key={index}
              className="flex items-start gap-3"
            >
              <div className="flex-shrink-0 mt-0.5 p-1.5 bg-indigo-50 rounded-lg">
                <Lightbulb className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">{insight}</p>
            </div>
          ))
        ) : (
          <div className="text-center py-6">
            <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-slate-100 mb-3">
              <Lightbulb className="h-5 w-5 text-slate-400" />
            </div>
            <p className="text-sm font-medium text-slate-700">No insights yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">Click &quot;Refresh Insights&quot; to generate AI-powered analysis of your knowledge base.</p>
          </div>
        )}
      </div>

      <div className="mt-6 flex justify-end">
        <Button
          onClick={onRefresh}
          disabled={loading}
          variant="outline"
          size="sm"
          className="text-xs gap-2 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {loading ? 'Analyzing...' : 'Refresh Insights'}
        </Button>
      </div>
    </div>
  )
}
