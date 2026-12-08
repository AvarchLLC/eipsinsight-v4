'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import ReactECharts from 'echarts-for-react';
import {
  ArrowRight,
  ArrowUpRight,
  Download,
  ExternalLink,
  Layers,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { PageHead } from '@/components/ledger/page-head';
import { LedgerBadge } from '@/components/ledger/badge';
import { chartTooltip } from '@/lib/chart-theme';
import type { Bn254Group, Bn254ProtocolRow, Bn254TrackerData } from '@/lib/bn254';

function fmtUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function fmtPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

function statusToken(
  status: Bn254ProtocolRow['advisoryStatus']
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
      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] font-mono text-[10px] font-bold text-[var(--ink-muted)]">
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
      className="h-6 w-6 shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-2)] object-cover"
    />
  );
}

export function Bn254TrackerClient({ data }: { data: Bn254TrackerData }) {
  const [windowDays, setWindowDays] = useState<30 | 60>(60);
  const [groupFilter, setGroupFilter] = useState<'all' | Bn254Group>('all');

  const slicedSeries = useMemo(() => {
    if (windowDays === 30) return data.dailySeries.slice(-30);
    return data.dailySeries;
  }, [data.dailySeries, windowDays]);

  const activePrivacy = useMemo(
    () => data.privacyProtocols.filter((p) => p.currentTvl > 0),
    [data.privacyProtocols]
  );

  const visibleProtocols = useMemo(() => {
    if (groupFilter === 'all') return data.allProtocols;
    return data.allProtocols.filter((p) => p.group === groupFilter);
  }, [data.allProtocols, groupFilter]);

  const tvlHistoryOption = useMemo(() => {
    const dates = slicedSeries.map((d) => d.date);
    const advisoryIdx = dates.indexOf(data.advisoryDate);

    return {
      backgroundColor: 'transparent',
      tooltip: chartTooltip({
        trigger: 'axis',
        valueFormatter: (v: number) => fmtUsd(v),
      }),
      legend: {
        top: 0,
        left: 0,
        icon: 'roundRect',
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: 'var(--ink-muted)', fontSize: 11 },
      },
      grid: { top: 36, left: 56, right: 16, bottom: 26 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: dates.map((d) => d.slice(5)),
        axisLabel: { color: 'var(--ink-faint)', fontSize: 10 },
        axisLine: { lineStyle: { color: 'var(--border)' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          color: 'var(--ink-faint)',
          fontSize: 10,
          formatter: (v: number) => fmtUsd(v),
        },
        splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } },
      },
      series: activePrivacy.map((p, idx) => ({
        name: p.name,
        type: 'line',
        smooth: true,
        showSymbol: false,
        stack: 'tvl',
        data: slicedSeries.map((d) => Math.round(d.bySlug[p.slug] ?? 0)),
        lineStyle: { width: 2, color: SERIES_COLORS[p.slug] ?? '#10b981' },
        itemStyle: { color: SERIES_COLORS[p.slug] ?? '#10b981' },
        areaStyle: { opacity: 0.16, color: SERIES_COLORS[p.slug] ?? '#10b981' },
        ...(idx === 0 && advisoryIdx >= 0
          ? {
              markLine: {
                symbol: 'none',
                label: {
                  formatter: 'Dec 6 Advisory',
                  color: '#b91c1c',
                  fontSize: 10,
                  position: 'insideEndTop',
                },
                lineStyle: { color: '#b91c1c', type: 'dashed', width: 1.5 },
                data: [{ xAxis: dates[advisoryIdx].slice(5) }],
              },
            }
          : {}),
      })),
    };
  }, [slicedSeries, activePrivacy, data.advisoryDate]);

  const tokenBarOption = useMemo(() => {
    const rows = [...data.tokenBreakdown].reverse();
    return {
      backgroundColor: 'transparent',
      tooltip: chartTooltip({
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        valueFormatter: (v: number) => fmtUsd(v),
      }),
      grid: { top: 10, left: 96, right: 20, bottom: 22 },
      xAxis: {
        type: 'value',
        axisLabel: {
          color: 'var(--ink-faint)',
          fontSize: 10,
          formatter: (v: number) => fmtUsd(v),
        },
        splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } },
      },
      yAxis: {
        type: 'category',
        data: rows.map((r) => r.symbol),
        axisLabel: { color: 'var(--ink)', fontSize: 11, fontWeight: 500 },
        axisLine: { lineStyle: { color: 'var(--border)' } },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          barWidth: 16,
          data: rows.map((r, i) => ({
            value: Math.round(r.usd),
            itemStyle: {
              color: TOKEN_COLORS[i % TOKEN_COLORS.length],
              borderRadius: [0, 3, 3, 0],
            },
          })),
        },
      ],
    };
  }, [data.tokenBreakdown]);

  const deltaBarOption = useMemo(() => {
    const rows = [...activePrivacy].reverse();
    return {
      backgroundColor: 'transparent',
      tooltip: chartTooltip({
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        valueFormatter: (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`,
      }),
      grid: { top: 10, left: 140, right: 24, bottom: 22 },
      xAxis: {
        type: 'value',
        axisLabel: {
          color: 'var(--ink-faint)',
          fontSize: 10,
          formatter: (v: number) => `${v}%`,
        },
        splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } },
      },
      yAxis: {
        type: 'category',
        data: rows.map((r) => r.name),
        axisLabel: { color: 'var(--ink)', fontSize: 11, fontWeight: 500 },
        axisLine: { lineStyle: { color: 'var(--border)' } },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          barWidth: 16,
          data: rows.map((r) => {
            const val = Number((r.changeSinceDec6Pct ?? 0).toFixed(2));
            return {
              value: val,
              itemStyle: {
                color: val <= 0 ? '#10b981' : '#b45309',
                borderRadius: val <= 0 ? [3, 0, 0, 3] : [0, 3, 3, 0],
              },
            };
          }),
        },
      ],
    };
  }, [activePrivacy]);

  const exportCsv = () => {
    const headers = [
      'Protocol',
      'Group',
      'Status',
      'TVL (USD)',
      '7d Change %',
      'Since Dec 6 %',
      'Curve',
      'Precompiles',
      'Reference',
    ];
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = data.allProtocols.map((r) => [
      r.name,
      r.group,
      r.advisoryStatus,
      String(Math.round(r.currentTvl)),
      r.change7dPct != null ? r.change7dPct.toFixed(2) : '',
      r.changeSinceDec6Pct != null ? r.changeSinceDec6Pct.toFixed(2) : '',
      r.curve,
      r.precompiles,
      r.guidanceUrl,
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => escape(c)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bn254-exposure-${data.fetchedAt.slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div data-ledger className="min-h-screen bg-[var(--paper)] pb-16">
      <PageHead
        eyebrow="Cryptographic Advisory · Dec 6, 2026"
        title="BN254 Exposure &amp; Precompile Readiness"
        lead="Live TVL across BN254-dependent systems, asset exposure, affected alt_bn128 precompiles (EIP-196/197/1108), and the BLS12-381 (EIP-2537) migration path."
      >
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="l-badge" data-token="withdrawn">
              <ShieldAlert className="h-3 w-3" />
              Classical Break (Non-Quantum)
            </span>
            <span className="l-badge" data-token="final">
              <ShieldCheck className="h-3 w-3" />
              L1 Wallets Safe
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            <Link
              href="/pq"
              className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline"
            >
              PQ Readiness Hub <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/eip/2537"
              className="inline-flex items-center gap-1 text-[var(--ink-muted)] hover:text-[var(--ink)] hover:underline"
            >
              BLS12-381 (EIP-2537) <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </PageHead>

      <div className="wrap space-y-6 py-6 sm:py-8">
        {/* 4-column Ruled Hero KPI Strip */}
        <section className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--surface)] lg:grid-cols-4 lg:divide-y-0">
          <div className="p-4">
            <p className="eyebrow">Monitored Privacy TVL</p>
            <p className="t-figure mt-1.5 text-2xl sm:text-3xl">
              {fmtUsd(data.totalPrivacyTvl)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-[var(--ink-faint)]">
              {activePrivacy.length} active pools · DeFiLlama
            </p>
          </div>
          <div className="p-4">
            <p className="eyebrow">Since Dec 6 Advisory</p>
            <p className="t-figure mt-1.5 text-2xl sm:text-3xl">
              {fmtUsd(data.privacyDeltaUsd)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-[var(--ink-faint)]">
              {fmtPct(data.privacyDeltaPct)} net TVL change
            </p>
          </div>
          <div className="p-4">
            <p className="eyebrow">Rollup Verifier TVL</p>
            <p className="t-figure mt-1.5 text-2xl sm:text-3xl">
              {fmtUsd(data.totalRollupTvl)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-[var(--ink-faint)]">
              {data.rollupProtocols.length} SNARK rollups
            </p>
          </div>
          <div className="p-4">
            <p className="eyebrow">Migration Target</p>
            <p className="t-figure mt-1.5 text-2xl sm:text-3xl">BLS12-381</p>
            <p className="mt-1 font-mono text-[11px] text-[var(--ink-faint)]">
              <Link href="/eip/2537" className="text-[var(--brand-strong)] hover:underline">
                EIP-2537
              </Link>{' '}
              (replaces 0x06-0x08)
            </p>
          </div>
        </section>

        {/* Visual Protocol Cards Strip */}
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activePrivacy.map((p) => (
            <a
              key={p.slug}
              href={p.guidanceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--ink)]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <ProtocolLogo name={p.name} logo={p.logo} />
                  <span className="truncate text-sm font-semibold text-[var(--ink)]">
                    {p.name}
                  </span>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--ink)]" />
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                <span className="t-figure text-xl">{fmtUsd(p.currentTvl)}</span>
                <span className="font-mono text-xs text-[var(--ink-muted)]">
                  {fmtPct(p.changeSinceDec6Pct)}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
                <LedgerBadge token={statusToken(p.advisoryStatus)}>
                  {p.advisoryStatus}
                </LedgerBadge>
                <span className="font-mono text-[10px] text-[var(--ink-faint)]">{p.curve}</span>
              </div>
            </a>
          ))}
        </section>

        {/* Charts Row 1: 60-day TVL History + Asset Exposure Breakdown */}
        <section className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div>
                <h2 className="t-h3">Monitored TVL Trend</h2>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  Daily USD liquidity with Dec 6 advisory marker.
                </p>
              </div>
              <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
                {([30, 60] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setWindowDays(d)}
                    className={`rounded px-2.5 py-1 font-mono text-[11px] font-medium cursor-pointer ${
                      windowDays === d
                        ? 'bg-[var(--ink)] text-[var(--paper)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {d}D
                  </button>
                ))}
              </div>
            </div>
            <ReactECharts
              option={tvlHistoryOption}
              style={{ height: 260, width: '100%' }}
              opts={{ renderer: 'svg' }}
              notMerge
            />
          </div>

          <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-5">
            <div className="mb-3 border-b border-[var(--border)] pb-3">
              <h2 className="t-h3">Asset Exposure Breakdown</h2>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                Top assets locked across monitored privacy pools.
              </p>
            </div>
            <ReactECharts
              option={tokenBarOption}
              style={{ height: 260, width: '100%' }}
              opts={{ renderer: 'svg' }}
            />
          </div>
        </section>

        {/* Chart Row 2: Post-Advisory Delta Bar */}
        <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="mb-3 border-b border-[var(--border)] pb-3">
            <h2 className="t-h3">Post-Advisory Change (Since Dec 6)</h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Net percentage change in locked USD value since Dec 6, 2026.
            </p>
          </div>
          <ReactECharts
            option={deltaBarOption}
            style={{ height: 170, width: '100%' }}
            opts={{ renderer: 'svg' }}
          />
        </section>

        {/* Filterable Ecosystem Registry Table */}
        <section className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="t-h2 text-xl mr-2">BN254 Ecosystem Registry</h2>
              <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
                {(
                  [
                    { id: 'all', label: `All (${data.allProtocols.length})` },
                    { id: 'privacy', label: `Privacy (${data.privacyProtocols.length})` },
                    { id: 'rollup', label: `Rollups (${data.rollupProtocols.length})` },
                    { id: 'identity', label: `Identity (${data.identityProtocols.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGroupFilter(tab.id)}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      groupFilter === tab.id
                        ? 'bg-[var(--ink)] text-[var(--paper)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden font-mono text-[11px] text-[var(--ink-faint)] sm:inline">
                DeFiLlama · {data.fetchedAt.slice(0, 10)}
              </span>
              <button
                type="button"
                onClick={exportCsv}
                className="btn inline-flex h-8 items-center gap-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
                  <th className="px-4 py-3">Protocol</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">TVL</th>
                  <th className="px-4 py-3 text-right">7d</th>
                  <th className="px-4 py-3 text-right">Since Dec 6</th>
                  <th className="hidden px-4 py-3 md:table-cell">Precompiles</th>
                  <th className="px-4 py-3">Guidance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {visibleProtocols.map((row) => (
                  <tr key={row.slug} className="hover:bg-[var(--surface-2)]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <ProtocolLogo name={row.name} logo={row.logo} />
                        <span className="font-semibold text-[var(--ink)]">{row.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] capitalize text-[var(--ink-muted)]">
                      {row.group}
                    </td>
                    <td className="px-4 py-3">
                      <LedgerBadge token={statusToken(row.advisoryStatus)}>
                        {row.advisoryStatus}
                      </LedgerBadge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[var(--ink)]">
                      {row.nonTvl ? 'N/A' : fmtUsd(row.currentTvl)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[var(--ink-muted)]">
                      {fmtPct(row.change7dPct)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[var(--ink-muted)]">
                      {fmtPct(row.changeSinceDec6Pct)}
                    </td>
                    <td className="hidden px-4 py-3 font-mono text-[11px] text-[var(--ink-faint)] md:table-cell">
                      {row.precompiles}
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-muted)]">
                      <a
                        href={row.guidanceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[var(--brand-strong)] hover:underline"
                      >
                        {row.guidance} <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Standards & Precompile Migration Layer */}
        <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--brand-strong)]" />
              <h2 className="t-h2 text-xl">Precompile &amp; Standards Map</h2>
            </div>
            <Link
              href="/pq"
              className="inline-flex items-center gap-1 font-mono text-xs text-[var(--brand-strong)] hover:underline"
            >
              Post-Quantum Readiness Hub <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            {[
              {
                eip: 196,
                code: '0x06 · ecAdd',
                role: 'alt_bn128 curve addition',
                token: 'withdrawn' as const,
                badge: 'BN254 (Legacy)',
              },
              {
                eip: 197,
                code: '0x07 / 0x08 · ecMul & ecPairing',
                role: 'alt_bn128 pairing check',
                token: 'withdrawn' as const,
                badge: 'BN254 (Legacy)',
              },
              {
                eip: 1108,
                code: 'Istanbul Repricing',
                role: 'Lowered alt_bn128 gas',
                token: 'draft' as const,
                badge: 'Gas Schedule',
              },
              {
                eip: 2537,
                code: '0x0b - 0x11 · BLS12-381',
                role: '128-bit pairing precompiles',
                token: 'final' as const,
                badge: 'Migration Target',
              },
            ].map((item) => (
              <Link
                key={item.eip}
                href={`/eip/${item.eip}`}
                className="group rounded border border-[var(--border)] bg-[var(--paper)] p-4 transition-colors hover:border-[var(--ink)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--brand-strong)]">
                    EIP-{item.eip}
                  </span>
                  <LedgerBadge token={item.token}>{item.badge}</LedgerBadge>
                </div>
                <p className="mt-2 font-mono text-[11px] font-semibold text-[var(--ink)]">
                  {item.code}
                </p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">{item.role}</p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
