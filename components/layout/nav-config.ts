import type { ComponentType } from "react"
import {
  LayoutDashboard,
  BookOpen,
  Rss,
  Network,
  MessageSquare,
  Compass,
  FlaskConical,
  Cpu,
  FileStack,
  FileEdit,
  Wand2,
  Zap,
} from "lucide-react"

export interface NavItem {
  name: string
  href: string
  description: string
  Icon: ComponentType<{ className?: string }>
  accentClass?: string
  group: string
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        name: "Dashboard",
        href: "/dashboard",
        description: "Knowledge pulse, insights, and quick launch",
        Icon: LayoutDashboard,
        accentClass: "bg-indigo-50 text-indigo-600",
        group: "Overview",
      },
    ],
  },
  {
    label: "Knowledge",
    items: [
      {
        name: "Knowledge Base",
        href: "/knowledge-base",
        description: "Browse, search, and import saved content",
        Icon: BookOpen,
        accentClass: "bg-slate-100 text-slate-700",
        group: "Knowledge",
      },
      {
        name: "Subscriptions",
        href: "/knowledge-base/subscriptions",
        description: "Manage RSS and intelligence feeds",
        Icon: Rss,
        accentClass: "bg-slate-100 text-slate-700",
        group: "Knowledge",
      },
      {
        name: "Knowledge Graph",
        href: "/knowledge-graph",
        description: "Explore semantic links across entries",
        Icon: Network,
        accentClass: "bg-indigo-50 text-indigo-600",
        group: "Knowledge",
      },
      {
        name: "RAG Bot",
        href: "/personal-rag-bot",
        description: "Chat directly with your knowledge base",
        Icon: MessageSquare,
        accentClass: "bg-slate-100 text-slate-700",
        group: "Knowledge",
      },
    ],
  },
  {
    label: "AI Studios",
    items: [
      {
        name: "Idea Validator",
        href: "/idea-validator",
        description: "Discover, evidence, and Red Team problem ideas",
        Icon: Compass,
        accentClass: "bg-indigo-50 text-indigo-600 border border-indigo-100",
        group: "AI Studios",
      },
      {
        name: "Research",
        href: "/research",
        description: "Multi-agent deep web & KB research reports",
        Icon: FlaskConical,
        accentClass: "bg-indigo-50 text-indigo-600 border border-indigo-100",
        group: "AI Studios",
      },
      {
        name: "Tech Research",
        href: "/tech-research",
        description: "Evaluate stacks and synthesize architecture",
        Icon: Cpu,
        accentClass: "bg-slate-100 text-slate-700 border border-slate-200/70",
        group: "AI Studios",
      },
      {
        name: "MVP Docs",
        href: "/mvp-docs",
        description: "Turn product briefs into full doc bundles",
        Icon: FileStack,
        accentClass: "bg-slate-100 text-slate-700 border border-slate-200/70",
        group: "AI Studios",
      },
      {
        name: "Content Studio",
        href: "/content-creation",
        description: "Draft multi-platform articles and threads",
        Icon: FileEdit,
        accentClass: "bg-indigo-50 text-indigo-600 border border-indigo-100",
        group: "AI Studios",
      },
      {
        name: "Prompt Refiner",
        href: "/prompt-refiner",
        description: "Upgrade rough prompts into sharp variants",
        Icon: Wand2,
        accentClass: "bg-slate-100 text-slate-700 border border-slate-200/70",
        group: "AI Studios",
      },
    ],
  },
  {
    label: "Workflow",
    items: [
      {
        name: "Automations",
        href: "/automations",
        description: "Trigger flashcards, maps, and alerts automatically",
        Icon: Zap,
        accentClass: "bg-slate-100 text-slate-700",
        group: "Workflow",
      },
    ],
  },
]

export const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items)
export const STUDIO_NAV_ITEMS: NavItem[] =
  NAV_GROUPS.find((g) => g.label === "AI Studios")?.items ?? []

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard"
  if (href === "/knowledge-base") {
    return (
      pathname === "/knowledge-base" ||
      (pathname.startsWith("/knowledge-base/") &&
        !pathname.startsWith("/knowledge-base/subscriptions"))
    )
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function getActiveNavItem(pathname: string): NavItem | undefined {
  // Check longer/more-specific hrefs first
  return [...ALL_NAV_ITEMS]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => isNavItemActive(pathname, item.href))
}
