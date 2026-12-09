'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ExternalLink, Flame, RefreshCw } from 'lucide-react';
import type { Bn254LiveData, LiveProtocolId } from '@/lib/bn254-live';
import { ChartWatermark } from '@/components/chart-watermark';
import { ChartFooter } from '@/components/chart-footer';
import { cn } from '@/lib/utils';

type DirFilter = 'all' | 'deposit' | 'withdrawal';
type ProtoFilter = 'all' | LiveProtocolId;
type TimeWindow = '15m' | '30m' | '1h' | '6h' | '24h';

const TIME_WINDOWS: Array<{ id: TimeWindow; label: string; desc: string }> = [
  { id: '15m', label: '15m', desc: 'Last 15 min · 1 bar = 1 min' },
  { id: '30m', label: '30m', desc: 'Last 30 min · 1 bar = 1 min' },
  { id: '1h', label: '1h', desc: 'Last 1 hour · 1 bar = 1 min' },
  { id: '6h', label: '6h', desc: 'Last 6 hours · 1 bar = 15 min' },
  { id: '24h', label: '24h', desc: 'Last 24 hours · 1 bar = 1 hour' },
];

const PROTOCOL_STYLE: Record<
  LiveProtocolId,
  { label: string; logo: string; dot: string; badge: string }
> = {
  railgun: {
    label: 'RAILGUN',
    logo: 'https://icons.llamao.fi/icons/protocols/railgun',
    dot: 'bg-sky-500',
    badge: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  'privacy-pools': {
    label: 'Privacy Pools',
    logo: 'https://icons.llamao.fi/icons/protocols/privacy-pools',
    dot: 'bg-emerald-500',
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  'tornado-cash': {
    label: 'Tornado Cash',
    logo: 'https://icons.llamao.fi/icons/protocols/tornado-cash',
    dot: 'bg-zinc-500',
    badge: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300',
  },
};

function ProtocolAvatar({ protocol }: { protocol: LiveProtocolId }) {
  const [broken, setBroken] = useState(false);
  const meta = PROTOCOL_STYLE[protocol];
  if (broken) {
    return <span className={cn('h-2 w-2 rounded-full shrink-0', meta.dot)} />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={meta.logo}
      alt={meta.label}
      width={16}
      height={16}
      onError={() => setBroken(true)}
      className="h-4 w-4 rounded-full object-cover shrink-0 bg-muted"
    />
  );
}

export function formatUsdCompact(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function formatAmount(amount: number, symbol: string): string {
  if (amount >= 1000) return `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${symbol}`;
  if (amount >= 1) return `${amount.toFixed(2)} ${symbol}`;
  return `${amount.toFixed(4)} ${symbol}`;
}

function formatRelative(epochMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - epochMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export function LiveFlowWidget({
  data,
  onRefresh,
  countdown,
  refreshing,
}: {
  data: Bn254LiveData;
  onRefresh: () => void;
  countdown: number;
  refreshing: boolean;
}) {
  const [dirFilter, setDirFilter] = useState<DirFilter>('all');
  const [protoFilter, setProtoFilter] = useState<ProtoFilter>('all');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('30m');
  const [hoveredMin, setHoveredMin] = useState<number | null>(null);
  const [showAllFeed, setShowAllFeed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const buckets = useMemo(() => {
    if (timeWindow === '15m' || timeWindow === '30m' || timeWindow === '1h') {
      const sliceCount = timeWindow === '15m' ? 15 : timeWindow === '30m' ? 30 : 60;
      const src = (data.minuteBuckets60m?.length ? data.minuteBuckets60m : data.minuteBuckets30m).slice(-sliceCount);
      return src.map((b) => {
        const filtered = b.events.filter((e) => protoFilter === 'all' || e.protocol === protoFilter);
        const depositUsd =
          dirFilter === 'withdrawal'
            ? 0
            : filtered.filter((e) => e.direction === 'deposit').reduce((s, e) => s + e.usdValue, 0);
        const withdrawalUsd =
          dirFilter === 'deposit'
            ? 0
            : filtered.filter((e) => e.direction === 'withdrawal').reduce((s, e) => s + e.usdValue, 0);
        const depositCount =
          dirFilter === 'withdrawal' ? 0 : filtered.filter((e) => e.direction === 'deposit').length;
        const withdrawalCount =
          dirFilter === 'deposit' ? 0 : filtered.filter((e) => e.direction === 'withdrawal').length;
        const depositEvents =
          dirFilter === 'withdrawal' ? [] : filtered.filter((e) => e.direction === 'deposit');
        const withdrawalEvents =
          dirFilter === 'deposit' ? [] : filtered.filter((e) => e.direction === 'withdrawal');
        return {
          minuteIso: b.minuteIso,
          label: b.label,
          depositUsd,
          withdrawalUsd,
          depositCount,
          withdrawalCount,
          depositEvents,
          withdrawalEvents,
        };
      });
    }

    // 6h (72 x 5m -> 24 x 15m) or 24h (288 x 5m -> 24 x 1h)
    const src5m = timeWindow === '6h' ? data.fiveMinBuckets24h.slice(-72) : data.fiveMinBuckets24h;
    const chunkSize = timeWindow === '6h' ? 3 : 12;
    const grouped: Array<{
      minuteIso: string;
      label: string;
      depositUsd: number;
      withdrawalUsd: number;
      depositCount: number;
      withdrawalCount: number;
      depositEvents: typeof data.minuteBuckets30m[number]['events'];
      withdrawalEvents: typeof data.minuteBuckets30m[number]['events'];
    }> = [];
    for (let i = 0; i < src5m.length; i += chunkSize) {
      const chunk = src5m.slice(i, i + chunkSize);
      if (chunk.length === 0) continue;
      const d = new Date(chunk[0].bucketIso);
      const label = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
      const dep =
        dirFilter === 'withdrawal'
          ? 0
          : chunk.reduce(
              (s, x) => s + (protoFilter === 'all' ? x.depositUsd : (x.byProtocol?.[protoFilter]?.depositUsd ?? 0)),
              0,
            );
      const wd =
        dirFilter === 'deposit'
          ? 0
          : chunk.reduce(
              (s, x) => s + (protoFilter === 'all' ? x.withdrawalUsd : (x.byProtocol?.[protoFilter]?.withdrawalUsd ?? 0)),
              0,
            );
      const depCnt =
        dirFilter === 'withdrawal'
          ? 0
          : chunk.reduce(
              (s, x) =>
                s +
                (protoFilter === 'all'
                  ? Object.values(x.byProtocol ?? {}).reduce((a, b) => a + b.depositCount, 0)
                  : (x.byProtocol?.[protoFilter]?.depositCount ?? 0)),
              0,
            );
      const wdCnt =
        dirFilter === 'deposit'
          ? 0
          : chunk.reduce(
              (s, x) =>
                s +
                (protoFilter === 'all'
                  ? Object.values(x.byProtocol ?? {}).reduce((a, b) => a + b.withdrawalCount, 0)
                  : (x.byProtocol?.[protoFilter]?.withdrawalCount ?? 0)),
              0,
            );
      grouped.push({
        minuteIso: chunk[0].bucketIso,
        label,
        depositUsd: dep,
        withdrawalUsd: wd,
        depositCount: depCnt,
        withdrawalCount: wdCnt,
        depositEvents: [],
        withdrawalEvents: [],
      });
    }
    return grouped;
  }, [data.minuteBuckets30m, data.minuteBuckets60m, data.fiveMinBuckets24h, dirFilter, protoFilter, timeWindow]);

  const totalsWindow = useMemo(() => {
    if (timeWindow === '24h' && protoFilter === 'all') {
      return {
        depositUsd: dirFilter === 'withdrawal' ? 0 : data.summary24h.depositUsd,
        withdrawalUsd: dirFilter === 'deposit' ? 0 : data.summary24h.withdrawalUsd,
        depositCount: dirFilter === 'withdrawal' ? 0 : data.summary24h.depositCount,
        withdrawalCount: dirFilter === 'deposit' ? 0 : data.summary24h.withdrawalCount,
      };
    }
    return buckets.reduce(
      (acc, b) => ({
        depositUsd: acc.depositUsd + b.depositUsd,
        withdrawalUsd: acc.withdrawalUsd + b.withdrawalUsd,
        depositCount: acc.depositCount + b.depositCount,
        withdrawalCount: acc.withdrawalCount + b.withdrawalCount,
      }),
      { depositUsd: 0, withdrawalUsd: 0, depositCount: 0, withdrawalCount: 0 },
    );
  }, [buckets, data.summary24h, dirFilter, protoFilter, timeWindow]);

  const maxSide = useMemo(() => {
    return Math.max(
      1000,
      ...buckets.map((b) => Math.max(b.depositUsd, b.withdrawalUsd)),
    );
  }, [buckets]);

  const scrubber24h = useMemo(() => {
    return data.fiveMinBuckets24h.map((b) => {
      const depositUsd =
        dirFilter === 'withdrawal'
          ? 0
          : protoFilter === 'all'
            ? b.depositUsd
            : (b.byProtocol?.[protoFilter]?.depositUsd ?? 0);
      const withdrawalUsd =
        dirFilter === 'deposit'
          ? 0
          : protoFilter === 'all'
            ? b.withdrawalUsd
            : (b.byProtocol?.[protoFilter]?.withdrawalUsd ?? 0);
      return { bucketIso: b.bucketIso, depositUsd, withdrawalUsd };
    });
  }, [data.fiveMinBuckets24h, dirFilter, protoFilter]);

  const max24h = useMemo(() => {
    return Math.max(
      1000,
      ...scrubber24h.map((b) => Math.max(b.depositUsd, b.withdrawalUsd)),
    );
  }, [scrubber24h]);

  const filteredEvents = useMemo(() => {
    const list = data.recentEvents
      .filter((e) => (dirFilter === 'all' ? true : e.direction === dirFilter))
      .filter((e) => (protoFilter === 'all' ? true : e.protocol === protoFilter));
    return showAllFeed ? list.slice(0, 18) : list.slice(0, 4);
  }, [data.recentEvents, dirFilter, protoFilter, showAllFeed]);

  const totalFilteredCount = useMemo(() => {
    return data.recentEvents
      .filter((e) => (dirFilter === 'all' ? true : e.direction === dirFilter))
      .filter((e) => (protoFilter === 'all' ? true : e.protocol === protoFilter)).length;
  }, [data.recentEvents, dirFilter, protoFilter]);

  const activeBucket = hoveredMin !== null ? buckets[hoveredMin] : null;

  if (!data.available) {
    return (
      <div className="rounded-2xl border border-border/70 bg-card/60 p-8 text-center text-sm text-muted-foreground">
        Live Ethereum Mainnet event stream unavailable in this environment.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-sm">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Recent Deposits &amp; Withdrawals
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Mainnet Live
          </span>
          <div className="flex items-center gap-3.5 text-xs">
            <span className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400 font-medium tabular-nums">
              <span className="h-2 w-2 rounded-full bg-sky-500 shadow-[0_0_8px_rgba(56,189,248,0.6)]" />
              Deposits {formatUsdCompact(totalsWindow.depositUsd)}
              {totalsWindow.depositCount > 0 && (
                <span className="text-muted-foreground font-normal">({totalsWindow.depositCount})</span>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium tabular-nums">
              <span className="h-2 w-2 rounded-full bg-amber-500 shadow-[0_0_8px_rgba(251,146,60,0.6)]" />
              Withdrawals {formatUsdCompact(totalsWindow.withdrawalUsd)}
              {totalsWindow.withdrawalCount > 0 && (
                <span className="text-muted-foreground font-normal">({totalsWindow.withdrawalCount})</span>
              )}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Time Window Selector */}
          <div className="inline-flex rounded-xl border border-border/80 bg-muted/40 p-0.5 text-xs">
            {TIME_WINDOWS.map((tw) => (
              <button
                key={tw.id}
                type="button"
                onClick={() => {
                  setTimeWindow(tw.id);
                  setHoveredMin(null);
                }}
                className={cn(
                  'rounded-lg px-2 py-1 font-mono font-medium transition-all cursor-pointer',
                  timeWindow === tw.id
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {tw.label}
              </button>
            ))}
          </div>

          {/* Direction Filter */}
          <div className="inline-flex rounded-xl border border-border/80 bg-muted/40 p-0.5 text-xs">
            {(['all', 'deposit', 'withdrawal'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDirFilter(d)}
                className={cn(
                  'rounded-lg px-2.5 py-1 font-medium capitalize transition-all cursor-pointer',
                  dirFilter === d
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {d === 'all' ? 'All' : d === 'deposit' ? 'Deposits' : 'Withdrawals'}
              </button>
            ))}
          </div>

          {/* Protocol Filter */}
          <div className="inline-flex rounded-xl border border-border/80 bg-muted/40 p-0.5 text-xs">
            {(
              [
                { id: 'all', label: 'All Pools' },
                { id: 'railgun', label: 'RAILGUN' },
                { id: 'privacy-pools', label: 'Privacy Pools' },
                { id: 'tornado-cash', label: 'Legacy' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setProtoFilter(p.id)}
                className={cn(
                  'rounded-lg px-2.5 py-1 font-medium transition-all cursor-pointer',
                  protoFilter === p.id
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-muted/40 px-3 py-1.5 text-[11px] font-mono text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer"
            title="Refresh live block stream"
          >
            <RefreshCw className={cn('h-3 w-3', refreshing && 'animate-spin')} />
            Next block {countdown}s
          </button>
        </div>
      </div>

      {/* Hover Status Strip */}
      <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground min-h-[20px]">
        <span>{TIME_WINDOWS.find((t) => t.id === timeWindow)?.desc} · Height = USD value</span>
        {activeBucket ? (
          <span className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-2 py-0.5 font-mono text-foreground shadow-sm">
            <span>{activeBucket.label} UTC</span>
            <span className="text-sky-600 dark:text-sky-400">
              +{formatUsdCompact(activeBucket.depositUsd)}
              {activeBucket.depositCount > 0 ? ` (${activeBucket.depositCount})` : ''}
            </span>
            <span className="text-amber-600 dark:text-amber-400">
              -{formatUsdCompact(activeBucket.withdrawalUsd)}
              {activeBucket.withdrawalCount > 0 ? ` (${activeBucket.withdrawalCount})` : ''}
            </span>
          </span>
        ) : (
          <span className="font-mono">Block #{data.latestBlock.toLocaleString()}</span>
        )}
      </div>

      {/* 30-Minute Diverging Bar Chart with Y-Axis Scale & Gridlines */}
      <div className="relative rounded-xl border border-border bg-muted/20 p-3.5 pt-5">
        <ChartWatermark position="bottom-right" />

        {/* Rich Floating Hover Card */}
        {activeBucket && (activeBucket.depositCount > 0 || activeBucket.withdrawalCount > 0) && (
          <div className="pointer-events-none absolute left-16 top-3 z-30 w-72 rounded-xl border border-border bg-popover/95 p-3 text-xs shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-border/60 pb-1.5 mb-2">
              <span className="font-mono font-semibold text-foreground">{activeBucket.label} UTC</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {activeBucket.depositCount + activeBucket.withdrawalCount} tx(s)
              </span>
            </div>
            <div className="space-y-1.5">
              {[...activeBucket.depositEvents, ...activeBucket.withdrawalEvents].slice(0, 4).map((ev, idx) => (
                <div key={`${ev.txHash}-${idx}`} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full shrink-0',
                        ev.direction === 'deposit' ? 'bg-sky-500' : 'bg-amber-500',
                      )}
                    />
                    <ProtocolAvatar protocol={ev.protocol} />
                    <span className="truncate font-medium text-foreground">{PROTOCOL_STYLE[ev.protocol].label}</span>
                  </span>
                  <span className="font-mono text-muted-foreground shrink-0">
                    {formatAmount(ev.amount, ev.symbol)}
                  </span>
                  <span className="font-mono font-semibold text-foreground shrink-0">
                    {formatUsdCompact(ev.usdValue)}
                  </span>
                </div>
              ))}
              {activeBucket.depositEvents.length + activeBucket.withdrawalEvents.length === 0 && (
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-sky-600 dark:text-sky-400">+{formatUsdCompact(activeBucket.depositUsd)}</span>
                  <span className="text-amber-600 dark:text-amber-400">-{formatUsdCompact(activeBucket.withdrawalUsd)}</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex gap-2.5">
          {/* Y-Axis Labels */}
          <div className="w-12 shrink-0 h-56 flex flex-col justify-between text-right font-mono text-[10px] text-muted-foreground/80 py-0.5 select-none">
            <span>+{formatUsdCompact(maxSide)}</span>
            <span>+{formatUsdCompact(maxSide / 2)}</span>
            <span className="text-foreground/70 font-semibold">$0</span>
            <span>-{formatUsdCompact(maxSide / 2)}</span>
            <span>-{formatUsdCompact(maxSide)}</span>
          </div>

          {/* Chart Canvas */}
          <div className="relative flex-1 h-56 flex flex-col">
            {/* Background horizontal gridlines */}
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
              <div className="border-t border-dashed border-border/30" />
              <div className="border-t border-dashed border-border/30" />
              <div className="border-t border-border/80" />
              <div className="border-t border-dashed border-border/30" />
              <div className="border-t border-dashed border-border/30" />
            </div>

            {/* Top Half: Deposits */}
            <div className="relative z-10 flex-1 flex items-end gap-[4px] pb-[1px]">
              {buckets.map((b, i) => {
                const hPct = b.depositUsd > 0 ? Math.max(5, Math.min(100, (b.depositUsd / maxSide) * 100)) : 0;
                const isLast = i === buckets.length - 1;
                const topProto = b.depositEvents[0]?.protocol;
                return (
                  <div
                    key={`up-${b.minuteIso}`}
                    onMouseEnter={() => setHoveredMin(i)}
                    onMouseLeave={() => setHoveredMin(null)}
                    className={cn(
                      'flex-1 h-full flex items-end justify-center cursor-crosshair rounded-t transition-colors',
                      hoveredMin === i && 'bg-sky-500/10',
                      isLast && 'ring-1 ring-inset ring-primary/30 rounded-t',
                    )}
                  >
                    {hPct > 0 && (
                      <div
                        style={{ height: `${hPct}%` }}
                        className="w-full max-w-[18px] rounded-t-md bg-gradient-to-t from-sky-600/85 via-sky-400 to-cyan-300 shadow-[0_0_12px_rgba(56,189,248,0.3)] transition-all duration-300 flex items-center justify-center overflow-hidden"
                      >
                        {topProto && hPct >= 28 && <ProtocolAvatar protocol={topProto} />}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom Half: Withdrawals */}
            <div className="relative z-10 flex-1 flex items-start gap-[4px] pt-[1px]">
              {buckets.map((b, i) => {
                const hPct = b.withdrawalUsd > 0 ? Math.max(5, Math.min(100, (b.withdrawalUsd / maxSide) * 100)) : 0;
                const isLast = i === buckets.length - 1;
                const topProto = b.withdrawalEvents[0]?.protocol;
                return (
                  <div
                    key={`dn-${b.minuteIso}`}
                    onMouseEnter={() => setHoveredMin(i)}
                    onMouseLeave={() => setHoveredMin(null)}
                    className={cn(
                      'flex-1 h-full flex items-start justify-center cursor-crosshair rounded-b transition-colors',
                      hoveredMin === i && 'bg-amber-500/10',
                      isLast && 'ring-1 ring-inset ring-primary/30 rounded-b',
                    )}
                  >
                    {hPct > 0 && (
                      <div
                        style={{ height: `${hPct}%` }}
                        className="w-full max-w-[18px] rounded-b-md bg-gradient-to-b from-amber-600/85 via-amber-400 to-orange-300 shadow-[0_0_12px_rgba(251,146,60,0.3)] transition-all duration-300 flex items-center justify-center overflow-hidden"
                      >
                        {topProto && hPct >= 28 && <ProtocolAvatar protocol={topProto} />}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* X-Axis Labels */}
        <div className="mt-2 pl-14 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
          <span>{buckets[0]?.label ?? ''} UTC</span>
          <span>{buckets[Math.floor(buckets.length / 3)]?.label ?? ''}</span>
          <span>{buckets[Math.floor((buckets.length * 2) / 3)]?.label ?? ''}</span>
          <span className="text-foreground font-semibold">Now ({buckets[buckets.length - 1]?.label ?? ''})</span>
        </div>

        {/* 24h Scrubber Strip */}
        <div className="mt-3.5 pt-3 border-t border-border/50">
          <div className="h-11 flex items-center gap-[1.5px] rounded-md bg-muted/20 px-1 py-1">
            {scrubber24h.map((b) => {
              const up = b.depositUsd > 0 ? Math.max(12, Math.min(100, (b.depositUsd / max24h) * 100)) : 0;
              const dn = b.withdrawalUsd > 0 ? Math.max(12, Math.min(100, (b.withdrawalUsd / max24h) * 100)) : 0;
              return (
                <div key={b.bucketIso} className="flex-1 h-full flex flex-col">
                  <div className="flex-1 flex items-end">
                    {up > 0 && <div style={{ height: `${up}%` }} className="w-full bg-sky-400/75 rounded-t-[1px]" />}
                  </div>
                  <div className="h-[1px] bg-border/40" />
                  <div className="flex-1 flex items-start">
                    {dn > 0 && <div style={{ height: `${dn}%` }} className="w-full bg-amber-400/75 rounded-b-[1px]" />}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
            <span>24h ago</span>
            <span>5-minute buckets · Ethereum Mainnet</span>
            <span className="text-foreground font-medium">Now</span>
          </div>
        </div>
      </div>

      {/* Live Transaction Feed */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-background">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
              <th className="py-2.5 pl-3 text-left font-medium">Time</th>
              <th className="py-2.5 text-left font-medium">Type</th>
              <th className="py-2.5 text-left font-medium">Protocol</th>
              <th className="py-2.5 text-right font-medium">Amount</th>
              <th className="py-2.5 text-right font-medium">USD</th>
              <th className="py-2.5 pr-3 text-right font-medium">Tx</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {filteredEvents.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-muted-foreground">
                  No matching deposits or withdrawals in the last 24h for this filter.
                </td>
              </tr>
            ) : (
              filteredEvents.map((ev) => {
                const pStyle = PROTOCOL_STYLE[ev.protocol];
                const isDeposit = ev.direction === 'deposit';
                const isWhale = ev.usdValue >= 25_000;
                return (
                  <tr key={ev.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-2.5 pl-3 pr-3 font-mono text-muted-foreground whitespace-nowrap">
                      {formatRelative(ev.epochMs, nowMs)}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 font-medium',
                          isDeposit ? 'text-sky-600 dark:text-sky-400' : 'text-amber-600 dark:text-amber-400',
                        )}
                      >
                        {isDeposit ? (
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        )}
                        {isDeposit ? 'Deposit' : 'Withdrawal'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium', pStyle.badge)}>
                        <ProtocolAvatar protocol={ev.protocol} />
                        {pStyle.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-foreground whitespace-nowrap">
                      {formatAmount(ev.amount, ev.symbol)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-foreground font-semibold">
                        {isWhale && (
                          <span title="Large flow (≥ $25K)" className="inline-flex items-center text-amber-600 dark:text-amber-400">
                            <Flame className="h-3.5 w-3.5" />
                          </span>
                        )}
                        {formatUsdCompact(ev.usdValue)}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 pr-3 text-right font-mono whitespace-nowrap">
                      <a
                        href={`https://etherscan.io/tx/${ev.txHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        {ev.txHash.slice(0, 6)}…{ev.txHash.slice(-4)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        {totalFilteredCount > 4 && (
          <div className="border-t border-border bg-muted/20 px-3 py-2 text-center">
            <button
              type="button"
              onClick={() => setShowAllFeed((v) => !v)}
              className="text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              {showAllFeed ? 'Show less' : `View all (${Math.min(18, totalFilteredCount)})`}
            </button>
          </div>
        )}
      </div>

      <ChartFooter nextUpdateAt={new Date(Date.now() + countdown * 1000)} />
    </div>
  );
}
