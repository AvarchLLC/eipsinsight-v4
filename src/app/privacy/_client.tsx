'use client';

import Link from 'next/link';
import { motion } from 'motion/react';
import { ShieldCheck, ArrowUpRight, EyeOff, Layers, Coins, Activity } from 'lucide-react';
import { LedgerBadge } from '@/components/ledger/badge';

const PREVIEW = [
  {
    icon: EyeOff,
    tag: 'EIP-8184',
    title: 'Mempool Privacy',
    body: 'Measure order-flow exposure before inclusion and what encrypted mempools remove.',
  },
  {
    icon: Coins,
    tag: 'EIP-5564 · 6538 · 8182',
    title: 'Transfer Privacy',
    body: 'Track stealth-address and shielded-pool adoption directly from mainnet events.',
  },
  {
    icon: Layers,
    tag: 'Open Method',
    title: 'Verifiable by Anyone',
    body: 'Every figure rebuilds from public Ethereum chain data with reproducible queries.',
  },
];

export function PrivacyAnalyticsClient() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--paper)]">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="inline-flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5"
        >
          <LedgerBadge token="review" label="Coming Soon" />
          <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--ink-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
            On-Chain Privacy Telemetry
          </span>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05 }}
          className="dec-title mt-5 text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-5xl"
        >
          Privacy Analytics
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--ink-muted)] sm:text-base"
        >
          Public, verifiable measurement of Ethereum mempool exposure and private-transfer adoption.
        </motion.p>

        <div className="mt-10 grid w-full gap-4 sm:grid-cols-3">
          {PREVIEW.map((p, idx) => (
            <motion.div
              key={p.title}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.15 + idx * 0.07 }}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 text-left transition-colors hover:border-[var(--ink)]"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--brand-soft)] text-[var(--brand-strong)]">
                  <p.icon className="h-4 w-4" />
                </div>
                <span className="font-mono text-[10px] text-[var(--ink-faint)]">{p.tag}</span>
              </div>
              <p className="mt-4 dec-title text-base font-semibold text-[var(--ink)]">{p.title}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">{p.body}</p>
            </motion.div>
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.36 }}
          className="mt-10 flex flex-wrap items-center justify-center gap-3"
        >
          <Link
            href="/bn254"
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-[var(--brand-ink)] hover:opacity-90 transition-opacity"
          >
            <Activity className="h-3.5 w-3.5" />
            BN254 Live Tracker
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/lucid"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-2)] transition-colors"
          >
            Live Mempool Console
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </motion.div>
      </main>
    </div>
  );
}
