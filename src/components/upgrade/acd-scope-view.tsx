'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, ChevronDown, ChevronRight, Copy, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ACD_FORK_SCOPES, type AcdForkScope } from '@/data/acd-scope';

type ForkFilter = 'active' | 'hegota' | 'izar' | 'glamsterdam' | 'all';

function roleBadgeStyle(role: string): string {
  switch (role) {
    case 'Headliner':
      return 'bg-[var(--brand-soft)] text-[var(--brand-strong)] border-[var(--brand)]';
    case 'SFI':
      return 'bg-[#15803d] text-white border-[#15803d]';
    case 'Networking':
      return 'bg-[#0369a1] text-white border-[#0369a1]';
    case 'Informational':
      return 'bg-[#475569] text-white border-[#475569]';
    case 'CL Spec':
      return 'bg-[#4338ca] text-white border-[#4338ca]';
    default:
      return 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--border)]';
  }
}

function ForkSection({ fork }: { fork: AcdForkScope }) {
  const [showCandidates, setShowCandidates] = useState(false);
  const [copiedFork, setCopiedFork] = useState(false);

  const handleCopyFork = async () => {
    await navigator.clipboard.writeText(fork.markdownSummary);
    setCopiedFork(true);
    setTimeout(() => setCopiedFork(false), 1800);
  };

  const hasCandidates =
    fork.metaEip && (fork.metaEip.considered > 0 || fork.metaEip.proposed > 0);

  return (
    <section
      id={fork.slug}
      className="scroll-mt-24 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]"
    >
      {/* Fork Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="t-h2 text-[var(--ink)]">{fork.name}</h2>
          <span className="font-mono text-xs text-[var(--ink-muted)]">{fork.subtitle}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--ink)]">
            {fork.confirmedCountLabel}
          </span>
          <span className="rounded border border-[var(--brand)] bg-[var(--brand-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--brand-strong)]">
            {fork.status}
          </span>
          <button
            type="button"
            onClick={handleCopyFork}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
          >
            {copiedFork ? <Check className="h-3.5 w-3.5 text-[var(--brand-strong)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedFork ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {/* Confirmed Items Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
              <th className="px-5 py-2.5 font-medium">Item</th>
              <th className="px-4 py-2.5 font-medium">Title</th>
              <th className="px-4 py-2.5 font-medium">Layer</th>
              <th className="px-4 py-2.5 font-medium">Role</th>
              <th className="px-5 py-2.5 text-right font-medium">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {fork.items.map((item) => {
              const isExternal = item.href.startsWith('http');
              const isHeadliner = item.role === 'Headliner';
              return (
                <tr key={item.id} className="transition-colors hover:bg-[var(--surface-2)]">
                  <td className="whitespace-nowrap px-5 py-3 font-mono text-xs font-semibold">
                    {isExternal ? (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline"
                      >
                        CL Spec
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    ) : (
                      <Link
                        href={item.href}
                        className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline"
                      >
                        {isHeadliner && <Star className="h-3 w-3 fill-current" />}
                        EIP-{item.eip}
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[var(--ink)]">
                    <span className="font-medium">{item.title}</span>
                    {item.note && (
                      <span className="ml-2 font-mono text-xs text-[var(--ink-faint)]">
                        ({item.note})
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[var(--ink-muted)]">
                    {item.layer}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={cn(
                        'inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold',
                        roleBadgeStyle(item.role)
                      )}
                    >
                      {item.role}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-xs text-[var(--ink-faint)]">
                    {item.source}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Recent ACD Decisions */}
      {fork.recentDecisions.length > 0 && (
        <div className="border-t border-[var(--border)] bg-[var(--surface-2)] px-5 py-3">
          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
            Recent ACD Context
          </div>
          <ul className="space-y-1 text-xs text-[var(--ink-muted)]">
            {fork.recentDecisions.map((dec) => {
              const isExternal = dec.href?.startsWith('http');
              return (
                <li key={`${dec.call}-${dec.summary}`} className="flex flex-wrap items-baseline gap-2">
                  <span className="font-mono font-semibold text-[var(--ink)]">{dec.call}:</span>
                  <span>{dec.summary}</span>
                  {dec.href && (
                    isExternal ? (
                      <a
                        href={dec.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 font-mono text-[var(--brand-strong)] hover:underline"
                      >
                        Spec
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    ) : (
                      <Link
                        href={dec.href}
                        className="inline-flex items-center gap-0.5 font-mono text-[var(--brand-strong)] hover:underline"
                      >
                        Calls
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Meta EIP Diff Drawer (collapsed by default) */}
      {fork.metaEip && (
        <div className="border-t border-[var(--border)] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[var(--ink-muted)]">
              {fork.metaEip.eip ? (
                <Link
                  href={`/eip/${fork.metaEip.eip}`}
                  className="font-semibold text-[var(--ink)] hover:text-[var(--brand-strong)] hover:underline"
                >
                  Meta EIP-{fork.metaEip.eip}:
                </Link>
              ) : (
                <span className="font-semibold text-[var(--ink)]">Meta EIP:</span>
              )}
              <span>{fork.metaEip.considered} Considered</span>
              <span>·</span>
              <span>{fork.metaEip.proposed} Proposed</span>
              <span>·</span>
              <span>{fork.metaEip.declined} Declined</span>
            </div>

            {hasCandidates && (
              <button
                type="button"
                onClick={() => setShowCandidates((v) => !v)}
                className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[var(--brand-strong)] hover:underline"
              >
                {showCandidates ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                {showCandidates
                  ? 'Hide unconfirmed candidates'
                  : `Show ${fork.metaEip.considered + fork.metaEip.proposed} unconfirmed candidates`}
              </button>
            )}
          </div>

          {showCandidates && hasCandidates && (
            <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3 text-xs">
              {fork.metaEip.consideredList && fork.metaEip.consideredList.length > 0 && (
                <div>
                  <span className="mr-2 font-mono font-semibold text-[var(--ink-muted)]">
                    Considered ({fork.metaEip.consideredList.length}):
                  </span>
                  <span className="inline-flex flex-wrap gap-1.5">
                    {fork.metaEip.consideredList.map((num) => (
                      <Link
                        key={num}
                        href={`/eip/${num}`}
                        className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                      >
                        EIP-{num}
                      </Link>
                    ))}
                  </span>
                </div>
              )}
              {fork.metaEip.proposedList && fork.metaEip.proposedList.length > 0 && (
                <div>
                  <span className="mr-2 font-mono font-semibold text-[var(--ink-muted)]">
                    Proposed ({fork.metaEip.proposedList.length}):
                  </span>
                  <span className="inline-flex flex-wrap gap-1.5">
                    {fork.metaEip.proposedList.map((num) => (
                      <Link
                        key={num}
                        href={`/eip/${num}`}
                        className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                      >
                        EIP-{num}
                      </Link>
                    ))}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function AcdScopeView() {
  const [filter, setFilter] = useState<ForkFilter>('active');
  const [copiedAll, setCopiedAll] = useState(false);

  const visibleForks = ACD_FORK_SCOPES.filter((fork) => {
    if (filter === 'all') return true;
    if (filter === 'active') return fork.slug === 'hegota' || fork.slug === 'izar';
    return fork.slug === filter;
  });

  const handleCopyAll = async () => {
    const markdown = ACD_FORK_SCOPES.map((f) => f.markdownSummary).join('\n\n');
    await navigator.clipboard.writeText(markdown);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 1800);
  };

  const hegota = ACD_FORK_SCOPES.find((f) => f.slug === 'hegota')!;
  const izar = ACD_FORK_SCOPES.find((f) => f.slug === 'izar')!;
  const glamsterdam = ACD_FORK_SCOPES.find((f) => f.slug === 'glamsterdam')!;

  return (
    <div className="space-y-8">
      {/* Top 3-Card Summary Strip */}
      <div className="grid gap-4 md:grid-cols-3">
        {[
          {
            slug: 'hegota' as const,
            name: hegota.name,
            count: String(hegota.items.length),
            unit: 'Confirmed EIPs',
            detail: 'EIP-8141 headliner + 6 SFI (ACDE #251)',
          },
          {
            slug: 'izar' as const,
            name: izar.name,
            count: String(izar.items.length),
            unit: 'CL Specs',
            detail: 'XMSS, VRF proposer selection, PQ preregistration',
          },
          {
            slug: 'glamsterdam' as const,
            name: glamsterdam.name,
            count: '20',
            unit: 'SFI (+5 Net, 2 Info)',
            detail: 'ePBS (7732) and BALs (7928) headliners',
          },
        ].map((card) => {
          const isSelected = filter === card.slug;
          return (
            <button
              key={card.slug}
              type="button"
              onClick={() => setFilter(card.slug)}
              className={cn(
                'flex flex-col justify-between rounded-[var(--l-radius)] border p-5 text-left transition-colors',
                isSelected
                  ? 'border-[var(--ink)] bg-[var(--surface-2)]'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--ink)]'
              )}
            >
              <div className="flex w-full items-center justify-between">
                <span className="eyebrow text-[var(--ink-faint)]">{card.name}</span>
                <span className="font-mono text-xs text-[var(--brand-strong)]">View</span>
              </div>
              <div className="mt-3 flex items-baseline gap-2.5">
                <span className="t-figure text-[var(--ink)]">{card.count}</span>
                <span className="font-mono text-xs font-semibold text-[var(--ink-muted)]">
                  {card.unit}
                </span>
              </div>
              <p className="mt-2 text-xs text-[var(--ink-muted)]">{card.detail}</p>
            </button>
          );
        })}
      </div>

      {/* Filter Bar + Copy Markdown */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'active', label: 'Hegotá + Izar' },
              { id: 'hegota', label: `Hegotá (${hegota.items.length})` },
              { id: 'izar', label: `Izar (${izar.items.length})` },
              { id: 'glamsterdam', label: `Glamsterdam (${glamsterdam.items.length})` },
              { id: 'all', label: 'All Forks' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={cn(
                'rounded border px-3 py-1.5 font-mono text-xs font-medium transition-colors',
                filter === tab.id
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleCopyAll}
          className="inline-flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-mono text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
        >
          {copiedAll ? <Check className="h-3.5 w-3.5 text-[var(--brand-strong)]" /> : <Copy className="h-3.5 w-3.5" />}
          {copiedAll ? 'Copied Markdown' : 'Copy All as Markdown'}
        </button>
      </div>

      {/* Fork Sections */}
      <div className="space-y-6">
        {visibleForks.map((fork) => (
          <ForkSection key={fork.slug} fork={fork} />
        ))}
      </div>
    </div>
  );
}
