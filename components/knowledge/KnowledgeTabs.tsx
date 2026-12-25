"use client"

import Link from "next/link"
import { BookOpen, Rss } from "lucide-react"
import { cn } from "@/lib/utils"

interface KnowledgeTabsProps {
  active: "library" | "subscriptions"
}

export function KnowledgeTabs({ active }: KnowledgeTabsProps) {
  const tabs = [
    { id: "library" as const, label: "Library", href: "/knowledge-base", Icon: BookOpen },
    { id: "subscriptions" as const, label: "Subscriptions", href: "/knowledge-base/subscriptions", Icon: Rss },
  ]

  return (
    <div className="border-b border-slate-200/80 mb-6">
      <nav className="flex gap-1" aria-label="Knowledge Base sections">
        {tabs.map((tab) => {
          const isActive = active === tab.id
          const Icon = tab.Icon
          return (
            <Link
              key={tab.id}
              href={tab.href}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px",
                isActive
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
