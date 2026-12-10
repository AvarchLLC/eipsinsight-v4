'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'motion/react';
import { team } from '@/data/resources/team';
import { grants } from '@/data/resources/grants';
import { partners } from '@/data/resources/partners';
import { ThemedLogoGif } from '@/components/themed-logo-gif';
import { SectionHead } from '@/components/ledger/section-head';
import { LedgerBadge } from '@/components/ledger/badge';
import {
  ArrowRight,
  BarChart3,
  Database,
  ExternalLink,
  FileText,
  GitBranch,
  Github,
  Heart,
  Layers,
  Linkedin,
  MessageCircle,
  Search,
  Sparkles,
  Twitter,
  Wrench,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const badgeTokenMap: Record<string, 'final' | 'core' | 'draft'> = {
  significant: 'final',
  medium: 'core',
  small: 'draft',
};

const teamAvatarMap: Record<string, string> = {
  'Pooja Ranjan': '/team/pooja_ranjan.jpg',
  'Yash Kamal Chaturvedi': '/team/yash.jpg',
  'Dhanush Naik': '/team/Dhanush.jpg',
  'Ayush Shetty': '/team/ayush.jpg',
};

const teamContext: Record<string, string> = {
  'Pooja Ranjan': 'Ecosystem strategy',
  'Yash Kamal Chaturvedi': 'Operations & delivery',
  'Dhanush Naik': 'Platform engineering',
  'Ayush Shetty': 'Product systems',
  'Subhrajeet Bhattacharjee': 'Full-stack implementation',
};

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Ingest',
    icon: Database,
    summary: 'Pull live PRs, EIPs/ERCs/RIPs, consensus calls, and mainnet logs.',
    previewLabel: 'ethereum/EIPs · ethereum/ERCs · ethereum/pm · Mainnet',
    previewChip: 'Raw Git + Chain Events',
  },
  {
    step: '02',
    title: 'Normalize',
    icon: GitBranch,
    summary: 'Map status transitions, editor queues, dependencies, and upgrade milestones.',
    previewLabel: 'Draft → Review → Last Call → Final · EIP-2537 · ACDE',
    previewChip: 'Structured Governance Graph',
  },
  {
    step: '03',
    title: 'Surface',
    icon: Layers,
    summary: 'Turn raw governance noise into fast, verifiable intelligence.',
    previewLabel: '/standards · /upgrade · /calls · /bn254 · /analytics',
    previewChip: 'Verifiable Public Ledger',
  },
];

const WHAT_WE_DO = [
  {
    title: 'Search & Discovery',
    icon: Search,
    href: '/search',
    tag: 'Explore',
    description: 'Find proposals, authors, and status changes with structured filters.',
  },
  {
    title: 'Analytics & Telemetry',
    icon: BarChart3,
    href: '/analytics',
    tag: 'Live Data',
    description: 'Track editorial velocity, PR queues, BN254 flows, and upgrade readiness.',
  },
  {
    title: 'Workflow Tooling',
    icon: Wrench,
    href: '/eip-builder',
    tag: 'Build',
    description: 'EIP Builder, dependency graphs, boards, and timelines for contributors.',
  },
  {
    title: 'Context & Recaps',
    icon: FileText,
    href: '/calls',
    tag: 'Calls',
    description: 'All Core Devs summaries, transcripts, and weekly governance recaps.',
  },
];

const HIGHLIGHT_STATS = [
  { label: 'Standards Indexed', value: 'EIP · ERC · RIP' },
  { label: 'Core Coverage', value: 'ACDE & ACDC' },
  { label: 'Chain Telemetry', value: 'Mainnet Live' },
  { label: 'License', value: 'Open Source' },
];

export default function AboutPage() {
  const [activeStep, setActiveStep] = useState(0);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--paper)]">
      <div className="mx-auto w-full max-w-6xl flex-1 space-y-12 px-4 py-10 sm:px-6 lg:px-8">
        {/* Hero */}
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="space-y-6 border-b border-[var(--border)] pb-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">
              <ThemedLogoGif alt="EIPsInsight" width={18} height={18} unoptimized />
              <span className="font-serif text-sm font-semibold text-[var(--ink)]">
                EIPsInsight<span className="text-[var(--brand-strong)]">.com</span>
              </span>
              <LedgerBadge token="final" label="About" />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <LedgerBadge token="core" label="EIP" />
              <LedgerBadge token="erc" label="ERC" />
              <LedgerBadge token="rip" label="RIP" />
              <LedgerBadge token="living" label="ACDE / ACDC" />
            </div>
          </div>

          <div className="max-w-3xl space-y-3">
            <h1 className="dec-title text-balance text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-5xl">
              Ethereum&apos;s standards ledger, built in the open.
            </h1>
            <p className="text-base leading-relaxed text-[var(--ink-muted)] sm:text-lg">
              Built by <span className="font-semibold text-[var(--ink)]">Avarch</span> so editors, client teams, researchers, and newcomers can see what is changing, what is blocked, and why.
            </p>
          </div>

          {/* 4-Card Stat Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {HIGHLIGHT_STATS.map((stat, i) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.08 + i * 0.05 }}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                  {stat.label}
                </div>
                <div className="mt-1 dec-title text-lg font-bold text-[var(--ink)]">{stat.value}</div>
              </motion.div>
            ))}
          </div>
        </motion.section>

        {/* Before vs With EIPsInsight */}
        <section className="grid gap-4 md:grid-cols-2">
          <motion.div
            initial={{ opacity: 0, x: -12 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.35 }}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-5"
          >
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
              Without a Ledger
            </span>
            <h2 className="mt-1.5 dec-title text-lg font-semibold text-[var(--ink)]">
              Fragmented across repos, threads &amp; calls
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
              Answering &ldquo;what changed in Fusaka?&rdquo; or &ldquo;which PRs are waiting on an editor?&rdquo; meant digging through GitHub, Magicians, and YouTube timestamps.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 12 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.35 }}
            className="rounded-xl border border-[var(--brand)] bg-[var(--surface)] p-5"
          >
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--brand-strong)]">
              With EIPsInsight
            </span>
            <h2 className="mt-1.5 dec-title text-lg font-semibold text-[var(--ink)]">
              One structured, verifiable reference
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
              Every proposal, status transition, call decision, and live chain metric linked together — fast to scan, export, and cite.
            </p>
          </motion.div>
        </section>

        {/* Interactive 3-Step Pipeline */}
        <section className="space-y-4">
          <SectionHead eyebrow="01 / ARCHITECTURE" title="How EIPsInsight works" />
          <div className="grid gap-3 md:grid-cols-3">
            {PIPELINE_STEPS.map((item, idx) => {
              const Icon = item.icon;
              const isActive = activeStep === idx;
              return (
                <motion.button
                  key={item.step}
                  type="button"
                  onClick={() => setActiveStep(idx)}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.35, delay: idx * 0.06 }}
                  className={cn(
                    'text-left rounded-xl border p-5 transition-colors cursor-pointer',
                    isActive
                      ? 'border-[var(--ink)] bg-[var(--surface)]'
                      : 'border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--border-strong)]',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[var(--brand-strong)]">
                      {item.step}
                    </span>
                    <Icon className="h-4 w-4 text-[var(--ink-muted)]" />
                  </div>
                  <h3 className="mt-3 dec-title text-lg font-semibold text-[var(--ink)]">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-muted)]">{item.summary}</p>
                </motion.button>
              );
            })}
          </div>
          <motion.div
            key={activeStep}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-xs"
          >
            <span className="text-[var(--ink-muted)]">{PIPELINE_STEPS[activeStep]?.previewLabel}</span>
            <span className="rounded bg-[var(--brand-soft)] px-2 py-0.5 font-semibold text-[var(--brand-strong)]">
              {PIPELINE_STEPS[activeStep]?.previewChip}
            </span>
          </motion.div>
        </section>

        {/* What the platform does */}
        <section className="space-y-5">
          <SectionHead eyebrow="02 / CAPABILITIES" title="Platform pillars" />
          <div className="grid gap-4 sm:grid-cols-2">
            {WHAT_WE_DO.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.35, delay: idx * 0.05 }}
                >
                  <Link
                    href={item.href}
                    className="group flex h-full flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--ink)]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--brand-soft)] text-[var(--brand-strong)]">
                            <Icon className="h-4 w-4" />
                          </div>
                          <h3 className="dec-title text-base font-semibold text-[var(--ink)]">{item.title}</h3>
                        </div>
                        <span className="font-mono text-[11px] text-[var(--ink-faint)] group-hover:text-[var(--ink)]">
                          {item.tag} →
                        </span>
                      </div>
                      <p className="mt-3 text-sm leading-relaxed text-[var(--ink-muted)]">{item.description}</p>
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Team */}
        <section className="space-y-5">
          <SectionHead
            eyebrow="03 / PEOPLE"
            title="The team"
            action={
              <Link href="/team" className="font-mono text-xs text-[var(--brand-strong)] hover:underline">
                Full team page →
              </Link>
            }
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((member, idx) => {
              const focus = teamContext[member.name];
              const avatar = member.avatar ?? teamAvatarMap[member.name];
              const initials = member.name
                .split(' ')
                .map((n) => n[0])
                .join('');

              return (
                <motion.article
                  key={member.name}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.35, delay: idx * 0.04 }}
                  className="flex items-start gap-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--ink)]"
                >
                  {avatar ? (
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
                      <Image src={avatar} alt={member.name} width={48} height={48} className="h-12 w-12 object-cover" />
                    </div>
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--brand-soft)] font-mono text-sm font-bold text-[var(--brand-strong)]">
                      {initials}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <h3 className="dec-title text-base font-semibold text-[var(--ink)] truncate">{member.name}</h3>
                    <p className="text-xs font-medium text-[var(--brand-strong)]">{member.role}</p>
                    {focus && <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{focus}</p>}
                    <div className="mt-2.5 flex items-center gap-1.5">
                      {member.github && (
                        <a
                          href={`https://github.com/${member.github}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`${member.name} on GitHub`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                        >
                          <Github className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {member.twitter && (
                        <a
                          href={`https://x.com/${member.twitter}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`${member.name} on X`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                        >
                          <Twitter className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <a
                        href={member.linkedin ?? 'https://www.linkedin.com/company/avarch'}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`${member.name} on LinkedIn`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                      >
                        <Linkedin className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </section>

        {/* Support & Partners */}
        <section className="space-y-5">
          <SectionHead eyebrow="04 / ECOSYSTEM" title="Grants & partners" />
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="dec-title text-lg font-semibold text-[var(--ink)]">Grants</h3>
                <Link href="/grants" className="font-mono text-xs text-[var(--brand-strong)] hover:underline">
                  All grants →
                </Link>
              </div>
              {grants.map((grant) => (
                <div key={grant.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--ink)]">{grant.title}</span>
                    <LedgerBadge token={badgeTokenMap[grant.badge] ?? 'draft'} label={grant.badge} />
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">{grant.description}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
              <h3 className="dec-title text-lg font-semibold text-[var(--ink)]">Partners</h3>
              {partners.map((partner) => (
                <a
                  key={partner.name}
                  href={partner.website}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-center gap-3.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3.5 transition-colors hover:border-[var(--ink)]"
                >
                  <div className="flex h-10 w-12 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-neutral-900 p-1.5">
                    {partner.logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={partner.logo} alt={partner.name} className="max-h-full w-auto max-w-full object-contain" />
                    ) : (
                      <span className="text-xs font-semibold text-neutral-200">{partner.name.slice(0, 2)}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[var(--ink)] group-hover:text-[var(--brand-strong)]">
                      {partner.name}
                    </div>
                    <p className="text-xs text-[var(--ink-muted)] truncate">{partner.description}</p>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--ink)]" />
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* Get involved */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--brand-strong)]">
              <Sparkles className="h-3.5 w-3.5" /> Open Community Resource
            </div>
            <h2 className="mt-1 dec-title text-2xl font-semibold text-[var(--ink)]">Get involved</h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Questions or partnerships:{' '}
              <a href="mailto:dev@avarch.org" className="font-medium text-[var(--brand-strong)] hover:underline">
                dev@avarch.org
              </a>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="https://github.com/AvarchLLC/eipsinsight-v4"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--ink)]"
            >
              <Github className="h-3.5 w-3.5" /> GitHub
            </a>
            <a
              href="https://discord.com/invite/tUXgfV822C"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--ink)]"
            >
              <MessageCircle className="h-3.5 w-3.5" /> Discord
            </a>
            <Link
              href="/donate"
              className="inline-flex h-9 items-center gap-2 rounded-md bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-ink)] hover:opacity-90"
            >
              <Heart className="h-3.5 w-3.5" /> Support EIPsInsight
            </Link>
            <Link
              href="/privacy-policy"
              className="inline-flex h-9 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              Privacy <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
