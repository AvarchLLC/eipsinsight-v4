import { optionalAuthProcedure, requireTier } from '../types'

import { prisma } from '@/lib/prisma'
import {
  CANONICAL_EIP_EDITORS,
  CANONICAL_EIP_EDITOR_LOWER,
  CANONICAL_EIP_REVIEWERS,
  CANONICAL_EIP_REVIEWER_LOWER,
  OFFICIAL_EDITORS_BY_CATEGORY,
  canonicalizeActor,
  actorCanonicalSql,
} from '@/data/eip-contributor-roles'
import * as z from 'zod'
import { revalidateTag, unstable_cache } from 'next/cache'

export const repoFilterSchema = z.object({
  repo: z.enum(['eips', 'ercs', 'rips']).optional(),
});

export const GITHUB_REPO_BY_FILTER: Record<'eips' | 'ercs' | 'rips', string> = {
  eips: 'ethereum/EIPs',
  ercs: 'ethereum/ERCs',
  rips: 'ethereum/RIPs',
};

export const OPEN_PR_RECONCILE_TTL_MS = 6 * 60 * 60 * 1000;
export const OPEN_PR_RECONCILE_LOCK_MS = 2 * 60 * 1000;
export const PR_ANALYTICS_REVALIDATE_TAGS = [
  'analytics-prs-monthly',
  'analytics-prs-open-state',
  'analytics-prs-month-hero',
  'analytics-prs-governance',
] as const;

export async function fetchGitHubOpenPRNumbers(repoFilter: 'eips' | 'ercs' | 'rips'): Promise<Set<number>> {
  const token = process.env.GITHUB_TOKEN?.trim() ?? '';
  const headers: HeadersInit = {
    Accept: 'application/vnd.github.v3+json',
    'User-Agent': 'EIPsInsight-Reconciler',
    ...(token ? { Authorization: `token ${token}` } : {}),
  };
  const repo = GITHUB_REPO_BY_FILTER[repoFilter];
  const prNumbers = new Set<number>();

  for (let page = 1; page <= 20; page++) {
    const url = `https://api.github.com/repos/${repo}/pulls?state=open&per_page=100&page=${page}`;
    const res = await fetch(url, { headers, cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`GitHub pulls fetch failed for ${repo}: ${res.status}`);
    }

    const rows = (await res.json()) as Array<{ number: number }>;
    if (!Array.isArray(rows) || rows.length === 0) break;

    for (const row of rows) {
      if (typeof row?.number === 'number') prNumbers.add(row.number);
    }

    if (rows.length < 100) break;
  }

  return prNumbers;
}

export async function reconcileOpenPRStateForRepo(repoFilter: 'eips' | 'ercs' | 'rips'): Promise<number> {
  const repoName = GITHUB_REPO_BY_FILTER[repoFilter];
  const repository = await prisma.repositories.findUnique({
    where: { name: repoName },
    select: { id: true },
  });
  if (!repository) return 0;

  const githubOpen = await fetchGitHubOpenPRNumbers(repoFilter);
  const dbOpenRows = await prisma.$queryRawUnsafe<Array<{ pr_number: number }>>(
    `
      SELECT pr.pr_number
      FROM pull_requests pr
      WHERE pr.repository_id = $1
        AND pr.created_at <= NOW()
        AND pr.merged_at IS NULL
        AND pr.closed_at IS NULL
    `,
    repository.id
  );

  const orphanPrs = dbOpenRows
    .map((row) => row.pr_number)
    .filter((prNumber) => !githubOpen.has(prNumber));

  if (orphanPrs.length === 0) return 0;

  const now = new Date();
  await prisma.pull_requests.updateMany({
    where: {
      repository_id: repository.id,
      pr_number: { in: orphanPrs },
      merged_at: null,
      closed_at: null,
    },
    data: {
      state: 'closed',
      closed_at: now,
      updated_at: now,
    },
  });

  await prisma.$executeRawUnsafe(
    `
      INSERT INTO pr_governance_state (pr_number, repository_id, current_state, waiting_since, last_actor, last_event_type, updated_at)
      SELECT pr_number, $1::int, 'CLOSED', NULL, 'system', 'reconciled_orphan_pr', NOW()
      FROM UNNEST($2::int[]) AS pr_number
      ON CONFLICT (repository_id, pr_number)
      DO UPDATE SET
        current_state = 'CLOSED',
        waiting_since = NULL,
        last_actor = 'system',
        last_event_type = 'reconciled_orphan_pr',
        updated_at = NOW()
    `,
    repository.id,
    orphanPrs
  );

  return orphanPrs.length;
}

export async function maybeReconcileOpenPRs(repo: string | null): Promise<void> {
  if (!repo || !(repo in GITHUB_REPO_BY_FILTER)) return;
  const repoFilter = repo as 'eips' | 'ercs' | 'rips';
  const key = `pr_open_reconcile_${repoFilter}`;
  const now = new Date();

  const existing = await prisma.scheduler_state.findUnique({
    where: { key },
    select: { value: true, updated_at: true },
  });

  if (existing?.updated_at) {
    const ageMs = now.getTime() - new Date(existing.updated_at).getTime();
    if (ageMs < OPEN_PR_RECONCILE_TTL_MS) return;
    if (existing.value === 'running' && ageMs < OPEN_PR_RECONCILE_LOCK_MS) return;
  }

  await prisma.scheduler_state.upsert({
    where: { key },
    update: { value: 'running', updated_at: now },
    create: { key, value: 'running', updated_at: now },
  });

  try {
    const closedCount = await reconcileOpenPRStateForRepo(repoFilter);
    await prisma.scheduler_state.upsert({
      where: { key },
      update: { value: `ok:${closedCount}`, updated_at: new Date() },
      create: { key, value: `ok:${closedCount}`, updated_at: new Date() },
    });

    if (closedCount > 0) {
      for (const tag of PR_ANALYTICS_REVALIDATE_TAGS) {
        revalidateTag(tag, 'max');
      }
    }
  } catch (error) {
    console.warn(`PR open-state reconciliation failed for ${repoFilter}`, error);
    await prisma.scheduler_state.upsert({
      where: { key },
      update: { value: 'error', updated_at: new Date() },
      create: { key, value: 'error', updated_at: new Date() },
    });
  }
}

// Cached helpers for heavy analytics queries

export const getEIPHeroKPIsCached = unstable_cache(
  async (repo: string | null, periodStart: string) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      active: bigint;
      new_drafts: bigint;
      finalized: bigint;
      stagnant: bigint;
    }>>(
      `
      WITH period_start AS (
        SELECT $2::date as start_date
      )
      SELECT
        COUNT(*) FILTER (WHERE s.status IN ('Draft', 'Review', 'Last Call'))::bigint as active,
        COUNT(*) FILTER (WHERE s.status = 'Draft' AND e.created_at >= (SELECT start_date FROM period_start))::bigint as new_drafts,
        COUNT(DISTINCT CASE WHEN se.to_status = 'Final' AND se.changed_at >= (SELECT start_date FROM period_start) THEN se.eip_id END)::bigint as finalized,
        COUNT(*) FILTER (WHERE s.status = 'Stagnant')::bigint as stagnant
      FROM eip_snapshots s
      JOIN eips e ON s.eip_id = e.id
      LEFT JOIN repositories r ON s.repository_id = r.id
      LEFT JOIN eip_status_events se ON se.eip_id = s.eip_id AND se.to_status = 'Final'
      WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
    `,
      repo,
      periodStart
    );

    const row = results[0] || {
      active: BigInt(0),
      new_drafts: BigInt(0),
      finalized: BigInt(0),
      stagnant: BigInt(0),
    };

    return {
      active: Number(row.active),
      newDrafts: Number(row.new_drafts),
      finalized: Number(row.finalized),
      stagnant: Number(row.stagnant),
    };
  },
  ['analytics-getEIPHeroKPIs'],
  { tags: ['analytics-eips-hero'], revalidate: 300 }
);

export const getPRMonthlyActivityCached = unstable_cache(
  async (repo: string | null, from: string | null, to: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      month: string;
      created: bigint;
      merged: bigint;
      closed: bigint;
      open_at_month_end: bigint;
    }>>(`
      WITH pr_base AS (
        SELECT 
          pr.pr_number,
          pr.repository_id,
          r.name as repo,
          pr.created_at,
          pr.merged_at,
          pr.closed_at,
          pr.state
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        WHERE pr.created_at >= '2015-01-01'
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
      ),
      -- Generate all months from first PR to current month
      month_series AS (
        SELECT 
          TO_CHAR(month_start, 'YYYY-MM') as month,
          month_start as month_date
        FROM generate_series(
          (SELECT DATE_TRUNC('month', MIN(created_at)) FROM pr_base WHERE ($2::text IS NULL OR TO_CHAR(created_at, 'YYYY-MM') >= $2)),
          CASE 
            WHEN $3::text IS NOT NULL THEN TO_DATE($3 || '-01', 'YYYY-MM-DD')
            ELSE DATE_TRUNC('month', CURRENT_DATE)
          END,
          '1 month'::interval
        ) AS month_start
      ),
      -- PRs created per month
      monthly_created AS (
        SELECT 
          TO_CHAR(created_at, 'YYYY-MM') as month,
          COUNT(*)::bigint as created
        FROM pr_base
        WHERE ($2::text IS NULL OR TO_CHAR(created_at, 'YYYY-MM') >= $2)
          AND ($3::text IS NULL OR TO_CHAR(created_at, 'YYYY-MM') <= $3)
        GROUP BY TO_CHAR(created_at, 'YYYY-MM')
      ),
      -- PRs merged per month
      monthly_merged AS (
        SELECT 
          TO_CHAR(merged_at, 'YYYY-MM') as month,
          COUNT(*)::bigint as merged
        FROM pr_base
        WHERE merged_at IS NOT NULL
          AND ($2::text IS NULL OR TO_CHAR(merged_at, 'YYYY-MM') >= $2)
          AND ($3::text IS NULL OR TO_CHAR(merged_at, 'YYYY-MM') <= $3)
        GROUP BY TO_CHAR(merged_at, 'YYYY-MM')
      ),
      -- PRs closed (not merged) per month
      monthly_closed AS (
        SELECT 
          TO_CHAR(closed_at, 'YYYY-MM') as month,
          COUNT(*)::bigint as closed
        FROM pr_base
        WHERE closed_at IS NOT NULL 
          AND merged_at IS NULL
          AND ($2::text IS NULL OR TO_CHAR(closed_at, 'YYYY-MM') >= $2)
          AND ($3::text IS NULL OR TO_CHAR(closed_at, 'YYYY-MM') <= $3)
        GROUP BY TO_CHAR(closed_at, 'YYYY-MM')
      ),
      -- PRs open at end of each month (FIXED LOGIC)
      monthly_open_counts AS (
        SELECT 
          ms.month,
          COUNT(pb.pr_number)::bigint as open_at_month_end
        FROM month_series ms
        LEFT JOIN pr_base pb ON 
          -- PR was created before or during this month
          pb.created_at <= (ms.month_date + INTERVAL '1 month' - INTERVAL '1 day')
          -- AND PR was NOT merged before end of month (or never merged)
          AND (pb.merged_at IS NULL OR pb.merged_at > (ms.month_date + INTERVAL '1 month' - INTERVAL '1 day'))
          -- AND PR was NOT closed before end of month (or never closed)
          AND (pb.closed_at IS NULL OR pb.closed_at > (ms.month_date + INTERVAL '1 month' - INTERVAL '1 day'))
        GROUP BY ms.month, ms.month_date
      ),
      -- Current month open count (SPECIAL CASE)
      current_month_open AS (
        SELECT 
          TO_CHAR(CURRENT_DATE, 'YYYY-MM') as month,
          COUNT(*)::bigint as open_now
        FROM pr_base
        WHERE created_at <= NOW()
          AND merged_at IS NULL
          AND closed_at IS NULL
      )
      SELECT 
        ms.month,
        COALESCE(mc.created, 0::bigint) as created,
        COALESCE(mm.merged, 0::bigint) as merged,
        COALESCE(mcl.closed, 0::bigint) as closed,
        -- Use current open count for current month, historical open_at_month_end for past months
        CASE 
          WHEN ms.month = TO_CHAR(CURRENT_DATE, 'YYYY-MM') THEN COALESCE(cmo.open_now, 0::bigint)
          ELSE COALESCE(moc.open_at_month_end, 0::bigint)
        END as open_at_month_end
      FROM month_series ms
      LEFT JOIN monthly_created mc ON ms.month = mc.month
      LEFT JOIN monthly_merged mm ON ms.month = mm.month
      LEFT JOIN monthly_closed mcl ON ms.month = mcl.month
      LEFT JOIN monthly_open_counts moc ON ms.month = moc.month
      LEFT JOIN current_month_open cmo ON ms.month = cmo.month
      WHERE ($2::text IS NULL OR ms.month >= $2)
        AND ($3::text IS NULL OR ms.month <= $3)
      ORDER BY ms.month ASC
    `, repo ?? null, from ?? null, to ?? null);

    return results.map(r => ({
      month: r.month,
      created: Number(r.created),
      merged: Number(r.merged),
      closed: Number(r.closed),
      openAtMonthEnd: Number(r.open_at_month_end),
    }));
  },
  ['analytics-getPRMonthlyActivity'],
  { tags: ['analytics-prs-monthly'], revalidate: 600 }
);

export const getPROpenStateCached = unstable_cache(
  async (repo: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      total_open: bigint;
      median_age: number | null;
      pr_number: number | null;
      title: string | null;
      author: string | null;
      age_days: number | null;
      repo_name: string | null;
    }>>(`
      WITH open_prs AS (
        SELECT
          pr.pr_number,
          pr.title,
          pr.author,
          pr.created_at,
          EXTRACT(DAY FROM (NOW() - pr.created_at))::int AS age_days,
          r.name AS repo_name
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        WHERE pr.created_at <= NOW()
          AND pr.merged_at IS NULL
          AND pr.closed_at IS NULL
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
      ),
      stats AS (
        SELECT
          COUNT(*)::bigint AS total_open,
          PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY age_days)::numeric AS median_age
        FROM open_prs
      ),
      oldest AS (
        SELECT
          pr_number,
          title,
          author,
          age_days,
          repo_name
        FROM open_prs
        ORDER BY created_at ASC
        LIMIT 1
      )
      SELECT
        s.total_open,
        s.median_age,
        o.pr_number,
        o.title,
        o.author,
        o.age_days,
        o.repo_name
      FROM stats s
      LEFT JOIN oldest o ON TRUE
    `, repo);

    const row = results[0];
    return {
      totalOpen: Number(row?.total_open ?? 0),
      medianAge: Math.round(Number(row?.median_age ?? 0)),
      oldestPR: row?.pr_number
        ? {
            pr_number: row.pr_number,
            title: row.title ?? "",
            author: row.author ?? "",
            age_days: Number(row.age_days ?? 0),
            repo: row.repo_name ?? "",
          }
        : null,
    };
  },
  ['analytics-getPROpenState'],
  { tags: ['analytics-prs-open-state'], revalidate: 120 }
);

export const getPRMonthHeroKPIsCached = unstable_cache(
  async (repo: string | null, monthStr: string) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      open_prs: bigint;
      new_prs: bigint;
      merged_prs: bigint;
      closed_unmerged: bigint;
    }>>(`
      WITH pr_base AS (
        SELECT pr.pr_number, pr.repository_id, pr.created_at, pr.merged_at, pr.closed_at, pr.state
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        WHERE pr.created_at >= '2015-01-01'
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
      ),
      month_bounds AS (
        SELECT
          ($2::text || '-01')::date AS month_start,
          (($2::text || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::timestamp AS month_end
      ),
      open_at_month_end AS (
        SELECT COUNT(*)::bigint AS cnt FROM pr_base pb
        CROSS JOIN month_bounds m
        WHERE pb.created_at <= m.month_end
          AND (pb.merged_at IS NULL OR pb.merged_at > m.month_end)
          AND (pb.closed_at IS NULL OR pb.closed_at > m.month_end)
      ),
      new_in_month AS (
        SELECT COUNT(*)::bigint AS cnt FROM pr_base pb
        CROSS JOIN month_bounds m
        WHERE pb.created_at >= m.month_start AND pb.created_at <= m.month_end
      ),
      merged_in_month AS (
        SELECT COUNT(*)::bigint AS cnt FROM pr_base pb
        CROSS JOIN month_bounds m
        WHERE pb.merged_at IS NOT NULL AND pb.merged_at >= m.month_start AND pb.merged_at <= m.month_end
      ),
      closed_unmerged_in_month AS (
        SELECT COUNT(*)::bigint AS cnt FROM pr_base pb
        CROSS JOIN month_bounds m
        WHERE pb.closed_at IS NOT NULL AND pb.merged_at IS NULL
          AND pb.closed_at >= m.month_start AND pb.closed_at <= m.month_end
      )
      SELECT
        (SELECT cnt FROM open_at_month_end) AS open_prs,
        (SELECT cnt FROM new_in_month) AS new_prs,
        (SELECT cnt FROM merged_in_month) AS merged_prs,
        (SELECT cnt FROM closed_unmerged_in_month) AS closed_unmerged
    `, repo, monthStr);

    const r = results[0];
    const openPRs = Number(r?.open_prs ?? 0);
    const newPRs = Number(r?.new_prs ?? 0);
    const mergedPRs = Number(r?.merged_prs ?? 0);
    const closedUnmerged = Number(r?.closed_unmerged ?? 0);
    const netDelta = newPRs - mergedPRs - closedUnmerged;

    return {
      month: monthStr,
      openPRs,
      newPRs,
      mergedPRs,
      closedUnmerged,
      netDelta,
    };
  },
  ['analytics-getPRMonthHeroKPIs'],
  { tags: ['analytics-prs-month-hero'], revalidate: 120 }
);

export function isConnectionSaturationError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    message.includes("max_client_conn") ||
    message.includes("no more connections allowed") ||
    message.includes("P2037") ||
    message.includes("08P01")
  );
}

export const getContributorKPIsCached = unstable_cache(
  async () => {
    const results = await prisma.$queryRaw<Array<{
      total_contributors: bigint;
      active_30d: bigint;
      total_activities: bigint;
      last_24h: bigint;
    }>>`
      SELECT
        (SELECT COUNT(DISTINCT actor) FROM contributor_activity)::bigint AS total_contributors,
        (SELECT COUNT(DISTINCT actor) FROM contributor_activity WHERE occurred_at >= NOW() - INTERVAL '30 days')::bigint AS active_30d,
        (SELECT COUNT(*)::bigint FROM contributor_activity) AS total_activities,
        (SELECT COUNT(*)::bigint FROM contributor_activity WHERE occurred_at >= NOW() - INTERVAL '24 hours') AS last_24h
    `;
    const r = results[0];
    return {
      totalContributors: Number(r?.total_contributors ?? 0),
      activeContributors30d: Number(r?.active_30d ?? 0),
      totalActivities: Number(r?.total_activities ?? 0),
      last24hCount: Number(r?.last_24h ?? 0),
    };
  },
  ['analytics-getContributorKPIs'],
  { tags: ['analytics-contributors-kpis'], revalidate: 300 }
);

export const getLifecycleDataCached = unstable_cache(
  async (repo: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      stage: string;
      count: bigint;
      color: string;
      opacity: string;
    }>>(
      `
      SELECT 
        s.status as stage, 
        COUNT(*) as count,
        CASE 
          WHEN s.status IN ('Draft', 'Review', 'Last Call') THEN 'cyan'
          WHEN s.status = 'Final' THEN 'emerald'
          WHEN s.status = 'Stagnant' THEN 'slate'
          WHEN s.status = 'Withdrawn' THEN 'red'
          ELSE 'blue' 
        END as color,
        CASE 
          WHEN s.status IN ('Withdrawn', 'Stagnant') THEN 'dim'
          ELSE 'bright'
        END as opacity
      FROM eip_snapshots s
      LEFT JOIN repositories r ON s.repository_id = r.id
      WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
      GROUP BY s.status
      ORDER BY count DESC
    `,
      repo
    );

    return results.map(r => ({
      stage: r.stage,
      count: Number(r.count),
      color: r.color,
      opacity: r.opacity
    }));
  },
  ['analytics-getLifecycleData'],
  { tags: ['analytics-eips-lifecycle'], revalidate: 600 }
);

export const getStandardsCompositionCached = unstable_cache(
  async (repo: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      type: string;
      category: string | null;
      repository: string | null;
      count: bigint;
      percentage: number;
      color: string;
    }>>(
      `
      WITH filtered AS (
        SELECT s.type, s.category, r.name AS repository
        FROM eip_snapshots s
        LEFT JOIN repositories r ON s.repository_id = r.id
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
      ),
      total AS (SELECT COUNT(*)::float AS n FROM filtered)
      SELECT
        type,
        COALESCE(category, 'Core') as category,
        repository,
        COUNT(*)::bigint as count,
        ROUND((COUNT(*) * 100.0 / (SELECT n FROM total))::numeric, 1) as percentage,
        CASE 
          WHEN type = 'Standards Track' AND category = 'Core' AND (repository IS NULL OR repository NOT LIKE '%RIPs%') THEN 'emerald'
          WHEN type = 'Standards Track' AND category = 'ERC' THEN 'blue'
          WHEN type = 'Meta' THEN 'violet'
          WHEN repository LIKE '%RIPs%' THEN 'slate'
          ELSE 'slate'
        END as color
      FROM filtered
      GROUP BY type, category, repository
      ORDER BY count DESC
    `,
      repo
    );

    return results.map(r => ({
      type: r.type,
      category: r.category || 'Core',
      repository: r.repository ?? undefined,
      count: Number(r.count),
      percentage: Number(r.percentage),
      color: r.color
    }));
  },
  ['analytics-getStandardsComposition'],
  { tags: ['analytics-eips-composition'], revalidate: 600 }
);

export const getEIPStatusTransitionsCached = unstable_cache(
  async (repo: string | null, from: string | null, to: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      from_status: string;
      to_status: string;
      count: bigint;
    }>>(
      `
      SELECT
        se.from_status,
        se.to_status,
        COUNT(*)::bigint as count
      FROM eip_status_events se
      LEFT JOIN repositories r ON se.repository_id = r.id
      WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        AND ($2::date IS NULL OR se.changed_at >= $2)
        AND ($3::date IS NULL OR se.changed_at <= $3)
        AND se.from_status IS NOT NULL
        AND se.to_status IS NOT NULL
      GROUP BY se.from_status, se.to_status
      ORDER BY count DESC
    `,
      repo,
      from,
      to
    );

    return results.map(r => ({
      from: r.from_status,
      to: r.to_status,
      value: Number(r.count),
    }));
  },
  ['analytics-getEIPStatusTransitions'],
  { tags: ['analytics-eips-transitions'], revalidate: 600 }
);

export const getEIPThroughputCached = unstable_cache(
  async (repo: string | null, monthsParam: number) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      month: string;
      status: string;
      count: bigint;
    }>>(
      `
      SELECT
        TO_CHAR(date_trunc('month', se.changed_at), 'YYYY-MM') as month,
        se.to_status as status,
        COUNT(*)::bigint as count
      FROM eip_status_events se
      LEFT JOIN repositories r ON se.repository_id = r.id
      WHERE se.changed_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $2)
        AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        AND se.to_status IN ('Draft', 'Review', 'Last Call', 'Final')
      GROUP BY date_trunc('month', se.changed_at), se.to_status
      ORDER BY month ASC, status ASC
    `,
      repo,
      monthsParam - 1
    );

    const grouped: Record<string, Record<string, number>> = {};
    results.forEach(r => {
      if (!grouped[r.month]) {
        grouped[r.month] = {};
      }
      grouped[r.month][r.status] = Number(r.count);
    });

    return Object.entries(grouped).map(([month, statuses]) => ({
      month,
      draft: statuses['Draft'] || 0,
      review: statuses['Review'] || 0,
      lastCall: statuses['Last Call'] || 0,
      final: statuses['Final'] || 0,
    }));
  },
  ['analytics-getEIPThroughput'],
  { tags: ['analytics-eips-throughput'], revalidate: 600 }
);

export const getPRTimeToOutcomeCached = unstable_cache(
  async (repo: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      metric: string;
      median_days: number;
      p75_days: number;
      p90_days: number;
    }>>(
      `
      WITH pr_metadata AS (
        SELECT 
          pr.pr_number,
          r.name as repo,
          pr.created_at,
          pr.merged_at,
          pr.closed_at,
          MIN(CASE WHEN ca.action_type = 'reviewed' THEN ca.occurred_at END) AS first_review,
          MIN(CASE WHEN ca.action_type IN ('commented', 'issue_comment') THEN ca.occurred_at END) AS first_comment
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        LEFT JOIN contributor_activity ca ON ca.pr_number = pr.pr_number AND ca.repository_id = pr.repository_id
        WHERE pr.created_at >= '2015-01-01'
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        GROUP BY pr.pr_number, r.name, pr.created_at, pr.merged_at, pr.closed_at
      )
      SELECT 
        'first_review' as metric,
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (first_review - created_at)))::numeric as median_days,
        PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (first_review - created_at)))::numeric as p75_days,
        PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (first_review - created_at)))::numeric as p90_days
      FROM pr_metadata
      WHERE first_review IS NOT NULL
      UNION ALL
      SELECT 
        'first_comment' as metric,
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (first_comment - created_at)))::numeric,
        PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (first_comment - created_at)))::numeric,
        PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (first_comment - created_at)))::numeric
      FROM pr_metadata
      WHERE first_comment IS NOT NULL
      UNION ALL
      SELECT 
        'merge' as metric,
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (merged_at - created_at)))::numeric,
        PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (merged_at - created_at)))::numeric,
        PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (merged_at - created_at)))::numeric
      FROM pr_metadata
      WHERE merged_at IS NOT NULL
      UNION ALL
      SELECT 
        'close' as metric,
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (closed_at - created_at)))::numeric,
        PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (closed_at - created_at)))::numeric,
        PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (closed_at - created_at)))::numeric
      FROM pr_metadata
      WHERE closed_at IS NOT NULL AND merged_at IS NULL
    `,
      repo
    );

    return results.map(r => ({
      metric: r.metric,
      medianDays: Math.round(Number(r.median_days || 0)),
      p75Days: Math.round(Number(r.p75_days || 0)),
      p90Days: Math.round(Number(r.p90_days || 0)),
    }));
  },
  ['analytics-getPRTimeToOutcome'],
  { tags: ['analytics-prs-time-to-outcome'], revalidate: 900 }
);

export const getPRStalenessCached = unstable_cache(
  async (repo: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      bucket: string;
      count: bigint;
    }>>(
      `
      WITH open_prs AS (
        SELECT 
          pr.pr_number,
          pr.title,
          pr.author,
          r.name as repo,
          EXTRACT(DAY FROM (NOW() - pr.created_at))::int as age_days,
          CASE 
            WHEN EXTRACT(DAY FROM (NOW() - pr.created_at)) <= 7 THEN '0-7 days'
            WHEN EXTRACT(DAY FROM (NOW() - pr.created_at)) <= 30 THEN '7-30 days'
            WHEN EXTRACT(DAY FROM (NOW() - pr.created_at)) <= 90 THEN '30-90 days'
            ELSE '90+ days'
          END as bucket
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        WHERE pr.state = 'open'
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
      )
      SELECT 
        bucket,
        COUNT(*)::bigint as count
      FROM open_prs
      GROUP BY bucket
      ORDER BY 
        CASE bucket
          WHEN '0-7 days' THEN 1
          WHEN '7-30 days' THEN 2
          WHEN '30-90 days' THEN 3
          WHEN '90+ days' THEN 4
        END
    `,
      repo
    );

    return results.map(r => ({
      bucket: r.bucket,
      count: Number(r.count),
    }));
  },
  ['analytics-getPRStaleness'],
  { tags: ['analytics-prs-staleness'], revalidate: 300 }
);

export const getPRGovernanceStatesCached = unstable_cache(
  async (repo: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      state: string;
      count: bigint;
    }>>(`
      WITH mapped_states AS (
        SELECT 
          CASE
            WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR', 'WAITING_EDITOR') THEN 'Waiting on Editor'
            WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_AUTHOR', 'WAITING_AUTHOR') THEN 'Waiting on Author'
            WHEN COALESCE(gs.current_state, 'NO_STATE') = 'DRAFT' THEN 'AWAITED'
            ELSE NULL
          END as state
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        LEFT JOIN pr_governance_state gs ON pr.pr_number = gs.pr_number AND pr.repository_id = gs.repository_id
        WHERE pr.state = 'open'
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
      )
      SELECT state, COUNT(*)::bigint as count
      FROM mapped_states
      WHERE state IS NOT NULL
        AND state IN ('Waiting on Editor', 'Waiting on Author', 'AWAITED')
      GROUP BY state
      ORDER BY count DESC
    `, repo || null);

    return results.map(r => ({
      state: r.state,
      label: r.state,
      count: Number(r.count),
    }));
  },
  ['analytics-getPRGovernanceStates'],
  { tags: ['analytics-prs-governance'], revalidate: 60 }
);

export const getContributorActivityByTypeCached = unstable_cache(
  async (repo: string | null, from: string | null, to: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{ action_type: string; count: bigint }>>(
      `
      SELECT ca.action_type, COUNT(*)::bigint AS count
      FROM contributor_activity ca
      LEFT JOIN repositories r ON r.id = ca.repository_id
      WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        AND ($2::text IS NULL OR ca.occurred_at >= $2::timestamp)
        AND ($3::text IS NULL OR ca.occurred_at <= $3::timestamp)
      GROUP BY ca.action_type
      ORDER BY count DESC
    `,
      repo ?? null,
      from ?? null,
      to ?? null
    );
    return results.map((r) => ({ actionType: r.action_type, count: Number(r.count) }));
  },
  ['analytics-getContributorActivityByType'],
  { tags: ['analytics-contributors-activity-type'], revalidate: 600 }
);

export const getContributorActivityByRepoCached = unstable_cache(
  async (from: string | null, to: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{ repo: string; count: bigint }>>(
      `
      SELECT COALESCE(r.name, 'Unknown') AS repo, COUNT(*)::bigint AS count
      FROM contributor_activity ca
      LEFT JOIN repositories r ON r.id = ca.repository_id
      WHERE ($1::text IS NULL OR ca.occurred_at >= $1::timestamp)
        AND ($2::text IS NULL OR ca.occurred_at <= $2::timestamp)
      GROUP BY r.name
      ORDER BY count DESC
    `,
      from ?? null,
      to ?? null
    );
    return results.map((r) => ({ repo: r.repo ?? 'Unknown', count: Number(r.count) }));
  },
  ['analytics-getContributorActivityByRepo'],
  { tags: ['analytics-contributors-activity-repo'], revalidate: 600 }
);

// ——— Cached helpers for Editors & Reviewers analytics ———

export const getEditorsLeaderboardCached = unstable_cache(
  async (repo: string | null, from: string | null, to: string | null, limit: number) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      actor: string;
      total_actions: bigint;
      prs_touched: bigint;
      reviews: bigint;
      comments: bigint;
      median_response_days: number | null;
      latest_occurred_at: Date | null;
    }>>(
      `
      WITH editor_map AS (
        SELECT canonical, actor_lc
        FROM UNNEST($5::text[], $6::text[]) AS x(canonical, actor_lc)
      ),
      raw_events AS (
        SELECT
          em.canonical AS actor,
          pe.pr_number,
          pe.repository_id,
          pe.event_type,
          CASE
            WHEN pe.created_at > COALESCE(pr.closed_at, pr.merged_at, NOW()) + INTERVAL '30 days'
              THEN COALESCE(pr.closed_at, pr.merged_at, pr.created_at, pe.created_at)
            ELSE pe.created_at
          END AS occurred_at
        FROM pr_events pe
        JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
        LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
        LEFT JOIN repositories r ON r.id = pe.repository_id
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND pe.pr_number > 0
          AND pe.event_type NOT IN ('subscribed', 'mentioned', 'referenced')
      ),
      deduped_events AS (
        SELECT
          actor,
          pr_number,
          repository_id,
          event_type,
          date_trunc('second', occurred_at) AS occurred_at
        FROM raw_events
        GROUP BY actor, pr_number, repository_id, event_type, date_trunc('second', occurred_at)
      ),
      editor_activity AS (
        SELECT actor, pr_number, repository_id, event_type, occurred_at
        FROM deduped_events
        WHERE ($2::text IS NULL OR occurred_at >= $2::timestamp)
          AND ($3::text IS NULL OR occurred_at < (($3::date + INTERVAL '1 day')::timestamp))
      ),
      by_actor AS (
        SELECT
          actor,
          COUNT(*)::bigint AS total_actions,
          COUNT(DISTINCT CONCAT(repository_id::text, ':', pr_number::text))::bigint AS prs_touched,
          -- Distinct PRs reviewed / commented on, matching GitHub's reviewed-by
          -- semantics (a PR reviewed several times counts once), not raw event counts.
          COUNT(DISTINCT CASE WHEN event_type IN ('reviewed', 'approved', 'changes_requested')
            THEN CONCAT(repository_id::text, ':', pr_number::text) END)::bigint AS reviews,
          COUNT(DISTINCT CASE WHEN event_type IN ('commented', 'issue_comment', 'review_comment')
            THEN CONCAT(repository_id::text, ':', pr_number::text) END)::bigint AS comments,
          MAX(occurred_at) AS latest_occurred_at
        FROM editor_activity GROUP BY actor
      ),
      first_review AS (
        SELECT ea.actor, ea.pr_number, ea.repository_id, MIN(ea.occurred_at) AS first_at
        FROM editor_activity ea
        WHERE ea.event_type IN ('reviewed', 'approved', 'changes_requested', 'commented', 'issue_comment', 'review_comment')
        GROUP BY ea.actor, ea.pr_number, ea.repository_id
      ),
      response_days AS (
        SELECT fr.actor, EXTRACT(DAY FROM (fr.first_at - pr.created_at))::int AS days
        FROM first_review fr
        JOIN pull_requests pr ON pr.pr_number = fr.pr_number AND pr.repository_id = fr.repository_id
      ),
      medians AS (
        SELECT actor, PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY days)::numeric AS median_response_days
        FROM response_days GROUP BY actor
      )
      SELECT
        em.canonical AS actor,
        COALESCE(ba.total_actions, 0::bigint) AS total_actions,
        COALESCE(ba.prs_touched, 0::bigint) AS prs_touched,
        COALESCE(ba.reviews, 0::bigint) AS reviews,
        COALESCE(ba.comments, 0::bigint) AS comments,
        ba.latest_occurred_at,
        m.median_response_days
      FROM editor_map em
      LEFT JOIN by_actor ba ON ba.actor = em.canonical
      LEFT JOIN medians m ON m.actor = em.canonical
      ORDER BY COALESCE(ba.total_actions, 0::bigint) DESC, COALESCE(ba.prs_touched, 0::bigint) DESC, em.canonical ASC
      LIMIT $4
    `,
      repo,
      from,
      to,
      limit,
      Array.from(CANONICAL_EIP_EDITORS),
      CANONICAL_EIP_EDITOR_LOWER
    );
    return results.map((r) => ({
      actor: r.actor,
      totalActions: Number(r.total_actions),
      prsTouched: Number(r.prs_touched),
      reviews: Number(r.reviews),
      comments: Number(r.comments),
      medianResponseDays: r.median_response_days != null ? Math.round(Number(r.median_response_days)) : null,
      updatedAt: r.latest_occurred_at?.toISOString() ?? null,
    }));
  },
  ['analytics-getEditorsLeaderboard'],
  { tags: ['analytics-editors-leaderboard'], revalidate: 600 }
);

export const getReviewersLeaderboardCached = unstable_cache(
  async (repo: string | null, from: string | null, to: string | null, limit: number) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      actor: string;
      total_reviews: bigint;
      prs_touched: bigint;
      median_response_days: number | null;
      latest_occurred_at: Date | null;
    }>>(
      `
      WITH reviewer_map AS (
        SELECT canonical, actor_lc
        FROM UNNEST($5::text[], $6::text[]) AS x(canonical, actor_lc)
      ),
      reviewer_activity AS (
        SELECT rm.canonical AS actor, ca.pr_number, ca.repository_id, ca.occurred_at
        FROM contributor_activity ca
        JOIN reviewer_map rm ON LOWER(ca.actor) = rm.actor_lc
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND ($2::text IS NULL OR ca.occurred_at >= $2::timestamp)
          AND ($3::text IS NULL OR ca.occurred_at <= $3::timestamp)
          AND ca.pr_number > 0
      ),
      by_actor AS (
        SELECT actor, COUNT(*)::bigint AS total_reviews, COUNT(DISTINCT pr_number)::bigint AS prs_touched, MAX(occurred_at) AS latest_occurred_at
        FROM reviewer_activity GROUP BY actor
      ),
      first_review AS (
        SELECT ra.actor, ra.pr_number, ra.repository_id, MIN(ra.occurred_at) AS first_at
        FROM reviewer_activity ra GROUP BY ra.actor, ra.pr_number, ra.repository_id
      ),
      response_days AS (
        SELECT fr.actor, EXTRACT(DAY FROM (fr.first_at - pr.created_at))::int AS days
        FROM first_review fr
        JOIN pull_requests pr ON pr.pr_number = fr.pr_number AND pr.repository_id = fr.repository_id
      ),
      medians AS (
        SELECT actor, PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY days)::numeric AS median_response_days
        FROM response_days GROUP BY actor
      )
      SELECT
        rm.canonical AS actor,
        COALESCE(ba.total_reviews, 0::bigint) AS total_reviews,
        COALESCE(ba.prs_touched, 0::bigint) AS prs_touched,
        ba.latest_occurred_at,
        m.median_response_days
      FROM reviewer_map rm
      LEFT JOIN by_actor ba ON ba.actor = rm.canonical
      LEFT JOIN medians m ON m.actor = rm.canonical
      ORDER BY COALESCE(ba.total_reviews, 0::bigint) DESC, COALESCE(ba.prs_touched, 0::bigint) DESC, rm.canonical ASC
      LIMIT $4
    `,
      repo, from, to, limit, Array.from(CANONICAL_EIP_REVIEWERS), CANONICAL_EIP_REVIEWER_LOWER
    );
    return results.map((r) => ({
      actor: r.actor,
      totalReviews: Number(r.total_reviews),
      prsTouched: Number(r.prs_touched),
      medianResponseDays: r.median_response_days != null ? Math.round(Number(r.median_response_days)) : null,
      updatedAt: r.latest_occurred_at?.toISOString() ?? null,
    }));
  },
  ['analytics-getReviewersLeaderboard'],
  { tags: ['analytics-reviewers-leaderboard'], revalidate: 600 }
);

export const getEditorsByCategoryCached = unstable_cache(
  async (repo: string | null, from: string | null, to: string | null) => {
    // Try activity-based derivation first (requires populated pull_request_eips)
    const results = await prisma.$queryRawUnsafe<Array<{
      category: string;
      actor: string;
      review_count: bigint;
      reviews: bigint;
      comments: bigint;
      commits: bigint;
      others: bigint;
    }>>(
      `
      WITH editor_map AS (
        SELECT canonical, actor_lc
        FROM UNNEST($4::text[], $5::text[]) AS x(canonical, actor_lc)
      ),
      pr_eip AS (
        SELECT pr.id AS pr_id, pr.pr_number, pr.repository_id, pre.eip_number
        FROM pull_requests pr
        JOIN pull_request_eips pre ON pre.pr_number = pr.pr_number AND pre.repository_id = pr.repository_id
      ),
      review_with_category AS (
        -- Standards Track proposals carry a category (core/networking/interface/erc);
        -- Meta & Informational have no category, so fall back to their type.
        SELECT em.canonical AS actor,
          COALESCE(NULLIF(LOWER(TRIM(es.category)), ''), LOWER(TRIM(es.type)), 'unknown') AS category,
          CASE
            WHEN pe.event_type IN ('reviewed', 'approved', 'changes_requested') THEN 'review'
            WHEN pe.event_type IN ('commented', 'issue_comment', 'review_comment') THEN 'comment'
            WHEN pe.event_type = 'committed' THEN 'commit'
            ELSE 'other'
          END AS action_type
        FROM pr_events pe
        JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
        JOIN pr_eip prpe ON prpe.pr_number = pe.pr_number AND prpe.repository_id = pe.repository_id
        JOIN eips e ON e.eip_number = prpe.eip_number
        JOIN eip_snapshots es ON es.eip_id = e.id
        LEFT JOIN repositories r ON r.id = pe.repository_id
        WHERE pe.actor_role = 'EDITOR'
          AND pe.event_type NOT IN ('subscribed', 'mentioned', 'referenced')
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND ($2::text IS NULL OR pe.created_at >= $2::timestamp)
          AND ($3::text IS NULL OR pe.created_at <= $3::timestamp)
      ),
      ranked AS (
        SELECT category, actor,
          COUNT(*)::bigint AS review_count,
          COUNT(*) FILTER (WHERE action_type = 'review')::bigint AS reviews,
          COUNT(*) FILTER (WHERE action_type = 'comment')::bigint AS comments,
          COUNT(*) FILTER (WHERE action_type = 'commit')::bigint AS commits,
          COUNT(*) FILTER (WHERE action_type = 'other')::bigint AS others,
          ROW_NUMBER() OVER (PARTITION BY category ORDER BY COUNT(*) DESC) AS rn
        FROM review_with_category
        GROUP BY category, actor
      )
      SELECT category, actor, review_count, reviews, comments, commits, others
      FROM ranked WHERE rn <= 20 ORDER BY category, rn
    `,
      repo,
      from,
      to,
      Array.from(CANONICAL_EIP_EDITORS),
      CANONICAL_EIP_EDITOR_LOWER
    );

    const byCategory: Record<string, string[]> = {};
    // Real per-(category, actor) action counts, so the chart shows actual
    // category activity instead of an even client-side split.
    const countsByCategory: Record<string, Array<{
      actor: string; count: number; reviews: number; comments: number; commits: number; other: number;
    }>> = {};
    for (const r of results) {
      const cat = r.category === 'unknown' ? 'informational' : r.category;
      if (!byCategory[cat]) byCategory[cat] = [];
      byCategory[cat].push(r.actor);
      if (!countsByCategory[cat]) countsByCategory[cat] = [];
      countsByCategory[cat].push({
        actor: r.actor,
        count: Number(r.review_count),
        reviews: Number(r.reviews),
        comments: Number(r.comments),
        commits: Number(r.commits),
        other: Number(r.others),
      });
    }

    // If activity data is empty (pull_request_eips not populated yet),
    // fall back to the official governance-defined editor assignments.
    const hasActivityData = Object.values(byCategory).some((arr) => arr.length > 0);
    const hasDateFilter = Boolean(from || to);
    const source = hasActivityData
      ? byCategory
      : hasDateFilter
        ? byCategory
        : OFFICIAL_EDITORS_BY_CATEGORY;

    const order = ['governance', 'core', 'erc', 'networking', 'interface', 'meta', 'informational'];
    return order.map((category) => ({
      category,
      actors: source[category] ?? [],
      actorCounts: countsByCategory[category] ?? [],
    }));
  },
  ['analytics-getEditorsByCategory'],
  { tags: ['analytics-editors-by-category'], revalidate: 600 }
);

export const getEditorsRepoDistributionCached = unstable_cache(
  async (actor: string | null, repo: string | null, from: string | null, to: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{ actor: string; repo: string; count: bigint; pct: number }>>(
      `
      WITH editor_map AS (
        SELECT canonical, actor_lc
        FROM UNNEST($5::text[], $6::text[]) AS x(canonical, actor_lc)
      ),
      raw_events AS (
        SELECT
          em.canonical AS actor,
          COALESCE(r.name, 'Unknown') AS repo,
          CASE
            WHEN pe.created_at > COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at) + INTERVAL '30 days'
              THEN COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at)
            ELSE pe.created_at
          END AS occurred_at
        FROM pr_events pe
        JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
        LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
        LEFT JOIN repositories r ON r.id = pe.repository_id
        WHERE pe.pr_number > 0
          AND pe.created_at <= NOW()
          AND pe.event_type NOT IN ('subscribed', 'mentioned', 'referenced')
      ),
      base AS (
        SELECT actor, repo
        FROM raw_events
        WHERE ($1::text IS NULL OR LOWER(actor) = LOWER($1))
          AND ($2::text IS NULL OR LOWER(SPLIT_PART(repo, '/', 2)) = LOWER($2))
          AND ($3::text IS NULL OR occurred_at >= $3::timestamp)
          AND ($4::text IS NULL OR occurred_at <= $4::timestamp)
      ),
      totals AS (SELECT actor, COUNT(*) AS total FROM base GROUP BY actor)
      SELECT b.actor, b.repo, COUNT(*)::bigint AS count,
        ROUND((100.0 * COUNT(*) / NULLIF(t.total, 0))::numeric, 1)::numeric AS pct
      FROM base b JOIN totals t ON t.actor = b.actor
      GROUP BY b.actor, b.repo, t.total
      ORDER BY b.actor, count DESC
    `,
      actor, repo, from, to, Array.from(CANONICAL_EIP_EDITORS), CANONICAL_EIP_EDITOR_LOWER
    );
    return results.map((r) => ({
      actor: r.actor,
      repo: r.repo ?? 'Unknown',
      count: Number(r.count),
      pct: Number(r.pct),
    }));
  },
  ['analytics-getEditorsRepoDistribution'],
  { tags: ['analytics-editors-repo-distribution'], revalidate: 600 }
);

export const getReviewersRepoDistributionCached = unstable_cache(
  async (actor: string | null, repo: string | null, from: string | null, to: string | null) => {
    const results = await prisma.$queryRawUnsafe<Array<{ actor: string; repo: string; count: bigint; pct: number }>>(
      `
      WITH reviewer_map AS (
        SELECT canonical, actor_lc
        FROM UNNEST($5::text[], $6::text[]) AS x(canonical, actor_lc)
      ),
      base AS (
        SELECT rm.canonical AS actor, COALESCE(r.name, 'Unknown') AS repo
        FROM contributor_activity ca
        JOIN reviewer_map rm ON LOWER(ca.actor) = rm.actor_lc
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE ($1::text IS NULL OR LOWER(rm.canonical) = LOWER($1))
          AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
          AND ($3::text IS NULL OR ca.occurred_at >= $3::timestamp)
          AND ($4::text IS NULL OR ca.occurred_at <= $4::timestamp)
      ),
      totals AS (SELECT actor, COUNT(*) AS total FROM base GROUP BY actor)
      SELECT b.actor, b.repo, COUNT(*)::bigint AS count,
        ROUND((100.0 * COUNT(*) / NULLIF(t.total, 0))::numeric, 1)::numeric AS pct
      FROM base b JOIN totals t ON t.actor = b.actor
      GROUP BY b.actor, b.repo, t.total
      ORDER BY b.actor, count DESC
    `,
      actor, repo, from, to, Array.from(CANONICAL_EIP_REVIEWERS), CANONICAL_EIP_REVIEWER_LOWER
    );
    return results.map((r) => ({
      actor: r.actor,
      repo: r.repo ?? 'Unknown',
      count: Number(r.count),
      pct: Number(r.pct),
    }));
  },
  ['analytics-getReviewersRepoDistribution'],
  { tags: ['analytics-reviewers-repo-distribution'], revalidate: 600 }
);

export const getRecentChangesCached = unstable_cache(
  async (repo: string | null, limit: number) => {
    const results = await prisma.$queryRawUnsafe<Array<{
      eip: string; eip_type: string; title: string; from: string; to: string;
      days: number; statusColor: string; repository: string; changed_at: Date; actor: string;
    }>>(
      `SELECT e.eip_number::text as eip,
         CASE WHEN s.category = 'ERC' THEN 'ERC' WHEN r.name LIKE '%RIPs%' THEN 'RIP' ELSE 'EIP' END as eip_type,
         e.title, se.from_status as "from", se.to_status as "to",
         EXTRACT(DAY FROM (NOW() - se.changed_at))::int as days,
         CASE WHEN se.to_status = 'Final' THEN 'emerald'
              WHEN se.to_status IN ('Review', 'Last Call') THEN 'blue' ELSE 'slate' END as "statusColor",
         r.name as repository, se.changed_at,
         COALESCE(pe_actor.actor, ca_actor.actor, 'system') AS actor
       FROM eip_status_events se
       JOIN eips e ON se.eip_id = e.id
       LEFT JOIN eip_snapshots s ON s.eip_id = e.id
       LEFT JOIN repositories r ON se.repository_id = r.id
       LEFT JOIN LATERAL (
         SELECT pe.actor
         FROM pr_events pe
         WHERE pe.repository_id = se.repository_id
           AND (se.pr_number IS NULL OR pe.pr_number = se.pr_number)
           AND pe.created_at <= se.changed_at + INTERVAL '1 day'
         ORDER BY ABS(EXTRACT(EPOCH FROM (se.changed_at - pe.created_at))) ASC
         LIMIT 1
       ) pe_actor ON true
       LEFT JOIN LATERAL (
         SELECT ca.actor
         FROM contributor_activity ca
         WHERE ca.repository_id = se.repository_id
           AND (se.pr_number IS NULL OR ca.pr_number = se.pr_number)
           AND ca.occurred_at <= se.changed_at + INTERVAL '1 day'
         ORDER BY ABS(EXTRACT(EPOCH FROM (se.changed_at - ca.occurred_at))) ASC
         LIMIT 1
       ) ca_actor ON true
       WHERE se.changed_at >= NOW() - INTERVAL '7 days'
         AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
       ORDER BY se.changed_at DESC LIMIT $2`,
      repo,
      limit
    );
    return results;
  },
  ['analytics-getRecentChanges'],
  { revalidate: 120 }
);

export { optionalAuthProcedure, requireTier, prisma, CANONICAL_EIP_EDITORS, CANONICAL_EIP_EDITOR_LOWER, CANONICAL_EIP_REVIEWERS, CANONICAL_EIP_REVIEWER_LOWER, OFFICIAL_EDITORS_BY_CATEGORY, canonicalizeActor, actorCanonicalSql, z, revalidateTag, unstable_cache };
