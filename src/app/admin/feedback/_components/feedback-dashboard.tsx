"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { client } from "@/lib/orpc";
import { PageHead } from "@/components/ledger/page-head";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type FeedbackStatus = "new" | "in-review" | "resolved";
type FeedbackSeverity = "low" | "medium" | "high";
type SortField = "severity" | "category" | "created_at";
type SortDirection = "asc" | "desc";

type FeedbackItem = {
  id: string;
  page_path: string;
  category: string;
  severity: string;
  content: string;
  status: string;
  is_anonymous: boolean;
  user_name: string | null;
  user_email: string | null;
  github_name: string | null;
  created_at: string | Date;
};

const SEVERITY_WEIGHT: Record<string, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

const STATUS_OPTIONS: FeedbackStatus[] = ["new", "in-review", "resolved"];

function statusToken(status: string): "final" | "review" | "draft" {
  if (status === "resolved") return "final";
  if (status === "in-review") return "review";
  return "draft";
}

function severityToken(severity: string): "withdrawn" | "review" | "draft" {
  if (severity === "high") return "withdrawn";
  if (severity === "medium") return "review";
  return "draft";
}

export function FeedbackDashboard() {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | "all">("all");
  const [pagePathFilter, setPagePathFilter] = useState("");
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchFeedback = async () => {
    setLoading(true);
    try {
      const response = await client.feedback.listFeedbackAdmin({
        limit: 100,
        offset: 0,
        page_path: pagePathFilter.trim() || undefined,
        status: statusFilter === "all" ? undefined : statusFilter,
      });
      setItems(response.items as FeedbackItem[]);
    } catch {
      setItems([]);
      toast.error("Failed to load feedback");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFeedback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, pagePathFilter]);

  const sortedItems = useMemo(() => {
    const data = [...items];
    data.sort((a, b) => {
      let result = 0;
      if (sortField === "severity") {
        result = (SEVERITY_WEIGHT[a.severity] ?? 0) - (SEVERITY_WEIGHT[b.severity] ?? 0);
      } else if (sortField === "category") {
        result = a.category.localeCompare(b.category);
      } else {
        result = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      return sortDirection === "asc" ? result : -result;
    });
    return data;
  }, [items, sortField, sortDirection]);

  const setSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortField(field);
    setSortDirection(field === "created_at" ? "desc" : "asc");
  };

  const handleUpdateStatus = async (id: string, status: FeedbackStatus) => {
    setUpdatingId(id);
    try {
      await client.feedback.updateFeedbackStatus({ id, status });
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, status } : item))
      );
      toast.success("Feedback status updated");
    } catch {
      toast.error("Failed to update feedback status");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this feedback item?")) return;
    setDeletingId(id);
    try {
      await client.feedback.deleteFeedback({ id });
      setItems((current) => current.filter((item) => item.id !== id));
      toast.success("Feedback deleted");
    } catch {
      toast.error("Failed to delete feedback");
    } finally {
      setDeletingId(null);
    }
  };

  const exportCsv = () => {
    const header = ["page_path", "category", "severity", "status", "author", "github_name", "created_at"];
    const rows = sortedItems.map((item) => [
      item.page_path,
      item.category,
      item.severity,
      item.status,
      item.is_anonymous ? "Anonymous" : item.user_name || "Anonymous",
      item.github_name || "",
      new Date(item.created_at).toISOString(),
    ]);

    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `feedback-export-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="pb-16">
      <PageHead
        eyebrow="Admin · Feedback"
        title="Feedback Dashboard"
        lead="Review, triage, delete, and export user feedback submissions."
      >
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={exportCsv} className="btn inline-flex items-center gap-1.5 text-xs">
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={fetchFeedback}
            disabled={loading}
            className="btn inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </PageHead>

      <div className="wrap py-6 sm:py-8">
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex flex-col gap-3 border-b border-[var(--border)] px-5 py-4 md:flex-row md:items-center">
            <input
              value={pagePathFilter}
              onChange={(event) => setPagePathFilter(event.target.value)}
              placeholder="Filter by page path..."
              className="h-9 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none md:w-64"
            />
            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as FeedbackStatus | "all")
              }
              className="h-9 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
            >
              <option value="all">All statuses</option>
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
            <span className="font-mono text-[11px] text-[var(--ink-faint)] md:ml-auto">
              {sortedItems.length} item{sortedItems.length === 1 ? "" : "s"}
            </span>
          </div>

          <Table>
            <TableHeader>
              <TableRow className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                <TableHead className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">Page Path</TableHead>
                <TableHead className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">Feedback</TableHead>
                <TableHead className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 cursor-pointer"
                    onClick={() => setSort("category")}
                  >
                    Category
                    {sortField === "category" &&
                      (sortDirection === "asc" ? (
                        <ArrowUp className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" />
                      ))}
                  </button>
                </TableHead>
                <TableHead className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 cursor-pointer"
                    onClick={() => setSort("severity")}
                  >
                    Severity
                    {sortField === "severity" &&
                      (sortDirection === "asc" ? (
                        <ArrowUp className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" />
                      ))}
                  </button>
                </TableHead>
                <TableHead className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">Status</TableHead>
                <TableHead className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">Author</TableHead>
                <TableHead className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">GitHub</TableHead>
                <TableHead className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 cursor-pointer"
                    onClick={() => setSort("created_at")}
                  >
                    Created At
                    {sortField === "created_at" &&
                      (sortDirection === "asc" ? (
                        <ArrowUp className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" />
                      ))}
                  </button>
                </TableHead>
                <TableHead className="text-right font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center">
                    <div className="inline-flex items-center gap-2 text-xs text-[var(--ink-muted)]">
                      <Loader2 className="h-4 w-4 animate-spin text-[var(--brand-strong)]" />
                      Loading feedback...
                    </div>
                  </TableCell>
                </TableRow>
              ) : sortedItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center text-xs text-[var(--ink-muted)]">
                    No feedback found.
                  </TableCell>
                </TableRow>
              ) : (
                sortedItems.map((item) => (
                  <TableRow key={item.id} className="border-b border-[var(--border)] hover:bg-[var(--surface-2)]">
                    <TableCell className="max-w-52 truncate font-mono text-xs text-[var(--ink)]">{item.page_path}</TableCell>
                    <TableCell className="max-w-96">
                      <p className="line-clamp-3 whitespace-pre-wrap wrap-break-word text-xs text-[var(--ink)]">
                        {item.content}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs text-[var(--ink-muted)]">{item.category}</TableCell>
                    <TableCell>
                      <span className="l-badge" data-token={severityToken(item.severity)}>
                        {item.severity}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="l-badge" data-token={statusToken(item.status)}>
                          {item.status}
                        </span>
                        <select
                          value={item.status}
                          onChange={(event) =>
                            handleUpdateStatus(item.id, event.target.value as FeedbackStatus)
                          }
                          disabled={updatingId === item.id}
                          className="h-7 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                        >
                          {STATUS_OPTIONS.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-[var(--ink-muted)]">
                      {item.is_anonymous ? "Anonymous" : item.user_name || "Anonymous"}
                    </TableCell>
                    <TableCell className="text-xs">
                      {item.github_name ? (
                        <a
                          href={`https://github.com/${item.github_name}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-[var(--brand-strong)] hover:underline"
                        >
                          {item.github_name}
                        </a>
                      ) : (
                        <span className="text-[var(--ink-faint)]">-</span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-[var(--ink-faint)]">
                      {new Date(item.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        disabled={deletingId === item.id}
                        className="btn inline-flex h-8 w-8 items-center justify-center p-0 text-[#b91c1c] hover:border-[#b91c1c] disabled:opacity-50"
                        title="Delete feedback"
                      >
                        {deletingId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
