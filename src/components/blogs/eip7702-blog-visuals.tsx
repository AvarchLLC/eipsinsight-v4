'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  KeyRound,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Eip7702UsageCharts } from '@/app/research/eip-7702/_client';

/**
 * Pictorial 3-step diagram explaining EIP-7702 for everyday and enterprise readers.
 * Clicking opens the canonical EIP-7702 specification page.
 */
export function Eip7702HowItWorksDiagram() {
  return (
    <div className="not-prose my-6 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <span className="eyebrow flex items-center gap-2">
          <span className="inline-block h-[7px] w-[7px] rounded-[1px] bg-[var(--brand)]" />
          How EIP-7702 Works
        </span>
        <Link
          href="/eip/7702"
          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--brand-strong)] hover:underline"
        >
          Read EIP-7702 spec <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded border border-[var(--border)] bg-[var(--paper)] p-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
              Step 01
            </span>
            <Wallet className="h-4 w-4 text-[var(--brand-strong)]" />
          </div>
          <p className="mt-2 text-sm font-semibold text-[var(--ink)]">Keep your normal wallet</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            Same address, same seed phrase or hardware key. No need to move funds to a new account.
          </p>
        </div>

        <div className="rounded border border-[var(--border)] bg-[var(--paper)] p-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
              Step 02
            </span>
            <KeyRound className="h-4 w-4 text-[var(--brand-strong)]" />
          </div>
          <p className="mt-2 text-sm font-semibold text-[var(--ink)]">Sign one authorization</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            Your wallet points your address to an audited smart-account contract (stored on-chain until you clear it).
          </p>
        </div>

        <div className="rounded border border-[var(--border)] bg-[var(--paper)] p-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
              Step 03
            </span>
            <Layers className="h-4 w-4 text-[var(--brand-strong)]" />
          </div>
          <p className="mt-2 text-sm font-semibold text-[var(--ink)]">Unlock smart features</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            1-click transaction batching, gas paid in stablecoins or by apps, and passkey / session-key controls.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Side-by-side pictorial comparison of the 2025/Oct-2026 risk vs. the late-2026 wallet lockdown.
 */
export function Eip7702SecurityShiftDiagram() {
  return (
    <div className="not-prose my-6 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <span className="eyebrow flex items-center gap-2">
          <span className="inline-block h-[7px] w-[7px] rounded-[1px] bg-[var(--brand)]" />
          Security Shift · Before vs. Now
        </span>
        <Link
          href="/research/eip-7702"
          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--brand-strong)] hover:underline"
        >
          Full forensics report <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded border border-[#b91c1c]/40 bg-[var(--paper)] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#b91c1c]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Before (Mid-2025 to Oct 2026)</span>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--ink-muted)]">
            <li className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#b91c1c]" />
              <span>Blind signatures let phishing sites point wallets at unknown sweeper contracts.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#b91c1c]" />
              <span><code className="font-mono text-[11px]">chain_id = 0</code> allowed one signature to replay across multiple chains.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#b91c1c]" />
              <span>Persists until revoked, so pausing exchange withdrawals alone did not stop drains.</span>
            </li>
          </ul>
        </div>

        <div className="rounded border border-[#15803d]/40 bg-[var(--paper)] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#15803d] dark:text-[#34d399]">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>After Lockdown (Late 2026)</span>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--ink-muted)]">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803d] dark:text-[#34d399]" />
              <span>Major wallets restrict delegations to audited, known smart-account allowlists.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803d] dark:text-[#34d399]" />
              <span>Cross-chain replay (<code className="font-mono text-[11px]">chain_id = 0</code>) and raw signing prompts are blocked.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803d] dark:text-[#34d399]" />
              <span>1-click wallet revocation + <Link href="/eip/8476" className="font-mono text-[var(--brand-strong)] hover:underline">EIP-8476</Link> permanent opt-out drafted.</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5 text-xs">
        <span className="flex items-center gap-2 text-[var(--ink-muted)]">
          <Lock className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
          <strong className="text-[var(--ink)]">Enterprise takeaway:</strong> Compromised MPC keys + 50-nonce batching caused the Oct 29 breach, not a bug in 7702.
        </span>
        <Link
          href="/aa/eip-7702"
          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--brand-strong)] hover:underline"
        >
          Live AA dashboard <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}

/**
 * Interactive chart embed from /research/eip-7702 with direct navigation links.
 */
export function Eip7702EmbeddedCharts() {
  const router = useRouter();
  return (
    <div className="not-prose my-6 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--paper)] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <div>
          <span className="eyebrow flex items-center gap-2">
            <span className="inline-block h-[7px] w-[7px] rounded-[1px] bg-[var(--brand)]" />
            Live Mainnet Charts · Embedded from EIPsInsight Research
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/research/eip-7702"
            className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--brand-strong)] hover:underline"
          >
            Open EIP-7702 Research <ArrowUpRight className="h-3 w-3" />
          </Link>
          <Link
            href="/aa/eip-7702"
            className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] hover:underline"
          >
            Live AA Dashboard <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      <Eip7702UsageCharts onChartClick={() => router.push('/research/eip-7702')} />
    </div>
  );
}
