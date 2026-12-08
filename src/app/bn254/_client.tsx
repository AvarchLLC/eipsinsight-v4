'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import ReactECharts from 'echarts-for-react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Download,
  ExternalLink,
  Layers,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import Footer from '@/components/footer';
import { ThemedLogoGif } from '@/components/themed-logo-gif';
import { ChartWatermark } from '@/components/chart-watermark';
import { ChartFooter } from '@/components/chart-footer';
import { LedgerBadge } from '@/components/ledger/badge';
import { chartTooltip } from '@/lib/chart-theme';
import type { Bn254Group, Bn254ProtocolRow, Bn254TrackerData } from '@/lib/bn254';
import type { Bn254LiveData, FlowWindowKey } from '@/lib/bn254-live';
import { LiveFlowWidget } from './_live-flow';
import { cn } from '@/lib/utils';

function fmtUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function fmtPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

function statusToken(
  status: Bn254ProtocolRow['advisoryStatus'],
): 'withdrawn' | 'review' | 'draft' | 'interface' {
  if (status === 'Urgent Review') return 'withdrawn';
  if (status === 'Active Mitigation') return 'review';
  if (status === 'Defense-in-Depth') return 'interface';
  return 'draft';
}

const SERIES_COLORS: Record<string, string> = {
  railgun: '#10b981',
  'privacy-pools': '#0ea5e9',
  'tornado-cash': '#64748b',
  aztec: '#a855f7',
};

const TOKEN_COLORS = ['#10b981', '#0ea5e9', '#f59e0b', '#6366f1', '#14b8a6', '#64748b'];

function ProtocolLogo({ name, logo }: { name: string; logo: string }) {
  const [broken, setBroken] = useState(false);
  if (broken || !logo) {
    return (
      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-muted font-mono text-[10px] font-bold text-muted-foreground">
        {name.charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logo}
      alt={name}
      width={24}
      height={24}
      onError={() => setBroken(true)}
      className="h-6 w-6 shrink-0 rounded-full border border-border bg-muted object-cover"
    />
  );
}

const NAV_SECTIONS = [
  { id: 'live-flows', label: 'Live Flows' },
  { id: 'token-flows', label: '24h Net & Tokens' },
  { id: 'tvl-advisory', label: 'TVL & Post-Dec 6' },
  { id: 'verifiers', label: 'Verifier Activity' },
  { id: 'registry', label: 'Registry & Standards' },
];

export function Bn254TrackerClient({
  data,
  initialLive,
}: {
  data: Bn254TrackerData;
  initialLive: Bn254LiveData;
}) {
  const [live, setLive] = useState<Bn254LiveData>(initialLive);
  const [countdown, setCountdown] = useState(12);
  const [refreshing, setRefreshing] = useState(false);
  const [rangeDays, setRangeDays] = useState<7 | 30 | 60>(30);
  const [verifierDays, setVerifierDays] = useState<7 | 14 | 30>(30);
  const [flowWindow, setFlowWindow] = useState<FlowWindowKey>('24h');
  const [deltaMode, setDeltaMode] = useState<'dec6' | '7d'>('dec6');
  const [groupFilter, setGroupFilter] = useState<'all' | Bn254Group>('all');

  const fetchLive = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/bn254/live', { cache: 'no-store' });
      if (res.ok) {
        const next = (await res.json()) as Bn254LiveData;
        setLive(next);
      }
    } catch {
      // keep previous snapshot
    } finally {
      setRefreshing(false);
      setCountdown(12);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          void fetchLive();
          return 12;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [fetchLive]);

  const filteredRows = useMemo(() => {
    if (groupFilter === 'all') return data.allProtocols;
    return data.allProtocols.filter((row) => row.group === groupFilter);
  }, [data.allProtocols, groupFilter]);

  const visibleSeries = useMemo(() => {
    return data.dailySeries.slice(-rangeDays);
  }, [data.dailySeries, rangeDays]);

  const tvlChartOption = useMemo(() => {
    const dates = visibleSeries.map((pt) => pt.date);
    const activeProtocols = data.privacyProtocols.filter((p) =>
      visibleSeries.some((pt) => (pt.bySlug[p.slug] ?? 0) > 0),
    );
    const dec6Idx = dates.indexOf(data.advisoryDate);

    return {
      animationDuration: 450,
      grid: { top: 28, right: 16, bottom: 28, left: 56 },
      tooltip: {
        ...chartTooltip,
        trigger: 'axis',
        valueFormatter: (val: number) => fmtUsd(val),
      },
      legend: {
        top: 0,
        right: 8,
        textStyle: { color: '#64748b', fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: 'rgba(100, 116, 139, 0.25)' } },
        axisLabel: { color: '#64748b', fontSize: 11, formatter: (v: string) => v.slice(5) },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: 'rgba(100, 116, 139, 0.14)' } },
        axisLabel: { color: '#64748b', fontSize: 11, formatter: (v: number) => fmtUsd(v) },
      },
      series: activeProtocols.map((p, idx) => ({
        name: p.name,
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2.2, color: SERIES_COLORS[p.slug] ?? '#10b981' },
        itemStyle: { color: SERIES_COLORS[p.slug] ?? '#10b981' },
        areaStyle: {
          opacity: 0.12,
          color: SERIES_COLORS[p.slug] ?? '#10b981',
        },
        data: visibleSeries.map((pt) => Math.round(pt.bySlug[p.slug] ?? 0)),
        ...(idx === 0 && dec6Idx >= 0
          ? {
              markLine: {
                symbol: 'none',
                silent: true,
                lineStyle: { type: 'dashed', color: '#f59e0b', width: 1.5 },
                label: {
                  formatter: 'Dec 6',
                  color: '#f59e0b',
                  fontSize: 10,
                  position: 'insideEndTop',
                },
                data: [{ xAxis: dec6Idx }],
              },
            }
          : {}),
      })),
    };
  }, [data.advisoryDate, data.privacyProtocols, visibleSeries]);

  const verifierChartOption = useMemo(() => {
    const days = live.verifierActivity30d.slice(-verifierDays);
    return {
      animationDuration: 450,
      grid: { top: 32, right: 16, bottom: 28, left: 52 },
      tooltip: { ...chartTooltip, trigger: 'axis' },
      legend: {
        top: 0,
        right: 8,
        textStyle: { color: '#64748b', fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      xAxis: {
        type: 'category',
        data: days.map((d) => d.date),
        axisLine: { lineStyle: { color: 'rgba(100, 116, 139, 0.25)' } },
        axisLabel: { color: '#64748b', fontSize: 11, formatter: (v: string) => v.slice(5) },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: 'rgba(100, 116, 139, 0.14)' } },
        axisLabel: {
          color: '#64748b',
          fontSize: 11,
          formatter: (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}K` : `${v}`),
        },
      },
      series: [
        {
          name: 'RAILGUN',
          type: 'bar',
          stack: 'events',
          itemStyle: { color: '#10b981', borderRadius: [0, 0, 0, 0] },
          data: days.map((d) => d.railgun),
        },
        {
          name: 'Privacy Pools',
          type: 'bar',
          stack: 'events',
          itemStyle: { color: '#0ea5e9' },
          data: days.map((d) => d.privacyPools),
        },
        {
          name: 'L2 Verifiers',
          type: 'bar',
          stack: 'events',
          itemStyle: { color: '#8b5cf6' },
          data: days.map((d) => d.l2Verifiers),
        },
        {
          name: 'Legacy Pools',
          type: 'bar',
          stack: 'events',
          itemStyle: { color: '#64748b', borderRadius: [3, 3, 0, 0] },
          data: days.map((d) => d.legacyPools),
        },
      ],
    };
  }, [live.verifierActivity30d, verifierDays]);

  const activeWindowStats = useMemo(() => {
    return (
      live.windows?.[flowWindow] ?? {
        summary: live.summary24h,
        tokenFlows: live.tokenFlows24h,
        protocolFlows: live.protocolFlows24h,
      }
    );
  }, [live, flowWindow]);

  const dec6DeltaChartOption = useMemo(() => {
    const items = data.privacyProtocols.filter((p) =>
      deltaMode === 'dec6'
        ? p.currentTvl > 0 || p.changeSinceDec6Pct !== null
        : p.currentTvl > 0 || p.change7dPct !== null,
    );
    return {
      animationDuration: 400,
      grid: { top: 12, right: 24, bottom: 24, left: 108 },
      tooltip: {
        ...chartTooltip,
        trigger: 'axis',
        valueFormatter: (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`,
      },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: 'rgba(100, 116, 139, 0.14)' } },
        axisLabel: { color: '#64748b', fontSize: 11, formatter: (v: number) => `${v}%` },
      },
      yAxis: {
        type: 'category',
        data: items.map((p) => p.name),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#64748b', fontSize: 11 },
      },
      series: [
        {
          name: deltaMode === 'dec6' ? 'Change since Dec 6' : '7D Change',
          type: 'bar',
          barWidth: 16,
          data: items.map((p) => {
            const val = (deltaMode === 'dec6' ? p.changeSinceDec6Pct : p.change7dPct) ?? 0;
            return {
              value: Number(val.toFixed(2)),
              itemStyle: {
                color: val >= 0 ? '#10b981' : '#f43f5e',
                borderRadius: val >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4],
              },
            };
          }),
        },
      ],
    };
  }, [data.privacyProtocols, deltaMode]);

  const tokenBreakdownTotal = useMemo(
    () => Math.max(1, data.tokenBreakdown.reduce((s, t) => s + t.usd, 0)),
    [data.tokenBreakdown],
  );

  function exportCsv() {
    const headers = [
      'Protocol',
      'Group',
      'Curve',
      'Precompiles',
      'TVL_USD',
      'Delta_7d_Pct',
      'Delta_Since_Dec6_Pct',
      'Status',
      'Guidance',
    ];
    const lines = [
      headers.join(','),
      ...filteredRows.map((r) =>
        [
          `"${r.name}"`,
          r.group,
          `"${r.curve}"`,
          `"${r.precompiles}"`,
          Math.round(r.currentTvl),
          r.change7dPct != null ? r.change7dPct.toFixed(2) : '',
          r.changeSinceDec6Pct != null ? r.changeSinceDec6Pct.toFixed(2) : '',
          `"${r.advisoryStatus}"`,
          `"${r.guidance}"`,
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bn254-exposure-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const POOL_LOGOS: Record<string, string> = {
    railgun: 'https://icons.llamao.fi/icons/protocols/railgun',
    'privacy-pools': 'https://icons.llamao.fi/icons/protocols/privacy-pools',
    'tornado-cash': 'https://icons.llamao.fi/icons/protocols/tornado-cash',
  };

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-hidden">
      {/* Subtle Ambient Glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-24 h-72 bg-gradient-to-b from-sky-500/10 via-emerald-500/5 to-transparent blur-3xl"
      />
      <div className="relative mx-auto w-full max-w-[1280px] flex-1 px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Clean Branded Header */}
        <header className="flex flex-col gap-4 border-b border-border/60 pb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border/80 bg-card/80 shadow-sm backdrop-blur-sm">
                <ThemedLogoGif alt="EIPsInsight" width={28} height={28} unoptimized />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                    BN254 Exposure &amp; Live Flows
                  </h1>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/50 px-2.5 py-0.5 text-[11px] font-serif font-semibold text-foreground">
                    EIPsInsight<span className="text-primary">.com</span>
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Mainnet pool flows · TVL &amp; Dec 6 shift · alt_bn128 → BLS12-381
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {live.available && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  <Activity className="h-3.5 w-3.5" />
                  Block #{live.latestBlock.toLocaleString()}
                </span>
              )}
              <Link
                href="/pq/overview"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors shadow-sm"
              >
                PQ Overview
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* Quick Jump Navigation + Flow Window */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <nav className="flex flex-wrap items-center gap-1.5" aria-label="Section navigation">
              {NAV_SECTIONS.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="rounded-full border border-border/70 bg-muted/30 px-3.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted/80 hover:text-foreground transition-colors"
                >
                  {s.label}
                </a>
              ))}
            </nav>

            <div className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-muted/40 p-0.5 text-xs">
              <span className="px-2 text-[11px] text-muted-foreground">Flow window:</span>
              {(['1h', '6h', '24h'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setFlowWindow(w)}
                  className={cn(
                    'rounded-lg px-2.5 py-1 font-mono font-medium transition-all cursor-pointer',
                    flowWindow === w
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* Compact 4-Card KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-border border-t-2 border-t-sky-500 bg-card p-4 shadow-sm">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {flowWindow} Deposits
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="text-xl sm:text-2xl font-bold font-mono text-sky-600 dark:text-sky-400">
                {live.available ? fmtUsd(activeWindowStats.summary.depositUsd) : '—'}
              </span>
              <span className="text-[11px] text-muted-foreground font-mono">
                {live.available ? `${activeWindowStats.summary.depositCount} txs` : ''}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-border border-t-2 border-t-amber-500 bg-card p-4 shadow-sm">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {flowWindow} Withdrawals
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="text-xl sm:text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
                {live.available ? fmtUsd(activeWindowStats.summary.withdrawalUsd) : '—'}
              </span>
              <span className="text-[11px] text-muted-foreground font-mono">
                {live.available ? `${activeWindowStats.summary.withdrawalCount} txs` : ''}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-border border-t-2 border-t-rose-500 bg-card p-4 shadow-sm">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {flowWindow} Net Flow
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span
                className={cn(
                  'text-xl sm:text-2xl font-bold font-mono',
                  activeWindowStats.summary.netUsd >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400',
                )}
              >
                {live.available ? fmtUsd(activeWindowStats.summary.netUsd) : '—'}
              </span>
              <span className="text-[11px] text-muted-foreground font-mono">
                {live.available ? `${activeWindowStats.summary.uniqueTxs} unique` : ''}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-border border-t-2 border-t-emerald-500 bg-card p-4 shadow-sm">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Privacy TVL (Since Dec 6)
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="text-xl sm:text-2xl font-bold font-mono text-foreground">
                {fmtUsd(data.totalPrivacyTvl)}
              </span>
              <span
                className={cn(
                  'text-[11px] font-mono font-semibold',
                  (data.privacyDeltaPct ?? 0) >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400',
                )}
              >
                {fmtPct(data.privacyDeltaPct)}
              </span>
            </div>
          </div>
        </section>

        {/* Section 1: Live Deposits & Withdrawals */}
        <section id="live-flows" className="scroll-mt-16">
          <LiveFlowWidget
            data={live}
            onRefresh={fetchLive}
            countdown={countdown}
            refreshing={refreshing}
          />
        </section>

        {/* Section 2: 24h Protocol Net Flow & Token Flows */}
        <section id="token-flows" className="scroll-mt-16 grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Protocol Flow */}
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-foreground">{flowWindow} Net Flow by Pool</h2>
              <span className="text-[11px] text-muted-foreground font-mono">Deposits vs Withdrawals</span>
            </div>
            <div className="space-y-3">
              {activeWindowStats.protocolFlows.map((pf) => {
                const maxBar = Math.max(1, pf.depositUsd24h, pf.withdrawalUsd24h);
                const depPct = (pf.depositUsd24h / maxBar) * 100;
                const wdPct = (pf.withdrawalUsd24h / maxBar) * 100;
                return (
                  <div key={pf.id} className="rounded-xl border border-border bg-muted/25 p-3">
                    <div className="flex items-center justify-between text-xs mb-2">
                      <div className="flex items-center gap-2">
                        <ProtocolLogo name={pf.name} logo={POOL_LOGOS[pf.id] ?? ''} />
                        <span className="font-semibold text-foreground">{pf.name}</span>
                      </div>
                      <span
                        className={cn(
                          'font-mono font-semibold',
                          pf.netUsd24h >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
                        )}
                      >
                        Net {fmtUsd(pf.netUsd24h)}
                      </span>
                    </div>
                    <div className="space-y-1.5 text-[11px] font-mono">
                      <div className="flex items-center gap-2">
                        <span className="w-10 text-sky-600 dark:text-sky-400 font-semibold">In</span>
                        <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                          <div style={{ width: `${depPct}%` }} className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400" />
                        </div>
                        <span className="w-20 text-right text-foreground">{fmtUsd(pf.depositUsd24h)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-10 text-amber-600 dark:text-amber-400 font-semibold">Out</span>
                        <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                          <div style={{ width: `${wdPct}%` }} className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400" />
                        </div>
                        <span className="w-20 text-right text-foreground">{fmtUsd(pf.withdrawalUsd24h)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Token Flow */}
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-foreground">{flowWindow} Token Flows</h2>
              <span className="text-[11px] text-muted-foreground font-mono">Top assets by volume</span>
            </div>
            <div className="divide-y divide-border">
              {activeWindowStats.tokenFlows.slice(0, 6).map((tf) => (
                <div key={tf.symbol} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-[90px]">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-muted font-mono text-[10px] font-bold text-foreground">
                      {tf.symbol.slice(0, 3)}
                    </span>
                    <div>
                      <div className="font-semibold text-foreground">{tf.symbol}</div>
                      <div className="text-[10px] text-muted-foreground font-mono">{tf.txCount} transfers</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 font-mono text-[11px]">
                    <span className="text-sky-600 dark:text-sky-400">+{fmtUsd(tf.depositUsd)}</span>
                    <span className="text-amber-600 dark:text-amber-400">-{fmtUsd(tf.withdrawalUsd)}</span>
                  </div>
                  <div
                    className={cn(
                      'font-mono text-xs font-semibold min-w-[72px] text-right',
                      tf.netUsd >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
                    )}
                  >
                    {fmtUsd(tf.netUsd)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 3: TVL Trend & Post-Advisory Change */}
        <section id="tvl-advisory" className="scroll-mt-16 grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-4 sm:p-5 relative shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-semibold text-foreground">Monitored TVL Trend</h2>
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                {([7, 30, 60] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRangeDays(d)}
                    className={cn(
                      'rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors',
                      rangeDays === d ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
                    )}
                  >
                    {d}D
                  </button>
                ))}
              </div>
            </div>
            <div className="relative h-[260px]">
              <ChartWatermark position="bottom-right" />
              <ReactECharts option={tvlChartOption} style={{ height: '100%', width: '100%' }} />
            </div>
            <ChartFooter />
          </div>

          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 flex-1 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="text-sm font-semibold text-foreground">
                  {deltaMode === 'dec6' ? 'Post-Advisory Change (Since Dec 6)' : '7-Day TVL Change'}
                </h2>
                <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-[11px]">
                  {(
                    [
                      { id: 'dec6', label: 'Dec 6' },
                      { id: '7d', label: '7D' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDeltaMode(m.id)}
                      className={cn(
                        'rounded-md px-2 py-0.5 font-medium cursor-pointer transition-colors',
                        deltaMode === m.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="h-[150px]">
                <ReactECharts option={dec6DeltaChartOption} style={{ height: '100%', width: '100%' }} />
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm">
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-sm font-semibold text-foreground">Locked Asset Exposure</h2>
                <span className="text-[11px] font-mono text-muted-foreground">DeFiLlama TVL</span>
              </div>
              <div className="h-3 w-full rounded-full overflow-hidden flex bg-muted">
                {data.tokenBreakdown.map((t, i) => {
                  const pct = (t.usd / tokenBreakdownTotal) * 100;
                  return (
                    <div
                      key={t.symbol}
                      style={{ width: `${pct}%`, backgroundColor: TOKEN_COLORS[i % TOKEN_COLORS.length] }}
                      title={`${t.symbol}: ${fmtUsd(t.usd)} (${pct.toFixed(1)}%)`}
                    />
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {data.tokenBreakdown.map((t, i) => {
                  const pct = (t.usd / tokenBreakdownTotal) * 100;
                  return (
                    <span key={t.symbol} className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: TOKEN_COLORS[i % TOKEN_COLORS.length] }}
                      />
                      <span className="text-foreground font-medium">{t.symbol}</span>
                      <span className="text-muted-foreground">{pct.toFixed(1)}%</span>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: On-Chain Verifier Activity */}
        <section id="verifiers" className="scroll-mt-16 rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">On-Chain BN254 Contract Activity</h2>
              <p className="text-xs text-muted-foreground">Daily events across privacy pools &amp; L1 rollup verifiers</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                {([7, 14, 30] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setVerifierDays(d)}
                    className={cn(
                      'rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors',
                      verifierDays === d ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
                    )}
                  >
                    {d}D
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono text-muted-foreground hidden sm:inline">Ethereum Mainnet</span>
            </div>
          </div>
          <div className="relative h-[240px]">
            <ChartWatermark position="bottom-right" />
            <ReactECharts option={verifierChartOption} style={{ height: '100%', width: '100%' }} />
          </div>
          <ChartFooter />
        </section>

        {/* Section 5: Registry & Precompile Standards */}
        <section id="registry" className="scroll-mt-16 space-y-4">
          {/* Compact Protocol Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {data.privacyProtocols.map((p) => (
              <div
                key={p.slug}
                className="rounded-2xl border border-border bg-card p-3.5 flex flex-col justify-between gap-3 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ProtocolLogo name={p.name} logo={p.logo} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-foreground truncate">{p.name}</div>
                      <div className="text-[10px] font-mono text-muted-foreground">{p.curve}</div>
                    </div>
                  </div>
                  <a
                    href={p.guidanceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground hover:text-foreground"
                    title={p.sourceLabel}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-base font-bold font-mono text-foreground">{fmtUsd(p.currentTvl)}</span>
                  <span
                    className={cn(
                      'text-[11px] font-mono font-medium',
                      (p.change7dPct ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
                    )}
                  >
                    7d {fmtPct(p.change7dPct)}
                  </span>
                </div>
                <LedgerBadge token={statusToken(p.advisoryStatus)} label={p.advisoryStatus} />
              </div>
            ))}
          </div>

          {/* Filterable Table */}
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">BN254 Ecosystem Registry</h2>
                <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'privacy', label: 'Privacy' },
                      { id: 'rollup', label: 'Rollups' },
                      { id: 'identity', label: 'Identity' },
                    ] as const
                  ).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGroupFilter(g.id)}
                      className={cn(
                        'rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors',
                        groupFilter === g.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
                      )}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border/60 text-[11px] text-muted-foreground">
                    <th className="py-2 text-left font-medium">System</th>
                    <th className="py-2 text-left font-medium">Curve / Proof</th>
                    <th className="py-2 text-left font-medium">Precompiles</th>
                    <th className="py-2 text-right font-medium">TVL</th>
                    <th className="py-2 text-right font-medium">Since Dec 6</th>
                    <th className="py-2 text-left font-medium pl-4">Status</th>
                    <th className="py-2 text-left font-medium">Migration Path</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {filteredRows.map((r) => (
                    <tr key={r.slug} className="hover:bg-muted/25 transition-colors">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <ProtocolLogo name={r.name} logo={r.logo} />
                          <span className="font-semibold text-foreground">{r.name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-muted-foreground">
                        {r.curve}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-muted-foreground">
                        {r.precompiles}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-medium text-foreground">
                        {fmtUsd(r.currentTvl)}
                      </td>
                      <td
                        className={cn(
                          'py-2.5 px-3 text-right font-mono font-medium',
                          (r.changeSinceDec6Pct ?? 0) >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400',
                        )}
                      >
                        {fmtPct(r.changeSinceDec6Pct)}
                      </td>
                      <td className="py-2.5 pl-4 pr-3">
                        <LedgerBadge token={statusToken(r.advisoryStatus)} label={r.advisoryStatus} />
                      </td>
                      <td className="py-2.5 text-muted-foreground">{r.guidance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Compact Precompile & Migration Pills */}
          <div className="rounded-2xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
                <ShieldAlert className="h-4 w-4" />
                Affected:
              </span>
              <Link href="/eip/196" className="rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono hover:bg-muted">
                EIP-196 · ecAdd/ecMul
              </Link>
              <Link href="/eip/197" className="rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono hover:bg-muted">
                EIP-197 · ecPairing
              </Link>
              <Link href="/eip/1108" className="rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono hover:bg-muted">
                EIP-1108 · Gas Reprice
              </Link>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
              <Link
                href="/eip/2537"
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
              >
                <ShieldCheck className="h-4 w-4" />
                EIP-2537 · BLS12-381 Target
              </Link>
              <Link
                href="/pq/overview"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-muted-foreground hover:text-foreground"
              >
                <Layers className="h-3.5 w-3.5" />
                PQ Roadmap
              </Link>
            </div>
          </div>
        </section>
      </div>

      <Footer />
    </div>
  );
}
