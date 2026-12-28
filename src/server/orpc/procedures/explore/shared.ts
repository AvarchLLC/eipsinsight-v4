import { optionalAuthProcedure, publicProcedure, checkAPIToken } from '../types'
import {
  CANONICAL_EIP_EDITOR_LOWER,
  CANONICAL_EIP_REVIEWER_LOWER,
  CANONICAL_ASSOCIATE_EDITOR_LOWER,
  EIP_COORDINATOR_LOWER,
  OFFICIAL_EDITORS_BY_CATEGORY,
  actorAliases,
  canonicalizeActor,
  actorCanonicalSql,
} from '@/data/eip-contributor-roles'
import { prisma } from '@/lib/prisma'
import * as z from 'zod'
import { unstable_cache } from 'next/cache'

// ── Cached helpers ──

export const getYearsOverviewCached = unstable_cache(
  async () => {
    const rows = await prisma.$queryRaw<Array<{
      year: number;
      new_eips: bigint;
      status_changes: bigint;
      active_prs: bigint;
    }>>`
      SELECT
        years.y AS year,
        COALESCE(e.cnt, 0) AS new_eips,
        COALESCE(s.cnt, 0) AS status_changes,
        COALESCE(p.cnt, 0) AS active_prs
      FROM (
        SELECT DISTINCT EXTRACT(YEAR FROM created_at)::int AS y FROM eips WHERE created_at IS NOT NULL AND eip_number NOT IN (2512, 3297, 1047)
        UNION
        SELECT DISTINCT EXTRACT(YEAR FROM changed_at)::int FROM eip_status_events
        UNION
        SELECT DISTINCT EXTRACT(YEAR FROM p.created_at)::int
        FROM pull_requests p
        JOIN pull_request_eips pre ON pre.pr_number = p.pr_number AND pre.repository_id = p.repository_id
        JOIN eips e ON e.eip_number = pre.eip_number
        WHERE p.created_at IS NOT NULL
          AND e.eip_number NOT IN (2512, 3297, 1047)
      ) years
      LEFT JOIN (SELECT EXTRACT(YEAR FROM created_at)::int AS y, COUNT(*) AS cnt FROM eips WHERE created_at IS NOT NULL AND eip_number NOT IN (2512, 3297, 1047) GROUP BY 1) e ON e.y = years.y
      LEFT JOIN (SELECT EXTRACT(YEAR FROM changed_at)::int AS y, COUNT(*) AS cnt FROM eip_status_events GROUP BY 1) s ON s.y = years.y
      LEFT JOIN (
        SELECT EXTRACT(YEAR FROM p.created_at)::int AS y, COUNT(DISTINCT (p.repository_id, p.pr_number)) AS cnt
        FROM pull_requests p
        JOIN pull_request_eips pre ON pre.pr_number = p.pr_number AND pre.repository_id = p.repository_id
        JOIN eips e ON e.eip_number = pre.eip_number
        WHERE p.created_at IS NOT NULL
          AND e.eip_number NOT IN (2512, 3297, 1047)
        GROUP BY 1
      ) p ON p.y = years.y
      ORDER BY years.y DESC
    `;
    return rows.map(r => ({
      year: r.year,
      newEIPs: Number(r.new_eips),
      statusChanges: Number(r.status_changes),
      activePRs: Number(r.active_prs),
    }));
  },
  ['explore-yearsOverview'],
  { revalidate: 600 }
);

export const getYearStatsCached = unstable_cache(
  async (year: number) => {
    const startDate = new Date(`${year}-01-01`);
    const endDate = new Date(`${year}-12-31`);
    const rows = await prisma.$queryRaw<Array<{
      total_new_eips: bigint;
      most_common_status: string | null;
      most_active_category: string | null;
      total_prs: bigint;
    }>>`
      SELECT
        (SELECT COUNT(*) FROM eips WHERE created_at >= ${startDate} AND created_at <= ${endDate} AND eip_number NOT IN (2512, 3297, 1047)) AS total_new_eips,
        (
          SELECT s.status
          FROM eips e
          JOIN eip_snapshots s ON s.eip_id = e.id
          WHERE e.created_at >= ${startDate} AND e.created_at <= ${endDate} AND e.eip_number NOT IN (2512, 3297, 1047) AND s.status IS NOT NULL
          GROUP BY s.status
          ORDER BY COUNT(*) DESC
          LIMIT 1
        ) AS most_common_status,
        (
          SELECT s.category
          FROM eips e
          JOIN eip_snapshots s ON s.eip_id = e.id
          WHERE e.created_at >= ${startDate} AND e.created_at <= ${endDate} AND e.eip_number NOT IN (2512, 3297, 1047) AND s.category IS NOT NULL
          GROUP BY s.category
          ORDER BY COUNT(*) DESC
          LIMIT 1
        ) AS most_active_category,
        (
          SELECT COUNT(DISTINCT (p.repository_id, p.pr_number))
          FROM pull_requests p
          JOIN pull_request_eips pre ON pre.pr_number = p.pr_number AND pre.repository_id = p.repository_id
          JOIN eips e ON e.eip_number = pre.eip_number
          WHERE p.created_at >= ${startDate}
            AND p.created_at <= ${endDate}
            AND e.eip_number NOT IN (2512, 3297, 1047)
        ) AS total_prs
    `;
    const r = rows[0];
    return {
      totalNewEIPs: Number(r?.total_new_eips ?? 0),
      mostCommonStatus: r?.most_common_status ?? null,
      mostActiveCategory: r?.most_active_category ?? null,
      totalPRs: Number(r?.total_prs ?? 0),
    };
  },
  ['explore-yearStats'],
  { revalidate: 600 }
);

export const getYearActivityChartCached = unstable_cache(
  async (year: number) => {
    const startDate = new Date(`${year}-01-01`);
    const endDate = new Date(`${year}-12-31`);
    const rows = await prisma.$queryRaw<Array<{
      month: number;
      eips_touched: bigint;
      new_eips: bigint;
      status_changes: bigint;
    }>>`
      WITH months AS (SELECT generate_series(1, 12) AS m)
      SELECT
        months.m AS month,
        COALESCE(et.cnt, 0) AS eips_touched,
        COALESCE(ne.cnt, 0) AS new_eips,
        COALESCE(sc.cnt, 0) AS status_changes
      FROM months
      LEFT JOIN (
        SELECT EXTRACT(MONTH FROM changed_at)::int AS m, COUNT(DISTINCT eip_id) AS cnt
        FROM eip_status_events WHERE changed_at >= ${startDate} AND changed_at <= ${endDate}
        GROUP BY 1
      ) et ON et.m = months.m
      LEFT JOIN (
        SELECT EXTRACT(MONTH FROM created_at)::int AS m, COUNT(*) AS cnt
        FROM eips WHERE created_at >= ${startDate} AND created_at <= ${endDate} AND eip_number NOT IN (2512, 3297, 1047)
        GROUP BY 1
      ) ne ON ne.m = months.m
      LEFT JOIN (
        SELECT EXTRACT(MONTH FROM changed_at)::int AS m, COUNT(*) AS cnt
        FROM eip_status_events WHERE changed_at >= ${startDate} AND changed_at <= ${endDate}
        GROUP BY 1
      ) sc ON sc.m = months.m
      ORDER BY months.m
    `;
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return rows.map(r => ({
      month: monthNames[r.month - 1],
      eipsTouched: Number(r.eips_touched),
      newEIPs: Number(r.new_eips),
      statusChanges: Number(r.status_changes),
    }));
  },
  ['explore-yearActivityChart'],
  { revalidate: 600 }
);

/** Detailed per-EIP activity for CSV export. Not cached to avoid large payloads. */
export async function getYearActivityChartDetail(year: number) {
  const startDate = new Date(`${year}-01-01`);
  const endDate = new Date(`${year}-12-31`);
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const [eipsTouchedRows, newEIPsRows, statusChangesRows] = await Promise.all([
    prisma.$queryRaw<Array<{
      month: number;
      eip_number: number;
      title: string | null;
      author: string | null;
      status: string | null;
      category: string | null;
      type: string | null;
      status_changes_count: bigint;
    }>>`
      SELECT
        EXTRACT(MONTH FROM ese.changed_at)::int AS month,
        e.eip_number,
        e.title,
        e.author,
        s.status,
        s.category,
        s.type,
        COUNT(*)::bigint AS status_changes_count
      FROM eip_status_events ese
      JOIN eips e ON e.id = ese.eip_id
      LEFT JOIN eip_snapshots s ON s.eip_id = e.id
      WHERE ese.changed_at >= ${startDate} AND ese.changed_at <= ${endDate}
      GROUP BY EXTRACT(MONTH FROM ese.changed_at), e.eip_number, e.title, e.author, s.status, s.category, s.type
      ORDER BY month, e.eip_number
    `,
    prisma.$queryRaw<Array<{
      month: number;
      eip_number: number;
      title: string | null;
      author: string | null;
      status: string | null;
      category: string | null;
      type: string | null;
      created_at: Date | null;
    }>>`
      SELECT
        EXTRACT(MONTH FROM e.created_at)::int AS month,
        e.eip_number,
        e.title,
        e.author,
        s.status,
        s.category,
        s.type,
        e.created_at
      FROM eips e
      LEFT JOIN eip_snapshots s ON s.eip_id = e.id
      WHERE e.created_at >= ${startDate} AND e.created_at <= ${endDate}
      ORDER BY month, e.eip_number
    `,
    prisma.$queryRaw<Array<{
      month: number;
      eip_number: number;
      title: string | null;
      author: string | null;
      status: string | null;
      category: string | null;
      type: string | null;
      from_status: string | null;
      to_status: string;
      changed_at: Date;
    }>>`
      SELECT
        EXTRACT(MONTH FROM ese.changed_at)::int AS month,
        e.eip_number,
        e.title,
        e.author,
        s.status,
        s.category,
        s.type,
        ese.from_status,
        ese.to_status,
        ese.changed_at
      FROM eip_status_events ese
      JOIN eips e ON e.id = ese.eip_id
      LEFT JOIN eip_snapshots s ON s.eip_id = e.id
      WHERE ese.changed_at >= ${startDate} AND ese.changed_at <= ${endDate}
      ORDER BY month, ese.changed_at, e.eip_number
    `,
  ]);

  return {
    eipsTouched: eipsTouchedRows.map(r => ({
      month: monthNames[r.month - 1],
      monthNum: r.month,
      eipNumber: r.eip_number,
      title: r.title ?? '',
      author: r.author ?? '',
      status: r.status ?? '',
      category: r.category ?? '',
      type: r.type ?? '',
      statusChangesCount: Number(r.status_changes_count),
    })),
    newEIPs: newEIPsRows.map(r => ({
      month: monthNames[r.month - 1],
      monthNum: r.month,
      eipNumber: r.eip_number,
      title: r.title ?? '',
      author: r.author ?? '',
      status: r.status ?? '',
      category: r.category ?? '',
      type: r.type ?? '',
      createdAt: r.created_at?.toISOString().slice(0, 10) ?? '',
    })),
    statusChanges: statusChangesRows.map(r => ({
      month: monthNames[r.month - 1],
      monthNum: r.month,
      eipNumber: r.eip_number,
      title: r.title ?? '',
      author: r.author ?? '',
      status: r.status ?? '',
      category: r.category ?? '',
      type: r.type ?? '',
      fromStatus: r.from_status ?? '',
      toStatus: r.to_status,
      changedAt: r.changed_at.toISOString(),
    })),
  };
}

export const getStatusCountsCached = unstable_cache(
  async (category: string | null) => {
    const rows = await prisma.$queryRaw<Array<{
      status: string;
      count: bigint;
      last_updated: Date;
    }>>`
      WITH all_statuses AS (
        SELECT s.status, s.updated_at AS updated_at
        FROM eip_snapshots s
        JOIN eips e ON e.id = s.eip_id
        WHERE s.status IS NOT NULL
          AND e.eip_number NOT IN (2512, 3297, 1047)
          AND (
            ${category}::text IS NULL
            OR COALESCE(NULLIF(TRIM(s.category), ''), NULLIF(TRIM(s.type), ''), 'Unknown') = ${category}
          )
        UNION ALL
        SELECT COALESCE(r.status, 'Unknown') AS status,
               COALESCE((SELECT MAX(rc.commit_date) FROM rip_commits rc WHERE rc.rip_id = r.id), r.created_at) AS updated_at
        FROM rips r
        WHERE r.rip_number <> 0
          AND (
            ${category}::text IS NULL
            OR LOWER(${category}) IN ('rip', 'rips')
          )
      )
      SELECT status, COUNT(*) AS count, MAX(updated_at) AS last_updated
      FROM all_statuses
      GROUP BY status
    `;
    return rows.map(r => ({
      status: r.status,
      count: Number(r.count),
      lastUpdated: r.last_updated?.toISOString() ?? null,
    }));
  },
  ['explore-statusCounts'],
  { revalidate: 300 }
);

export const getCategoryCountsCached = unstable_cache(
  async () => {
    const rows = await prisma.$queryRaw<Array<{
      category: string;
      count: bigint;
    }>>`
      WITH all_categories AS (
        SELECT COALESCE(NULLIF(TRIM(s.category), ''), NULLIF(TRIM(s.type), ''), 'Unknown') AS category
        FROM eip_snapshots s
        JOIN eips e ON e.id = s.eip_id
        WHERE e.eip_number NOT IN (2512, 3297, 1047)
        UNION ALL
        SELECT 'RIP'::text AS category
        FROM rips
        WHERE rip_number <> 0
      )
      SELECT category, COUNT(*) AS count
      FROM all_categories
      GROUP BY category
    `;
    return rows.map(r => ({ category: r.category, count: Number(r.count) }));
  },
  ['explore-categoryCounts'],
  { revalidate: 300 }
);

export const getRoleCountsCached = unstable_cache(
  async () => {
    const rows = await prisma.$queryRaw<Array<{
      role: string;
      unique_actors: bigint;
      total_actions: bigint;
    }>>`
      SELECT role, COUNT(DISTINCT actor) AS unique_actors, COUNT(*) AS total_actions
      FROM contributor_activity
      WHERE role IS NOT NULL
      GROUP BY role
    `;
    return rows.map(r => ({
      role: r.role,
      uniqueActors: Number(r.unique_actors),
      totalActions: Number(r.total_actions),
    }));
  },
  ['explore-roleCounts'],
  { revalidate: 600 }
);

export const ROLE_FILTER_REPOS = ['all', 'eips', 'ercs', 'rips'] as const;
export const ROLE_FILTER_CATEGORIES = ['all', 'governance', 'core', 'erc', 'networking', 'interface', 'meta', 'informational'] as const;
export const ROLE_FILTER_TIME_RANGES = ['30d', '90d', '365d', 'all'] as const;
export type RoleFilterRepo = (typeof ROLE_FILTER_REPOS)[number];
export type RoleFilterCategory = (typeof ROLE_FILTER_CATEGORIES)[number];
export type RoleFilterRange = (typeof ROLE_FILTER_TIME_RANGES)[number];
export type DetailDimension = 'status' | 'category' | 'repo';

export const DETAIL_DIMENSIONS = ['status', 'category', 'repo'] as const;

export function slugifyDetailLabel(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function resolveDetailTarget(dimension: DetailDimension, slug: string): Promise<{
  valid: boolean;
  label: string;
  repoKey: 'eips' | 'ercs' | 'rips' | null;
}> {
  const normalizedSlug = slugifyDetailLabel(slug);
  if (dimension === 'repo') {
    const repoMap: Record<string, { label: string; repoKey: 'eips' | 'ercs' | 'rips' }> = {
      eips: { label: 'EIPs', repoKey: 'eips' },
      ercs: { label: 'ERCs', repoKey: 'ercs' },
      rips: { label: 'RIPs', repoKey: 'rips' },
    };
    const hit = repoMap[normalizedSlug];
    if (!hit) return { valid: false, label: slug, repoKey: null };
    return { valid: true, label: hit.label, repoKey: hit.repoKey };
  }

  if (dimension === 'status') {
    const statuses = await getStatusCountsCached(null);
    const hit = statuses.find((row) => slugifyDetailLabel(row.status) === normalizedSlug);
    if (!hit) return { valid: false, label: slug, repoKey: null };
    return { valid: true, label: hit.status, repoKey: null };
  }

  const categories = await getCategoryCountsCached();
  const hit = categories.find((row) => slugifyDetailLabel(row.category) === normalizedSlug);
  if (!hit) return { valid: false, label: slug, repoKey: null };
  return { valid: true, label: hit.category, repoKey: null };
}

export function repoKeyToGithubRepo(repoKey: 'eips' | 'ercs' | 'rips') {
  if (repoKey === 'ercs') return 'ethereum/ERCs';
  if (repoKey === 'rips') return 'ethereum/RIPs';
  return 'ethereum/EIPs';
}

export const CANONICAL_EDITOR_SET = new Set(CANONICAL_EIP_EDITOR_LOWER);
export const CANONICAL_REVIEWER_SET = new Set(CANONICAL_EIP_REVIEWER_LOWER);
export const CANONICAL_ASSOCIATE_EDITOR_SET = new Set(CANONICAL_ASSOCIATE_EDITOR_LOWER);
export const CANONICAL_COORDINATOR_SET = new Set(EIP_COORDINATOR_LOWER);

export function resolveCanonicalRole(actor: string | null | undefined): 'EDITOR' | 'REVIEWER' | 'CONTRIBUTOR' {
  const key = String(actor ?? '').trim().toLowerCase();
  if (!key) return 'CONTRIBUTOR';
  if (CANONICAL_EDITOR_SET.has(key)) return 'EDITOR';
  if (CANONICAL_REVIEWER_SET.has(key)) return 'REVIEWER';
  return 'CONTRIBUTOR';
}

// Finer-grained role for display surfaces (leaderboard, profiles). Associate
// EIP Editors (EIP-5069) are a distinct role between editor and reviewer.
// Kept separate from resolveCanonicalRole so the 3-bucket analytics
// aggregations (which seed maps for EDITOR/REVIEWER/CONTRIBUTOR) are unaffected.
export function resolveDisplayRole(
  actor: string | null | undefined,
): 'COORDINATOR' | 'EDITOR' | 'ASSOCIATE_EDITOR' | 'REVIEWER' | 'CONTRIBUTOR' {
  const key = String(actor ?? '').trim().toLowerCase();
  if (!key) return 'CONTRIBUTOR';
  if (CANONICAL_COORDINATOR_SET.has(key)) return 'COORDINATOR';
  if (CANONICAL_EDITOR_SET.has(key)) return 'EDITOR';
  if (CANONICAL_ASSOCIATE_EDITOR_SET.has(key)) return 'ASSOCIATE_EDITOR';
  if (CANONICAL_REVIEWER_SET.has(key)) return 'REVIEWER';
  return 'CONTRIBUTOR';
}

export function getFromForTimeRange(range: RoleFilterRange): Date | null {
  if (range === 'all') return null;
  const days = range === '30d' ? 30 : range === '90d' ? 90 : 365;
  const from = new Date();
  from.setDate(from.getDate() - days);
  return from;
}

export { optionalAuthProcedure, publicProcedure, checkAPIToken, CANONICAL_EIP_EDITOR_LOWER, CANONICAL_EIP_REVIEWER_LOWER, CANONICAL_ASSOCIATE_EDITOR_LOWER, EIP_COORDINATOR_LOWER, OFFICIAL_EDITORS_BY_CATEGORY, actorAliases, canonicalizeActor, actorCanonicalSql, prisma, z, unstable_cache };
