"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  Linkedin,
  Newspaper,
  Plus,
  Search,
  Settings,
  X,
} from "lucide-react";
import { PageHead } from "@/components/ledger/page-head";
import { SectionHead } from "@/components/ledger/section-head";
import { FeaturedCard } from "@/components/featured/featured-card";
import { FeaturedFormModal } from "@/components/featured/featured-form-modal";
import {
  FEATURED_CATEGORIES,
  LINKEDIN_NEWSLETTER_URL,
  type FeaturedEntryDTO,
} from "@/lib/featured";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface Props {
  initialEntries: FeaturedEntryDTO[];
  adminCapabilities: {
    role: "admin" | "editor" | "reviewer" | null;
    canWrite: boolean;
  };
}

export function FeaturedClient({ initialEntries, adminCapabilities }: Props) {
  const [entries, setEntries] = useState<FeaturedEntryDTO[]>(initialEntries);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showDrafts, setShowDrafts] = useState(false);
  const [loadingDrafts, setLoadingDrafts] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FeaturedEntryDTO | null>(null);

  const canEdit = adminCapabilities.canWrite;

  // Toggle showing drafts (loads all entries via admin API)
  const handleToggleDrafts = async () => {
    if (!canEdit) return;
    const next = !showDrafts;
    setShowDrafts(next);
    if (next) {
      setLoadingDrafts(true);
      try {
        const res = await fetch("/api/admin/featured");
        const json = (await res.json()) as { entries?: FeaturedEntryDTO[] };
        if (res.ok && json.entries) {
          setEntries(json.entries);
        }
      } catch {
        toast.error("Failed to load drafts");
      } finally {
        setLoadingDrafts(false);
      }
    } else {
      try {
        const res = await fetch("/api/featured");
        const json = (await res.json()) as { entries?: FeaturedEntryDTO[] };
        if (res.ok && json.entries) {
          setEntries(json.entries);
        }
      } catch {
        setEntries((prev) => prev.filter((e) => e.status === "published"));
      }
    }
  };

  // Base visible entries (respecting showDrafts toggle)
  const baseEntries = useMemo(() => {
    if (canEdit && showDrafts) return entries;
    return entries.filter((e) => e.status === "published");
  }, [entries, canEdit, showDrafts]);

  // Only show categories that have entries in the active list
  const availableCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of baseEntries) {
      counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
    }
    return FEATURED_CATEGORIES.filter((c) => (counts.get(c) ?? 0) > 0).map((c) => ({
      name: c,
      count: counts.get(c) ?? 0,
    }));
  }, [baseEntries]);

  // Filtered entries
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseEntries.filter((entry) => {
      if (selectedCategory !== "all" && entry.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.platformName.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        (entry.author && entry.author.toLowerCase().includes(q))
      );
    });
  }, [baseEntries, selectedCategory, searchQuery]);

  const handleSaved = (saved: FeaturedEntryDTO, isNew: boolean) => {
    setEntries((prev) => {
      if (!showDrafts && saved.status !== "published") {
        // Keep in list if admin is not viewing drafts? Remove from public view
        return prev.filter((e) => e.id !== saved.id);
      }
      return isNew
        ? [saved, ...prev]
        : prev.map((e) => (e.id === saved.id ? saved : e));
    });
  };

  const handleDeleted = (deletedId: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== deletedId));
  };

  return (
    <div data-ledger className="min-h-screen pb-16">
      {/* A. Hero Section */}
      <PageHead
        eyebrow="EIPsInsight · Ecosystem"
        title="EIPsInsight in the ecosystem."
        lead="External publications, research citations, interviews, podcasts, conference appearances, and community collaborations featuring EIPsInsight across the Ethereum ecosystem."
      >
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
          <span>
            {baseEntries.length}{" "}
            {baseEntries.length === 1 ? "appearance" : "appearances"}
          </span>
          {availableCategories.length > 0 && (
            <>
              <span className="text-[var(--border)]">·</span>
              <span>{availableCategories.length} categories</span>
            </>
          )}
        </div>
      </PageHead>

      <div className="wrap mt-8 space-y-12">
        {/* Inline Admin Controls (visible on /featured itself for authorized admins/editors) */}
        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--l-radius)] border border-[var(--brand)]/30 bg-[var(--brand)]/5 px-4 py-3">
            <div className="flex items-center gap-2 font-mono text-xs text-[var(--ink)]">
              <span className="inline-block h-2 w-2 rounded-full bg-[var(--brand)]" />
              <span className="font-semibold">Admin Mode</span>
              <span className="text-[var(--ink-muted)]">
                — You can add or edit entries directly on this page.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleDrafts}
                disabled={loadingDrafts}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs transition-colors cursor-pointer",
                  showDrafts
                    ? "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand-strong)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                )}
              >
                {showDrafts ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{showDrafts ? "Hide Drafts" : "Show Drafts"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink)] px-3 py-1.5 font-mono text-xs font-semibold text-[var(--surface)] hover:opacity-90 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Entry</span>
              </button>

              <Link
                href="/admin/featured"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-mono text-xs text-[var(--ink)] hover:border-[var(--ink)]"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Manage All</span>
              </Link>
            </div>
          </div>
        )}

        {/* C. Categories & Search Filter (only when entries exist) */}
        {baseEntries.length > 0 && (
          <section aria-label="Filter featured entries" className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              {/* Category pills (only categories with entries) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("all")}
                  className={cn(
                    "rounded-full border px-3 py-1 font-mono text-xs transition-colors cursor-pointer",
                    selectedCategory === "all"
                      ? "border-[var(--ink)] bg-[var(--ink)] font-semibold text-[var(--surface)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                  )}
                >
                  All ({baseEntries.length})
                </button>
                {availableCategories.map((cat) => (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => setSelectedCategory(cat.name)}
                    className={cn(
                      "rounded-full border px-3 py-1 font-mono text-xs transition-colors cursor-pointer",
                      selectedCategory === cat.name
                        ? "border-[var(--ink)] bg-[var(--ink)] font-semibold text-[var(--surface)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                    )}
                  >
                    {cat.name} ({cat.count})
                  </button>
                ))}
              </div>

              {/* Search input */}
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--ink-faint)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search mentions, podcasts, talks…"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-8 text-xs text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-2.5 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* B & E. Featured Entries Grid or Graceful Empty State */}
        <section>
          {baseEntries.length === 0 ? (
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-2)]">
                <Newspaper className="h-5 w-5 text-[var(--brand-strong)]" />
              </div>
              <h2 className="mt-4 font-serif text-xl font-bold text-[var(--ink)]">
                Featured mentions coming soon
              </h2>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[var(--ink-muted)]">
                We are curating external articles, podcasts, talks, and ecosystem collaborations highlighting EIPsInsight.
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingEntry(null);
                    setModalOpen(true);
                  }}
                  className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink)] px-4 py-2 font-mono text-xs font-semibold text-[var(--surface)] hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add First Featured Entry</span>
                </button>
              )}
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
              <p className="font-serif text-lg font-bold text-[var(--ink)]">
                No matching appearances
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Try clearing your search or choosing another category.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory("all");
                  setSearchQuery("");
                }}
                className="mt-4 rounded-lg border border-[var(--border)] px-3.5 py-1.5 font-mono text-xs text-[var(--ink)] hover:border-[var(--ink)] cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <>
              <SectionHead
                eyebrow="Press & Appearances"
                title={
                  selectedCategory === "all" ? "Featured Coverage" : selectedCategory
                }
                action={
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    {filteredEntries.length}{" "}
                    {filteredEntries.length === 1 ? "entry" : "entries"}
                  </span>
                }
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {filteredEntries.map((entry) => (
                  <FeaturedCard
                    key={entry.id}
                    entry={entry}
                    canEdit={canEdit}
                    onEdit={(item) => {
                      setEditingEntry(item);
                      setModalOpen(true);
                    }}
                  />
                ))}
              </div>
            </>
          )}
        </section>

        {/* D. Newsletter CTA */}
        <section className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl space-y-2">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--brand-strong)]">
                Stay Updated
              </p>
              <h2 className="font-serif text-2xl font-bold tracking-tight text-[var(--ink)]">
                Follow EIPsInsight across the Ethereum ecosystem
              </h2>
              <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                Get weekly Ethereum standards digests, protocol upgrade tracking, and research highlights delivered straight to your feed.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={LINKEDIN_NEWSLETTER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--ink)] px-4 py-2.5 font-mono text-xs font-semibold text-[var(--surface)] transition-opacity hover:opacity-90"
              >
                <Linkedin className="h-3.5 w-3.5" />
                <span>Follow on LinkedIn</span>
                <ExternalLink className="h-3 w-3 opacity-80" />
              </a>

              <Link
                href="/newsletter"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5 font-mono text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
              >
                <span>EIPsInsight Journal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>
      </div>

      {/* Inline Create / Edit Modal */}
      {canEdit && (
        <FeaturedFormModal
          open={modalOpen}
          entry={editingEntry}
          onClose={() => setModalOpen(false)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
        />
      )}
    </div>
  );
}
