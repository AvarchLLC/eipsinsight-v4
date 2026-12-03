"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronRight,
  Github,
  ArrowRight,
} from "lucide-react";
import { client } from "@/lib/orpc";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ActivityTimelineSection, type ActivityDetail } from "@/components/user/activity-timeline-section";
import { RepositoryBreakdownSection } from "@/components/user/repository-breakdown-section";
import { ContributorHeatmap } from "@/components/analytics/ContributorHeatmap";
import { InlineBrandLoader } from "@/components/inline-brand-loader";
import { SectionHead } from "@/components/ledger/section-head";
import { LedgerBadge } from "@/components/ledger/badge";
import { CountUp } from "@/components/ledger/count-up";
import { CANONICAL_EIP_EDITORS, CANONICAL_EIP_REVIEWERS, ASSOCIATE_EIP_EDITORS } from "@/data/eip-contributor-roles";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { ListFilter, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

type ActionCount = { actionType: string; count: number };
type MonthlyPoint = { month: string; total: number; actionCounts: ActionCount[] };

type InvolvedPR = {
  prNumber: number;
  repo: string | null;
  title: string | null;
  state: string | null;
  governanceState: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  mergedAt: string | null;
  closedAt: string | null;
  totalActions: number;
  actionsBreakdown: string[];
  lastOccurredAt: string;
};

type AuthoredIssue = {
  issueNumber: number;
  repo: string | null;
  title: string | null;
  state: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  closedAt: string | null;
  labels: string[];
};

type AuthoredEip = {
  eipNumber: number;
  repo: string | null;
  repoShort: string | null;
  title: string | null;
  author: string | null;
  status: string;
  type: string;
  category: string;
  createdAt: string | null;
};

type AuthoredPR = {
  prNumber: number;
  repo: string | null;
  title: string | null;
  state: string | null;
  createdAt: string | null;
  mergedAt: string | null;
  closedAt: string | null;
  updatedAt: string | null;
  labels: string[];
  governanceState: string | null;
};

type RangePreset = "7d" | "30d" | "365d" | "all" | "custom";

// Muted, editorial categorical palette driven by theme-aware tokens
// (--act-* in globals.css): medium-dark in light mode, lighter in dark mode,
// low chroma in both so it stays calm against the Ledger surfaces, never neon.
const actionColors: Record<string, string> = {
  reviewed: "var(--act-reviewed)",
  commented: "var(--act-commented)",
  issue_comment: "var(--act-issue)",
  committed: "var(--act-committed)",
  opened: "var(--act-opened)",
  status_change: "var(--act-status)",
};

// The full set of action types is larger than the semantic map above (issue_*,
// subscribed, mentioned, renamed, …). Give every action a visible muted color
// from the --act palette instead of falling back to a near-invisible ink tone.
const ACT_CYCLE = [
  "var(--act-reviewed)",
  "var(--act-commented)",
  "var(--act-issue)",
  "var(--act-committed)",
  "var(--act-opened)",
  "var(--act-status)",
];
function colorForAction(a: string): string {
  if (actionColors[a]) return actionColors[a];
  let h = 0;
  for (let i = 0; i < a.length; i++) h = (h * 31 + a.charCodeAt(i)) >>> 0;
  return ACT_CYCLE[h % ACT_CYCLE.length];
}

function prettyAction(action: string) {
  return action.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function monthLabel(month: string) {
  const [year, m] = month.split("-");
  return new Date(Number(year), Number(m) - 1, 1).toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
  });
}

function dateToIsoStart(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function dateToIsoEnd(date: Date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

function initials(name: string) {
  const bits = name.split(/\s+/).filter(Boolean);
  if (bits.length === 0) return "NA";
  if (bits.length === 1) return bits[0].slice(0, 2).toUpperCase();
  return (bits[0][0] + bits[1][0]).toUpperCase();
}

function deriveRoleSummary(data: {
  summary: { reviews: number; prsAuthored: number; eipsAuthored: number };
  leaderboard: {
    editor: { rank: number | null };
    reviewer: { rank: number | null };
  };
}) {
  const editorRank = data.leaderboard.editor.rank;
  const reviewerRank = data.leaderboard.reviewer.rank;
  if (reviewerRank && editorRank) {
    return reviewerRank < editorRank ? "Reviewer-editor" : "Editor-reviewer";
  }
  if (reviewerRank) return "Reviewer";
  if (editorRank) return "Editor";
  if (data.summary.prsAuthored > 0 || data.summary.eipsAuthored > 0) return "Contributor-author";
  return "Contributor";
}

export default function PersonProfilePage() {
  const params = useParams();
  const actorParam = decodeURIComponent(String(params.name ?? params.actor ?? "")).trim();
  const [activeTab, setActiveTab] = useState<"timeline" | "eips" | "authoredPrs" | "prs" | "issues">("timeline");
  const [rangePreset, setRangePreset] = useState<RangePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  // null = "all selected"; a Set means the explicit set the user picked.
  const [selectedActions, setSelectedActions] = useState<Set<string> | null>(null);

  const range = useMemo(() => {
    const now = new Date();
    if (rangePreset === "all") {
      return { fromIso: null as string | null, toIso: null as string | null };
    }
    if (rangePreset === "custom") {
      const fromIso = customFrom ? dateToIsoStart(new Date(customFrom)) : null;
      const toIso = customTo ? dateToIsoEnd(new Date(customTo)) : null;
      return { fromIso, toIso };
    }
    const days = rangePreset === "7d" ? 7 : rangePreset === "30d" ? 30 : 365;
    const from = new Date(now);
    from.setDate(now.getDate() - (days - 1));
    return { fromIso: dateToIsoStart(from), toIso: now.toISOString() };
  }, [rangePreset, customFrom, customTo]);

  const profileQuery = useQuery({
    queryKey: ["contributor-profile", actorParam, range.fromIso, range.toIso],
    queryFn: () =>
      client.analytics.getContributorProfile({
        actor: actorParam,
        limit: 400,
        months: 24,
        from: range.fromIso ?? undefined,
        to: range.toIso ?? undefined,
      }),
    enabled: actorParam.length > 0,
    staleTime: 60_000,
  });

  const dailyActivityQuery = useQuery({
    queryKey: ["contributor-daily-activity", actorParam, range.fromIso, range.toIso],
    queryFn: () =>
      client.analytics.getContributorDailyActivity({
        actor: actorParam,
        from: range.fromIso ?? undefined,
        to: range.toIso ?? undefined,
      }),
    enabled: actorParam.length > 0,
    staleTime: 60_000,
  });

  const data = profileQuery.data;
  const topAction = data?.actionBreakdown[0]?.actionType ?? null;
  const githubAvatar = data?.actor ? `https://github.com/${encodeURIComponent(data.actor)}.png?size=128` : undefined;
  const rangeLabel = useMemo(() => {
    if (rangePreset === "7d") return "Last 7 days";
    if (rangePreset === "30d") return "Last 30 days";
    if (rangePreset === "365d") return "Last 365 days";
    if (rangePreset === "all") return "All time";
    if (customFrom || customTo) {
      return `${customFrom || "start"} to ${customTo || "today"}`;
    }
    return "Custom range";
  }, [rangePreset, customFrom, customTo]);

  // Action-type check options drive BOTH the timeline and the breakdown.
  const allActions: string[] = (data?.actionBreakdown ?? []).map((a: ActionCount) => a.actionType);
  const activeActions = selectedActions ?? new Set(allActions);
  const toggleAction = (a: string) =>
    setSelectedActions((prev) => {
      const base = new Set(prev ?? allActions);
      if (base.has(a)) base.delete(a);
      else base.add(a);
      return base;
    });
  const filteredActionBreakdown = (data?.actionBreakdown ?? []).filter((a: ActionCount) =>
    activeActions.has(a.actionType),
  );
  // Totals per action type for the filter menu, and how many are currently shown.
  const actionCountMap = new Map<string, number>(
    (data?.actionBreakdown ?? []).map((a: ActionCount) => [a.actionType, a.count]),
  );
  const activeActionCount = allActions.filter((a) => activeActions.has(a)).length;
  // Per-action-type monthly series so the timeline can show the selected actions over time.
  const monthlyByAction = useMemo(() => {
    if (!data) return [];
    return data.monthlyActivity.map((p: MonthlyPoint) => {
      const row: Record<string, string | number> = { month: p.month, label: monthLabel(p.month), total: p.total };
      for (const ac of p.actionCounts) row[ac.actionType] = ac.count;
      return row;
    });
  }, [data]);

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const topRepo = useMemo(() => {
    if (!data?.activityDetails?.length) return "—";
    const counts = new Map<string, number>();
    for (const item of data.activityDetails as ActivityDetail[]) {
      const repo = item.repo ?? "Unknown";
      counts.set(repo, (counts.get(repo) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
  }, [data?.activityDetails]);

  const roleSummary = (() => {
    const key = actorParam.toLowerCase();
    if (CANONICAL_EIP_EDITORS.some((e) => e.toLowerCase() === key)) return "Editor";
    if (ASSOCIATE_EIP_EDITORS.some((a) => a.toLowerCase() === key)) return "Associate Editor";
    if (CANONICAL_EIP_REVIEWERS.some((r) => r.toLowerCase() === key)) return "Reviewer";
    return data ? deriveRoleSummary(data) : "Contributor";
  })();
  const profileNarrative = data
    ? `${roleSummary} with strongest ${topAction ? prettyAction(topAction).toLowerCase() : "activity"} contribution in ${rangeLabel.toLowerCase()}, mainly across ${topRepo}.`
    : "";
  const roleFlags = useMemo(() => {
    const key = actorParam.toLowerCase();
    return {
      isEditor: CANONICAL_EIP_EDITORS.some((e) => e.toLowerCase() === key),
      isAssociateEditor: ASSOCIATE_EIP_EDITORS.some((a) => a.toLowerCase() === key),
      isReviewer: CANONICAL_EIP_REVIEWERS.some((r) => r.toLowerCase() === key),
    };
  }, [actorParam]);
  const canonicalBadge = useMemo(() => {
    const { isEditor, isAssociateEditor, isReviewer } = roleFlags;
    if (isEditor && isReviewer) return "Editor & Reviewer Profile";
    if (isEditor) return "Editor Profile";
    if (isAssociateEditor) return "Associate Editor Profile";
    if (isReviewer) return "Reviewer Profile";
    return "Contributor Profile";
  }, [roleFlags]);

  if (profileQuery.isLoading) {
    return (
      <div data-ledger className="flex min-h-[420px] items-center justify-center bg-[var(--paper)]">
        <InlineBrandLoader size="md" label="Loading profile..." />
      </div>
    );
  }

  if (profileQuery.isError || !data) {
    return (
      <div data-ledger className="wrap min-h-screen bg-[var(--paper)] py-12 text-[var(--ink)]">
        <div className="card p-6">
          <p className="eyebrow mb-2 text-[var(--brand-strong)]">Error</p>
          <h1 className="t-h2 text-[var(--ink)]">Failed to load contributor profile</h1>
          <p className="t-lead mt-2 max-w-xl">
            Try again from search, or use a different handle.
          </p>
        </div>
      </div>
    );
  }

  const kpis: { label: string; value: number }[] = [
    { label: "Total activity", value: data.summary.totalActivities },
    { label: "PRs touched", value: data.summary.prsTouched },
    { label: "PRs authored", value: data.summary.prsAuthored },
    { label: "EIPs authored", value: data.summary.eipsAuthored },
  ];
  const headFacts: { k: string; v: string; mono?: boolean }[] = [
    { k: "Primary role", v: roleSummary },
    { k: "Primary action", v: topAction ? prettyAction(topAction) : "None" },
    { k: "First seen", v: data.summary.firstActivity ? new Date(data.summary.firstActivity).toLocaleDateString() : "None" },
    { k: "Last active", v: data.summary.lastActivity ? new Date(data.summary.lastActivity).toLocaleDateString() : "None" },
  ];
  const standingFacts: { k: string; v: string; mono?: boolean }[] = [
    { k: "All-time rank", v: `#${data.leaderboard.allTime.totalRank ?? "–"} / ${data.leaderboard.allTime.participants || "–"}`, mono: true },
    { k: "This month rank", v: `#${data.leaderboard.thisMonth.totalRank ?? "–"} / ${data.leaderboard.thisMonth.participants || "–"}`, mono: true },
    { k: "Peak month", v: data.peaks.topMonth ? `${monthLabel(data.peaks.topMonth.month)} (${data.peaks.topMonth.count})` : "None" },
    { k: "Top repo", v: topRepo, mono: true },
  ];
  const ruledCell = (i: number) =>
    cn(
      i % 2 === 1 && "border-l border-[var(--border)]",
      i >= 2 && "border-t border-[var(--border)] sm:border-t-0",
      i === 2 && "sm:border-l sm:border-[var(--border)]",
    );

  return (
    <div data-ledger className="min-h-screen bg-[var(--paper)] text-[var(--ink)] pb-12">
      {/* ── Masthead ─────────────────────────────────────────── */}
      <header className="masthead">
        <div className="wrap py-7 sm:py-9">
          <nav className="flex items-center gap-1.5 font-mono text-xs text-[var(--ink-faint)]" aria-label="Breadcrumb">
            <Link href="/" className="transition-colors hover:text-[var(--ink)]">Home</Link>
            <ChevronRight className="h-3 w-3" />
            <Link href="/analytics/contributors" className="transition-colors hover:text-[var(--ink)]">Contributors</Link>
            <ChevronRight className="h-3 w-3" />
            <span className="text-[var(--ink-muted)]">{data.actor}</span>
          </nav>

          <div className="mt-6 flex items-start gap-4 sm:gap-5">
            <Avatar className="h-16 w-16 shrink-0 border border-[var(--border)] bg-[var(--surface-2)]">
              <AvatarImage src={githubAvatar} alt={data.actor} />
              <AvatarFallback className="bg-[var(--surface-2)] font-mono text-sm font-semibold text-[var(--ink-muted)]">
                {initials(data.actor)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {roleFlags.isEditor && <LedgerBadge token="editor">Editor</LedgerBadge>}
                {roleFlags.isAssociateEditor && <LedgerBadge token="associate-editor">Associate Editor</LedgerBadge>}
                {roleFlags.isReviewer && <LedgerBadge token="reviewer">Reviewer</LedgerBadge>}
                {!roleFlags.isEditor && !roleFlags.isAssociateEditor && !roleFlags.isReviewer && (
                  <LedgerBadge token="standards">Contributor</LedgerBadge>
                )}
              </div>
              <h1 className="t-h1 text-[var(--ink)]">{data.actor}</h1>
              <p className="t-lead mt-3 max-w-2xl">{profileNarrative}</p>
              <a
                href={`https://github.com/${encodeURIComponent(data.actor)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline mt-4 h-9 px-3 text-xs text-[var(--ink)]"
              >
                <Github className="h-3.5 w-3.5" />
                GitHub profile
              </a>
            </div>
          </div>

          {/* Record strip */}
          <dl className="mt-7 grid grid-cols-2 border-t border-[var(--border)] sm:grid-cols-4">
            {headFacts.map((f, i) => (
              <div key={f.k} className={cn("py-4 sm:pl-6", ruledCell(i), i % 2 === 1 && "pl-4")}>
                <dt className="eyebrow">{f.k}</dt>
                <dd className={cn("mt-1.5 truncate text-sm text-[var(--ink)]", f.mono && "font-mono text-xs")}>{f.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </header>

      <div className="wrap space-y-10 pt-8">
        {/* ── KPI figure strip ───────────────────────────────── */}
        <section>
          <dl className="grid grid-cols-2 overflow-hidden rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] sm:grid-cols-4">
            {kpis.map((k, i) => (
              <div key={k.label} className={cn("p-5", ruledCell(i))}>
                <dt className="eyebrow">{k.label}</dt>
                <dd className="t-figure mt-2 text-[var(--ink)]">
                  <CountUp to={k.value} />
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ── Active window + standing ───────────────────────── */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <p className="eyebrow mb-3">Active window</p>
            <div className="flex flex-wrap items-center gap-2">
              {([
                ["7d", "Last 7 days"],
                ["30d", "Last 30 days"],
                ["365d", "Last year"],
                ["all", "All time"],
                ["custom", "Custom"],
              ] as [RangePreset, string][]).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setRangePreset(key)}
                  className="chip cursor-pointer"
                  data-active={rangePreset === key ? "true" : undefined}
                >
                  {label}
                </button>
              ))}
            </div>
            {rangePreset === "custom" && (
              <div className="mt-3 flex items-center gap-2">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--ink)]"
                />
                <span className="text-xs text-[var(--ink-faint)]">to</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--ink)]"
                />
              </div>
            )}
          </div>

          <div>
            <p className="eyebrow mb-3">Standing</p>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5">
              {standingFacts.map((f) => (
                <div key={f.k} className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] pb-2">
                  <dt className="text-xs text-[var(--ink-muted)]">{f.k}</dt>
                  <dd className={cn("truncate text-right text-sm text-[var(--ink)]", f.mono && "font-mono text-xs")}>{f.v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

      <section>
        <SectionHead
          eyebrow="Activity"
          title="Contribution over time"
          description="Monthly actions by type. Toggle action types to focus both charts."
        />

        {/* Action-type filters drive both charts below — collapsed into a single
            menu with Select all / Clear all, plus per-type toggles. */}
        {allActions.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="chip cursor-pointer gap-1.5">
                  <ListFilter className="h-3.5 w-3.5" />
                  Action types
                  <span className="font-mono text-[var(--ink-muted)]">
                    {activeActionCount}/{allActions.length}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                  <DropdownMenuLabel className="p-0 text-[var(--ink-muted)]">Action types</DropdownMenuLabel>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedActions(null)}
                      className="text-xs font-medium text-[var(--brand-strong)] hover:underline"
                    >
                      Select all
                    </button>
                    <span className="text-[var(--border)]">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedActions(new Set())}
                      className="text-xs font-medium text-[var(--ink-muted)] hover:underline"
                    >
                      Clear all
                    </button>
                  </div>
                </div>
                <DropdownMenuSeparator />
                {allActions.map((a) => {
                  const on = activeActions.has(a);
                  const color = colorForAction(a);
                  return (
                    <DropdownMenuCheckboxItem
                      key={a}
                      checked={on}
                      onCheckedChange={() => toggleAction(a)}
                      onSelect={(e) => e.preventDefault()}
                      className="gap-2"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                        style={{ background: color, border: `1.5px solid ${color}` }}
                      />
                      <span className="flex-1">{prettyAction(a)}</span>
                      <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                        {(actionCountMap.get(a) ?? 0).toLocaleString()}
                      </span>
                    </DropdownMenuCheckboxItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>

            {selectedActions && (
              <span className="text-xs text-[var(--ink-muted)]">
                {activeActionCount === 0
                  ? "No action types selected"
                  : `${activeActionCount} of ${allActions.length} shown`}
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <div className="card p-5">
            <h3 className="t-h3 mb-1 text-[var(--ink)]">Activity over time</h3>
            <p className="eyebrow mb-4">Monthly actions by type</p>
            <ChartContainer
              config={Object.fromEntries(allActions.map((a) => [a, { label: prettyAction(a), color: colorForAction(a) }]))}
              className="h-72 w-full"
            >
              <ResponsiveContainer>
                <LineChart data={monthlyByAction} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--ink-faint)" }} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={24} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--ink-faint)" }} tickLine={false} axisLine={false} width={32} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} iconType="plainline" />
                  {allActions
                    .filter((a) => activeActions.has(a))
                    .map((a) => (
                      <Line
                        key={a}
                        type="monotone"
                        dataKey={a}
                        name={prettyAction(a)}
                        stroke={colorForAction(a)}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    ))}
                </LineChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>

          <div className="card p-5">
            <h3 className="t-h3 mb-1 text-[var(--ink)]">Activity by action type</h3>
            <p className="eyebrow mb-4">Totals for the selected options</p>
            <ChartContainer config={{ count: { label: "Count", color: "var(--brand)" } }} className="h-72 w-full">
              <ResponsiveContainer>
                <BarChart data={filteredActionBreakdown} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="actionType" tickFormatter={(value) => prettyAction(value)} tick={{ fontSize: 11, fill: "var(--ink-faint)" }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--ink-faint)" }} tickLine={false} axisLine={false} width={32} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {filteredActionBreakdown.map((entry: ActionCount) => (
                      <Cell key={entry.actionType} fill={colorForAction(entry.actionType)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>
        </div>
      </section>

      <section>
        <SectionHead eyebrow="Records" title="Contributions" />
        <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto pb-1">
          {([
            { key: "timeline", label: "Timeline" },
            { key: "eips", label: `EIPs authored (${data.authoredEips.length})` },
            { key: "authoredPrs", label: `PRs authored (${data.authoredPRs.length})` },
            { key: "prs", label: `PR activity (${data.involvedPRs.length})` },
            { key: "issues", label: `Issues (${data.authoredIssues.length})` },
          ] as const).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className="chip shrink-0 cursor-pointer"
              data-active={activeTab === tab.key ? "true" : undefined}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "timeline" && (
          <ActivityTimelineSection
            actor={data.actor}
            rangeLabel={rangeLabel}
            activities={data.activityDetails as ActivityDetail[]}
          />
        )}

        {activeTab === "eips" && (
          <div className="space-y-3">
            {(data.authoredEips as AuthoredEip[]).map((eip) => {
              const repoShort = eip.repoShort || "eips";
              const prefix = repoShort.replace(/s$/, "").toUpperCase();
              return (
                <Link
                  key={`${eip.repo}-${eip.eipNumber}`}
                  href={`/${repoShort}/${eip.eipNumber}`}
                  className="tile group p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-[var(--ink)]">
                        <span className="font-mono font-semibold text-[var(--brand-strong)]">{prefix}-{eip.eipNumber}</span>
                        <span className="text-[var(--ink-faint)]"> · </span>
                        {eip.title || "Untitled"}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <LedgerBadge token={eip.status}>{eip.status}</LedgerBadge>
                        {eip.category && eip.category !== "Other" && (
                          <LedgerBadge token={eip.category}>{eip.category}</LedgerBadge>
                        )}
                        {eip.createdAt && (
                          <span className="font-mono text-[11px] text-[var(--ink-faint)]">{new Date(eip.createdAt).getFullYear()}</span>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="tile-arrow mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--ink)]" />
                  </div>
                </Link>
              );
            })}
            {data.authoredEips.length === 0 && (
              <p className="text-sm text-[var(--ink-muted)]">No authored EIPs, ERCs or RIPs found for this handle.</p>
            )}
          </div>
        )}

        {activeTab === "authoredPrs" && (
          <div className="space-y-3">
            {(data.authoredPRs as AuthoredPR[]).map((pr) => {
              const when = pr.mergedAt ?? pr.closedAt ?? pr.updatedAt ?? pr.createdAt;
              return (
                <div key={`${pr.repo}-${pr.prNumber}`} className="card-quiet p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-[var(--ink)]">
                        <span className="font-mono font-semibold text-[var(--brand-strong)]">#{pr.prNumber}</span>
                        <span className="text-[var(--ink-faint)]"> · </span>
                        {pr.title || "Untitled PR"}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[var(--ink-faint)]">
                        {pr.repo ?? "Unknown"}
                        {pr.mergedAt
                          ? ` · Merged ${new Date(pr.mergedAt).toLocaleDateString()}`
                          : when
                            ? ` · ${new Date(when).toLocaleDateString()}`
                            : ""}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                          {pr.mergedAt ? "merged" : pr.state || "unknown"}
                        </span>
                        {pr.governanceState && (
                          <span className="inline-flex rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--brand-strong)]">{pr.governanceState}</span>
                        )}
                        {pr.labels.slice(0, 3).map((label) => (
                          <span key={label} className="inline-flex rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-faint)]">{label}</span>
                        ))}
                      </div>
                    </div>
                    <a
                      href={`https://github.com/${pr.repo ?? "ethereum/EIPs"}/pull/${pr.prNumber}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-outline h-8 shrink-0 px-2.5 text-[11px] text-[var(--ink-muted)]"
                    >
                      Open
                    </a>
                  </div>
                </div>
              );
            })}
            {data.authoredPRs.length === 0 && (
              <p className="text-sm text-[var(--ink-muted)]">No PRs authored by this handle.</p>
            )}
          </div>
        )}

        {activeTab === "prs" && (
          <div className="space-y-3">
            {data.involvedPRs.map((pr: InvolvedPR) => (
              <div key={`${pr.repo}-${pr.prNumber}`} className="card-quiet p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-[var(--ink)]">
                      <span className="font-mono font-semibold text-[var(--brand-strong)]">#{pr.prNumber}</span>
                      <span className="text-[var(--ink-faint)]"> · </span>
                      {pr.title || "Untitled PR"}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--ink-faint)]">
                      {pr.repo ?? "Unknown"} · Last touched {new Date(pr.lastOccurredAt).toLocaleDateString()}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">{pr.state || "unknown"}</span>
                      {pr.governanceState && (
                        <span className="inline-flex rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--brand-strong)]">{pr.governanceState}</span>
                      )}
                      <span className="inline-flex rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--brand-strong)]">
                        {pr.totalActions} actions
                      </span>
                      {pr.actionsBreakdown.slice(0, 3).map((action) => (
                        <span key={action} className="inline-flex rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-faint)]">
                          {action.replace(":", " · ")}
                        </span>
                      ))}
                    </div>
                  </div>
                  <a
                    href={`https://github.com/${pr.repo ?? "ethereum/EIPs"}/pull/${pr.prNumber}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline h-8 shrink-0 px-2.5 text-[11px] text-[var(--ink-muted)]"
                  >
                    Open
                  </a>
                </div>
              </div>
            ))}
            {data.involvedPRs.length === 0 && (
              <p className="text-sm text-[var(--ink-muted)]">No PR activity records found in selected window.</p>
            )}
          </div>
        )}

        {activeTab === "issues" && (
          <div className="space-y-3">
            {data.authoredIssues.map((issue: AuthoredIssue) => (
              <div key={`${issue.repo}-${issue.issueNumber}`} className="card-quiet p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-[var(--ink)]">
                      <span className="font-mono font-semibold text-[var(--brand-strong)]">#{issue.issueNumber}</span>
                      <span className="text-[var(--ink-faint)]"> · </span>
                      {issue.title || "Untitled Issue"}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--ink-faint)]">
                      {issue.repo ?? "Unknown"} · {issue.updatedAt ? new Date(issue.updatedAt).toLocaleDateString() : "n/a"}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">{issue.state || "unknown"}</span>
                      {issue.labels.slice(0, 3).map((label) => (
                        <span key={label} className="inline-flex rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-faint)]">{label}</span>
                      ))}
                    </div>
                  </div>
                  <a
                    href={`https://github.com/${issue.repo ?? "ethereum/EIPs"}/issues/${issue.issueNumber}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline h-8 shrink-0 px-2.5 text-[11px] text-[var(--ink-muted)]"
                  >
                    Open
                  </a>
                </div>
              </div>
            ))}
            {data.authoredIssues.length === 0 && (
              <p className="text-sm text-[var(--ink-muted)]">No authored issue records found.</p>
            )}
          </div>
        )}
      </section>

      <section>
        <RepositoryBreakdownSection
          actor={data.actor}
          activities={data.activityDetails as ActivityDetail[]}
        />
      </section>

      <details className="card p-5">
        <summary className="cursor-pointer text-sm font-medium text-[var(--ink)]">Daily activity pattern</summary>
        <div className="mt-4">
          {dailyActivityQuery.isLoading ? (
            <div className="flex items-center justify-center py-8">
              <InlineBrandLoader label="Loading activity..." />
            </div>
          ) : dailyActivityQuery.data && dailyActivityQuery.data.length > 0 ? (
            <ContributorHeatmap data={dailyActivityQuery.data} />
          ) : (
            <div className="rounded-[var(--l-radius)] border border-dashed border-[var(--border)] bg-[var(--surface-2)] py-8 text-center">
              <p className="text-sm text-[var(--ink-muted)]">No activity data available for the selected range</p>
            </div>
          )}
        </div>
      </details>
      </div>
    </div>
  );
}
