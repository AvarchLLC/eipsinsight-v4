import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { buildMetadata } from '@/lib/seo';
import { PageHead } from '@/components/ledger/page-head';
import { ShareButtons } from '@/components/share-buttons';
import { AcdScopeView } from '@/components/upgrade/acd-scope-view';
import { ACD_SCOPE_LAST_VERIFIED } from '@/data/acd-scope';

export const metadata: Metadata = buildMetadata({
  title: 'ACD-Confirmed Fork Scope',
  description:
    'What is actually going into Glamsterdam, Hegota, and Izar based on recent All Core Devs decisions and consensus-specs.',
  path: '/upgrade/acd-scope',
  keywords: ['Ethereum ACD', 'Hegota', 'Izar', 'Glamsterdam', 'EIP scope'],
});

export default function AcdScopePage() {
  return (
    <div data-ledger className="min-h-screen bg-[var(--paper)] text-[var(--ink)] pb-16">
      <PageHead
        eyebrow="ACD CONFIRMED SCOPE"
        title={
          <>
            Confirmed fork <span className="accent">inclusion</span>
          </>
        }
        lead="Items confirmed for inclusion from recent All Core Devs calls and consensus-specs. Unconfirmed Meta EIP candidates are kept separate."
      >
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[var(--ink-muted)]">
            <Link
              href="/upgrade"
              className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All upgrades
            </Link>
            <span>·</span>
            <span>Last verified: {ACD_SCOPE_LAST_VERIFIED}</span>
          </div>
          <ShareButtons
            text="Confirmed Ethereum fork scope from recent All Core Devs decisions (Glamsterdam, Hegota, Izar) on EIPsInsight"
            hashtags={['Ethereum', 'ACD', 'EIPs']}
            className="shrink-0"
          />
        </div>
      </PageHead>

      <div className="wrap py-8">
        <AcdScopeView />
      </div>
    </div>
  );
}
