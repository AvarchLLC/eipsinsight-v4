'use client';

import { useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ExternalLink,
  Github,
  Video,
  Search,
  ChevronRight,
  ChevronDown,
  CalendarClock,
  History,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { callDisplayName, callSeriesBadgeClass, callSeriesShort, callSeriesToken } from '@/data/call-series';
import { LedgerBadge } from '@/components/ledger/badge';
import { AddToCalendarButton } from '@/components/calls/add-to-calendar';
import { CallSubscriptionCard } from '@/components/calls/call-subscription-card';
import { CallTldr } from '@/components/upgrade/call-tldr';
import {
  SeriesFilter,
  matchesSeries,
  DEFAULT_SERIES_FILTER,
  type SeriesFilterValue,
} from '@/components/upgrade/series-filter';

export interface RecentCall {
  series: string;
  call_id: string | number;
  call_number: string | null;
  display_name: string | null;
  occurred_on: string;
  video_url: string | null;
  issue_number: number | null;
  has_transcript: boolean;
  tldr: unknown;
}

export interface UpcomingCall {
  series: string | null;
  title: string;
  issue_number: number | null;
  issue_url: string | null;
  occurs_at: string | null;
  occurs_on: string | null;
  youtube_url?: string | null;
  zoom_url?: string | null;
}

function SeriesBadge({ series }: { series: string | null }) {
  const short = series ? callSeriesShort(series) : '—';
  return (
    <LedgerBadge
      token={callSeriesToken(series)}
      className="w-16 shrink-0 justify-center text-[10px]"
    >
      {short}
    </LedgerBadge>
  );
}

/** The stored series, or one inferred from the title when the feed left it null. */
function upcomingSeries(call: UpcomingCall): string {
  if (call.series) return call.series;
  if (/EIPIP|Improvement Process/i.test(call.title)) return 'eipip';
  if (/Office Hour|Editing Office/i.test(call.title)) return 'eipoh';
  return 'unknown';
}

function formatUpcoming(call: UpcomingCall): string {
  if (call.occurs_at) {
    const date = new Date(call.occurs_at);
    return `${date.toISOString().slice(0, 10)} · ${date.toISOString().slice(11, 16)} UTC`;
  }
  return call.occurs_on ?? 'Date TBD';
}

// Recent calls list reveals in batches — how many to show first, and per click.
const INITIAL_VISIBLE = 13;
const STEP = 13;

/**
 * Client browser for recent protocol calls: colorful per-series filter tabs over
 * a compact card list. Each card is collapsed to its title row and expands to
 * reveal the summary on click; the list shows a batch at a time (Show more)
 * rather than dumping all ~300 calls at once.
 */
export function CallsBrowser({
  calls,
  upcoming,
}: {
  calls: RecentCall[];
  /** Upcoming calls, rendered between the filter bar and the list and filtered by the same series tabs. */
  upcoming?: UpcomingCall[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // The URL is the source of truth for the series filter — NOT a useState initialiser.
  // Sidebar deep links (?series=acd&acd=acde) are client-side navigations that
  // re-render this component without remounting it, so an initialiser would only ever
  // read the URL present on first mount and every later link would silently no-op.
  const series = useMemo<SeriesFilterValue>(() => {
    const g = searchParams.get('series');
    if (g === 'acd') return { group: 'acd', acd: searchParams.get('acd') ?? 'all', pq: 'all' };
    if (g === 'pq') return { group: 'pq', acd: 'all', pq: searchParams.get('pq') ?? 'all' };
    if (g === 'breakouts') return { group: 'breakouts', acd: 'all', pq: 'all' };
    if (g === 'ethproofs') return { group: 'ethproofs', acd: 'all', pq: 'all' };
    if (g === 'eipip') return { group: 'eipip', acd: 'all', pq: 'all' };
    if (g === 'eipoh') return { group: 'eipoh', acd: 'all', pq: 'all' };
    return DEFAULT_SERIES_FILTER;
  }, [searchParams]);

  // Search keeps local state so typing stays responsive, but adopts the URL when it
  // changes externally (sidebar link, back button). Render-phase adjustment is React's
  // documented pattern for this and avoids a setState-in-effect.
  const urlSearch = searchParams.get('q') ?? '';
  const [search, setSearch] = useState(urlSearch);
  const [syncedSearch, setSyncedSearch] = useState(urlSearch);
  if (urlSearch !== syncedSearch) {
    setSyncedSearch(urlSearch);
    setSearch(urlSearch);
  }

  // Reflect the current filters back into the URL (shareable, back-button friendly).
  const syncUrl = (next: { series?: SeriesFilterValue; search?: string }) => {
    const s = next.series ?? series;
    const q = (next.search ?? search).trim();
    const params = new URLSearchParams();
    if (s.group !== 'all') params.set('series', s.group);
    if (s.group === 'acd' && s.acd !== 'all') params.set('acd', s.acd);
    if (s.group === 'pq' && s.pq && s.pq !== 'all') params.set('pq', s.pq);
    if (q) params.set('q', q);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // No setSeries: the URL drives it, and syncUrl re-renders us with the new params.
  const changeSeries = (v: SeriesFilterValue) => {
    syncUrl({ series: v });
  };
  const changeSearch = (v: string) => {
    setSearch(v);
    syncUrl({ search: v });
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const call of calls) c[call.series] = (c[call.series] ?? 0) + 1;
    return c;
  }, [calls]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return calls.filter((c) => {
      if (!matchesSeries(c.series, series)) return false;
      if (!q) return true;
      return `${callDisplayName(c)} ${c.series} #${c.call_number ?? ''}`.toLowerCase().includes(q);
    });
  }, [calls, series, search]);

  // Upcoming honours the same series tabs + search box as the recent list. The
  // scheduling feed sometimes leaves series null (e.g. EIPIP/office-hour agenda
  // issues), so fall back to inferring it from the title.
  const upcomingFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (upcoming ?? []).filter((c) => {
      if (!matchesSeries(upcomingSeries(c), series)) return false;
      if (!q) return true;
      return `${c.title} ${c.series ?? ''}`.toLowerCase().includes(q);
    });
  }, [upcoming, series, search]);

  // Which cards are expanded. Independent (not an accordion) so an editor can open
  // several summaries side by side. Keyed by series+call_id.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Reveal the list in batches. visibleCount resets when the filter changes, via the
  // render-phase pattern — a plain initialiser wouldn't re-run, and a reset effect
  // would trip the React Compiler's setState-in-effect rule.
  const filterKey = `${series.group}:${series.acd ?? ''}:${search.trim().toLowerCase()}`;
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const [syncedFilterKey, setSyncedFilterKey] = useState(filterKey);
  if (filterKey !== syncedFilterKey) {
    setSyncedFilterKey(filterKey);
    setVisibleCount(INITIAL_VISIBLE);
  }
  const visible = filtered.slice(0, visibleCount);
  const remaining = filtered.length - visible.length;

  return (
    <div className="space-y-6">
      {/* Search + grouped series filter */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <SeriesFilter value={series} onChange={changeSeries} counts={counts} />
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-faint)]" />
          <input
            value={search}
            onChange={(e) => changeSearch(e.target.value)}
            placeholder="Search calls…"
            className="h-9 w-full rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none transition-colors focus:border-[var(--ink)]"
          />
        </div>
      </div>

      {upcoming && (
        <div className="space-y-12">
          <section id="upcoming" className="scroll-mt-24 space-y-4">
            <div>
              <div className="mb-3 flex items-center">
                <span className="h-px w-10 bg-[var(--brand)]" />
                <span className="h-px flex-1 bg-[var(--ink)]" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CalendarClock className="h-5 w-5 shrink-0 text-[var(--brand-strong)]" />
                  <h2 className="t-h2 font-serif text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
                    Upcoming Calls
                  </h2>
                </div>
                <CallSubscriptionCard upcoming={upcoming} />
              </div>
              <p className="mt-1 text-xs text-[var(--ink-muted)] max-w-4xl leading-relaxed">
                Parsed from open agenda issues on ethereum/pm.
              </p>
            </div>

            {upcomingFiltered.length === 0 ? (
              <p className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] px-5 py-6 text-sm text-[var(--ink-muted)]">
                No upcoming calls {series.group === 'all' && !search.trim() ? 'right now' : 'match this filter'} — check back after the next scheduler sync.
              </p>
            ) : (
              <div className="overflow-hidden rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] shadow-xs">
                <ul className="divide-y divide-[var(--border)]">
                  {upcomingFiltered.map((call) => (
                    <li
                      key={`${call.issue_number}-${call.title}`}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-[var(--surface-2)]"
                    >
                      <SeriesBadge series={call.series ?? (upcomingSeries(call) === 'unknown' ? null : upcomingSeries(call))} />
                      <div className="min-w-0 flex-1">
                        <a
                          href={call.issue_url ?? '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-medium text-[var(--ink)] transition-colors hover:text-[var(--brand-strong)]"
                        >
                          {call.title}
                        </a>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs text-[var(--ink-muted)]">
                        <CalendarClock className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
                        {formatUpcoming(call)}
                      </span>
                      <AddToCalendarButton
                        title={call.title}
                        occursAt={call.occurs_at}
                        occursOn={call.occurs_on}
                        detailsUrl={call.issue_url}
                        zoomUrl={call.zoom_url}
                        youtubeUrl={call.youtube_url}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <div className="mb-4">
            <div className="mb-3 flex items-center">
              <span className="h-px w-10 bg-[var(--brand)]" />
              <span className="h-px flex-1 bg-[var(--ink)]" />
            </div>
            <div className="flex items-center gap-2.5">
              <History className="h-5 w-5 shrink-0 text-[var(--brand-strong)]" />
              <h2 className="t-h2 font-serif text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
                Recent Calls
              </h2>
            </div>
          </div>
        </div>
      )}

      {/* Call list — collapsed cards, revealed a batch at a time. */}
      {filtered.length === 0 ? (
        <p className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-6 text-sm text-[var(--ink-muted)]">
          No calls in this series yet.
        </p>
      ) : (
        <div className="space-y-2.5">
          {visible.map((call) => {
            const key = `${call.series}-${call.call_id}`;
            const hasTldr = call.tldr != null;
            const isOpen = expanded.has(key);
            return (
              <div
                key={key}
                className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--ink)] hover:bg-[var(--surface-2)] shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  {/* Expander first, so every card's disclosure control lines up. It's
                      only interactive when there's a summary to reveal. */}
                  {hasTldr ? (
                    <button
                      type="button"
                      onClick={() => toggle(key)}
                      aria-expanded={isOpen}
                      aria-label={isOpen ? 'Collapse summary' : 'Expand summary'}
                      className="shrink-0 rounded p-0.5 text-[var(--ink-muted)] transition-colors hover:text-[var(--brand-strong)] cursor-pointer"
                    >
                      <ChevronRight
                        className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-90')}
                      />
                    </button>
                  ) : (
                    <span className="w-5 shrink-0" aria-hidden />
                  )}
                  <SeriesBadge series={call.series} />
                  <Link
                    href={`/calls/${call.series}/${call.call_number ?? call.call_id}`}
                    className="min-w-0 flex-1 text-sm font-medium text-[var(--ink)] transition-colors hover:text-[var(--brand-strong)] hover:underline"
                  >
                    {callDisplayName(call)}
                  </Link>
                  <span className="font-mono text-xs text-[var(--ink-muted)]">{call.occurred_on}</span>
                  <div className="flex items-center gap-3">
                    {call.video_url && (
                      <a
                        href={call.video_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Recording"
                        className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[var(--brand-strong)] hover:underline"
                      >
                        <Video className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Recording</span>
                      </a>
                    )}
                    {call.issue_number && (
                      <a
                        href={`https://github.com/ethereum/pm/issues/${call.issue_number}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Agenda"
                        className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--brand-strong)]"
                      >
                        <Github className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Agenda</span>
                      </a>
                    )}
                    {call.has_transcript && (
                      <Link
                        href={`/calls/${call.series}/${call.call_number ?? call.call_id}`}
                        title="Transcript"
                        className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--brand-strong)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Transcript</span>
                      </Link>
                    )}
                  </div>
                </div>
                {/* Collapsed by default — the full summary reveals in place on click. */}
                {hasTldr && isOpen && <CallTldr tldr={call.tldr} />}
              </div>
            );
          })}

          {remaining > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + STEP)}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--ink)] hover:bg-[var(--surface-3)] cursor-pointer"
            >
              Show {Math.min(STEP, remaining)} more
              <span className="font-mono text-xs text-[var(--ink-muted)]">({remaining} remaining)</span>
              <ChevronDown className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
