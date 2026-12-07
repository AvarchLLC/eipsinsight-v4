'use client';

import { cn } from '@/lib/utils';
import { callSeriesShort } from '@/data/call-series';

/** AllCoreDevs series (incl. the ACDT-CL breakout) — everything else is a "Breakout". */
export const ACD_SERIES = ['acdc', 'acde', 'acdt', 'acdtcl'] as const;
export const isAcdSeries = (series: string) => (ACD_SERIES as readonly string[]).includes(series);

/** Post-Quantum call series grouped under PQ (by agenda/track). */
export const PQ_SERIES = ['pqi', 'pqts', 'one-off-pqcl'] as const;
export const isPqSeries = (series: string) => (PQ_SERIES as readonly string[]).includes(series);

export type SeriesGroup = 'all' | 'acd' | 'breakouts' | 'pq' | 'ethproofs' | 'eipip' | 'eipoh';

export interface SeriesFilterValue {
  group: SeriesGroup;
  /** Only meaningful when group === 'acd': 'all' | 'acdc' | 'acde' | 'acdt' | 'acdtcl'. */
  acd: string;
  /** Only meaningful when group === 'pq': 'all' | 'pqi' | 'pqts' | 'one-off-pqcl'. */
  pq?: string;
}

export const DEFAULT_SERIES_FILTER: SeriesFilterValue = { group: 'all', acd: 'all', pq: 'all' };

/** Does a call's series pass the current grouped filter? */
export function matchesSeries(series: string, f: SeriesFilterValue): boolean {
  if (f.group === 'all') return true;
  if (f.group === 'acd') return isAcdSeries(series) && (f.acd === 'all' || series === f.acd);
  if (f.group === 'pq') {
    const pqSub = f.pq ?? 'all';
    return isPqSeries(series) && (pqSub === 'all' || series === pqSub);
  }
  if (f.group === 'ethproofs') return series === 'ethproofs';
  if (f.group === 'eipip') return series === 'eipip';
  if (f.group === 'eipoh') return series === 'eipoh';
  // breakouts: everything that isn't ACD, PQ, EthProofs, or an editorial call series.
  return (
    !isAcdSeries(series) &&
    !isPqSeries(series) &&
    series !== 'ethproofs' &&
    series !== 'eipip' &&
    series !== 'eipoh'
  );
}

/**
 * Grouped series filter: All · ACD · Breakouts · PQ · EthProof · EIPIP · EIP OH,
 * with sub-series dropdowns for ACD and PQ.
 */
export function SeriesFilter({
  value,
  onChange,
  counts,
}: {
  value: SeriesFilterValue;
  onChange: (v: SeriesFilterValue) => void;
  counts: Record<string, number>;
}) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const acdTotal = ACD_SERIES.reduce((a, s) => a + (counts[s] ?? 0), 0);
  const pqTotal = PQ_SERIES.reduce((a, s) => a + (counts[s] ?? 0), 0);
  const ethproofsTotal = counts['ethproofs'] ?? 0;
  const eipipTotal = counts['eipip'] ?? 0;
  const eipohTotal = counts['eipoh'] ?? 0;
  const breakoutTotal = total - acdTotal - pqTotal - ethproofsTotal - eipipTotal - eipohTotal;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => onChange({ group: 'all', acd: 'all', pq: 'all' })}
        data-active={value.group === 'all'}
        className="chip cursor-pointer"
      >
        All <span className="font-mono text-[10px] opacity-75">{total}</span>
      </button>
      <button
        type="button"
        onClick={() => onChange({ group: 'acd', acd: 'all', pq: 'all' })}
        data-active={value.group === 'acd'}
        className="chip cursor-pointer"
      >
        ACD <span className="font-mono text-[10px] opacity-75">{acdTotal}</span>
      </button>
      <button
        type="button"
        onClick={() => onChange({ group: 'breakouts', acd: 'all', pq: 'all' })}
        data-active={value.group === 'breakouts'}
        className="chip cursor-pointer"
      >
        Breakouts <span className="font-mono text-[10px] opacity-75">{breakoutTotal}</span>
      </button>
      <button
        type="button"
        onClick={() => onChange({ group: 'pq', acd: 'all', pq: 'all' })}
        data-active={value.group === 'pq'}
        className="chip cursor-pointer"
      >
        PQ <span className="font-mono text-[10px] opacity-75">{pqTotal}</span>
      </button>
      <button
        type="button"
        onClick={() => onChange({ group: 'ethproofs', acd: 'all', pq: 'all' })}
        data-active={value.group === 'ethproofs'}
        className="chip cursor-pointer"
      >
        EthProof <span className="font-mono text-[10px] opacity-75">{ethproofsTotal}</span>
      </button>
      <button
        type="button"
        onClick={() => onChange({ group: 'eipip', acd: 'all', pq: 'all' })}
        data-active={value.group === 'eipip'}
        className="chip cursor-pointer"
      >
        EIPIP <span className="font-mono text-[10px] opacity-75">{eipipTotal}</span>
      </button>
      <button
        type="button"
        onClick={() => onChange({ group: 'eipoh', acd: 'all', pq: 'all' })}
        data-active={value.group === 'eipoh'}
        className="chip cursor-pointer"
      >
        EIP OH <span className="font-mono text-[10px] opacity-75">{eipohTotal}</span>
      </button>

      {value.group === 'acd' && (
        <select
          value={value.acd}
          onChange={(e) => onChange({ group: 'acd', acd: e.target.value, pq: 'all' })}
          className="h-[1.9rem] rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] outline-none hover:border-[var(--ink)] focus:border-[var(--ink)] cursor-pointer"
          aria-label="Filter AllCoreDevs series"
        >
          <option value="all">All ACD</option>
          {ACD_SERIES.map((s) => (
            <option key={s} value={s}>
              {callSeriesShort(s)} ({counts[s] ?? 0})
            </option>
          ))}
        </select>
      )}

      {value.group === 'pq' && (
        <select
          value={value.pq ?? 'all'}
          onChange={(e) => onChange({ group: 'pq', acd: 'all', pq: e.target.value })}
          className="h-[1.9rem] rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] outline-none hover:border-[var(--ink)] focus:border-[var(--ink)] cursor-pointer"
          aria-label="Filter Post-Quantum call series"
        >
          <option value="all">All PQ</option>
          {PQ_SERIES.map((s) => (
            <option key={s} value={s}>
              {callSeriesShort(s)} ({counts[s] ?? 0})
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
