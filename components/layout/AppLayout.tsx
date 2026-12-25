"use client"

import { ReactNode, useEffect, useState } from "react"
import AppSidebar from "@/components/layout/AppSidebar"
import AppHeader from "@/components/layout/AppHeader"
import CommandPalette from "@/components/layout/CommandPalette"

interface AppLayoutProps {
  user: any
  children: ReactNode
  className?: string
}

const SIDEBAR_STORAGE_KEY = "corepragya:sidebar-collapsed"

export default function AppLayout({ user, children, className = "" }: AppLayoutProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1")
    } catch {
      // ignore storage errors
    }
  }, [])

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0")
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  return (
    <div className="flex min-h-screen w-full bg-slate-50/70">
      <AppSidebar collapsed={collapsed} onToggleCollapse={toggleCollapse} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader user={user} onOpenCommandPalette={() => setPaletteOpen(true)} />
        <main className={`flex-1 min-w-0 ${className}`}>{children}</main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  )
}