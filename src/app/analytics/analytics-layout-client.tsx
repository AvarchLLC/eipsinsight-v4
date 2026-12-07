"use client";

import React, { createContext, useContext, useState, useMemo, useCallback, Suspense } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Calendar, Database, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { InlineBrandLoader } from "@/components/inline-brand-loader";

// ─── Export Helper Functions ─────────────────────────────────────

/**
 * Convert array of objects to CSV string
 */
function jsonToCSV(data: Record<string, unknown>[]): string {
  if (data.length === 0) return "";

  // Get headers from first object
  const headers = Object.keys(data[0]);
  const headerRow = headers.map(h => `"${h}"`).join(",");

  // Create data rows
  const dataRows = data.map(row =>
    headers.map(header => {
      const value = row[header];
      if (value === null || value === undefined) return '""';
      const stringValue = String(value).replace(/"/g, '""');
      return `"${stringValue}"`;
    }).join(",")
  );

  return [headerRow, ...dataRows].join("\n");
}

/**
 * Trigger file download
 */
function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

type TimeRange = "7d" | "15d" | "30d" | "90d" | "1y" | "this_month" | "all" | "custom";
type RepoFilter = "all" | "eips" | "ercs" | "rips";
type SnapshotMode = "live" | "snapshot";

interface AnalyticsContextValue {
  timeRange: TimeRange;
  repoFilter: RepoFilter;
  snapshotMode: SnapshotMode;
  customFromMonth: string;
  customToMonth: string;
  customFromDate: string;
  customToDate: string;
  setTimeRange: (range: TimeRange) => void;
  setRepoFilter: (repo: RepoFilter) => void;
  setSnapshotMode: (mode: SnapshotMode) => void;
  setCustomFromMonth: (month: string) => void;
  setCustomToMonth: (month: string) => void;
  exportData: (format: "csv" | "json") => void;
}

const AnalyticsContext = createContext<AnalyticsContextValue | undefined>(undefined);

export function useAnalytics() {
  const context = useContext(AnalyticsContext);
  if (!context) {
    throw new Error("useAnalytics must be used within AnalyticsLayout");
  }
  return context;
}

/**
 * Hook for child pages to handle export events
 * @param data - Function that returns the data to export
 * @param filename - Base filename (without extension)
 */
export function useAnalyticsExport(
  data: () => Record<string, unknown>[],
  filename: string
) {
  React.useEffect(() => {
    const handleExport = (event: Event) => {
      const customEvent = event as CustomEvent<{
        format: "csv" | "json";
        timeRange: string;
        repoFilter: string;
        snapshotMode: string;
      }>;
      
      const { format } = customEvent.detail;
      const exportData = data();

      if (exportData.length === 0) {
        console.warn("No data to export");
        toast.error("No data available to export");
        return;
      }

      const timestamp = new Date().toISOString().split("T")[0];
      const fullFilename = `${filename}-${timestamp}.${format}`;

      if (format === "csv") {
        const csv = jsonToCSV(exportData);
        downloadFile(csv, fullFilename, "text/csv");
      } else {
        const json = JSON.stringify(exportData, null, 2);
        downloadFile(json, fullFilename, "application/json");
      }

      toast.success(`${format.toUpperCase()} export started`, {
        description: fullFilename,
      });
    };

    window.addEventListener("analytics-export", handleExport);
    return () => window.removeEventListener("analytics-export", handleExport);
  }, [data, filename]);
}

export const timeRangeOptions: { value: TimeRange; label: string }[] = [
  { value: "this_month", label: "This month" },
  { value: "7d", label: "Last 7 days" },
  { value: "15d", label: "Last 15 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "1y", label: "Last year" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom" },
];

const repoOptions: { value: RepoFilter; label: string }[] = [
  { value: "all", label: "All Repositories" },
  { value: "eips", label: "EIPs" },
  { value: "ercs", label: "ERCs" },
  { value: "rips", label: "RIPs" },
];

// ─── View switcher (grouped segmented tabs) ──────────────────────
// "Activity" = the data-heavy /analytics/* views (time-range + repo aware).
// "Insights" = the editorial /insights/* views (period-driven, no controls).
type TabDef = { label: string; href: string };

const ACTIVITY_TABS: TabDef[] = [
  { label: "EIPs", href: "/analytics/eips" },
  { label: "PRs", href: "/analytics/prs" },
  { label: "Editors", href: "/analytics/editors" },
  { label: "Reviewers", href: "/analytics/reviewers" },
  { label: "Authors", href: "/analytics/authors" },
  { label: "Contributors", href: "/analytics/contributors" },
  { label: "Issues", href: "/analytics/issues" },
];

const INSIGHTS_TABS: TabDef[] = [
  { label: "Weekly", href: "/insights/weekly" },
  { label: "Monthly", href: "/insights" },
  { label: "Custom (Timeline)", href: "/insights/custom" },
];

function isInsightsPath(pathname: string | null): boolean {
  return Boolean(pathname && pathname.startsWith("/insights"));
}

function tabActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  // "Monthly" owns the /insights root plus its dynamic drilldowns
  // (/insights/[year]/[month], /insights/review/[year]) — but not the
  // sibling weekly/custom/commentary routes.
  if (href === "/insights") {
    return (
      pathname === "/insights" ||
      (pathname.startsWith("/insights/") &&
        !pathname.startsWith("/insights/weekly") &&
        !pathname.startsWith("/insights/custom") &&
        !pathname.startsWith("/insights/commentary"))
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function TabGroup({
  label,
  tabs,
  pathname,
}: {
  label: string;
  tabs: TabDef[];
  pathname: string | null;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="mr-0.5 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        {tabs.map((t) => {
          const active = tabActive(pathname, t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function AnalyticsLayoutInner({
  children,
  embedded = false,
  embeddedBare = false,
  embeddedTitle,
  embeddedSubtitle,
}: {
  children: React.ReactNode;
  embedded?: boolean;
  /** Provider + children only — the page renders its own filter bar. */
  embeddedBare?: boolean;
  embeddedTitle?: string;
  embeddedSubtitle?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [timeRange, setTimeRangeState] = useState<TimeRange>(
    (searchParams.get("range") as TimeRange) || "all"
  );
  const [repoFilter, setRepoFilterState] = useState<RepoFilter>(
    (searchParams.get("repo") as RepoFilter) || "all"
  );
  const [snapshotMode, setSnapshotModeState] = useState<SnapshotMode>(
    (searchParams.get("snapshot") as SnapshotMode) || "live"
  );
  const [customFromMonth, setCustomFromMonthState] = useState<string>(
    searchParams.get("fromMonth") || ""
  );
  const [customToMonth, setCustomToMonthState] = useState<string>(
    searchParams.get("toMonth") || ""
  );

  const [customFromDate, setCustomFromDateState] = useState<string>(
    searchParams.get("fromDate") || (searchParams.get("fromMonth") ? `${searchParams.get("fromMonth")}-01` : "")
  );
  const [customToDate, setCustomToDateState] = useState<string>(
    searchParams.get("toDate") || (searchParams.get("toMonth") ? `${searchParams.get("toMonth")}-28` : "")
  );

  const [localFromDate, setLocalFromDate] = useState<string>(
    searchParams.get("fromDate") || (searchParams.get("fromMonth") ? `${searchParams.get("fromMonth")}-01` : "")
  );
  const [localToDate, setLocalToDate] = useState<string>(
    searchParams.get("toDate") || (searchParams.get("toMonth") ? `${searchParams.get("toMonth")}-28` : "")
  );

  // Sync local day-level inputs only when customFromMonth/customToMonth changes externally
  // (e.g. from child page month pickers), never on every keystroke of localFromDate/localToDate.
  React.useEffect(() => {
    if (customFromMonth) {
      setLocalFromDate((prev) => (prev.startsWith(customFromMonth) ? prev : `${customFromMonth}-01`));
    }
  }, [customFromMonth]);

  React.useEffect(() => {
    if (customToMonth) {
      setLocalToDate((prev) => (prev.startsWith(customToMonth) ? prev : `${customToMonth}-28`));
    }
  }, [customToMonth]);

  const handleApplyCustomRange = useCallback(() => {
    if (!localFromDate || !localToDate) {
      toast.error("Please select both start and end dates");
      return;
    }
    if (localFromDate > localToDate) {
      toast.error("Start date cannot be after end date");
      return;
    }

    const fromMonth = localFromDate.slice(0, 7);
    const toMonth = localToDate.slice(0, 7);
    setCustomFromMonthState(fromMonth);
    setCustomToMonthState(toMonth);
    setCustomFromDateState(localFromDate);
    setCustomToDateState(localToDate);

    const params = new URLSearchParams(searchParams.toString());
    params.set("range", "custom");
    params.set("fromDate", localFromDate);
    params.set("toDate", localToDate);
    params.set("fromMonth", fromMonth);
    params.set("toMonth", toMonth);
    router.replace(`${pathname}?${params.toString()}`);

    toast.success("Date range applied");
  }, [localFromDate, localToDate, searchParams, router, pathname]);

  const setTimeRange = useCallback((range: TimeRange) => {
    setTimeRangeState(range);
    const params = new URLSearchParams(searchParams.toString());
    if (range === "all") {
      params.delete("range");
    } else {
      params.set("range", range);
    }
    router.replace(`${pathname}?${params.toString()}`);
  }, [searchParams, router, pathname]);

  const setCustomFromMonth = useCallback((month: string) => {
    setCustomFromMonthState(month);
    const params = new URLSearchParams(searchParams.toString());
    if (!month) params.delete("fromMonth");
    else params.set("fromMonth", month);
    router.replace(`${pathname}?${params.toString()}`);
  }, [searchParams, router, pathname]);

  const setCustomToMonth = useCallback((month: string) => {
    setCustomToMonthState(month);
    const params = new URLSearchParams(searchParams.toString());
    if (!month) params.delete("toMonth");
    else params.set("toMonth", month);
    router.replace(`${pathname}?${params.toString()}`);
  }, [searchParams, router, pathname]);

  const setRepoFilter = useCallback((repo: RepoFilter) => {
    setRepoFilterState(repo);
    const params = new URLSearchParams(searchParams.toString());
    if (repo === "all") {
      params.delete("repo");
    } else {
      params.set("repo", repo);
    }
    router.replace(`${pathname}?${params.toString()}`);
  }, [searchParams, router, pathname]);

  const setSnapshotMode = useCallback((mode: SnapshotMode) => {
    setSnapshotModeState(mode);
    const params = new URLSearchParams(searchParams.toString());
    if (mode === "live") {
      params.delete("snapshot");
    } else {
      params.set("snapshot", mode);
    }
    router.replace(`${pathname}?${params.toString()}`);
  }, [searchParams, router, pathname]);

  const exportData = useCallback((format: "csv" | "json") => {
    // Dispatch custom event that child pages can listen to
    const event = new CustomEvent('analytics-export', {
      detail: { format, timeRange, repoFilter, snapshotMode }
    });
    window.dispatchEvent(event);

    // Also log for debugging
    console.log(`Export triggered: ${format}`, { timeRange, repoFilter, snapshotMode });
  }, [timeRange, repoFilter, snapshotMode]);

  const contextValue = useMemo(
    () => ({
      timeRange,
      repoFilter,
      snapshotMode,
      customFromMonth,
      customToMonth,
      customFromDate,
      customToDate,
      setTimeRange,
      setRepoFilter,
      setSnapshotMode,
      setCustomFromMonth,
      setCustomToMonth,
      exportData,
    }),
    [
      timeRange,
      repoFilter,
      snapshotMode,
      customFromMonth,
      customToMonth,
      customFromDate,
      customToDate,
      setTimeRange,
      setRepoFilter,
      setSnapshotMode,
      setCustomFromMonth,
      setCustomToMonth,
      exportData,
    ]
  );

  const onInsights = isInsightsPath(pathname);
  // The PR page owns a multi-select repo control, so the shared single-repo
  // dropdown is suppressed there (both standalone and embedded).
  const hideRepo = pathname === "/analytics/prs" || pathname.endsWith("/officehours/prs");

  const pageTitle = useMemo(() => {
    if (onInsights) {
      if (pathname?.startsWith("/insights/weekly")) return "This Week in EIPs";
      if (pathname?.startsWith("/insights/commentary")) return "Editorial Commentary";
      return "Monthly Analysis";
    }
    const seg = pathname?.split("/").filter(Boolean) || [];
    const last = seg[seg.length - 1];
    const titles: Record<string, string> = {
      eips: "EIP Analytics",
      prs: "PR Analytics",
      issues: "Issues Analytics",
      editors: "Editors",
      reviewers: "Reviewers",
      authors: "Authors",
      contributors: "Contributors",
    };
    return titles[last] || "Analytics";
  }, [pathname, onInsights]);

  const pageSubtitle = useMemo(() => {
    if (pageTitle === "This Week in EIPs") return "The last seven days of EIP, ERC, and RIP activity.";
    if (pageTitle === "Monthly Analysis") return "Month-by-month status movements, velocity, and highlights.";
    if (pageTitle === "Editorial Commentary") return "Editor notes and analysis on governance and proposals.";
    if (pageTitle === "EIP Analytics")
      return "A high-level overview of Ethereum Standards by type, status, and lifecycle progress.";
    if (pageTitle === "PR Analytics") return "Pull request activity and merge trends.";
    if (pageTitle === "Issues Analytics") return "Open issues tracking and activity analytics.";
    return "Data-driven insights into Ethereum standards";
  }, [pageTitle]);

  const controls = (
    <div className="flex flex-wrap items-center gap-2.5">
      {/* Time Range */}
      <div className="relative flex h-8 items-center rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] pl-2.5 pr-2 transition-colors hover:border-[var(--ink)]">
        <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        <select
          value={timeRange}
          onChange={(e) => setTimeRange(e.target.value as TimeRange)}
          style={{ backgroundImage: "none", border: "none", backgroundColor: "transparent", boxShadow: "none" }}
          className="h-full cursor-pointer appearance-none pl-1.5 pr-6 text-xs font-medium text-[var(--ink)] outline-none"
        >
          {timeRangeOptions.map((opt) => (
            <option key={opt.value} value={opt.value} className="bg-[var(--surface)] text-[var(--ink)]">
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[var(--ink-muted)]" />
      </div>

      {timeRange === "custom" && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] p-1">
          <span className="px-1 text-[11px] font-medium text-[var(--ink-muted)]">From:</span>
          <input
            type="date"
            value={localFromDate}
            onChange={(e) => setLocalFromDate(e.target.value)}
            className="h-7 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2 text-xs text-[var(--ink)] outline-none"
            aria-label="Custom range start date"
          />
          <span className="px-1 text-[11px] font-medium text-[var(--ink-muted)]">To:</span>
          <input
            type="date"
            value={localToDate}
            onChange={(e) => setLocalToDate(e.target.value)}
            className="h-7 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2 text-xs text-[var(--ink)] outline-none"
            aria-label="Custom range end date"
          />
          <button
            type="button"
            onClick={handleApplyCustomRange}
            className="inline-flex h-7 items-center justify-center rounded-[var(--l-radius-control)] bg-[var(--ink)] px-2.5 text-xs font-medium text-[var(--paper)] transition-all hover:opacity-90"
          >
            Apply
          </button>
        </div>
      )}

      {/* Repo Filter — hidden on the PR page, which owns a multi-select */}
      {!hideRepo && (
        <div className="relative flex h-8 items-center rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] pl-2.5 pr-2 transition-colors hover:border-[var(--ink)]">
          <Database className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
          <select
            value={repoFilter}
            onChange={(e) => setRepoFilter(e.target.value as RepoFilter)}
            style={{ backgroundImage: "none", border: "none", backgroundColor: "transparent", boxShadow: "none" }}
            className="h-full cursor-pointer appearance-none pl-1.5 pr-6 text-xs font-medium text-[var(--ink)] outline-none"
          >
            {repoOptions.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[var(--surface)] text-[var(--ink)]">
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[var(--ink-muted)]" />
        </div>
      )}
    </div>
  );

  // Embedded: just the provider + a compact controls bar, so an analytics page
  // can live as a tab inside another hub (e.g. Office Hours) without the full
  // analytics chrome (title, tab bar, page wrapper).
  if (embedded && embeddedBare) {
    return <AnalyticsContext.Provider value={contextValue}>{children}</AnalyticsContext.Provider>;
  }

  if (embedded) {
    return (
      <AnalyticsContext.Provider value={contextValue}>
        <div data-ledger className="space-y-4 text-[var(--ink)]">
          <div className="flex flex-col gap-3 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
            {(embeddedTitle || embeddedSubtitle) && (
              <div className="min-w-0">
                {embeddedTitle && <p className="text-sm font-semibold text-[var(--ink)]">{embeddedTitle}</p>}
                {embeddedSubtitle && <p className="text-[11px] text-[var(--ink-muted)]">{embeddedSubtitle}</p>}
              </div>
            )}
            <div className="sm:ml-auto">{controls}</div>
          </div>
          <main className="min-w-0">{children}</main>
        </div>
      </AnalyticsContext.Provider>
    );
  }

  return (
    <AnalyticsContext.Provider value={contextValue}>
      <div data-ledger className="min-h-screen bg-[var(--paper)] text-[var(--ink)]">
        {/* Single merged header — not sticky */}
        <div className="border-b border-[var(--border)] bg-[var(--surface)]">
          <div className="mx-auto w-full px-3 py-5 sm:px-4 lg:px-5 xl:px-6">
            {/* Full header (title + controls) only on Activity views. Insights
                pages render their own bespoke headers, so the shell shows just
                the tab bar there to avoid a duplicate title. */}
            {!onInsights && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                {/* Title */}
                <h1 className="font-serif text-2xl font-normal tracking-tight text-[var(--ink)] sm:text-3xl">
                  {pageTitle}
                </h1>

                {/* Controls — Activity views only (this block isn't rendered on
                    Insights routes). Time-range + repo filters. */}
                {controls}
              </div>
              {pageSubtitle && (
                <p className="w-full text-sm text-muted-foreground">
                  {pageSubtitle}
                </p>
              )}
            </div>
            )}

            {/* View switcher — grouped segmented tabs (Insights · Activity) */}
            <div className={cn("flex flex-wrap items-center gap-x-5 gap-y-2 overflow-x-auto", !onInsights && "mt-4")}>
              <TabGroup label="Insights" tabs={INSIGHTS_TABS} pathname={pathname} />
              <span className="hidden h-4 w-px shrink-0 bg-border sm:block" aria-hidden />
              <TabGroup label="Activity" tabs={ACTIVITY_TABS} pathname={pathname} />
            </div>
          </div>
        </div>

        <div className={onInsights ? "w-full" : "mx-auto w-full px-3 pb-6 pt-1 sm:px-4 lg:px-5 xl:px-6"}>
          <main className="min-w-0">{children}</main>
        </div>
      </div>
    </AnalyticsContext.Provider>
  );
}

export default function AnalyticsLayout({
  children,
  embedded = false,
  embeddedBare = false,
  embeddedTitle,
  embeddedSubtitle,
}: {
  children: React.ReactNode;
  /** When true, render only the provider + time-range/repo controls (no title,
      tab bar, or full-page chrome), so an analytics page can be dropped into
      another hub as a tab. */
  embedded?: boolean;
  /** With `embedded`, render provider + children only (the page owns its filters). */
  embeddedBare?: boolean;
  embeddedTitle?: string;
  embeddedSubtitle?: string;
}) {
  return (
    <Suspense
      fallback={
        <div className={embedded ? "py-8" : "min-h-screen bg-background"}>
          <InlineBrandLoader size="md" label="Loading analytics..." />
        </div>
      }
    >
      <AnalyticsLayoutInner embedded={embedded} embeddedBare={embeddedBare} embeddedTitle={embeddedTitle} embeddedSubtitle={embeddedSubtitle}>
        {children}
      </AnalyticsLayoutInner>
    </Suspense>
  );
}
