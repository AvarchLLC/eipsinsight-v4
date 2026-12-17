import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { buildMetadata } from '@/lib/seo';
import { Web3ProfileClient, type AuthoredProposalItem } from './_client';

export const dynamic = 'force-dynamic';

function isValidGithubHandle(raw: string): boolean {
  return /^[a-zA-Z0-9-]{1,39}$/.test(raw);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ repo: string }>;
}): Promise<Metadata> {
  const { repo: username } = await params;
  if (!isValidGithubHandle(username)) {
    return buildMetadata({ title: 'Profile Not Found', description: 'User not found', path: `/${username}`, noIndex: true });
  }
  return buildMetadata({
    title: `@${username} · Ethereum Profile`,
    description: `Ethereum standards profile, authored EIPs & ERCs, and governance activity for @${username} on EIPsInsight.`,
    path: `/${username}`,
  });
}

export default async function PublicUsernamePage({
  params,
}: {
  params: Promise<{ repo: string }>;
}) {
  const { repo: username } = await params;
  if (!isValidGithubHandle(username)) {
    notFound();
  }

  const [session, dbUser, authoredRows, activityStats, recentActivityRows] = await Promise.all([
    auth.api.getSession({ headers: Object.fromEntries((await headers()).entries()) }).catch(() => null),
    prisma.user.findFirst({
      where: { githubUsername: { equals: username, mode: 'insensitive' } },
      select: {
        id: true,
        name: true,
        githubUsername: true,
        bio: true,
        location: true,
        organization: true,
        website: true,
        twitter: true,
        publicEmail: true,
      },
    }),
    prisma.$queryRawUnsafe<
      Array<{
        eip_number: number;
        title: string | null;
        repo_name: string | null;
        status: string;
        category: string | null;
      }>
    >(
      `SELECT
         e.eip_number,
         e.title,
         r.name AS repo_name,
         COALESCE(s.status, 'Draft') AS status,
         s.category
       FROM eips e
       LEFT JOIN eip_snapshots s ON s.eip_id = e.id
       LEFT JOIN repositories r ON r.id = s.repository_id
       WHERE e.author ILIKE $1 OR e.author ILIKE $2
       ORDER BY e.eip_number DESC
       LIMIT 100`,
      `%(@${username})%`,
      `%${username}%`,
    ).catch(() => []),
    prisma.$queryRawUnsafe<
      Array<{ total: number; reviews: number }>
    >(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE action_type = 'reviewed')::int AS reviews
       FROM contributor_activity
       WHERE LOWER(actor) = LOWER($1)`,
      username,
    ).catch(() => []),
    prisma.$queryRawUnsafe<
      Array<{
        id: string;
        repo_name: string;
        pr_number: number;
        action_type: string;
        occurred_at: string;
      }>
    >(
      `SELECT
         ca.id::text,
         COALESCE(r.name, 'ethereum/EIPs') AS repo_name,
         ca.pr_number,
         ca.action_type,
         ca.occurred_at::text AS occurred_at
       FROM contributor_activity ca
       LEFT JOIN repositories r ON r.id = ca.repository_id
       WHERE LOWER(ca.actor) = LOWER($1)
       ORDER BY ca.occurred_at DESC
       LIMIT 10`,
      username,
    ).catch(() => []),
  ]);

  const totalActions = activityStats[0]?.total ?? 0;
  const reviewsCount = activityStats[0]?.reviews ?? 0;

  if (!dbUser && authoredRows.length === 0 && totalActions === 0) {
    notFound();
  }

  const authoredProposals: AuthoredProposalItem[] = authoredRows.map((row) => {
    const repoLower = (row.repo_name ?? '').toLowerCase();
    const repoType: 'eip' | 'erc' | 'rip' = repoLower.includes('erc')
      ? 'erc'
      : repoLower.includes('rip')
        ? 'rip'
        : 'eip';
    return {
      eipNumber: row.eip_number,
      title: row.title ?? `Proposal #${row.eip_number}`,
      repoType,
      status: row.status,
      category: row.category,
    };
  });

  const eipsAuthored = authoredProposals.filter((p) => p.repoType === 'eip').length;
  const ercsAuthored = authoredProposals.filter((p) => p.repoType === 'erc').length;
  const ripsAuthored = authoredProposals.filter((p) => p.repoType === 'rip').length;
  const finalizedCount = authoredProposals.filter((p) => p.status.toLowerCase() === 'final').length;

  return (
    <Web3ProfileClient
      profile={{
        username: dbUser?.githubUsername ?? username,
        displayName: dbUser?.name ?? username,
        bio: dbUser?.bio ?? null,
        location: dbUser?.location ?? null,
        organization: dbUser?.organization ?? null,
        website: dbUser?.website ?? null,
        twitter: dbUser?.twitter ?? null,
        publicEmail: dbUser?.publicEmail ?? null,
        isClaimed: Boolean(dbUser),
        isOwner: Boolean(session?.user?.id && dbUser?.id && session.user.id === dbUser.id),
        achievements: {
          eipsAuthored,
          ercsAuthored,
          ripsAuthored,
          finalizedCount,
          totalActions,
          reviewsCount,
        },
        authoredProposals,
        recentActions: recentActivityRows.map((r) => ({
          id: r.id,
          repoName: r.repo_name,
          prNumber: r.pr_number,
          actionType: r.action_type,
          occurredAt: r.occurred_at,
        })),
      }}
    />
  );
}
