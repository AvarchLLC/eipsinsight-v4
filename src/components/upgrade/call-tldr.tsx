'use client';

import { relabelMislabeledPrs } from '@/lib/proposal-ref';
import { EipLinkedText } from '@/components/upgrade/key-decisions';

/**
 * Defensive renderer for ACDbot tldr.json payloads. The shape varies across
 * call series and bot versions, so we render whatever sections exist:
 * strings become paragraphs, arrays become lists, objects become sub-lists.
 *
 * Every rendered string passes through relabelMislabeledPrs, because the EF's
 * verbatim summaries sometimes call a GitHub PR an EIP ("EIP-11905"); we show the
 * corrected "PR-11905" so the summary doesn't send readers chasing a nonexistent
 * proposal.
 */

const SKIP_KEYS = new Set(['meeting', 'date', 'version']);

function titleize(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function itemToText(item: unknown): string {
  if (typeof item === 'string') return relabelMislabeledPrs(item);
  if (item && typeof item === 'object') {
    const record = item as Record<string, unknown>;
    for (const key of ['text', 'title', 'topic', 'summary', 'description', 'item']) {
      if (typeof record[key] === 'string') return relabelMislabeledPrs(record[key] as string);
    }
    return relabelMislabeledPrs(
      Object.values(record)
        .filter((value): value is string => typeof value === 'string')
        .join(' - ')
    );
  }
  return String(item);
}

function TldrSection({ label, value }: { label: string; value: unknown }) {
  if (value == null) return null;

  if (typeof value === 'string') {
    if (!value.trim()) return null;
    return (
      <div>
        <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </h5>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          <EipLinkedText text={value} />
        </p>
      </div>
    );
  }

  if (Array.isArray(value)) {
    const items = value.map(itemToText).filter(Boolean);
    if (items.length === 0) return null;
    return (
      <div>
        <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </h5>
        <ul className="mt-1 space-y-1">
          {items.map((item, index) => (
            <li key={index} className="flex gap-2 text-sm leading-relaxed text-muted-foreground">
              <span className="mt-0.5 shrink-0 text-primary">•</span>
              <span><EipLinkedText text={item} /></span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return null;
    return (
      <div>
        <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </h5>
        <ul className="mt-1 space-y-1.5">
          {entries.map(([key, entryValue]) => (
            <li key={key} className="text-sm leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground/80">{titleize(key)}:</span>{' '}
              {Array.isArray(entryValue) ? (
                <ul className="mt-0.5 space-y-0.5 pl-4">
                  {entryValue.map((item, index) => (
                    <li key={index} className="flex gap-2">
                      <span className="mt-0.5 shrink-0 text-primary/70">·</span>
                      <span><EipLinkedText text={itemToText(item)} /></span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EipLinkedText text={itemToText(entryValue)} />
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return null;
}

/** Renders whatever summary sections a call's tldr payload contains. */
export function CallTldr({ tldr }: { tldr: unknown }) {
  if (!tldr || typeof tldr !== 'object') return null;
  const sections = Object.entries(tldr as Record<string, unknown>).filter(
    ([key, value]) => !SKIP_KEYS.has(key.toLowerCase()) && value != null
  );
  if (sections.length === 0) return null;

  return (
    <div className="mt-2 space-y-3">
      {sections.map(([key, value]) => (
        <TldrSection key={key} label={titleize(key)} value={value} />
      ))}
    </div>
  );
}
