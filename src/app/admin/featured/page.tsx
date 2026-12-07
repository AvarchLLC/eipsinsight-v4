"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Search,
  Shield,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { PageHead } from "@/components/ledger/page-head";
import { FeaturedFormModal } from "@/components/featured/featured-form-modal";
import { FEATURED_CATEGORIES, type FeaturedEntryDTO } from "@/lib/featured";
import { cn } from "@/lib/utils";

interface Permissions {
  role: "admin" | "editor" | "reviewer";
  canWrite: boolean;
  canManageUsers: boolean;
}

export default function AdminFeaturedPage() {
  const [entries, setEntries] = useState<FeaturedEntryDTO[]>([]);
  const [permissions, setPermissions] = useState<Permissions>({
    role: "reviewer",
    canWrite: false,
    canManageUsers: false,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FeaturedEntryDTO | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/featured");
      const json = (await res.json()) as {
        entries?: FeaturedEntryDTO[];
        permissions?: Permissions;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "Failed to load entries");
      }
      setEntries(json.entries ?? []);
      if (json.permissions) setPermissions(json.permissions);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load featured entries");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (categoryFilter !== "all" && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.platformName.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        (e.author && e.author.toLowerCase().includes(q))
      );
    });
  }, [entries, search, statusFilter, categoryFilter]);

  const stats = useMemo(
    () => ({
      total: entries.length,
      published: entries.filter((e) => e.status === "published").length,
      draft: entries.filter((e) => e.status === "draft").length,
      featured: entries.filter((e) => e.isFeatured).length,
    }),
    [entries]
  );

  const patchEntry = async (id: string, patch: Record<string, unknown>, successMsg: string) => {
    if (!permissions.canWrite) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/featured/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as { entry?: FeaturedEntryDTO; error?: string };
      if (!res.ok || !json.entry) {
        throw new Error(json.error || "Update failed");
      }
      setEntries((prev) => prev.map((item) => (item.id === id ? json.entry! : item)));
      toast.success(successMsg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (entry: FeaturedEntryDTO) => {
    if (!permissions.canWrite) return;
    if (!confirm(`Delete "${entry.title}"?`)) return;
    setBusyId(entry.id);
    try {
      const res = await fetch(`/api/admin/featured/${entry.id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error || "Delete failed");
      }
      setEntries((prev) => prev.filter((item) => item.id !== entry.id));
      toast.success("Featured entry deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, direction: "up" | "down") => {
    if (!permissions.canWrite) return;
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= filtered.length) return;

    const current = filtered[index];
    const target = filtered[swapIndex];
    const currentOrder = current.displayOrder;
    const targetOrder =
      target.displayOrder === current.displayOrder
        ? direction === "up"
          ? current.displayOrder - 1
          : current.displayOrder + 1
        : target.displayOrder;

    setBusyId(current.id);
    try {
      await Promise.all([
        fetch(`/api/admin/featured/${current.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ displayOrder: targetOrder }),
        }),
        fetch(`/api/admin/featured/${target.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ displayOrder: currentOrder }),
        }),
      ]);
      await loadEntries();
      toast.success("Order updated");
    } catch {
      toast.error("Failed to reorder entries");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div data-ledger className="min-h-screen pb-16">
      <PageHead
        eyebrow="EIPsInsight · Admin"
        title="Featured Management"
        lead="Create, edit, publish, reorder, and highlight external publications, interviews, podcasts, and ecosystem appearances."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Admin</span>
          </Link>
          <span className="text-[var(--border)]">·</span>
          <Link
            href="/featured"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--brand-strong)] hover:underline"
          >
            <span>View Public /featured</span>
            <ExternalLink className="h-3 w-3" />
          </Link>
          <span className="text-[var(--border)]">·</span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            <Shield className="h-3 w-3 text-[var(--brand-strong)]" />
            Role: {permissions.role}
          </span>
        </div>
      </PageHead>

      <div className="wrap mt-8 space-y-6">
        {!permissions.canWrite && !loading && (
          <div className="rounded-[var(--l-radius)] border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
            <strong>Reviewer Mode (Read-Only):</strong> You can inspect all draft and published entries, but publishing, editing, and deleting require Editor or Admin permissions.
          </div>
        )}

        {/* Stats + New Button */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[var(--ink)]">
              Total: <strong>{stats.total}</strong>
            </span>
            <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-emerald-700 dark:text-emerald-400">
              Published: <strong>{stats.published}</strong>
            </span>
            <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-amber-700 dark:text-amber-400">
              Drafts: <strong>{stats.draft}</strong>
            </span>
            <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[var(--brand-strong)]">
              Highlighted: <strong>{stats.featured}</strong>
            </span>
          </div>

          {permissions.canWrite && (
            <button
              type="button"
              onClick={() => {
                setEditingEntry(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink)] px-4 py-2 font-mono text-xs font-semibold text-[var(--surface)] transition-opacity hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Featured Entry</span>
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--ink-faint)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, platform, or author…"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-2 pl-9 pr-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--brand)]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--brand)]"
          >
            <option value="all">All Categories</option>
            {FEATURED_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | "published" | "draft")}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--brand)]"
          >
            <option value="all">All Statuses</option>
            <option value="published">Published</option>
            <option value="draft">Drafts</option>
          </select>
        </div>

        {/* Table / List */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-muted)]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-12 text-center">
            <p className="font-serif text-lg font-semibold text-[var(--ink)]">
              No featured entries found
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              {entries.length === 0
                ? "Add your first publication, podcast, or ecosystem appearance."
                : "Try adjusting your search or filter criteria."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
            {filtered.map((entry, idx) => {
              const isBusy = busyId === entry.id;
              return (
                <div
                  key={entry.id}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3.5">
                    {entry.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={entry.imageUrl}
                        alt={entry.platformName}
                        className="h-14 w-20 shrink-0 rounded-md border border-[var(--border)] object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] font-serif text-base font-bold text-[var(--brand-strong)]">
                        {entry.platformName.charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider",
                            entry.status === "published"
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                          )}
                        >
                          {entry.status}
                        </span>
                        {entry.isFeatured && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--brand)]/40 bg-[var(--brand)]/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--brand-strong)]">
                            <Sparkles className="h-2.5 w-2.5" />
                            Featured
                          </span>
                        )}
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                          {entry.category} · {entry.platformName}
                        </span>
                      </div>

                      <h3 className="truncate font-serif text-base font-bold text-[var(--ink)]">
                        {entry.title}
                      </h3>

                      <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--ink-muted)]">
                        <span>Order: {entry.displayOrder}</span>
                        {entry.publishedAt && (
                          <span>
                            {new Date(entry.publishedAt).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                        )}
                        <a
                          href={entry.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline"
                        >
                          <span>Source</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  </div>

                  {permissions.canWrite && (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy || idx === 0}
                        onClick={() => handleMove(idx, "up")}
                        title="Move up"
                        className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || idx === filtered.length - 1}
                        onClick={() => handleMove(idx, "down")}
                        title="Move down"
                        className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          patchEntry(
                            entry.id,
                            { isFeatured: !entry.isFeatured },
                            entry.isFeatured ? "Removed highlight" : "Marked as featured"
                          )
                        }
                        title={entry.isFeatured ? "Unmark featured" : "Highlight as featured"}
                        className={cn(
                          "rounded-lg border p-1.5 transition-colors cursor-pointer",
                          entry.isFeatured
                            ? "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand-strong)]"
                            : "border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                        )}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          patchEntry(
                            entry.id,
                            { status: entry.status === "published" ? "draft" : "published" },
                            entry.status === "published" ? "Moved to draft" : "Published live"
                          )
                        }
                        title={entry.status === "published" ? "Unpublish" : "Publish"}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--ink)] hover:border-[var(--ink)] cursor-pointer"
                      >
                        {entry.status === "published" ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Unpublish</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>Publish</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setEditingEntry(entry);
                          setModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--ink)] hover:border-[var(--ink)] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(entry)}
                        title="Delete"
                        className="rounded-lg border border-rose-500/30 p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <FeaturedFormModal
        open={modalOpen}
        entry={editingEntry}
        onClose={() => setModalOpen(false)}
        onSaved={(saved, isNew) => {
          setEntries((prev) =>
            isNew ? [saved, ...prev] : prev.map((e) => (e.id === saved.id ? saved : e))
          );
        }}
        onDeleted={(deletedId) => {
          setEntries((prev) => prev.filter((e) => e.id !== deletedId));
        }}
      />
    </div>
  );
}
