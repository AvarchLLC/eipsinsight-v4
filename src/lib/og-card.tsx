import type { ReactElement } from 'react';

/**
 * Shared template for dynamic Open Graph / Twitter cards (next/og ImageResponse).
 * Aligned with docs/DESIGN.md (Ledger design system):
 * - Deep green-charcoal paper (#0e1311) & flat ruled surface (#151c19)
 * - Registration crop marks on the printed plate
 * - Signature Ledger signal rule (emerald bar + hairline rule)
 * - Serif display titles + monospace technical citations
 * - 100% opaque solid semantic badges with #ffffff text
 */

export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_CONTENT_TYPE = 'image/png';

const PAPER = '#0e1311';
const SURFACE = '#151c19';
const SURFACE_2 = '#1b2420';
const INK = '#f2f5f3';
const INK_MUTED = '#a4b3ac';
const INK_FAINT = '#708078';
const BRAND = '#10b981';
const BORDER = '#28342e';
const BORDER_STRONG = '#394a42';

/** Solid semantic badge fills from docs/DESIGN.md. */
const SEMANTIC_TONES: Record<string, string> = {
  draft: '#475569',
  review: '#b45309',
  'last call': '#c2410c',
  lastcall: '#c2410c',
  final: '#15803d',
  living: '#0f766e',
  stagnant: '#be123c',
  withdrawn: '#b91c1c',
  core: '#4338ca',
  networking: '#0369a1',
  interface: '#0e7490',
  erc: '#047857',
  rip: '#b45309',
  meta: '#6d28d9',
  informational: '#475569',
  eip: '#047857',
};

export function resolveSemanticTone(label?: string | null): string | null {
  if (!label) return null;
  const key = label.trim().toLowerCase();
  return SEMANTIC_TONES[key] ?? null;
}

export interface OgCardProps {
  /** Short pill label, e.g. "EIP-7702", "ANALYTICS", "ACDE #250". */
  badge: string;
  /** Pill accent colour (hex). Defaults to Ledger emerald (#10b981) or semantic match. */
  badgeTone?: string;
  /** Secondary text beside the badge, e.g. a date, status, or URL. */
  meta?: string;
  /** Right-hand section label in the top bar (defaults to "EIPSINSIGHT · LEDGER"). */
  section?: string;
  /** Main heading. */
  title: string;
  /** Body lines (max ~2 render well). */
  rows?: string[];
  /** Footer fact chips, e.g. ["Final", "Core", "3 authors"]. */
  chips?: string[];
}

/** Build the Ledger printed-plate JSX for `new ImageResponse(ogCard(...), { ...OG_SIZE })`. */
export function ogCard({
  badge,
  badgeTone,
  meta,
  section = 'EIPSINSIGHT · LEDGER',
  title,
  rows = [],
  chips = [],
}: OgCardProps): ReactElement {
  const signalColor = badgeTone ?? resolveSemanticTone(badge) ?? BRAND;
  const titleLen = title.length;
  const titleSize = titleLen > 70 ? 44 : titleLen > 48 ? 50 : 56;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        position: 'relative',
        background: PAPER,
        padding: 36,
        fontFamily: 'sans-serif',
      }}
    >
      {/* Registration crop marks (Ledger printed plate) */}
      <div style={{ position: 'absolute', top: 18, left: 18, width: 16, height: 16, borderTop: `2px solid ${BORDER_STRONG}`, borderLeft: `2px solid ${BORDER_STRONG}`, display: 'flex' }} />
      <div style={{ position: 'absolute', top: 18, right: 18, width: 16, height: 16, borderTop: `2px solid ${BORDER_STRONG}`, borderRight: `2px solid ${BORDER_STRONG}`, display: 'flex' }} />
      <div style={{ position: 'absolute', bottom: 18, left: 18, width: 16, height: 16, borderBottom: `2px solid ${BORDER_STRONG}`, borderLeft: `2px solid ${BORDER_STRONG}`, display: 'flex' }} />
      <div style={{ position: 'absolute', bottom: 18, right: 18, width: 16, height: 16, borderBottom: `2px solid ${BORDER_STRONG}`, borderRight: `2px solid ${BORDER_STRONG}`, display: 'flex' }} />

      {/* Main flat ruled surface */}
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: SURFACE,
          border: `1px solid ${BORDER}`,
          borderRadius: 4,
          padding: '40px 48px',
        }}
      >
        {/* Top bar: solid badge + meta + section */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div
                style={{
                  display: 'flex',
                  padding: '6px 14px',
                  borderRadius: 4,
                  background: signalColor,
                  color: '#ffffff',
                  fontFamily: 'monospace',
                  fontSize: 20,
                  fontWeight: 700,
                  letterSpacing: 1.2,
                }}
              >
                {badge}
              </div>
              {meta ? (
                <div
                  style={{
                    display: 'flex',
                    color: INK_MUTED,
                    fontFamily: 'monospace',
                    fontSize: 20,
                    fontWeight: 500,
                  }}
                >
                  {meta}
                </div>
              ) : null}
            </div>
            <div
              style={{
                display: 'flex',
                color: INK_FAINT,
                fontFamily: 'monospace',
                fontSize: 16,
                fontWeight: 600,
                letterSpacing: 2,
              }}
            >
              {section}
            </div>
          </div>

          {/* Signature Ledger double-rule: emerald signal + hairline ink rule */}
          <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
            <div style={{ width: 64, height: 3, background: BRAND, display: 'flex' }} />
            <div style={{ flex: 1, height: 1, background: BORDER_STRONG, display: 'flex' }} />
          </div>
        </div>

        {/* Display title (serif) + body rows */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 8, marginBottom: 8 }}>
          <div
            style={{
              display: 'flex',
              color: INK,
              fontFamily: 'serif',
              fontSize: titleSize,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: -0.8,
            }}
          >
            {title.slice(0, 96)}
          </div>

          {rows.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {rows.slice(0, 2).map((row, i) => (
                <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <div
                    style={{
                      display: 'flex',
                      width: 6,
                      height: 6,
                      borderRadius: 999,
                      background: BRAND,
                      marginTop: 12,
                    }}
                  />
                  <div style={{ display: 'flex', color: INK_MUTED, fontSize: 23, lineHeight: 1.38 }}>
                    {row.slice(0, 120)}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Footer: solid semantic chips + EIPsInsight.com colophon */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: `1px solid ${BORDER}`,
            paddingTop: 22,
          }}
        >
          <div style={{ display: 'flex', gap: 10 }}>
            {chips.slice(0, 4).map((chip) => {
              const semanticBg = resolveSemanticTone(chip);
              return (
                <div
                  key={chip}
                  style={{
                    display: 'flex',
                    padding: '5px 13px',
                    borderRadius: 4,
                    background: semanticBg ?? SURFACE_2,
                    border: `1px solid ${semanticBg ?? BORDER_STRONG}`,
                    color: semanticBg ? '#ffffff' : INK,
                    fontFamily: 'monospace',
                    fontSize: 17,
                    fontWeight: 600,
                  }}
                >
                  {chip}
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 9,
                height: 9,
                borderRadius: 999,
                background: BRAND,
              }}
            />
            <div
              style={{
                display: 'flex',
                color: INK,
                fontFamily: 'serif',
                fontSize: 25,
                fontWeight: 700,
              }}
            >
              EIPsInsight.com
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Centered Ledger fallback for missing/errored data. */
export function ogFallback(text = 'EIPsInsight'): ReactElement {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        background: PAPER,
        color: INK,
        fontFamily: 'serif',
        fontSize: 64,
        fontWeight: 700,
      }}
    >
      <div style={{ width: 64, height: 3, background: BRAND, display: 'flex' }} />
      <div style={{ display: 'flex' }}>{text}</div>
    </div>
  );
}
