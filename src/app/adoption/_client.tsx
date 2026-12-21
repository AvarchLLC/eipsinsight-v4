'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Download,
  FileSearch,
  Layers,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ThemedLogoGif } from '@/components/themed-logo-gif';
import { client } from '@/lib/orpc';
import { cn } from '@/lib/utils';
import type { AdoptionOverview, Window } from '@/server/orpc/procedures/adoption';
import type { AdoptionMarket, MarketRow, UsdMetric } from '@/server/orpc/procedures/adoption-market';
import type { AdoptionInsights, TxMix } from '@/server/orpc/procedures/adoption-insights';
import {
  Card,
  CombosChart,
  FamilySparklines,
  InlineContractResult,
  InlineStandardPreview,
  Skeleton,
  TopContractsPanel,
} from './_charts';
import { AppsBoard, CostPerTx, PrivacySpotlight, StatCard, TokenBoard, ValueFlowChart, VolumeChart, fmtUsd, inWindow, settlementPoints, tokenLogo } from './_visuals';

// ── formatting ──────────────────────────────────────────────────────────────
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
  { id: 'stats', label: 'Overview' },
  { id: 'value', label: 'Value' },
  { id: 'volume', label: 'Volume & Fees' },
  { id: 'apps', label: 'Apps' },
  { id: 'contracts', label: 'Top Contracts' },
  { id: 'standards', label: 'Standards' },
  { id: 'lookup', label: 'Lookup' },
  { id: 'top25', label: 'Leaderboard' },
  { id: 'methodology', label: 'Methodology' },
];



const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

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
  const [addr, setAddr] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = (raw: string) => {
    const a = raw.trim();
    if (!ADDR_RE.test(a)) {
      setErr('Enter a full 0x address (42 characters).');
      return;
    }
    setErr(null);
    setActive(a.toLowerCase());
  };
  return (
    <div className="flex flex-col rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10">
          <FileSearch className="h-4 w-4 text-sky-600 dark:text-sky-400" />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Search by contract address</h2>
          <p className="text-[11px] text-muted-foreground">Paste an address. Standards and transaction mix show up right here.</p>
        </div>
      </div>
      <div className="relative mt-3.5">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={addr}
          onChange={(e) => {
            const v = e.target.value;
            setAddr(v);
            if (ADDR_RE.test(v.trim())) run(v);
          }}
          onKeyDown={(e) => e.key === 'Enter' && run(addr)}
          placeholder="0x… (results load as soon as the address is complete)"
          spellCheck={false}
          className="h-10 w-full min-w-0 rounded-xl border border-border bg-background pl-9 pr-8 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-sky-500/60"
        />
        {addr && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => {
              setAddr('');
              setActive(null);
              setErr(null);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {err && <p className="mt-2 font-mono text-[11px] text-rose-600 dark:text-rose-400">{err}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Try</span>
        {FEATURED.map((f) => (
          <button
            key={f.address}
            type="button"
            onClick={() => {
              setAddr(f.address);
              run(f.address);
            }}
            className={cn(
              'cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
              active === f.address
                ? 'border-sky-500/40 bg-sky-500/15 text-foreground'
                : 'border-border/70 bg-muted/30 text-muted-foreground hover:bg-muted/80 hover:text-foreground',
            )}
          >
            {f.name}
          </button>
        ))}
      </div>
      {active && <InlineContractResult key={active} address={active} />}
    </div>
  );
}

function StandardSearchCard({ catalog, window }: { catalog: AdoptionOverview['catalog']; window: Window }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<{ id: string; eip: string } | null>(null);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^(eip|erc)[-\s]?/, '');
    if (!t) return [];
    return catalog
      .filter((c) => c.eip.toLowerCase().includes(t) || c.name.toLowerCase().includes(t) || c.id.includes(t))
      .slice(0, 6);
  }, [q, catalog]);
  const ranked = catalog.filter((c) => c.ranked);
  const pick = (c: { id: string; eip: string }) => {
    setPicked({ id: c.id, eip: c.eip });
    setQ(c.eip);
    setOpen(false);
  };

  return (
    <div className="flex flex-col rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10">
          <Layers className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Search by EIP / ERC</h2>
          <p className="text-[11px] text-muted-foreground">Pick a standard. Its most active contracts show up right here.</p>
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
            const first = matches.find((m) => m.ranked);
            if (e.key === 'Enter' && first) pick(first);
          }}
          placeholder="4626, 7702, NFT, account abstraction…"
          className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-8 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-emerald-500/60"
        />
        {q && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => {
              setQ('');
              setPicked(null);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {open && matches.length > 0 && (
          <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
            {matches.map((m) =>
              m.ranked ? (
                <button
                  key={m.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(m)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-border px-3.5 py-2.5 text-left text-xs last:border-0 hover:bg-muted/60"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-mono font-semibold text-foreground">{m.eip}</span>{' '}
                    <span className="text-muted-foreground">{m.name}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                </button>
              ) : (
                <a
                  key={m.id}
                  href={m.specUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5 text-xs last:border-0 hover:bg-muted/60"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-mono font-semibold text-foreground">{m.eip}</span>{' '}
                    <span className="text-muted-foreground">{m.name}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] uppercase text-muted-foreground">not on-chain</span>
                </a>
              ),
            )}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Popular</span>
        {QUICK_STANDARDS.map((id) => {
          const c = ranked.find((x) => x.id === id);
          if (!c) return null;
          return (
            <button
              key={id}
              type="button"
              onClick={() => pick(c)}
              className={cn(
                'cursor-pointer rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors',
                picked?.id === id
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-foreground'
                  : 'border-border/70 bg-muted/30 text-muted-foreground hover:bg-muted/80 hover:text-foreground',
              )}
            >
              {c.eip}
            </button>
          );
        })}
      </div>
      {picked && <InlineStandardPreview key={picked.id} id={picked.id} eip={picked.eip} window={window} />}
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
    if (initialMarket?.available && initialMarket.complete) cache.current.set(initialMarket.window, initialMarket);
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
    // ClickHouse is shared and sometimes busy; a partial result is shown right
    // away and quietly re-fetched until the server has the full picture.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) =>
      client.adoption
        .market({ window })
        .then((res) => {
          if (cancelled) return;
          if (res.available && res.complete) cache.current.set(window, res);
          setMarket(res);
          if (!res.available) setFailed(true);
          if (res.available && !res.complete && attempt < 5) timer = setTimeout(() => load(attempt + 1), 15_000);
        })
        .catch(() => {
          if (cancelled) return;
          if (attempt < 5) timer = setTimeout(() => load(attempt + 1), 15_000);
          else setFailed(true);
        })
        .finally(() => !cancelled && setLoading(false));
    load(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [window]);

  const [insights, setInsights] = useState<AdoptionInsights | null>(null);
  const insightsCache = useRef(new Map<Window, AdoptionInsights>());
  useEffect(() => {
    let cancelled = false;
    const hit = insightsCache.current.get(window);
    if (hit) {
      setInsights(hit);
      return;
    }
    setInsights(null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) =>
      client.adoption
        .insights({ window })
        .then((res) => {
          if (cancelled) return;
          if (res.available && res.complete) insightsCache.current.set(window, res);
          setInsights(res);
          if (!res.complete && attempt < 5) timer = setTimeout(() => load(attempt + 1), 15_000);
        })
        .catch(() => {
          if (!cancelled && attempt < 5) timer = setTimeout(() => load(attempt + 1), 15_000);
        });
    load(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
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
  const erc4337 = showing?.rows.find((r) => r.id === 'erc-4337');

  const settleSpark = useMemo(
    () => settlementPoints(showing).map((p) => Object.values(p.tokens).reduce((a, b) => a + b, 0)),
    [showing],
  );
  const txStats = useMemo(() => {
    const all = insights?.txTypeSeries ?? [];
    const pts = insights ? inWindow(all, insights.txTypeGranularity, window) : [];
    const tot = (m: TxMix) => m.legacy + m.accessList + m.dynamicFee + m.blob + m.setCode;
    return {
      txs: pts.reduce((a, p) => a + tot(p.mix), 0),
      typed: pts.reduce((a, p) => a + tot(p.mix) - p.mix.legacy, 0),
      fees: pts.reduce((a, p) => a + tot(p.fees), 0),
      setCode: pts.reduce((a, p) => a + p.mix.setCode, 0),
      spark: all.map((p) => tot(p.mix)),
      feeSpark: all.map((p) => tot(p.fees)),
      setCodeSpark: all.map((p) => p.mix.setCode),
    };
  }, [insights, window]);

  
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

        {/* stat cards */}
        <section id="stats" className="grid scroll-mt-16 grid-cols-2 gap-3.5 lg:grid-cols-4">
          <StatCard
            label={`Value settled · ${winMeta.label}`}
            value={fmtUsd(showing?.totals.erc20Settlement)}
            sub={
              showing?.totals.erc20Settlement != null
                ? `${fmtNum(showing.totals.settlements)} settlements`
                : showing
                  ? 'Long-window history is being built'
                  : ''
            }
            color="#10b981"
            spark={settleSpark}
            icons={(showing?.tokens ?? []).slice(0, 4).map((t) => ({ src: tokenLogo(t.address), label: t.symbol }))}
            loading={loading && !showing}
          />
          <StatCard
            label={`Vault deposits · ${winMeta.label}`}
            value={fmtUsd(erc4626?.usd)}
            sub={erc4626?.usd != null ? `${fmtNum(erc4626.active)} ERC-4626 vaults took deposits` : (erc4626?.usdNote ?? '')}
            color="#0ea5e9"
            loading={loading && !showing}
          />
          <StatCard
            label={`Transactions · ${winMeta.label}`}
            value={fmtNum(txStats.txs)}
            sub={txStats.txs ? `${((txStats.typed / txStats.txs) * 100).toFixed(1)}% use a typed envelope` : ''}
            color="#6366f1"
            spark={txStats.spark}
            loading={!insights?.txTypeSeries.length}
          />
          <StatCard
            label={`Fees paid · ${winMeta.label}`}
            value={fmtUsd(txStats.fees)}
            sub={txStats.txs ? `${fmtUsd(txStats.fees / txStats.txs, 3)} per transaction` : ''}
            color="#f59e0b"
            spark={txStats.feeSpark}
            loading={!insights?.txTypeSeries.length}
          />
          <StatCard
            label={`Active contracts · ${winMeta.label}`}
            value={fmtNum(insights?.usage.distinctActive)}
            sub={
              insights?.usage.withRealUsage != null
                ? `${fmtNum(insights.usage.withRealUsage)} with real usage (100+ events)`
                : 'Each contract counted once'
            }
            color="#ec4899"
            loading={!insights?.usage.distinctActive}
          />
          <StatCard
            label="Contracts on a standard"
            value={fmtNum(insights?.usage.distinctAllTime)}
            sub={`Since Dencun (${overview.coverage.fromDate})`}
            color="#8b5cf6"
            loading={!insights?.usage.distinctAllTime}
          />
          <StatCard
            label={`EIP-7702 delegations · ${winMeta.label}`}
            value={fmtNum(txStats.setCode)}
            sub={txStats.txs ? `${((txStats.setCode / txStats.txs) * 100).toFixed(2)}% of all transactions` : ''}
            color="#a855f7"
            spark={txStats.setCodeSpark}
            loading={!insights?.txTypeSeries.length}
          />
          <StatCard
            label={`Smart account gas · ${winMeta.label}`}
            value={fmtUsd(erc4337?.usd)}
            sub={erc4337 ? `${fmtNum(erc4337.activity)} ERC-4337 UserOperations` : ''}
            color="#14b8a6"
            loading={loading && !showing}
          />
        </section>

        {/* value */}
        <section id="value" className="grid scroll-mt-16 grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <ValueFlowChart market={showing} windowLabel={winMeta.long} />
          </div>
          <div className="lg:col-span-4">
            <TokenBoard market={showing} />
          </div>
        </section>

        {/* volume */}
        <section id="volume" className="grid scroll-mt-16 grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <VolumeChart data={insights} window={window} />
          </div>
          <div className="lg:col-span-4">
            <CostPerTx data={insights} window={window} windowLabel={winMeta.long} />
          </div>
        </section>

        {/* apps */}
        <section id="apps" className="grid scroll-mt-16 grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <AppsBoard data={insights} windowLabel={winMeta.long} />
          </div>
          <div className="lg:col-span-4">
            <PrivacySpotlight data={insights} windowLabel={winMeta.long} />
          </div>
        </section>

        {/* busiest contracts */}
        <section id="contracts" className="scroll-mt-16">
          <TopContractsPanel data={insights} windowLabel={winMeta.long} />
        </section>

        {/* standards */}
        <section id="standards" className="scroll-mt-16 space-y-4">
          <FamilySparklines data={insights} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <CombosChart data={insights} windowLabel={winMeta.long} />
            <Card title="Value by standard" sub={`Each standard in the unit that fits it, ${winMeta.long}`}>
              <div className="divide-y divide-border">
                {valueRows.map((r) => (
                  <Link key={r.id} href={`/adoption/${r.id}`} className="flex items-center justify-between gap-3 py-2 text-xs hover:opacity-80">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="inline-flex min-w-[70px] justify-center rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-foreground">
                        {r.eip}
                      </span>
                      <span className="truncate text-muted-foreground">{r.usdMetric ? USD_LABEL[r.usdMetric] : ''}</span>
                    </span>
                    <span className={cn('shrink-0 font-mono font-semibold', r.usd != null ? 'text-foreground' : 'text-muted-foreground')}>
                      {r.usd != null ? fmtUsd(r.usd) : 'n/a'}
                    </span>
                  </Link>
                ))}
                {!valueRows.length && <Skeleton h={220} />}
              </div>
            </Card>
          </div>
        </section>

        {/* lookup */}
        <section id="lookup" className="grid scroll-mt-16 grid-cols-1 gap-4 lg:grid-cols-2">
          <ContractSearchCard />
          <StandardSearchCard catalog={overview.catalog} window={window} />
        </section>

        {/* top 25 */}
        <section id="top25" className="scroll-mt-16 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Leaderboard · {winMeta.long}</h2>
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
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading && !showing
                    ? Array.from({ length: 8 }).map((_, i) => (
                        <tr key={i}>
                          <td colSpan={6} className="px-4 py-3">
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
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right" title={r.usdNote ?? undefined}>
                            {r.usd != null ? (
                              <>
                                <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{fmtUsd(r.usd)}</div>
                                <div className="text-[10px] text-muted-foreground">{r.usdMetric ? USD_LABEL[r.usdMetric] : ''}</div>
                              </>
                            ) : (
                              <div className="font-mono text-muted-foreground">—</div>
                            )}
                          </td>
                        </tr>
                      ))}
                  {!loading && showing && rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                        No standards in this view.
                      </td>
                    </tr>
                  )}
                  {failed && !showing && (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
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
                    {!c.ranked && <Pill className="border-border bg-muted text-muted-foreground">not on-chain</Pill>}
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
              transaction. Blob fees are shown only for short windows because the index has a blob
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
