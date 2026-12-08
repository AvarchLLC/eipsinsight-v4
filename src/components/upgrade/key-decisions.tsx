import Link from 'next/link';
import { Fragment } from 'react';
import { FlaskConical, Gavel, Star } from 'lucide-react';
import { normalizeUpgradeBucket } from '@/lib/upgrade-stages';
import { StageBadge } from '@/components/upgrade/stage-badge';
import { DecisionTimestamp } from '@/components/upgrade/decision-timestamp';
import { classifyProposalRef, proposalRefHref } from '@/lib/proposal-ref';

export interface KeyDecision {
  original_text: string;
  timestamp?: string;
  type?: 'stage_change' | 'devnet_inclusion' | 'headliner_selected' | 'other';
  eips?: number[];
  stage_change?: { to?: string };
  devnet?: string;
  fork?: string;
  context?: string;
}

/**
 * Render text with EIP-#### references linked to proposal pages.
 *
 * A reference like "EIP-11905" whose number is too large to be a real EIP is a
 * GitHub PR the call summary mislabeled (the EF's ACDbot tldr does this). Rather
 * than link to a nonexistent /eip/11905, we relabel it "PR-11905" and point at the
 * PR — calling it an EIP is what confused readers.
 */
// Matches, in order: a proposal ref (EIP-/ERC-/RIP-/PR-1234), a repo-qualified
// PR ref (EIPs#1234, ERCs#1234, RIPs#1234), or a GitHub @handle.
const LINK_TOKEN =
  /((?:EIP|ERC|RIP|PR)-\d+|(?:EIPs|ERCs|RIPs)#\d+|@[A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/g;

const prRepoPath = (label: string): 'eips' | 'ercs' | 'rips' =>
  label.toLowerCase().startsWith('erc')
    ? 'ercs'
    : label.toLowerCase().startsWith('rip')
      ? 'rips'
      : 'eips';

export function EipLinkedText({ text }: { text: string }) {
  if (!text) return null;
  const parts = text.split(LINK_TOKEN);
  return (
    <>
      {parts.map((part, index) => {
        // Proposal ref: EIP-/ERC-/RIP-/PR-1234
        const refMatch = part.match(/^(EIP|ERC|RIP|PR)-(\d+)$/);
        if (refMatch) {
          const kind = refMatch[1];
          const n = Number(refMatch[2]);
          // The unified proposal page resolves EIP/ERC/RIP by number, so a real
          // EIP/ERC/RIP all point at /eip/<n>. A number too large to be a real
          // proposal is a mislabeled PR.
          const isPr = kind === 'PR' || classifyProposalRef(n) === 'pr';
          const href =
            kind === 'PR' ? `/pr/${prRepoPath('eips')}/${n}` : proposalRefHref(n);
          const label = kind !== 'PR' && classifyProposalRef(n) === 'pr' ? `PR-${n}` : part;
          return (
            <Link
              key={index}
              href={href}
              title={
                kind !== 'PR' && classifyProposalRef(n) === 'pr'
                  ? `Referenced as ${kind}-${n}, but ${n} is a GitHub PR number, not a proposal.`
                  : undefined
              }
              className="font-mono text-xs font-semibold text-primary hover:underline"
            >
              {isPr && kind !== 'PR' ? label : part}
            </Link>
          );
        }
        // Repo-qualified PR ref: EIPs#1234 / ERCs#1234 / RIPs#1234
        const prMatch = part.match(/^(EIPs|ERCs|RIPs)#(\d+)$/);
        if (prMatch) {
          return (
            <Link
              key={index}
              href={`/pr/${prRepoPath(prMatch[1])}/${prMatch[2]}`}
              className="font-mono text-xs font-semibold text-primary hover:underline"
            >
              {part}
            </Link>
          );
        }
        // @handle → the contributor's EIPsInsight profile
        const userMatch = part.match(/^@([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))$/);
        if (userMatch) {
          return (
            <Link
              key={index}
              href={`/user/${encodeURIComponent(userMatch[1])}`}
              className="font-medium text-primary hover:underline"
            >
              {part}
            </Link>
          );
        }
        return <Fragment key={index}>{part}</Fragment>;
      })}
    </>
  );
}

export function DecisionTypeMarker({ decision }: { decision: KeyDecision }) {
  if (decision.type === 'stage_change' && decision.stage_change?.to) {
    return <StageBadge bucket={normalizeUpgradeBucket(decision.stage_change.to)} abbreviated />;
  }
  if (decision.type === 'devnet_inclusion') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-medium text-cyan-700 dark:text-cyan-300">
        <FlaskConical className="h-2.5 w-2.5" />
        {decision.devnet ?? 'devnet'}
      </span>
    );
  }
  if (decision.type === 'headliner_selected') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
        <Star className="h-2.5 w-2.5 fill-current" />
        headliner
      </span>
    );
  }
  return null;
}

export function KeyDecisionsList({
  decisions,
  seekable = false,
}: {
  decisions: KeyDecision[];
  /** When true, timestamps become buttons that seek the on-page call video. */
  seekable?: boolean;
}) {
  if (!decisions || decisions.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card/60">
      <ul className="divide-y divide-border/60">
        {decisions.map((decision, index) => (
          <li key={index} className="flex gap-3 px-4 py-3">
            <Gavel className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-relaxed text-foreground">
                <EipLinkedText text={decision.original_text} />
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <DecisionTypeMarker decision={decision} />
                {decision.context && (
                  <span className="text-xs text-muted-foreground">
                    <EipLinkedText text={decision.context} />
                  </span>
                )}
                {decision.timestamp &&
                  (seekable ? (
                    <DecisionTimestamp timestamp={decision.timestamp} />
                  ) : (
                    <span className="ml-auto font-mono text-[10px] text-muted-foreground/70">
                      {decision.timestamp}
                    </span>
                  ))}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
