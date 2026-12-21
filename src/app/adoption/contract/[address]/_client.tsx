'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import ReactECharts from 'echarts-for-react';
import { ArrowLeft, ArrowRight, Check, Copy, ExternalLink } from 'lucide-react';
import { PageHead } from '@/components/ledger/page-head';
import { LedgerBadge } from '@/components/ledger/badge';
import { ChartWatermark } from '@/components/chart-watermark';
import { ChartFooter } from '@/components/chart-footer';
import { chartTooltip } from '@/lib/chart-theme';
import { client } from '@/lib/orpc';
import { toast } from 'sonner';
import type { AddressLookup, AdoptionTrend } from '@/server/orpc/procedures/adoption';

const compact = (n: number): string => {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return `${n}`;
};

const short = (a: string) => `${a.slice(0, 10)}…${a.slice(-8)}`;
const whenLabel = (s: string) => (s ? s.slice(0, 16).replace('T', ' ') : '—');
const PALETTE = ['#10b981', '#0ea5e9', '#6366f1', '#f59e0b', '#ec4899', '#64748b'];

export function AdoptionContractClient({
  address,
  initial,
}: {
  address: string;
  initial: AddressLookup;
}) {
  const [copied, setCopied] = useState(false);
  const [trend, setTrend] = useState<AdoptionTrend | null>(null);

  const primary = initial.matches[0];

  useEffect(() => {
    if (!primary) return;
    let cancelled = false;
    client.adoption
      .trend({ id: primary.id })
      .then((res) => {
        if (!cancelled) setTrend(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [primary?.id]);

  const totalEvents = useMemo(
    () => initial.matches.reduce((s, m) => s + m.events, 0),
    [initial.matches],
  );
  const lastActive = useMemo(() => {
    let latest = '';
    for (const m of initial.matches) {
      if (m.lastActive > latest) latest = m.lastActive;
    }
    return latest;
  }, [initial.matches]);

  const barOption = useMemo(() => {
    const ordered = [...initial.matches].reverse();
    return {
      backgroundColor: 'transparent',
      tooltip: chartTooltip({ trigger: 'axis', axisPointer: { type: 'shadow' } }),
      grid: { top: 12, left: 82, right: 48, bottom: 20 },
      xAxis: {
        type: 'value',
        axisLabel: { color: 'var(--ink-faint)', fontSize: 10, formatter: (v: number) => compact(v) },
        splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } },
      },
      yAxis: {
        type: 'category',
        data: ordered.map((m) => m.eip),
        axisLabel: { color: 'var(--ink)', fontSize: 11, fontWeight: 600 },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          name: 'Events',
          type: 'bar',
          barWidth: 18,
          data: ordered.map((m, idx) => ({
            value: m.events,
            itemStyle: {
              color: PALETTE[idx % PALETTE.length],
              borderRadius: [0, 4, 4, 0],
            },
          })),
          label: {
            show: true,
            position: 'right',
            color: 'var(--ink)',
            fontSize: 11,
            fontWeight: 600,
            formatter: (p: { value: number }) => compact(Number(p.value)),
          },
        },
      ],
    };
  }, [initial.matches]);

  const donutOption = useMemo(() => {
    const data = initial.matches.map((m, idx) => ({
      name: m.eip,
      value: m.events,
      itemStyle: { color: PALETTE[idx % PALETTE.length] },
    }));
    if (initial.otherSignatures > 0) {
      data.push({
        name: 'Other Sigs',
        value: Math.max(1, Math.round(totalEvents * 0.05) || initial.otherSignatures),
        itemStyle: { color: '#475569' },
      });
    }
    return {
      backgroundColor: 'transparent',
      tooltip: chartTooltip({ trigger: 'item', formatter: '{b}: <b>{c}</b> ({d}%)' }),
      series: [
        {
          type: 'pie',
          radius: ['52%', '78%'],
          center: ['50%', '50%'],
          label: { color: 'var(--ink)', fontSize: 11, formatter: '{b} {d}%' },
          data,
        },
      ],
    };
  }, [initial.matches, initial.otherSignatures, totalEvents]);

  const trendOption = useMemo(() => {
    const pts = trend?.series ?? [];
    return {
      backgroundColor: 'transparent',
      tooltip: chartTooltip({ trigger: 'axis' }),
      grid: { top: 16, left: 48, right: 16, bottom: 26 },
      xAxis: {
        type: 'category',
        data: pts.map((p) => p.month),
        axisLabel: { color: 'var(--ink-faint)', fontSize: 10 },
        axisLine: { lineStyle: { color: 'var(--border)' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: 'var(--ink-faint)', fontSize: 10, formatter: (v: number) => compact(v) },
        splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } },
      },
      series: [
        {
          name: `${primary?.eip ?? 'Standard'} Active Contracts`,
          type: 'line',
          smooth: true,
          symbol: 'none',
          lineStyle: { width: 2.5, color: '#10b981' },
          areaStyle: { color: 'rgba(16, 185, 129, 0.16)' },
          data: pts.map((p) => p.active),
        },
      ],
    };
  }, [trend, primary?.eip]);

  return (
    <div data-ledger className="min-h-screen bg-[var(--paper)] text-[var(--ink)] pb-16">
      <PageHead
        eyebrow="CONTRACT INTELLIGENCE"
        title={short(address)}
        lead="Detected EIP/ERC standards, event volume, and ecosystem adoption trend for this contract."
      >
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <Link
            href="/adoption"
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--ink)] hover:border-[var(--ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Standards
          </Link>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(address);
              setCopied(true);
              toast.success('Copied full contract address');
              setTimeout(() => setCopied(false), 1600);
            }}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#10b981]" /> : <Copy className="h-3.5 w-3.5" />}
            {address}
          </button>
        </div>
      </PageHead>

      <div className="wrap space-y-6 py-6">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-4">
            <p className="eyebrow">Detected Standards</p>
            <p className="t-figure mt-2 text-2xl sm:text-3xl">{initial.matches.length}</p>
          </div>
          <div className="px-5 py-4">
            <p className="eyebrow">Standard Events</p>
            <p className="t-figure mt-2 text-2xl sm:text-3xl">{compact(totalEvents)}</p>
          </div>
          <div className="px-5 py-4">
            <p className="eyebrow">Other Signatures</p>
            <p className="t-figure mt-2 text-2xl sm:text-3xl">{initial.otherSignatures}</p>
          </div>
          <div className="px-5 py-4">
            <p className="eyebrow">Last Active</p>
            <p className="mt-2 font-mono text-sm font-semibold text-[var(--ink)]">
              {whenLabel(lastActive)}
            </p>
          </div>
        </div>

        {!initial.available ? (
          <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-muted)]">
            Live on-chain index is warming up. Refresh in a moment.
          </div>
        ) : !initial.isContract ? (
          <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-muted)]">
            No on-chain event activity found for this address since {initial.coverage.fromDate}. It may be an EOA or inactive.
          </div>
        ) : initial.matches.length === 0 ? (
          <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-muted)]">
            This contract emitted {initial.otherSignatures} non-standard event signature(s), but none of the currently tracked EIPs/ERCs.
          </div>
        ) : (
          <>
            {/* BN254-style 2-Column Charts */}
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="flex flex-col justify-between rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <div>
                  <div className="mb-3 flex items-baseline justify-between border-b border-[var(--border)] pb-3">
                    <div>
                      <p className="eyebrow">ACTIVITY BY STANDARD</p>
                      <h2 className="t-h3">Emitted Standard Events</h2>
                    </div>
                    <span className="font-mono text-xs text-[var(--ink-faint)]">{compact(totalEvents)} total</span>
                  </div>
                  <div className="relative w-full" style={{ height: Math.max(220, initial.matches.length * 44) }}>
                    <ReactECharts option={barOption} style={{ height: '100%', width: '100%' }} opts={{ renderer: 'svg' }} notMerge />
                    <ChartWatermark />
                  </div>
                </div>
                <ChartFooter />
              </div>

              <div className="flex flex-col justify-between rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <div>
                  <div className="mb-3 flex items-baseline justify-between border-b border-[var(--border)] pb-3">
                    <div>
                      <p className="eyebrow">STANDARD MIX</p>
                      <h2 className="t-h3">Share of Standard Events</h2>
                    </div>
                    <span className="font-mono text-xs text-[var(--ink-faint)]">{initial.matches.length} matched</span>
                  </div>
                  <div className="relative h-[220px] w-full">
                    <ReactECharts option={donutOption} style={{ height: '100%', width: '100%' }} opts={{ renderer: 'svg' }} notMerge />
                    <ChartWatermark />
                  </div>
                </div>
                <ChartFooter />
              </div>
            </div>

            {/* Primary Standard Ecosystem Trend */}
            {primary && (trend?.series.length ?? 0) > 0 && (
              <div className="flex flex-col justify-between rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
                <div>
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3">
                    <div>
                      <p className="eyebrow">ECOSYSTEM CONTEXT</p>
                      <h2 className="t-h3">{primary.eip} Monthly Active Contracts</h2>
                    </div>
                    <Link
                      href={`/adoption/${primary.id}`}
                      className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--brand-strong)] hover:underline"
                    >
                      Explore {primary.eip}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  <div className="relative h-64 w-full">
                    <ReactECharts option={trendOption} style={{ height: '100%', width: '100%' }} opts={{ renderer: 'svg' }} notMerge />
                    <ChartWatermark />
                  </div>
                </div>
                <ChartFooter />
              </div>
            )}

            {/* Detected Standards Evidence Table */}
            <div className="overflow-x-auto rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full min-w-[560px] text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                    <th className="px-4 py-3 text-left eyebrow">Standard</th>
                    <th className="px-4 py-3 text-left eyebrow">Confidence</th>
                    <th className="px-4 py-3 text-left eyebrow">Detection Evidence</th>
                    <th className="px-4 py-3 text-right eyebrow">Events</th>
                    <th className="px-4 py-3 text-right eyebrow">Last Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {initial.matches.map((m) => (
                    <tr key={m.id} className="hover:bg-[var(--surface-2)]">
                      <td className="px-4 py-3">
                        <Link
                          href={`/adoption/${m.id}`}
                          className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--brand-strong)] hover:underline"
                        >
                          {m.eip}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                        <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">{m.name}</div>
                      </td>
                      <td className="px-4 py-3">
                        <LedgerBadge token={m.confidence === 'high' ? 'final' : 'interface'} className="text-[10px]">
                          {m.confidence === 'high' ? 'Confirmed' : 'Detected'}
                        </LedgerBadge>
                      </td>
                      <td className="max-w-md px-4 py-3 text-[var(--ink-muted)]">{m.evidence}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {compact(m.events)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[var(--ink-faint)]">
                        {whenLabel(m.lastActive)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
