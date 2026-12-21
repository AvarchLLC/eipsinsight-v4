'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import ReactECharts from 'echarts-for-react';
import { ArrowRight, ArrowUpRight, Loader2 } from 'lucide-react';
import { ChartWatermark } from '@/components/chart-watermark';
import { chartTooltip } from '@/lib/chart-theme';
import { client } from '@/lib/orpc';
import { CONTRACT_LABELS } from '@/data/contract-labels';
import { Avatar, appLogo } from './_logos';
import { cn } from '@/lib/utils';
import type { AddressLookup, DirectoryExport, Window } from '@/server/orpc/procedures/adoption';
import type { AdoptionInsights, ContractProfile, StandardSeries, TopContract } from '@/server/orpc/procedures/adoption-insights';

// ── shared ──────────────────────────────────────────────────────────────────
export function fmtNum(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e4) return `${(v / 1e3).toFixed(0)}K`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return Math.round(v).toLocaleString();
}
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const AXIS = { color: '#64748b', fontSize: 10 };
const SPLIT = { lineStyle: { color: 'rgba(100, 116, 139, 0.14)' } };

// Transaction types, in envelope order. Colors stay fixed everywhere on the page.
export const TX_TYPE_META = [
  { key: 'dynamicFee', label: 'EIP-1559', long: 'Dynamic fee (EIP-1559)', color: '#0ea5e9' },
  { key: 'legacy', label: 'Legacy', long: 'Legacy (type 0)', color: '#94a3b8' },
  { key: 'setCode', label: 'EIP-7702', long: 'Set code (EIP-7702)', color: '#8b5cf6' },
  { key: 'blob', label: 'EIP-4844', long: 'Blob (EIP-4844)', color: '#f59e0b' },
  { key: 'accessList', label: 'EIP-2930', long: 'Access list (EIP-2930)', color: '#10b981' },
] as const;

export const STD_LABEL: Record<string, string> = {
  token: 'ERC-20 / 721',
  'erc-20': 'ERC-20',
  'erc-721': 'ERC-721',
  'erc-1155': 'ERC-1155',
  'erc-1967': 'ERC-1967 proxy',
  'erc-4626': 'ERC-4626 vault',
  'erc-4337': 'ERC-4337',
  'erc-777': 'ERC-777',
  'erc-5192': 'ERC-5192',
  'erc-2309': 'ERC-2309',
  'erc-3525': 'ERC-3525',
  'erc-4907': 'ERC-4907',
  'erc-6551': 'ERC-6551',
};

const CATEGORY_COLOR: Record<string, string> = {
  Stablecoin: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  Token: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  DEX: 'border-pink-500/30 bg-pink-500/10 text-pink-700 dark:text-pink-300',
  Aggregator: 'border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300',
  'Account abstraction': 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  'NFT market': 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
  Lending: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  Staking: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
  Bridge: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  Infrastructure: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  Privacy: 'border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300',
  Oracle: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  Router: 'border-pink-500/30 bg-pink-500/10 text-pink-700 dark:text-pink-300',
  Proxy: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  'Trading bot': 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  'Bot or relayer': 'border-zinc-500/30 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300',
  Unlabeled: 'border-border bg-muted text-muted-foreground',
};
export { CATEGORY_COLOR };

/** Display name: curated name, else verified contract name, else short address. */
export const contractName = (r: Pick<TopContract, 'name' | 'address' | 'inferred'>) =>
  r.name ?? r.inferred?.verifiedName ?? short(r.address);

export function Card({ title, sub, right, children, className }: {
  title: string;
  sub?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('relative rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5', className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
      {TX_TYPE_META.map((t) => (
        <span key={t.key} className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm" style={{ background: t.color }} />
          {t.label}
        </span>
      ))}
    </div>
  );
}

export function Skeleton({ h = 280 }: { h?: number }) {
  return <div className="w-full animate-pulse rounded-xl bg-muted/50" style={{ height: h }} />;
}

// ── 1. busiest contracts, split by transaction type ────────────────────────
export function TopContractsPanel({ data, windowLabel }: { data: AdoptionInsights | null; windowLabel: string }) {
  const rows = useMemo(() => data?.topContracts ?? [], [data]);
  const option = useMemo(() => {
    const rev = [...rows].reverse();
    return {
      animationDuration: 450,
      grid: { top: 6, right: 56, bottom: 22, left: 130 },
      tooltip: chartTooltip({ trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: number) => fmtNum(v) }),
      xAxis: { type: 'value', splitLine: SPLIT, axisLabel: { ...AXIS, formatter: (v: number) => fmtNum(v) } },
      yAxis: {
        type: 'category',
        data: rev.map((r) => contractName(r)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { ...AXIS, fontSize: 11, width: 120, overflow: 'truncate' },
      },
      series: TX_TYPE_META.map((t, i) => ({
        name: t.long,
        type: 'bar',
        stack: 'tx',
        barWidth: 13,
        itemStyle: { color: t.color, borderRadius: i === TX_TYPE_META.length - 1 ? [0, 3, 3, 0] : 0 },
        data: rev.map((r) => r.mix[t.key]),
        label:
          i === TX_TYPE_META.length - 1
            ? {
                show: true,
                position: 'right',
                color: '#64748b',
                fontSize: 10,
                fontFamily: 'monospace',
                formatter: (p: { dataIndex: number }) => fmtNum(rev[p.dataIndex]?.txs ?? 0),
              }
            : undefined,
      })),
    };
  }, [rows]);

  const sub =
    data && data.contractsWindow !== data.window
      ? 'Last 30 days (a full-year scan is too heavy to run live)'
      : `Transactions sent to each contract, ${windowLabel}, split by transaction type`;

  return (
    <Card title="Busiest contracts and how they're called" sub={sub} right={<Legend />}>
      {!data || !rows.length ? (
        <Skeleton h={420} />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
          <div className="relative h-[440px] xl:col-span-3">
            <ChartWatermark position="center" />
            <ReactECharts option={option} style={{ position: 'absolute', inset: 0, height: '100%', width: '100%' }} notMerge />
          </div>
          <div className="divide-y divide-border xl:col-span-2">
            {rows.slice(0, 10).map((r, i) => (
              <TopContractRow key={r.address} r={r} rank={i + 1} />
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

function TopContractRow({ r, rank }: { r: TopContract; rank: number }) {
  const inferred = r.labelSource === 'inferred'
  const hint = r.inferred
    ? [
        r.inferred.verifiedName ? `verified as ${r.inferred.verifiedName}` : null,
        r.inferred.topCall ? `mostly calls ${r.inferred.topCall}()` : null,
        r.senders < 1000 ? `${fmtNum(r.senders)} senders drive all of it` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;
  return (
    <Link href={`/adoption/contract/${r.address}`} className="group flex items-start gap-2.5 py-2 text-xs">
      <span className="w-4 pt-1 font-mono text-[10px] text-muted-foreground">{rank}</span>
      <Avatar src={appLogo(r.app, r.address, r.category)} label={r.address} size={26} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-foreground group-hover:underline">{contractName(r)}</span>
          {r.app && <span className="text-[10px] text-muted-foreground">{r.app}</span>}
          {!r.name && r.inferred?.verifiedName && <span className="font-mono text-[10px] text-muted-foreground">{short(r.address)}</span>}
          <span
            className={cn(
              'rounded-md border px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide',
              CATEGORY_COLOR[r.category],
              inferred && 'border-dashed',
            )}
            title={inferred ? 'Inferred from the verified contract name and call pattern' : undefined}
          >
            {r.category}
            {inferred ? ' ?' : ''}
          </span>
        </span>
        <span className="mt-1 flex flex-wrap gap-1">
          {r.standards.map((s) => (
            <span key={s} className="rounded border border-border bg-muted/60 px-1 font-mono text-[9px] text-foreground">
              {STD_LABEL[s] ?? s}
            </span>
          ))}
          {hint ? (
            <span className="font-mono text-[9px] text-muted-foreground">{hint}</span>
          ) : (
            !r.standards.length && (
              <span className="font-mono text-[9px] text-muted-foreground">
                {r.emitsEvents ? 'no tracked standard' : 'no standard events (router or executor)'}
              </span>
            )
          )}
        </span>
      </span>
      <span className="shrink-0 text-right font-mono">
        <span className="block font-semibold text-foreground">{fmtNum(r.txs)}</span>
        <span className="block text-[9px] text-muted-foreground">{fmtNum(r.senders)} senders</span>
      </span>
    </Link>
  );
}

// ── 3. standards that ship together ────────────────────────────────────────
const COMBO_NOTE: Record<string, string> = {
  token: 'plain tokens',
  'erc-1967': 'proxies (upgrade logic)',
  'erc-1155': 'multi-token collections',
  'erc-1967+token': 'upgradeable tokens',
  'erc-4626+token': 'vault share tokens',
  'erc-1967+erc-4626+token': 'upgradeable vaults',
  'erc-1155+erc-1967': 'upgradeable collections',
};
export function CombosChart({ data, windowLabel }: { data: AdoptionInsights | null; windowLabel: string }) {
  const rows = (data?.combos ?? []).slice(0, 8);
  const max = Math.max(1, ...rows.map((r) => r.contracts));
  return (
    <Card title="Standards that ship together" sub={`What active contracts implement side by side, ${windowLabel}`}>
      {!data?.combos.length ? (
        <Skeleton h={260} />
      ) : (
        <div className="space-y-2.5">
          {rows.map((r) => {
            const key = r.standards.join('+');
            const pct = (r.contracts / max) * 100;
            return (
              <div key={key} className="text-[11px]">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="flex min-w-0 flex-wrap items-center gap-1">
                    {r.standards.map((s, i) => (
                      <span key={s} className="inline-flex items-center gap-1">
                        {i > 0 && <span className="text-muted-foreground">+</span>}
                        <span className="rounded border border-border bg-muted/60 px-1 font-mono text-[10px] text-foreground">
                          {STD_LABEL[s] ?? s}
                        </span>
                      </span>
                    ))}
                    {COMBO_NOTE[key] && <span className="ml-1 text-muted-foreground">{COMBO_NOTE[key]}</span>}
                  </span>
                  <span className="shrink-0 font-mono font-semibold text-foreground">{fmtNum(r.contracts)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-500"
                    style={{ width: `${Math.max(1.5, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// ── 4. activity per standard, each on its own scale ────────────────────────
const FAMILY_ORDER: StandardSeries['family'][] = ['Tokens', 'Accounts & vaults', 'Protocol features', 'Proxies & extensions'];
const FAMILY_COLOR: Record<StandardSeries['family'], string> = {
  Tokens: '#0ea5e9',
  'Accounts & vaults': '#10b981',
  'Protocol features': '#8b5cf6',
  'Proxies & extensions': '#f59e0b',
};

function Sparkline({ s }: { s: StandardSeries }) {
  const color = FAMILY_COLOR[s.family];
  const option = useMemo(
    () => ({
      animation: false,
      grid: { top: 4, right: 2, bottom: 2, left: 2 },
      tooltip: chartTooltip({ trigger: 'axis', valueFormatter: (v: number) => `${fmtNum(v)} ${s.unit}` }),
      xAxis: { type: 'category', show: false, boundaryGap: false, data: s.points.map((p) => p.t) },
      yAxis: { type: 'value', show: false, min: 'dataMin' },
      series: [
        {
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 1.6, color },
          areaStyle: {
            color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `${color}55` }, { offset: 1, color: `${color}00` }] },
          },
          data: s.points.map((p) => p.v),
        },
      ],
    }),
    [s, color],
  );
  const pts = s.points;
  const last = pts.at(-1)?.v ?? 0;
  const half = Math.max(1, Math.floor(pts.length / 2));
  const avg = (xs: { v: number }[]) => xs.reduce((a, p) => a + p.v, 0) / Math.max(1, xs.length);
  const prev = avg(pts.slice(0, half));
  const recent = avg(pts.slice(half));
  const delta = prev > 0 ? ((recent - prev) / prev) * 100 : null;
  return (
    <Link
      href={`/adoption/${s.id}`}
      className="group rounded-xl border border-border bg-muted/20 p-3 transition-colors hover:border-foreground/30"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-mono text-xs font-bold text-foreground">{s.eip}</div>
          <div className="truncate text-[10px] text-muted-foreground">{s.name}</div>
        </div>
        <div className="text-right">
          <div className="font-mono text-xs font-semibold text-foreground">{fmtNum(last)}</div>
          {delta != null && Math.abs(delta) >= 0.5 && (
            <div className={cn('font-mono text-[10px]', delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
              {delta > 300 ? 'spiky' : `${delta >= 0 ? '+' : ''}${delta.toFixed(0)}%`}
            </div>
          )}
        </div>
      </div>
      <div className="mt-1 h-12">
        <ReactECharts option={option} style={{ height: '100%', width: '100%' }} notMerge />
      </div>
    </Link>
  );
}

export function FamilySparklines({ data }: { data: AdoptionInsights | null }) {
  const gran = data?.seriesGranularity === 'month' ? 'per month' : 'per day, last 30 days';
  return (
    <Card
      title="Activity by standard, grouped"
      sub={`Every standard on its own scale, so EIP-1559 doesn't flatten the rest. Events or transactions ${gran}; change compares the second half of the range with the first.`}
    >
      {!data?.standardSeries.length ? (
        <Skeleton h={320} />
      ) : (
        <div className="space-y-4">
          {FAMILY_ORDER.map((f) => {
            const items = data.standardSeries.filter((s) => s.family === f && s.points.reduce((a, p) => a + p.v, 0) >= 50);
            if (!items.length) return null;
            return (
              <div key={f}>
                <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <span className="h-2 w-2 rounded-full" style={{ background: FAMILY_COLOR[f] }} />
                  {f}
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                  {items.map((s) => (
                    <Sparkline key={s.id} s={s} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// ── 5. inline lookups (callers pass key={address|id} so state resets on change) ─
export function InlineContractResult({ address }: { address: string }) {
  const [lookup, setLookup] = useState<AddressLookup | null>(null);
  const [profile, setProfile] = useState<ContractProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      client.adoption.contract({ address }).catch(() => null),
      client.adoption.contractProfile({ address }).catch(() => null),
    ]).then(([l, p]) => {
      if (cancelled) return;
      setLookup(l);
      setProfile(p);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [address]);

  if (loading) {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-muted/30 px-3.5 py-3 font-mono text-[11px] text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading {short(address)} on-chain…
      </div>
    );
  }
  const total = profile?.txs30d ?? 0;
  return (
    <div className="mt-3 space-y-3 rounded-xl border border-border bg-muted/25 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-foreground">{profile?.name ?? short(address)}</span>
            {profile?.app && <span className="text-[10px] text-muted-foreground">{profile.app}</span>}
            {profile && (
              <span className={cn('rounded-md border px-1.5 py-px text-[9px] font-semibold uppercase', CATEGORY_COLOR[profile.category])}>
                {profile.category}
              </span>
            )}
          </div>
          <div className="font-mono text-[10px] text-muted-foreground">{address}</div>
        </div>
        <Link
          href={`/adoption/contract/${address}`}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground hover:underline"
        >
          Full report <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>

      <div>
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Standards detected</div>
        {lookup?.matches.length ? (
          <div className="flex flex-wrap gap-1.5">
            {lookup.matches.map((m) => (
              <Link
                key={m.id}
                href={`/adoption/${m.id}`}
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                title={`${fmtNum(m.events)} events`}
              >
                {m.eip}
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            {lookup?.isContract
              ? 'Active, but none of the tracked standards.'
              : 'No events since Dencun. Likely a wallet (EOA) or a contract that never emits logs.'}
          </p>
        )}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>Transactions sent to it · 30d</span>
          <span className="font-mono normal-case tracking-normal">
            {fmtNum(total)} txs · {fmtNum(profile?.senders30d ?? 0)} senders
          </span>
        </div>
        {total > 0 && profile ? (
          <>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
              {TX_TYPE_META.map((t) =>
                profile.mix[t.key] > 0 ? (
                  <div key={t.key} style={{ width: `${(profile.mix[t.key] / total) * 100}%`, background: t.color }} title={`${t.long}: ${fmtNum(profile.mix[t.key])}`} />
                ) : null,
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-muted-foreground">
              {TX_TYPE_META.filter((t) => profile.mix[t.key] > 0).map((t) => (
                <span key={t.key} className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: t.color }} />
                  {t.label} {((profile.mix[t.key] / total) * 100).toFixed(1)}%
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="text-[11px] text-muted-foreground">No direct transactions in the last 30 days.</p>
        )}
      </div>
    </div>
  );
}

export function InlineStandardPreview({ id, eip, window }: { id: string; eip: string; window: Window }) {
  const [res, setRes] = useState<DirectoryExport | null>(null);
  const [loading, setLoading] = useState(true);
  const w: Window = window === '24h' ? '24h' : '7d'; // keep the preview fast
  useEffect(() => {
    let cancelled = false;
    client.adoption
      .directory({ id, window: w, limit: 6 })
      .then((r) => !cancelled && setRes(r))
      .catch(() => !cancelled && setRes(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id, w]);

  return (
    <div className="mt-3 rounded-xl border border-border bg-muted/25 p-3.5">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Most active {eip} implementations · {w}
        </span>
        <Link href={`/adoption/${id}`} className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground hover:underline">
          All contracts <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
      {loading ? (
        <div className="flex items-center gap-2 py-2 font-mono text-[11px] text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Finding contracts…
        </div>
      ) : res?.rows.length ? (
        <div className="divide-y divide-border">
          {res.rows.map((r) => (
            <Link
              key={r.address}
              href={`/adoption/contract/${r.address}`}
              className="flex items-center justify-between gap-2 py-1.5 font-mono text-[11px] hover:opacity-80"
            >
              <span className="min-w-0 truncate text-foreground">
                {CONTRACT_LABELS[r.address] ? (
                  <>
                    <span className="font-sans font-semibold">{CONTRACT_LABELS[r.address].name}</span>{' '}
                    <span className="text-muted-foreground">{CONTRACT_LABELS[r.address].app}</span>
                  </>
                ) : (
                  short(r.address)
                )}
              </span>
              <span className="shrink-0 text-muted-foreground">{fmtNum(r.events)} events</span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="py-1 text-[11px] text-muted-foreground">No activity in this window.</p>
      )}
    </div>
  );
}
