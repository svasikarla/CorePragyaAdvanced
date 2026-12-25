"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { History } from "lucide-react"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { NAV_GROUPS } from "@/components/layout/nav-config"

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const HISTORY_SHORTCUTS = [
  { name: "Idea Validator History", href: "/idea-validator/history" },
  { name: "Research History", href: "/research/history" },
  { name: "Tech Research History", href: "/tech-research/history" },
  { name: "MVP Docs History", href: "/mvp-docs/history" },
  { name: "Content Studio History", href: "/content-creation/history" },
]

export default function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter()

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [open, onOpenChange])

  const go = (href: string) => {
    onOpenChange(false)
    router.push(href)
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Jump to any page, studio, or history..." />
      <CommandList>
        <CommandEmpty>No matching pages found.</CommandEmpty>
        {NAV_GROUPS.map((group, idx) => (
          <div key={group.label}>
            {idx > 0 && <CommandSeparator />}
            <CommandGroup heading={group.label}>
              {group.items.map((item) => {
                const Icon = item.Icon
                return (
                  <CommandItem
                    key={item.href}
                    value={`${item.name} ${item.group} ${item.description}`}
                    onSelect={() => go(item.href)}
                    className="flex items-center gap-2.5 cursor-pointer"
                  >
                    <Icon className="h-4 w-4 text-slate-500 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="text-sm font-medium text-slate-800">{item.name}</span>
                      <span className="ml-2 text-xs text-slate-400 truncate hidden sm:inline">
                        {item.description}
                      </span>
                    </div>
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </div>
        ))}
        <CommandSeparator />
        <CommandGroup heading="History">
          {HISTORY_SHORTCUTS.map((s) => (
            <CommandItem
              key={s.href}
              value={s.name}
              onSelect={() => go(s.href)}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <History className="h-4 w-4 text-slate-400 shrink-0" />
              <span className="text-sm text-slate-700">{s.name}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
