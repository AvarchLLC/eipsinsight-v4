'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import ReactECharts from 'echarts-for-react';
import { Activity, ArrowUpRight, ShieldAlert } from 'lucide-react';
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

type CurveTab = 'bn254' | 'p256' | 'p521' | 'overview';

const CURVE_OPTIONS: Array<{ id: CurveTab; label: string }> = [
  { id: 'bn254', label: 'BN254 (alt_bn128 · 0x06–0x08)' },
  { id: 'p256', label: 'P-256 (EIP-7951 · 0x100)' },
  { id: 'p521', label: 'P-521 (Research Watch)' },
  { id: 'overview', label: 'All Curves Comparison' },
];

function parseTab(raw: string | null): CurveTab {
  if (raw === 'overview' || raw === 'p256' || raw === 'p521' || raw === 'bn254') return raw;
  return 'bn254';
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
  const [activeCurve, setActiveCurve] = useState<CurveTab>(() => parseTab(searchParams.get('curve')));

  useEffect(() => {
    setActiveCurve(parseTab(searchParams.get('curve')));
  }, [searchParams]);

  const selectCurve = (curve: CurveTab) => {
    setActiveCurve(curve);
    const params = new URLSearchParams(searchParams.toString());
    if (curve === 'bn254') {
      params.delete('curve');
    } else {
      params.set('curve', curve);
    }
    const qs = params.toString();
    router.replace(qs ? `/security?${qs}` : '/security', { scroll: false });
  };

  const curveDropdown = (
    <select
      aria-label="Select cryptographic curve"
      value={activeCurve}
      onChange={(e) => selectCurve(e.target.value as CurveTab)}
      className="cursor-pointer rounded-xl border border-border bg-card px-3 py-1.5 font-mono text-xs font-medium text-foreground shadow-sm focus:border-primary focus:outline-none"
    >
      {CURVE_OPTIONS.map((opt) => (
        <option key={opt.id} value={opt.id}>
          {opt.label}
        </option>
      ))}
    </select>
  );

  // Default view: render Bn254TrackerClient directly with ZERO extra outer shell
  if (activeCurve === 'bn254') {
    return (
      <Bn254TrackerClient
        data={bn254Data}
        initialLive={bn254Live}
        extendedStats={bn254Extended}
        curveSelector={curveDropdown}
      />
    );
  }

  const liveBlock = telemetry?.latestBlock || bn254Live.latestBlock || 0;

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
          name: 'P-256 (0x100)',
          type: 'bar',
          stack: 'precompiles',
          data: daily.map((d) => d.p256Calls),
          itemStyle: { color: '#f59e0b' },
        },
        {
          name: 'BLS12-381 (0x0b–0x11)',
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
        data: ['BN254', 'P-256', 'secp256k1', 'BLS12-381', 'P-384', 'P-521'],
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
          name: 'Curve Size (bits)',
          type: 'bar',
          barMaxWidth: 24,
          data: [254, 256, 256, 381, 384, 521],
          itemStyle: { color: '#64748b', borderRadius: [3, 3, 0, 0] },
        },
        {
          name: 'Classical Baseline (bits)',
          type: 'bar',
          barMaxWidth: 24,
          data: [100, 128, 128, 128, 192, 260],
          itemStyle: { color: '#10b981', borderRadius: [3, 3, 0, 0] },
        },
      ],
    }),
    []
  );

  const pageMeta =
    activeCurve === 'p256'
      ? {
          title: 'P-256 (secp256r1) Exposure',
          sub: 'Precompile 0x100 (EIP-7951 / RIP-7212) · Passkeys & Secure Enclave AA',
        }
      : activeCurve === 'p521'
        ? {
            title: 'P-521 (secp521r1) Research Watch',
            sub: '0 native Ethereum precompiles · Project ManhattAIn classical speedup watch',
          }
        : {
            title: 'Cryptographic Curve Comparison',
            sub: 'BN254 (0x06–0x08) · P-256 (0x100) · P-521 · BLS12-381 (0x0b–0x11)',
          };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Single Clean Header matching /bn254 */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border/80 bg-card/80 shadow-sm backdrop-blur-sm">
              <ThemedLogoGif alt="EIPsInsight" width={28} height={28} unoptimized />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                {pageMeta.title}
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">{pageMeta.sub}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {curveDropdown}
            {liveBlock > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                <Activity className="h-3.5 w-3.5" />
                Block #{liveBlock.toLocaleString()}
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
        </header>

        {activeCurve === 'p256' ? (
          <div className="space-y-6">
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Unverified Watchlist:</strong> Project ManhattAIn reported classical speedups on P-521/P-384 and potential reach to P-256 (proof not yet public).
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-border bg-card/70 p-4">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Precompile
                </span>
                <div className="mt-1 font-mono text-2xl font-bold text-foreground">0x100</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  <Link href="/eip/7951" className="text-primary hover:underline">
                    EIP-7951
                  </Link>{' '}
                  (Fusaka) · RIP-7212 (L2s)
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-card/70 p-4">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Exposed Surface
                </span>
                <div className="mt-1 text-lg font-bold text-foreground">
                  Passkeys &amp; AA Wallets
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  WebAuthn / Secure Enclave signers via{' '}
                  <Link href="/aa" className="text-primary hover:underline">
                    ERC-4337 &amp; EIP-7702 →
                  </Link>
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-card/70 p-4">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Mitigation
                </span>
                <div className="mt-1 text-lg font-bold text-foreground">Key Rotation</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  <Link href="/eip/8571" className="text-primary hover:underline">
                    EIP-8571
                  </Link>{' '}
                  Keystore +{' '}
                  <Link href="/eip/8141" className="text-primary hover:underline">
                    EIP-8141
                  </Link>
                </p>
              </div>
            </div>
          </div>
        ) : activeCurve === 'p521' ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-card/70 p-4">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Ethereum Precompiles
              </span>
              <div className="mt-1 font-mono text-2xl font-bold text-foreground">0</div>
              <p className="mt-1 text-xs text-muted-foreground">
                No native L1/L2 precompile exposure
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card/70 p-4">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Classical Baseline
              </span>
              <div className="mt-1 font-mono text-2xl font-bold text-foreground">260-bit</div>
              <p className="mt-1 text-xs text-muted-foreground">
                Pollard&apos;s rho baseline before ManhattAIn
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card/70 p-4">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Status
              </span>
              <div className="mt-1 text-lg font-bold text-foreground">Unverified</div>
              <p className="mt-1 text-xs text-muted-foreground">
                Algorithm &amp; ZK proof pending release
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* 30-Day Precompile Telemetry (shown only when live ClickHouse data has calls) */}
            {telemetry?.available &&
              (telemetry.bn254Total30d > 0 ||
                telemetry.p256Total30d > 0 ||
                telemetry.bls12381Total30d > 0) && (
                <section className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-foreground">
                      30-Day Direct Precompile Transactions (BN254 · P-256 · BLS12-381)
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                      <span className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-rose-700 dark:text-rose-300">
                        BN254: {telemetry.bn254Total30d.toLocaleString()}
                      </span>
                      <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                        P-256: {telemetry.p256Total30d.toLocaleString()}
                      </span>
                      <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                        BLS12-381: {telemetry.bls12381Total30d.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="relative h-[250px] w-full">
                    <ReactECharts
                      option={precompileChartOption}
                      style={{ height: '100%', width: '100%' }}
                      opts={{ renderer: 'svg' }}
                      notMerge
                    />
                    <ChartWatermark position="center" />
                  </div>
                  <ChartFooter />
                </section>
              )}

            {/* Classical Security Baseline Chart */}
            <section className="rounded-2xl border border-border bg-card/70 p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-foreground">
                Curve Size vs. Classical Security Baseline (Pollard&apos;s rho / exTNFS)
              </h2>
              <div className="relative h-[250px] w-full">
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

            {/* Tracked Curve Standards */}
            {curveEips.length > 0 && (
              <section className="overflow-hidden rounded-2xl border border-border bg-card/70 shadow-sm">
                <div className="border-b border-border px-5 py-3 text-sm font-semibold text-foreground">
                  Tracked Curve Standards
                </div>
                <div className="divide-y divide-border">
                  {curveEips.map((e) => (
                    <Link
                      key={e.eipNumber}
                      href={`/eip/${e.eipNumber}`}
                      className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs hover:bg-muted/30"
                    >
                      <div className="min-w-0 flex-1 truncate">
                        <span className="font-mono font-semibold text-primary">
                          EIP-{e.eipNumber}
                        </span>
                        <span className="ml-2 text-foreground">{e.title}</span>
                      </div>
                      <LedgerBadge token={e.status} label={e.status} />
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
