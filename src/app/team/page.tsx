'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  GitPullRequest,
  Github,
  Heart,
  Layers,
  MessageCircle,
  Sparkles,
  Users,
  Workflow,
} from 'lucide-react';
import { team } from '@/data/resources/team';
import { TeamCard } from './team-card';
import { SectionHead } from '@/components/ledger/section-head';
import { LedgerBadge } from '@/components/ledger/badge';

const GITHUB_REPO_URL = 'https://github.com/AvarchLLC/eipsinsight-v4';

const ROLE_CONTRIBUTIONS: Record<string, string> = {
  Founder: 'Shapes product direction and ecosystem strategy across protocol and governance intelligence.',
  'Operations Lead': 'Coordinates delivery, contributor workflows, and reliable updates across the platform.',
  'Full Stack Engineer': 'Builds core product systems spanning proposal indexing, UI experiences, and APIs.',
  'Full Stack Intern': 'Supports full-stack delivery across frontend interfaces, backend services, and improvements.',
  'Product Engineer': 'Designs user-facing features that make proposal history easier to navigate and understand.',
};

const FOCUS_PILLARS = [
  {
    icon: Layers,
    eyebrow: 'Standards Index',
    title: 'EIPs, ERCs & RIPs',
    body: 'Real-time status transitions, editorial queues, and dependency graphs across every Ethereum repository.',
  },
  {
    icon: Workflow,
    eyebrow: 'Core Coordination',
    title: 'Calls & Upgrades',
    body: 'Structured ACDE/ACDC transcripts, consensus decisions, and hard-fork inclusion tracking.',
  },
  {
    icon: GitPullRequest,
    eyebrow: 'Chain Telemetry',
    title: 'Live Network Signals',
    body: 'Mainnet AA, blobs, MEV, and BN254 exposure metrics anchored directly to Ethereum blocks.',
  },
];

type TeamGlanceMetrics = {
  proposalsTracked: number;
  governancePrsOpen: number;
  upgradesMonitored: number;
  activeContributors180d: number;
};

export default function TeamPage() {
  const [metrics, setMetrics] = useState<TeamGlanceMetrics>({
    proposalsTracked: 1100,
    governancePrsOpen: 180,
    upgradesMonitored: 14,
    activeContributors180d: 95,
  });

  useEffect(() => {
    let active = true;
    fetch('/api/team/metrics')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json && typeof json.proposalsTracked === 'number') {
          setMetrics(json);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const statItems = [
    { label: 'Proposals Tracked', value: metrics.proposalsTracked.toLocaleString() },
    { label: 'Open Governance PRs', value: metrics.governancePrsOpen.toLocaleString() },
    { label: 'Upgrades Monitored', value: metrics.upgradesMonitored.toLocaleString() },
    { label: '180d Contributors', value: metrics.activeContributors180d.toLocaleString() },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--paper)]">
      <div className="mx-auto w-full max-w-6xl flex-1 space-y-12 px-4 py-10 sm:px-6 lg:px-8">
        {/* Editorial Masthead */}
        <motion.header
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="space-y-6 border-b border-[var(--border)] pb-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1">
              <LedgerBadge token="final" label="Avarch" />
              <span className="font-mono text-xs text-[var(--ink-muted)]">Core Team</span>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/about"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] hover:border-[var(--ink)] transition-colors"
              >
                About EIPsInsight
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--brand-ink)] hover:opacity-90 transition-opacity"
              >
                <Github className="h-3.5 w-3.5" />
                Contribute
              </a>
            </div>
          </div>

          <div className="max-w-3xl space-y-2.5">
            <h1 className="dec-title text-balance text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-5xl">
              The builders behind EIPsInsight.
            </h1>
            <p className="text-base leading-relaxed text-[var(--ink-muted)] sm:text-lg">
              A focused engineering and research team making Ethereum&apos;s standards and governance legible in real time.
            </p>
          </div>

          {/* 4-Card Live Metrics Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {statItems.map((item, idx) => (
              <motion.div
                key={item.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.08 + idx * 0.04 }}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                  {item.label}
                </div>
                <div className="mt-1 dec-title text-2xl font-bold text-[var(--ink)] tabular-nums">
                  {item.value}
                </div>
              </motion.div>
            ))}
          </div>
        </motion.header>

        {/* Team Roster */}
        <section className="space-y-5">
          <SectionHead
            eyebrow="01 / ROSTER"
            title="Core contributors"
            action={
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--ink-muted)]">
                <Users className="h-3.5 w-3.5" />
                {team.length} builders
              </span>
            }
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((member, idx) => (
              <TeamCard
                key={member.name}
                index={idx}
                name={member.name}
                role={member.role}
                contribution={ROLE_CONTRIBUTIONS[member.role] ?? 'Core contributor to EIPsInsight.'}
                avatar={member.avatar}
                github={member.github}
                twitter={member.twitter}
                linkedin={member.linkedin}
              />
            ))}
          </div>
        </section>

        {/* What We Focus On */}
        <section className="space-y-5">
          <SectionHead eyebrow="02 / FOCUS" title="What we ship" />
          <div className="grid gap-4 md:grid-cols-3">
            {FOCUS_PILLARS.map((pillar, idx) => {
              const Icon = pillar.icon;
              return (
                <motion.div
                  key={pillar.title}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.3, delay: idx * 0.06 }}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--brand-strong)]">
                      {pillar.eyebrow}
                    </span>
                    <Icon className="h-4 w-4 text-[var(--ink-muted)]" />
                  </div>
                  <h3 className="mt-3 dec-title text-lg font-semibold text-[var(--ink)]">{pillar.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-muted)]">{pillar.body}</p>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Open Source CTA */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--brand-strong)]">
              <Sparkles className="h-3.5 w-3.5" /> Built in Public
            </div>
            <h2 className="mt-1 dec-title text-2xl font-semibold text-[var(--ink)]">Build with us</h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Explore open issues, join community discussions, or support public-goods infrastructure.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={GITHUB_REPO_URL}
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
              <Heart className="h-3.5 w-3.5" /> Donate
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
