"use client";

import Link from "next/link";
import { Home, Search, ArrowRight, FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LedgerBadge } from "@/components/ledger/badge";

export default function NotFound() {
  return (
    <div className="flex min-h-[calc(100vh-8rem)] w-full flex-col items-center justify-center bg-[var(--paper)] px-4 py-16 sm:px-6">
      <div className="flex max-w-xl flex-col items-center text-center">
        <div className="mb-5 inline-flex items-center gap-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">
          <LedgerBadge token="withdrawn" label="Withdrawn" />
          <span className="font-mono text-xs font-medium text-[var(--ink-muted)]">EIP-404</span>
        </div>

        <div className="dec-title mb-2 text-7xl font-bold tracking-tight text-[var(--ink)] sm:text-8xl md:text-9xl">
          404
        </div>

        <h1 className="dec-title mb-2 text-2xl font-semibold tracking-tight text-[var(--ink)] sm:text-3xl">
          Page Not Found
        </h1>

        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--ink-muted)]">
          This proposal has been withdrawn, or perhaps it never existed. Try searching or head back to explore standards.
        </p>

        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
          <Button
            asChild
            size="lg"
            className="group h-10 rounded-md bg-[var(--brand)] px-6 font-medium text-[var(--brand-ink)] hover:opacity-90"
          >
            <Link href="/">
              <span className="flex items-center gap-2">
                <Home className="h-4 w-4" />
                Back to Home
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="h-10 rounded-md border-[var(--border-strong)] bg-[var(--surface)] px-6 font-medium text-[var(--ink)] hover:bg-[var(--surface-2)]"
          >
            <Link href="/search">
              <span className="flex items-center gap-2">
                <Search className="h-4 w-4" />
                Search EIPs
              </span>
            </Link>
          </Button>
        </div>

        <div className="mt-10 w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex items-center justify-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
            <FileQuestion className="h-3.5 w-3.5" />
            Quick links
          </div>
          <div className="mt-3.5 flex flex-wrap justify-center gap-3 text-sm">
            <Link href="/standards" className="text-[var(--ink-muted)] hover:text-[var(--brand-strong)] transition-colors">
              Standards
            </Link>
            <span className="text-[var(--border-strong)]">·</span>
            <Link href="/analytics/prs" className="text-[var(--ink-muted)] hover:text-[var(--brand-strong)] transition-colors">
              Analytics
            </Link>
            <span className="text-[var(--border-strong)]">·</span>
            <Link href="/resources" className="text-[var(--ink-muted)] hover:text-[var(--brand-strong)] transition-colors">
              Resources
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
