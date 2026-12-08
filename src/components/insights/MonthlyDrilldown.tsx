"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import Link from "next/link";
import ReactECharts from "echarts-for-react";
import { client } from "@/lib/orpc";
import { CHART_SERIES } from "@/lib/chart-colors";
import { PageHead } from "@/components/ledger/page-head";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  CircleDot,
  Download,
  ChevronLeft,
  ChevronRight,
  GitPullRequest,
  Gavel,
  TrendingUp,
  Link2,
  Check,
} from "lucide-react";
import { LastUpdated } from "@/components/analytics/LastUpdated";
import { InlineBrandLoader } from "@/components/inline-brand-loader";
import { LedgerBadge } from "@/components/ledger/badge";
import { ChartWatermark } from "@/components/chart-watermark";
import { ChartFooter } from "@/components/chart-footer";
import { chartTooltip, CHART_TOOLTIP_FG, CHART_TOOLTIP_BORDER } from '@/lib/chart-theme';

const STATUS_COLORS: Record<string, string> = {
  Draft: "#64748b",
  Review: "#f59e0b",
  "Last Call": "#f97316",
  Final: "#10b981",
  Living: "#22d3ee",
  Stagnant: "#6b7280",
  Withdrawn: "#ef4444",
};

const CHANGE_LABELS: Record<string, string> = {
  "status-change": "Status",
  "content-change": "Content",
  "metadata-change": "Metadata",
};
const STATUS_ORDER = ["Draft", "Review", "Last Call", "Living", "Final", "Stagnant", "Withdrawn"] as const;
const STATUS_LOOKUP = new Map(STATUS_ORDER.map((status) => [status.toLowerCase(), status]));

function normalizeStatusLabel(raw: string | null | undefined): string {
  const value = (raw || "").trim();
  if (!value) return "Unknown";
  const canonical = STATUS_LOOKUP.get(value.toLowerCase());
  if (canonical) return canonical;
  return value;
}
const CATEGORY_LINE_COLORS = CHART_SERIES;

function csvEscape(v: string | number | null | undefined) {
  const s = String(v ?? "");
  return `"${s.replaceAll('"', '""')}"`;
}

function monthLabel(yyyyMm: string) {
  const d = new Date(`${yyyyMm}-01T00:00:00.000Z`);
  return Number.isNaN(d.getTime())
    ? yyyyMm
    : d.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** Small icon button that copies a deep link to a section anchor on this page. */
function CopyLinkButton({ anchor, label }: { anchor: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    try {
      const base = `${window.location.origin}${window.location.pathname}`;
      navigator.clipboard.writeText(`${base}#${anchor}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy link to ${label ?? "section"}`}
      title={copied ? "Link copied" : "Copy link to this section"}
      className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
    </button>
  );
}

function actorAvatarImage(actor: string): string {
  const clean = actor.trim();
  if (/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(clean)) {
    return `https://github.com/${clean}.png`;
  }
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(clean)}&background=1e293b&color=f8fafc&size=48`;
}

function formatBucketLabel(bucket: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(bucket)) {
    const [y, m, d] = bucket.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  }
  return monthLabel(bucket);
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function latestChangeDescriptor(row: {
  statusTransition: { changedAt: string } | null;
  primaryPrMergedAt: string | null;
  latestChangedAt: string;
  changedTypes: string[];
}) {
  const candidates: Array<{ source: string; at: string }> = [];
  if (row.statusTransition?.changedAt) {
    candidates.push({ source: "Status transition", at: row.statusTransition.changedAt });
  }
  if (row.primaryPrMergedAt) {
    candidates.push({ source: "PR merged", at: row.primaryPrMergedAt });
  }
  if (row.changedTypes.includes("metadata-change")) {
    candidates.push({ source: "Metadata update", at: row.latestChangedAt });
  }

  const latest = candidates
    .filter((c) => !!c.at)
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())[0];

  if (!latest) {
    return { source: "Event", at: row.latestChangedAt };
  }
  return latest;
}

function availableMonthsDefaultStart(toMonth: string) {
  const end = new Date(`${toMonth}-01T00:00:00.000Z`);
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11, 1));
  return `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getPresetMonths(preset: "30d" | "90d" | "6m" | "1y" | "ytd", now: Date = new Date()): { from: string; to: string } {
  const currentY = now.getFullYear();
  const currentM = now.getMonth();
  const toStr = `${currentY}-${String(currentM + 1).padStart(2, "0")}`;

  if (preset === "ytd") {
    return { from: `${currentY}-01`, to: toStr };
  }

  let monthsBack = 1;
  if (preset === "30d") monthsBack = 1;
  else if (preset === "90d") monthsBack = 3;
  else if (preset === "6m") monthsBack = 6;
  else if (preset === "1y") monthsBack = 12;

  const startDate = new Date(Date.UTC(currentY, currentM - (monthsBack - 1), 1));
  const fromStr = `${startDate.getUTCFullYear()}-${String(startDate.getUTCMonth() + 1).padStart(2, "0")}`;
  return { from: fromStr, to: toStr };
}

export interface MonthlyDrilldownProps {
  initialMonth?: string;
  basePath?: string;
  initialDateMode?: "month" | "range";
}

export function MonthlyDrilldown({ initialMonth, basePath = "/insights", initialDateMode }: MonthlyDrilldownProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme !== "light";
  const chartInk = isDark ? "#f1f5f9" : "#1e293b";
  const chartInkMuted = isDark ? "#cbd5e1" : "#475569";
  const chartInkFaint = isDark ? "#94a3b8" : "#64748b";
  const chartBorder = isDark ? "#273035" : "#e2e8f0";

  const now = useMemo(() => new Date(), []);
  const defaultMonth = useMemo(() => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`, [now]);

  const repo = (searchParams.get("repo") || "all") as "all" | "eips" | "ercs" | "rips";
  const month = initialMonth || searchParams.get("month") || defaultMonth;

  const rangeParam = searchParams.get("range");
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const fromDateParam = searchParams.get("fromDate");
  const toDateParam = searchParams.get("toDate");

  const [dateMode, setDateMode] = useState<"month" | "range">(
    initialDateMode ?? (rangeParam || (fromParam && toParam && fromParam !== toParam) ? "range" : "month")
  );
  const [activePreset, setActivePreset] = useState<"30d" | "90d" | "6m" | "1y" | "ytd" | "custom">(
    (rangeParam as "30d" | "90d" | "6m" | "1y" | "ytd" | "custom") || (fromParam || fromDateParam ? "custom" : "90d")
  );

  const { effectiveFrom, effectiveTo } = useMemo(() => {
    if (dateMode === "month") {
      return { effectiveFrom: month, effectiveTo: month };
    }
    if (activePreset !== "custom") {
      const preset = getPresetMonths(activePreset, now);
      return { effectiveFrom: preset.from, effectiveTo: preset.to };
    }
    const f = (fromDateParam ? fromDateParam.slice(0, 7) : null) || fromParam || searchParams.get("fromMonth") || availableMonthsDefaultStart(defaultMonth);
    const t = (toDateParam ? toDateParam.slice(0, 7) : null) || toParam || searchParams.get("toMonth") || month;
    return { effectiveFrom: f, effectiveTo: t };
  }, [dateMode, activePreset, month, fromParam, toParam, fromDateParam, toDateParam, now, defaultMonth]);

  const effectiveFromDate = useMemo(() => {
    if (dateMode === "range" && activePreset === "custom" && fromDateParam) return fromDateParam;
    return `${effectiveFrom}-01`;
  }, [dateMode, activePreset, fromDateParam, effectiveFrom]);

  const effectiveToDate = useMemo(() => {
    if (dateMode === "range" && activePreset === "custom" && toDateParam) return toDateParam;
    const [y, m] = effectiveTo.split("-").map(Number);
    if (!y || !m) return `${effectiveTo}-28`;
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  }, [dateMode, activePreset, toDateParam, effectiveTo]);

  const historyFrom = searchParams.get("from") || effectiveFrom;
  const historyTo = searchParams.get("to") || effectiveTo;
  const page = Math.max(1, Number(searchParams.get("page") || "1"));
  const pageSize = 5;

  const [loading, setLoading] = useState(true);
  const [dataUpdatedAt, setDataUpdatedAt] = useState<Date>(new Date());
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);
  const [data, setData] = useState<Awaited<ReturnType<typeof client.insights.getMonthlyDrilldown>> | null>(null);
  const [summaryRows, setSummaryRows] = useState<Array<Awaited<ReturnType<typeof client.insights.getMonthlyDrilldown>>["rows"][number]>>([]);
  const [editors, setEditors] = useState<Array<{ editor: string; totalActions: number; prsTouched: number; eipsActions: number; ercsActions: number; ripsActions: number }>>([]);
  const [reviewers, setReviewers] = useState<Array<{ actor: string; totalActions: number; prsTouched: number; prsReviewed: number; prsCreated: number }>>([]);
  const [authors, setAuthors] = useState<Array<{ actor: string; totalActions: number; prsTouched: number; prsReviewed: number; prsCreated: number }>>([]);
  const [contributors, setContributors] = useState<Array<{ actor: string; totalActions: number; prsTouched: number; prsReviewed: number; prsCreated: number }>>([]);
  const [peopleRoleTab, setPeopleRoleTab] = useState<"editors" | "reviewers">("editors");
  const [draftFinalHistory, setDraftFinalHistory] = useState<Array<{ month: string; draft: number; final: number }>>([]);
  const [historyUpdatedAt, setHistoryUpdatedAt] = useState<string | null>(null);
  const [draftFinalCategory, setDraftFinalCategory] = useState<string>("ALL");
  const [statusTrendStatus, setStatusTrendStatus] = useState<string>("ALL");
  const [statusCategoryTrend, setStatusCategoryTrend] = useState<Array<{ month: string; status: string; category: string; count: number }>>([]);
  const [changeMixTrend, setChangeMixTrend] = useState<Array<{ month: string; status: number; content: number; metadata: number }>>([]);
  const [editorChartMode, setEditorChartMode] = useState<"action" | "repo">("action");
  const [statusCategoryUpdatedAt, setStatusCategoryUpdatedAt] = useState<string | null>(null);
  const [columnSearch, setColumnSearch] = useState<Record<string, string>>({});
  const [tableStatusFilter, setTableStatusFilter] = useState<string | null>(null);
  const [tableRepoFilter, setTableRepoFilter] = useState<"eips" | "ercs" | "rips" | null>(null);
  // Defaults tuned for the newsletter: status changes, most recent first.
  const [changeFilter, setChangeFilter] = useState<"all" | "status-change" | "content-change" | "metadata-change">("status-change");
  const [sortFilter, setSortFilter] = useState<"updated_desc" | "status_first" | "prs_desc" | "impact_desc">("updated_desc");
  const [globalSearch, setGlobalSearch] = useState("");
  const [rangeDays, setRangeDays] = useState<number | null>(null); // null = all time
  const tableSectionRef = useRef<HTMLDivElement>(null);

  // "Month in review" — activity beyond EIP status changes for the selected
  // month: PRs, Issues, and the protocol calls + decisions that landed that
  // month. Fetched separately (keyed on month+repo) so it stays independent of
  // the heavier drilldown/table query above.
  const [prKpis, setPrKpis] = useState<Awaited<ReturnType<typeof client.analytics.getPRMonthHeroKPIs>> | null>(null);
  const [issueKpis, setIssueKpis] = useState<Awaited<ReturnType<typeof client.analytics.getIssueMonthlySummary>> | null>(null);
  const [monthCalls, setMonthCalls] = useState<Array<Awaited<ReturnType<typeof client.calls.listRecentCalls>>[number]>>([]);
  const [monthDecisions, setMonthDecisions] = useState<Array<Awaited<ReturnType<typeof client.calls.listRecentDecisions>>[number]>>([]);
  const [upcomingCalls, setUpcomingCalls] = useState<Awaited<ReturnType<typeof client.dashboard.getWeeklyRecap>>["upcomingCalls"]>([]);
  const [editorActions, setEditorActions] = useState<Array<{ actor: string; totalActions: number; prsTouched: number; prsReviewed: number; prsMerged: number; prsCreated: number; comments: number }>>([]);
  const [prMonthlyActivity, setPrMonthlyActivity] = useState<Array<{ month: string; created: number; merged: number; closed: number; openAtMonthEnd: number }>>([]);

  useEffect(() => {
    client.insights.getAvailableMonths().then(setAvailableMonths).catch(console.error);
  }, []);

  const isSingleMonth = effectiveFrom === effectiveTo;
  const chartGranularity: "day" | "month" = isSingleMonth ? "day" : "month";
  const chartFromMonth = isSingleMonth ? effectiveFrom : historyFrom;
  const chartToMonth = isSingleMonth ? effectiveTo : historyTo;

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      try {
        const [drilldown, summaryDrilldown, editorRows, draftFinalHistoryRes, statusCategoryTrendRes, changeMixTrendRes] = await Promise.all([
          client.insights.getMonthlyDrilldown({
            repo: tableRepoFilter ?? repo,
            fromMonth: effectiveFrom,
            toMonth: effectiveTo,
            status: tableStatusFilter ? [tableStatusFilter] : [],
            change: changeFilter === "all" ? [] : [changeFilter],
            type: [],
            q: globalSearch.trim(),
            sort: sortFilter,
            page,
            pageSize,
          }),
          client.insights.getMonthlyDrilldown({
            repo,
            fromMonth: effectiveFrom,
            toMonth: effectiveTo,
            status: [],
            change: [],
            type: [],
            q: "",
            sort: "updated_desc",
            page: 1,
            pageSize: 2000,
          }),
          client.analytics.getMonthlyEditorLeaderboard({
            fromMonth: effectiveFrom,
            toMonth: effectiveTo,
            repo: repo === "all" ? undefined : repo,
            limit: 20,
          }),
          client.insights.getDraftVsFinalHistory({
            repo: repo === "all" ? undefined : repo,
            category: draftFinalCategory === "ALL" ? undefined : draftFinalCategory,
            fromMonth: chartFromMonth,
            toMonth: chartToMonth,
            granularity: chartGranularity,
          }),
          client.insights.getStatusCategoryTrend({
            repo: repo === "all" ? undefined : repo,
            status: statusTrendStatus,
            fromMonth: chartFromMonth,
            toMonth: chartToMonth,
            granularity: chartGranularity,
          }),
          client.insights.getMonthlyChangeMixTrend({
            repo: repo === "all" ? undefined : repo,
            fromMonth: chartFromMonth,
            toMonth: chartToMonth,
            granularity: chartGranularity,
          }),
        ]);

        setData(drilldown);
        setSummaryRows(summaryDrilldown.rows);
        setEditors(editorRows.items
          .filter((row) => row.actor.toLowerCase() !== 'abcoathup' && row.actor.toLowerCase() !== 'eip-review-bot')
          .map((row) => ({
          editor: row.actor,
          totalActions: row.totalActions,
          prsTouched: row.prsTouched,
          eipsActions: row.eipsActions ?? 0,
          ercsActions: row.ercsActions ?? 0,
          ripsActions: row.ripsActions ?? 0,
        })));
        setDraftFinalHistory(draftFinalHistoryRes.rows);
        setHistoryUpdatedAt(draftFinalHistoryRes.updatedAt);
        setStatusCategoryTrend(statusCategoryTrendRes.rows);
        setStatusCategoryUpdatedAt(statusCategoryTrendRes.updatedAt);
        setChangeMixTrend(changeMixTrendRes.rows);
        setDataUpdatedAt(draftFinalHistoryRes.updatedAt ? new Date(draftFinalHistoryRes.updatedAt) : new Date());
      } catch (err) {
        console.error("Monthly insight load failed", err);
      } finally {
        setLoading(false);
      }
    };
    run();
  }, [repo, month, effectiveFrom, effectiveTo, page, pageSize, tableStatusFilter, tableRepoFilter, changeFilter, sortFilter, globalSearch, chartFromMonth, chartToMonth, chartGranularity, statusTrendStatus, draftFinalCategory]);

  // Deep-link support: once content is loaded, scroll to the #section in the URL.
  useEffect(() => {
    if (loading) return;
    const id = window.location.hash.slice(1);
    if (!id) return;
    const el = document.getElementById(id);
    if (el) window.requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [loading]);

  // Month-in-review: PRs, Issues, Calls & Decisions for the selected month or date range.
  useEffect(() => {
    let cancelled = false;
    const [yearStr, monthStr] = effectiveTo.split("-");
    const year = Number(yearStr);
    const monthNum = Number(monthStr);
    if (!year || !monthNum) return;
    const repoArg = repo === "all" ? undefined : repo;

    const minDate = effectiveFromDate;
    const maxDate = effectiveToDate;

    const [toY, toM] = effectiveTo.split("-").map(Number);
    const prFromDate = isSingleMonth
      ? new Date(Date.UTC(toY, toM - 12, 1)).toISOString().slice(0, 7)
      : effectiveFrom;

    Promise.all([
      client.analytics.getPRMonthHeroKPIs({ year, month: monthNum, repo: repoArg }).catch(() => null),
      client.analytics.getIssueMonthlySummary({ year, month: monthNum, repo: repoArg }).catch(() => null),
      client.calls.listRecentCalls({ limit: 300 }).catch(() => []),
      client.calls.listRecentDecisions({ limit: 300 }).catch(() => []),
      client.explore.getLeaderboard({ role: "EDITOR", repo, from: minDate, to: maxDate, sortBy: "actions", sortDir: "desc", limit: 12 }).catch(() => ({ items: [] })),
      client.explore.getLeaderboard({ role: "REVIEWER", repo, from: minDate, to: maxDate, sortBy: "actions", sortDir: "desc", limit: 10 }).catch(() => ({ items: [] })),
      client.explore.getLeaderboard({ role: "ALL", repo, from: minDate, to: maxDate, sortBy: "created", sortDir: "desc", limit: 10 }).catch(() => ({ items: [] })),
      client.explore.getLeaderboard({ role: "CONTRIBUTOR", repo, from: minDate, to: maxDate, sortBy: "actions", sortDir: "desc", limit: 10 }).catch(() => ({ items: [] })),
      client.analytics.getPRMonthlyActivity({ repo: repoArg, from: prFromDate, to: effectiveTo }).catch(() => []),
      client.dashboard.getWeeklyRecap({ days: 7 }).catch(() => null),
    ]).then(([pr, issue, calls, decisions, edActRes, revRes, authRes, contribRes, prActRes, weeklyRes]) => {
      if (cancelled) return;
      setPrKpis(pr);
      setIssueKpis(issue);
      setMonthCalls((calls as typeof monthCalls).filter((c) => c.occurred_on >= minDate && c.occurred_on <= maxDate));
      setMonthDecisions((decisions as typeof monthDecisions).filter((d) => d.occurred_on >= minDate && d.occurred_on <= maxDate));
      setUpcomingCalls(weeklyRes?.upcomingCalls ?? []);
      setEditorActions((edActRes?.items ?? []).map((r) => ({ actor: r.actor, totalActions: r.totalActions, prsTouched: r.prsTouched, prsReviewed: r.prsReviewed, prsMerged: r.prsMerged, prsCreated: r.prsCreated, comments: r.comments })));
      setReviewers((revRes?.items ?? []).map((r) => ({ actor: r.actor, totalActions: r.totalActions, prsTouched: r.prsTouched, prsReviewed: r.prsReviewed, prsCreated: r.prsCreated })));
      setAuthors((authRes?.items ?? []).filter((r) => r.prsCreated > 0).map((r) => ({ actor: r.actor, totalActions: r.totalActions, prsTouched: r.prsTouched, prsReviewed: r.prsReviewed, prsCreated: r.prsCreated })));
      setContributors((contribRes?.items ?? []).map((r) => ({ actor: r.actor, totalActions: r.totalActions, prsTouched: r.prsTouched, prsReviewed: r.prsReviewed, prsCreated: r.prsCreated })));
      setPrMonthlyActivity((prActRes as Array<{ month: string; created: number; merged: number; closed: number; openAtMonthEnd: number }>) ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [repo, month, effectiveFrom, effectiveTo, effectiveFromDate, effectiveToDate, isSingleMonth]);

  useEffect(() => {
    setTableStatusFilter(null);
    setTableRepoFilter(null);
    setColumnSearch({});
    setRangeDays(null);
  }, [repo, month]);

  const setParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([k, v]) => {
      if (!v || v === "all") next.delete(k);
      else next.set(k, v);
    });
    if (!updates.page) next.set("page", "1");

    // If month is updated, we might need to redirect to the new path if we're in [year]/[month]
    if (updates.month) {
      const [y, m] = updates.month.split("-");
      router.push(`/insights/${y}/${parseInt(m, 10)}?${next.toString()}`);
    } else {
      router.replace(`${basePath}?${next.toString()}`);
    }
  };

  const summary = data?.summary;
  const rows = useMemo(() => data?.rows || [], [data?.rows]);
  const meta = data?.meta;
  const filteredRows = useMemo(() => {
    const active = Object.entries(columnSearch).filter(([, v]) => v.trim().length > 0);
    if (!active.length) return rows;
    return rows.filter((r) =>
      active.every(([k, v]) => {
        const q = v.trim().toLowerCase();
        switch (k) {
          case "proposal":
            return `${r.proposalKind}-${r.number} ${r.title || ""} ${r.repo}`.toLowerCase().includes(q);
          case "currentStatus":
            return (r.currentStatus || "").toLowerCase().includes(q);
          case "statusChange":
            return `${r.statusTransition?.from || ""} ${r.statusTransition?.to || ""} ${r.statusTransition?.changedAt || ""}`.toLowerCase().includes(q);
          case "changeEvidence":
            return `${r.changeSummary || ""} ${r.changedTypes.join(" ")}`.toLowerCase().includes(q);
          case "prLinkage":
            return `${r.primaryPrNumber || ""} ${r.allPrNumbers.join(" ")}`.toLowerCase().includes(q);
          case "author":
            return (r.author || "").toLowerCase().includes(q);
          case "metrics":
            return `${r.linkedPrCount} ${r.commits} ${r.filesChanged} ${r.discussionVolume}`.toLowerCase().includes(q);
          case "upgrade":
            return (r.upgradeTags || []).join(" ").toLowerCase().includes(q);
          case "latestChange":
            return `${r.latestChangedAt || ""} ${r.statusTransition?.changedAt || ""}`.toLowerCase().includes(q);
          default:
            return true;
        }
      })
    );
  }, [rows, columnSearch]);

  // Rolling "last N days" window for the newsletter — anchored to the most recent change in view,
  // so it works whether you're looking at the current month or a past one.
  const rangeFilteredRows = useMemo(() => {
    if (rangeDays == null) return filteredRows;
    const rowTime = (r: { statusTransition: { changedAt: string } | null; latestChangedAt: string }) => {
      const at = r.statusTransition?.changedAt || r.latestChangedAt;
      const t = at ? new Date(at).getTime() : NaN;
      return Number.isNaN(t) ? null : t;
    };
    let ref = 0;
    for (const r of filteredRows) {
      const t = rowTime(r);
      if (t != null && t > ref) ref = t;
    }
    if (!ref) ref = Date.now();
    const cutoff = ref - rangeDays * 86_400_000;
    return filteredRows.filter((r) => {
      const t = rowTime(r);
      return t != null && t >= cutoff;
    });
  }, [filteredRows, rangeDays]);

  const statusRepoMatrix = useMemo(() => {
    const initRow = () => ({ eips: 0, ercs: 0, rips: 0 });
    const matrix: Record<string, { eips: number; ercs: number; rips: number }> = {};
    STATUS_ORDER.forEach((s) => { matrix[s] = initRow(); });

    for (const row of summaryRows) {
      if (!row.changedTypes.includes("status-change") || !row.statusTransition?.to) continue;
      const status = normalizeStatusLabel(row.statusTransition.to);
      if (!matrix[status]) matrix[status] = initRow();
      const bucket = row.proposalKind === "ERC" || row.repo === "ercs"
        ? "ercs"
        : row.proposalKind === "RIP" || row.repo === "rips"
          ? "rips"
          : "eips";
      matrix[status][bucket] += 1;
    }

    return matrix;
  }, [summaryRows]);

  const visibleStatusOrder = useMemo(() => {
    const seen = new Set<string>(STATUS_ORDER);
    const dynamic = Object.keys(statusRepoMatrix)
      .filter((status) => !seen.has(status))
      .sort((a, b) => a.localeCompare(b));
    return [...STATUS_ORDER, ...dynamic];
  }, [statusRepoMatrix]);

  const editorBarOption = useMemo(() => {
    const top = [...editors].slice(0, 10).reverse();
    return {
      tooltip: chartTooltip({
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params: Array<{ seriesName: string; value: number; color: string; dataIndex: number }>) => {
          if (!params?.length) return "";
          const idx = params[0]?.dataIndex ?? 0;
          const row = top[idx];
          const eips = row?.eipsActions ?? 0;
          const ercs = row?.ercsActions ?? 0;
          const rips = row?.ripsActions ?? 0;
          const total = row?.totalActions ?? (eips + ercs + rips);

          const lines = [
            `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">` +
              `<img src="${actorAvatarImage(row?.editor ?? "")}" alt="" style="width:20px;height:20px;border-radius:9999px;object-fit:cover;border:1px solid ${CHART_TOOLTIP_BORDER}" />` +
              `<span style="font-weight:600;color:${CHART_TOOLTIP_FG}">@${row?.editor ?? ""}</span>` +
            `</div>`,
            ...params.map((p) => `<span style="display:inline-block;margin-right:8px;color:${p.color}">●</span>${p.seriesName}: <b>${Number(p.value || 0)}</b>`),
            `<div style="margin-top:6px;padding-top:6px;border-top:1px solid ${CHART_TOOLTIP_BORDER}">Total: <b>${total}</b></div>`,
          ];
          return lines.join("<br/>");
        },
      }),
      grid: { left: 150, right: 22, top: 10, bottom: 24 },
      xAxis: {
        type: "value",
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: top.map((e) => e.editor),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: chartBorder } },
        axisLabel: {
          color: chartInk,
          fontSize: 11,
          margin: 10,
          // Avatar (rich image) + username. Needs the canvas renderer.
          formatter: (value: string) => {
            const idx = top.findIndex((e) => e.editor === value);
            return `{a${idx}|}  ${value}`;
          },
          rich: Object.fromEntries(
            top.map((e, i) => [
              `a${i}`,
              {
                height: 18,
                width: 18,
                borderRadius: 9,
                backgroundColor: { image: actorAvatarImage(e.editor) },
              },
            ])
          ),
        },
      },
      series: [
        {
          name: "EIPs",
          type: "bar",
          stack: "repos",
          data: top.map((e) => e.eipsActions),
          barWidth: 14,
          itemStyle: { color: "#22c55e", borderRadius: [0, 0, 0, 0] },
        },
        {
          name: "ERCs",
          type: "bar",
          stack: "repos",
          data: top.map((e) => e.ercsActions),
          barWidth: 14,
          itemStyle: { color: "#60a5fa", borderRadius: [0, 0, 0, 0] },
        },
        {
          name: "RIPs",
          type: "bar",
          stack: "repos",
          data: top.map((e) => e.ripsActions),
          barWidth: 14,
          itemStyle: { color: "#f59e0b", borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: "right",
            color: chartInkMuted,
            fontSize: 10,
            formatter: (params: { dataIndex: number }) => {
              const total = top[params.dataIndex]?.totalActions ?? 0;
              return total > 0 ? String(total) : "";
            },
          },
        },
      ],
    };
  }, [editors, chartInk, chartInkMuted, chartInkFaint, chartBorder]);

  const editorActionBarOption = useMemo(() => {
    const top = [...editorActions].slice(0, 10).reverse();
    return {
      tooltip: chartTooltip({
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params: Array<{ seriesName: string; value: number; color: string; dataIndex: number }>) => {
          const idx = params[0]?.dataIndex ?? 0;
          const row = top[idx];
          const total = row?.totalActions ?? 0;
          const lines = [
            `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">` +
              `<img src="${actorAvatarImage(row?.actor ?? "")}" alt="" style="width:20px;height:20px;border-radius:9999px;object-fit:cover;border:1px solid ${CHART_TOOLTIP_BORDER}" />` +
              `<span style="font-weight:600;color:${CHART_TOOLTIP_FG}">@${row?.actor ?? ""}</span>` +
            `</div>`,
            ...params.map((p) => `<span style="display:inline-block;margin-right:8px;color:${p.color}">●</span>${p.seriesName}: <b>${Number(p.value || 0)}</b>`),
            `<div style="margin-top:6px;padding-top:6px;border-top:1px solid ${CHART_TOOLTIP_BORDER}">Total actions: <b>${total}</b></div>`,
          ];
          return lines.join("<br/>");
        },
      }),
      legend: {
        top: 0,
        right: 0,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: chartInkMuted, fontSize: 11 },
      },
      grid: { left: 150, right: 26, top: 32, bottom: 24 },
      xAxis: {
        type: "value",
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: top.map((e) => e.actor),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: chartBorder } },
        axisLabel: {
          color: chartInk,
          fontSize: 11,
          margin: 10,
          formatter: (value: string) => {
            const idx = top.findIndex((e) => e.actor === value);
            return `{a${idx}|}  ${value}`;
          },
          rich: Object.fromEntries(
            top.map((e, i) => [
              `a${i}`,
              {
                height: 18,
                width: 18,
                borderRadius: 9,
                backgroundColor: { image: actorAvatarImage(e.actor) },
              },
            ])
          ),
        },
      },
      series: [
        {
          name: "Reviews",
          type: "bar",
          stack: "actions",
          data: top.map((e) => e.prsReviewed),
          barWidth: 14,
          itemStyle: { color: "#10b981" },
        },
        {
          name: "Merged",
          type: "bar",
          stack: "actions",
          data: top.map((e) => e.prsMerged),
          barWidth: 14,
          itemStyle: { color: "#0ea5e9" },
        },
        {
          name: "Comments",
          type: "bar",
          stack: "actions",
          data: top.map((e) => e.comments),
          barWidth: 14,
          itemStyle: { color: "#f59e0b" },
        },
        {
          name: "PRs Opened",
          type: "bar",
          stack: "actions",
          data: top.map((e) => e.prsCreated),
          barWidth: 14,
          itemStyle: { color: "#8b5cf6" },
        },
        {
          name: "Other",
          type: "bar",
          stack: "actions",
          data: top.map((e) => Math.max(0, e.totalActions - e.prsReviewed - e.prsMerged - e.comments - e.prsCreated)),
          barWidth: 14,
          itemStyle: { color: "#64748b", borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: "right",
            color: chartInkMuted,
            fontSize: 10,
            formatter: (params: { dataIndex: number }) => {
              const total = top[params.dataIndex]?.totalActions ?? 0;
              return total > 0 ? String(total) : "";
            },
          },
        },
      ],
    };
  }, [editorActions, chartInk, chartInkMuted, chartInkFaint, chartBorder]);

  const reviewerBarOption = useMemo(() => {
    const top = [...reviewers].slice(0, 10).reverse();
    return {
      tooltip: chartTooltip({
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params: Array<{ seriesName: string; value: number; color: string; dataIndex: number }>) => {
          const idx = params[0]?.dataIndex ?? 0;
          const row = top[idx];
          const total = row?.totalActions ?? 0;
          const lines = [
            `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">` +
              `<img src="${actorAvatarImage(row?.actor ?? "")}" alt="" style="width:20px;height:20px;border-radius:9999px;object-fit:cover;border:1px solid ${CHART_TOOLTIP_BORDER}" />` +
              `<span style="font-weight:600;color:${CHART_TOOLTIP_FG}">@${row?.actor ?? ""}</span>` +
            `</div>`,
            ...params.map((p) => `<span style="display:inline-block;margin-right:8px;color:${p.color}">●</span>${p.seriesName}: <b>${Number(p.value || 0)}</b>`),
            `<div style="margin-top:6px;padding-top:6px;border-top:1px solid ${CHART_TOOLTIP_BORDER}">Total actions: <b>${total}</b></div>`,
          ];
          return lines.join("<br/>");
        },
      }),
      grid: { left: 150, right: 22, top: 10, bottom: 24 },
      xAxis: {
        type: "value",
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: top.map((r) => r.actor),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: chartBorder } },
        axisLabel: {
          color: chartInk,
          fontSize: 11,
          margin: 10,
          formatter: (value: string) => {
            const idx = top.findIndex((r) => r.actor === value);
            return `{a${idx}|}  ${value}`;
          },
          rich: Object.fromEntries(
            top.map((r, i) => [
              `a${i}`,
              {
                height: 18,
                width: 18,
                borderRadius: 9,
                backgroundColor: { image: actorAvatarImage(r.actor) },
              },
            ])
          ),
        },
      },
      series: [
        {
          name: "Reviews",
          type: "bar",
          stack: "actions",
          data: top.map((r) => r.prsReviewed),
          barWidth: 14,
          itemStyle: { color: "#10b981", borderRadius: [0, 0, 0, 0] },
        },
        {
          name: "Other Actions",
          type: "bar",
          stack: "actions",
          data: top.map((r) => Math.max(0, r.totalActions - r.prsReviewed)),
          barWidth: 14,
          itemStyle: { color: "#60a5fa", borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: "right",
            color: chartInkMuted,
            fontSize: 10,
            formatter: (params: { dataIndex: number }) => {
              const total = top[params.dataIndex]?.totalActions ?? 0;
              return total > 0 ? String(total) : "";
            },
          },
        },
      ],
    };
  }, [reviewers, chartInk, chartInkMuted, chartInkFaint, chartBorder]);

  const contributorBarOption = useMemo(() => {
    const top = [...contributors].slice(0, 10).reverse();
    return {
      tooltip: chartTooltip({
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params: Array<{ seriesName: string; value: number; color: string; dataIndex: number }>) => {
          const idx = params[0]?.dataIndex ?? 0;
          const row = top[idx];
          const total = row?.totalActions ?? 0;
          const lines = [
            `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">` +
              `<img src="${actorAvatarImage(row?.actor ?? "")}" alt="" style="width:20px;height:20px;border-radius:9999px;object-fit:cover;border:1px solid ${CHART_TOOLTIP_BORDER}" />` +
              `<span style="font-weight:600;color:${CHART_TOOLTIP_FG}">@${row?.actor ?? ""}</span>` +
            `</div>`,
            ...params.map((p) => `<span style="display:inline-block;margin-right:8px;color:${p.color}">●</span>${p.seriesName}: <b>${Number(p.value || 0)}</b>`),
            `<div style="margin-top:6px;padding-top:6px;border-top:1px solid ${CHART_TOOLTIP_BORDER}">Total actions: <b>${total}</b></div>`,
          ];
          return lines.join("<br/>");
        },
      }),
      grid: { left: 150, right: 22, top: 10, bottom: 24 },
      xAxis: {
        type: "value",
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: top.map((c) => c.actor),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: chartBorder } },
        axisLabel: {
          color: chartInk,
          fontSize: 11,
          margin: 10,
          formatter: (value: string) => {
            const idx = top.findIndex((c) => c.actor === value);
            return `{a${idx}|}  ${value}`;
          },
          rich: Object.fromEntries(
            top.map((c, i) => [
              `a${i}`,
              {
                height: 18,
                width: 18,
                borderRadius: 9,
                backgroundColor: { image: actorAvatarImage(c.actor) },
              },
            ])
          ),
        },
      },
      series: [
        {
          name: "PRs Opened",
          type: "bar",
          stack: "actions",
          data: top.map((c) => c.prsCreated),
          barWidth: 14,
          itemStyle: { color: "#22c55e", borderRadius: [0, 0, 0, 0] },
        },
        {
          name: "Reviews",
          type: "bar",
          stack: "actions",
          data: top.map((c) => c.prsReviewed),
          barWidth: 14,
          itemStyle: { color: "#60a5fa", borderRadius: [0, 0, 0, 0] },
        },
        {
          name: "Other Actions",
          type: "bar",
          stack: "actions",
          data: top.map((c) => Math.max(0, c.totalActions - c.prsCreated - c.prsReviewed)),
          barWidth: 14,
          itemStyle: { color: "#f59e0b", borderRadius: [0, 6, 6, 0] },
          label: {
            show: true,
            position: "right",
            color: chartInkMuted,
            fontSize: 10,
            formatter: (params: { dataIndex: number }) => {
              const total = top[params.dataIndex]?.totalActions ?? 0;
              return total > 0 ? String(total) : "";
            },
          },
        },
      ],
    };
  }, [contributors, chartInk, chartInkMuted, chartInkFaint, chartBorder]);

  const prActivityOption = useMemo(() => {
    const months = prMonthlyActivity.map((m) => monthLabel(m.month));
    return {
      backgroundColor: "transparent",
      tooltip: chartTooltip({ trigger: "axis", axisPointer: { type: "shadow" } }),
      legend: {
        top: 0,
        left: 0,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: chartInkMuted, fontSize: 11 },
      },
      grid: { top: 40, left: 40, right: 20, bottom: 28 },
      xAxis: {
        type: "category",
        data: months,
        axisLabel: { color: chartInkFaint, fontSize: 11, rotate: months.length > 10 ? 35 : 0 },
        axisLine: { lineStyle: { color: chartBorder } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      series: [
        { name: "Created", type: "bar", barMaxWidth: 14, data: prMonthlyActivity.map((m) => m.created), itemStyle: { color: "#0ea5e9", borderRadius: [3, 3, 0, 0] } },
        { name: "Merged", type: "bar", barMaxWidth: 14, data: prMonthlyActivity.map((m) => m.merged), itemStyle: { color: "#10b981", borderRadius: [3, 3, 0, 0] } },
        { name: "Closed", type: "bar", barMaxWidth: 14, data: prMonthlyActivity.map((m) => m.closed), itemStyle: { color: "#f59e0b", borderRadius: [3, 3, 0, 0] } },
        { name: "Open EOM", type: "line", smooth: true, showSymbol: false, symbolSize: 6, data: prMonthlyActivity.map((m) => m.openAtMonthEnd), lineStyle: { width: 2, color: "#8b5cf6" }, itemStyle: { color: "#8b5cf6" } },
      ],
    };
  }, [prMonthlyActivity, chartInkMuted, chartInkFaint, chartBorder]);

  const draftVsFinalOption = useMemo(() => {
    const months = draftFinalHistory.map((row) => formatBucketLabel(row.month));
    return {
      backgroundColor: "transparent",
      tooltip: chartTooltip({ trigger: "axis" }),
      legend: {
        top: 0,
        right: 0,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: chartInkMuted, fontSize: 11 },
      },
      grid: { left: 40, right: 18, top: 40, bottom: 28 },
      xAxis: {
        type: "category",
        data: months,
        boundaryGap: false,
        axisLabel: { color: chartInkFaint, fontSize: 11, rotate: months.length > 10 ? 35 : 0 },
        axisLine: { lineStyle: { color: chartBorder } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      series: [
        {
          name: "Draft",
          type: "line",
          smooth: true,
          showSymbol: false,
          symbolSize: 6,
          data: draftFinalHistory.map((row) => row.draft),
          lineStyle: { width: 2, color: isDark ? "#94a3b8" : "#475569" },
          itemStyle: { color: isDark ? "#94a3b8" : "#475569" },
        },
        {
          name: "Final",
          type: "line",
          smooth: true,
          showSymbol: false,
          symbolSize: 6,
          data: draftFinalHistory.map((row) => row.final),
          lineStyle: { width: 2.25, color: isDark ? "#34d399" : "#15803d" },
          itemStyle: { color: isDark ? "#34d399" : "#15803d" },
        },
      ],
    };
  }, [draftFinalHistory, isDark, chartInkMuted, chartInkFaint, chartBorder]);

  const changeMixOption = useMemo(() => {
    const months = changeMixTrend.map((row) => formatBucketLabel(row.month));
    const mk = (name: string, key: "status" | "content" | "metadata", color: string, isTop?: boolean) => ({
      name,
      type: "bar" as const,
      stack: "changes",
      barMaxWidth: 16,
      data: changeMixTrend.map((row) => row[key]),
      itemStyle: {
        color,
        borderRadius: isTop ? [3, 3, 0, 0] : [0, 0, 0, 0],
      },
    });
    return {
      backgroundColor: "transparent",
      tooltip: chartTooltip({ trigger: "axis", axisPointer: { type: "shadow" } }),
      legend: {
        top: 0,
        left: 0,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: chartInkMuted, fontSize: 11 },
      },
      grid: { left: 40, right: 18, top: 40, bottom: 28 },
      xAxis: {
        type: "category",
        data: months,
        axisLabel: { color: chartInkFaint, fontSize: 11, rotate: months.length > 10 ? 35 : 0 },
        axisLine: { lineStyle: { color: chartBorder } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      series: [
        mk("Status Changes", "status", "#d97706"),
        mk("Content Changes", "content", "#10b981"),
        mk("Metadata Changes", "metadata", "#0ea5e9", true),
      ],
    };
  }, [changeMixTrend, chartInkMuted, chartInkFaint, chartBorder]);

  const statusCategoryOption = useMemo(() => {
    const months = Array.from(new Set(statusCategoryTrend.map((row) => row.month))).sort();
    const categories = Array.from(new Set(statusCategoryTrend.map((row) => row.category)));
    const monthLabels = months.map((m) => formatBucketLabel(m));

    if (statusTrendStatus === "ALL") {
      const statusesInData = STATUS_ORDER.filter((st) =>
        statusCategoryTrend.some((row) => row.status === st && row.count > 0)
      );
      const monthIdx = new Map(months.map((m, i) => [m, i]));
      const catIdx = new Map(categories.map((c, i) => [c, i]));

      const series = statusesInData.map((st, sIdx) => {
        const points = statusCategoryTrend
          .filter((row) => row.status === st && row.count > 0)
          .map((row) => [
            monthIdx.get(row.month) ?? 0,
            catIdx.get(row.category) ?? 0,
            row.count,
            row.month,
            row.category,
          ]);
        return {
          name: st,
          type: "scatter",
          symbolSize: (val: number[]) => Math.min(34, Math.max(10, 8 + Math.sqrt(val[2] ?? 1) * 6)),
          // Slight horizontal jitter per status so multiple statuses on same (date, category) don't overlap
          data: points.map((p) => [
            Number(p[0]) + ((sIdx - (statusesInData.length - 1) / 2) * 0.12),
            p[1],
            p[2],
            p[3],
            p[4],
          ]),
          itemStyle: {
            color: STATUS_COLORS[st] || "#64748b",
            opacity: 0.9,
            borderColor: isDark ? "#0f172a" : "#ffffff",
            borderWidth: 1.5,
          },
        };
      });

      return {
        backgroundColor: "transparent",
        tooltip: chartTooltip({
          trigger: "item",
          formatter: (param: { seriesName: string; color: string; value: [number, number, number, string, string] }) => {
            const [, , count, rawMonth, category] = param.value;
            return [
              `<div style="font-weight:600;color:${CHART_TOOLTIP_FG};margin-bottom:4px">${formatBucketLabel(rawMonth)} · ${category}</div>`,
              `<span style="display:inline-block;margin-right:6px;color:${param.color}">●</span>${param.seriesName}: <b>${count}</b>`,
            ].join("<br/>");
          },
        }),
        legend: {
          top: 0,
          left: 0,
          icon: "circle",
          itemWidth: 10,
          itemHeight: 10,
          textStyle: { color: chartInkMuted, fontSize: 11 },
        },
        grid: { left: 105, right: 24, top: 48, bottom: 32 },
        xAxis: {
          type: "category",
          data: monthLabels,
          axisLabel: { color: chartInkFaint, fontSize: 11, rotate: monthLabels.length > 10 ? 35 : 0 },
          axisLine: { lineStyle: { color: chartBorder } },
          splitLine: { show: true, lineStyle: { color: chartBorder, type: "dashed" } },
        },
        yAxis: {
          type: "category",
          data: categories,
          axisLabel: { color: chartInk, fontSize: 11 },
          axisLine: { lineStyle: { color: chartBorder } },
          splitLine: { show: true, lineStyle: { color: chartBorder, type: "dashed" } },
        },
        series,
      };
    }

    const series = categories.map((category, index) => ({
      name: category,
      type: "line",
      smooth: true,
      showSymbol: false,
      symbolSize: 6,
      data: months.map((monthKey) => (
        statusCategoryTrend.find((row) => row.month === monthKey && row.category === category)?.count ?? 0
      )),
      lineStyle: { width: 2, color: CATEGORY_LINE_COLORS[index % CATEGORY_LINE_COLORS.length] },
      itemStyle: { color: CATEGORY_LINE_COLORS[index % CATEGORY_LINE_COLORS.length] },
    }));

    return {
      backgroundColor: "transparent",
      tooltip: chartTooltip({ trigger: "axis" }),
      legend: {
        top: 0,
        left: 0,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: chartInkMuted, fontSize: 11 },
      },
      grid: { left: 40, right: 18, top: 58, bottom: 28 },
      xAxis: {
        type: "category",
        data: monthLabels,
        boundaryGap: false,
        axisLabel: { color: chartInkFaint, fontSize: 11, rotate: monthLabels.length > 10 ? 35 : 0 },
        axisLine: { lineStyle: { color: chartBorder } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      series,
    };
  }, [statusCategoryTrend, statusTrendStatus, isDark, chartInk, chartInkMuted, chartInkFaint, chartBorder]);

  const exportDraftFinalCsv = () => {
    const header = ["month", "draft", "final"].join(",");
    const rows = draftFinalHistory.map((row) =>
      [row.month, row.draft, row.final].map(csvEscape).join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `draft-vs-final-history-${repo}-${historyFrom}-to-${historyTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportStatusCategoryCsv = () => {
    const header = ["date", "status", "category", "count"].join(",");
    const rows = statusCategoryTrend.map((row) =>
      [row.month, row.status || statusTrendStatus, row.category, row.count].map(csvEscape).join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `status-category-trend-${statusTrendStatus.toLowerCase().replace(/\s+/g, "-")}-${repo}-${historyFrom}-to-${historyTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const displayPeriodLabel = isSingleMonth
    ? monthLabel(effectiveFrom)
    : `${monthLabel(effectiveFrom)} – ${monthLabel(effectiveTo)}`;

  const exportCsv = async () => {
    try {
      const full = await client.insights.getMonthlyDrilldown({
        repo,
        fromMonth: effectiveFrom,
        toMonth: effectiveTo,
        status: [],
        change: [],
        type: [],
        q: "",
        sort: "impact_desc",
        page: 1,
        pageSize: 2000,
      });

      const lines: string[] = [];

      // 1. Period in Review KPIs
      lines.push("SECTION,Period in Review");
      lines.push("metric,value,period");
      lines.push(["PRs Merged", prKpis?.mergedPRs ?? 0, displayPeriodLabel].map(csvEscape).join(","));
      lines.push(["PRs Opened", prKpis?.newPRs ?? 0, displayPeriodLabel].map(csvEscape).join(","));
      lines.push(["PRs Closed", prKpis?.closedUnmerged ?? 0, displayPeriodLabel].map(csvEscape).join(","));
      lines.push(["Issues Opened", issueKpis?.newIssues ?? 0, displayPeriodLabel].map(csvEscape).join(","));
      lines.push(["Protocol Calls", monthCalls.length, displayPeriodLabel].map(csvEscape).join(","));
      lines.push(["Decisions", monthDecisions.length, displayPeriodLabel].map(csvEscape).join(","));
      lines.push("");

      // 2. Status Transition Summary
      lines.push("SECTION,Status Transition Summary");
      lines.push(["status", "eips", "ercs", "rips"].join(","));
      for (const status of visibleStatusOrder) {
        lines.push([
          status,
          statusRepoMatrix[status]?.eips || 0,
          statusRepoMatrix[status]?.ercs || 0,
          statusRepoMatrix[status]?.rips || 0,
        ].map(csvEscape).join(","));
      }
      lines.push("");

      // 3. Editors, Reviewers, Authors & Contributors
      lines.push("SECTION,Editors Leaderboard");
      lines.push(["#", "editor", "total_actions", "prs_touched", "eips_actions", "ercs_actions", "rips_actions"].join(","));
      editors.forEach((ed, idx) => {
        lines.push([
          idx + 1,
          ed.editor,
          ed.totalActions,
          ed.prsTouched,
          ed.eipsActions,
          ed.ercsActions,
          ed.ripsActions,
        ].map(csvEscape).join(","));
      });
      lines.push("");

      lines.push("SECTION,Reviewers Leaderboard");
      lines.push(["#", "reviewer", "total_actions", "prs_reviewed", "prs_touched"].join(","));
      reviewers.forEach((r, idx) => {
        lines.push([idx + 1, r.actor, r.totalActions, r.prsReviewed, r.prsTouched].map(csvEscape).join(","));
      });
      lines.push("");

      lines.push("SECTION,Authors Leaderboard");
      lines.push(["#", "author", "prs_created", "total_actions", "prs_touched"].join(","));
      authors.forEach((a, idx) => {
        lines.push([idx + 1, a.actor, a.prsCreated, a.totalActions, a.prsTouched].map(csvEscape).join(","));
      });
      lines.push("");

      lines.push("SECTION,Contributors Leaderboard");
      lines.push(["#", "contributor", "total_actions", "prs_touched"].join(","));
      contributors.forEach((c, idx) => {
        lines.push([idx + 1, c.actor, c.totalActions, c.prsTouched].map(csvEscape).join(","));
      });
      lines.push("");

      // 4. Proposal Changes (EIPs, ERCs, RIPs)
      lines.push("SECTION,Proposal Changes");
      lines.push([
        "#",
        "proposal_id",
        "title",
        "repo",
        "current_status",
        "changed_types",
        "status_from",
        "status_to",
        "status_change_date",
        "primary_pr_number",
        "primary_pr_url",
        "all_pr_numbers",
        "author",
        "period",
      ].join(","));

      full.rows.forEach((r, idx) => {
        lines.push([
          idx + 1,
          `${r.proposalKind}-${r.number}`,
          r.title || "",
          r.repo,
          r.currentStatus || "",
          r.changedTypes.map((ct) => CHANGE_LABELS[ct] || ct).join("|"),
          r.statusTransition?.from || "",
          r.statusTransition?.to || "",
          r.statusTransition?.changedAt || "",
          r.primaryPrNumber || "",
          r.primaryPrUrl || "",
          r.allPrNumbers.join("|"),
          r.author || "",
          displayPeriodLabel,
        ].map(csvEscape).join(","));
      });
      lines.push("");

      // 5. Protocol Calls
      lines.push("SECTION,Protocol Calls");
      lines.push(["#", "date", "series", "call_number", "title"].join(","));
      monthCalls.forEach((c, idx) => {
        lines.push([
          idx + 1,
          c.occurred_on,
          c.series,
          c.call_number ?? c.call_id,
          c.display_name || "",
        ].map(csvEscape).join(","));
      });
      lines.push("");

      // 6. Decisions
      lines.push("SECTION,Decisions");
      lines.push(["#", "date", "series", "call_number", "decisions"].join(","));
      monthDecisions.forEach((d, idx) => {
        const text = Array.isArray(d.key_decisions)
          ? d.key_decisions.map((item) => (typeof item === "string" ? item : JSON.stringify(item))).join(" | ")
          : String(d.key_decisions ?? "");
        lines.push([
          idx + 1,
          d.occurred_on,
          d.series,
          d.call_number ?? d.call_id,
          text,
        ].map(csvEscape).join(","));
      });
      lines.push("");

      // 7. Editors Action Breakdown
      lines.push("SECTION,Editors Action Breakdown");
      lines.push(["#", "editor", "reviews", "merged", "comments", "prs_opened", "total_actions"].join(","));
      editorActions.forEach((ed, idx) => {
        lines.push([
          idx + 1,
          ed.actor,
          ed.prsReviewed,
          ed.prsMerged,
          ed.comments,
          ed.prsCreated,
          ed.totalActions,
        ].map(csvEscape).join(","));
      });
      lines.push("");

      // 8. PR Activity
      lines.push("SECTION,PR Activity");
      lines.push(["month", "created", "merged", "closed", "open_eom"].join(","));
      prMonthlyActivity.forEach((m) => {
        lines.push([m.month, m.created, m.merged, m.closed, m.openAtMonthEnd].map(csvEscape).join(","));
      });
      lines.push("");

      // 9. Change Timeline
      lines.push("SECTION,Change Timeline");
      lines.push(["date", "status_changes", "content_changes", "metadata_changes"].join(","));
      changeMixTrend.forEach((row) => {
        lines.push([row.month, row.status, row.content, row.metadata].map(csvEscape).join(","));
      });
      lines.push("");

      // 10. Draft vs Final History
      lines.push("SECTION,Draft vs Final History");
      lines.push(["date", "draft", "final"].join(","));
      draftFinalHistory.forEach((row) => {
        lines.push([row.month, row.draft, row.final].map(csvEscape).join(","));
      });
      lines.push("");

      // 11. Category Trend by Status
      lines.push("SECTION,Category Trend by Status");
      lines.push(["date", "status", "category", "count"].join(","));
      statusCategoryTrend.forEach((row) => {
        lines.push([row.month, row.status || statusTrendStatus, row.category, row.count].map(csvEscape).join(","));
      });
      lines.push("");

      // 12. Freshly Proposed
      lines.push("SECTION,Freshly Proposed");
      lines.push(["#", "proposal_id", "title", "repo"].join(","));
      freshlyProposed.forEach((p, idx) => {
        lines.push([idx + 1, `${p.proposalKind}-${p.number}`, p.title || "", p.repo].map(csvEscape).join(","));
      });
      lines.push("");

      // 13. Upcoming Calls
      lines.push("SECTION,Upcoming Calls");
      lines.push(["#", "date", "series", "call_number", "title"].join(","));
      upcomingCalls.forEach((c, idx) => {
        lines.push([idx + 1, c.occursOn || "TBD", c.series, c.callNumber, c.title || ""].map(csvEscape).join(","));
      });

      const csv = lines.join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const dateRangeTag = isSingleMonth ? effectiveFrom : `${effectiveFrom}-to-${effectiveTo}`;
      a.download = `eipsinsight-full-report-${repo}-${dateRangeTag}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("CSV export failed", err);
    }
  };

  const exportBreakdownCsv = () => {
    const lines: string[] = [];
    lines.push("section,metric,value");
    lines.push(["change_breakdown", "Status Changes", summary?.statusChanges || 0].map(csvEscape).join(","));
    lines.push(["change_breakdown", "Content Changes", summary?.contentChanges || 0].map(csvEscape).join(","));
    lines.push(["change_breakdown", "Metadata Changes", summary?.metadataChanges || 0].map(csvEscape).join(","));
    lines.push("");
    lines.push("status,eip,erc,rip,total");
    visibleStatusOrder.forEach((status) => {
      const e = statusRepoMatrix[status]?.eips || 0;
      const c = statusRepoMatrix[status]?.ercs || 0;
      const r = statusRepoMatrix[status]?.rips || 0;
      lines.push([status, e, c, r, e + c + r].map(csvEscape).join(","));
    });

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const dateRangeTag = isSingleMonth ? effectiveFrom : `${effectiveFrom}-to-${effectiveTo}`;
    a.download = `change-breakdown-${repo}-${dateRangeTag}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const applySummaryFilter = (status: string, targetRepo: "eips" | "ercs" | "rips") => {
    tableSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTableStatusFilter(status);
    setTableRepoFilter(targetRepo);
    setParams({ page: "1" });
  };

  const clearTableFilters = () => {
    setTableStatusFilter(null);
    setTableRepoFilter(null);
    setColumnSearch({});
    setChangeFilter("status-change");
    setSortFilter("updated_desc");
    setGlobalSearch("");
    setRangeDays(null);
    setParams({ page: "1" });
  };

  const changeTabs: Array<{ key: typeof changeFilter; label: string }> = [
    { key: "status-change", label: "Status changes" },
    { key: "content-change", label: "Content" },
    { key: "metadata-change", label: "Metadata" },
    { key: "all", label: "All changes" },
  ];
  const sortOptions: Array<{ key: typeof sortFilter; label: string }> = [
    { key: "updated_desc", label: "Most recent" },
    { key: "status_first", label: "Status changes first" },
    { key: "prs_desc", label: "Most PRs" },
    { key: "impact_desc", label: "Highest impact" },
  ];

  const freshlyProposed = useMemo(
    () =>
      summaryRows.filter(
        (r) => r.statusTransition?.to === "Draft" && (!r.statusTransition.from || r.statusTransition.from === "Unknown")
      ),
    [summaryRows]
  );

  const periodNarrative = useMemo(() => {
    const parts: string[] = [];
    if (freshlyProposed.length) parts.push(`${freshlyProposed.length} new proposal${freshlyProposed.length === 1 ? "" : "s"}`);
    if (summary?.statusChanges) parts.push(`${summary.statusChanges} status transition${summary.statusChanges === 1 ? "" : "s"}`);
    if (prKpis?.mergedPRs) parts.push(`${prKpis.mergedPRs} PR${prKpis.mergedPRs === 1 ? "" : "s"} merged`);
    if (issueKpis?.newIssues) parts.push(`${issueKpis.newIssues} issue${issueKpis.newIssues === 1 ? "" : "s"} opened`);
    if (monthCalls.length) parts.push(`${monthCalls.length} protocol call${monthCalls.length === 1 ? "" : "s"}`);
    if (parts.length === 0) {
      return `Standards movement, protocol calls, and contributor activity for ${displayPeriodLabel} across EIPs, ERCs, and RIPs.`;
    }
    return `In ${displayPeriodLabel}: ${parts.join(", ")}.`;
  }, [freshlyProposed.length, summary?.statusChanges, prKpis?.mergedPRs, issueKpis?.newIssues, monthCalls.length, displayPeriodLabel]);

  return (
    <div data-ledger className="min-h-screen bg-[var(--paper)] pb-14 text-[var(--ink)]">
      <PageHead
        eyebrow={isSingleMonth ? "MONTHLY INSIGHT" : "TIMELINE INSIGHT"}
        title={isSingleMonth ? `${displayPeriodLabel} Insight` : `Insight · ${displayPeriodLabel}`}
        lead={periodNarrative}
      >
        <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-[var(--ink-muted)]">
          <span>
            <strong className="text-[var(--ink)]">{(summary?.totalChanged ?? 0).toLocaleString()}</strong> proposals changed
          </span>
          <span className="text-[var(--border-strong)]">·</span>
          <span>
            <strong className="text-[var(--ink)]">{(summary?.statusChanges ?? 0).toLocaleString()}</strong> status transitions
          </span>
          <span className="text-[var(--border-strong)]">·</span>
          <span>
            <strong className="text-[var(--ink)]">{monthCalls.length}</strong> calls · <strong className="text-[var(--ink)]">{monthDecisions.length}</strong> decisions
          </span>
        </div>
      </PageHead>

      <div className="wrap space-y-6 pt-6">
        <div className="space-y-6">
          <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["all", "eips", "ercs", "rips"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      data-active={repo === r ? "true" : undefined}
                      onClick={() => setParams({ repo: r === "all" ? null : r })}
                      className="chip cursor-pointer"
                    >
                      {r === "all" ? "All" : r.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {dateMode === "month" ? (
                  <select
                    value={month}
                    onChange={(e) => setParams({ month: e.target.value })}
                    className="h-8 text-xs font-medium"
                  >
                    {availableMonths.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
                    {!availableMonths.includes(month) && <option value={month}>{monthLabel(month)}</option>}
                  </select>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {([
                        { key: "30d", label: "30D" },
                        { key: "90d", label: "90D" },
                        { key: "6m", label: "6M" },
                        { key: "1y", label: "1Y" },
                        { key: "ytd", label: "YTD" },
                        { key: "custom", label: "Custom" },
                      ] as const).map((p) => (
                        <button
                          key={p.key}
                          type="button"
                          data-active={activePreset === p.key ? "true" : undefined}
                          onClick={() => {
                            setActivePreset(p.key);
                            if (p.key === "custom") {
                              setParams({ range: "custom", from: effectiveFrom, to: effectiveTo });
                            } else {
                              const preset = getPresetMonths(p.key, now);
                              setParams({ range: p.key, from: preset.from, to: preset.to });
                            }
                          }}
                          className="chip cursor-pointer"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    {activePreset === "custom" && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="eyebrow">From</span>
                        <input
                          type="date"
                          value={effectiveFromDate}
                          max={effectiveToDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) return;
                            setParams({
                              range: "custom",
                              fromDate: val,
                              toDate: effectiveToDate,
                              from: val.slice(0, 7),
                              to: effectiveToDate.slice(0, 7),
                              page: "1",
                            });
                          }}
                          aria-label="Custom timeline start date"
                          className="h-8 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2 font-mono text-xs text-[var(--ink)]"
                        />
                        <span className="eyebrow">To</span>
                        <input
                          type="date"
                          value={effectiveToDate}
                          min={effectiveFromDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) return;
                            setParams({
                              range: "custom",
                              fromDate: effectiveFromDate,
                              toDate: val,
                              from: effectiveFromDate.slice(0, 7),
                              to: val.slice(0, 7),
                              page: "1",
                            });
                          }}
                          aria-label="Custom timeline end date"
                          className="h-8 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2 font-mono text-xs text-[var(--ink)]"
                        />
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={exportCsv}
                  title="Download complete report (CSV)"
                  aria-label="Download complete report (CSV)"
                  className="btn btn-primary h-8 w-8 shrink-0 cursor-pointer p-0"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-[360px] items-center justify-center rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
              <InlineBrandLoader size="md" label="Loading protocol digest..." />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Period in review — sits first above the proposal changes table, charts, and leaderboards. */}
              <MonthInReview
                month={month}
                periodLabel={displayPeriodLabel}
                repo={repo}
                prKpis={prKpis}
                issueKpis={issueKpis}
                calls={monthCalls}
                decisions={monthDecisions}
                freshlyProposed={freshlyProposed}
                upcomingCalls={upcomingCalls}
              />

              <div ref={tableSectionRef} id="proposal-changes" className="scroll-mt-24 overflow-hidden rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <h3 className="dec-title text-base font-semibold text-[var(--ink)]">
                      Proposal Changes - {displayPeriodLabel}
                      {rangeDays != null ? ` · last ${rangeDays} days` : ""}
                    </h3>
                    <CopyLinkButton anchor="proposal-changes" label="Proposal Changes" />
                  </div>
                  <span className="font-mono text-xs text-[var(--ink-muted)]">{rangeFilteredRows.length} shown</span>
                </div>
                {/* Filter bar — defaults to status changes, most recent first. */}
                <div className="space-y-2.5 border-b border-[var(--border)] bg-[var(--surface-2)] px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {changeTabs.map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          data-active={changeFilter === tab.key ? "true" : undefined}
                          onClick={() => { setChangeFilter(tab.key); setParams({ page: "1" }); }}
                          className="chip cursor-pointer"
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    <select
                      value={tableRepoFilter ?? "all"}
                      onChange={(e) => { setTableRepoFilter(e.target.value === "all" ? null : (e.target.value as "eips" | "ercs" | "rips")); setParams({ page: "1" }); }}
                      className="h-8 text-xs"
                      aria-label="Repository"
                    >
                      <option value="all">All repos</option>
                      <option value="eips">EIPs</option>
                      <option value="ercs">ERCs</option>
                      <option value="rips">RIPs</option>
                    </select>
                    <select
                      value={tableStatusFilter ?? "all"}
                      onChange={(e) => { setTableStatusFilter(e.target.value === "all" ? null : e.target.value); setParams({ page: "1" }); }}
                      className="h-8 text-xs"
                      aria-label="Target status"
                    >
                      <option value="all">Any status</option>
                      {STATUS_ORDER.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <select
                      value={sortFilter}
                      onChange={(e) => { setSortFilter(e.target.value as typeof sortFilter); setParams({ page: "1" }); }}
                      className="h-8 text-xs"
                      aria-label="Sort"
                    >
                      {sortOptions.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                    <input
                      value={globalSearch}
                      onChange={(e) => { setGlobalSearch(e.target.value); setParams({ page: "1" }); }}
                      placeholder="Search proposals, authors…"
                      className="h-8 flex-1 min-w-[160px] rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none"
                    />
                    <button type="button" onClick={clearTableFilters} className="btn btn-outline h-8 px-3 text-xs">
                      Reset
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="eyebrow">Show</span>
                    {[
                      { days: null as number | null, label: "All this month" },
                      { days: 7, label: "Last 7 days" },
                      { days: 14, label: "Last 14 days" },
                      { days: 30, label: "Last 30 days" },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        data-active={rangeDays === opt.days ? "true" : undefined}
                        onClick={() => setRangeDays(opt.days)}
                        className="chip cursor-pointer px-2.5 py-1 text-[11px] font-medium"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                        <th className="w-12 px-4 py-3 text-left eyebrow">#</th>
                        <th className="px-4 py-3 text-left eyebrow">Proposal</th>
                        <th className="px-4 py-3 text-left eyebrow">Status</th>
                        <th className="px-4 py-3 text-left eyebrow">Transition</th>
                        <th className="px-4 py-3 text-left eyebrow">Change</th>
                        <th className="px-4 py-3 text-left eyebrow">PR</th>
                        <th className="px-4 py-3 text-left eyebrow">Author</th>
                        <th className="px-4 py-3 text-left eyebrow">Updated</th>
                        <th className="px-4 py-3 text-right eyebrow">Activity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {rangeFilteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-10 text-center text-sm text-[var(--ink-muted)]">
                            No {changeFilter === "all" ? "changed" : changeTabs.find((t) => t.key === changeFilter)?.label.toLowerCase()} proposals found for {monthLabel(month)}{rangeDays != null ? ` in the last ${rangeDays} days` : ""}.
                          </td>
                        </tr>
                      ) : rangeFilteredRows.map((r, rowIdx) => (
                        <tr key={`${r.repo}-${r.number}`} className="transition-colors hover:bg-[var(--surface-2)]">
                          <td className="px-4 py-3 align-top font-mono text-[var(--ink-faint)]">
                            {(page - 1) * pageSize + rowIdx + 1}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <Link href={r.proposalUrl} className="font-mono font-semibold text-[var(--brand-strong)] hover:underline">
                              {r.proposalKind}-{r.number}
                            </Link>
                            <p className="mt-0.5 max-w-[300px] truncate text-sm text-[var(--ink)]">{r.title || "Untitled"}</p>
                            <p className="font-mono text-[10px] text-[var(--ink-faint)]">{r.repo.toUpperCase()}</p>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <LedgerBadge token={r.currentStatus}>{r.currentStatus}</LedgerBadge>
                          </td>
                          <td className="px-4 py-3 align-top text-xs text-[var(--ink-muted)]">
                            {r.statusTransition ? (
                              <>
                                <p className="text-[var(--ink)]">{r.statusTransition.from || "Unknown"} {"->"} {r.statusTransition.to}</p>
                                <p className="font-mono text-[11px]">{formatDateTime(r.statusTransition.changedAt)}</p>
                              </>
                            ) : "—"}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="mb-1 flex flex-wrap gap-1">
                              {r.changedTypes.map((ct) => (
                                <span key={ct} className="chip font-mono text-[10px]">
                                  {CHANGE_LABELS[ct]}
                                </span>
                              ))}
                            </div>
                            <p className="max-w-[260px] text-xs text-[var(--ink-muted)]">{r.changeSummary}</p>
                          </td>
                          <td className="px-4 py-3 align-top text-xs">
                            {r.primaryPrNumber ? (
                              <>
                                <Link href={r.primaryPrUrl || `/pr/${r.repo}/${r.primaryPrNumber}`} className="font-mono font-medium text-[var(--brand-strong)] hover:underline">
                                  PR #{r.primaryPrNumber}
                                </Link>
                                <p className="font-mono text-[11px] text-[var(--ink-faint)]">+{Math.max(0, r.allPrNumbers.length - 1)} more</p>
                              </>
                            ) : "—"}
                          </td>
                          <td className="px-4 py-3 align-top text-xs text-[var(--ink-muted)]">{r.author || "—"}</td>
                          <td className="px-4 py-3 align-top text-xs text-[var(--ink-muted)]">
                            {(() => {
                              const latest = latestChangeDescriptor(r);
                              return (
                                <>
                                  <p className="font-medium text-[var(--ink)]">{latest.source}</p>
                                  <p className="font-mono text-[11px]">{formatDateTime(latest.at)}</p>
                                </>
                              );
                            })()}
                          </td>
                          <td className="px-4 py-3 align-top text-right font-mono text-[11px] text-[var(--ink-muted)]">
                            <p>PRs: {r.linkedPrCount}</p>
                            <p>Commits: {r.commits}</p>
                            <p>Files: {r.filesChanged}</p>
                            <p>Discussion: {r.discussionVolume}</p>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {meta && meta.totalPages > 1 && (
                  <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-2)] px-5 py-2.5">
                    <span className="font-mono text-xs text-[var(--ink-muted)]">Page {meta.page} of {meta.totalPages} · {meta.total} rows</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setParams({ page: String(Math.max(1, meta.page - 1)) })}
                        disabled={meta.page <= 1}
                        className="btn h-7 w-7 p-0 disabled:opacity-40"
                        aria-label="Previous page"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setParams({ page: String(Math.min(meta.totalPages, meta.page + 1)) })}
                        disabled={meta.page >= meta.totalPages}
                        className="btn h-7 w-7 p-0 disabled:opacity-40"
                        aria-label="Next page"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid items-stretch gap-3 xl:grid-cols-12">
                <div id="status-transition-summary" className="scroll-mt-24 xl:col-span-5 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="flex h-full w-full flex-col justify-between">
                    <div>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h3 className="dec-title text-base font-semibold text-[var(--ink)]">Status Transition Summary</h3>
                          <CopyLinkButton anchor="status-transition-summary" label="Status Transition Summary" />
                        </div>
                        <button
                          type="button"
                          onClick={exportCsv}
                          title="Download CSV"
                          aria-label="Download CSV"
                          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mb-3 font-mono text-xs text-[var(--ink-muted)]">
                        Status transitions: <span className="font-semibold text-[var(--ink)]">{summary?.statusChanges || 0}</span>
                      </div>
                      <div className="overflow-x-auto border-t border-[var(--border)]">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] eyebrow">
                              <th className="px-3 py-2.5 text-left">Status</th>
                              <th className="px-3 py-2.5 text-center">EIP</th>
                              <th className="px-3 py-2.5 text-center">ERC</th>
                              <th className="px-3 py-2.5 text-center">RIP</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border)]">
                            {visibleStatusOrder.map((status) => (
                              <tr key={status} className="transition-colors hover:bg-[var(--surface-2)]">
                                <td className="px-3 py-2.5 text-[var(--ink)]">
                                  <Link href={`/standards?status=${encodeURIComponent(status)}`} className="inline-block hover:opacity-80">
                                    <LedgerBadge token={status}>{status}</LedgerBadge>
                                  </Link>
                                </td>
                                <td className="px-3 py-2.5 text-center font-mono tabular-nums text-[var(--ink-muted)]">
                                  <button
                                    type="button"
                                    onClick={() => applySummaryFilter(status, "eips")}
                                    className="rounded px-1.5 py-0.5 hover:bg-[var(--surface-3)] hover:text-[var(--ink)]"
                                  >
                                    {statusRepoMatrix[status]?.eips || 0}
                                  </button>
                                </td>
                                <td className="px-3 py-2.5 text-center font-mono tabular-nums text-[var(--ink-muted)]">
                                  <button
                                    type="button"
                                    onClick={() => applySummaryFilter(status, "ercs")}
                                    className="rounded px-1.5 py-0.5 hover:bg-[var(--surface-3)] hover:text-[var(--ink)]"
                                  >
                                    {statusRepoMatrix[status]?.ercs || 0}
                                  </button>
                                </td>
                                <td className="px-3 py-2.5 text-center font-mono tabular-nums text-[var(--ink-muted)]">
                                  <button
                                    type="button"
                                    onClick={() => applySummaryFilter(status, "rips")}
                                    className="rounded px-1.5 py-0.5 hover:bg-[var(--surface-3)] hover:text-[var(--ink)]"
                                  >
                                    {statusRepoMatrix[status]?.rips || 0}
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>

                <div id="editors-leaderboard" className="scroll-mt-24 xl:col-span-7 flex flex-col rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="dec-title text-base font-semibold text-[var(--ink)]">Editors &amp; Reviewers - {displayPeriodLabel}</h3>
                      <CopyLinkButton anchor="editors-leaderboard" label="Editors and Reviewers" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: "editors", label: "Editors", count: editors.length },
                          { id: "reviewers", label: "Reviewers", count: reviewers.length },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          data-active={peopleRoleTab === t.id ? "true" : undefined}
                          onClick={() => setPeopleRoleTab(t.id)}
                          className="chip cursor-pointer px-2.5 py-1 text-[11px] font-medium"
                        >
                          {t.label} <span className="ml-1 font-mono opacity-75">{t.count}</span>
                        </button>
                      ))}
                      {peopleRoleTab === "editors" && (
                        <div role="radiogroup" aria-label="Editor chart breakdown" className="ml-1 inline-flex items-center rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-0.5 text-[11px] font-medium">
                          <button
                            type="button"
                            role="radio"
                            aria-checked={editorChartMode === "action"}
                            onClick={() => setEditorChartMode("action")}
                            className={`rounded px-2 py-0.5 transition-colors ${editorChartMode === "action" ? "bg-[var(--surface)] text-[var(--ink)]" : "text-[var(--ink-muted)] hover:text-[var(--ink)]"}`}
                          >
                            By Action
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={editorChartMode === "repo"}
                            onClick={() => setEditorChartMode("repo")}
                            className={`rounded px-2 py-0.5 transition-colors ${editorChartMode === "repo" ? "bg-[var(--surface)] text-[var(--ink)]" : "text-[var(--ink-muted)] hover:text-[var(--ink)]"}`}
                          >
                            By Repo
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {peopleRoleTab === "editors" ? (
                    editors.length === 0 ? (
                      <p className="text-sm text-[var(--ink-muted)]">No editor activity for this period.</p>
                    ) : (
                      <div className="min-h-[300px] flex-1 border-t border-[var(--border)] pt-3">
                        <div className="relative h-full min-h-[280px]">
                          <ChartWatermark position="center" />
                          <ReactECharts
                            option={editorChartMode === "action" && editorActions.length > 0 ? editorActionBarOption : editorBarOption}
                            style={{ height: "100%", width: "100%", position: "relative", zIndex: 1 }}
                            opts={{ renderer: "canvas" }}
                            onEvents={{
                              click: (params: { name?: string }) => {
                                if (params?.name) router.push(`/contributors/${encodeURIComponent(params.name)}`);
                              },
                            }}
                          />
                        </div>
                      </div>
                    )
                  ) : reviewers.length === 0 ? (
                    <p className="border-t border-[var(--border)] pt-4 text-sm text-[var(--ink-muted)]">No reviewer activity for this period.</p>
                  ) : (
                    <div className="min-h-[300px] flex-1 border-t border-[var(--border)] pt-3">
                      <div className="relative h-full min-h-[280px]">
                        <ChartWatermark position="center" />
                        <ReactECharts
                          option={reviewerBarOption}
                          style={{ height: "100%", width: "100%", position: "relative", zIndex: 1 }}
                          opts={{ renderer: "canvas" }}
                          onEvents={{
                            click: (params: { name?: string }) => {
                              if (params?.name) router.push(`/contributors/${encodeURIComponent(params.name)}`);
                            },
                          }}
                        />
                      </div>
                    </div>
                  )}
                  <ChartFooter />
                </div>
              </div>

              <div className="grid items-stretch gap-4 xl:grid-cols-12">
                <div id="contributors-leaderboard" className="scroll-mt-24 xl:col-span-6 flex flex-col rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="dec-title text-base font-semibold text-[var(--ink)]">Contributors - {displayPeriodLabel}</h3>
                        <CopyLinkButton anchor="contributors-leaderboard" label="Contributors" />
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        Top contributors by PRs opened, reviews, and other actions. Click any bar to open profile.
                      </p>
                    </div>
                  </div>

                  {contributors.length === 0 ? (
                    <p className="flex-1 border-t border-[var(--border)] pt-4 text-sm text-[var(--ink-muted)]">No contributor activity for this period.</p>
                  ) : (
                    <div className="min-h-[300px] flex-1 border-t border-[var(--border)] pt-3">
                      <div className="relative h-[300px]">
                        <ChartWatermark position="center" />
                        <ReactECharts
                          option={contributorBarOption}
                          style={{ height: "100%", width: "100%", position: "relative", zIndex: 1 }}
                          opts={{ renderer: "canvas" }}
                          onEvents={{
                            click: (params: { name?: string }) => {
                              if (params?.name) router.push(`/contributors/${encodeURIComponent(params.name)}`);
                            },
                          }}
                        />
                      </div>
                    </div>
                  )}
                  <ChartFooter />
                </div>

                <div id="pr-analytics" className="scroll-mt-24 xl:col-span-6 flex flex-col rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <GitPullRequest className="h-4 w-4 text-[var(--brand-strong)]" />
                        <h3 className="dec-title text-base font-semibold text-[var(--ink)]">PR Activity</h3>
                        <CopyLinkButton anchor="pr-analytics" label="PR Activity" />
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        Created, merged, closed, and end-of-month open pull requests.
                      </p>
                    </div>
                    <Link
                      href={`/analytics/prs?range=custom&fromMonth=${effectiveFrom}&toMonth=${effectiveTo}${repo !== "all" ? `&repo=${repo}` : ""}`}
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--brand-strong)] hover:underline"
                    >
                      PR Analytics <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  {prMonthlyActivity.length === 0 ? (
                    <p className="flex-1 border-t border-[var(--border)] pt-4 text-sm text-[var(--ink-muted)]">No PR activity data for this period.</p>
                  ) : (
                    <div className="min-h-[300px] flex-1 border-t border-[var(--border)] pt-3">
                      <div className="relative h-[300px]">
                        <ChartWatermark position="center" />
                        <ReactECharts
                          option={prActivityOption}
                          style={{ height: "100%", width: "100%", position: "relative", zIndex: 1 }}
                          opts={{ renderer: "svg" }}
                          onEvents={{
                            click: () => {
                              router.push(`/analytics/prs?range=custom&fromMonth=${effectiveFrom}&toMonth=${effectiveTo}${repo !== "all" ? `&repo=${repo}` : ""}`);
                            },
                          }}
                        />
                      </div>
                    </div>
                  )}
                  <ChartFooter />
                </div>
              </div>

              <div className="grid items-stretch gap-4 xl:grid-cols-12">
                <div id="change-timeline" className="scroll-mt-24 xl:col-span-6 flex flex-col rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="dec-title text-base font-semibold text-[var(--ink)]">Change Timeline</h3>
                        <CopyLinkButton anchor="change-timeline" label="Change Timeline" />
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        {isSingleMonth
                          ? `Daily status, content, and metadata changes across ${displayPeriodLabel}.`
                          : `Monthly status, content, and metadata changes from ${monthLabel(chartFromMonth)} to ${monthLabel(chartToMonth)}.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={exportBreakdownCsv}
                      title="Download CSV"
                      aria-label="Download CSV"
                      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {changeMixTrend.length === 0 ? (
                    <p className="flex-1 border-t border-[var(--border)] pt-4 text-sm text-[var(--ink-muted)]">No historical change data yet.</p>
                  ) : (
                    <div className="min-h-[300px] flex-1 border-t border-[var(--border)] pt-3">
                      <div className="relative h-[300px]">
                        <ChartWatermark position="center" />
                        <ReactECharts
                          option={changeMixOption}
                          style={{ height: "100%", width: "100%", position: "relative", zIndex: 1 }}
                          opts={{ renderer: "svg" }}
                          onEvents={{
                            click: (params: { seriesName?: string }) => {
                              const s = params?.seriesName;
                              if (s === "Status Changes") setChangeFilter("status-change");
                              else if (s === "Content Changes") setChangeFilter("content-change");
                              else if (s === "Metadata Changes") setChangeFilter("metadata-change");
                              tableSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                            },
                          }}
                        />
                      </div>
                    </div>
                  )}
                  <ChartFooter />
                </div>

                <div id="draft-vs-final-history" className="scroll-mt-24 xl:col-span-6 flex flex-col rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="inline-flex items-center gap-2">
                        <TrendingUp className="h-4 w-4 text-[var(--brand-strong)]" />
                        <h3 className="dec-title text-base font-semibold text-[var(--ink)]">Draft vs Final History</h3>
                        <CopyLinkButton anchor="draft-vs-final-history" label="Draft vs Final History" />
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        {isSingleMonth
                          ? `Daily Draft and Final status transitions across ${displayPeriodLabel}${draftFinalCategory !== "ALL" ? ` (${draftFinalCategory})` : ""}.`
                          : `Monthly status transitions from ${monthLabel(historyFrom)} to ${monthLabel(historyTo)}${draftFinalCategory !== "ALL" ? ` (${draftFinalCategory})` : ""}.`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={draftFinalCategory}
                        onChange={(e) => setDraftFinalCategory(e.target.value)}
                        className="h-8 text-xs"
                        aria-label="Filter Draft vs Final by category or type"
                      >
                        <option value="ALL">All Categories</option>
                        <option value="Core">Core</option>
                        <option value="Networking">Networking</option>
                        <option value="Interface">Interface</option>
                        <option value="ERC">ERC</option>
                        <option value="RIP">RIP</option>
                        <option value="Meta">Meta</option>
                        <option value="Informational">Informational</option>
                      </select>
                      <button
                        type="button"
                        onClick={exportDraftFinalCsv}
                        title="Download CSV"
                        aria-label="Download CSV"
                        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="min-h-[300px] flex-1 border-t border-[var(--border)] pt-3">
                    <div className="relative h-[300px]">
                      <ChartWatermark position="center" />
                      <ReactECharts
                        option={draftVsFinalOption}
                        style={{ height: "100%", width: "100%", position: "relative", zIndex: 1 }}
                        opts={{ renderer: "svg" }}
                        onEvents={{
                          click: (params: { seriesName?: string }) => {
                            if (params?.seriesName === "Draft" || params?.seriesName === "Final") {
                              setTableStatusFilter(params.seriesName);
                              tableSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }
                          },
                        }}
                      />
                    </div>
                  </div>
                  <ChartFooter />
                </div>
              </div>

              <div id="category-trend-by-status" className="scroll-mt-24 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="inline-flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-[var(--brand-strong)]" />
                      <h3 className="dec-title text-base font-semibold text-[var(--ink)]">Category Trend by Status</h3>
                      <CopyLinkButton anchor="category-trend-by-status" label="Category Trend by Status" />
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                      {statusTrendStatus === "ALL"
                        ? isSingleMonth
                          ? `All statuses × categories by day across ${displayPeriodLabel}. Click any bubble to filter.`
                          : `All statuses × categories from ${monthLabel(chartFromMonth)} to ${monthLabel(chartToMonth)}. Click any bubble to filter.`
                        : isSingleMonth
                          ? `Daily category breakdown for ${statusTrendStatus} across ${displayPeriodLabel}.`
                          : `Monthly category breakdown for ${statusTrendStatus} from ${monthLabel(chartFromMonth)} to ${monthLabel(chartToMonth)}.`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/analytics/eips"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-strong)] hover:underline"
                    >
                      EIP Analytics <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                    <select
                      value={statusTrendStatus}
                      onChange={(e) => setStatusTrendStatus(e.target.value)}
                      className="h-8 text-xs"
                    >
                      <option value="ALL">All Statuses</option>
                      {STATUS_ORDER.map((status) => (
                        <option key={status} value={status}>{status}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={exportStatusCategoryCsv}
                      title="Download CSV"
                      aria-label="Download CSV"
                      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="relative h-[360px] border-t border-[var(--border)] pt-3">
                  <ChartWatermark position="center" />
                  <ReactECharts
                    option={statusCategoryOption}
                    style={{ height: "100%", width: "100%", position: "relative", zIndex: 1 }}
                    opts={{ renderer: "svg" }}
                    onEvents={{
                      click: (params: { seriesName?: string }) => {
                        if (statusTrendStatus === "ALL" && params?.seriesName) {
                          setTableStatusFilter(params.seriesName);
                          tableSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      },
                    }}
                  />
                </div>
                <ChartFooter />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Month in review — cross-activity digest for the selected month
// ============================================================================

type PRKpis = Awaited<ReturnType<typeof client.analytics.getPRMonthHeroKPIs>>;
type IssueKpis = Awaited<ReturnType<typeof client.analytics.getIssueMonthlySummary>>;
type CallRow = Awaited<ReturnType<typeof client.calls.listRecentCalls>>[number];
type DecisionRow = Awaited<ReturnType<typeof client.calls.listRecentDecisions>>[number];

/**
 * key_decisions is loosely-typed JSON. The stored shape is an object
 * `{ meeting, key_decisions: [{ type, context, timestamp }] }`, but tolerate a
 * bare array or flat objects too. Pull readable decision strings out of it.
 */
function decisionTexts(kd: unknown): string[] {
  if (!kd) return [];
  let list: unknown[] = [];
  if (Array.isArray(kd)) {
    list = kd;
  } else if (typeof kd === "object") {
    const o = kd as Record<string, unknown>;
    list = Array.isArray(o.key_decisions) ? o.key_decisions : [kd];
  }
  return list
    .map((d) => {
      if (typeof d === "string") return d;
      if (d && typeof d === "object") {
        const o = d as Record<string, unknown>;
        for (const f of ["context", "decision", "text", "summary", "title"]) {
          if (typeof o[f] === "string" && o[f]) return o[f] as string;
        }
      }
      return "";
    })
    .filter(Boolean);
}

function callHref(row: { series: string; call_number: string | null; call_id: string }): string {
  return `/calls/${row.series}/${row.call_number ?? row.call_id}`;
}

function callTitle(row: { series: string; call_number: string | null; display_name: string | null }): string {
  return row.display_name || `${row.series.toUpperCase()} #${row.call_number ?? ""}`.trim();
}

function MonthInReview({
  month,
  periodLabel,
  repo,
  prKpis,
  issueKpis,
  calls,
  decisions,
  freshlyProposed,
  upcomingCalls,
}: {
  month: string;
  periodLabel?: string;
  repo: "all" | "eips" | "ercs" | "rips";
  prKpis: PRKpis | null;
  issueKpis: IssueKpis | null;
  calls: CallRow[];
  decisions: DecisionRow[];
  freshlyProposed: Array<{ proposalKind: string; number: number; title: string | null; proposalUrl: string; repo: string }>;
  upcomingCalls: Awaited<ReturnType<typeof client.dashboard.getWeeklyRecap>>["upcomingCalls"];
}) {
  const decisionCount = decisions.reduce((n, d) => n + decisionTexts(d.key_decisions).length, 0);
  const labelText = periodLabel || monthLabel(month);

  // Deep-link into an analytics page scoped to THIS month (and repo). The
  // analytics shell reads range/fromMonth/toMonth/repo from the URL, so the
  // target page opens filtered to the same month the card summarises.
  const analyticsHref = (page: "prs" | "issues", extra?: Record<string, string>): string => {
    const p = new URLSearchParams({ range: "custom", fromMonth: month, toMonth: month });
    if (repo !== "all") p.set("repo", repo);
    for (const [k, v] of Object.entries(extra ?? {})) p.set(k, v);
    return `/analytics/${page}?${p.toString()}`;
  };

  return (
    <section id="month-in-review" className="scroll-mt-24 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <p className="eyebrow">Period in review</p>
          <div className="mt-1 flex items-center gap-2">
            <h2 className="dec-title text-lg font-semibold text-[var(--ink)]">{labelText}</h2>
            <CopyLinkButton anchor="month-in-review" label="Period in review" />
          </div>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            PRs, issues, protocol calls, and governance decisions for {labelText}.
          </p>
        </div>
      </div>

      {/* Hairline-divided KPI strip (rules, not nested boxes) */}
      <div className="grid grid-cols-2 divide-y divide-[var(--border)] border-y border-[var(--border)] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        <Kpi icon={GitPullRequest} accent="text-emerald-600 dark:text-emerald-400" label="PRs merged" value={prKpis?.mergedPRs} href={analyticsHref("prs", { prState: "merged" })} />
        <Kpi icon={GitPullRequest} accent="text-sky-600 dark:text-sky-400" label="PRs opened" value={prKpis?.newPRs} href={analyticsHref("prs", { prState: "created" })} />
        <Kpi icon={GitPullRequest} accent="text-rose-600 dark:text-rose-400" label="PRs closed" value={prKpis?.closedUnmerged} href={analyticsHref("prs", { prState: "closed" })} />
        <Kpi icon={CircleDot} accent="text-amber-600 dark:text-amber-400" label="Issues opened" value={issueKpis?.newIssues} href={analyticsHref("issues")} />
        <Kpi icon={CalendarClock} accent="text-violet-600 dark:text-violet-400" label="Protocol calls" value={calls.length} href="/calls" />
        <Kpi icon={Gavel} accent="text-cyan-600 dark:text-cyan-400" label="Decisions" value={decisionCount} href="/decisions" />
      </div>

      {/* Collapsible Calls & Decisions disclosures */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <details className="group border-b border-[var(--border)] pb-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
              <CalendarClock className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
              Protocol calls
              <span className="chip font-mono text-[10px]">{calls.length}</span>
            </span>
            <div className="flex items-center gap-3">
              <Link href="/calls" className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--brand-strong)] hover:underline">
                All calls <ArrowUpRight className="h-3 w-3" />
              </Link>
              <span className="text-[11px] text-[var(--ink-faint)] group-open:hidden">Show ▾</span>
              <span className="hidden text-[11px] text-[var(--ink-faint)] group-open:inline">Hide ▴</span>
            </div>
          </summary>
          {calls.length === 0 ? (
            <p className="py-3 text-xs text-[var(--ink-muted)]">No calls recorded in this period.</p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] eyebrow">
                    <th className="w-8 py-1.5 text-left">#</th>
                    <th className="w-24 py-1.5 text-left">Date</th>
                    <th className="py-1.5 text-left">Call</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {calls.slice(0, 10).map((c, idx) => (
                    <tr key={`${c.series}-${c.call_id}`} className="hover:bg-[var(--surface-2)]">
                      <td className="py-1.5 font-mono text-[var(--ink-faint)]">{idx + 1}</td>
                      <td className="py-1.5 font-mono text-[var(--ink-muted)]">{c.occurred_on}</td>
                      <td className="py-1.5">
                        <Link href={callHref(c)} className="text-[var(--ink)] hover:text-[var(--brand-strong)] hover:underline">
                          {callTitle(c)}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </details>

        <details className="group border-b border-[var(--border)] pb-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
              <Gavel className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
              Decisions
              <span className="chip font-mono text-[10px]">{decisionCount}</span>
            </span>
            <div className="flex items-center gap-3">
              <Link href="/decisions" className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--brand-strong)] hover:underline">
                All decisions <ArrowUpRight className="h-3 w-3" />
              </Link>
              <span className="text-[11px] text-[var(--ink-faint)] group-open:hidden">Show ▾</span>
              <span className="hidden text-[11px] text-[var(--ink-faint)] group-open:inline">Hide ▴</span>
            </div>
          </summary>
          {decisions.length === 0 ? (
            <p className="py-3 text-xs text-[var(--ink-muted)]">No decisions recorded in this period.</p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] eyebrow">
                    <th className="w-8 py-1.5 text-left">#</th>
                    <th className="w-24 py-1.5 text-left">Date</th>
                    <th className="py-1.5 text-left">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {decisions.slice(0, 5).flatMap((d) => {
                    const texts = decisionTexts(d.key_decisions).slice(0, 2);
                    return texts.map((t, i) => ({ d, t, key: `${d.series}-${d.call_id}-${i}` }));
                  }).map((row, idx) => (
                    <tr key={row.key} className="hover:bg-[var(--surface-2)]">
                      <td className="py-1.5 align-top font-mono text-[var(--ink-faint)]">{idx + 1}</td>
                      <td className="py-1.5 align-top font-mono text-[var(--ink-muted)]">{row.d.occurred_on}</td>
                      <td className="py-1.5 align-top">
                        <Link href={callHref(row.d)} className="line-clamp-2 text-[var(--ink-muted)] hover:text-[var(--ink)]">
                          {row.t}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </details>

        <details className="group border-b border-[var(--border)] pb-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
              <TrendingUp className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
              Freshly proposed
              <span className="chip font-mono text-[10px]">{freshlyProposed.length}</span>
            </span>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-[var(--ink-faint)] group-open:hidden">Show ▾</span>
              <span className="hidden text-[11px] text-[var(--ink-faint)] group-open:inline">Hide ▴</span>
            </div>
          </summary>
          {freshlyProposed.length === 0 ? (
            <p className="py-3 text-xs text-[var(--ink-muted)]">No newly proposed standards recorded in this period.</p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] eyebrow">
                    <th className="w-8 py-1.5 text-left">#</th>
                    <th className="w-24 py-1.5 text-left">Proposal</th>
                    <th className="py-1.5 text-left">Title</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {freshlyProposed.slice(0, 10).map((p, idx) => (
                    <tr key={`${p.repo}-${p.number}`} className="hover:bg-[var(--surface-2)]">
                      <td className="py-1.5 font-mono text-[var(--ink-faint)]">{idx + 1}</td>
                      <td className="py-1.5 font-mono">
                        <Link href={p.proposalUrl} className="font-semibold text-[var(--brand-strong)] hover:underline">
                          {p.proposalKind}-{p.number}
                        </Link>
                      </td>
                      <td className="py-1.5 text-[var(--ink)]">{p.title || "Untitled"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </details>

        <details className="group border-b border-[var(--border)] pb-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
              <CalendarClock className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
              Upcoming calls
              <span className="chip font-mono text-[10px]">{upcomingCalls.length}</span>
            </span>
            <div className="flex items-center gap-3">
              <Link href="/calls" className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--brand-strong)] hover:underline">
                Calendar <ArrowUpRight className="h-3 w-3" />
              </Link>
              <span className="text-[11px] text-[var(--ink-faint)] group-open:hidden">Show ▾</span>
              <span className="hidden text-[11px] text-[var(--ink-faint)] group-open:inline">Hide ▴</span>
            </div>
          </summary>
          {upcomingCalls.length === 0 ? (
            <p className="py-3 text-xs text-[var(--ink-muted)]">No upcoming protocol calls scheduled.</p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] eyebrow">
                    <th className="w-8 py-1.5 text-left">#</th>
                    <th className="w-24 py-1.5 text-left">Date</th>
                    <th className="py-1.5 text-left">Call</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {upcomingCalls.slice(0, 8).map((c, idx) => (
                    <tr key={`${c.series}-${c.callNumber}-${idx}`} className="hover:bg-[var(--surface-2)]">
                      <td className="py-1.5 font-mono text-[var(--ink-faint)]">{idx + 1}</td>
                      <td className="py-1.5 font-mono text-[var(--ink-muted)]">{c.occursOn || "TBD"}</td>
                      <td className="py-1.5 text-[var(--ink)]">{c.title || `${c.series} #${c.callNumber}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </details>
      </div>
    </section>
  );
}

function Kpi({
  icon: Icon,
  accent,
  label,
  value,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  label: string;
  value: number | undefined;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col justify-between px-3 py-3 transition-colors hover:bg-[var(--surface-2)]"
    >
      <div className="flex items-center justify-between">
        <span className="eyebrow">{label}</span>
        <Icon className={`h-3.5 w-3.5 ${accent}`} />
      </div>
      <p className="mt-1.5 font-serif text-2xl font-bold tabular-nums text-[var(--ink)]">
        {value == null ? "0" : value.toLocaleString()}
      </p>
    </Link>
  );
}
