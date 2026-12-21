'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ReactECharts from 'echarts-for-react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Download,
  FileSearch,
  Info,
  Layers,
  Loader2,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ThemedLogoGif } from '@/components/themed-logo-gif';
import { ChartWatermark } from '@/components/chart-watermark';
import { ChartFooter } from '@/components/chart-footer';
import { chartTooltip } from '@/lib/chart-theme';
import { client } from '@/lib/orpc';
import { cn } from '@/lib/utils';
import type { AdoptionOverview, Window } from '@/server/orpc/procedures/adoption';
import type { AdoptionMarket, MarketRow, UsdMetric } from '@/server/orpc/procedures/adoption-market';

// ── formatting ──────────────────────────────────────────────────────────────
function fmtUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(0)}`;
}
function fmtNum(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e4) return `${(v / 1e3).toFixed(0)}K`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return v.toLocaleString();
}

const WINDOWS: { key: Window; label: string; long: string }[] = [
  { key: '24h', label: '24H', long: 'last 24 hours' },
  { key: '7d', label: '7D', long: 'last 7 days' },
  { key: '30d', label: '30D', long: 'last 30 days' },
  { key: '365d', label: '1Y', long: 'last 12 months' },
  { key: 'all', label: 'ALL', long: 'since Dencun' },
];

const USD_LABEL: Record<UsdMetric, string> = {
  net_settlement: 'net settled',
  vault_deposits: 'deposited',
  gas_paid: 'gas paid',
  fees_paid: 'fees paid',
  blob_fees: 'blob fees',
};

type SortKey = 'active' | 'implementations' | 'usd' | 'activity';
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'active', label: 'Active' },
  { key: 'implementations', label: 'Implementations' },
  { key: 'usd', label: 'USD value' },
  { key: 'activity', label: 'Activity' },
];
type KindFilter = 'all' | 'contract' | 'feature';

const NAV_SECTIONS = [
  { id: 'lookup', label: 'Lookup' },
  { id: 'top25', label: 'Top 25' },
  { id: 'value', label: 'USD Value' },
  { id: 'explore', label: 'Explore Standards' },
  { id: 'methodology', label: 'Methodology' },
];

const CONF_STYLE: Record<string, string> = {
  high: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  medium: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  low: 'border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-400',
};

const TOKEN_COLORS: Record<string, string> = {
  USDC: '#2775ca',
  USDT: '#26a17b',
  DAI: '#f5ac37',
  WETH: '#627eea',
  USDS: '#f4b731',
  crvUSD: '#ef4444',
  PYUSD: '#0ea5e9',
  USDe: '#64748b',
  stETH: '#00a3ff',
  GHO: '#8b5cf6',
  FDUSD: '#10b981',
  TUSD: '#1e3a8a',
};

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

const FEATURED: { name: string; category: string; address: string; logo: string }[] = [
  { name: 'USDC', category: 'Stablecoin', address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', logo: 'https://icons.llamao.fi/icons/pegged/usd-coin' },
  { name: 'Tether USDT', category: 'Stablecoin', address: '0xdac17f958d2ee523a2206206994597c13d831ec7', logo: 'https://icons.llamao.fi/icons/pegged/tether' },
  { name: 'Aave v3 Pool', category: 'Lending', address: '0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2', logo: 'https://icons.llamao.fi/icons/protocols/aave-v3' },
  { name: 'Sky sUSDS', category: 'ERC-4626 vault', address: '0xa3931d71877c0e7a3148cb7eb4463524fec27fbd', logo: 'https://icons.llamao.fi/icons/protocols/sky' },
  { name: 'Lido wstETH', category: 'Liquid staking', address: '0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0', logo: 'https://icons.llamao.fi/icons/protocols/lido' },
  { name: 'EntryPoint v0.7', category: 'ERC-4337', address: '0x0000000071727de22e5e9d8baf0edac6f37da032', logo: '' },
];

const QUICK_STANDARDS = ['erc-20', 'erc-4626', 'erc-4337', 'eip-7702', 'erc-721', 'erc-1155'];

// ── small pieces ────────────────────────────────────────────────────────────
function Logo({ name, logo }: { name: string; logo: string }) {
  const [broken, setBroken] = useState(false);
  if (broken || !logo) {
    return (
      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted font-mono text-[10px] font-bold text-muted-foreground">
        {name.charAt(0)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logo}
      alt={name}
      width={28}
      height={28}
      onError={() => setBroken(true)}
      className="h-7 w-7 shrink-0 rounded-full border border-border bg-muted object-cover"
    />
  );
}

function Pill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide',
        className,
      )}
    >
      {children}
    </span>
  );
}

function Trend({ pct }: { pct: number }) {
  if (!pct) return <span className="font-mono text-[11px] text-muted-foreground">—</span>;
  const up = pct > 0;
  return (
    <span
      className={cn(
        'font-mono text-[11px] font-semibold',
        up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      )}
    >
      {up ? '+' : ''}
      {pct}%
    </span>
  );
}

function KpiCard({
  label,
  value,
  sub,
  accent,
  loading,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
  loading?: boolean;
}) {
  return (
    <div className={cn('rounded-2xl border border-border border-t-2 bg-card p-4 shadow-sm', accent)}>
      <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1.5 text-xl font-bold font-mono text-foreground sm:text-2xl">
        {loading ? <span className="inline-block h-7 w-24 animate-pulse rounded-md bg-muted" /> : value}
      </div>
      <div className="mt-1 truncate text-[11px] font-mono text-muted-foreground">{sub}</div>
    </div>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-xl border border-border bg-muted/40 p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          className={cn(
            'cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-all',
            value === o.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── lookup cards ────────────────────────────────────────────────────────────
function ContractSearchCard() {
  const router = useRouter();
  const [addr, setAddr] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const go = (raw: string) => {
    const a = raw.trim();
    if (!ADDR_RE.test(a)) {
      setErr('Enter a full 0x address (42 characters).');
      return;
    }
    setErr(null);
    router.push(`/adoption/contract/${a.toLowerCase()}`);
  };
  return (
    <div className="flex flex-col rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10">
          <FileSearch className="h-4 w-4 text-sky-600 dark:text-sky-400" />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Search by contract address</h2>
          <p className="text-[11px] text-muted-foreground">Paste a contract, see which EIPs and ERCs it implements</p>
        </div>
      </div>
      <form
        className="mt-3.5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          go(addr);
        }}
      >
        <input
          value={addr}
          onChange={(e) => setAddr(e.target.value)}
          placeholder="0x…"
          spellCheck={false}
          className="h-10 w-full min-w-0 rounded-xl border border-border bg-background px-3.5 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-sky-500/60"
        />
        <button
          type="submit"
          className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background transition-opacity hover:opacity-90"
        >
          Detect
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </form>
      {err && <p className="mt-2 font-mono text-[11px] text-rose-600 dark:text-rose-400">{err}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Try</span>
        {FEATURED.slice(0, 4).map((f) => (
          <Link
            key={f.address}
            href={`/adoption/contract/${f.address}`}
            className="rounded-full border border-border/70 bg-muted/30 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground"
          >
            {f.name}
          </Link>
        ))}
      </div>
    </div>
  );
}

function StandardSearchCard({ catalog }: { catalog: AdoptionOverview['catalog'] }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^(eip|erc)[-\s]?/, '');
    if (!t) return [];
    return catalog
      .filter((c) => c.eip.toLowerCase().includes(t) || c.name.toLowerCase().includes(t) || c.id.includes(t))
      .slice(0, 6);
  }, [q, catalog]);
  const ranked = catalog.filter((c) => c.ranked);

  return (
    <div className="flex flex-col rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10">
          <Layers className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Search by EIP / ERC</h2>
          <p className="text-[11px] text-muted-foreground">Pick a standard, see the contracts that implement it</p>
        </div>
      </div>
      <div className="relative mt-3.5">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && matches[0]) router.push(`/adoption/${matches[0].id}`);
          }}
          placeholder="4626, 7702, NFT, account abstraction…"
          className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-8 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-emerald-500/60"
        />
        {q && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => setQ('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {open && matches.length > 0 && (
          <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
            {matches.map((m) => (
              <Link
                key={m.id}
                href={m.ranked ? `/adoption/${m.id}` : m.specUrl}
                target={m.ranked ? undefined : '_blank'}
                className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5 text-xs last:border-0 hover:bg-muted/60"
              >
                <span className="min-w-0 truncate">
                  <span className="font-mono font-semibold text-foreground">{m.eip}</span>{' '}
                  <span className="text-muted-foreground">{m.name}</span>
                </span>
                {m.ranked ? (
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <span className="shrink-0 font-mono text-[10px] uppercase text-muted-foreground">not on-chain</span>
                )}
              </Link>
            ))}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Popular</span>
        {QUICK_STANDARDS.map((id) => {
          const c = ranked.find((x) => x.id === id);
          if (!c) return null;
          return (
            <Link
              key={id}
              href={`/adoption/${id}`}
              className="rounded-full border border-border/70 bg-muted/30 px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground"
            >
              {c.eip}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ── main ────────────────────────────────────────────────────────────────────
export function AdoptionDashboard({
  overview,
  initialMarket,
}: {
  overview: AdoptionOverview;
  initialMarket: AdoptionMarket | null;
}) {
  const [window, setWindow] = useState<Window>('30d');
  const [market, setMarket] = useState<AdoptionMarket | null>(initialMarket);
  const [loading, setLoading] = useState(!initialMarket);
  const [failed, setFailed] = useState(false);
  const [sort, setSort] = useState<SortKey>('active');
  const [kind, setKind] = useState<KindFilter>('all');
  const [exploreQ, setExploreQ] = useState('');
  const cache = useRef(new Map<Window, AdoptionMarket>());

  useEffect(() => {
    if (initialMarket?.available) cache.current.set(initialMarket.window, initialMarket);
  }, [initialMarket]);

  useEffect(() => {
    let cancelled = false;
    const hit = cache.current.get(window);
    if (hit) {
      setMarket(hit);
      setLoading(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    client.adoption
      .market({ window })
      .then((res) => {
        if (cancelled) return;
        if (res.available) cache.current.set(window, res);
        setMarket(res);
        if (!res.available) setFailed(true);
      })
      .catch(() => !cancelled && setFailed(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [window]);

  const winMeta = WINDOWS.find((w) => w.key === window)!;
  const showing = market && market.window === window ? market : null;

  const rows = useMemo(() => {
    const all = showing?.rows ?? [];
    const filtered = kind === 'all' ? all : all.filter((r) => r.kind === kind);
    const val = (r: MarketRow) => (sort === 'usd' ? (r.usd ?? -1) : sort === 'implementations' ? (r.implementations ?? -1) : r[sort]);
    return [...filtered].sort((a, b) => val(b) - val(a));
  }, [showing, sort, kind]);

  const valueRows = useMemo(
    () => (showing?.rows ?? []).filter((r) => r.usdMetric).sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1)),
    [showing],
  );

  const erc4626 = showing?.rows.find((r) => r.id === 'erc-4626');

  const chartRows = useMemo(() => {
    const key: SortKey = sort;
    return rows
      .filter((r) => {
        const v = key === 'usd' ? r.usd : key === 'implementations' ? r.implementations : r[key];
        return v != null && v > 0;
      })
      .slice(0, 12);
  }, [rows, sort]);

  const chartOption = useMemo(() => {
    const vals = (r: MarketRow) =>
      sort === 'usd' ? (r.usd ?? 0) : sort === 'implementations' ? (r.implementations ?? 0) : r[sort];
    const reversed = [...chartRows].reverse();
    return {
      animationDuration: 450,
      grid: { top: 8, right: 64, bottom: 24, left: 86 },
      tooltip: chartTooltip({
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        valueFormatter: (v: number) => (sort === 'usd' ? fmtUsd(v) : fmtNum(v)),
      }),
      xAxis: {
        type: 'log',
        logBase: 10,
        splitLine: { lineStyle: { color: 'rgba(100, 116, 139, 0.14)' } },
        axisLabel: { color: '#64748b', fontSize: 10, formatter: (v: number) => (sort === 'usd' ? fmtUsd(v) : fmtNum(v)) },
      },
      yAxis: {
        type: 'category',
        data: reversed.map((r) => r.eip),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#64748b', fontSize: 11, fontFamily: 'monospace' },
      },
      series: [
        {
          type: 'bar',
          barWidth: 14,
          name: SORTS.find((s) => s.key === sort)?.label,
          data: reversed.map((r) => ({
            value: Math.max(1, vals(r)),
            itemStyle: {
              color: r.kind === 'feature' ? '#8b5cf6' : r.usd ? '#10b981' : '#0ea5e9',
              borderRadius: [0, 4, 4, 0],
            },
          })),
          label: {
            show: true,
            position: 'right',
            color: '#64748b',
            fontSize: 10,
            fontFamily: 'monospace',
            formatter: (p: { value: number }) => (sort === 'usd' ? fmtUsd(p.value) : fmtNum(p.value)),
          },
        },
      ],
    };
  }, [chartRows, sort]);

  const tokenTotal = Math.max(1, (showing?.tokens ?? []).reduce((s, t) => s + t.usd, 0));

  const catalogFiltered = useMemo(() => {
    const t = exploreQ.trim().toLowerCase();
    return overview.catalog.filter(
      (c) => !t || c.eip.toLowerCase().includes(t) || c.name.toLowerCase().includes(t) || c.category.toLowerCase().includes(t),
    );
  }, [exploreQ, overview.catalog]);

  function exportCsv() {
    if (!rows.length) return toast.error('Nothing to export yet');
    const head = ['Rank', 'Standard', 'Name', 'Type', 'Implementations', `Active (${window})`, `Activity (${window})`, 'Activity unit', 'USD', 'USD metric', 'Confidence'];
    const body = rows.map((r, i) =>
      [i + 1, r.eip, r.name, r.kind, r.implementations ?? '', r.active, r.activity, r.activityUnit, r.usd != null ? Math.round(r.usd) : '', r.usdMetric ? USD_LABEL[r.usdMetric] : '', r.confidence]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(','),
    );
    const blob = new Blob([[head.join(','), ...body].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `eip-erc-adoption-${window}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const updated = showing ? new Date(showing.generatedAt) : null;

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-24 h-72 bg-gradient-to-b from-emerald-500/10 via-sky-500/5 to-transparent blur-3xl"
      />
      <div className="relative mx-auto w-full max-w-[1280px] flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* header */}
        <header className="flex flex-col gap-4 border-b border-border/60 pb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border/80 bg-card/80 shadow-sm backdrop-blur-sm">
                <ThemedLogoGif alt="EIPsInsight" width={28} height={28} unoptimized />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">EIP &amp; ERC On-chain Adoption</h1>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/50 px-2.5 py-0.5 font-serif text-[11px] font-semibold text-foreground">
                    EIPsInsight<span className="text-primary">.com</span>
                  </span>
                </div>
                <p className="text-xs text-muted-foreground sm:text-sm">
                  Which standards are actually implemented and used on Ethereum, and how much value moves through them
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                <Activity className="h-3.5 w-3.5" />
                Mainnet · since {overview.coverage.fromDate}
              </span>
              <Segmented options={WINDOWS.map((w) => ({ key: w.key, label: w.label }))} value={window} onChange={setWindow} />
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Section navigation">
            {NAV_SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="rounded-full border border-border/70 bg-muted/30 px-3.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground"
              >
                {s.label}
              </a>
            ))}
          </nav>
        </header>

        {/* KPI strip */}
        <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <KpiCard
            label={`ERC-20 net settled · ${winMeta.label}`}
            value={fmtUsd(showing?.totals.erc20Settlement)}
            sub={
              showing?.totals.erc20Settlement != null
                ? `${fmtNum(showing.totals.settlements)} settlements · 12 priced tokens`
                : showing
                  ? 'Long-window history is being backfilled'
                  : 'Computing…'
            }
            accent="border-t-emerald-500"
            loading={loading && !showing}
          />
          <KpiCard
            label={`ERC-4626 deposits · ${winMeta.label}`}
            value={fmtUsd(erc4626?.usd)}
            sub={erc4626?.usd != null ? `${fmtNum(erc4626.active)} vaults took deposits` : (erc4626?.usdNote ?? 'Computing…')}
            accent="border-t-sky-500"
            loading={loading && !showing}
          />
          <KpiCard
            label={`Active contracts · ${winMeta.label}`}
            value={fmtNum(showing?.totals.activeContracts)}
            sub="Emitting a tracked standard's events"
            accent="border-t-amber-500"
            loading={loading && !showing}
          />
          <KpiCard
            label="Implementations detected"
            value={fmtNum(showing?.totals.implementations)}
            sub={`Contracts since ${overview.coverage.fromDate}, all standards`}
            accent="border-t-violet-500"
            loading={loading && !showing}
          />
        </section>

        {/* callout */}
        <div className="flex flex-wrap items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-900 dark:text-sky-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <span>
            <span className="font-mono font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">How to read USD</span>{' '}
            Each standard reports the value metric that fits it. ERC-20 is net settled value, so flash loans and router
            hops cancel out instead of inflating volume. Vaults count deposits, account abstraction counts gas paid, and
            transaction types count fees paid.{' '}
            <a href="#methodology" className="font-medium underline-offset-2 hover:underline">
              Methodology
            </a>
          </span>
        </div>

        {/* lookup */}
        <section id="lookup" className="grid scroll-mt-16 grid-cols-1 gap-4 lg:grid-cols-2">
          <ContractSearchCard />
          <StandardSearchCard catalog={overview.catalog} />
        </section>

        {/* top 25 */}
        <section id="top25" className="scroll-mt-16 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Top 25 leaderboard · {winMeta.long}</h2>
              <p className="text-[11px] text-muted-foreground">
                {showing ? `All ${showing.rows.length} standards we can measure on-chain today` : 'Every standard we can measure on-chain'}, contract standards and protocol features ranked together. Click a row for its contract directory.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                options={[
                  { key: 'all', label: 'All' },
                  { key: 'contract', label: 'Contract standards' },
                  { key: 'feature', label: 'Protocol features' },
                ]}
                value={kind}
                onChange={setKind}
              />
              <Segmented options={SORTS} value={sort} onChange={setSort} />
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-muted"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
            </div>
          </div>

          {showing && !showing.countsExact && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              For {winMeta.label} windows, implementations and active contracts are exact. Event and transaction volume
              come from monthly snapshots, and protocol features show their busiest month (marked “peak”).
            </p>
          )}

          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th className="w-10 px-4 py-2.5 text-left font-medium">#</th>
                    <th className="px-3 py-2.5 text-left font-medium">Standard</th>
                    <th className="px-3 py-2.5 text-right font-medium">Implementations</th>
                    <th className="px-3 py-2.5 text-right font-medium">Active</th>
                    <th className="px-3 py-2.5 text-right font-medium">Activity</th>
                    <th className="px-3 py-2.5 text-right font-medium">USD value</th>
                    <th className="hidden px-3 py-2.5 text-right font-medium xl:table-cell">3m trend</th>
                    <th className="hidden px-4 py-2.5 text-right font-medium xl:table-cell">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading && !showing
                    ? Array.from({ length: 8 }).map((_, i) => (
                        <tr key={i}>
                          <td colSpan={8} className="px-4 py-3">
                            <div className="h-5 w-full animate-pulse rounded-md bg-muted/60" />
                          </td>
                        </tr>
                      ))
                    : rows.map((r, i) => (
                        <tr key={r.id} className="group transition-colors hover:bg-muted/40">
                          <td className="px-4 py-3 font-mono text-muted-foreground">{i + 1}</td>
                          <td className="px-3 py-3">
                            <Link href={`/adoption/${r.id}`} className="flex items-center gap-2.5">
                              <span
                                className={cn(
                                  'inline-flex h-7 min-w-[74px] items-center justify-center rounded-lg border px-1.5 font-mono text-[11px] font-bold',
                                  r.kind === 'feature'
                                    ? 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                                    : 'border-border bg-muted text-foreground',
                                )}
                              >
                                {r.eip}
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate font-semibold text-foreground group-hover:underline">{r.name}</span>
                                <span className="block truncate text-[10px] text-muted-foreground">
                                  {r.kind === 'feature' ? 'Protocol feature' : r.category}
                                </span>
                              </span>
                            </Link>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-muted-foreground">
                            {r.implementations != null ? fmtNum(r.implementations) : '—'}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <div className="font-mono font-semibold text-foreground">{fmtNum(r.active)}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {r.kind === 'feature' ? 'accounts' : 'contracts'}
                              {r.activeBasis === 'peak_month' ? ' · peak' : ''}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right">
                            <div className="font-mono text-foreground">{fmtNum(r.activity)}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {r.activityUnit}
                              {r.activityApprox ? ' · approx' : ''}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right" title={r.usdNote ?? undefined}>
                            {r.usd != null ? (
                              <>
                                <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{fmtUsd(r.usd)}</div>
                                <div className="text-[10px] text-muted-foreground">{r.usdMetric ? USD_LABEL[r.usdMetric] : ''}</div>
                              </>
                            ) : (
                              <>
                                <div className="font-mono text-muted-foreground">—</div>
                                <div className="ml-auto max-w-[160px] truncate text-[10px] text-muted-foreground">{r.usdNote ?? ''}</div>
                              </>
                            )}
                          </td>
                          <td className="hidden px-3 py-3 text-right xl:table-cell">{r.kind === 'contract' ? <Trend pct={r.growthPct} /> : <span className="text-muted-foreground">—</span>}</td>
                          <td className="hidden px-4 py-3 text-right xl:table-cell">
                            <Pill className={CONF_STYLE[r.confidence]}>{r.confidence}</Pill>
                          </td>
                        </tr>
                      ))}
                  {!loading && showing && rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                        No standards in this view.
                      </td>
                    </tr>
                  )}
                  {failed && !showing && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                        On-chain index is warming up. Try another window or come back in a minute.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {loading && showing && (
              <div className="flex items-center gap-2 border-t border-border px-4 py-2 font-mono text-[11px] text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> Refreshing {winMeta.label}…
              </div>
            )}
          </div>
        </section>

        {/* charts: ranking + value */}
        <section id="value" className="grid scroll-mt-16 grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="relative flex flex-col rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Top 12 by {SORTS.find((s) => s.key === sort)?.label.toLowerCase()} · {winMeta.label}
              </h2>
              <span className="flex items-center gap-3 font-mono text-[10px] text-muted-foreground">
                <span><span className="text-emerald-500">■</span> priced</span>
                <span><span className="text-sky-500">■</span> contract</span>
                <span><span className="text-violet-500">■</span> feature</span>
                <span>log scale</span>
              </span>
            </div>
            <div className="relative min-h-[340px] flex-1">
              <ChartWatermark position="center" />
              {chartRows.length > 0 && (
                <ReactECharts option={chartOption} style={{ position: 'absolute', inset: 0 }} notMerge />
              )}
            </div>
            <ChartFooter />
          </div>

          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">USD by standard · {winMeta.label}</h2>
                <span className="font-mono text-[11px] text-muted-foreground">metric per row</span>
              </div>
              <div className="divide-y divide-border">
                {valueRows.map((r) => (
                  <Link
                    key={r.id}
                    href={`/adoption/${r.id}`}
                    className="flex items-center justify-between gap-3 py-2 text-xs hover:opacity-80"
                    title={r.usdNote ?? undefined}
                  >
                    <span className="min-w-0">
                      <span className="font-mono font-semibold text-foreground">{r.eip}</span>{' '}
                      <span className="text-muted-foreground">{r.usdMetric ? USD_LABEL[r.usdMetric] : ''}</span>
                    </span>
                    <span
                      className={cn(
                        'shrink-0 font-mono font-semibold',
                        r.usd != null ? 'text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {r.usd != null ? fmtUsd(r.usd) : 'n/a'}
                    </span>
                  </Link>
                ))}
                {!valueRows.length && <div className="py-6 text-center text-xs text-muted-foreground">Computing…</div>}
              </div>
            </div>

            <div className="flex-1 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">Where ERC-20 value settles</h2>
                <span className="font-mono text-[11px] text-muted-foreground">net settled · {winMeta.label}</span>
              </div>
              {showing && showing.tokens.length > 0 ? (
                <div className="space-y-2">
                  {showing.tokens.slice(0, 8).map((t) => {
                    const pct = (t.usd / tokenTotal) * 100;
                    return (
                      <Link key={t.address} href={`/adoption/contract/${t.address}`} className="block text-[11px] hover:opacity-80">
                        <div className="mb-1 flex items-center justify-between font-mono">
                          <span className="font-semibold text-foreground">{t.symbol}</span>
                          <span className="text-muted-foreground">
                            {fmtUsd(t.usd)} · {pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${Math.max(1, pct)}%`, background: TOKEN_COLORS[t.symbol] ?? '#10b981' }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  {showing ? 'Token breakdown for this window is still being backfilled.' : 'Computing…'}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* featured contracts */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Well-known contracts</h2>
            <span className="font-mono text-[11px] text-muted-foreground">open to see detected standards</span>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {FEATURED.map((f) => (
              <Link
                key={f.address}
                href={`/adoption/contract/${f.address}`}
                className="group rounded-2xl border border-border bg-card p-3.5 shadow-sm transition-colors hover:border-foreground/30"
              >
                <div className="flex items-center gap-2">
                  {f.logo ? <Logo name={f.name} logo={f.logo} /> : (
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-muted">
                      <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-foreground">{f.name}</div>
                    <div className="truncate text-[10px] text-muted-foreground">{f.category}</div>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                  <span>{short(f.address)}</span>
                  <ArrowUpRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* explore standards */}
        <section id="explore" className="scroll-mt-16 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Explore every tracked standard</h2>
              <p className="text-[11px] text-muted-foreground">
                {overview.standardsRanked} measured on-chain, {overview.standardsTracked - overview.standardsRanked} tracked
                but not detectable from logs
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={exploreQ}
                onChange={(e) => setExploreQ(e.target.value)}
                placeholder="Filter standards…"
                className="h-9 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-foreground/30"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {catalogFiltered.map((c) => {
              const live = showing?.rows.find((r) => r.id === c.id);
              const inner = (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-foreground">{c.eip}</span>
                    {c.ranked ? (
                      <Pill className={CONF_STYLE[c.confidence]}>{c.confidence}</Pill>
                    ) : (
                      <Pill className="border-border bg-muted text-muted-foreground">{c.deferredReason ?? 'queued'}</Pill>
                    )}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-foreground">{c.name}</div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{c.blurb}</p>
                  <div className="mt-3 flex items-center justify-between border-t border-border pt-2 font-mono text-[10px] text-muted-foreground">
                    <span>
                      {live
                        ? `${fmtNum(live.active)} active ${live.kind === 'feature' ? 'accounts' : 'contracts'}`
                        : c.ranked
                          ? c.category
                          : 'Read the spec'}
                    </span>
                    <ArrowRight className="h-3 w-3" />
                  </div>
                </>
              );
              return c.ranked ? (
                <Link
                  key={c.id}
                  href={`/adoption/${c.id}`}
                  className="flex flex-col rounded-2xl border border-border bg-card p-3.5 shadow-sm transition-colors hover:border-foreground/30"
                >
                  {inner}
                </Link>
              ) : (
                <a
                  key={c.id}
                  href={c.specUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col rounded-2xl border border-dashed border-border bg-muted/20 p-3.5 opacity-80 transition-opacity hover:opacity-100"
                >
                  {inner}
                </a>
              );
            })}
          </div>
        </section>

        {/* methodology */}
        <section id="methodology" className="scroll-mt-16 space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Data &amp; methodology</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-2xl border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground shadow-sm">
              <div className="mb-1.5 font-semibold text-foreground">How a standard is detected</div>
              We read our own archive of Ethereum mainnet logs and transactions. A contract counts as an implementation
              when it emits the standard&apos;s event signature (ERC-20 vs ERC-721 Transfer is split by whether the token
              id is indexed), or when it is called with the standard&apos;s function selector (ERC-2612 permit).
              Protocol features like EIP-1559, EIP-4844 and EIP-7702 are counted by transaction type, and EIP-7002 /
              7251 by calls to their system contracts. Results are labelled detected, not verified.
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground shadow-sm">
              <div className="mb-1.5 font-semibold text-foreground">How USD is measured</div>
              ERC-20 uses net settlement: for every transaction we net each account&apos;s inflows and outflows per token
              and sum the positive side. Flash loans and router hops cancel out; mints and burns are excluded. Only 12
              tokens with a price we can defend are counted: major stablecoins at $1 and WETH / stETH at the daily ETH
              price. ERC-4626 counts priced assets deposited into vaults, ERC-4337 counts gas paid by UserOperations, and
              transaction types count the fees they paid.
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground shadow-sm">
              <div className="mb-1.5 font-semibold text-foreground">Coverage &amp; caveats</div>
              Mainnet only, from the Dencun block ({overview.coverage.fromDate}). Counts are deduplicated per log and per
              transaction. Confidence is high when a signature is unique to the standard, medium when it can be shared,
              low when evidence is indirect. Blob fees are shown only for short windows because the index has a blob
              price gap from Dec 2025 to Apr 2026. Value for NFTs and proxies is left blank rather than guessed.
            </div>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4 font-mono text-[11px] text-muted-foreground">
          <span>
            {overview.coverage.network} · since {overview.coverage.fromDate}
            {updated ? ` · computed ${updated.toISOString().slice(0, 16).replace('T', ' ')} UTC` : ''}
          </span>
          <span className="inline-flex items-center gap-1.5">
            Next refresh ~30 min ·{' '}
            <span className="font-serif font-semibold text-foreground">
              EIPsInsight<span className="text-primary">.com</span>
            </span>
          </span>
        </footer>
      </div>
    </div>
  );
}
