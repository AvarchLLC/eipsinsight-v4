"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  FileText,
  Film,
  Flame,
  Layers,
  Mail,
  MessageSquare,
  Shield,
  SlidersHorizontal,
  Star,
  Users,
} from "lucide-react";
import { ThemedLogoGif } from "@/components/themed-logo-gif";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

type NavItem = {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  match: (pathname: string, tab: string | null) => boolean;
};

const ADMIN_NAV: NavItem[] = [
  {
    label: "Blogs",
    href: "/admin?tab=blogs",
    icon: FileText,
    match: (p, tab) =>
      p.startsWith("/admin/blogs") || (p === "/admin" && (!tab || tab === "blogs")),
  },
  {
    label: "Editors",
    href: "/admin?tab=editors",
    icon: Users,
    match: (p, tab) =>
      p.startsWith("/admin/editors") || (p === "/admin" && tab === "editors"),
  },
  {
    label: "Videos",
    href: "/admin?tab=videos",
    icon: Film,
    match: (p, tab) =>
      p.startsWith("/admin/videos") || (p === "/admin" && tab === "videos"),
  },
  {
    label: "Newsletter",
    href: "/admin/newsletter",
    icon: Mail,
    match: (p) => p.startsWith("/admin/newsletter"),
  },
  {
    label: "Users",
    href: "/admin/users",
    icon: Users,
    match: (p) => p.startsWith("/admin/users"),
  },
  {
    label: "Featured",
    href: "/admin/featured",
    icon: Star,
    match: (p) => p.startsWith("/admin/featured"),
  },
  {
    label: "Curations",
    href: "/admin/curations",
    icon: Layers,
    match: (p) => p.startsWith("/admin/curations"),
  },
  {
    label: "Client Priority",
    href: "/admin/client-priority",
    icon: SlidersHorizontal,
    match: (p) => p.startsWith("/admin/client-priority"),
  },
  {
    label: "Weekly Recap",
    href: "/admin/weekly-recap",
    icon: Flame,
    match: (p) => p.startsWith("/admin/weekly-recap"),
  },
  {
    label: "Feedback",
    href: "/admin/feedback",
    icon: MessageSquare,
    match: (p) => p.startsWith("/admin/feedback"),
  },
];

function AdminTopBarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get("tab");

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]">
      <div className="wrap flex h-14 items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2 shrink-0 group"
            title="EIPsInsight Home"
          >
            <ThemedLogoGif alt="EIPsInsight" width={24} height={24} unoptimized />
            <span className="dec-title text-base font-bold text-[var(--ink)]">
              EIPsInsight
            </span>
          </Link>
          <span className="text-[var(--border-strong)]">/</span>
          <Link
            href="/admin?tab=blogs"
            className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--brand-strong)]"
          >
            <Shield className="h-3.5 w-3.5" />
            Admin
          </Link>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <ThemeToggle variant="switch" />
          <Link
            href="/"
            className="btn inline-flex items-center gap-1.5 text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Return to Home</span>
          </Link>
        </div>
      </div>

      <div className="border-t border-[var(--border)] bg-[var(--paper)]">
        <nav
          aria-label="Admin navigation"
          className="wrap flex items-center gap-1 overflow-x-auto py-2 no-scrollbar"
        >
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = item.match(pathname, currentTab);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-[var(--ink)] text-[var(--paper)]"
                    : "text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <div data-ledger className="min-h-screen bg-[var(--paper)] text-[var(--ink)]">
      <Suspense
        fallback={
          <header className="h-24 border-b border-[var(--border)] bg-[var(--surface)]" />
        }
      >
        <AdminTopBarInner />
      </Suspense>
      <main className="min-w-0">{children}</main>
    </div>
  );
}
