"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import ReactECharts from "echarts-for-react";
import {
  ArrowUpRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  GitMerge,
  GitPullRequest,
  Link2,
  Search,
  Users,
} from "lucide-react";
import { client } from "@/lib/orpc";
import { resolveChartSeries } from "@/lib/chart-colors";
import { chartTooltip, CHART_TOOLTIP_BORDER, CHART_TOOLTIP_FG } from "@/lib/chart-theme";
import { PageHead } from "@/components/ledger/page-head";
import { SectionHead } from "@/components/ledger/section-head";
import { LedgerBadge } from "@/components/ledger/badge";
import { CountUp } from "@/components/ledger/count-up";
import { ChartWatermark } from "@/components/chart-watermark";
import { ChartFooter } from "@/components/chart-footer";
import { InlineBrandLoader } from "@/components/inline-brand-loader";
import { OFFICE_HOUR_MEETINGS } from "@/data/office-hour-meetings.generated";
import { EIPIP_MEETINGS } from "@/data/eipip-meetings.generated";
import { CALL_SERIES } from "@/data/call-series";

type YearInReviewData = Awaited<ReturnType<typeof client.insights.getYearInReview>>;

const STATUS_COLORS: Record<string, string> = {
  Draft: "#64748b",
  Review: "#f59e0b",
  "Last Call": "#f97316",
  Final: "#10b981",
  Living: "#06b6d4",
  Stagnant: "#9ca3af",
  Withdrawn: "#ef4444",
};

const PAGE_SIZE = 5;

function actorAvatar(actor: string): string {
  const clean = actor.trim();
  if (/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(clean)) {
    return `https://github.com/${clean}.png?size=64`;
  }
  return "";
}

function proposalHref(repo: string, num: number): string {
  if (repo === "ercs") return `/erc/${num}`;
  if (repo === "rips") return `/rip/${num}`;
  return `/eip/${num}`;
}

function proposalPrefix(repo: string): string {
  if (repo === "ercs") return "ERC";
  if (repo === "rips") return "RIP";
  return "EIP";
}

function CopyAnchorButton({ anchor, label }: { anchor: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    try {
      const url = `${window.location.origin}${window.location.pathname}#${anchor}`;
      navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy link to ${label}`}
      title={copied ? "Link copied" : `Copy link to ${label}`}
      className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
    </button>
  );
}

export default function YearInReviewClient({ year }: { year: number }) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [data, setData] = useState<YearInReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & pagination
  const [finalQuery, setFinalQuery] = useState("");
  const [finalCategory, setFinalCategory] = useState<string>("ALL");
  const [finalPage, setFinalPage] = useState(1);
  const [contribPage, setContribPage] = useState(1);
  const [decisionPage, setDecisionPage] = useState(1);
  const [prPage, setPrPage] = useState(1);

  const currentYear = new Date().getFullYear();
  const quickYears = useMemo(
    () => Array.from({ length: 5 }, (_, i) => currentYear - i).filter((y) => y >= 2015),
    [currentYear]
  );
  const allYears = useMemo(
    () => Array.from({ length: currentYear - 2015 + 1 }, (_, i) => currentYear - i),
    [currentYear]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    client.insights
      .getYearInReview({ year })
      .then((res) => {
        if (!active) return;
        setData(res);
        setFinalPage(1);
        setContribPage(1);
        setDecisionPage(1);
        setPrPage(1);
      })
      .catch((err) => {
        if (!active) return;
        console.error("Failed to load year in review:", err);
        setError("Unable to load annual review data right now.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [year]);

  // Governance calls filtered for the selected year
  const governanceCalls = useMemo(() => {
    const prefix = `${year}-`;
    const officeHours = OFFICE_HOUR_MEETINGS.filter((m) => m.dateISO.startsWith(prefix));
    const eipip = EIPIP_MEETINGS.filter(
      (m) => m.dateISO.startsWith(prefix) && !m.title.includes(String(year + 1))
    );
    const totalCfis = eipip.reduce((acc, m) => acc + (m.cfiCount || 0), 0);
    return {
      officeHoursCount: officeHours.length,
      officeHoursRange:
        officeHours.length > 0
          ? `#${officeHours[officeHours.length - 1].meeting}–#${officeHours[0].meeting}`
          : null,
      eipipCount: eipip.length,
      eipipRange:
        eipip.length > 0
          ? `#${eipip[eipip.length - 1].meeting}–#${eipip[0].meeting}`
          : null,
      totalCfis,
    };
  }, [year]);

  // Filtered finalized proposals
  const filteredFinalized = useMemo(() => {
    if (!data) return [];
    const q = finalQuery.trim().toLowerCase();
    return data.finalizedProposals.filter((p) => {
      if (finalCategory !== "ALL" && p.category.toLowerCase() !== finalCategory.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        String(p.eipNumber).includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [data, finalQuery, finalCategory]);

  const finalTotalPages = Math.max(1, Math.ceil(filteredFinalized.length / PAGE_SIZE));
  const pagedFinalized = filteredFinalized.slice(
    (finalPage - 1) * PAGE_SIZE,
    finalPage * PAGE_SIZE
  );

  const contribTotalPages = useMemo(
    () => Math.max(1, Math.ceil((data?.topAuthors.length || 0) / PAGE_SIZE)),
    [data]
  );
  const pagedContributors = useMemo(
    () =>
      (data?.topAuthors || []).slice(
        (contribPage - 1) * PAGE_SIZE,
        contribPage * PAGE_SIZE
      ),
    [data, contribPage]
  );

  const decisionTotalPages = useMemo(
    () => Math.max(1, Math.ceil((data?.recentKeyDecisions?.length || 0) / PAGE_SIZE)),
    [data]
  );
  const pagedDecisions = useMemo(
    () =>
      (data?.recentKeyDecisions || []).slice(
        (decisionPage - 1) * PAGE_SIZE,
        decisionPage * PAGE_SIZE
      ),
    [data, decisionPage]
  );

  const prTotalPages = useMemo(
    () => Math.max(1, Math.ceil((data?.topDiscussedPrs?.length || 0) / PAGE_SIZE)),
    [data]
  );
  const pagedPrs = useMemo(
    () =>
      (data?.topDiscussedPrs || []).slice(
        (prPage - 1) * PAGE_SIZE,
        prPage * PAGE_SIZE
      ),
    [data, prPage]
  );

  const chartPalette = useMemo(() => {
    const resolved = resolveChartSeries();
    return resolved.length > 0
      ? resolved
      : ["#2563eb", "#10b981", "#06b6d4", "#f59e0b", "#ec4899", "#8b5cf6"];
  }, [resolvedTheme]);

  // ECharts option: Monthly Lifecycle Movement + Created line
  const monthlyChartOption = useMemo(() => {
    if (!data) return {};
    const months = data.monthlyActivity.map((m) => m.month);
    return {
      tooltip: {
        ...chartTooltip,
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      legend: {
        bottom: 0,
        textStyle: { color: CHART_TOOLTIP_FG, fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      grid: { top: 24, left: 38, right: 16, bottom: 42 },
      xAxis: {
        type: "category",
        data: months,
        axisLine: { lineStyle: { color: CHART_TOOLTIP_BORDER } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: CHART_TOOLTIP_BORDER, type: "dashed" } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      series: [
        {
          name: "Draft",
          type: "bar",
          stack: "lifecycle",
          data: data.monthlyActivity.map((m) => m.draft),
          itemStyle: { color: STATUS_COLORS.Draft },
        },
        {
          name: "Review",
          type: "bar",
          stack: "lifecycle",
          data: data.monthlyActivity.map((m) => m.review),
          itemStyle: { color: STATUS_COLORS.Review },
        },
        {
          name: "Last Call",
          type: "bar",
          stack: "lifecycle",
          data: data.monthlyActivity.map((m) => m.lastCall),
          itemStyle: { color: STATUS_COLORS["Last Call"] },
        },
        {
          name: "Final",
          type: "bar",
          stack: "lifecycle",
          data: data.monthlyActivity.map((m) => m.final),
          itemStyle: { color: STATUS_COLORS.Final, borderRadius: [3, 3, 0, 0] },
        },
        {
          name: "New Created",
          type: "line",
          smooth: true,
          symbolSize: 6,
          data: data.monthlyActivity.map((m) => m.count),
          itemStyle: { color: chartPalette[0] },
          lineStyle: { width: 2.5, type: "dashed", color: chartPalette[0] },
        },
      ],
    };
  }, [data, chartPalette]);

  // ECharts option: Category Breakdown horizontal bar
  const categoryChartOption = useMemo(() => {
    if (!data) return {};
    const sorted = [...data.categoryBreakdown].sort((a, b) => a.count - b.count);
    return {
      tooltip: {
        ...chartTooltip,
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      grid: { top: 10, left: 96, right: 24, bottom: 24 },
      xAxis: {
        type: "value",
        splitLine: { lineStyle: { color: CHART_TOOLTIP_BORDER, type: "dashed" } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      yAxis: {
        type: "category",
        data: sorted.map((c) => c.category),
        axisLine: { lineStyle: { color: CHART_TOOLTIP_BORDER } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      series: [
        {
          name: "Proposals",
          type: "bar",
          barMaxWidth: 22,
          data: sorted.map((c, idx) => ({
            value: c.count,
            itemStyle: {
              color: chartPalette[idx % chartPalette.length],
              borderRadius: [0, 4, 4, 0],
            },
          })),
        },
      ],
    };
  }, [data, chartPalette]);

  // ECharts option: Monthly PR Throughput
  const prChartOption = useMemo(() => {
    if (!data?.monthlyPrActivity) return {};
    const months = data.monthlyPrActivity.map((m) => m.month);
    return {
      tooltip: {
        ...chartTooltip,
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      legend: {
        bottom: 0,
        textStyle: { color: CHART_TOOLTIP_FG, fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      grid: { top: 20, left: 42, right: 16, bottom: 42 },
      xAxis: {
        type: "category",
        data: months,
        axisLine: { lineStyle: { color: CHART_TOOLTIP_BORDER } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: CHART_TOOLTIP_BORDER, type: "dashed" } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      series: [
        {
          name: "PRs Opened",
          type: "bar",
          barMaxWidth: 18,
          data: data.monthlyPrActivity.map((m) => m.opened),
          itemStyle: { color: chartPalette[0], borderRadius: [3, 3, 0, 0] },
        },
        {
          name: "PRs Merged",
          type: "bar",
          barMaxWidth: 18,
          data: data.monthlyPrActivity.map((m) => m.merged),
          itemStyle: { color: STATUS_COLORS.Final, borderRadius: [3, 3, 0, 0] },
        },
        {
          name: "Closed Unmerged",
          type: "line",
          smooth: true,
          symbolSize: 5,
          data: data.monthlyPrActivity.map((m) => m.closedUnmerged),
          itemStyle: { color: STATUS_COLORS.Withdrawn },
          lineStyle: { width: 2, type: "dashed", color: STATUS_COLORS.Withdrawn },
        },
      ],
    };
  }, [data, chartPalette]);

  const handleDownloadCsv = () => {
    if (!data) return;
    const rows: string[] = [
      `EIPsInsight ${year} Year in Review`,
      `Proposals Created,${data.proposedCount}`,
      `Proposals Finalized,${data.finalizedCount}`,
      `Status Transitions,${data.totalStatusTransitions}`,
      `PRs Opened,${data.prsOpened}`,
      `PRs Merged,${data.prsMerged}`,
      `Active Contributors,${data.activeContributors}`,
      `Protocol Calls,${data.protocolCallsCount}`,
      "",
      "Finalized Proposals",
      "Number,Title,Category,Repo,Finalized At",
      ...data.finalizedProposals.map(
        (p) =>
          `${proposalPrefix(p.repo)}-${p.eipNumber},"${p.title.replaceAll('"', '""')}",${p.category},${p.repo},${p.finalizedAt}`
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `eipsinsight-${year}-review.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const finalizedCategories = useMemo(() => {
    if (!data) return ["ALL"];
    const set = new Set(data.finalizedProposals.map((p) => p.category));
    return ["ALL", ...Array.from(set)];
  }, [data]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <InlineBrandLoader size="md" label={`Loading ${year} annual review...`} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="wrap py-16 text-center">
        <h1 className="t-h2 text-foreground">{year} Year in Review</h1>
        <p className="mt-3 text-sm text-[var(--ink-muted)]">{error}</p>
      </div>
    );
  }

  const isEmpty =
    !data ||
    (data.proposedCount === 0 &&
      data.finalizedCount === 0 &&
      data.totalStatusTransitions === 0 &&
      data.prsOpened === 0 &&
      data.protocolCallsCount === 0);

  return (
    <div className="pb-16">
      <PageHead
        eyebrow={`Insights · Annual Review · ${year}`}
        title={`${year} Year in Review`}
        lead={`Ethereum standards proposals, lifecycle transitions, pull request throughput, editorial reviews, and governance calls across ${year}.`}
      >
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {quickYears.map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => router.push(`/insights/review/${y}`)}
                className={`cursor-pointer rounded-[var(--l-radius-control)] border px-2.5 py-1 font-mono text-xs transition-colors ${
                  y === year
                    ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                    : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                }`}
              >
                {y}
              </button>
            ))}
            <select
              aria-label="Select earlier year"
              value={year}
              onChange={(e) => router.push(`/insights/review/${e.target.value}`)}
              className="cursor-pointer rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 font-mono text-xs text-[var(--ink)]"
            >
              {allYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {!isEmpty && (
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 font-mono text-xs text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          )}
        </div>
      </PageHead>

      {isEmpty ? (
        <div className="wrap py-16 text-center">
          <h2 className="t-h2">No Recorded Activity for {year}</h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            No proposals, status events, or pull requests were indexed for {year}. Try selecting another year above.
          </p>
        </div>
      ) : (
        <div className="wrap space-y-12 pt-8">
          {/* Executive KPI Strip */}
          <section aria-label="Annual summary metrics">
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--border)] sm:grid-cols-3 lg:grid-cols-7">
              {[
                { label: "Proposals Created", value: data.proposedCount, sub: "New EIPs & ERCs" },
                { label: "Finalized", value: data.finalizedCount, sub: "Reached Final" },
                { label: "Status Transitions", value: data.totalStatusTransitions, sub: "Lifecycle moves" },
                { label: "PRs Opened", value: data.prsOpened, sub: "Across all repos" },
                { label: "PRs Merged", value: data.prsMerged, sub: "Landed in main" },
                { label: "Active Contributors", value: data.activeContributors, sub: "Distinct actors" },
                { label: "Protocol Calls", value: data.protocolCallsCount, sub: "ACD & breakouts" },
              ].map((kpi) => (
                <div key={kpi.label} className="bg-[var(--surface)] p-4">
                  <p className="eyebrow text-[10px]">{kpi.label}</p>
                  <div className="mt-2 text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
                    <CountUp to={kpi.value} />
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">{kpi.sub}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Section 01: Pipeline & Lifecycle */}
          <section id="pipeline" className="scroll-mt-20">
            <SectionHead
              eyebrow="01 · Pipeline & Lifecycle"
              title="Proposal Velocity & Category Split"
              description={`Month-by-month status transitions and new proposals created across ${year}.`}
              action={<CopyAnchorButton anchor="pipeline" label="Pipeline & Lifecycle" />}
            />

            <div className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-2">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink)]">
                      Monthly Lifecycle Movement ({year})
                    </h3>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Stacked status transitions (Draft, Review, Last Call, Final) vs. new proposals created
                    </p>
                  </div>
                </div>
                <div className="relative h-[300px] w-full">
                  <ReactECharts
                    option={monthlyChartOption}
                    style={{ height: "100%", width: "100%" }}
                    opts={{ renderer: "svg" }}
                    notMerge
                  />
                  <ChartWatermark position="center" />
                </div>
                <ChartFooter />
              </div>

              <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  New Proposals by Category
                </h3>
                <p className="mb-3 text-xs text-[var(--ink-muted)]">
                  Distribution of {data.proposedCount} proposals created in {year}
                </p>
                <div className="relative h-[220px] w-full">
                  <ReactECharts
                    option={categoryChartOption}
                    style={{ height: "100%", width: "100%" }}
                    opts={{ renderer: "svg" }}
                    notMerge
                  />
                  <ChartWatermark position="center" />
                </div>

                {/* Status Transition Chips */}
                <div className="mt-4 border-t border-[var(--border)] pt-3">
                  <p className="eyebrow mb-2 text-[10px]">All {year} Status Transitions</p>
                  <div className="flex flex-wrap gap-1.5">
                    {data.statusBreakdown.map((s) => (
                      <div
                        key={s.status}
                        className="inline-flex items-center gap-1.5 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1"
                      >
                        <LedgerBadge token={s.status} label={s.status} />
                        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                          {s.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Repo Breakdown Table */}
            <div className="mt-6 overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  Repository Breakdown ({year})
                </h3>
                <span className="font-mono text-xs text-[var(--ink-muted)]">
                  EIPs · ERCs · RIPs
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                    <tr>
                      <th className="px-5 py-2.5">Repository</th>
                      <th className="px-4 py-2.5 text-right">Proposals Created</th>
                      <th className="px-4 py-2.5 text-right">PRs Opened</th>
                      <th className="px-4 py-2.5 text-right">PRs Merged</th>
                      <th className="px-4 py-2.5 text-right">Closed Unmerged</th>
                      <th className="px-5 py-2.5 text-right">Currently Open</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {data.repoBreakdown.map((r) => (
                      <tr key={r.repo} className="hover:bg-[var(--surface-2)]/60">
                        <td className="px-5 py-3 font-mono text-xs font-semibold text-[var(--ink)]">
                          {r.label}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {r.proposalsCreated.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {r.prsOpened.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {r.prsMerged.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                          {r.prsClosedUnmerged.toLocaleString()}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums">
                          {r.prsOpenNow.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Section 02: Finalized Proposals */}
          <section id="finalized" className="scroll-mt-20">
            <SectionHead
              eyebrow="02 · Finalized Standards"
              title={`Proposals Finalized in ${year}`}
              description={`${data.finalizedCount} distinct proposals reached Final status during ${year}.`}
              action={<CopyAnchorButton anchor="finalized" label="Finalized Proposals" />}
            />

            <div className="overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {finalizedCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setFinalCategory(cat);
                        setFinalPage(1);
                      }}
                      className={`cursor-pointer rounded-[var(--l-radius-control)] border px-2.5 py-1 font-mono text-xs transition-colors ${
                        finalCategory === cat
                          ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                          : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
                  <input
                    type="text"
                    value={finalQuery}
                    onChange={(e) => {
                      setFinalQuery(e.target.value);
                      setFinalPage(1);
                    }}
                    placeholder="Filter #, title..."
                    className="h-8 w-48 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] pl-8 pr-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                    <tr>
                      <th className="w-12 px-5 py-2.5">#</th>
                      <th className="px-4 py-2.5">Proposal</th>
                      <th className="px-4 py-2.5">Title</th>
                      <th className="px-4 py-2.5">Category</th>
                      <th className="px-5 py-2.5 text-right">Finalized</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {pagedFinalized.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                          No finalized proposals match this filter.
                        </td>
                      </tr>
                    ) : (
                      pagedFinalized.map((p, idx) => (
                        <tr key={`${p.repo}-${p.eipNumber}`} className="hover:bg-[var(--surface-2)]/60">
                          <td className="px-5 py-3 font-mono text-xs text-[var(--ink-muted)]">
                            {(finalPage - 1) * PAGE_SIZE + idx + 1}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-semibold">
                            <Link
                              href={proposalHref(p.repo, p.eipNumber)}
                              className="inline-flex items-center gap-1 text-[var(--brand)] hover:underline"
                            >
                              {proposalPrefix(p.repo)}-{p.eipNumber}
                              <ArrowUpRight className="h-3 w-3" />
                            </Link>
                          </td>
                          <td className="max-w-md truncate px-4 py-3 text-sm text-[var(--ink)]">
                            {p.title}
                          </td>
                          <td className="px-4 py-3">
                            <LedgerBadge token={p.category} label={p.category} />
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                            {p.finalizedAt}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {filteredFinalized.length > PAGE_SIZE && (
                <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-2.5 font-mono text-xs text-[var(--ink-muted)]">
                  <span>
                    Showing {(finalPage - 1) * PAGE_SIZE + 1}–
                    {Math.min(finalPage * PAGE_SIZE, filteredFinalized.length)} of{" "}
                    {filteredFinalized.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={finalPage <= 1}
                      onClick={() => setFinalPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span>
                      {finalPage} / {finalTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={finalPage >= finalTotalPages}
                      onClick={() => setFinalPage((p) => Math.min(finalTotalPages, p + 1))}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 03: Editorial, Reviewer & Contributor Activity */}
          <section id="contributors" className="scroll-mt-20 space-y-6">
            <SectionHead
              eyebrow="03 · Editors, Reviewers & Contributors"
              title="Editorial Reviews, Reviewers & Active Contributors"
              description="Canonical editor throughput, associate editor & reviewer activity, and top active contributors."
              action={<CopyAnchorButton anchor="contributors" label="Editors, Reviewers & Contributors" />}
            />

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Canonical Editors */}
              <div className="overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
                  <div className="flex items-center gap-2">
                    <GitPullRequest className="h-4 w-4 text-[var(--brand)]" />
                    <h3 className="text-sm font-semibold text-[var(--ink)]">
                      Canonical Editors ({year})
                    </h3>
                  </div>
                  <Link
                    href="/analytics/editors"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] hover:underline"
                  >
                    Full Analytics <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                      <tr>
                        <th className="px-5 py-2.5">Editor</th>
                        <th className="px-3 py-2.5 text-right">Reviews</th>
                        <th className="px-3 py-2.5 text-right">Comments</th>
                        <th className="px-3 py-2.5 text-right">Commits</th>
                        <th className="px-5 py-2.5 text-right">Closures</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {data.editorActivity.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                            No editor activity recorded for {year}.
                          </td>
                        </tr>
                      ) : (
                        data.editorActivity.slice(0, 6).map((ed) => (
                          <tr key={ed.actor} className="hover:bg-[var(--surface-2)]/60">
                            <td className="px-5 py-2.5">
                              <Link
                                href={`/contributors/${encodeURIComponent(ed.actor)}`}
                                className="flex items-center gap-2.5 hover:underline"
                              >
                                {actorAvatar(ed.actor) ? (
                                  <img
                                    src={actorAvatar(ed.actor)}
                                    alt={ed.actor}
                                    className="h-6 w-6 rounded-full border border-[var(--border)]"
                                  />
                                ) : (
                                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--surface-2)] font-mono text-[10px]">
                                    {ed.actor.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <span className="font-mono text-xs font-medium text-[var(--ink)]">
                                  {ed.actor}
                                </span>
                              </Link>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                              {ed.reviewed}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                              {ed.commented}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                              {ed.committed}
                            </td>
                            <td className="px-5 py-2.5 text-right font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                              {ed.closed}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Reviewers & Associate Editors */}
              <div className="overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[var(--brand)]" />
                    <h3 className="text-sm font-semibold text-[var(--ink)]">
                      Reviewers & Associate Editors ({year})
                    </h3>
                  </div>
                  <Link
                    href="/analytics/reviewers"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] hover:underline"
                  >
                    Reviewers Hub <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                      <tr>
                        <th className="px-5 py-2.5">Reviewer</th>
                        <th className="px-3 py-2.5">Role</th>
                        <th className="px-3 py-2.5 text-right">Reviews</th>
                        <th className="px-3 py-2.5 text-right">Comments</th>
                        <th className="px-5 py-2.5 text-right">Commits</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {!data.reviewerActivity || data.reviewerActivity.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                            No reviewer activity recorded for {year}.
                          </td>
                        </tr>
                      ) : (
                        data.reviewerActivity.slice(0, 6).map((rev) => (
                          <tr key={`${rev.actor}-${rev.role}`} className="hover:bg-[var(--surface-2)]/60">
                            <td className="px-5 py-2.5">
                              <Link
                                href={`/contributors/${encodeURIComponent(rev.actor)}`}
                                className="flex items-center gap-2.5 hover:underline"
                              >
                                {actorAvatar(rev.actor) ? (
                                  <img
                                    src={actorAvatar(rev.actor)}
                                    alt={rev.actor}
                                    className="h-6 w-6 rounded-full border border-[var(--border)]"
                                  />
                                ) : (
                                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--surface-2)] font-mono text-[10px]">
                                    {rev.actor.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <span className="font-mono text-xs font-medium text-[var(--ink)]">
                                  {rev.actor}
                                </span>
                              </Link>
                            </td>
                            <td className="px-3 py-2.5">
                              <LedgerBadge
                                token={rev.role === "ASSOCIATE_EDITOR" ? "associate-editor" : "reviewer"}
                                label={rev.role === "ASSOCIATE_EDITOR" ? "Associate" : "Reviewer"}
                              />
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                              {rev.reviewed}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                              {rev.commented}
                            </td>
                            <td className="px-5 py-2.5 text-right font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                              {rev.committed}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Top Contributors (Paginated 5 per page) */}
            <div className="overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[var(--brand)]" />
                    <h3 className="text-sm font-semibold text-[var(--ink)]">
                      Top Active Contributors ({year})
                    </h3>
                  </div>
                  <Link
                    href="/contributors"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] hover:underline"
                  >
                    Directory <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                      <tr>
                        <th className="w-10 px-5 py-2.5">#</th>
                        <th className="px-3 py-2.5">Contributor</th>
                        <th className="px-3 py-2.5 text-right">Reviews</th>
                        <th className="px-3 py-2.5 text-right">Commits</th>
                        <th className="px-5 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {pagedContributors.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                            No contributor activity recorded for {year}.
                          </td>
                        </tr>
                      ) : (
                        pagedContributors.map((c, idx) => (
                          <tr key={c.actor} className="hover:bg-[var(--surface-2)]/60">
                            <td className="px-5 py-2.5 font-mono text-xs text-[var(--ink-muted)]">
                              {(contribPage - 1) * PAGE_SIZE + idx + 1}
                            </td>
                            <td className="px-3 py-2.5">
                              <Link
                                href={`/contributors/${encodeURIComponent(c.actor)}`}
                                className="flex items-center gap-2.5 hover:underline"
                              >
                                {actorAvatar(c.actor) ? (
                                  <img
                                    src={actorAvatar(c.actor)}
                                    alt={c.actor}
                                    className="h-6 w-6 rounded-full border border-[var(--border)]"
                                  />
                                ) : (
                                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--surface-2)] font-mono text-[10px]">
                                    {c.actor.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <span className="font-mono text-xs font-medium text-[var(--ink)]">
                                  {c.actor}
                                </span>
                              </Link>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                              {c.reviewed}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                              {c.committed}
                            </td>
                            <td className="px-5 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                              {c.activity.toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {data.topAuthors.length > PAGE_SIZE && (
                  <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-2.5 font-mono text-xs text-[var(--ink-muted)]">
                    <span>
                      Page {contribPage} / {contribTotalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={contribPage <= 1}
                        onClick={() => setContribPage((p) => Math.max(1, p - 1))}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={contribPage >= contribTotalPages}
                        onClick={() => setContribPage((p) => Math.min(contribTotalPages, p + 1))}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
            </div>
          </section>

          {/* Section 04: Protocol Calls & Governance */}
          <section id="governance" className="scroll-mt-20 space-y-6">
            <SectionHead
              eyebrow="04 · Protocol Calls & Governance"
              title={`Calls, Decisions & Upgrades (${year})`}
              description={`${data.protocolCallsCount} indexed protocol calls alongside EIP Editing Office Hours, EIPIP governance meetings, and ACD upgrade scope.`}
              action={<CopyAnchorButton anchor="governance" label="Protocol Calls & Governance" />}
            />

            {/* Protocol Calls by Series */}
            {data.protocolCallsBySeries.length > 0 && (
              <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink)]">
                      Protocol Calls by Series ({year})
                    </h3>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {data.protocolCallsCount} calls across {data.protocolCallsBySeries.length} working groups & core series
                    </p>
                  </div>
                  <Link
                    href="/calls"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] hover:underline"
                  >
                    Open Protocol Calls Hub <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="flex flex-wrap gap-2">
                  {data.protocolCallsBySeries.map((s) => {
                    const meta = CALL_SERIES[s.series];
                    return (
                      <Link
                        key={s.series}
                        href={`/calls/${encodeURIComponent(s.series)}`}
                        className="inline-flex items-center gap-2 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 transition-colors hover:border-[var(--brand)]"
                      >
                        <LedgerBadge
                          token={meta?.token || "standards"}
                          label={meta?.short || s.series.toUpperCase()}
                        />
                        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                          {s.count}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Recent Key Decisions from Protocol Calls */}
            {data.recentKeyDecisions.length > 0 && (
              <div className="overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
                  <h3 className="text-sm font-semibold text-[var(--ink)]">
                    Key Protocol Call Decisions ({year})
                  </h3>
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    Latest {data.recentKeyDecisions.length} calls with recorded decisions
                  </span>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {pagedDecisions.map((item) => {
                    const meta = CALL_SERIES[item.series];
                    const decisionsArr = Array.isArray(item.keyDecisions)
                      ? item.keyDecisions
                      : [];
                    const firstDecision =
                      typeof decisionsArr[0] === "string"
                        ? decisionsArr[0]
                        : decisionsArr[0] && typeof decisionsArr[0] === "object"
                          ? String(
                              (decisionsArr[0] as Record<string, unknown>).summary ??
                                (decisionsArr[0] as Record<string, unknown>).decision ??
                                (decisionsArr[0] as Record<string, unknown>).text ??
                                ""
                            )
                          : "";
                    const callHref = item.callNumber
                      ? `/calls/${encodeURIComponent(item.series)}/${encodeURIComponent(item.callNumber)}`
                      : `/calls/${encodeURIComponent(item.series)}`;

                    return (
                      <Link
                        key={`${item.series}-${item.callNumber}-${item.occurredOn}`}
                        href={callHref}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-[var(--surface-2)]/60"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <LedgerBadge
                              token={meta?.token || "standards"}
                              label={`${meta?.short || item.series.toUpperCase()}${item.callNumber ? ` #${item.callNumber}` : ""}`}
                            />
                            <span className="text-xs font-medium text-[var(--ink)]">
                              {item.displayName || meta?.label || item.series}
                            </span>
                            {decisionsArr.length > 0 && (
                              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                                · {decisionsArr.length} decision{decisionsArr.length === 1 ? "" : "s"}
                              </span>
                            )}
                          </div>
                          {firstDecision && (
                            <p className="line-clamp-1 text-xs text-[var(--ink-muted)]">
                              {firstDecision}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 font-mono text-xs text-[var(--ink-muted)]">
                          <span>{item.occurredOn}</span>
                          <ArrowUpRight className="h-3.5 w-3.5 text-[var(--brand)]" />
                        </div>
                      </Link>
                    );
                  })}
                </div>
                {data.recentKeyDecisions.length > PAGE_SIZE && (
                  <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-2.5 font-mono text-xs text-[var(--ink-muted)]">
                    <span>
                      Page {decisionPage} / {decisionTotalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={decisionPage <= 1}
                        onClick={() => setDecisionPage((p) => Math.max(1, p - 1))}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={decisionPage >= decisionTotalPages}
                        onClick={() => setDecisionPage((p) => Math.min(decisionTotalPages, p + 1))}
                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-3">
              <Link
                href="/officehours"
                className="group rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--brand)]"
              >
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-[10px]">EIP Editing Office Hours</span>
                  <Calendar className="h-4 w-4 text-[var(--brand)]" />
                </div>
                <div className="mt-3 text-3xl font-bold font-mono tabular-nums text-[var(--ink)]">
                  {governanceCalls.officeHoursCount}
                </div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  {governanceCalls.officeHoursRange
                    ? `Sessions ${governanceCalls.officeHoursRange} in ${year}`
                    : `View all Office Hours sessions`}
                </p>
                <span className="mt-4 inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] group-hover:underline">
                  Open Office Hours Hub <ArrowUpRight className="h-3 w-3" />
                </span>
              </Link>

              <Link
                href="/eipip"
                className="group rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--brand)]"
              >
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-[10px]">EIPIP Governance Meetings</span>
                  <GitMerge className="h-4 w-4 text-[var(--brand)]" />
                </div>
                <div className="mt-3 text-3xl font-bold font-mono tabular-nums text-[var(--ink)]">
                  {governanceCalls.eipipCount}
                </div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  {governanceCalls.eipipRange
                    ? `Calls ${governanceCalls.eipipRange} · ${governanceCalls.totalCfis} CFIs tracked`
                    : `Explore EIPIP attendance & decisions`}
                </p>
                <span className="mt-4 inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] group-hover:underline">
                  Open EIPIP Hub <ArrowUpRight className="h-3 w-3" />
                </span>
              </Link>

              <Link
                href="/upgrade/acd-scope"
                className="group rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--brand)]"
              >
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-[10px]">Network Upgrades</span>
                  <ArrowUpRight className="h-4 w-4 text-[var(--brand)]" />
                </div>
                <div className="mt-3 text-xl font-bold text-[var(--ink)]">
                  ACD-Confirmed Scope
                </div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Track Glamsterdam, Hegotá, and Izar upgrade inclusion & consensus status.
                </p>
                <span className="mt-4 inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] group-hover:underline">
                  View Upgrade Scope <ArrowUpRight className="h-3 w-3" />
                </span>
              </Link>
            </div>
          </section>

          {/* Section 05: Pull Requests & Issues */}
          <section id="prs" className="scroll-mt-20 space-y-6">
            <SectionHead
              eyebrow="05 · Pull Requests & Issues"
              title={`PR Throughput, Merge Velocity & Issues (${year})`}
              description={`Monthly pull request flow, median time to merge, and most discussed PRs across EIPs, ERCs, and RIPs.`}
              action={<CopyAnchorButton anchor="prs" label="Pull Requests & Issues" />}
            />

            {/* PR Velocity & Issues Strip */}
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--border)] sm:grid-cols-4">
              <div className="bg-[var(--surface)] p-4">
                <p className="eyebrow text-[10px]">Median Time to Merge</p>
                <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
                  {data.prVelocity?.medianHoursToMerge != null
                    ? data.prVelocity.medianHoursToMerge >= 48
                      ? `${(data.prVelocity.medianHoursToMerge / 24).toFixed(1)}d`
                      : `${data.prVelocity.medianHoursToMerge}h`
                    : "—"}
                </div>
                <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                  Created → Merged ({year})
                </p>
              </div>
              <div className="bg-[var(--surface)] p-4">
                <p className="eyebrow text-[10px]">Merged Commits</p>
                <div className="mt-2 text-2xl font-bold text-[var(--ink)]">
                  <CountUp to={data.prVelocity?.totalCommitsMerged || 0} />
                </div>
                <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                  Across merged PRs
                </p>
              </div>
              <div className="bg-[var(--surface)] p-4">
                <p className="eyebrow text-[10px]">PR Reviews & Comments</p>
                <div className="mt-2 text-2xl font-bold text-[var(--ink)]">
                  <CountUp
                    to={(data.prVelocity?.totalReviewsOnPrs || 0) + (data.prVelocity?.totalCommentsOnPrs || 0)}
                  />
                </div>
                <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                  {(data.prVelocity?.totalReviewsOnPrs || 0).toLocaleString()} reviews ·{" "}
                  {(data.prVelocity?.totalCommentsOnPrs || 0).toLocaleString()} comments
                </p>
              </div>
              <div className="bg-[var(--surface)] p-4">
                <p className="eyebrow text-[10px]">Issues Opened / Closed</p>
                <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
                  {(data.issuesStats?.opened || 0).toLocaleString()} /{" "}
                  {(data.issuesStats?.closed || 0).toLocaleString()}
                </div>
                <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                  Repo issue tracker ({year})
                </p>
              </div>
            </div>

            {/* Monthly PR Throughput Chart */}
            <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ink)]">
                    Monthly Pull Request Throughput ({year})
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    PRs opened vs. merged vs. closed unmerged by month
                  </p>
                </div>
                <Link
                  href="/analytics/prs"
                  className="inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] hover:underline"
                >
                  Open PR Analytics <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="relative h-[280px] w-full">
                <ReactECharts
                  option={prChartOption}
                  style={{ height: "100%", width: "100%" }}
                  opts={{ renderer: "svg" }}
                  notMerge
                />
                <ChartWatermark position="center" />
              </div>
              <ChartFooter />
            </div>

            {/* Most Discussed PRs Table (5 rows/page) */}
            <div className="overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  Most Discussed Pull Requests ({year})
                </h3>
                <Link
                  href="/tools/board"
                  className="inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] hover:underline"
                >
                  PR Board <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                    <tr>
                      <th className="w-10 px-5 py-2.5">#</th>
                      <th className="px-4 py-2.5">PR</th>
                      <th className="px-4 py-2.5">Title</th>
                      <th className="px-4 py-2.5">Repo</th>
                      <th className="px-4 py-2.5">State</th>
                      <th className="px-4 py-2.5 text-right">Reviews</th>
                      <th className="px-5 py-2.5 text-right">Comments</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {pagedPrs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                          No pull requests indexed for {year}.
                        </td>
                      </tr>
                    ) : (
                      pagedPrs.map((pr, idx) => {
                        const ghRepo =
                          pr.repo === "ercs" ? "ERCs" : pr.repo === "rips" ? "RIPs" : "EIPs";
                        const ghUrl = `https://github.com/ethereum/${ghRepo}/pull/${pr.prNumber}`;
                        return (
                          <tr key={`${pr.repo}-${pr.prNumber}`} className="hover:bg-[var(--surface-2)]/60">
                            <td className="px-5 py-3 font-mono text-xs text-[var(--ink-muted)]">
                              {(prPage - 1) * PAGE_SIZE + idx + 1}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs font-semibold">
                              <a
                                href={ghUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[var(--brand)] hover:underline"
                              >
                                #{pr.prNumber}
                                <ArrowUpRight className="h-3 w-3" />
                              </a>
                            </td>
                            <td className="max-w-md truncate px-4 py-3 text-sm text-[var(--ink)]">
                              {pr.title}
                            </td>
                            <td className="px-4 py-3">
                              <LedgerBadge
                                token={pr.repo === "ercs" ? "erc" : pr.repo === "rips" ? "rip" : "core"}
                                label={ghRepo}
                              />
                            </td>
                            <td className="px-4 py-3">
                              <LedgerBadge
                                token={
                                  pr.state === "merged"
                                    ? "final"
                                    : pr.state === "closed"
                                      ? "withdrawn"
                                      : "review"
                                }
                                label={pr.state}
                              />
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                              {pr.numReviews}
                            </td>
                            <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                              {pr.numComments}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {(data.topDiscussedPrs?.length || 0) > PAGE_SIZE && (
                <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-2.5 font-mono text-xs text-[var(--ink-muted)]">
                  <span>
                    Page {prPage} / {prTotalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={prPage <= 1}
                      onClick={() => setPrPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={prPage >= prTotalPages}
                      onClick={() => setPrPage((p) => Math.min(prTotalPages, p + 1))}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--l-radius-control)] border border-[var(--border)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
