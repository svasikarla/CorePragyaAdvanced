"use client"

import { useState } from "react"
import Link from "next/link"
import { Brain, LogOut, Menu, Search } from "lucide-react"
import { useRouter, usePathname } from "next/navigation"
import { supabase } from "@/lib/supabase/client"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import NotificationPanel from "@/components/ui/NotificationPanel"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { NAV_GROUPS, getActiveNavItem, isNavItemActive } from "@/components/layout/nav-config"

interface AppHeaderProps {
  user: any
  onOpenCommandPalette?: () => void
}

export default function AppHeader({ user, onOpenCommandPalette }: AppHeaderProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)

  const activeItem = getActiveNavItem(pathname)

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.push("/")
  }

  return (
    <header className="sticky top-0 z-20 flex h-14 w-full items-center border-b border-slate-200/80 bg-white/85 backdrop-blur-md px-4 sm:px-6 shrink-0">
      <div className="flex w-full items-center justify-between gap-3">
        {/* Left: mobile menu + brand/breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden h-9 w-9 -ml-1">
                <Menu className="h-5 w-5 text-slate-600" />
                <span className="sr-only">Toggle navigation</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0 flex flex-col">
              <div className="flex h-14 items-center gap-2.5 px-4 border-b border-slate-200/80">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white">
                  <Brain className="h-4.5 w-4.5" />
                </div>
                <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                  CorePragya
                </span>
              </div>

              <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
                {NAV_GROUPS.map((group) => (
                  <div key={group.label}>
                    <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {group.label}
                    </p>
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const active = isNavItemActive(pathname, item.href)
                        const Icon = item.Icon
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setMobileOpen(false)}
                            className={cn(
                              "flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors",
                              active
                                ? "bg-indigo-50 text-indigo-700"
                                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            )}
                          >
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                active ? "text-indigo-600" : "text-slate-400"
                              )}
                            />
                            <span>{item.name}</span>
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </nav>

              {user && (
                <div className="border-t border-slate-200/80 p-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false)
                      handleSignOut()
                    }}
                    className="flex w-full items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              )}
            </SheetContent>
          </Sheet>

          <Link href="/dashboard" className="flex items-center gap-2 md:hidden shrink-0">
            <div className="grid h-7 w-7 place-items-center rounded-md bg-indigo-600 text-white">
              <Brain className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-bold text-slate-900">CorePragya</span>
          </Link>

          {activeItem && (
            <div className="hidden md:flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 font-medium">{activeItem.group}</span>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-800 truncate">{activeItem.name}</span>
            </div>
          )}
        </div>

        {/* Right: Command palette trigger, notifications, user menu */}
        <div className="flex items-center gap-2.5 shrink-0">
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="flex h-8 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 text-xs text-slate-500 hover:border-slate-300 hover:bg-white hover:text-slate-700 transition-colors sm:w-56 justify-between"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span className="hidden sm:inline truncate">Jump to...</span>
              </span>
              <kbd className="hidden sm:inline-flex h-5 items-center rounded border border-slate-200 bg-white px-1.5 font-mono text-[10px] font-medium text-slate-400">
                ⌘K
              </kbd>
            </button>
          )}

          {user && (
            <>
              <NotificationPanel userId={user.id} />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="relative h-8 w-8 rounded-full p-0">
                    <Avatar className="h-8 w-8 border border-slate-200 shadow-sm cursor-pointer">
                      <AvatarImage
                        src={user.user_metadata?.avatar_url || user.user_metadata?.picture}
                        alt={user.user_metadata?.full_name || user.email || "User avatar"}
                        className="object-cover"
                      />
                      <AvatarFallback className="bg-indigo-600 text-white text-xs font-semibold">
                        {user.email?.charAt(0).toUpperCase() || "U"}
                      </AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-60 mt-1.5 p-1.5 shadow-lg rounded-xl" align="end" forceMount>
                  <DropdownMenuLabel className="font-normal p-2">
                    <div className="flex flex-col space-y-0.5">
                      <p className="text-sm font-semibold leading-none text-slate-900">
                        {user.user_metadata?.full_name || "Account"}
                      </p>
                      <p className="text-xs leading-none text-slate-500 truncate pt-1">
                        {user.email}
                      </p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="my-1" />
                  <DropdownMenuItem
                    onClick={handleSignOut}
                    className="cursor-pointer py-2 px-2.5 rounded-md text-red-600 hover:bg-red-50 hover:text-red-700 focus:bg-red-50 focus:text-red-700"
                  >
                    <LogOut className="mr-2.5 h-4 w-4" />
                    <span>Sign out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
