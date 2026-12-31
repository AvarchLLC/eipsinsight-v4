'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import ReactECharts from 'echarts-for-react';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ThemedLogoGif } from '@/components/themed-logo-gif';
import { ChartWatermark } from '@/components/chart-watermark';
import { ChartFooter } from '@/components/chart-footer';
import { LedgerBadge } from '@/components/ledger/badge';
import { chartTooltip, CHART_TOOLTIP_BORDER, CHART_TOOLTIP_FG } from '@/lib/chart-theme';
import type { Bn254TrackerData } from '@/lib/bn254';
import type { Bn254ExtendedStats, Bn254LiveData } from '@/lib/bn254-live';
import type { PrecompileTelemetry } from '@/lib/security-live';
import { Bn254TrackerClient } from '@/app/bn254/_client';

export interface SecurityCurveEip {
  eipNumber: number;
  title: string;
  status: string;
  category: string;
}

type CurveTab = 'overview' | 'bn254' | 'p256' | 'p521';

interface CurveMatrixRow {
  id: string;
  curve: string;
  alias: string;
  classicalBits: number;
  pollardBits: number;
  precompiles: string;
  ethereumSurface: string;
  advisoryStatus: string;
  statusToken: 'withdrawn' | 'review' | 'draft' | 'final';
  verificationState: string;
  mitigation: string;
  tab: CurveTab;
}

const CURVE_MATRIX: CurveMatrixRow[] = [
  {
    id: 'bn254',
    curve: 'BN254',
    alias: 'alt_bn128',
    classicalBits: 254,
    pollardBits: 100,
    precompiles: '0x06, 0x07, 0x08 (EIP-196/197)',
    ethereumSurface:
      'Privacy pools (Tornado Cash, RAILGUN, Privacy Pools), ZK rollups & groth16 verifiers',
    advisoryStatus: 'Active Advisory',
    statusToken: 'withdrawn',
    verificationState: 'EF Classical Advisory (Dec 6, 2026)',
    mitigation: 'Migrate to BLS12-381 (EIP-2537, 0x0b–0x11) or PQ-safe STARK/lattice verifiers',
    tab: 'bn254',
  },
  {
    id: 'p256',
    curve: 'P-256',
    alias: 'secp256r1',
    classicalBits: 256,
    pollardBits: 128,
    precompiles: '0x100 (EIP-7951 / RIP-7212)',
    ethereumSurface: 'Passkeys, WebAuthn smart wallets, Apple/Android Secure Enclave signers, AA',
    advisoryStatus: 'Research Watchlist',
    statusToken: 'review',
    verificationState: 'Unverified / Pre-proof (ManhattAIn)',
    mitigation: 'Use rotatable Keystore (EIP-8571 / EIP-8141) & hybrid signers; monitor 0x100 usage',
    tab: 'p256',
  },
  {
    id: 'p521',
    curve: 'P-521',
    alias: 'secp521r1',
    classicalBits: 521,
    pollardBits: 260,
    precompiles: 'None (0 native precompiles)',
    ethereumSurface:
      'Zero native L1 precompile exposure; rare custom Solidity verifiers & external fallback proposals',
    advisoryStatus: 'Research Watch',
    statusToken: 'draft',
    verificationState: 'Unverified / Pre-proof (ManhattAIn)',
    mitigation: 'Avoid custom P-521 Solidity verifiers; prefer BLS12-381 or PQ signatures (XMSS / ML-DSA)',
    tab: 'p521',
  },
  {
    id: 'secp256k1',
    curve: 'secp256k1',
    alias: 'ECDSA L1',
    classicalBits: 256,
    pollardBits: 128,
    precompiles: 'ecrecover (0x01)',
    ethereumSurface: 'Core Ethereum L1 EOA transaction signing & EIP-7702 authorizations',
    advisoryStatus: 'No Practical Break',
    statusToken: 'final',
    verificationState: 'Baseline L1 Curve (PQ migration via Izar / EIP-8141)',
    mitigation: 'Long-term migration via Native AA (EIP-8141) & PQ Keystore (EIP-8571)',
    tab: 'overview',
  },
];

const CURVE_TABS: Array<{ id: CurveTab; label: string; badge?: string }> = [
  { id: 'overview', label: 'All Curves' },
  { id: 'bn254', label: 'BN254 (0x06–0x08)', badge: 'Advisory' },
  { id: 'p256', label: 'P-256 · EIP-7951 (0x100)', badge: 'Watchlist' },
  { id: 'p521', label: 'P-521', badge: 'Research' },
];

function parseTab(raw: string | null): CurveTab {
  if (raw === 'bn254' || raw === 'p256' || raw === 'p521' || raw === 'overview') return raw;
  return 'overview';
}

export function SecurityHubClient({
  bn254Data,
  bn254Live,
  bn254Extended,
  curveEips = [],
  telemetry,
}: {
  bn254Data: Bn254TrackerData;
  bn254Live: Bn254LiveData;
  bn254Extended: Bn254ExtendedStats;
  curveEips?: SecurityCurveEip[];
  telemetry?: PrecompileTelemetry;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<CurveTab>(() => parseTab(searchParams.get('curve')));

  useEffect(() => {
    setActiveTab(parseTab(searchParams.get('curve')));
  }, [searchParams]);

  const selectTab = (tab: CurveTab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'overview') {
      params.delete('curve');
    } else {
      params.set('curve', tab);
    }
    const qs = params.toString();
    router.replace(qs ? `/security?${qs}` : '/security', { scroll: false });
  };

  const precompileChartOption = useMemo(() => {
    const daily = telemetry?.daily || [];
    return {
      tooltip: {
        ...chartTooltip,
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
      },
      legend: {
        bottom: 0,
        textStyle: { color: CHART_TOOLTIP_FG, fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      grid: { top: 18, left: 48, right: 16, bottom: 40 },
      xAxis: {
        type: 'category',
        data: daily.map((d) => d.date.slice(5)),
        axisLine: { lineStyle: { color: CHART_TOOLTIP_BORDER } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: CHART_TOOLTIP_BORDER, type: 'dashed' } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      series: [
        {
          name: 'BN254 (0x06–0x08)',
          type: 'bar',
          stack: 'precompiles',
          data: daily.map((d) => d.bn254Calls),
          itemStyle: { color: '#ef4444' },
        },
        {
          name: 'P-256 / EIP-7951 (0x100)',
          type: 'bar',
          stack: 'precompiles',
          data: daily.map((d) => d.p256Calls),
          itemStyle: { color: '#f59e0b' },
        },
        {
          name: 'BLS12-381 / EIP-2537 (0x0b–0x11)',
          type: 'bar',
          stack: 'precompiles',
          data: daily.map((d) => d.bls12381Calls),
          itemStyle: { color: '#10b981', borderRadius: [3, 3, 0, 0] },
        },
      ],
    };
  }, [telemetry]);

  const securityMarginOption = useMemo(
    () => ({
      tooltip: {
        ...chartTooltip,
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
      },
      legend: {
        bottom: 0,
        textStyle: { color: CHART_TOOLTIP_FG, fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      grid: { top: 20, left: 48, right: 20, bottom: 40 },
      xAxis: {
        type: 'category',
        data: ['BN254', 'P-256 (secp256r1)', 'secp256k1', 'BLS12-381', 'P-384', 'P-521'],
        axisLine: { lineStyle: { color: CHART_TOOLTIP_BORDER } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        name: 'Bits',
        nameTextStyle: { color: CHART_TOOLTIP_FG, fontSize: 10 },
        splitLine: { lineStyle: { color: CHART_TOOLTIP_BORDER, type: 'dashed' } },
        axisLabel: { color: CHART_TOOLTIP_FG, fontSize: 11 },
      },
      series: [
        {
          name: 'Field / Curve Size (bits)',
          type: 'bar',
          barMaxWidth: 24,
          data: [254, 256, 256, 381, 384, 521],
          itemStyle: { color: '#64748b', borderRadius: [3, 3, 0, 0] },
        },
        {
          name: 'Classical Security Baseline (bits)',
          type: 'bar',
          barMaxWidth: 24,
          data: [100, 128, 128, 128, 192, 260],
          itemStyle: { color: '#10b981', borderRadius: [3, 3, 0, 0] },
        },
      ],
    }),
    []
  );

  const liveBlock = telemetry?.latestBlock || bn254Live.latestBlock || 0;

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* BN254-style Masthead */}
        <header className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border/80 bg-card/80 shadow-sm backdrop-blur-sm">
                <ThemedLogoGif alt="EIPsInsight" width={28} height={28} unoptimized />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                    Cryptographic Security &amp; Curve Exposure
                  </h1>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/50 px-2.5 py-0.5 text-[11px] font-serif font-semibold text-foreground">
                    EIPsInsight<span className="text-primary">.com</span>
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  BN254 (0x06–0x08) · P-256 / EIP-7951 (0x100) · P-521 Watch · BLS12-381 (EIP-2537)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {liveBlock > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  <Activity className="h-3.5 w-3.5" />
                  Block #{liveBlock.toLocaleString()}
                </span>
              )}
              <Link
                href="/bn254"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors shadow-sm"
              >
                Direct /bn254
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/pq/overview"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors shadow-sm"
              >
                PQ Overview
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* Curve Switcher Pill Bar */}
          <nav className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Curve selector">
            {CURVE_TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectTab(t.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                      : 'border-border/70 bg-muted/30 text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.badge && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-background/80 text-muted-foreground'
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </header>

        {/* Compact Advisory Banner */}
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-amber-900 dark:text-amber-200">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="font-mono font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              Active Advisory &amp; Watchlist
            </span>
            <span>
              BN254 has an active EF classical advisory (Dec 6); Project ManhattAIn also reported unverified speedups on P-521 with potential reach to P-256.
            </span>
          </div>
          <button
            type="button"
            onClick={() => selectTab('bn254')}
            className="cursor-pointer font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:underline"
          >
            Inspect Live BN254 →
          </button>
        </div>

        {activeTab === 'bn254' ? (
          <Bn254TrackerClient
            data={bn254Data}
            initialLive={bn254Live}
            extendedStats={bn254Extended}
          />
        ) : activeTab === 'p256' ? (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Mainnet Precompile
                  </span>
                  <Cpu className="h-4 w-4 text-primary" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-foreground">0x100</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Activated on Ethereum mainnet via{' '}
                  <Link href="/eip/7951" className="text-primary hover:underline">
                    EIP-7951
                  </Link>{' '}
                  (Fusaka) and across L2s via RIP-7212.
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Exposed UX Layer
                  </span>
                  <KeyRound className="h-4 w-4 text-primary" />
                </div>
                <div className="mt-2 text-lg font-bold text-foreground">
                  Passkeys &amp; Secure Enclave
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Powers WebAuthn hardware-backed smart wallets, FaceID/TouchID signers, and{' '}
                  <Link href="/aa" className="text-primary hover:underline">
                    Account Abstraction
                  </Link>
                  .
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Mitigation Path
                  </span>
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                </div>
                <div className="mt-2 text-lg font-bold text-foreground">Rotatable Keystores</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Smart accounts using{' '}
                  <Link href="/eip/8571" className="text-primary hover:underline">
                    EIP-8571
                  </Link>{' '}
                  (Keystore) +{' '}
                  <Link href="/eip/8141" className="text-primary hover:underline">
                    EIP-8141
                  </Link>{' '}
                  can rotate away from P-256 without changing account address.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-foreground">
                Recommended Readiness for P-256 Wallet &amp; AA Teams
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <span>
                    Ensure smart-account keys are <strong>rotatable</strong> (avoid immutable single-key P-256 ownership without a guardian or recovery path).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <span>
                    Pair passkey signers with multisig thresholds or delayed high-value execution where feasible.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <span>
                    Track post-quantum authenticator standards under{' '}
                    <Link href="/pq/overview" className="text-primary hover:underline">
                      PQAI
                    </Link>{' '}
                    and{' '}
                    <Link href="/aa/eip-8141" className="text-primary hover:underline">
                      EIP-8141
                    </Link>
                    .
                  </span>
                </li>
              </ul>
            </div>
          </div>
        ) : activeTab === 'p521' ? (
          <div className="space-y-6">
            <div className="rounded-2xl border border-border bg-card/70 p-4 text-xs text-foreground shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Lock className="h-4 w-4 shrink-0 text-primary" />
                <span className="font-mono font-semibold uppercase tracking-wider">
                  P-521 (secp521r1) · Classical Speedup Research Watch
                </span>
              </div>
              <p className="mt-1.5 leading-relaxed text-muted-foreground">
                In the Project ManhattAIn update, EF researchers reported drastically reduced computational costs versus Pollard&apos;s rho on <strong>P-521</strong> (and a smaller margin on P-384). Concrete algorithm details and verifiable proofs have not yet been published.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Ethereum Precompiles
                </span>
                <div className="mt-2 font-mono text-2xl font-bold text-foreground">0</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  No L1 or standard L2 precompile verifies P-521 signatures (Ethereum uses secp256k1, BN254, BLS12-381, and P-256).
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Where P-521 Appears
                </span>
                <div className="mt-2 text-lg font-bold text-foreground">External / Fallback Specs</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Primarily relevant to custom pure-Solidity verifiers, legacy enterprise PKI, or external fallback proposals (e.g., Bitcoin Hashstone/Waystone).
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Why We Track It
                </span>
                <div className="mt-2 text-lg font-bold text-foreground">Leading Indicator</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  If AI-assisted ECDLP methods generalize from P-521 down to 256-bit curves, P-256 (`EIP-7951`) and `secp256k1` are next in line.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* 4-Card Curve Status Strip */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {CURVE_MATRIX.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectTab(c.tab)}
                  className="cursor-pointer rounded-2xl border border-border bg-card/70 p-4 text-left shadow-sm transition-all hover:border-primary/60 hover:bg-card"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-foreground">{c.curve}</span>
                    <LedgerBadge token={c.statusToken} label={c.advisoryStatus} />
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-muted-foreground">{c.precompiles}</p>
                  <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
                    {c.ethereumSurface}
                  </p>
                </button>
              ))}
            </div>

            {/* 30-Day Live Precompile Telemetry (ClickHouse) */}
            <section className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    30-Day Direct Precompile Transactions (Mainnet)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Direct transactions targeting BN254 (`0x06–0x08`), P-256 (`0x100`), and BLS12-381 (`0x0b–0x11`) precompiles
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                  <span className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-700 dark:text-rose-300">
                    BN254: {(telemetry?.bn254Total30d || 0).toLocaleString()}
                  </span>
                  <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-700 dark:text-amber-300">
                    P-256: {(telemetry?.p256Total30d || 0).toLocaleString()}
                  </span>
                  <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-700 dark:text-emerald-300">
                    BLS12-381: {(telemetry?.bls12381Total30d || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {telemetry?.available ? (
                <div className="relative h-[260px] w-full">
                  <ReactECharts
                    option={precompileChartOption}
                    style={{ height: '100%', width: '100%' }}
                    opts={{ renderer: 'svg' }}
                    notMerge
                  />
                  <ChartWatermark position="center" />
                </div>
              ) : (
                <div className="flex h-[180px] items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                  Mainnet ClickHouse precompile telemetry is unavailable in this environment (live on production).
                </div>
              )}
              <ChartFooter />
            </section>

            {/* Classical Curve Exposure Matrix */}
            <section className="overflow-hidden rounded-2xl border border-border bg-card/70 shadow-sm">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Ethereum Elliptic Curve Exposure Matrix
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Confirmed advisories (BN254) vs. unverified Project ManhattAIn research watch items (P-521, P-256)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => selectTab('bn254')}
                  className="cursor-pointer inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
                >
                  Open Live BN254 Tracker <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-muted/40 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">Curve</th>
                      <th className="px-4 py-2.5">Precompiles</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Verification</th>
                      <th className="px-5 py-2.5">Mitigation / Migration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {CURVE_MATRIX.map((row) => (
                      <tr key={row.id} className="hover:bg-muted/30">
                        <td className="px-5 py-3">
                          <button
                            type="button"
                            onClick={() => selectTab(row.tab)}
                            className="cursor-pointer font-mono text-xs font-semibold text-primary hover:underline"
                          >
                            {row.curve}
                          </button>
                          <div className="font-mono text-[10px] text-muted-foreground">{row.alias}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-foreground">{row.precompiles}</td>
                        <td className="px-4 py-3">
                          <LedgerBadge token={row.statusToken} label={row.advisoryStatus} />
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {row.verificationState}
                        </td>
                        <td className="max-w-xs px-5 py-3 text-xs text-muted-foreground">
                          {row.mitigation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Classical Security Baseline Chart */}
            <section className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Curve Size vs. Classical Security Baseline
                </h2>
                <p className="text-xs text-muted-foreground">
                  Nominal field bits vs. best-known classical security (Pollard&apos;s rho n/2 for NIST/k1 curves; exTNFS for pairing curves BN254 &amp; BLS12-381)
                </p>
              </div>
              <div className="relative h-[260px] w-full">
                <ReactECharts
                  option={securityMarginOption}
                  style={{ height: '100%', width: '100%' }}
                  opts={{ renderer: 'svg' }}
                  notMerge
                />
                <ChartWatermark position="center" />
              </div>
              <ChartFooter />
            </section>

            {/* Advisory Timeline + Tracked Curve Standards */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-foreground">
                  Cryptanalysis &amp; Migration Timeline
                </h3>
                <p className="mb-4 text-xs text-muted-foreground">
                  Confirmed advisories vs. unverified pre-proof research updates
                </p>
                <div className="space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/[0.06] p-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <LedgerBadge token="withdrawn" label="Confirmed Advisory" />
                        <span className="font-semibold text-foreground">BN254 Classical Advisory</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        EF declared BN254 weakened against classical attacks; migrate to BLS12-381 (EIP-2537).
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">Dec 6, 2026</span>
                  </div>

                  <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <LedgerBadge token="review" label="Unverified Research" />
                        <span className="font-semibold text-foreground">Project ManhattAIn: P-521 &amp; P-256</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        Reported speedups over Pollard&apos;s rho on P-521/P-384 and potential reach to P-256 (proof withheld).
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">Dec 2026</span>
                  </div>

                  <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <LedgerBadge token="final" label="Upgrade Target" />
                        <span className="font-semibold text-foreground">Izar CL-Only PQ Orbit</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        Consensus-layer PQ validator migration targeting late Jan / early Feb 2027 (ACDE #252).
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">Jan–Feb 2027</span>
                  </div>
                </div>
              </section>

              <section className="overflow-hidden rounded-2xl border border-border bg-card/70 shadow-sm">
                <div className="flex items-center justify-between border-b border-border px-5 py-3">
                  <h3 className="text-sm font-semibold text-foreground">
                    Tracked Curve &amp; Migration Standards
                  </h3>
                  <Link
                    href="/pq/eips"
                    className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
                  >
                    PQ Registry <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="divide-y divide-border">
                  {curveEips.length === 0 ? (
                    <div className="px-5 py-8 text-center text-xs text-muted-foreground">
                      Key standards: EIP-196, EIP-197, EIP-2537, EIP-7951, EIP-8141, EIP-8571
                    </div>
                  ) : (
                    curveEips.map((e) => (
                      <Link
                        key={e.eipNumber}
                        href={`/eip/${e.eipNumber}`}
                        className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs transition-colors hover:bg-muted/30"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-mono font-semibold text-primary">
                            EIP-{e.eipNumber}
                          </span>
                          <span className="ml-2 truncate text-foreground">{e.title}</span>
                        </div>
                        <LedgerBadge token={e.status} label={e.status} />
                      </Link>
                    ))
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
