'use client';

import { useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  Award,
  Building2,
  ExternalLink,
  FileText,
  Github,
  Globe,
  Mail,
  MapPin,
  Pencil,
  ShieldCheck,
  Twitter,
} from 'lucide-react';
import { LedgerBadge } from '@/components/ledger/badge';
import { SectionHead } from '@/components/ledger/section-head';

export interface AuthoredProposalItem {
  eipNumber: number;
  title: string;
  repoType: 'eip' | 'erc' | 'rip';
  status: string;
  category: string | null;
}

export interface RecentActionItem {
  id: string;
  repoName: string;
  prNumber: number;
  actionType: string;
  occurredAt: string;
}

export interface Web3ProfileData {
  username: string;
  displayName: string;
  bio: string | null;
  location: string | null;
  organization: string | null;
  website: string | null;
  twitter: string | null;
  publicEmail: string | null;
  isClaimed: boolean;
  isOwner: boolean;
  achievements: {
    eipsAuthored: number;
    ercsAuthored: number;
    ripsAuthored: number;
    finalizedCount: number;
    totalActions: number;
    reviewsCount: number;
  };
  authoredProposals: AuthoredProposalItem[];
  recentActions: RecentActionItem[];
}

function statusToToken(status: string): 'draft' | 'review' | 'lastcall' | 'final' | 'living' | 'stagnant' | 'withdrawn' {
  const s = status.toLowerCase();
  if (s === 'final') return 'final';
  if (s === 'review') return 'review';
  if (s === 'last call') return 'lastcall';
  if (s === 'living') return 'living';
  if (s === 'stagnant') return 'stagnant';
  if (s === 'withdrawn') return 'withdrawn';
  return 'draft';
}

function repoPath(repoType: 'eip' | 'erc' | 'rip', num: number): string {
  return `/${repoType}/${num}`;
}

function prRepoSlug(repoName: string): string {
  const lower = repoName.toLowerCase();
  if (lower.includes('erc')) return 'ercs';
  if (lower.includes('rip')) return 'rips';
  return 'eips';
}

export function Web3ProfileClient({ profile }: { profile: Web3ProfileData }) {
  const [imgFailed, setImgFailed] = useState(false);
  const avatarUrl = `https://github.com/${encodeURIComponent(profile.username)}.png?size=160`;
  const initials = (profile.displayName || profile.username).slice(0, 2).toUpperCase();

  const achievementCards = [
    {
      label: 'EIPs Authored',
      value: profile.achievements.eipsAuthored,
      token: 'core' as const,
      badge: 'EIP',
    },
    {
      label: 'ERCs Authored',
      value: profile.achievements.ercsAuthored,
      token: 'erc' as const,
      badge: 'ERC',
    },
    {
      label: 'Finalized Standards',
      value: profile.achievements.finalizedCount,
      token: 'final' as const,
      badge: 'Final',
    },
    {
      label: 'PR Reviews',
      value: profile.achievements.reviewsCount,
      token: 'review' as const,
      badge: 'Reviews',
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--paper)]">
      <div className="mx-auto max-w-5xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
        {/* Profile Header Card */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8"
        >
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              {!imgFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={`@${profile.username}`}
                  width={88}
                  height={88}
                  onError={() => setImgFailed(true)}
                  className="h-20 w-20 shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] object-cover sm:h-22 sm:w-22"
                />
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--brand-soft)] font-mono text-xl font-bold text-[var(--brand-strong)]">
                  {initials}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="dec-title text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
                    {profile.displayName}
                  </h1>
                  {profile.isClaimed && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--brand-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--brand-strong)]">
                      <ShieldCheck className="h-3 w-3" />
                      Verified Profile
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[var(--ink-muted)]">
                  <a
                    href={`https://github.com/${encodeURIComponent(profile.username)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[var(--ink)]"
                  >
                    <Github className="h-3.5 w-3.5" />@{profile.username}
                  </a>
                  {profile.organization && (
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5" />
                      {profile.organization}
                    </span>
                  )}
                  {profile.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {profile.location}
                    </span>
                  )}
                </div>

                {profile.bio && (
                  <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">{profile.bio}</p>
                )}

                {/* Social & Contact Links */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {profile.twitter && (
                    <a
                      href={`https://x.com/${encodeURIComponent(profile.twitter)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 font-mono text-xs text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                    >
                      <Twitter className="h-3 w-3" />@{profile.twitter}
                    </a>
                  )}
                  {profile.website && (
                    <a
                      href={profile.website}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 font-mono text-xs text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                    >
                      <Globe className="h-3 w-3" />
                      Website
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  )}
                  {profile.publicEmail && (
                    <a
                      href={`mailto:${profile.publicEmail}`}
                      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 font-mono text-xs text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                    >
                      <Mail className="h-3 w-3" />
                      {profile.publicEmail}
                    </a>
                  )}
                </div>
              </div>
            </div>

            {profile.isOwner && (
              <Link
                href="/profile"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--ink)]"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Profile
              </Link>
            )}
          </div>
        </motion.section>

        {/* Achievements Section */}
        <section className="space-y-4">
          <SectionHead
            eyebrow="01 / ACHIEVEMENTS"
            title="Ethereum Standards Impact"
            action={
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--ink-muted)]">
                <Award className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
                {profile.achievements.totalActions.toLocaleString()} tracked actions
              </span>
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {achievementCards.map((card, idx) => (
              <motion.div
                key={card.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: idx * 0.05 }}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-faint)]">
                    {card.label}
                  </span>
                  <LedgerBadge token={card.token} label={card.badge} />
                </div>
                <div className="mt-2 dec-title text-3xl font-bold text-[var(--ink)] tabular-nums">
                  {card.value}
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Authored EIPs & ERCs */}
        <section className="space-y-4">
          <SectionHead eyebrow="02 / AUTHORED PROPOSALS" title="EIPs & ERCs Authored" />
          {profile.authoredProposals.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--ink-muted)]">
              No authored EIPs, ERCs, or RIPs matched for <span className="font-mono">@{profile.username}</span> yet.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {profile.authoredProposals.map((p) => (
                <Link
                  key={`${p.repoType}-${p.eipNumber}`}
                  href={repoPath(p.repoType, p.eipNumber)}
                  className="group flex items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--ink)]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--brand-strong)]" />
                      <span className="font-mono text-xs font-bold uppercase text-[var(--ink)]">
                        {p.repoType.toUpperCase()}-{p.eipNumber}
                      </span>
                      {p.category && (
                        <span className="font-mono text-[10px] text-[var(--ink-faint)]">· {p.category}</span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-[var(--ink-muted)] group-hover:text-[var(--ink)] line-clamp-2">
                      {p.title}
                    </p>
                  </div>
                  <LedgerBadge token={statusToToken(p.status)} label={p.status} />
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Recent Activity */}
        {profile.recentActions.length > 0 && (
          <section className="space-y-4">
            <SectionHead eyebrow="03 / RECENT ACTIVITY" title="Latest GitHub Actions" />
            <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                    <th className="px-4 py-2.5 text-left eyebrow">Repo</th>
                    <th className="px-4 py-2.5 text-left eyebrow">PR Number</th>
                    <th className="px-4 py-2.5 text-left eyebrow">Action</th>
                    <th className="px-4 py-2.5 text-right eyebrow">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {profile.recentActions.map((act) => (
                    <tr key={act.id} className="hover:bg-[var(--surface-2)]">
                      <td className="px-4 py-2.5 font-mono text-[var(--ink-muted)]">{act.repoName}</td>
                      <td className="px-4 py-2.5 font-mono">
                        <Link
                          href={`/pr/${prRepoSlug(act.repoName)}/${act.prNumber}`}
                          className="font-semibold text-[var(--brand-strong)] hover:underline"
                        >
                          #{act.prNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[var(--ink)]">{act.actionType}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--ink-muted)]">
                        {new Date(act.occurredAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
