"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import ReactECharts from "echarts-for-react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  GitMerge,
  PhoneCall,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { client } from "@/lib/orpc";
import { InlineBrandLoader } from "@/components/inline-brand-loader";
import { PageHead } from "@/components/ledger/page-head";
import { LedgerBadge } from "@/components/ledger/badge";
import { ChartWatermark } from "@/components/chart-watermark";
import { ChartFooter } from "@/components/chart-footer";
import { chartTooltip, CHART_TOOLTIP_BORDER, CHART_TOOLTIP_FG } from "@/lib/chart-theme";

type WeeklyData = Awaited<ReturnType<typeof client.dashboard.getWeeklyRecap>>;
type LeaderboardRow = {
  actor: string;
  totalActions: number;
  prsReviewed: number;
  prsMerged: number;
  prsCreated: number;
  comments: number;
};

const RANGE_OPTIONS = [
  { days: 7, label: "7 days" },
  { days: 15, label: "15 days" },
  { days: 30, label: "30 days" },
];

const PAGE_SIZE = 5;

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function actorAvatarImage(actor: string): string {
  const clean = actor.trim();
  if (/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(clean)) {
    return `https://github.com/${clean}.png`;
  }
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(clean)}&background=1e293b&color=f8fafc&size=48`;
}

function buildNarrative(data: WeeklyData, days: number): string {
  const parts: string[] = [];
  if (data.newProposals.length) parts.push(plural(data.newProposals.length, "new proposal"));
  if (data.statusChanges.length) parts.push(plural(data.statusChanges.length, "status change"));
  if (data.mergedPRs.length) parts.push(`${plural(data.mergedPRs.length, "PR")} merged`);
  if (data.editorActions.length) parts.push(plural(data.editorActions.length, "editor action"));
  if (data.recentCalls.length) parts.push(plural(data.recentCalls.length, "protocol call"));

  if (parts.length === 0) return `Quiet ${days} days with no recorded proposal, PR, or call activity.`;

  const last = parts.pop();
  const list = parts.length ? `${parts.join(", ")} and ${last}` : last;
  return `Over the last ${days} days: ${list}.`;
}

function csvEscape(v: string | number | null | undefined) {
  return `"${String(v ?? "").replace(/"/g, '""')}"`;
}

export default function WeeklyStoryPage() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme !== "light";
  const chartInk = isDark ? "#f1f5f9" : "#1e293b";
  const chartInkMuted = isDark ? "#cbd5e1" : "#475569";
  const chartInkFaint = isDark ? "#94a3b8" : "#64748b";
  const chartBorder = isDark ? "#273035" : "#e2e8f0";

  const [days, setDays] = useState(7);
  const [data, setData] = useState<WeeklyData | null>(null);
  const [editors, setEditors] = useState<LeaderboardRow[]>([]);
  const [reviewers, setReviewers] = useState<LeaderboardRow[]>([]);
  const [peopleTab, setPeopleTab] = useState<"editors" | "reviewers">("editors");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusPage, setStatusPage] = useState(1);
  const [newPage, setNewPage] = useState(1);
  const [prPage, setPrPage] = useState(1);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setStatusPage(1);
    setNewPage(1);
    setPrPage(1);

    const toDate = new Date().toISOString().slice(0, 10);
    const fromDate = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

    Promise.all([
      client.dashboard.getWeeklyRecap({ days }),
      client.explore.getLeaderboard({ role: "EDITOR", repo: "all", from: fromDate, to: toDate, sortBy: "actions", sortDir: "desc", limit: 10 }).catch(() => ({ items: [] })),
      client.explore.getLeaderboard({ role: "REVIEWER", repo: "all", from: fromDate, to: toDate, sortBy: "actions", sortDir: "desc", limit: 10 }).catch(() => ({ items: [] })),
    ])
      .then(([d, edRes, revRes]) => {
        if (cancelled) return;
        setData(d);
        setEditors((edRes?.items ?? []) as LeaderboardRow[]);
        setReviewers((revRes?.items ?? []) as LeaderboardRow[]);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the weekly digest.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [days]);

  const activity = useMemo(() => {
    if (!data) return [];
    return [
      { label: "New proposals", value: data.newProposals.length, color: "#0ea5e9" },
      { label: "Status changes", value: data.statusChanges.length, color: "#10b981" },
      { label: "PRs merged", value: data.mergedPRs.length, color: "#8b5cf6" },
      { label: "Editor actions", value: data.editorActions.length, color: "#f59e0b" },
    ];
  }, [data]);

  const activityOption = useMemo(() => {
    return {
      backgroundColor: "transparent",
      tooltip: chartTooltip({ trigger: "axis", axisPointer: { type: "shadow" } }),
      grid: { left: 120, right: 28, top: 16, bottom: 24 },
      xAxis: {
        type: "value",
        minInterval: 1,
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: [...activity].reverse().map((a) => a.label),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: chartBorder } },
        axisLabel: { color: chartInk, fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barWidth: 16,
          data: [...activity].reverse().map((a) => ({
            value: a.value,
            itemStyle: { color: a.color, borderRadius: [0, 4, 4, 0] },
          })),
          label: {
            show: true,
            position: "right",
            color: chartInkMuted,
            fontSize: 11,
          },
        },
      ],
    };
  }, [activity, chartInk, chartInkMuted, chartInkFaint, chartBorder]);

  const activePeopleList = peopleTab === "editors" ? editors : reviewers;

  const peopleOption = useMemo(() => {
    const top = [...activePeopleList].slice(0, 8).reverse();
    return {
      backgroundColor: "transparent",
      tooltip: chartTooltip({
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params: Array<{ seriesName: string; value: number; color: string; dataIndex: number }>) => {
          const idx = params[0]?.dataIndex ?? 0;
          const row = top[idx];
          const total = row?.totalActions ?? 0;
          return [
            `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">` +
              `<img src="${actorAvatarImage(row?.actor ?? "")}" alt="" style="width:20px;height:20px;border-radius:9999px;object-fit:cover;border:1px solid ${CHART_TOOLTIP_BORDER}" />` +
              `<span style="font-weight:600;color:${CHART_TOOLTIP_FG}">@${row?.actor ?? ""}</span>` +
            `</div>`,
            ...params.map((p) => `<span style="display:inline-block;margin-right:8px;color:${p.color}">●</span>${p.seriesName}: <b>${Number(p.value || 0)}</b>`),
            `<div style="margin-top:6px;padding-top:6px;border-top:1px solid ${CHART_TOOLTIP_BORDER}">Total actions: <b>${total}</b></div>`,
          ].join("<br/>");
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
      grid: { left: 145, right: 26, top: 32, bottom: 24 },
      xAxis: {
        type: "value",
        minInterval: 1,
        axisLabel: { color: chartInkFaint, fontSize: 11 },
        splitLine: { lineStyle: { color: chartBorder, type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: top.map((p) => p.actor),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: chartBorder } },
        axisLabel: {
          color: chartInk,
          fontSize: 11,
          margin: 10,
          formatter: (value: string) => {
            const idx = top.findIndex((p) => p.actor === value);
            return `{a${idx}|}  ${value}`;
          },
          rich: Object.fromEntries(
            top.map((p, i) => [
              `a${i}`,
              {
                height: 18,
                width: 18,
                borderRadius: 9,
                backgroundColor: { image: actorAvatarImage(p.actor) },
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
          barWidth: 14,
          data: top.map((p) => p.prsReviewed),
          itemStyle: { color: "#10b981" },
        },
        {
          name: "Merged",
          type: "bar",
          stack: "actions",
          barWidth: 14,
          data: top.map((p) => p.prsMerged),
          itemStyle: { color: "#0ea5e9" },
        },
        {
          name: "Comments",
          type: "bar",
          stack: "actions",
          barWidth: 14,
          data: top.map((p) => p.comments),
          itemStyle: { color: "#f59e0b" },
        },
        {
          name: "Other",
          type: "bar",
          stack: "actions",
          barWidth: 14,
          data: top.map((p) => Math.max(0, p.totalActions - p.prsReviewed - p.prsMerged - p.comments)),
          itemStyle: { color: "#64748b", borderRadius: [0, 4, 4, 0] },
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
  }, [activePeopleList, chartInk, chartInkMuted, chartInkFaint, chartBorder]);

  const exportWeeklyCsv = () => {
    if (!data) return;
    const lines: string[] = [];
    lines.push("SECTION,Weekly Summary");
    lines.push(["window_days", "new_proposals", "status_changes", "prs_merged", "editor_actions", "protocol_calls"].join(","));
    lines.push([days, data.newProposals.length, data.statusChanges.length, data.mergedPRs.length, data.editorActions.length, data.recentCalls.length].map(csvEscape).join(","));
    lines.push("");

    lines.push("SECTION,Status Changes");
    lines.push(["#", "eip_number", "title", "from", "to"].join(","));
    data.statusChanges.forEach((sc, i) => {
      lines.push([i + 1, `EIP-${sc.number}`, sc.title, sc.from || "", sc.to].map(csvEscape).join(","));
    });
    lines.push("");

    lines.push("SECTION,Freshly Proposed");
    lines.push(["#", "eip_number", "title", "category", "status"].join(","));
    data.newProposals.forEach((p, i) => {
      lines.push([i + 1, `EIP-${p.number}`, p.title, p.category || "", p.status].map(csvEscape).join(","));
    });
    lines.push("");

    lines.push("SECTION,Merged PRs");
    lines.push(["#", "pr_number", "title", "author"].join(","));
    data.mergedPRs.forEach((pr, i) => {
      lines.push([i + 1, `#${pr.number}`, pr.title, pr.author || ""].map(csvEscape).join(","));
    });

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `eipsinsight-weekly-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasActivity = activity.some((a) => a.value > 0);

  return (
    <div data-ledger className="min-h-screen bg-[var(--paper)] pb-14 text-[var(--ink)]">
      <PageHead
        eyebrow="WEEKLY DIGEST"
        title="This Week in EIPs"
        lead={
          loading || !data
            ? "Movement across proposals, pull requests, editors, and protocol calls."
            : buildNarrative(data, days)
        }
      >
        {data && (
          <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-[var(--ink-muted)]">
            <span>
              <strong className="text-[var(--ink)]">{data.newProposals.length}</strong> new proposals
            </span>
            <span className="text-[var(--border-strong)]">·</span>
            <span>
              <strong className="text-[var(--ink)]">{data.statusChanges.length}</strong> status changes
            </span>
            <span className="text-[var(--border-strong)]">·</span>
            <span>
              <strong className="text-[var(--ink)]">{data.mergedPRs.length}</strong> PRs merged
            </span>
          </div>
        )}
      </PageHead>

      <div className="wrap space-y-6 pt-6">
        {/* Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                data-active={days === opt.days ? "true" : undefined}
                onClick={() => setDays(opt.days)}
                className="chip cursor-pointer"
              >
                Last {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={exportWeeklyCsv}
            disabled={!data}
            title="Download CSV"
            aria-label="Download CSV"
            className="btn btn-primary h-8 w-8 shrink-0 cursor-pointer p-0 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="flex min-h-[280px] items-center justify-center rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
            <InlineBrandLoader size="sm" label="Assembling weekly digest..." />
          </div>
        ) : error || !data ? (
          <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-12 text-center text-sm text-[var(--ink-muted)]">
            {error ?? "No data available."}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Hairline-divided KPI strip + Collapsible Calls */}
            <section className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-4">
                <p className="eyebrow">Period in review</p>
                <h2 className="dec-title mt-1 text-lg font-semibold text-[var(--ink)]">Last {days} days</h2>
              </div>

              <div className="grid grid-cols-2 divide-y divide-[var(--border)] border-y border-[var(--border)] sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
                <WeeklyKpi icon={FileText} label="New proposals" value={data.newProposals.length} href="#freshly-proposed" />
                <WeeklyKpi icon={TrendingUp} label="Status changes" value={data.statusChanges.length} href="#proposals-moving" />
                <WeeklyKpi icon={GitMerge} label="PRs merged" value={data.mergedPRs.length} href="#merged-prs" />
                <WeeklyKpi icon={ShieldCheck} label="Editor actions" value={data.editorActions.length} href="#weekly-people" />
                <WeeklyKpi icon={PhoneCall} label="Protocol calls" value={data.recentCalls.length} href="/calls" />
              </div>

              {(data.recentCalls.length > 0 || data.upcomingCalls.length > 0) && (
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <details className="group border-b border-[var(--border)] pb-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                        <PhoneCall className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
                        Recent protocol calls
                        <span className="chip font-mono text-[10px]">{data.recentCalls.length}</span>
                      </span>
                      <div className="flex items-center gap-3">
                        <Link href="/calls" className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--brand-strong)] hover:underline">
                          All calls <ArrowUpRight className="h-3 w-3" />
                        </Link>
                        <span className="text-[11px] text-[var(--ink-faint)] group-open:hidden">Show ▾</span>
                        <span className="hidden text-[11px] text-[var(--ink-faint)] group-open:inline">Hide ▴</span>
                      </div>
                    </summary>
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
                          {data.recentCalls.slice(0, 8).map((c, idx) => (
                            <tr key={`${c.series}-${c.number}`} className="hover:bg-[var(--surface-2)]">
                              <td className="py-1.5 font-mono text-[var(--ink-faint)]">{idx + 1}</td>
                              <td className="py-1.5 font-mono text-[var(--ink-muted)]">{c.occurredOn}</td>
                              <td className="py-1.5">
                                <Link href={`/calls/${c.series}/${c.number}`} className="text-[var(--ink)] hover:text-[var(--brand-strong)] hover:underline">
                                  {c.displayName}
                                </Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>

                  <details className="group border-b border-[var(--border)] pb-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                        <CalendarClock className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
                        Upcoming calls
                        <span className="chip font-mono text-[10px]">{data.upcomingCalls.length}</span>
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] text-[var(--ink-faint)] group-open:hidden">Show ▾</span>
                        <span className="hidden text-[11px] text-[var(--ink-faint)] group-open:inline">Hide ▴</span>
                      </div>
                    </summary>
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
                          {data.upcomingCalls.slice(0, 8).map((c, idx) => (
                            <tr key={`${c.series}-${c.callNumber}-${idx}`} className="hover:bg-[var(--surface-2)]">
                              <td className="py-1.5 font-mono text-[var(--ink-faint)]">{idx + 1}</td>
                              <td className="py-1.5 font-mono text-[var(--ink-muted)]">{c.occursOn || "TBD"}</td>
                              <td className="py-1.5 text-[var(--ink)]">{c.title || `${c.series} #${c.callNumber}`}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                </div>
              )}
            </section>

            {/* Charts Row: Activity at a glance + Editors & Reviewers */}
            <div className="grid gap-4 xl:grid-cols-12">
              {hasActivity && (
                <div className="xl:col-span-5 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="mb-3">
                    <h3 className="dec-title text-base font-semibold text-[var(--ink)]">Activity at a glance</h3>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">Summary counts across the last {days} days.</p>
                  </div>
                  <div className="relative h-[260px] border-t border-[var(--border)] pt-3">
                    <ChartWatermark position="center" />
                    <ReactECharts option={activityOption} style={{ height: "100%", width: "100%", position: "relative", zIndex: 1 }} opts={{ renderer: "svg" }} />
                  </div>
                  <ChartFooter />
                </div>
              )}

              <div id="weekly-people" className={`${hasActivity ? "xl:col-span-7" : "xl:col-span-12"} scroll-mt-24 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5`}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="dec-title text-base font-semibold text-[var(--ink)]">Editors &amp; Reviewers</h3>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">Action breakdown over the last {days} days. Click any bar to open profile.</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: "editors", label: "Editors", count: editors.length },
                        { id: "reviewers", label: "Reviewers", count: reviewers.length },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        data-active={peopleTab === t.id ? "true" : undefined}
                        onClick={() => setPeopleTab(t.id)}
                        className="chip cursor-pointer px-2.5 py-1 text-[11px] font-medium"
                      >
                        {t.label} <span className="ml-1 font-mono opacity-75">{t.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {activePeopleList.length === 0 ? (
                  <p className="border-t border-[var(--border)] pt-4 text-sm text-[var(--ink-muted)]">No {peopleTab} activity in this window.</p>
                ) : (
                  <div className="relative h-[260px] border-t border-[var(--border)] pt-3">
                    <ChartWatermark position="center" />
                    <ReactECharts
                      option={peopleOption}
                      style={{ height: "100%", width: "100%", position: "relative", zIndex: 1 }}
                      opts={{ renderer: "canvas" }}
                      onEvents={{
                        click: (params: { name?: string }) => {
                          if (params?.name) router.push(`/contributors/${encodeURIComponent(params.name)}`);
                        },
                      }}
                    />
                  </div>
                )}
                <ChartFooter />
              </div>
            </div>

            {/* Paginated 5-row Tables */}
            {data.statusChanges.length > 0 && (
              <PagedSection
                id="proposals-moving"
                title="Proposals on the move"
                total={data.statusChanges.length}
                page={statusPage}
                onPageChange={setStatusPage}
              >
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] eyebrow">
                      <th className="w-12 px-4 py-2.5 text-left">#</th>
                      <th className="px-4 py-2.5 text-left">Proposal</th>
                      <th className="px-4 py-2.5 text-left">Title</th>
                      <th className="px-4 py-2.5 text-right">Transition</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {data.statusChanges.slice((statusPage - 1) * PAGE_SIZE, statusPage * PAGE_SIZE).map((sc, idx) => (
                      <tr key={`${sc.number}-${idx}`} className="hover:bg-[var(--surface-2)]">
                        <td className="px-4 py-2.5 font-mono text-[var(--ink-faint)]">{(statusPage - 1) * PAGE_SIZE + idx + 1}</td>
                        <td className="px-4 py-2.5 font-mono">
                          <Link href={`/eip/${sc.number}`} className="font-semibold text-[var(--brand-strong)] hover:underline">
                            EIP-{sc.number}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-[var(--ink)]">{sc.title}</td>
                        <td className="px-4 py-2.5 text-right">
                          <span className="inline-flex items-center gap-1.5">
                            {sc.from && <LedgerBadge token={sc.from}>{sc.from}</LedgerBadge>}
                            <ArrowRight className="h-3 w-3 text-[var(--ink-faint)]" />
                            <LedgerBadge token={sc.to}>{sc.to}</LedgerBadge>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </PagedSection>
            )}

            {data.newProposals.length > 0 && (
              <PagedSection
                id="freshly-proposed"
                title="Freshly proposed"
                total={data.newProposals.length}
                page={newPage}
                onPageChange={setNewPage}
              >
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] eyebrow">
                      <th className="w-12 px-4 py-2.5 text-left">#</th>
                      <th className="px-4 py-2.5 text-left">Proposal</th>
                      <th className="px-4 py-2.5 text-left">Title</th>
                      <th className="px-4 py-2.5 text-right">Category / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {data.newProposals.slice((newPage - 1) * PAGE_SIZE, newPage * PAGE_SIZE).map((p, idx) => (
                      <tr key={p.number} className="hover:bg-[var(--surface-2)]">
                        <td className="px-4 py-2.5 font-mono text-[var(--ink-faint)]">{(newPage - 1) * PAGE_SIZE + idx + 1}</td>
                        <td className="px-4 py-2.5 font-mono">
                          <Link href={`/eip/${p.number}`} className="font-semibold text-[var(--brand-strong)] hover:underline">
                            EIP-{p.number}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-[var(--ink)]">{p.title}</td>
                        <td className="px-4 py-2.5 text-right">
                          <span className="inline-flex items-center gap-1.5">
                            {p.category && <span className="chip font-mono text-[10px]">{p.category}</span>}
                            <LedgerBadge token={p.status}>{p.status}</LedgerBadge>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </PagedSection>
            )}

            {data.mergedPRs.length > 0 && (
              <PagedSection
                id="merged-prs"
                title="Merged this period"
                total={data.mergedPRs.length}
                page={prPage}
                onPageChange={setPrPage}
              >
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] eyebrow">
                      <th className="w-12 px-4 py-2.5 text-left">#</th>
                      <th className="px-4 py-2.5 text-left">PR</th>
                      <th className="px-4 py-2.5 text-left">Title</th>
                      <th className="px-4 py-2.5 text-right">Author</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {data.mergedPRs.slice((prPage - 1) * PAGE_SIZE, prPage * PAGE_SIZE).map((pr, idx) => (
                      <tr key={`${pr.number}-${idx}`} className="hover:bg-[var(--surface-2)]">
                        <td className="px-4 py-2.5 font-mono text-[var(--ink-faint)]">{(prPage - 1) * PAGE_SIZE + idx + 1}</td>
                        <td className="px-4 py-2.5 font-mono font-semibold text-[var(--brand-strong)]">#{pr.number}</td>
                        <td className="px-4 py-2.5 text-[var(--ink)]">{pr.title}</td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {pr.author ? (
                            <Link href={`/contributors/${encodeURIComponent(pr.author)}`} className="text-[var(--brand-strong)] hover:underline">
                              @{pr.author}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </PagedSection>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function WeeklyKpi({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  href: string;
}) {
  return (
    <Link href={href} className="group flex flex-col justify-between px-3 py-3 transition-colors hover:bg-[var(--surface-2)]">
      <div className="flex items-center justify-between">
        <span className="eyebrow">{label}</span>
        <Icon className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
      </div>
      <p className="mt-1.5 font-serif text-2xl font-bold tabular-nums text-[var(--ink)]">
        {value.toLocaleString()}
      </p>
    </Link>
  );
}

function PagedSection({
  id,
  title,
  total,
  page,
  onPageChange,
  children,
}: {
  id: string;
  title: string;
  total: number;
  page: number;
  onPageChange: (p: number) => void;
  children: React.ReactNode;
}) {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <section id={id} className="scroll-mt-24 overflow-hidden rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <h3 className="dec-title text-base font-semibold text-[var(--ink)]">{title}</h3>
        <span className="font-mono text-xs text-[var(--ink-muted)]">{total} total</span>
      </div>
      <div className="overflow-x-auto">{children}</div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-xs text-[var(--ink-muted)]">
          <span className="font-mono">
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, page - 1))}
              disabled={page <= 1}
              className="btn h-7 w-7 p-0 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
              disabled={page >= totalPages}
              className="btn h-7 w-7 p-0 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
