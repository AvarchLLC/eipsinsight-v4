'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import ReactECharts from 'echarts-for-react';
import {
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  KeyRound,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { PageHead } from '@/components/ledger/page-head';
import { SectionHead } from '@/components/ledger/section-head';
import { LedgerBadge } from '@/components/ledger/badge';
import { ChartWatermark } from '@/components/chart-watermark';
import { ChartFooter } from '@/components/chart-footer';
import { chartTooltip, CHART_TOOLTIP_BORDER, CHART_TOOLTIP_FG } from '@/lib/chart-theme';
import type { Bn254TrackerData } from '@/lib/bn254';
import type { Bn254ExtendedStats, Bn254LiveData } from '@/lib/bn254-live';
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
    ethereumSurface: 'Privacy pools (Tornado Cash, RAILGUN, Privacy Pools), ZK rollups & groth16 verifiers',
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
    ethereumSurface: 'Zero native L1 precompile exposure; rare custom Solidity verifiers & external fallback proposals',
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
  { id: 'overview', label: 'All Curves Overview' },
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
}: {
  bn254Data: Bn254TrackerData;
  bn254Live: Bn254LiveData;
  bn254Extended: Bn254ExtendedStats;
  curveEips?: SecurityCurveEip[];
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

  return (
    <div className="pb-16">
      <PageHead
        eyebrow="Security · Cryptographic Exposure"
        title="Cryptographic Curve Security & Exposure"
        lead="Tracking Ethereum's onchain elliptic-curve exposure, classical cryptanalysis advisories (BN254, P-256, P-521), and migration readiness toward BLS12-381 and post-quantum alternatives."
      >
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Curve selector">
            {CURVE_TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectTab(t.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--l-radius-control)] border px-3 py-1.5 font-mono text-xs transition-colors ${
                    active
                      ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                      : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.badge && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-[var(--surface)] text-[var(--ink-muted)]'
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/pq/overview"
              className="inline-flex items-center gap-1 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 font-mono text-xs text-[var(--ink)] hover:border-[var(--ink)]"
            >
              PQAI Hub <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/bn254"
              className="inline-flex items-center gap-1 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 font-mono text-xs text-[var(--ink)] hover:border-[var(--ink)]"
            >
              Standalone /bn254 <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </PageHead>

      {activeTab === 'bn254' ? (
        <div className="pt-4">
          <Bn254TrackerClient
            data={bn254Data}
            initialLive={bn254Live}
            extendedStats={bn254Extended}
          />
        </div>
      ) : activeTab === 'p256' ? (
        <div className="wrap space-y-10 pt-8">
          <div className="rounded-[var(--l-radius-card)] border border-amber-500/35 bg-amber-500/[0.07] p-4 text-xs text-amber-950 dark:text-amber-200">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="font-mono font-semibold uppercase tracking-wider">
                P-256 (secp256r1) · Unverified Research Watchlist
              </span>
            </div>
            <p className="mt-1.5 leading-relaxed">
              Under <strong>Project ManhattAIn</strong> (EF researcher Antonio Sanso), researchers reported AI-assisted classical ECDLP speedups over Pollard&apos;s rho on P-521/P-384 and stated that similar results may be achievable for <strong>P-256</strong>. The underlying algorithm and proof have not been publicly released yet, so this is tracked as an early research watchlist rather than a confirmed practical break.
            </p>
          </div>

          <section>
            <SectionHead
              eyebrow="P-256 · EIP-7951 & RIP-7212"
              title="Why P-256 Matters on Ethereum"
              description="Unlike P-521, P-256 is directly exposed on Ethereum mainnet and L2s via the 0x100 precompile."
            />

            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-[10px]">Mainnet Precompile</span>
                  <Cpu className="h-4 w-4 text-[var(--brand)]" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-[var(--ink)]">0x100</div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Activated on Ethereum mainnet via{' '}
                  <Link href="/eip/7951" className="text-[var(--brand)] hover:underline">
                    EIP-7951
                  </Link>{' '}
                  (Fusaka) and across L2s via RIP-7212.
                </p>
              </div>

              <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-[10px]">Exposed UX Layer</span>
                  <KeyRound className="h-4 w-4 text-[var(--brand)]" />
                </div>
                <div className="mt-2 text-lg font-bold text-[var(--ink)]">
                  Passkeys &amp; Secure Enclave
                </div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Powers WebAuthn hardware-backed smart wallets, FaceID/TouchID signers, and{' '}
                  <Link href="/aa" className="text-[var(--brand)] hover:underline">
                    Account Abstraction
                  </Link>
                  .
                </p>
              </div>

              <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-[10px]">Mitigation Path</span>
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                </div>
                <div className="mt-2 text-lg font-bold text-[var(--ink)]">
                  Rotatable Keystores
                </div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Smart accounts using{' '}
                  <Link href="/eip/8571" className="text-[var(--brand)] hover:underline">
                    EIP-8571
                  </Link>{' '}
                  (Keystore) +{' '}
                  <Link href="/eip/8141" className="text-[var(--brand)] hover:underline">
                    EIP-8141
                  </Link>{' '}
                  can rotate away from P-256 without changing account address.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
            <h3 className="text-sm font-semibold text-[var(--ink)]">
              Recommended Readiness for P-256 Wallet &amp; AA Teams
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-[var(--ink-muted)]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <span>
                  Ensure smart-account keys are <strong>rotatable</strong> (avoid immutable single-key P-256 ownership without a guardian or secondary recovery path).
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
                  Track post-quantum authenticator standards under <Link href="/pq/overview" className="text-[var(--brand)] hover:underline">PQAI</Link> and <Link href="/aa/eip-8141" className="text-[var(--brand)] hover:underline">EIP-8141</Link> for long-term key rotation.
                </span>
              </li>
            </ul>
          </section>
        </div>
      ) : activeTab === 'p521' ? (
        <div className="wrap space-y-10 pt-8">
          <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface-2)] p-4 text-xs text-[var(--ink)]">
            <div className="flex flex-wrap items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-[var(--brand)]" />
              <span className="font-mono font-semibold uppercase tracking-wider">
                P-521 (secp521r1) · Classical Speedup Research Watch
              </span>
            </div>
            <p className="mt-1.5 leading-relaxed text-[var(--ink-muted)]">
              In the Project ManhattAIn update, EF researchers reported drastically reduced computational costs versus Pollard&apos;s rho on <strong>P-521</strong> (and a smaller margin on P-384). Concrete algorithm details and verifiable proofs have not yet been published.
            </p>
          </div>

          <section>
            <SectionHead
              eyebrow="P-521 · Ethereum Exposure Assessment"
              title="Zero Native Ethereum Precompile Exposure"
              description="P-521 is not an Ethereum precompile, keeping mainnet protocol exposure negligible."
            />

            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <span className="eyebrow text-[10px]">Ethereum Precompiles</span>
                <div className="mt-2 font-mono text-2xl font-bold text-[var(--ink)]">0</div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  No L1 or standard L2 precompile verifies P-521 signatures (Ethereum uses secp256k1, BN254, BLS12-381, and P-256).
                </p>
              </div>
              <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <span className="eyebrow text-[10px]">Where P-521 Appears</span>
                <div className="mt-2 text-lg font-bold text-[var(--ink)]">External / Fallback Specs</div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Primarily relevant to custom pure-Solidity verifiers, legacy enterprise PKI, or external fallback proposals (e.g., Bitcoin Hashstone/Waystone).
                </p>
              </div>
              <div className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <span className="eyebrow text-[10px]">Why We Track It</span>
                <div className="mt-2 text-lg font-bold text-[var(--ink)]">Leading Indicator</div>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  If AI-assisted ECDLP methods generalize from P-521 down to 256-bit curves, P-256 (`EIP-7951`) and `secp256k1` are next in line.
                </p>
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="wrap space-y-10 pt-8">
          {/* Top 4-Card Curve Status Strip */}
          <section aria-label="Curve advisory summary">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {CURVE_MATRIX.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectTab(c.tab)}
                  className="cursor-pointer rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-colors hover:border-[var(--brand)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-[var(--ink)]">
                      {c.curve}
                    </span>
                    <LedgerBadge token={c.statusToken} label={c.advisoryStatus} />
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-[var(--ink-muted)]">
                    {c.precompiles}
                  </p>
                  <p className="mt-2 line-clamp-2 text-xs text-[var(--ink-muted)]">
                    {c.ethereumSurface}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* Classical Curve Comparison Matrix */}
          <section>
            <SectionHead
              eyebrow="01 · Classical & PQ Curve Matrix"
              title="Ethereum Elliptic Curve Exposure"
              description="Side-by-side comparison of confirmed advisories (BN254) and unverified Project ManhattAIn research watch items (P-521, P-256)."
            />

            <div className="overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                    <tr>
                      <th className="px-5 py-2.5">Curve</th>
                      <th className="px-4 py-2.5">Precompiles</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Verification</th>
                      <th className="px-5 py-2.5">Mitigation / Migration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {CURVE_MATRIX.map((row) => (
                      <tr key={row.id} className="hover:bg-[var(--surface-2)]/60">
                        <td className="px-5 py-3">
                          <button
                            type="button"
                            onClick={() => selectTab(row.tab)}
                            className="cursor-pointer font-mono text-xs font-semibold text-[var(--brand)] hover:underline"
                          >
                            {row.curve}
                          </button>
                          <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                            {row.alias}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--ink)]">
                          {row.precompiles}
                        </td>
                        <td className="px-4 py-3">
                          <LedgerBadge token={row.statusToken} label={row.advisoryStatus} />
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--ink-muted)]">
                          {row.verificationState}
                        </td>
                        <td className="max-w-xs px-5 py-3 text-xs text-[var(--ink-muted)]">
                          {row.mitigation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Baseline Security Margin Chart */}
          <section className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  Curve Size vs. Classical Security Baseline
                </h3>
                <p className="text-xs text-[var(--ink-muted)]">
                  Nominal field bits vs. best-known classical security (Pollard&apos;s rho n/2 for NIST/k1 curves; exTNFS for pairing curves BN254 &amp; BLS12-381)
                </p>
              </div>
              <button
                type="button"
                onClick={() => selectTab('bn254')}
                className="inline-flex cursor-pointer items-center gap-1 font-mono text-xs text-[var(--brand)] hover:underline"
              >
                Open Live BN254 Tracker <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="relative h-[280px] w-full">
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
            <section className="rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                Cryptanalysis &amp; Migration Timeline
              </h3>
              <p className="mb-4 text-xs text-[var(--ink-muted)]">
                Confirmed advisories vs. unverified pre-proof research updates
              </p>
              <div className="space-y-3 text-xs">
                <div className="flex items-start justify-between gap-3 rounded-[var(--l-radius-control)] border border-rose-500/30 bg-rose-500/[0.05] p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <LedgerBadge token="withdrawn" label="Confirmed Advisory" />
                      <span className="font-semibold text-[var(--ink)]">BN254 Classical Advisory</span>
                    </div>
                    <p className="mt-1 text-[var(--ink-muted)]">
                      EF declared BN254 weakened against classical attacks; migrate to BLS12-381 (EIP-2537).
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-[var(--ink-muted)]">Dec 6, 2026</span>
                </div>

                <div className="flex items-start justify-between gap-3 rounded-[var(--l-radius-control)] border border-amber-500/30 bg-amber-500/[0.05] p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <LedgerBadge token="review" label="Unverified Research" />
                      <span className="font-semibold text-[var(--ink)]">Project ManhattAIn: P-521 &amp; P-256</span>
                    </div>
                    <p className="mt-1 text-[var(--ink-muted)]">
                      Reported speedups over Pollard&apos;s rho on P-521/P-384 and potential reach to P-256 (proof withheld).
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-[var(--ink-muted)]">Dec 2026</span>
                </div>

                <div className="flex items-start justify-between gap-3 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <LedgerBadge token="final" label="Upgrade Target" />
                      <span className="font-semibold text-[var(--ink)]">Izar CL-Only PQ Orbit</span>
                    </div>
                    <p className="mt-1 text-[var(--ink-muted)]">
                      Consensus-layer PQ validator migration targeting late Jan / early Feb 2027 (ACDE #252).
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-[var(--ink-muted)]">Jan–Feb 2027</span>
                </div>
              </div>
            </section>

            <section className="overflow-hidden rounded-[var(--l-radius-card)] border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  Tracked Curve &amp; Migration Standards
                </h3>
                <Link
                  href="/pq/eips"
                  className="inline-flex items-center gap-1 font-mono text-xs text-[var(--brand)] hover:underline"
                >
                  PQ Registry <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {curveEips.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-[var(--ink-muted)]">
                    Key standards: EIP-196, EIP-197, EIP-2537, EIP-7951, EIP-8141, EIP-8571
                  </div>
                ) : (
                  curveEips.map((e) => (
                    <Link
                      key={e.eipNumber}
                      href={`/eip/${e.eipNumber}`}
                      className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs transition-colors hover:bg-[var(--surface-2)]/60"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-mono font-semibold text-[var(--brand)]">
                          EIP-{e.eipNumber}
                        </span>
                        <span className="ml-2 truncate text-[var(--ink)]">{e.title}</span>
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
  );
}
