'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import ReactECharts from 'echarts-for-react';
import { ChartWatermark } from '@/components/chart-watermark';
import { chartTooltip } from '@/lib/chart-theme';
import { cn } from '@/lib/utils';
import type { AdoptionInsights, TxMix } from '@/server/orpc/procedures/adoption-insights';
import type { AdoptionMarket } from '@/server/orpc/procedures/adoption-market';
import type { Window } from '@/server/orpc/procedures/adoption';
import { Card, Skeleton, TX_TYPE_META, fmtNum } from './_charts';
import { Avatar, appLogo as appLogoFor, tokenLogo } from './_logos';
export { Avatar, appLogo, tokenLogo } from './_logos';

// ── formatting + logos ──────────────────────────────────────────────────────
export function fmtUsd(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e12) return `$${(v / 1e12).toFixed(digits)}T`;
  if (a >= 1e9) return `$${(v / 1e9).toFixed(digits)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(digits)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  if (a >= 1) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(3)}`;
}

export const TOKEN_COLORS: Record<string, string> = {
  USDC: '#2775ca',
  USDT: '#26a17b',
  DAI: '#f5ac37',
  WETH: '#8c8cf0',
  USDS: '#f4b731',
  crvUSD: '#ef4444',
  PYUSD: '#0ea5e9',
  USDe: '#94a3b8',
  stETH: '#00a3ff',
  GHO: '#8b5cf6',
  FDUSD: '#10b981',
  TUSD: '#1e3a8a',
  Other: '#64748b',
};

const AXIS = { color: '#64748b', fontSize: 10 };
const SPLIT = { lineStyle: { color: 'rgba(100, 116, 139, 0.14)' } };

function Toggle<T extends string>({ value, options, onChange }: { value: T; options: { key: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-[11px]">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          className={cn(
            'cursor-pointer rounded-md px-2 py-0.5 font-medium',
            value === o.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── window helpers ──────────────────────────────────────────────────────────
/** Points of a daily/monthly series that fall inside the selected window. */
export function inWindow<T>(series: T[], gran: 'day' | 'month', w: Window): T[] {
  if (gran === 'month') return w === '365d' ? series.slice(-12) : series;
  const n = w === '24h' ? 1 : w === '7d' ? 7 : w === '30d' ? 30 : series.length;
  return series.slice(-n);
}
const sumMix = (m: TxMix) => TX_TYPE_META.reduce((a, t) => a + m[t.key], 0);

// ── stat card with sparkline ────────────────────────────────────────────────
export function Spark({ data, color, height = 34 }: { data: number[]; color: string; height?: number }) {
  const option = useMemo(
    () => ({
      animation: false,
      grid: { top: 2, right: 0, bottom: 0, left: 0 },
      xAxis: { type: 'category', show: false, boundaryGap: false, data: data.map((_, i) => i) },
      yAxis: { type: 'value', show: false, min: 'dataMin' },
      series: [
        {
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 1.5, color },
          areaStyle: {
            color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `${color}55` }, { offset: 1, color: `${color}00` }] },
          },
          data,
        },
      ],
    }),
    [data, color],
  );
  if (data.length < 2) return <div style={{ height }} />;
  return <ReactECharts option={option} style={{ height, width: '100%' }} notMerge opts={{ renderer: 'svg' }} />;
}

export function StatCard({
  label,
  value,
  sub,
  color,
  spark,
  icons,
  loading,
}: {
  label: string;
  value: string;
  sub?: React.ReactNode;
  color: string;
  spark?: number[];
  icons?: { src: string; label: string }[];
  loading?: boolean;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full blur-2xl" style={{ background: `${color}22` }} />
      <div className="relative flex items-start justify-between gap-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
        {icons && icons.length > 0 && (
          <div className="flex -space-x-1.5">
            {icons.slice(0, 4).map((i) => (
              <Avatar key={i.label} src={i.src} label={i.label} size={18} className="ring-2 ring-card" />
            ))}
          </div>
        )}
      </div>
      <div className="relative mt-1.5 font-mono text-2xl font-bold tracking-tight text-foreground">
        {loading ? <span className="inline-block h-7 w-24 animate-pulse rounded-md bg-muted" /> : value}
      </div>
      <div className="relative mt-0.5 min-h-[16px] truncate font-mono text-[10px] text-muted-foreground">{loading ? '' : sub}</div>
      <div className="relative -mx-1 mt-2">{spark && !loading ? <Spark data={spark} color={color} /> : <div className="h-[34px]" />}</div>
    </div>
  );
}

// ── value settled over time, by token ───────────────────────────────────────
export function settlementPoints(m: AdoptionMarket | null) {
  const s = m?.settlementSeries ?? [];
  // The first daily bucket is a partial day (window starts mid-day); drop it.
  return m?.settlementGranularity === 'day' && m.window !== '24h' && s.length > 3 ? s.slice(1) : s;
}

export function ValueFlowChart({ market, windowLabel }: { market: AdoptionMarket | null; windowLabel: string }) {
  const [mode, setMode] = useState<'usd' | 'share'>('usd');
  const pts = useMemo(() => settlementPoints(market), [market]);
  const top = useMemo(() => (market?.tokens ?? []).slice(0, 7).map((t) => t.symbol), [market]);

  const option = useMemo(() => {
    const keys = [...top, 'Other'];
    const rows = pts.map((p) => {
      const r: Record<string, number> = { Other: 0 };
      for (const [k, v] of Object.entries(p.tokens)) {
        if (top.includes(k)) r[k] = v;
        else r.Other += v;
      }
      return r;
    });
    const totals = rows.map((r) => Object.values(r).reduce((a, b) => a + b, 0) || 1);
    return {
      animationDuration: 500,
      grid: { top: 12, right: 12, bottom: 24, left: 56 },
      tooltip: chartTooltip({
        trigger: 'axis',
        valueFormatter: (v: number) => (mode === 'share' ? `${v.toFixed(1)}%` : fmtUsd(v)),
      }),
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: pts.map((p) => p.t),
        axisLine: { lineStyle: { color: 'rgba(100, 116, 139, 0.25)' } },
        axisLabel: { ...AXIS, formatter: (v: string) => (v.length > 10 ? v.slice(11, 16) : v.length > 7 ? v.slice(5) : v) },
      },
      yAxis: {
        type: 'value',
        max: mode === 'share' ? 100 : undefined,
        splitLine: SPLIT,
        axisLabel: { ...AXIS, formatter: (v: number) => (mode === 'share' ? `${v}%` : fmtUsd(v, 0)) },
      },
      series: keys
        .filter((k) => k === 'Other' ? rows.some((r) => r.Other > 0) : true)
        .map((k) => ({
          name: k,
          type: 'line',
          stack: 'v',
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 1, color: TOKEN_COLORS[k] ?? '#64748b' },
          itemStyle: { color: TOKEN_COLORS[k] ?? '#64748b' },
          areaStyle: { opacity: 0.75, color: TOKEN_COLORS[k] ?? '#64748b' },
          emphasis: { focus: 'series' },
          data: rows.map((r, i) => (mode === 'share' ? +(((r[k] ?? 0) / totals[i]) * 100).toFixed(2) : Math.round(r[k] ?? 0))),
        })),
    };
  }, [pts, top, mode]);

  const gran = market?.window === '24h' ? 'hourly' : market?.settlementGranularity === 'month' ? 'monthly' : 'daily';
  return (
    <Card
      title="Stablecoin & ETH value settling on-chain"
      sub={`Net ERC-20 value settled per ${gran === 'hourly' ? 'hour' : gran === 'monthly' ? 'month' : 'day'}, ${windowLabel}. Router hops and flash loans cancel out.`}
      right={<Toggle value={mode} onChange={setMode} options={[{ key: 'usd', label: 'USD' }, { key: 'share', label: 'Share' }]} />}
      className="h-full"
    >
      {!market ? (
        <Skeleton h={300} />
      ) : pts.length < 2 ? (
        <div className="flex h-[300px] flex-col items-center justify-center gap-1 text-center text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">Long-window history is still being built</span>
          <span>Monthly settlement snapshots appear once the scheduler has run. Short windows (24H to 30D) are live.</span>
        </div>
      ) : (
        <>
          <div className="relative h-[290px]">
            <ChartWatermark position="center" />
            <ReactECharts option={option} style={{ position: 'absolute', inset: 0, height: '100%', width: '100%' }} notMerge />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {[...top, 'Other'].map((k) => {
              const t = market.tokens.find((x) => x.symbol === k);
              return (
                <span key={k} className="inline-flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                  {t ? <Avatar src={tokenLogo(t.address)} label={k} size={14} /> : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: TOKEN_COLORS.Other }} />}
                  {k}
                </span>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}

export function TokenBoard({ market }: { market: AdoptionMarket | null }) {
  const tokens = useMemo(() => market?.tokens ?? [], [market]);
  const total = Math.max(1, tokens.reduce((s, t) => s + t.usd, 0));
  const usd = tokens.filter((t) => !['WETH', 'stETH'].includes(t.symbol)).reduce((s, t) => s + t.usd, 0);
  const option = useMemo(
    () => ({
      animationDuration: 500,
      tooltip: chartTooltip({ trigger: 'item', valueFormatter: (v: number) => fmtUsd(v) }),
      series: [
        {
          type: 'pie',
          radius: ['62%', '88%'],
          padAngle: 1.5,
          itemStyle: { borderRadius: 4 },
          label: { show: false },
          data: tokens.map((t) => ({ name: t.symbol, value: Math.round(t.usd), itemStyle: { color: TOKEN_COLORS[t.symbol] ?? '#64748b' } })),
        },
      ],
    }),
    [tokens],
  );
  return (
    <Card title="Who carries the value" sub="Share of net settled value by token" className="h-full">
      {!market ? (
        <Skeleton h={300} />
      ) : !tokens.length ? (
        <p className="py-16 text-center text-xs text-muted-foreground">Token breakdown for this window is still being built.</p>
      ) : (
        <div className="space-y-3">
          <div className="relative mx-auto h-[150px] w-[150px]">
            <ReactECharts option={option} style={{ height: '100%', width: '100%' }} notMerge />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-[10px] uppercase text-muted-foreground">stablecoins</span>
              <span className="font-mono text-lg font-bold text-foreground">{((usd / total) * 100).toFixed(0)}%</span>
            </div>
          </div>
          <div className="space-y-1.5">
            {tokens.slice(0, 7).map((t) => {
              const pct = (t.usd / total) * 100;
              return (
                <Link key={t.address} href={`/adoption/contract/${t.address}`} className="flex items-center gap-2 text-[11px] hover:opacity-80">
                  <Avatar src={tokenLogo(t.address)} label={t.symbol} size={18} />
                  <span className="w-12 font-mono font-semibold text-foreground">{t.symbol}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(1.5, pct)}%`, background: TOKEN_COLORS[t.symbol] ?? '#64748b' }} />
                  </span>
                  <span className="w-16 text-right font-mono text-muted-foreground">{fmtUsd(t.usd, 1)}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}

// ── transaction volume / fees by type ───────────────────────────────────────
export function VolumeChart({ data, window }: { data: AdoptionInsights | null; window: Window }) {
  const [mode, setMode] = useState<'txs' | 'fees' | 'share'>('txs');
  const series = useMemo(() => data?.txTypeSeries ?? [], [data]);
  const monthly = data?.txTypeGranularity === 'month';
  const winStart = useMemo(() => {
    const inW = inWindow(series, monthly ? 'month' : 'day', window);
    return inW.length && inW.length < series.length ? inW[0].t : null;
  }, [series, monthly, window]);

  const option = useMemo(() => {
    const totals = series.map((p) => sumMix(mode === 'fees' ? p.fees : p.mix) || 1);
    const fmt = (v: number) => (mode === 'share' ? `${v.toFixed(2)}%` : mode === 'fees' ? fmtUsd(v) : fmtNum(v));
    return {
      animationDuration: 450,
      grid: { top: 12, right: 12, bottom: 24, left: 52 },
      tooltip: chartTooltip({ trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: fmt }),
      xAxis: {
        type: 'category',
        data: series.map((p) => p.t),
        axisLine: { lineStyle: { color: 'rgba(100, 116, 139, 0.25)' } },
        axisLabel: { ...AXIS, formatter: (v: string) => (v.length > 7 ? v.slice(5) : v) },
      },
      yAxis: {
        type: 'value',
        max: mode === 'share' ? 100 : undefined,
        splitLine: SPLIT,
        axisLabel: { ...AXIS, formatter: (v: number) => (mode === 'share' ? `${v}%` : mode === 'fees' ? fmtUsd(v, 0) : fmtNum(v)) },
      },
      series: TX_TYPE_META.map((t, i) => ({
        name: t.long,
        type: 'bar',
        stack: 'v',
        barMaxWidth: 14,
        itemStyle: { color: t.color, borderRadius: i === TX_TYPE_META.length - 1 ? [2, 2, 0, 0] : 0 },
        data: series.map((p, j) => {
          const m = mode === 'fees' ? p.fees : p.mix;
          return mode === 'share' ? +((m[t.key] / totals[j]) * 100).toFixed(3) : Math.round(m[t.key]);
        }),
        ...(i === 0 && winStart
          ? {
              markArea: {
                silent: true,
                itemStyle: { color: 'rgba(14, 165, 233, 0.07)' },
                data: [[{ xAxis: winStart }, { xAxis: series.at(-1)?.t }]],
              },
            }
          : {}),
      })),
    };
  }, [series, mode, winStart]);

  return (
    <Card
      title="Transaction volume by type"
      sub={`${monthly ? 'Monthly' : 'Daily'} mainnet transactions by envelope type. The shaded band is the selected window.`}
      right={
        <Toggle
          value={mode}
          onChange={setMode}
          options={[
            { key: 'txs', label: 'Volume' },
            { key: 'fees', label: 'Fees $' },
            { key: 'share', label: 'Share' },
          ]}
        />
      }
      className="h-full"
    >
      {!series.length ? (
        <Skeleton h={300} />
      ) : (
        <>
          <div className="relative h-[290px]">
            <ChartWatermark position="center" />
            <ReactECharts option={option} style={{ position: 'absolute', inset: 0, height: '100%', width: '100%' }} notMerge />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
            {TX_TYPE_META.map((t) => (
              <span key={t.key} className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm" style={{ background: t.color }} />
                {t.long}
              </span>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

// ── what a transaction costs (fee per tx by type) ──────────────────────────
export function CostPerTx({ data, window, windowLabel }: { data: AdoptionInsights | null; window: Window; windowLabel: string }) {
  const pts = useMemo(
    () => (data ? inWindow(data.txTypeSeries, data.txTypeGranularity, window) : []),
    [data, window],
  );
  const rows = useMemo(() => {
    const txs = { ...Object.fromEntries(TX_TYPE_META.map((t) => [t.key, 0])) } as TxMix;
    const fees = { ...txs };
    for (const p of pts) for (const t of TX_TYPE_META) {
      txs[t.key] += p.mix[t.key];
      fees[t.key] += p.fees[t.key];
    }
    return TX_TYPE_META.filter((t) => txs[t.key] > 0)
      .map((t) => ({ ...t, txs: txs[t.key], fees: fees[t.key], per: fees[t.key] / txs[t.key] }))
      .sort((a, b) => b.per - a.per);
  }, [pts]);
  const max = Math.max(...rows.map((r) => r.per), 0.0001);
  const avgLine = useMemo(
    () => (data?.txTypeSeries ?? []).map((p) => sumMix(p.fees) / Math.max(1, sumMix(p.mix))),
    [data],
  );
  const totalFees = rows.reduce((s, r) => s + r.fees, 0);
  const totalTxs = rows.reduce((s, r) => s + r.txs, 0);

  return (
    <Card title="What a transaction costs" sub={`Average execution fee per transaction, ${windowLabel}`} className="h-full">
      {!data?.txTypeSeries.length ? (
        <Skeleton h={300} />
      ) : (
        <div className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <div className="font-mono text-3xl font-bold text-foreground">{fmtUsd(totalFees / Math.max(1, totalTxs), 3)}</div>
              <div className="font-mono text-[10px] text-muted-foreground">
                average · {fmtUsd(totalFees)} over {fmtNum(totalTxs)} txs
              </div>
            </div>
            <div className="w-28">
              <Spark data={avgLine} color="#0ea5e9" height={40} />
            </div>
          </div>
          <div className="space-y-2.5">
            {rows.map((r) => (
              <div key={r.key} className="text-[11px]">
                <div className="mb-1 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />
                    {r.long}
                  </span>
                  <span className="font-mono font-semibold text-foreground">{fmtUsd(r.per, 3)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(2, (r.per / max) * 100)}%`, background: r.color }} />
                </div>
              </div>
            ))}
          </div>
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            Execution gas only. Blob transactions also pay a separate blob fee, which is not included here.
          </p>
        </div>
      )}
    </Card>
  );
}

// ── apps people use ─────────────────────────────────────────────────────────
const APP_BAR: Record<string, string> = {
  Stablecoin: '#10b981',
  Token: '#0ea5e9',
  DEX: '#ec4899',
  Aggregator: '#d946ef',
  'Account abstraction': '#8b5cf6',
  'NFT market': '#f97316',
  Lending: '#6366f1',
  Staking: '#06b6d4',
  Bridge: '#f59e0b',
  Privacy: '#14b8a6',
  Oracle: '#3b82f6',
  Infrastructure: '#64748b',
};

export function AppsBoard({ data, windowLabel }: { data: AdoptionInsights | null; windowLabel: string }) {
  const [metric, setMetric] = useState<'txs' | 'senders'>('senders');
  const apps = useMemo(
    () =>
      (data?.apps ?? [])
        .filter((a) => a.category !== 'Privacy' && a.txs >= 100)
        .sort((a, b) => b[metric] - a[metric])
        .slice(0, 14),
    [data, metric],
  );
  const max = Math.max(1, ...apps.map((a) => a[metric]));
  return (
    <Card
      title="Apps people actually use"
      sub={`Known contracts grouped by app, ${windowLabel}. Senders are distinct addresses calling the app directly.`}
      right={<Toggle value={metric} onChange={setMetric} options={[{ key: 'senders', label: 'Users' }, { key: 'txs', label: 'Transactions' }]} />}
      className="h-full"
    >
      {!apps.length ? (
        <Skeleton h={380} />
      ) : (
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
          {apps.map((a, i) => (
            <div key={a.app} className="flex items-center gap-2.5 py-1">
              <span className="w-4 font-mono text-[10px] text-muted-foreground">{i + 1}</span>
              <Avatar src={appLogoFor(a.app)} label={a.app} size={26} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-foreground">{a.app}</span>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-foreground">{fmtNum(a[metric])}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(1.5, (a[metric] / max) * 100)}%`, background: APP_BAR[a.category] ?? '#64748b' }} />
                  </div>
                  <span className="w-20 shrink-0 truncate text-right text-[9px] uppercase tracking-wide text-muted-foreground">{a.category}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export function PrivacySpotlight({ data, windowLabel }: { data: AdoptionInsights | null; windowLabel: string }) {
  const apps = useMemo(() => (data?.apps ?? []).filter((a) => a.category === 'Privacy').sort((a, b) => b.txs - a.txs), [data]);
  const max = Math.max(1, ...apps.map((a) => a.txs));
  return (
    <Card title="Privacy apps" sub={`Shielded pools on mainnet, ${windowLabel}`} className="h-full">
      {!data ? (
        <Skeleton h={380} />
      ) : !apps.length ? (
        <p className="py-16 text-center text-xs text-muted-foreground">No privacy-pool activity in this window.</p>
      ) : (
        <div className="space-y-4">
          {apps.map((a) => (
            <div key={a.app} className="rounded-xl border border-border bg-muted/25 p-3">
              <div className="flex items-center gap-2.5">
                <Avatar src={appLogoFor(a.app)} label={a.app} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-foreground">{a.app}</div>
                  <div className="font-mono text-[10px] text-muted-foreground">
                    {a.contracts} contract{a.contracts > 1 ? 's' : ''} tracked
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-bold text-foreground">{fmtNum(a.txs)}</div>
                  <div className="text-[9px] text-muted-foreground">{fmtNum(a.senders)} users</div>
                </div>
              </div>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-400" style={{ width: `${Math.max(2, (a.txs / max) * 100)}%` }} />
              </div>
            </div>
          ))}
          <Link href="/bn254" className="block rounded-xl border border-dashed border-border px-3 py-2 text-center text-[11px] font-medium text-muted-foreground hover:text-foreground">
            Flows, TVL and BN254 exposure on the live tracker →
          </Link>
        </div>
      )}
    </Card>
  );
}
