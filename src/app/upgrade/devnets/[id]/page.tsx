import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  Info,
  Megaphone,
  Radio,
  Wrench,
} from 'lucide-react';
import '@/lib/orpc.server';
import { cn } from '@/lib/utils';
import { buildMetadata } from '@/lib/seo';
import { getCachedDevnet, getCachedEipMeta } from '@/lib/upgrade-data.server';
import { devnetResourceLinks } from '@/lib/devnet-resources';
import { AnnouncementMarkdown } from '@/components/upgrade/announcement-markdown';

export const revalidate = 300;

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return buildMetadata({
    title: id,
    description: `Spec, EIP scope, and client support for the ${id} Ethereum devnet.`,
    path: `/upgrade/devnets/${id}`,
    keywords: ['Ethereum devnet', id],
    image: null, // use the route's opengraph-image.tsx card, not the logo
  });
}

const EIP_STATUS_CHIP: Record<string, string> = {
  new: 'border-blue-500/30 bg-blue-500/15 text-blue-700 dark:text-blue-300',
  new_optional: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  updated: 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  required: 'border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300',
  optional: 'border-border bg-muted text-muted-foreground',
};

/** EIP lifecycle status (Draft/Review/Final/…) chip colors. */
const LIFECYCLE_CHIP: Record<string, string> = {
  Draft: 'border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-300',
  Review: 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  'Last Call': 'border-orange-500/30 bg-orange-500/15 text-orange-700 dark:text-orange-300',
  Final: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  Stagnant: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300',
  Withdrawn: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300',
  Living: 'border-blue-500/30 bg-blue-500/15 text-blue-700 dark:text-blue-300',
};

const SUPPORT_CELL: Record<string, { label: string; className: string }> = {
  supported: { label: '✓', className: 'text-emerald-500 font-bold' },
  not_supported: { label: '✗', className: 'text-red-400 font-bold' },
  in_progress: { label: '⚒', className: 'text-amber-400' },
  unknown: { label: '?', className: 'text-muted-foreground/60' },
  not_applicable: { label: 'N/A', className: 'text-muted-foreground/50 text-xs font-normal' },
  optional: { label: 'Opt', className: 'text-blue-400 font-semibold' },
};

function ClientSupportTable({
  title,
  support,
  metaByEip,
}: {
  title: string;
  support: { clients: string[]; matrix: Array<{ eipNumber: number; label: string; support: Record<string, string> }> };
  metaByEip?: Map<number, { title?: string | null; layman_title?: string | null }>;
}) {
  if (support.clients.length === 0 || support.matrix.length === 0) return null;

  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      <div className="overflow-hidden rounded-xl border border-border bg-card/60">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/70 text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="px-3 py-2">Feature / EIP Title</th>
                {support.clients.map((clientName) => (
                  <th key={clientName} className="px-3 py-2 text-center">
                    {clientName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {support.matrix.map((row) => {
                const meta = row.eipNumber > 0 ? metaByEip?.get(row.eipNumber) : null;
                let displayLabel = row.label;
                if (!row.label.includes(':') && row.eipNumber > 0) {
                  const eipTitle = meta?.layman_title || meta?.title;
                  displayLabel = eipTitle ? `EIP-${row.eipNumber}: ${eipTitle}` : `EIP-${row.eipNumber}`;
                }
                return (
                  <tr key={`${row.eipNumber}-${row.label}`} className="border-b border-border/60 last:border-0 hover:bg-muted/20">
                    <td className="px-3 py-2 text-xs font-medium text-foreground">
                      {row.eipNumber > 0 ? (
                        <Link href={`/eip/${row.eipNumber}`} className="text-primary hover:underline">
                          {displayLabel}
                        </Link>
                      ) : (
                        displayLabel
                      )}
                    </td>
                    {support.clients.map((clientName) => {
                      const value = row.support[clientName] ?? 'unknown';
                      const cell = SUPPORT_CELL[value];
                      return (
                        <td
                          key={clientName}
                          title={`${clientName}: ${value.replace('_', ' ')}`}
                          className={cn(
                            'px-3 py-2 text-center text-sm font-semibold',
                            cell?.className ?? 'text-muted-foreground'
                          )}
                        >
                          {cell?.label ?? value}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default async function DevnetDetailPage({ params }: Props) {
  const { id } = await params;
  const devnet = await getCachedDevnet(id);
  if (!devnet) notFound();

  // Enrich the "EIPs in scope" list with lifecycle status, layer, and category.
  const eipMeta = await getCachedEipMeta(devnet.eips.map((eip) => eip.number));
  const metaByEip = new Map(eipMeta.map((m) => [m.eip_number, m]));

  const infoEips = devnet.eips.filter((eip) => {
    const meta = metaByEip.get(eip.number);
    return (
      meta?.type === 'Informational' ||
      meta?.type === 'Meta' ||
      eip.number === 8261 ||
      eip.number === 7904
    );
  });

  const genesis = devnet.genesis_time
    ? new Date(devnet.genesis_time * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
    : null;
  const specRefs = devnet.spec_references;
  // ethpandaops hosts these only while the devnet is running; hide for
  // torn-down/canceled ones to avoid dead links.
  const resources = devnet.active && !devnet.canceled ? devnetResourceLinks(devnet.id) : [];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 pb-12 pt-8 sm:px-6">
      <header>
        <Link
          href="/upgrade/devnets"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All devnets
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="dec-title persona-title text-balance text-3xl font-semibold tracking-tight leading-[1.1] sm:text-4xl">
            {devnet.title ?? devnet.id}
          </h1>
          {devnet.active ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <Radio className="h-3 w-3" />
              live
            </span>
          ) : devnet.canceled ? (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
              canceled
            </span>
          ) : (
            <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400">
              inactive
            </span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
          {genesis && (
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5" />
              Genesis {genesis}
            </span>
          )}
          {devnet.source_url && (
            <a
              href={devnet.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary transition-colors hover:text-primary/80"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Full spec on notes.ethereum.org
            </a>
          )}
          {specRefs?.consensusSpecs?.url && (
            <a
              href={specRefs.consensusSpecs.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary transition-colors hover:text-primary/80"
            >
              consensus-specs {specRefs.consensusSpecs.version}
            </a>
          )}
          {specRefs?.executionSpecs?.url && (
            <a
              href={specRefs.executionSpecs.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary transition-colors hover:text-primary/80"
            >
              execution-specs {specRefs.executionSpecs.version}
            </a>
          )}
        </div>
      </header>

      {devnet.same_spec_as && (
        <p className="rounded-xl border border-border bg-card/60 px-4 py-3 text-sm text-muted-foreground">
          This devnet uses the same spec as{' '}
          <Link href={`/upgrade/devnets/${devnet.same_spec_as}`} className="text-primary hover:underline">
            {devnet.same_spec_as}
          </Link>
          .
        </p>
      )}

      {devnet.announcements.length > 0 && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">Announcements</h2>
          </div>
          {/* Rendered as markdown: announcements routinely embed GFM tables
              (system-contract addresses) and :emoji: shortcodes. */}
          <ul className="mt-2 space-y-2.5">
            {devnet.announcements.map((announcement, index) => (
              <li key={index} className="break-words border-t border-border/40 pt-2.5 first:border-0 first:pt-0">
                <AnnouncementMarkdown text={announcement} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {resources.length > 0 && (
        <section>
          <h2 className="dec-title mb-3 flex items-center gap-2 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            <Wrench className="h-4 w-4 text-primary" />
            Resources
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {resources.map((res) => (
              <a
                key={res.key}
                href={res.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start justify-between gap-2 rounded-xl border border-border bg-card/60 px-4 py-3 transition-colors hover:border-primary/40 hover:bg-card"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-foreground transition-colors group-hover:text-primary">
                    {res.label}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{res.description}</div>
                </div>
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
              </a>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Hosted by ethpandaops at <code className="text-muted-foreground/80">&lt;service&gt;.{devnet.id}.ethpandaops.io</code> - available while the devnet is live.
          </p>
        </section>
      )}

      {devnet.eips.length > 0 && (
        <section>
          <h2 className="dec-title mb-3 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            {devnet.id === 'glamsterdam-devnet-8' ? 'Glamsterdam EIPs in Platterburg Testnet scope' : 'EIPs in scope'}
            <span className="ml-2 rounded-full bg-muted px-2 py-0.5 align-middle text-xs font-semibold text-muted-foreground">
              {devnet.eips.length}
            </span>
          </h2>
          <div className="overflow-hidden rounded-xl border border-border bg-card/60">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/70 text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5">EIP</th>
                    <th className="px-4 py-2.5">Title</th>
                    <th className="px-4 py-2.5 text-center">Layer</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                    <th className="px-4 py-2.5 text-right">In devnet</th>
                  </tr>
                </thead>
                <tbody>
                  {devnet.eips.map((eip) => {
                    const meta = metaByEip.get(eip.number);
                    const title = meta?.title || eip.title;
                    const subtitle = [meta?.type, meta?.category].filter(Boolean).join(' · ');
                    return (
                      <tr key={`${eip.number}-${eip.title}`} className="border-b border-border/60 last:border-0 hover:bg-muted/20">
                        <td className="whitespace-nowrap px-4 py-2.5 align-top font-mono text-xs font-semibold">
                          <Link href={`/eip/${eip.number}`} className="text-primary hover:underline">
                            EIP-{eip.number}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="text-sm text-foreground">{title}</div>
                          {(subtitle || meta?.layman_title) && (
                            <div className="mt-0.5 text-[11px] text-muted-foreground">
                              {subtitle}
                              {subtitle && meta?.layman_title ? ' - ' : ''}
                              {meta?.layman_title && meta.layman_title !== title ? meta.layman_title : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {meta?.layer ? (
                            <span
                              className={cn(
                                'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                                meta.layer === 'EL'
                                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                                  : 'border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                              )}
                            >
                              {meta.layer}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground/40">-</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {meta?.status ? (
                            <span
                              className={cn(
                                'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium',
                                LIFECYCLE_CHIP[meta.status] ?? 'border-border bg-muted text-muted-foreground'
                              )}
                            >
                              {meta.status}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground/40">-</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          {eip.status && (
                            <span
                              className={cn(
                                'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium',
                                EIP_STATUS_CHIP[eip.status] ?? 'border-border bg-muted text-muted-foreground'
                              )}
                            >
                              {eip.status.replace('_', ' ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {(devnet.id.startsWith('frames-devnet') || devnet.eips.some((e) => e.number === 8141)) && (
        <Link
          href="/aa/eip-8141"
          className="group flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 transition-colors hover:bg-primary/10"
        >
          <div className="flex items-center gap-3">
            <Radio className="h-5 w-5 shrink-0 text-primary" />
            <div>
              <p className="text-sm font-semibold text-foreground">Live EIP-8141 frame-transaction activity</p>
              <p className="text-xs text-muted-foreground">
                Frames processed, batching, modes, and signatures on this devnet - charted from the execution RPC.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
            View activity <ExternalLink className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
      )}

      {infoEips.length > 0 && (
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4 text-xs leading-relaxed text-muted-foreground">
          <div className="flex items-center gap-2 font-semibold text-foreground mb-1.5">
            <Info className="h-4 w-4 text-blue-500 shrink-0" />
            Meta & Informational Proposals in Scope ({infoEips.map((e) => `EIP-${e.number}`).join(', ')})
          </div>
          <p className="mb-2">
            Informational and Meta proposals carry no EVM state transition rules and do not follow standard Execution Fork Inclusion (EFI/SFI) staging tracks.
          </p>
          <ul className="space-y-1 pl-4 list-disc text-foreground/90">
            {infoEips.map((eip) => {
              const meta = metaByEip.get(eip.number);
              const title = meta?.layman_title || meta?.title || eip.title;
              let note = 'Carries no EVM execution code; provides process, architectural, or configuration guidance.';
              if (eip.number === 8261) {
                note = 'Moves forward as an optional Consensus Layer (CL) configuration parameter for validator node operators.';
              } else if (eip.number === 7904) {
                note = 'Provides the analytical baseline assessing opcode throughput for gas cost updates.';
              }
              return (
                <li key={eip.number}>
                  <strong className="font-semibold">EIP-{eip.number} ({title})</strong>: {note}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <section className="space-y-6">
        <ClientSupportTable title="Execution layer client support" support={devnet.el_client_support} metaByEip={metaByEip} />
        <ClientSupportTable title="Consensus layer client support" support={devnet.cl_client_support} metaByEip={metaByEip} />
      </section>

      {devnet.scraped_at && (
        <p className="text-[11px] text-muted-foreground">
          Scraped from ethpandaops {devnet.scraped_at.slice(0, 10)} · re-checked every 12 hours.
        </p>
      )}

      <div className="pt-6 border-t border-border/60 flex items-center justify-between">
        <Link
          href="/upgrade"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Go back to main upgrades page
        </Link>
      </div>
    </div>
  );
}
