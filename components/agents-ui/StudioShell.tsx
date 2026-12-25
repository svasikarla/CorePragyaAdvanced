"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { History, RotateCcw, Loader2, CheckCircle2, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface StudioTab<T extends string = string> {
  id: T
  label: string
  disabled?: boolean
  status?: "running" | "done" | "error"
}

interface StudioShellProps<T extends string = string> {
  title: string
  subtitle: string
  icon: ReactNode
  iconBgClass?: string
  historyHref?: string
  newLabel?: string
  onNew?: () => void
  tabs?: StudioTab<T>[]
  activeTab?: T
  onTabChange?: (tab: T) => void
  leftRail?: ReactNode
  rightRail?: ReactNode
  headerActions?: ReactNode
  children: ReactNode
}

export function StudioShell<T extends string = string>({
  title,
  subtitle,
  icon,
  iconBgClass = "bg-gradient-to-br from-indigo-500 to-violet-600 shadow-indigo-500/20",
  historyHref,
  newLabel = "New Run",
  onNew,
  tabs,
  activeTab,
  onTabChange,
  leftRail,
  rightRail,
  headerActions,
  children,
}: StudioShellProps<T>) {
  const hasRails = Boolean(leftRail || rightRail)

  return (
    <div className="flex flex-col">
      {/* Unified Studio Header + Tabs */}
      <div className="border-b border-slate-200/80 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto max-w-[1480px] px-4 sm:px-6 pt-5 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={cn(
                "grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-sm",
                iconBgClass
              )}
            >
              {icon}
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 leading-tight truncate">
                {title}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            {historyHref && (
              <Button variant="outline" size="sm" asChild className="h-8 gap-1.5 text-xs">
                <Link href={historyHref}>
                  <History className="h-3.5 w-3.5" />
                  History
                </Link>
              </Button>
            )}
            {onNew && (
              <Button variant="outline" size="sm" onClick={onNew} className="h-8 gap-1.5 text-xs">
                <RotateCcw className="h-3.5 w-3.5" />
                {newLabel}
              </Button>
            )}
          </div>
        </div>

        {tabs && tabs.length > 0 && (
          <div className="mx-auto max-w-[1480px] px-4 sm:px-6">
            <nav className="flex gap-1 overflow-x-auto" aria-label="Studio sections">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => !tab.disabled && onTabChange?.(tab.id)}
                    disabled={tab.disabled}
                    className={cn(
                      "inline-flex items-center gap-2 whitespace-nowrap px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px",
                      isActive
                        ? "border-indigo-600 text-indigo-700"
                        : tab.disabled
                        ? "border-transparent text-slate-300 cursor-not-allowed"
                        : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
                    )}
                  >
                    <span>{tab.label}</span>
                    {tab.status === "running" && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                    )}
                    {tab.status === "done" && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    )}
                    {tab.status === "error" && (
                      <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                    )}
                  </button>
                )
              })}
            </nav>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="mx-auto w-full max-w-[1480px] px-4 sm:px-6 py-6 sm:py-8">
        {hasRails ? (
          <div
            className={cn(
              "mx-auto grid max-w-3xl gap-6 xl:max-w-none",
              leftRail && rightRail
                ? "xl:grid-cols-[220px_minmax(0,1fr)_290px]"
                : rightRail
                ? "lg:grid-cols-[minmax(0,1fr)_320px]"
                : "xl:grid-cols-[220px_minmax(0,1fr)]"
            )}
          >
            {leftRail && (
              <aside className="hidden xl:block">
                <div className="sticky top-20">{leftRail}</div>
              </aside>
            )}

            <div className="min-w-0">{children}</div>

            {rightRail && (
              <aside className={leftRail ? "hidden xl:block" : "block"}>
                <div className="sticky top-20">{rightRail}</div>
              </aside>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-5xl">{children}</div>
        )}
      </div>
    </div>
  )
}
