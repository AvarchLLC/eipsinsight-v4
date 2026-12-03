'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import ReactECharts from 'echarts-for-react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Download,
  ExternalLink,
  Info,
  Link2,
  MoreHorizontal,
  Search,
  X,
} from 'lucide-react';
import { client } from '@/lib/orpc';
import { cn } from '@/lib/utils';
import { PageHead } from '@/components/ledger/page-head';
import { SectionHead } from '@/components/ledger/section-head';
import { LedgerBadge } from '@/components/ledger/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ChartWatermark } from '@/components/chart-watermark';
import { ChartFooter } from '@/components/chart-footer';
import { chartTooltip } from '@/lib/chart-theme';
import { InlineBrandLoader } from '@/components/inline-brand-loader';
import { toast } from 'sonner';

type DatePreset = 'this_year' | '30d' | '90d' | 'all' | 'custom';
type RoleFilter = 'ALL' | 'COORDINATOR' | 'EDITOR' | 'ASSOCIATE_EDITOR' | 'REVIEWER' | 'CONTRIBUTOR';

// Human label + Ledger badge token for a role value returned by the server.
function roleDisplay(role: string): { label: string; token: string } {
  switch (role) {
    case 'COORDINATOR': return { label: 'Coordinator', token: 'editor' };
    case 'EDITOR': return { label: 'Editor', token: 'editor' };
    case 'ASSOCIATE_EDITOR': return { label: 'Associate Editor', token: 'associate-editor' };
    case 'REVIEWER': return { label: 'Reviewer', token: 'reviewer' };
    case 'CONTRIBUTOR': return { label: 'Contributor', token: 'standards' };
    default: return { label: role, token: 'standards' };
  }
}
type RepoFilter = 'all' | 'eips' | 'ercs' | 'rips';
type TrendSeries = { actor: string; role: string; total: number; data: number[] };
type TrendData = { months: string[]; series: TrendSeries[] };
type RepoMetricMix = { prsCreated: number; prsReviewed: number; prsMerged: number; comments: number; prsTouched: number };
type ActorMix = { actor: string; repos: { eips: RepoMetricMix; ercs: RepoMetricMix; rips: RepoMetricMix } };
type SortBy = 'score' | 'actions' | 'reviews' | 'merged' | 'created' | 'comments' | 'prs_touched' | 'recent';
type SortDir = 'asc' | 'desc';

interface LeaderboardItem {
  rank: number;
  actor: string;
  role: string;
  totalScore: number;
  totalActions: number;
  prsTouched: number;
  prsReviewed: number;
  prsMerged: number;
  prsCreated: number;
  comments: number;
  lastActivity: string | null;
}

interface LeaderboardSummary {
  totalContributors: number;
  totalActions: number;
  totalReviews: number;
  totalMerged: number;
  totalCreated: number;
  totalComments: number;
}

interface ActorBreakdownRow {
  id: string;
  actor: string;
  role: string;
  actionType: string;
  prNumber: number;
  occurredAt: string;
  repoName: string;
}

const PRESET_OPTIONS: Array<{ value: DatePreset; label: string }> = [
  { value: 'this_year', label: 'This Year' },
  { value: '30d', label: '30d' },
  { value: '90d', label: '90d' },
  { value: 'all', label: 'All Time' },
  { value: 'custom', label: 'Custom' },
];

const ROLE_OPTIONS: Array<{ value: RoleFilter; label: string }> = [
  { value: 'ALL', label: 'All Roles' },
  { value: 'COORDINATOR', label: 'Coordinator' },
  { value: 'EDITOR', label: 'Editors' },
  { value: 'ASSOCIATE_EDITOR', label: 'Associate Editors' },
  { value: 'REVIEWER', label: 'Reviewers' },
  { value: 'CONTRIBUTOR', label: 'Contributors' },
];

const REPO_OPTIONS: Array<{ value: RepoFilter; label: string }> = [
  { value: 'all', label: 'All Repos' },
  { value: 'eips', label: 'EIPs' },
  { value: 'ercs', label: 'ERCs' },
  { value: 'rips', label: 'RIPs' },
];

const SORT_LABELS: Record<SortBy, string> = {
  score: 'Score',
  actions: 'Total Actions',
  reviews: 'PRs Reviewed',
  merged: 'PRs Merged',
  created: 'PRs Created',
  comments: 'Comments',
  prs_touched: 'PRs Touched',
  recent: 'Last Active',
};

function computeDatesForPreset(preset: DatePreset, customFrom: string, customTo: string): { from?: string; to?: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  if (preset === 'this_year') {
    return { from: `${now.getFullYear()}-01-01`, to: today };
  }
  if (preset === '30d') {
    const d = new Date(now.getTime() - 30 * 86400000);
    return { from: d.toISOString().slice(0, 10), to: today };
  }
  if (preset === '90d') {
    const d = new Date(now.getTime() - 90 * 86400000);
    return { from: d.toISOString().slice(0, 10), to: today };
  }
  if (preset === 'custom') {
    return {
      from: customFrom || undefined,
      to: customTo || undefined,
    };
  }
  return { from: undefined, to: undefined };
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 10);
}

function repoSlugFromName(repoName: string): string {
  const lower = (repoName || '').toLowerCase();
  if (lower.includes('erc')) return 'ercs';
  if (lower.includes('rip')) return 'rips';
  return 'eips';
}

function initials(handle: string): string {
  return handle.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || '??';
}

function scoreFormulaTitle(item: LeaderboardItem): string {
  return `Score ${item.totalScore} = ${item.prsTouched} PRs touched + (${item.prsReviewed} reviews × 2) + (${item.prsMerged} merged × 3) + ${item.prsCreated} created`;
}

function LeaderboardContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const currentYear = new Date().getFullYear();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [preset, setPreset] = useState<DatePreset>(
    (searchParams.get('preset') as DatePreset) || 'this_year',
  );
  const [customFrom, setCustomFrom] = useState<string>(
    searchParams.get('from') || `${currentYear}-01-01`,
  );
  const [customTo, setCustomTo] = useState<string>(
    searchParams.get('to') || todayStr,
  );
  const [role, setRole] = useState<RoleFilter>(
    ((searchParams.get('role') || 'ALL').toUpperCase() as RoleFilter) || 'ALL',
  );
  const [repo, setRepo] = useState<RepoFilter>(
    (searchParams.get('repo') as RepoFilter) || 'all',
  );
  const [sortBy, setSortBy] = useState<SortBy>(
    (searchParams.get('sortBy') as SortBy) || 'actions',
  );
  const [sortDir, setSortDir] = useState<SortDir>(
    (searchParams.get('sortDir') as SortDir) || 'desc',
  );
  const [searchInput, setSearchInput] = useState<string>(searchParams.get('q') || '');
  const [debouncedSearch, setDebouncedSearch] = useState<string>(searchInput);
  const [page, setPage] = useState<number>(1);
  const pageSize = 5;

  const [items, setItems] = useState<LeaderboardItem[]>([]);
  const [summary, setSummary] = useState<LeaderboardSummary>({
    totalContributors: 0,
    totalActions: 0,
    totalReviews: 0,
    totalMerged: 0,
    totalCreated: 0,
    totalComments: 0,
  });
  const [loading, setLoading] = useState<boolean>(true);

  const [trend, setTrend] = useState<TrendData>({ months: [], series: [] });
  const [trendLoading, setTrendLoading] = useState<boolean>(true);

  // Per-repo contribution breakdown for the focused contributor (drives the
  // stacked Contribution Mix bar chart — split EIPs / ERCs / RIPs).
  const [mix, setMix] = useState<ActorMix | null>(null);

  const [selectedActor, setSelectedActor] = useState<string | null>(null);
  const [breakdownRows, setBreakdownRows] = useState<ActorBreakdownRow[]>([]);
  const [breakdownLoading, setBreakdownLoading] = useState<boolean>(false);
  const [breakdownPage, setBreakdownPage] = useState<number>(1);
  const breakdownPageSize = 5;
  const breakdownRef = useRef<HTMLDivElement | null>(null);
  const [moreOpen, setMoreOpen] = useState<boolean>(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [moreOpen]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Sync URL
  useEffect(() => {
    const params = new URLSearchParams();
    if (preset !== 'this_year') params.set('preset', preset);
    if (preset === 'custom') {
      if (customFrom) params.set('from', customFrom);
      if (customTo) params.set('to', customTo);
    }
    if (role !== 'ALL') params.set('role', role.toLowerCase());
    if (repo !== 'all') params.set('repo', repo);
    if (sortBy !== 'score') params.set('sortBy', sortBy);
    if (sortDir !== 'desc') params.set('sortDir', sortDir);
    if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
    const qs = params.toString();
    const basePath = pathname?.startsWith('/contributors') ? '/contributors' : '/leaderboard';
    router.replace(qs ? `${basePath}?${qs}` : basePath, { scroll: false });
  }, [preset, customFrom, customTo, role, repo, sortBy, sortDir, debouncedSearch, pathname, router]);

  const { from, to } = useMemo(
    () => computeDatesForPreset(preset, customFrom, customTo),
    [preset, customFrom, customTo],
  );

  // Fetch leaderboard
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    client.explore
      .getLeaderboard({
        role,
        repo,
        from,
        to,
        sortBy,
        sortDir,
        search: debouncedSearch.trim() || undefined,
        limit: 200,
      })
      .then((res) => {
        if (cancelled) return;
        setItems(res.items as LeaderboardItem[]);
        setSummary(res.summary as LeaderboardSummary);
        setPage(1);
      })
      .catch((err) => {
        console.error('Failed to load leaderboard:', err);
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [role, repo, from, to, sortBy, sortDir, debouncedSearch]);

  // Focused contributor: an explicit row-click wins; otherwise the top search
  // match. Drives the per-contributor trend + contribution-mix charts.
  const focusActor = useMemo(() => {
    if (selectedActor) return selectedActor;
    const q = debouncedSearch.trim();
    if (q && items.length) return items[0].actor;
    return null;
  }, [selectedActor, debouncedSearch, items]);

  const focusItem = useMemo(
    () => (focusActor ? items.find((i) => i.actor.toLowerCase() === focusActor.toLowerCase()) ?? null : null),
    [focusActor, items],
  );

  // Fetch contribution trend — top-10 by default, or a single contributor's
  // monthly activity split by repository when the search bar / a row focuses one.
  useEffect(() => {
    let cancelled = false;
    setTrendLoading(true);
    const req = focusActor
      ? client.explore.getContributionTrend({ repo, from, to, actor: focusActor, splitByRepo: true })
      : client.explore.getContributionTrend({ repo, from, to, limit: 10 });
    req
      .then((res) => {
        if (!cancelled) setTrend(res as TrendData);
      })
      .catch((err) => {
        console.error('Failed to load contribution trend:', err);
        if (!cancelled) setTrend({ months: [], series: [] });
      })
      .finally(() => {
        if (!cancelled) setTrendLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repo, from, to, focusActor]);

  // Fetch per-repo contribution mix for the focused contributor so the right-hand
  // bar chart can stack EIPs / ERCs / RIPs (mirrors the trend chart's repo split).
  useEffect(() => {
    if (!focusActor) {
      setMix(null);
      return;
    }
    let cancelled = false;
    client.explore
      .getActorContributionMix({ actor: focusActor, repo, from, to })
      .then((res) => {
        if (!cancelled) setMix(res as ActorMix);
      })
      .catch((err) => {
        console.error('Failed to load contribution mix:', err);
        if (!cancelled) setMix(null);
      });
    return () => {
      cancelled = true;
    };
  }, [repo, from, to, focusActor]);

  // Fetch actor breakdown when clicked
  useEffect(() => {
    if (!selectedActor) {
      setBreakdownRows([]);
      return;
    }
    let cancelled = false;
    setBreakdownLoading(true);
    const mappedRange =
      preset === '30d' ? '30d' : preset === '90d' ? '90d' : preset === 'this_year' ? '365d' : 'all';
    client.explore
      .getRoleActorBreakdown({
        actor: selectedActor,
        repo,
        category: 'all',
        timeRange: mappedRange,
        limit: 200,
      })
      .then((rows) => {
        if (!cancelled) {
          setBreakdownRows(rows as ActorBreakdownRow[]);
          setBreakdownPage(1);
        }
      })
      .catch((err) => {
        console.error('Failed to load actor breakdown:', err);
        if (!cancelled) setBreakdownRows([]);
      })
      .finally(() => {
        if (!cancelled) setBreakdownLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedActor, repo, preset]);

  const handleSort = useCallback(
    (col: SortBy) => {
      if (sortBy === col) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortBy(col);
        setSortDir('desc');
      }
    },
    [sortBy],
  );

  const handleInspectActor = useCallback((actor: string) => {
    setSelectedActor(actor);
    setTimeout(() => {
      breakdownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  }, []);

  const [copied, setCopied] = useState(false);
  const copyTableLink = useCallback(() => {
    try {
      const url = `${window.location.origin}${window.location.pathname}${window.location.search}#standings`;
      navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Leaderboard link copied');
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy link');
    }
  }, []);

  const trendChartOption = useMemo(() => {
    const fmt = (m: string) => {
      const [y, mo] = m.split('-');
      return new Date(Number(y), Number(mo) - 1, 1).toLocaleDateString('en-US', {
        month: 'short',
        year: '2-digit',
      });
    };
    // 10-colour categorical palette (one per top contributor).
    const palette = [
      '#10b981', '#0ea5e9', '#f59e0b', '#8b5cf6', '#ef4444',
      '#14b8a6', '#ec4899', '#84cc16', '#f97316', '#6366f1',
    ];
    const roleTag = (r: string) =>
      r === 'EDITOR' ? ' · Editor'
      : r === 'ASSOCIATE_EDITOR' ? ' · Assoc. Editor'
      : r === 'REVIEWER' ? ' · Reviewer'
      : '';
    const repoColor: Record<string, string> = { EIPs: '#0F5E4D', ERCs: '#C98A2B', RIPs: '#0ea5e9', Other: '#8b5cf6' };
    const months = trend.months.map(fmt);
    const names = trend.series.map((s) => (focusActor ? s.actor : `@${s.actor}${roleTag(s.role)}`));
    const colorAt = (s: { actor: string }, i: number) =>
      focusActor ? (repoColor[s.actor] ?? palette[i % palette.length]) : palette[i % palette.length];
    return {
      backgroundColor: 'transparent',
      tooltip: chartTooltip({ trigger: 'axis' }),
      legend: {
        type: 'scroll',
        data: names,
        textStyle: { color: 'var(--ink-muted)', fontSize: 11 },
        top: 0,
        icon: 'roundRect',
        itemWidth: 10,
        itemHeight: 10,
      },
      grid: { top: 44, left: 46, right: 20, bottom: 28 },
      xAxis: {
        type: 'category',
        data: months,
        boundaryGap: false,
        axisLabel: { color: 'var(--ink-faint)', fontSize: 11 },
        axisLine: { lineStyle: { color: 'var(--border)' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: 'var(--ink-faint)', fontSize: 11 },
        splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } },
      },
      series: trend.series.map((s, i) => ({
        name: names[i],
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 1.75, color: colorAt(s, i) },
        itemStyle: { color: colorAt(s, i) },
        areaStyle: focusActor ? { opacity: 0.08, color: colorAt(s, i) } : undefined,
        emphasis: { focus: 'series' },
        data: s.data,
      })),
    };
  }, [trend, focusActor]);

  // Contribution mix for the focused contributor (task: contribution area by
  // action — created, reviewed, merged, comments, PRs touched).
  const actionMixOption = useMemo(() => {
    if (!focusItem) return null;
    const cats = ['PRs Created', 'PRs Reviewed', 'PRs Merged', 'Comments', 'PRs Touched'];
    const repoColor: Record<string, string> = { EIPs: '#0F5E4D', ERCs: '#C98A2B', RIPs: '#0ea5e9' };
    const metricKeys: (keyof RepoMetricMix)[] = ['prsCreated', 'prsReviewed', 'prsMerged', 'comments', 'prsTouched'];

    // Build one stacked series per repo. When the per-repo breakdown is absent
    // (still loading / no data), fall back to the leaderboard totals as a single
    // bar so the panel never goes blank.
    const repoSeries = mix
      ? (['eips', 'ercs', 'rips'] as const).map((key) => {
          const name = key === 'eips' ? 'EIPs' : key === 'ercs' ? 'ERCs' : 'RIPs';
          const r = mix.repos[key];
          return {
            name,
            type: 'bar' as const,
            stack: 'mix',
            barWidth: '58%',
            itemStyle: { color: repoColor[name] },
            emphasis: { focus: 'series' as const },
            data: metricKeys.map((m) => r[m]),
          };
        })
      : null;

    // Only keep repos that actually contributed something, so the legend/stack
    // stays clean for single-repo contributors.
    const nonEmpty = repoSeries?.filter((s) => (s.data as number[]).some((v) => v > 0)) ?? null;

    const fallbackColors = ['#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#6366f1'];
    const fallbackVals = [
      focusItem.prsCreated,
      focusItem.prsReviewed,
      focusItem.prsMerged,
      focusItem.comments,
      focusItem.prsTouched,
    ];

    const useStacked = nonEmpty && nonEmpty.length > 0;

    // Per-category stack totals (sum across repos) so we can label the end of
    // each bar with the real total rather than just the outermost segment.
    const stackTotals = useStacked
      ? cats.map((_, i) => nonEmpty!.reduce((acc, s) => acc + ((s.data as number[])[i] ?? 0), 0))
      : [];

    return {
      backgroundColor: 'transparent',
      tooltip: chartTooltip({ trigger: 'axis', axisPointer: { type: 'shadow' } }),
      legend: useStacked
        ? {
            data: nonEmpty!.map((s) => s.name),
            textStyle: { color: 'var(--ink-muted)', fontSize: 11 },
            top: 0,
            icon: 'roundRect',
            itemWidth: 10,
            itemHeight: 10,
          }
        : undefined,
      grid: { top: useStacked ? 32 : 8, left: 8, right: 44, bottom: 8, containLabel: true },
      xAxis: {
        type: 'value',
        axisLabel: { color: 'var(--ink-faint)', fontSize: 11 },
        splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: cats,
        axisLabel: { color: 'var(--ink-muted)', fontSize: 11 },
        axisLine: { lineStyle: { color: 'var(--border)' } },
        axisTick: { show: false },
      },
      series: useStacked
        ? nonEmpty!.map((s, idx) => {
            const isLast = idx === nonEmpty!.length - 1;
            return {
              ...s,
              // round only the outermost (last) stacked segment's right edge; the
              // per-repo split is read off the axis tooltip on hover.
              itemStyle: { color: s.itemStyle.color, borderRadius: isLast ? [0, 3, 3, 0] : 0 },
              // label the stack TOTAL at the bar end (only on the outer segment).
              label: isLast
                ? {
                    show: true,
                    position: 'right' as const,
                    color: 'var(--ink-muted)',
                    fontSize: 11,
                    fontFamily: 'monospace',
                    formatter: (p: { dataIndex: number }) => String(stackTotals[p.dataIndex] ?? ''),
                  }
                : { show: false },
            };
          })
        : [
            {
              type: 'bar',
              barWidth: '58%',
              data: fallbackVals.map((v, i) => ({
                value: v,
                itemStyle: { color: fallbackColors[i], borderRadius: [0, 3, 3, 0] },
              })),
              label: { show: true, position: 'right', color: 'var(--ink-muted)', fontSize: 11, fontFamily: 'monospace' },
            },
          ],
    };
  }, [focusItem, mix]);

  const exportCSV = () => {
    if (!items.length) return toast.error('No contributors to export');
    const headers = [
      'Rank',
      'Actor',
      'Role',
      'Score',
      'Total Actions',
      'PRs Touched',
      'PRs Reviewed',
      'PRs Merged',
      'PRs Created',
      'Comments',
      'Last Active',
    ];
    const rows = items.map((i) => [
      String(i.rank),
      i.actor,
      i.role,
      String(i.totalScore),
      String(i.totalActions),
      String(i.prsTouched),
      String(i.prsReviewed),
      String(i.prsMerged),
      String(i.prsCreated),
      String(i.comments),
      formatDate(i.lastActivity),
    ]);
    const csv = [
      headers.join(','),
      ...rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `leaderboard-${preset}-${role.toLowerCase()}.csv`;
    a.click();
    toast.success('Exported leaderboard CSV');
  };

  const SortIcon = ({ col }: { col: SortBy }) => {
    if (sortBy !== col) return <ArrowUpDown className="h-3 w-3 text-[var(--ink-faint)]" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-[var(--brand-strong)]" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[var(--brand-strong)]" />
    );
  };

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const pagedItems = items.slice((page - 1) * pageSize, page * pageSize);
  const breakdownTotalPages = Math.max(1, Math.ceil(breakdownRows.length / breakdownPageSize));
  const pagedBreakdown = breakdownRows.slice(
    (breakdownPage - 1) * breakdownPageSize,
    breakdownPage * breakdownPageSize,
  );

  return (
    <div data-ledger className="min-h-screen bg-[var(--paper)] text-[var(--ink)]">
      <PageHead
        eyebrow="CONTRIBUTORS"
        title="Contributor Leaderboard"
        lead="Ranked Ethereum standards contributors with custom date windows, role filters, and score/action sorting."
      >
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] text-[var(--ink-muted)]">
          <span>
            <strong className="text-[var(--ink)]">{summary.totalContributors.toLocaleString()}</strong> contributors
          </span>
          <span className="text-[var(--border-strong)]">·</span>
          <span>
            <strong className="text-[var(--ink)]">{summary.totalActions.toLocaleString()}</strong> actions
          </span>
          <span className="text-[var(--border-strong)]">·</span>
          <span>
            Window: <strong className="text-[var(--ink)]">{from || '2015-01-01'}</strong> →{' '}
            <strong className="text-[var(--ink)]">{to || todayStr}</strong>
          </span>
        </div>
      </PageHead>

      <main className="wrap space-y-8 py-6">
        {/* Compact Control Bar: Search first + Date Presets + Role + Repo + Sort + Export */}
        <div className="space-y-3 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <div className="flex flex-wrap items-center gap-3">
            {/* Prominent Search */}
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-faint)]" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search contributor @handle..."
                className="h-8 w-full rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] pl-8 pr-7 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--ink-faint)] hover:text-[var(--ink)]"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Time Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_OPTIONS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  data-active={preset === p.value}
                  onClick={() => setPreset(p.value)}
                  className="chip"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {preset === 'custom' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  value={customFrom}
                  max={customTo || undefined}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="From date"
                  className="h-8 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2 font-mono text-xs text-[var(--ink)]"
                />
                <span className="text-xs text-[var(--ink-faint)]">→</span>
                <input
                  type="date"
                  value={customTo}
                  min={customFrom || undefined}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="To date"
                  className="h-8 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2 font-mono text-xs text-[var(--ink)]"
                />
              </div>
            )}

            <div ref={moreRef} className="relative ml-auto shrink-0">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                className="btn h-8 gap-1.5 px-2.5 text-xs"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
                <span>More</span>
              </button>
              {moreOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-30 mt-1.5 w-56 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      exportCSV();
                    }}
                    className="flex w-full items-center gap-2 rounded-[var(--l-radius-control)] px-2.5 py-1.5 text-left text-xs text-[var(--ink)] hover:bg-[var(--surface-2)]"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                    Export leaderboard CSV
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      copyTableLink();
                    }}
                    className="flex w-full items-center gap-2 rounded-[var(--l-radius-control)] px-2.5 py-1.5 text-left text-xs text-[var(--ink)] hover:bg-[var(--surface-2)]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5 text-[var(--ink-muted)]" />}
                    {copied ? 'Link copied' : 'Copy filtered link'}
                  </button>
                  <div className="my-1 border-t border-[var(--border)]" />
                  <div className="px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]">
                      <Info className="h-3 w-3 text-[var(--brand-strong)]" /> Score formula
                    </span>
                    <p className="mt-0.5">PRs Touched + (Reviews × 2) + (Merged × 3) + Created</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-2.5">
            {/* Role Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {ROLE_OPTIONS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  data-active={role === r.value}
                  onClick={() => setRole(r.value)}
                  className="chip"
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="hidden h-5 w-px bg-[var(--border)] md:block" />

            {/* Repo Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {REPO_OPTIONS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  data-active={repo === r.value}
                  onClick={() => setRepo(r.value)}
                  className="chip"
                >
                  {r.label}
                </button>
              ))}
            </div>

            {/* Sort By */}
            <div className="ml-auto flex items-center gap-2">
              <label htmlFor="lb-sort" className="eyebrow">
                Sort:
              </label>
              <select
                id="lb-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
                className="h-8 text-xs font-medium"
              >
                {Object.entries(SORT_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Immediate Leaderboard Table */}
        <section id="standings" className="scroll-mt-24 space-y-4">
          <SectionHead
            eyebrow="RANKINGS"
            title="Contributor Standings"
          />
          <div className="overflow-x-auto rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
            {loading ? (
              <div className="flex min-h-[280px] items-center justify-center">
                <InlineBrandLoader size="sm" label="Loading leaderboard..." />
              </div>
            ) : pagedItems.length === 0 ? (
              <div className="py-12 text-center text-sm text-[var(--ink-muted)]">
                No contributors found for the selected filters.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                    <th className="px-4 py-3 text-left eyebrow">#</th>
                    <th className="px-4 py-3 text-left eyebrow">Contributor</th>
                    <th className="px-4 py-3 text-left eyebrow">Role</th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('score')}
                        title="Score = PRs Touched + (Reviews × 2) + (Merged × 3) + Created"
                        className="inline-flex items-center gap-1 eyebrow hover:text-[var(--ink)]"
                      >
                        Score <SortIcon col="score" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('actions')}
                        className="inline-flex items-center gap-1 eyebrow hover:text-[var(--ink)]"
                      >
                        Actions <SortIcon col="actions" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('reviews')}
                        className="inline-flex items-center gap-1 eyebrow hover:text-[var(--ink)]"
                      >
                        Reviews <SortIcon col="reviews" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('merged')}
                        className="inline-flex items-center gap-1 eyebrow hover:text-[var(--ink)]"
                      >
                        Merged <SortIcon col="merged" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('created')}
                        className="inline-flex items-center gap-1 eyebrow hover:text-[var(--ink)]"
                      >
                        Created <SortIcon col="created" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('comments')}
                        className="inline-flex items-center gap-1 eyebrow hover:text-[var(--ink)]"
                      >
                        Comments <SortIcon col="comments" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('prs_touched')}
                        className="inline-flex items-center gap-1 eyebrow hover:text-[var(--ink)]"
                      >
                        PRs <SortIcon col="prs_touched" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('recent')}
                        className="inline-flex items-center gap-1 eyebrow hover:text-[var(--ink)]"
                      >
                        Last Active <SortIcon col="recent" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {pagedItems.map((item) => {
                    const isSelected = selectedActor === item.actor;
                    return (
                      <tr
                        key={item.actor}
                        onClick={() => handleInspectActor(item.actor)}
                        className={cn(
                          'cursor-pointer transition-colors hover:bg-[var(--surface-2)]',
                          isSelected && 'bg-[var(--surface-2)]',
                        )}
                      >
                        <td className="px-4 py-2.5 font-mono font-semibold">
                          <span
                            className={cn(
                              item.rank === 1 && 'text-[#eab308]',
                              item.rank === 2 && 'text-[#94a3b8]',
                              item.rank === 3 && 'text-[#d97706]',
                              item.rank > 3 && 'text-[var(--ink-faint)]',
                            )}
                          >
                            #{item.rank}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <Avatar className="h-7 w-7 border border-[var(--border)]">
                              <AvatarImage
                                src={`https://github.com/${encodeURIComponent(item.actor)}.png?size=64`}
                                alt={item.actor}
                              />
                              <AvatarFallback className="bg-[var(--surface-2)] font-mono text-[10px] font-semibold text-[var(--ink-muted)]">
                                {initials(item.actor)}
                              </AvatarFallback>
                            </Avatar>
                            <Link
                              href={`/contributors/${encodeURIComponent(item.actor)}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--brand-strong)] hover:underline"
                            >
                              @{item.actor}
                              <ExternalLink className="h-3 w-3 opacity-60" />
                            </Link>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <LedgerBadge token={roleDisplay(item.role).token} className="text-[10px]">
                            {roleDisplay(item.role).label}
                          </LedgerBadge>
                        </td>
                        <td
                          className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-[var(--ink)] cursor-help"
                          title={scoreFormulaTitle(item)}
                        >
                          {item.totalScore.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ink)]">
                          {item.totalActions.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                          {item.prsReviewed.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                          {item.prsMerged.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                          {item.prsCreated.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                          {item.comments.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                          {item.prsTouched.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                          {formatDate(item.lastActivity)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4 text-xs text-[var(--ink-muted)]">
            <span className="font-mono">
              Click any row to verify PR actions · Hover any score for its formula · Page {page} / {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn h-8 px-2.5 text-xs disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="btn h-8 px-2.5 text-xs disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Verified Action Log for selected contributor */}
        {selectedActor && (
          <section ref={breakdownRef} className="space-y-4 border-t border-[var(--border)] pt-6">
            <SectionHead
              index="01"
              eyebrow="CONTRIBUTION MIX"
              title={`@${selectedActor} — Contribution Mix`}
              action={
                <div className="flex items-center gap-2">
                  <Link
                    href={`/contributors/${encodeURIComponent(selectedActor)}`}
                    className="btn h-8 gap-1.5 px-2.5 text-xs"
                  >
                    Profile
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                  <button type="button" onClick={() => setSelectedActor(null)} className="btn h-8 px-2.5 text-xs">
                    <X className="h-3.5 w-3.5" />
                    Close
                  </button>
                </div>
              }
            />

            <div className="overflow-x-auto rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
              {breakdownLoading ? (
                <div className="flex min-h-[180px] items-center justify-center">
                  <InlineBrandLoader size="sm" label={`Loading @${selectedActor} actions...`} />
                </div>
              ) : pagedBreakdown.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
                  No individual actions found for @{selectedActor}.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                      <th className="px-4 py-3 text-left eyebrow">#</th>
                      <th className="px-4 py-3 text-left eyebrow">PR</th>
                      <th className="px-4 py-3 text-left eyebrow">Repo</th>
                      <th className="px-4 py-3 text-left eyebrow">Role</th>
                      <th className="px-4 py-3 text-left eyebrow">Action</th>
                      <th className="px-4 py-3 text-right eyebrow">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {pagedBreakdown.map((row, bIdx) => (
                      <tr key={row.id} className="hover:bg-[var(--surface-2)]">
                        <td className="px-4 py-2.5 font-mono text-[var(--ink-faint)]">
                          {(breakdownPage - 1) * breakdownPageSize + bIdx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          <Link
                            href={`/pr/${repoSlugFromName(row.repoName)}/${row.prNumber}`}
                            className="font-semibold text-[var(--brand-strong)] hover:underline"
                          >
                            #{row.prNumber}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[var(--ink-muted)]">{row.repoName}</td>
                        <td className="px-4 py-2.5">
                          <LedgerBadge token={roleDisplay(row.role).token} className="text-[10px]">
                            {roleDisplay(row.role).label}
                          </LedgerBadge>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[var(--ink)]">{row.actionType}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                          {formatDate(row.occurredAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {breakdownTotalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                <span className="font-mono">
                  Page {breakdownPage} / {breakdownTotalPages} ({breakdownRows.length} actions)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={breakdownPage <= 1}
                    onClick={() => setBreakdownPage((p) => Math.max(1, p - 1))}
                    className="btn h-8 px-2.5 text-xs disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={breakdownPage >= breakdownTotalPages}
                    onClick={() => setBreakdownPage((p) => Math.min(breakdownTotalPages, p + 1))}
                    className="btn h-8 px-2.5 text-xs disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Monthly contribution trend below the table */}
        <section>
          <SectionHead
            index={selectedActor ? '02' : '01'}
            eyebrow="MONTHLY ACTIVITY"
            title={
              focusActor ? (
                <>
                  Contribution Trend ·{' '}
                  <span className="font-mono text-[var(--brand-strong)]">@{focusActor}</span>
                </>
              ) : (
                'Contribution Trend'
              )
            }
            description={
              focusActor
                ? 'Monthly activity for this contributor, split by repository (EIPs, ERCs, RIPs) across the selected window. Clear the search or close the selection to return to the top-10 view.'
                : 'Monthly activity of the top 10 contributors (editors, reviewers and contributors) for the selected window and repository.'
            }
          />
          <div className={cn('grid gap-4', focusActor && actionMixOption ? 'lg:grid-cols-5' : 'grid-cols-1')}>
            <div
              className={cn(
                'rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5',
                focusActor && actionMixOption && 'lg:col-span-3',
              )}
            >
              {trendLoading ? (
                <div className="flex h-[320px] items-center justify-center">
                  <InlineBrandLoader label="Loading trend..." />
                </div>
              ) : trend.series.length === 0 ? (
                <div className="flex h-[320px] items-center justify-center text-sm text-[var(--ink-muted)]">
                  No activity in the selected window.
                </div>
              ) : (
                <>
                  <div className="relative h-[320px] w-full">
                    <ReactECharts option={trendChartOption} style={{ height: '100%', width: '100%' }} opts={{ renderer: 'svg' }} />
                    <ChartWatermark />
                  </div>
                  <ChartFooter />
                </>
              )}
            </div>

            {focusActor && actionMixOption && (
              <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-2">
                <p className="eyebrow mb-1">Contribution Mix</p>
                <p className="mb-3 font-mono text-[11px] text-[var(--ink-muted)]">
                  PR actions for @{focusActor} in this window
                </p>
                <div className="relative h-[260px] w-full">
                  <ReactECharts option={actionMixOption} style={{ height: '100%', width: '100%' }} opts={{ renderer: 'svg' }} />
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

export default function LeaderboardPage() {
  return (
    <Suspense
      fallback={
        <div data-ledger className="flex min-h-screen items-center justify-center bg-[var(--paper)] text-[var(--ink)]">
          <InlineBrandLoader size="md" label="Loading Leaderboard..." />
        </div>
      }
    >
      <LeaderboardContent />
    </Suspense>
  );
}
