import { optionalAuthProcedure, publicProcedure, checkAPIToken } from './types'
import { prisma } from '@/lib/prisma'
import * as z from 'zod'
import { unstable_cache } from 'next/cache'

const CACHE_REVALIDATE = 300
const HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL = '(2512, 3297, 1047)'
const EXCLUDE_PLACEHOLDER_RIPS_SQL = 'rip_number <> 0'

const getRIPKPIsCached = unstable_cache(
  async () => {
    const results = await prisma.$queryRawUnsafe<Array<{
      total: bigint; active: bigint; recent_commits: bigint;
      most_active_rip: number | null; most_active_title: string | null; most_active_commits: bigint;
    }>>(`
      WITH rip_stats AS (
        SELECT r.rip_number, r.title, COUNT(rc.id)::bigint AS commit_count
        FROM rips r LEFT JOIN rip_commits rc ON rc.rip_id = r.id
        WHERE r.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
        GROUP BY r.rip_number, r.title
      ),
      recent AS (
        SELECT COUNT(*)::bigint AS cnt FROM rip_commits
        WHERE rip_id IN (SELECT id FROM rips WHERE ${EXCLUDE_PLACEHOLDER_RIPS_SQL})
          AND commit_date >= NOW() - INTERVAL '30 days'
      )
      SELECT
        (SELECT COUNT(*)::bigint FROM rips WHERE ${EXCLUDE_PLACEHOLDER_RIPS_SQL}) AS total,
        (SELECT COUNT(*)::bigint FROM rips WHERE ${EXCLUDE_PLACEHOLDER_RIPS_SQL} AND (status NOT IN ('Withdrawn', 'Stagnant') OR status IS NULL)) AS active,
        (SELECT cnt FROM recent) AS recent_commits,
        (SELECT rip_number FROM rip_stats ORDER BY commit_count DESC LIMIT 1) AS most_active_rip,
        (SELECT title FROM rip_stats ORDER BY commit_count DESC LIMIT 1) AS most_active_title,
        (SELECT commit_count FROM rip_stats ORDER BY commit_count DESC LIMIT 1) AS most_active_commits
    `);
    const row = results[0];
    return {
      total: Number(row?.total ?? 0),
      active: Number(row?.active ?? 0),
      recentCommits: Number(row?.recent_commits ?? 0),
      mostActiveRip: row?.most_active_rip ?? null,
      mostActiveTitle: row?.most_active_title ?? null,
      mostActiveCommits: Number(row?.most_active_commits ?? 0),
    };
  },
  ['standards-getRIPKPIs'],
  { revalidate: CACHE_REVALIDATE }
);

function getStatusDistributionCached(repo: string | null) {
  return unstable_cache(
    async () => {
      const results = await prisma.$queryRawUnsafe<Array<{ status: string; repo_short: string; count: bigint }>>(
        `WITH base AS (
           SELECT
             COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
             LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) AS repo_short
           FROM eip_snapshots s
           JOIN eips e ON s.eip_id = e.id
           LEFT JOIN repositories r ON s.repository_id = r.id
           WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
             AND (($1::text IS NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) IN ('eips', 'ercs'))
               OR ($1::text IS NOT NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($1)))
           UNION ALL
           SELECT
             COALESCE(NULLIF(rp.status, ''), 'Unknown') AS status,
             'rips' AS repo_short
           FROM rips rp
           WHERE rp.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
             AND ($1::text IS NULL OR LOWER($1::text) = 'rips')
         )
         SELECT status, repo_short, COUNT(*)::bigint AS count
         FROM base
         GROUP BY status, repo_short
         ORDER BY count DESC`,
        repo
      );
      return results.map(r => ({ status: r.status, repo: r.repo_short || 'unknown', count: Number(r.count) }));
    },
    ['standards-getStatusDistribution', repo ?? 'all'],
    { revalidate: CACHE_REVALIDATE }
  )();
}

function getCategoryBreakdownCached(repo: string | null) {
  return unstable_cache(
    async () => {
      const results = await prisma.$queryRawUnsafe<Array<{ category: string; count: bigint }>>(
        `WITH base AS (
           SELECT
             CASE
               WHEN s.category IS NOT NULL AND TRIM(s.category) <> '' THEN s.category
               WHEN TRIM(COALESCE(s.type, '')) <> '' THEN s.type
               ELSE 'Other'
             END AS category
           FROM eip_snapshots s
           JOIN eips e ON s.eip_id = e.id
           LEFT JOIN repositories r ON s.repository_id = r.id
           WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
             AND (($1::text IS NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) IN ('eips', 'ercs'))
               OR ($1::text IS NOT NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($1)))
           UNION ALL
           SELECT
             CASE
               WHEN COALESCE(rp.title, '') ~* '\\mRRC[-\\s]?[0-9]+' OR COALESCE(rp.title, '') ~* '^RRC\\M'
                 THEN 'RRC'
               ELSE 'RIP'
             END AS category
           FROM rips rp
           WHERE rp.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
             AND ($1::text IS NULL OR LOWER($1::text) = 'rips')
         )
         SELECT category, COUNT(*)::bigint AS count
         FROM base
         GROUP BY 1
         ORDER BY count DESC`,
        repo
      );
      return results.map(r => ({ category: r.category, count: Number(r.count) }));
    },
    ['standards-getCategoryBreakdown', repo ?? 'all'],
    { revalidate: CACHE_REVALIDATE }
  )();
}

// ——— Type Breakdown (Standards Track / Meta / Informational) ———
// getCategoryBreakdown folds type into category; this keeps `type` distinct so
// the analytics page can show a "by type" view like v3's /eip?view=type.
function getTypeBreakdownCached(repo: string | null) {
  return unstable_cache(
    async () => {
      const results = await prisma.$queryRawUnsafe<Array<{ type: string; count: bigint }>>(
        `WITH base AS (
           SELECT
             CASE WHEN s.type IS NOT NULL AND TRIM(s.type) <> '' THEN s.type ELSE 'Unknown' END AS type
           FROM eip_snapshots s
           JOIN eips e ON s.eip_id = e.id
           LEFT JOIN repositories r ON s.repository_id = r.id
           WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
             AND (($1::text IS NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) IN ('eips', 'ercs'))
               OR ($1::text IS NOT NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($1)))
           UNION ALL
           SELECT 'Standards Track' AS type
           FROM rips rp
           WHERE rp.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
             AND ($1::text IS NULL OR LOWER($1::text) = 'rips')
         )
         SELECT type, COUNT(*)::bigint AS count
         FROM base GROUP BY 1 ORDER BY count DESC`,
        repo
      );
      return results.map(r => ({ type: r.type, count: Number(r.count) }));
    },
    ['standards-getTypeBreakdown', repo ?? 'all'],
    { revalidate: CACHE_REVALIDATE }
  )();
}

const getStatusMatrixCached = unstable_cache(
  async () => {
    const results = await prisma.$queryRawUnsafe<Array<{ status: string; group_name: string; count: bigint }>>(
      `SELECT s.status,
         CASE WHEN s.category = 'ERC' OR LOWER(SPLIT_PART(r.name, '/', 2)) = 'ercs' THEN 'ERCs' ELSE 'EIPs' END AS group_name,
         COUNT(*)::bigint AS count
       FROM eip_snapshots s
       JOIN eips e ON s.eip_id = e.id
       LEFT JOIN repositories r ON s.repository_id = r.id
       WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
       GROUP BY 1, 2 ORDER BY count DESC`
    );
    return results.map(r => ({ status: r.status, group: r.group_name, count: Number(r.count) }));
  },
  ['standards-getStatusMatrix'],
  { revalidate: CACHE_REVALIDATE }
);

const repoFilterSchema = z.object({
  repo: z.enum(['eips', 'ercs', 'rips']).optional(),
})

const tableInputSchema = z.object({
  repo: z.enum(['eips', 'ercs', 'rips']).optional(),
  status: z.array(z.string()).optional(),
  type: z.array(z.string()).optional(),
  category: z.array(z.string()).optional(),
  yearFrom: z.number().optional(),
  yearTo: z.number().optional(),
  search: z.string().optional(),
  sortBy: z.enum([
    'number', 'title', 'status', 'type', 'category',
    'created_at', 'updated_at', 'days_in_status', 'linked_prs',
  ]).optional().default('number'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.number().optional().default(1),
  pageSize: z.number().optional().default(50),
})

const unifiedDistributionInputSchema = z.object({
  dimension: z.enum(['status', 'category', 'repo']).default('status'),
  /**
   * RIPs are a separate track from EIPs/ERCs, so they're opt-in — mixing them
   * into a status or category breakdown by default skews the counts. Ignored for
   * the `repo` dimension, where the whole point is the EIPs/ERCs/RIPs split.
   */
  includeRips: z.boolean().optional().default(false),
})

const unifiedTableInputSchema = z.object({
  sortBy: z.enum(['github', 'eip', 'title', 'author', 'type', 'category', 'status', 'updated_at']).optional().default('updated_at'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.number().optional().default(1),
  pageSize: z.number().optional().default(25),
  search: z.string().optional(),
  dimension: z.enum(['status', 'category', 'repo']).optional(),
  bucket: z.string().optional(),
  /** See unifiedDistributionInputSchema — kept in sync so cards and table agree. */
  includeRips: z.boolean().optional().default(false),
  columnSearch: z.object({
    eip: z.string().optional(),
    github: z.string().optional(),
    title: z.string().optional(),
    author: z.string().optional(),
    type: z.string().optional(),
    status: z.string().optional(),
    category: z.string().optional(),
    updatedAt: z.string().optional(),
  }).optional(),
})

export const standardsProcedures = {
  // ——— KPIs ———
getKPIs: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {
const results = await prisma.$queryRawUnsafe<Array<{
        total: bigint;
        in_review: bigint;
        finalized: bigint;
        new_this_year: bigint;
      }>>(
        `
        WITH base AS (
          SELECT
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            e.created_at::date AS created_at
          FROM eip_snapshots s
          JOIN eips e ON s.eip_id = e.id
          LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
            AND (($1::text IS NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) IN ('eips', 'ercs'))
              OR ($1::text IS NOT NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($1)))
          UNION ALL
          SELECT
            COALESCE(NULLIF(rp.status, ''), 'Unknown') AS status,
            rp.created_at::date AS created_at
          FROM rips rp
          WHERE rp.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
            AND ($1::text IS NULL OR LOWER($1::text) = 'rips')
        )
        SELECT
          COUNT(*)::bigint AS total,
          COUNT(*) FILTER (WHERE status IN ('Draft', 'Review', 'Last Call'))::bigint AS in_review,
          COUNT(*) FILTER (WHERE status = 'Final')::bigint AS finalized,
          COUNT(*) FILTER (WHERE EXTRACT(YEAR FROM created_at) = EXTRACT(YEAR FROM CURRENT_DATE))::bigint AS new_this_year
        FROM base
      `,
        input.repo ?? null
      );

      const row = results[0];
      return {
        total: Number(row?.total ?? 0),
        inReview: Number(row?.in_review ?? 0),
        finalized: Number(row?.finalized ?? 0),
        newThisYear: Number(row?.new_this_year ?? 0),
      };
    }),

// ——— RIP-specific KPIs ———
getRIPKPIs: publicProcedure
  .handler(async ({ context }) => {
    await checkAPIToken(context.headers);
    return getRIPKPIsCached();
  }),

// ——— Status Distribution (stacked by repo) ———
getStatusDistribution: publicProcedure
  .input(repoFilterSchema)
  .handler(async ({ context, input }) => {
    await checkAPIToken(context.headers);
    return getStatusDistributionCached(input.repo ?? null);
  }),

  // ——— Trends Over Time (standards created per year, by repo) ———
  getCreationTrends: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {
const results = await prisma.$queryRawUnsafe<Array<{
        year: number;
        repo_short: string;
        count: bigint;
      }>>(
        `
        WITH base AS (
          SELECT
            EXTRACT(YEAR FROM e.created_at)::int AS year,
            LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) AS repo_short
          FROM eips e
          JOIN eip_snapshots s ON s.eip_id = e.id
          LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE e.created_at IS NOT NULL
            AND e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
            AND (($1::text IS NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) IN ('eips', 'ercs'))
              OR ($1::text IS NOT NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($1)))
          UNION ALL
          SELECT
            EXTRACT(YEAR FROM rp.created_at)::int AS year,
            'rips' AS repo_short
          FROM rips rp
          WHERE rp.created_at IS NOT NULL
            AND rp.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
            AND ($1::text IS NULL OR LOWER($1::text) = 'rips')
        )
        SELECT year, repo_short, COUNT(*)::bigint AS count
        FROM base
        GROUP BY year, repo_short
        ORDER BY year ASC
      `,
        input.repo ?? null
      );

      return results.map(r => ({
        year: r.year,
        repo: r.repo_short || 'unknown',
        count: Number(r.count),
      }));
    }),

// ——— Category Breakdown ———
getCategoryBreakdown: publicProcedure
  .input(repoFilterSchema)
  .handler(async ({ context, input }) => {
    await checkAPIToken(context.headers);
    return getCategoryBreakdownCached(input.repo ?? null);
  }),

// ——— Type Breakdown ———
getTypeBreakdown: publicProcedure
  .input(repoFilterSchema)
  .handler(async ({ context, input }) => {
    await checkAPIToken(context.headers);
    return getTypeBreakdownCached(input.repo ?? null);
  }),

  // ——— Filter Options (for populating multi-selects) ———
  getFilterOptions: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {
const [statuses, types, categories] = await Promise.all([
        prisma.$queryRawUnsafe<Array<{ value: string }>>(
          `WITH vals AS (
             SELECT DISTINCT COALESCE(NULLIF(s.status, ''), 'Unknown') AS value
             FROM eip_snapshots s
             JOIN eips e ON s.eip_id = e.id
             LEFT JOIN repositories r ON s.repository_id = r.id
             WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
               AND (($1::text IS NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) IN ('eips', 'ercs'))
               OR ($1::text IS NOT NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($1)))
             UNION
             SELECT DISTINCT COALESCE(NULLIF(rp.status, ''), 'Unknown') AS value
             FROM rips rp
             WHERE rp.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
               AND ($1::text IS NULL OR LOWER($1::text) = 'rips')
           )
           SELECT value FROM vals ORDER BY value`,
          input.repo ?? null
        ),
        prisma.$queryRawUnsafe<Array<{ value: string }>>(
          `WITH vals AS (
             SELECT DISTINCT s.type AS value
             FROM eip_snapshots s
             JOIN eips e ON s.eip_id = e.id
             LEFT JOIN repositories r ON s.repository_id = r.id
             WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
               AND (($1::text IS NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) IN ('eips', 'ercs'))
               OR ($1::text IS NOT NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($1)))
               AND s.type IS NOT NULL
             UNION
             SELECT 'RIP' AS value
             WHERE ($1::text IS NULL OR LOWER($1::text) = 'rips')
           )
           SELECT value FROM vals ORDER BY value`,
          input.repo ?? null
        ),
        prisma.$queryRawUnsafe<Array<{ value: string }>>(
          `WITH vals AS (
             SELECT DISTINCT s.category AS value
             FROM eip_snapshots s
             JOIN eips e ON s.eip_id = e.id
             LEFT JOIN repositories r ON s.repository_id = r.id
             WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
               AND (($1::text IS NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) IN ('eips', 'ercs'))
               OR ($1::text IS NOT NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($1)))
               AND s.category IS NOT NULL
             UNION
             SELECT DISTINCT
               CASE
                 WHEN COALESCE(rp.title, '') ~* '\\mRRC[-\\s]?[0-9]+' OR COALESCE(rp.title, '') ~* '^RRC\\M'
                   THEN 'RRC'
                 ELSE 'RIP'
               END AS value
             FROM rips rp
             WHERE rp.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
               AND ($1::text IS NULL OR LOWER($1::text) = 'rips')
           )
           SELECT value FROM vals ORDER BY value`,
          input.repo ?? null
        ),
      ]);

      return {
        statuses: statuses.map(s => s.value),
        types: types.map(t => t.value),
        categories: categories.map(c => c.value),
      };
    }),

  // ——— Main Table (EIPs/ERCs) ———
  getTable: optionalAuthProcedure
    .input(tableInputSchema)
    .handler(async ({ input }) => {
      const { repo, status, type, category, yearFrom, yearTo, search, sortBy, sortDir, page, pageSize } = input;
      const offset = ((page ?? 1) - 1) * (pageSize ?? 50);

      const conditions: string[] = ['1=1'];
      const params: unknown[] = [];
      let paramIdx = 1;

      if (repo) {
        conditions.push(`u.repo_short = LOWER($${paramIdx}::text)`);
        params.push(repo);
        paramIdx++;
      }
      if (status && status.length > 0) {
        conditions.push(`u.status = ANY($${paramIdx}::text[])`);
        params.push(status);
        paramIdx++;
      }
      if (type && type.length > 0) {
        conditions.push(`u.type = ANY($${paramIdx}::text[])`);
        params.push(type);
        paramIdx++;
      }
      if (category && category.length > 0) {
        conditions.push(`u.category = ANY($${paramIdx}::text[])`);
        params.push(category);
        paramIdx++;
      }
      if (yearFrom) {
        conditions.push(`EXTRACT(YEAR FROM u.created_at) >= $${paramIdx}`);
        params.push(yearFrom);
        paramIdx++;
      }
      if (yearTo) {
        conditions.push(`EXTRACT(YEAR FROM u.created_at) <= $${paramIdx}`);
        params.push(yearTo);
        paramIdx++;
      }
      if (search && search.trim()) {
        const raw = search.trim();
        const prefixed = raw.match(/^(eip|erc|rip)[-\s#]*(\d+)$/i);
        const hashNum = raw.match(/^#(\d+)$/);
        if (prefixed) {
          const pRepo = `${prefixed[1].toLowerCase()}s`;
          const pNum = prefixed[2];
          conditions.push(`(
            (u.repo_short = $${paramIdx} AND u.eip_number::text ILIKE $${paramIdx + 1} || '%')
            OR COALESCE(u.title, '') ILIKE '%' || $${paramIdx + 2} || '%'
            OR COALESCE(u.author, '') ILIKE '%' || $${paramIdx + 2} || '%'
          )`);
          params.push(pRepo, pNum, raw);
          paramIdx += 3;
        } else if (hashNum) {
          const pNum = hashNum[1];
          conditions.push(`(
            u.eip_number::text ILIKE $${paramIdx} || '%'
            OR COALESCE(u.title, '') ILIKE '%' || $${paramIdx + 1} || '%'
            OR COALESCE(u.author, '') ILIKE '%' || $${paramIdx + 1} || '%'
          )`);
          params.push(pNum, raw);
          paramIdx += 2;
        } else {
          conditions.push(`(
            u.eip_number::text ILIKE '%' || $${paramIdx} || '%'
            OR COALESCE(u.title, '') ILIKE '%' || $${paramIdx} || '%'
            OR COALESCE(u.author, '') ILIKE '%' || $${paramIdx} || '%'
          )`);
          params.push(raw);
          paramIdx++;
        }
      }

      const whereClause = conditions.join(' AND ');
      const sortMap: Record<string, string> = {
        number: 'u.eip_number',
        title: 'u.title',
        status: 'u.status',
        type: 'u.type',
        category: 'u.category',
        created_at: 'u.created_at',
        updated_at: 'u.updated_at',
        days_in_status: 'u.days_in_status',
        linked_prs: 'u.linked_pr_count',
      };
      const orderCol = sortMap[sortBy ?? 'number'] ?? 'u.eip_number';
      const orderDir = sortDir === 'asc' ? 'ASC' : 'DESC';

      const unifiedCte = `
        WITH rip_repo AS (
          SELECT id FROM repositories WHERE LOWER(SPLIT_PART(name, '/', 2)) = 'rips' LIMIT 1
        ),
        eip_rows AS (
          SELECT
            COALESCE(r.name, 'unknown') AS repo_name,
            LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) AS repo_short,
            e.eip_number,
            e.title,
            e.author,
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.type, ''), 'Unknown') AS type,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            e.created_at::timestamp AS created_at,
            s.updated_at AS updated_at,
            COALESCE(EXTRACT(DAY FROM (NOW() - s.updated_at))::int, 0) AS days_in_status,
            (SELECT COUNT(*)::bigint FROM pull_request_eips pre WHERE pre.eip_number = e.eip_number AND pre.repository_id = s.repository_id) AS linked_pr_count
          FROM eip_snapshots s
          JOIN eips e ON s.eip_id = e.id
          LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
        ),
        rip_rows AS (
          SELECT
            'ethereum/RIPs'::text AS repo_name,
            'rips'::text AS repo_short,
            rp.rip_number AS eip_number,
            rp.title,
            rp.author,
            COALESCE(NULLIF(rp.status, ''), 'Unknown') AS status,
            'RIP'::text AS type,
            CASE
              WHEN COALESCE(rp.title, '') ~* '\\mRRC[-\\s]?[0-9]+' OR COALESCE(rp.title, '') ~* '^RRC\\M' THEN 'RRC'
              ELSE 'RIP'
            END AS category,
            rp.created_at::timestamp AS created_at,
            COALESCE(MAX(rc.commit_date), rp.created_at::timestamp, NOW()) AS updated_at,
            COALESCE(EXTRACT(DAY FROM (NOW() - COALESCE(MAX(rc.commit_date), rp.created_at::timestamp, NOW())))::int, 0) AS days_in_status,
            0::bigint AS linked_pr_count
          FROM rips rp
          LEFT JOIN rip_commits rc ON rc.rip_id = rp.id
          WHERE rp.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
          GROUP BY rp.rip_number, rp.title, rp.author, rp.status, rp.created_at
        ),
        u AS (
          SELECT * FROM eip_rows
          UNION ALL
          SELECT * FROM rip_rows
        )`;

      const countResult = await prisma.$queryRawUnsafe<Array<{ total: bigint }>>(
        `${unifiedCte}
         SELECT COUNT(*)::bigint AS total
         FROM u
         WHERE ${whereClause}`,
        ...params
      );

      const total = Number(countResult[0]?.total ?? 0);
      const limitParam = paramIdx;
      params.push(pageSize ?? 50);
      paramIdx++;
      const offsetParam = paramIdx;
      params.push(offset);

      const rows = await prisma.$queryRawUnsafe<Array<{
        repo_name: string;
        eip_number: number;
        title: string | null;
        author: string | null;
        status: string;
        type: string | null;
        category: string | null;
        created_at: string | null;
        updated_at: string;
        days_in_status: number;
        linked_pr_count: bigint;
      }>>(
        `${unifiedCte}
         SELECT
           u.repo_name,
           u.eip_number,
           u.title,
           u.author,
           u.status,
           u.type,
           u.category,
           TO_CHAR(u.created_at, 'YYYY-MM-DD') AS created_at,
           TO_CHAR(u.updated_at, 'YYYY-MM-DD') AS updated_at,
           u.days_in_status,
           u.linked_pr_count
         FROM u
         WHERE ${whereClause}
         ORDER BY ${orderCol} ${orderDir} NULLS LAST
         LIMIT $${limitParam} OFFSET $${offsetParam}`,
        ...params
      );

      return {
        total,
        page: page ?? 1,
        pageSize: pageSize ?? 50,
        totalPages: Math.ceil(total / (pageSize ?? 50)),
        rows: rows.map((r) => ({
          repo: r.repo_name,
          number: r.eip_number,
          title: r.title,
          author: r.author,
          status: r.status,
          type: r.type,
          category: r.category,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          daysInStatus: r.days_in_status,
          linkedPRs: Number(r.linked_pr_count),
        })),
      };
    }),

  // ——— RIPs Table ———
  getRIPsTable: optionalAuthProcedure
    .input(z.object({
      search: z.string().optional(),
      sortBy: z.enum(['number', 'title', 'status', 'author', 'created_at', 'last_commit', 'commits']).optional().default('number'),
      sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
      page: z.number().optional().default(1),
      pageSize: z.number().optional().default(50),
    }))
    .handler(async ({ input }) => {
const { search, sortBy, sortDir, page, pageSize } = input;
      const offset = ((page ?? 1) - 1) * (pageSize ?? 50);

      const conditions: string[] = ['r.rip_number <> 0'];
      const params: unknown[] = [];
      let paramIdx = 1;

      if (search && search.trim()) {
        conditions.push(`(
          r.rip_number::text ILIKE '%' || $${paramIdx} || '%'
          OR r.title ILIKE '%' || $${paramIdx} || '%'
          OR r.author ILIKE '%' || $${paramIdx} || '%'
        )`);
        params.push(search.trim());
        paramIdx++;
      }

      const whereClause = conditions.join(' AND ');

      const sortMap: Record<string, string> = {
        number: 'r.rip_number',
        title: 'r.title',
        status: 'r.status',
        author: 'r.author',
        created_at: 'r.created_at',
        last_commit: 'last_commit',
        commits: 'commit_count',
      };
      const orderCol = sortMap[sortBy ?? 'number'] ?? 'r.rip_number';
      const orderDir = sortDir === 'asc' ? 'ASC' : 'DESC';

      const countResult = await prisma.$queryRawUnsafe<Array<{ total: bigint }>>(
        `SELECT COUNT(*)::bigint AS total FROM rips r WHERE ${whereClause}`,
        ...params
      );
      const total = Number(countResult[0]?.total ?? 0);

      const limitParam = paramIdx;
      params.push(pageSize ?? 50);
      paramIdx++;
      const offsetParam = paramIdx;
      params.push(offset);

      const rows = await prisma.$queryRawUnsafe<Array<{
        rip_number: number;
        title: string | null;
        status: string | null;
        author: string | null;
        created_at: string | null;
        last_commit: string | null;
        commit_count: bigint;
      }>>(
        `SELECT
          r.rip_number,
          r.title,
          r.status,
          r.author,
          TO_CHAR(r.created_at, 'YYYY-MM-DD') AS created_at,
          TO_CHAR(MAX(rc.commit_date), 'YYYY-MM-DD') AS last_commit,
          COUNT(rc.id)::bigint AS commit_count
        FROM rips r
        LEFT JOIN rip_commits rc ON rc.rip_id = r.id
        WHERE ${whereClause}
        GROUP BY r.rip_number, r.title, r.status, r.author, r.created_at
        ORDER BY ${orderCol} ${orderDir} NULLS LAST
        LIMIT $${limitParam} OFFSET $${offsetParam}`,
        ...params
      );

      return {
        total,
        page: page ?? 1,
        pageSize: pageSize ?? 50,
        totalPages: Math.ceil(total / (pageSize ?? 50)),
        rows: rows.map(r => ({
          number: r.rip_number,
          title: r.title,
          status: r.status,
          author: r.author,
          createdAt: r.created_at,
          lastCommit: r.last_commit,
          commits: Number(r.commit_count),
        })),
      };
    }),

  // ——— RIP Creation Trends (by year, for analytics charts) ———
   getRIPCreationTrends: optionalAuthProcedure
    .handler(async () => {
      const results = await prisma.$queryRawUnsafe<Array<{
        year: number;
        count: bigint;
      }>>(
        `SELECT 
          EXTRACT(YEAR FROM created_at)::int AS year,
          COUNT(*)::bigint AS count
        FROM rips
        WHERE created_at IS NOT NULL
          AND ${EXCLUDE_PLACEHOLDER_RIPS_SQL}
        GROUP BY EXTRACT(YEAR FROM created_at)
        ORDER BY year ASC`
      );

      return results.map(r => ({
        year: r.year,
        repo: 'rips',
        count: Number(r.count),
      }));
    }),


  // ——— RIP Activity Over Time ———
  getRIPActivity: optionalAuthProcedure
    .handler(async () => {
const results = await prisma.$queryRawUnsafe<Array<{
        month: string;
        count: bigint;
      }>>(
        `SELECT
          TO_CHAR(date_trunc('month', commit_date), 'YYYY-MM') AS month,
          COUNT(*)::bigint AS count
        FROM rip_commits
        WHERE commit_date >= '2020-01-01'
        GROUP BY date_trunc('month', commit_date)
        ORDER BY month ASC`
      );

      return results.map(r => ({
        month: r.month,
        count: Number(r.count),
      }));
    }),

// ——— Status × Group Matrix (for homepage) ———
getStatusMatrix: optionalAuthProcedure
  .handler(async ({ context }) => {
    await checkAPIToken(context.headers);
    return getStatusMatrixCached();
  }),

  // ——— Upgrade Impact Snapshot (for homepage) ———
  getUpgradeImpact: optionalAuthProcedure
    .handler(async () => {
const results = await prisma.$queryRawUnsafe<Array<{
        upgrade_name: string;
        slug: string;
        total: bigint;
        finalized: bigint;
        in_review: bigint;
        draft: bigint;
        last_call: bigint;
      }>>(
        `SELECT
          u.name AS upgrade_name,
          u.slug,
          COUNT(*)::bigint AS total,
          COUNT(*) FILTER (WHERE s.status = 'Final')::bigint AS finalized,
          COUNT(*) FILTER (WHERE s.status = 'Review')::bigint AS in_review,
          COUNT(*) FILTER (WHERE s.status = 'Draft')::bigint AS draft,
          COUNT(*) FILTER (WHERE s.status = 'Last Call')::bigint AS last_call
        FROM upgrades u
        JOIN upgrade_composition_current ucc ON ucc.upgrade_id = u.id
        JOIN eips e ON e.eip_number = ucc.eip_number
        JOIN eip_snapshots s ON s.eip_id = e.id
        GROUP BY u.id, u.name, u.slug
        ORDER BY u.id DESC
        LIMIT 6`
      );

      return results.map(r => ({
        name: r.upgrade_name || r.slug,
        slug: r.slug,
        total: Number(r.total),
        finalized: Number(r.finalized),
        inReview: Number(r.in_review),
        draft: Number(r.draft),
        lastCall: Number(r.last_call),
      }));
    }),

  // ——— Monthly Governance Delta (for homepage) ———
  getMonthlyDelta: optionalAuthProcedure
    .input(z.object({
      monthYear: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      const now = new Date();
      const monthYear = input.monthYear
        ?? `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const monthStart = `${monthYear}-01`;
      const monthStartDate = new Date(`${monthStart}T00:00:00.000Z`);
      const nextMonthDate = new Date(Date.UTC(monthStartDate.getUTCFullYear(), monthStartDate.getUTCMonth() + 1, 1));
      const nextMonth = `${nextMonthDate.getUTCFullYear()}-${String(nextMonthDate.getUTCMonth() + 1).padStart(2, '0')}-01`;

      const results = await prisma.$queryRawUnsafe<Array<{
        to_status: string;
        count: bigint;
        latest_changed_at: Date | null;
      }>>(
        `SELECT
          se.to_status,
          COUNT(*)::bigint AS count,
          MAX(se.changed_at) AS latest_changed_at
        FROM eip_status_events se
        WHERE se.changed_at >= $1::date
          AND se.changed_at < $2::date
        GROUP BY se.to_status
        ORDER BY count DESC`,
        monthStart,
        nextMonth
      );

      const items = results.map(r => ({
        status: r.to_status,
        count: Number(r.count),
      }));
      const updatedAt = results.reduce<Date | null>((latest, row) => {
        if (!row.latest_changed_at) return latest;
        if (!latest || row.latest_changed_at > latest) return row.latest_changed_at;
        return latest;
      }, null);

      return {
        items,
        updatedAt: updatedAt?.toISOString() ?? null,
      };
    }),

  // ——— Repo Distribution (for homepage) ———
  // Aligns with Category Breakdown: ethereum/EIPs = by repo, ethereum/ERCs = by category (ERC), ethereum/RIPs = rips table
  getRepoDistribution: optionalAuthProcedure
    .handler(async () => {
// ethereum/EIPs: count by repository (EIPs repo only)
      const eipsResults = await prisma.$queryRawUnsafe<Array<{
        proposals: bigint;
        active_prs: bigint;
        finals: bigint;
      }>>(
        `SELECT
          COUNT(DISTINCT s.eip_id)::bigint AS proposals,
          (SELECT COUNT(*)::bigint FROM pull_requests pr
           JOIN repositories r2 ON pr.repository_id = r2.id
           WHERE pr.state = 'open' AND LOWER(SPLIT_PART(r2.name, '/', 2)) = 'eips')::bigint AS active_prs,
          COUNT(DISTINCT s.eip_id) FILTER (WHERE s.status = 'Final')::bigint AS finals
        FROM eip_snapshots s
        JOIN eips e ON e.id = s.eip_id
        LEFT JOIN repositories r ON s.repository_id = r.id
        WHERE LOWER(SPLIT_PART(r.name, '/', 2)) = 'eips'
          AND e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
          AND r.active = true`
      );

      // ethereum/ERCs: count by category (matches Category Breakdown ERC = 577)
      const ercsResults = await prisma.$queryRawUnsafe<Array<{
        proposals: bigint;
        active_prs: bigint;
        finals: bigint;
      }>>(
        `SELECT
          COUNT(DISTINCT s.eip_id)::bigint AS proposals,
          (SELECT COUNT(*)::bigint FROM pull_requests pr
           JOIN repositories r2 ON pr.repository_id = r2.id
           WHERE pr.state = 'open' AND LOWER(SPLIT_PART(r2.name, '/', 2)) = 'ercs')::bigint AS active_prs,
          COUNT(DISTINCT s.eip_id) FILTER (WHERE s.status = 'Final')::bigint AS finals
        FROM eip_snapshots s
        JOIN eips e ON e.id = s.eip_id
        LEFT JOIN repositories r ON s.repository_id = r.id
        WHERE s.category = 'ERC'
          AND e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
          AND r.id IS NOT NULL`
      );

      // RIPs: from rips table + open PRs from pull_requests (if ethereum/RIPs exists in repositories)
      const ripResults = await prisma.$queryRawUnsafe<Array<{
        proposals: bigint;
        finals: bigint;
        active_prs: bigint;
      }>>(
        `SELECT
          (SELECT COUNT(*)::bigint FROM rips WHERE ${EXCLUDE_PLACEHOLDER_RIPS_SQL})::bigint AS proposals,
          (SELECT COUNT(*) FILTER (WHERE status = 'Final')::bigint FROM rips WHERE ${EXCLUDE_PLACEHOLDER_RIPS_SQL})::bigint AS finals,
          (SELECT COUNT(*)::bigint FROM pull_requests pr
           JOIN repositories r2 ON pr.repository_id = r2.id
           WHERE pr.state = 'open' AND LOWER(SPLIT_PART(r2.name, '/', 2)) = 'rips')::bigint AS active_prs`
      );

      const eips = eipsResults[0];
      const ercs = ercsResults[0];
      const ripRow = ripResults[0];

      const rows: Array<{ repo: string; proposals: number; activePRs: number; finals: number }> = [
        {
          repo: 'ethereum/EIPs',
          proposals: Number(eips?.proposals ?? 0),
          activePRs: Number(eips?.active_prs ?? 0),
          finals: Number(eips?.finals ?? 0),
        },
        {
          repo: 'ethereum/ERCs',
          proposals: Number(ercs?.proposals ?? 0),
          activePRs: Number(ercs?.active_prs ?? 0),
          finals: Number(ercs?.finals ?? 0),
        },
      ];

      const ripProposals = Number(ripRow?.proposals ?? 0);
      if (ripProposals > 0) {
        rows.push({
          repo: 'ethereum/RIPs',
          proposals: ripProposals,
          activePRs: Number(ripRow?.active_prs ?? 0),
          finals: Number(ripRow?.finals ?? 0),
        });
      }

      return rows;
    }),

  // ——— Unified Distribution (EIPs/ERCs + RIPs including RRC) ———
  getUnifiedDistribution: optionalAuthProcedure
    .input(unifiedDistributionInputSchema)
    .handler(async ({ input }) => {
      const field = input.dimension === 'category'
        ? 'category'
        : input.dimension === 'repo'
          ? 'repo_group'
          : 'status';
      // The repo breakdown exists to show the EIPs/ERCs/RIPs split, so the toggle
      // is ignored there — dropping RIPs would silently remove a whole bucket.
      const includeRips = input.dimension === 'repo' || input.includeRips;
      const ripsBranch = includeRips
        ? `
          UNION ALL
          SELECT
            COALESCE(NULLIF(r.status, ''), 'Unknown') AS status,
            CASE
              WHEN COALESCE(r.title, '') ~* '\\mRRC[-\\s]?[0-9]+' OR COALESCE(r.title, '') ~* '^RRC\\M'
                THEN 'RRC'
              ELSE 'RIP'
            END AS category,
            'RIPs'::text AS repo_group
          FROM rips r
          WHERE r.rip_number <> 0`
        : '';
      const results = await prisma.$queryRawUnsafe<Array<{ bucket: string; count: bigint }>>(
        `
        WITH unified AS (
          SELECT
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERCs'
              ELSE 'EIPs'
            END AS repo_group
          FROM eip_snapshots s
          JOIN eips e ON e.id = s.eip_id
          LEFT JOIN repositories r ON r.id = s.repository_id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
            -- Exclude "Moved" tombstones (e.g. EIP-7212 → RIP-7212, EIP-7651 →
            -- ERC-7651): they live in another repo now, and counting the stub
            -- here double-counts / mis-categorizes vs eips.ethereum.org.
            AND COALESCE(NULLIF(s.status, ''), '') <> 'Moved'
          ${ripsBranch}
        )
        SELECT ${field} AS bucket, COUNT(*)::bigint AS count
        FROM unified
        GROUP BY ${field}
        ORDER BY count DESC, bucket ASC
        `
      );

      return results.map((r) => ({
        bucket: r.bucket,
        count: Number(r.count),
      }));
    }),

  // ——— Unified Proposals Table (EIPs/ERCs + RIPs including RRC) ———
  getUnifiedProposals: optionalAuthProcedure
    .input(unifiedTableInputSchema)
    .handler(async ({ input }) => {
      const offset = ((input.page ?? 1) - 1) * (input.pageSize ?? 25);
      const search = input.search?.trim() ?? '';
      const hasSearch = search.length > 0;
      const hasBucket = Boolean(input.dimension && input.bucket);
      // Literal (not a bind param) because it's interpolated into the rip_rows CTE,
      // which is gated to zero rows rather than removed so the UNION keeps its shape.
      // Always TRUE for the repo dimension — see unifiedDistributionInputSchema.
      const ripRowsEnabled = input.dimension === 'repo' || input.includeRips ? 'TRUE' : 'FALSE';
      const bucketField = input.dimension === 'category'
        ? 'category'
        : input.dimension === 'repo'
          ? 'repo_group'
          : 'status';
      const columnSearch = input.columnSearch ?? {};
      const eipSearch = columnSearch.eip?.trim() ?? '';
      const githubSearch = columnSearch.github?.trim() ?? '';
      const titleSearch = columnSearch.title?.trim() ?? '';
      const authorSearch = columnSearch.author?.trim() ?? '';
      const typeSearch = columnSearch.type?.trim() ?? '';
      const statusSearch = columnSearch.status?.trim() ?? '';
      const categorySearch = columnSearch.category?.trim() ?? '';
      const updatedAtSearch = columnSearch.updatedAt?.trim() ?? '';
      const hasEipSearch = eipSearch.length > 0;
      const hasGithubSearch = githubSearch.length > 0;
      const hasTitleSearch = titleSearch.length > 0;
      const hasAuthorSearch = authorSearch.length > 0;
      const hasTypeSearch = typeSearch.length > 0;
      const hasStatusSearch = statusSearch.length > 0;
      const hasCategorySearch = categorySearch.length > 0;
      const hasUpdatedAtSearch = updatedAtSearch.length > 0;

      const sortMap: Record<string, string> = {
        github: 'repo',
        eip: 'number',
        title: 'title',
        author: 'author',
        type: 'type',
        status: 'status',
        category: 'category',
        updated_at: 'updated_at',
      };
      const orderCol = sortMap[input.sortBy ?? 'updated_at'] ?? 'updated_at';
      const orderDir = input.sortDir === 'asc' ? 'ASC' : 'DESC';

      const countResults = await prisma.$queryRawUnsafe<Array<{ total: bigint }>>(
        `
        WITH rip_rows AS (
          SELECT
            r.rip_number AS number,
            r.title,
            r.author,
            'RIP'::text AS type,
            COALESCE(NULLIF(r.status, ''), 'Unknown') AS status,
            CASE
              WHEN COALESCE(r.title, '') ~* '\\mRRC[-\\s]?[0-9]+' OR COALESCE(r.title, '') ~* '^RRC\\M'
                THEN 'RRC'
              ELSE 'RIP'
            END AS category,
            'RIPs'::text AS repo_group,
            'ethereum/RIPs'::text AS repo,
            'RIP'::text AS kind,
            COALESCE(MAX(rc.commit_date), r.created_at, NOW()) AS updated_at
          FROM rips r
          LEFT JOIN rip_commits rc ON rc.rip_id = r.id
          WHERE r.rip_number <> 0 AND ${ripRowsEnabled}
          GROUP BY r.rip_number, r.title, r.author, r.status, r.created_at
        ),
        eip_rows AS (
          SELECT
            e.eip_number AS number,
            e.title,
            e.author,
            COALESCE(NULLIF(s.type, ''), 'Unknown') AS type,
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERCs'
              ELSE 'EIPs'
            END AS repo_group,
            COALESCE(r.name, 'ethereum/EIPs') AS repo,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERC'
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'rips' THEN 'RIP'
              ELSE 'EIP'
            END AS kind,
            COALESCE(s.updated_at, e.created_at, NOW()) AS updated_at
          FROM eip_snapshots s
          JOIN eips e ON e.id = s.eip_id
          LEFT JOIN repositories r ON r.id = s.repository_id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
        ),
        unified AS (
          SELECT * FROM eip_rows
          UNION ALL
          SELECT * FROM rip_rows
        )
        SELECT COUNT(*)::bigint AS total
        FROM unified
        WHERE (($1::boolean = false)
           OR (
             number::text ILIKE '%' || $2 || '%'
             OR COALESCE(title, '') ILIKE '%' || $2 || '%'
             OR COALESCE(author, '') ILIKE '%' || $2 || '%'
             OR COALESCE(type, '') ILIKE '%' || $2 || '%'
             OR status ILIKE '%' || $2 || '%'
             OR category ILIKE '%' || $2 || '%'
             OR repo ILIKE '%' || $2 || '%'
           ))
          AND (($3::boolean = false) OR ${bucketField} = $4::text)
          AND (($5::boolean = false) OR number::text ILIKE '%' || $6 || '%')
          AND (($7::boolean = false) OR repo ILIKE '%' || $8 || '%')
          AND (($9::boolean = false) OR COALESCE(title, '') ILIKE '%' || $10 || '%')
          AND (($11::boolean = false) OR COALESCE(author, '') ILIKE '%' || $12 || '%')
          AND (($13::boolean = false) OR COALESCE(type, '') ILIKE '%' || $14 || '%')
          AND (($15::boolean = false) OR status ILIKE '%' || $16 || '%')
          AND (($17::boolean = false) OR category ILIKE '%' || $18 || '%')
          AND (($19::boolean = false) OR TO_CHAR(updated_at, 'YYYY-MM-DD') ILIKE '%' || $20 || '%')
        `,
        hasSearch,
        search,
        hasBucket,
        input.bucket ?? null,
        hasEipSearch,
        eipSearch,
        hasGithubSearch,
        githubSearch,
        hasTitleSearch,
        titleSearch,
        hasAuthorSearch,
        authorSearch,
        hasTypeSearch,
        typeSearch,
        hasStatusSearch,
        statusSearch,
        hasCategorySearch,
        categorySearch,
        hasUpdatedAtSearch,
        updatedAtSearch
      );

      const total = Number(countResults[0]?.total ?? 0);

      const rows = await prisma.$queryRawUnsafe<Array<{
        number: number;
        title: string | null;
        author: string | null;
        type: string;
        status: string;
        category: string;
        repo: string;
        kind: string;
        updated_at: Date;
      }>>(
        `
        WITH rip_rows AS (
          SELECT
            r.rip_number AS number,
            r.title,
            r.author,
            'RIP'::text AS type,
            COALESCE(NULLIF(r.status, ''), 'Unknown') AS status,
            CASE
              WHEN COALESCE(r.title, '') ~* '\\mRRC[-\\s]?[0-9]+' OR COALESCE(r.title, '') ~* '^RRC\\M'
                THEN 'RRC'
              ELSE 'RIP'
            END AS category,
            'RIPs'::text AS repo_group,
            'ethereum/RIPs'::text AS repo,
            'RIP'::text AS kind,
            COALESCE(MAX(rc.commit_date), r.created_at, NOW()) AS updated_at
          FROM rips r
          LEFT JOIN rip_commits rc ON rc.rip_id = r.id
          WHERE r.rip_number <> 0 AND ${ripRowsEnabled}
          GROUP BY r.rip_number, r.title, r.author, r.status, r.created_at
        ),
        eip_rows AS (
          SELECT
            e.eip_number AS number,
            e.title,
            e.author,
            COALESCE(NULLIF(s.type, ''), 'Unknown') AS type,
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERCs'
              ELSE 'EIPs'
            END AS repo_group,
            COALESCE(r.name, 'ethereum/EIPs') AS repo,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERC'
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'rips' THEN 'RIP'
              ELSE 'EIP'
            END AS kind,
            COALESCE(s.updated_at, e.created_at, NOW()) AS updated_at
          FROM eip_snapshots s
          JOIN eips e ON e.id = s.eip_id
          LEFT JOIN repositories r ON r.id = s.repository_id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
        ),
        unified AS (
          SELECT * FROM eip_rows
          UNION ALL
          SELECT * FROM rip_rows
        )
        SELECT number, title, author, type, status, category, repo, kind, updated_at
        FROM unified
        WHERE (($1::boolean = false)
           OR (
             number::text ILIKE '%' || $2 || '%'
             OR COALESCE(title, '') ILIKE '%' || $2 || '%'
             OR COALESCE(author, '') ILIKE '%' || $2 || '%'
             OR COALESCE(type, '') ILIKE '%' || $2 || '%'
             OR status ILIKE '%' || $2 || '%'
             OR category ILIKE '%' || $2 || '%'
             OR repo ILIKE '%' || $2 || '%'
           ))
          AND (($3::boolean = false) OR ${bucketField} = $4::text)
          AND (($5::boolean = false) OR number::text ILIKE '%' || $6 || '%')
          AND (($7::boolean = false) OR repo ILIKE '%' || $8 || '%')
          AND (($9::boolean = false) OR COALESCE(title, '') ILIKE '%' || $10 || '%')
          AND (($11::boolean = false) OR COALESCE(author, '') ILIKE '%' || $12 || '%')
          AND (($13::boolean = false) OR COALESCE(type, '') ILIKE '%' || $14 || '%')
          AND (($15::boolean = false) OR status ILIKE '%' || $16 || '%')
          AND (($17::boolean = false) OR category ILIKE '%' || $18 || '%')
          AND (($19::boolean = false) OR TO_CHAR(updated_at, 'YYYY-MM-DD') ILIKE '%' || $20 || '%')
        ORDER BY ${orderCol} ${orderDir} NULLS LAST, number DESC
        LIMIT $21 OFFSET $22
        `,
        hasSearch,
        search,
        hasBucket,
        input.bucket ?? null,
        hasEipSearch,
        eipSearch,
        hasGithubSearch,
        githubSearch,
        hasTitleSearch,
        titleSearch,
        hasAuthorSearch,
        authorSearch,
        hasTypeSearch,
        typeSearch,
        hasStatusSearch,
        statusSearch,
        hasCategorySearch,
        categorySearch,
        hasUpdatedAtSearch,
        updatedAtSearch,
        input.pageSize ?? 25,
        offset
      );

      return {
        total,
        page: input.page ?? 1,
        pageSize: input.pageSize ?? 25,
        totalPages: Math.ceil(total / (input.pageSize ?? 25)),
        rows: rows.map((r) => ({
          number: r.number,
          title: r.title,
          author: r.author,
          type: r.type,
          status: r.status,
          category: r.category,
          repo: r.repo,
          kind: r.kind,
          updatedAt: r.updated_at.toISOString(),
        })),
      };
    }),

  // ——— Detailed Unified CSV (distribution metadata + proposal rows) ———
  exportUnifiedDetailedCSV: optionalAuthProcedure
    .input(z.object({
      dimension: z.enum(['status', 'category', 'repo']).default('status'),
      bucket: z.string().optional(),
      search: z.string().optional(),
      /** Mirrors the table's toggle so an export matches what's on screen. */
      includeRips: z.boolean().optional().default(false),
      columnSearch: z.object({
        eip: z.string().optional(),
        github: z.string().optional(),
        title: z.string().optional(),
        author: z.string().optional(),
        type: z.string().optional(),
        status: z.string().optional(),
        category: z.string().optional(),
        updatedAt: z.string().optional(),
      }).optional(),
    }))
    .handler(async ({ input }) => {
      const search = input.search?.trim() ?? '';
      const hasSearch = search.length > 0;
      const hasBucket = Boolean(input.bucket);
      // See getUnifiedProposals — same gating so the CSV matches the on-screen table.
      const ripRowsEnabled = input.dimension === 'repo' || input.includeRips ? 'TRUE' : 'FALSE';
      const columnSearch = input.columnSearch ?? {};
      const eipSearch = columnSearch.eip?.trim() ?? '';
      const githubSearch = columnSearch.github?.trim() ?? '';
      const titleSearch = columnSearch.title?.trim() ?? '';
      const authorSearch = columnSearch.author?.trim() ?? '';
      const typeSearch = columnSearch.type?.trim() ?? '';
      const statusSearch = columnSearch.status?.trim() ?? '';
      const categorySearch = columnSearch.category?.trim() ?? '';
      const updatedAtSearch = columnSearch.updatedAt?.trim() ?? '';
      const hasEipSearch = eipSearch.length > 0;
      const hasGithubSearch = githubSearch.length > 0;
      const hasTitleSearch = titleSearch.length > 0;
      const hasAuthorSearch = authorSearch.length > 0;
      const hasTypeSearch = typeSearch.length > 0;
      const hasStatusSearch = statusSearch.length > 0;
      const hasCategorySearch = categorySearch.length > 0;
      const hasUpdatedAtSearch = updatedAtSearch.length > 0;
      const bucketField = input.dimension === 'category'
        ? 'category'
        : input.dimension === 'repo'
          ? 'repo_group'
          : 'status';

      const summary = await prisma.$queryRawUnsafe<Array<{ bucket: string; count: bigint }>>(
        `
        WITH unified AS (
          SELECT
            e.eip_number AS number,
            e.title,
            e.author,
            COALESCE(NULLIF(s.type, ''), 'Unknown') AS type,
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERCs'
              ELSE 'EIPs'
            END AS repo_group,
            COALESCE(r.name, 'ethereum/EIPs') AS repo,
            COALESCE(s.updated_at, e.created_at, NOW()) AS updated_at
          FROM eip_snapshots s
          JOIN eips e ON e.id = s.eip_id
          LEFT JOIN repositories r ON r.id = s.repository_id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
          UNION ALL
          SELECT
            r.rip_number AS number,
            r.title,
            r.author,
            'RIP'::text AS type,
            COALESCE(NULLIF(r.status, ''), 'Unknown') AS status,
            CASE
              WHEN COALESCE(r.title, '') ~* '\\mRRC[-\\s]?[0-9]+' OR COALESCE(r.title, '') ~* '^RRC\\M'
                THEN 'RRC'
              ELSE 'RIP'
            END AS category,
            'RIPs'::text AS repo_group,
            'ethereum/RIPs'::text AS repo,
            COALESCE(MAX(rc.commit_date), r.created_at, NOW()) AS updated_at
          FROM rips r
          LEFT JOIN rip_commits rc ON rc.rip_id = r.id
          WHERE r.rip_number <> 0 AND ${ripRowsEnabled}
          GROUP BY r.rip_number, r.title, r.author, r.status, r.created_at
        )
        SELECT ${bucketField} AS bucket, COUNT(*)::bigint AS count
        FROM unified
        WHERE (($1::boolean = false)
          OR (
            number::text ILIKE '%' || $2 || '%'
            OR COALESCE(title, '') ILIKE '%' || $2 || '%'
            OR COALESCE(author, '') ILIKE '%' || $2 || '%'
            OR COALESCE(type, '') ILIKE '%' || $2 || '%'
            OR status ILIKE '%' || $2 || '%'
            OR category ILIKE '%' || $2 || '%'
            OR repo ILIKE '%' || $2 || '%'
          ))
          AND (($3::boolean = false) OR ${bucketField} = $4::text)
          AND (($5::boolean = false) OR number::text ILIKE '%' || $6 || '%')
          AND (($7::boolean = false) OR repo ILIKE '%' || $8 || '%')
          AND (($9::boolean = false) OR COALESCE(title, '') ILIKE '%' || $10 || '%')
          AND (($11::boolean = false) OR COALESCE(author, '') ILIKE '%' || $12 || '%')
          AND (($13::boolean = false) OR COALESCE(type, '') ILIKE '%' || $14 || '%')
          AND (($15::boolean = false) OR status ILIKE '%' || $16 || '%')
          AND (($17::boolean = false) OR category ILIKE '%' || $18 || '%')
          AND (($19::boolean = false) OR TO_CHAR(updated_at, 'YYYY-MM-DD') ILIKE '%' || $20 || '%')
        GROUP BY ${bucketField}
        ORDER BY count DESC, bucket ASC
        `,
        hasSearch,
        search,
        hasBucket,
        input.bucket ?? null,
        hasEipSearch,
        eipSearch,
        hasGithubSearch,
        githubSearch,
        hasTitleSearch,
        titleSearch,
        hasAuthorSearch,
        authorSearch,
        hasTypeSearch,
        typeSearch,
        hasStatusSearch,
        statusSearch,
        hasCategorySearch,
        categorySearch,
        hasUpdatedAtSearch,
        updatedAtSearch
      );

      const details = await prisma.$queryRawUnsafe<Array<{
        number: number;
        title: string | null;
        author: string | null;
        type: string;
        status: string;
        category: string;
        repo: string;
        kind: string;
        updated_at: Date;
      }>>(
        `
        WITH rip_rows AS (
          SELECT
            r.rip_number AS number,
            r.title,
            r.author,
            'RIP'::text AS type,
            COALESCE(NULLIF(r.status, ''), 'Unknown') AS status,
            CASE
              WHEN COALESCE(r.title, '') ~* '\\mRRC[-\\s]?[0-9]+' OR COALESCE(r.title, '') ~* '^RRC\\M'
                THEN 'RRC'
              ELSE 'RIP'
            END AS category,
            'ethereum/RIPs'::text AS repo,
            'RIP'::text AS kind,
            COALESCE(MAX(rc.commit_date), r.created_at, NOW()) AS updated_at
          FROM rips r
          LEFT JOIN rip_commits rc ON rc.rip_id = r.id
          WHERE r.rip_number <> 0 AND ${ripRowsEnabled}
          GROUP BY r.rip_number, r.title, r.author, r.status, r.created_at
        ),
        eip_rows AS (
          SELECT
            e.eip_number AS number,
            e.title,
            e.author,
            COALESCE(NULLIF(s.type, ''), 'Unknown') AS type,
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            COALESCE(r.name, 'ethereum/EIPs') AS repo,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERC'
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'rips' THEN 'RIP'
              ELSE 'EIP'
            END AS kind,
            COALESCE(s.updated_at, e.created_at, NOW()) AS updated_at
          FROM eip_snapshots s
          JOIN eips e ON e.id = s.eip_id
          LEFT JOIN repositories r ON r.id = s.repository_id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
        ),
        unified AS (
          SELECT * FROM eip_rows
          UNION ALL
          SELECT * FROM rip_rows
        )
        SELECT number, title, author, type, status, category, repo, kind, updated_at
        FROM unified
        WHERE (($1::boolean = false)
          OR (
            number::text ILIKE '%' || $2 || '%'
            OR COALESCE(title, '') ILIKE '%' || $2 || '%'
            OR status ILIKE '%' || $2 || '%'
            OR category ILIKE '%' || $2 || '%'
            OR repo ILIKE '%' || $2 || '%'
            OR kind ILIKE '%' || $2 || '%'
          ))
          AND (($3::boolean = false) OR ${bucketField} = $4::text)
          AND (($5::boolean = false) OR number::text ILIKE '%' || $6 || '%')
          AND (($7::boolean = false) OR repo ILIKE '%' || $8 || '%')
          AND (($9::boolean = false) OR COALESCE(title, '') ILIKE '%' || $10 || '%')
          AND (($11::boolean = false) OR COALESCE(author, '') ILIKE '%' || $12 || '%')
          AND (($13::boolean = false) OR COALESCE(type, '') ILIKE '%' || $14 || '%')
          AND (($15::boolean = false) OR status ILIKE '%' || $16 || '%')
          AND (($17::boolean = false) OR category ILIKE '%' || $18 || '%')
          AND (($19::boolean = false) OR TO_CHAR(updated_at, 'YYYY-MM-DD') ILIKE '%' || $20 || '%')
        ORDER BY updated_at DESC NULLS LAST, number DESC
        `,
        hasSearch,
        search,
        hasBucket,
        input.bucket ?? null,
        hasEipSearch,
        eipSearch,
        hasGithubSearch,
        githubSearch,
        hasTitleSearch,
        titleSearch,
        hasAuthorSearch,
        authorSearch,
        hasTypeSearch,
        typeSearch,
        hasStatusSearch,
        statusSearch,
        hasCategorySearch,
        categorySearch,
        hasUpdatedAtSearch,
        updatedAtSearch
      );

      const total = summary.reduce((acc, row) => acc + Number(row.count), 0);
      const safe = (v: string | null | undefined) => `"${(v ?? '').replace(/"/g, '""')}"`;

      const lines: string[] = [];
      lines.push('record_type,dimension,bucket,count,percentage,metric_description');
      for (const row of summary) {
        const count = Number(row.count);
        const pct = total > 0 ? ((count * 100) / total).toFixed(2) : '0.00';
        lines.push([
          'summary',
          input.dimension,
          safe(row.bucket),
          count,
          pct,
          safe(`Count of proposals grouped by ${input.dimension}`),
        ].join(','));
      }

      lines.push('');
      lines.push('record_type,proposal_number,title,author,type,status,category,kind,repo,updated_at,metadata_note');
      for (const row of details) {
        lines.push([
          'detail',
          row.number,
          safe(row.title),
          safe(row.author),
          safe(row.type),
          safe(row.status),
          safe(row.category),
          safe(row.kind),
          safe(row.repo),
          safe(row.updated_at.toISOString()),
          safe('Row-level proposal metadata aligned with selected filters'),
        ].join(','));
      }

      const stamp = new Date().toISOString().slice(0, 10);
      return {
        csv: lines.join('\n'),
        filename: `unified-standards-${input.dimension}-${input.bucket ? input.bucket.replace(/\s+/g, '-').toLowerCase() : 'all'}-${stamp}.csv`,
      };
    }),

  // ——— Monthly Status Delta Detailed CSV (per-transition rows matching donut) ———
  exportMonthlyDeltaDetailedCSV: optionalAuthProcedure
    .input(
      z.object({
        monthYear: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      })
    )
    .handler(async ({ input }) => {
      const now = new Date();
      const monthYear =
        input.monthYear ??
        `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const monthStart = `${monthYear}-01`;
      const monthStartDate = new Date(`${monthStart}T00:00:00.000Z`);
      const nextMonthDate = new Date(
        Date.UTC(monthStartDate.getUTCFullYear(), monthStartDate.getUTCMonth() + 1, 1)
      );
      const nextMonth = `${nextMonthDate.getUTCFullYear()}-${String(
        nextMonthDate.getUTCMonth() + 1
      ).padStart(2, '0')}-01`;

      const rows = await prisma.$queryRawUnsafe<
        Array<{
          eip_number: number;
          title: string | null;
          author: string | null;
          repo: string | null;
          from_status: string | null;
          to_status: string;
          changed_at: Date;
        }>
      >(
        `
        SELECT
          e.eip_number AS eip_number,
          e.title AS title,
          e.author AS author,
          COALESCE(r.name, 'ethereum/EIPs') AS repo,
          se.from_status,
          se.to_status,
          se.changed_at
        FROM eip_status_events se
        JOIN eips e ON e.id = se.eip_id
        LEFT JOIN eip_snapshots s ON s.eip_id = e.id
        LEFT JOIN repositories r ON r.id = s.repository_id
        WHERE se.changed_at >= $1::date
          AND se.changed_at < $2::date
        ORDER BY se.to_status ASC, se.changed_at DESC, e.eip_number ASC
        `,
        monthStart,
        nextMonth
      );

      const escapeCsv = (value: string | number | null | undefined) =>
        `"${String(value ?? '').replace(/"/g, '""')}"`;

      const header = [
        'month',
        'eip_number',
        'title',
        'author',
        'repo',
        'from_status',
        'to_status',
        'changed_at_utc',
      ].join(',');

      const body = rows.map((row) =>
        [
          escapeCsv(monthYear),
          row.eip_number,
          escapeCsv(row.title),
          escapeCsv(row.author),
          escapeCsv(row.repo),
          escapeCsv(row.from_status),
          escapeCsv(row.to_status),
          escapeCsv(row.changed_at.toISOString()),
        ].join(',')
      );

      return {
        csv: [header, ...body].join('\n'),
        filename: `monthly-status-delta-${monthYear}.csv`,
      };
    }),

  // ——— CSV Export (EIPs/ERCs) ———
  exportCSV: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      status: z.array(z.string()).optional(),
      type: z.array(z.string()).optional(),
      category: z.array(z.string()).optional(),
    }))
    .handler(async ({ input }) => {
if (input.repo === 'rips') {
        const rows = await prisma.$queryRawUnsafe<Array<{
          rip_number: number;
          title: string | null;
          status: string | null;
          created_at: string | null;
          last_commit_at: string | null;
          commit_count: bigint;
        }>>(
          `SELECT
            r.rip_number,
            r.title,
            r.status,
            TO_CHAR(r.created_at, 'YYYY-MM-DD') AS created_at,
            TO_CHAR(MAX(rc.commit_date), 'YYYY-MM-DD') AS last_commit_at,
            COUNT(rc.id)::bigint AS commit_count
          FROM rips r
          LEFT JOIN rip_commits rc ON rc.rip_id = r.id
          GROUP BY r.rip_number, r.title, r.status, r.created_at
          ORDER BY r.rip_number ASC`
        );

        const header = 'rip_number,title,status,created_at,last_commit_at,commit_count';
        const csvRows = rows.map(r =>
          [r.rip_number, `"${(r.title ?? '').replace(/"/g, '""')}"`, r.status ?? '', r.created_at ?? '', r.last_commit_at ?? '', Number(r.commit_count)].join(',')
        );
        return { csv: [header, ...csvRows].join('\n'), filename: 'rips-standards.csv' };
      }

      // Unified export for "all", repo-scoped export for EIPs/ERCs.
      const rows = await prisma.$queryRawUnsafe<Array<{
        repo: string;
        eip_number: number;
        title: string | null;
        status: string;
        type: string | null;
        category: string | null;
        created_at: string | null;
        updated_at: string;
        linked_prs: bigint;
      }>>(
        `
        WITH eip_rows AS (
          SELECT
            COALESCE(SPLIT_PART(r.name, '/', 2), 'unknown') AS repo,
            e.eip_number,
            e.title,
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.type, ''), 'Unknown') AS type,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            TO_CHAR(e.created_at, 'YYYY-MM-DD') AS created_at,
            TO_CHAR(s.updated_at, 'YYYY-MM-DD') AS updated_at,
            (SELECT COUNT(*)::bigint FROM pull_request_eips pre WHERE pre.eip_number = e.eip_number AND pre.repository_id = s.repository_id) AS linked_prs
          FROM eip_snapshots s
          JOIN eips e ON s.eip_id = e.id
          LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
            AND (
              ($1::text IS NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) IN ('eips', 'ercs'))
              OR ($1::text IS NOT NULL AND LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($1::text))
            )
        ),
        rip_rows AS (
          SELECT
            'rips'::text AS repo,
            rp.rip_number AS eip_number,
            rp.title,
            COALESCE(NULLIF(rp.status, ''), 'Unknown') AS status,
            'RIP'::text AS type,
            CASE
              WHEN COALESCE(rp.title, '') ~* '\\mRRC[-\\s]?[0-9]+' OR COALESCE(rp.title, '') ~* '^RRC\\M' THEN 'RRC'
              ELSE 'RIP'
            END AS category,
            TO_CHAR(rp.created_at, 'YYYY-MM-DD') AS created_at,
            TO_CHAR(COALESCE(MAX(rc.commit_date), rp.created_at::timestamp, NOW()), 'YYYY-MM-DD') AS updated_at,
            0::bigint AS linked_prs
          FROM rips rp
          LEFT JOIN rip_commits rc ON rc.rip_id = rp.id
          WHERE rp.${EXCLUDE_PLACEHOLDER_RIPS_SQL}
            AND ($1::text IS NULL OR LOWER($1::text) = 'rips')
          GROUP BY rp.rip_number, rp.title, rp.status, rp.created_at
        ),
        unified AS (
          SELECT * FROM eip_rows
          UNION ALL
          SELECT * FROM rip_rows
        )
        SELECT repo, eip_number, title, status, type, category, created_at, updated_at, linked_prs
        FROM unified
        WHERE ($2::boolean = false OR status = ANY($3::text[]))
          AND ($4::boolean = false OR type = ANY($5::text[]))
          AND ($6::boolean = false OR category = ANY($7::text[]))
        ORDER BY eip_number ASC
        `,
        input.repo ?? null,
        Boolean(input.status && input.status.length > 0),
        input.status ?? [],
        Boolean(input.type && input.type.length > 0),
        input.type ?? [],
        Boolean(input.category && input.category.length > 0),
        input.category ?? []
      );

      const header = 'repo,number,title,status,type,category,created_at,last_updated_at,linked_prs';
      const csvRows = rows.map(r =>
        [r.repo, r.eip_number, `"${(r.title ?? '').replace(/"/g, '""')}"`, r.status, r.type ?? '', r.category ?? '', r.created_at ?? '', r.updated_at, Number(r.linked_prs)].join(',')
      );

      const repoLabel = input.repo ?? 'all';
      return { csv: [header, ...csvRows].join('\n'), filename: `${repoLabel}-standards.csv` };
    }),

  // ——— Category × Status cross-tab (for dashboard) ———
  getCategoryStatusCrosstab: optionalAuthProcedure
    .handler(async () => {
const results = await prisma.$queryRawUnsafe<Array<{
        category: string; status: string; repo_group: string; count: bigint;
      }>>(`
        SELECT
          COALESCE(NULLIF(s.category, ''), s.type, 'Unknown') AS category,
          s.status,
          CASE
            WHEN s.category = 'ERC' OR LOWER(SPLIT_PART(r.name, '/', 2)) = 'ercs' THEN 'ERCs'
            WHEN LOWER(SPLIT_PART(r.name, '/', 2)) = 'rips' THEN 'RIPs'
            ELSE 'EIPs'
          END AS repo_group,
          COUNT(*)::bigint AS count
        FROM eip_snapshots s
        LEFT JOIN repositories r ON s.repository_id = r.id
        GROUP BY COALESCE(NULLIF(s.category, ''), s.type, 'Unknown'), s.status,
          CASE
            WHEN s.category = 'ERC' OR LOWER(SPLIT_PART(r.name, '/', 2)) = 'ercs' THEN 'ERCs'
            WHEN LOWER(SPLIT_PART(r.name, '/', 2)) = 'rips' THEN 'RIPs'
            ELSE 'EIPs'
          END
        ORDER BY 1, 2
      `);
      return results.map(r => ({
        category: r.category,
        status: r.status,
        repo: r.repo_group,
        count: Number(r.count),
      }));
    }),

  // ——— Status Sub-Distribution (for sub-filter chips when category/repo is selected) ———
  getStatusSubDistribution: optionalAuthProcedure
    .input(z.object({
      dimension: z.enum(['category', 'repo']),
      bucket: z.string(),
    }))
    .handler(async ({ input }) => {
      const bucketField = input.dimension === 'category' ? 'category' : 'repo_group';

      const results = await prisma.$queryRawUnsafe<Array<{ status: string; count: bigint }>>(
        `
        WITH unified AS (
          SELECT
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERCs'
              ELSE 'EIPs'
            END AS repo_group
          FROM eip_snapshots s
          JOIN eips e ON e.id = s.eip_id
          LEFT JOIN repositories r ON r.id = s.repository_id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
          UNION ALL
          SELECT
            COALESCE(NULLIF(rp.status, ''), 'Unknown') AS status,
            CASE
              WHEN COALESCE(rp.title, '') ~* '\\\\mRRC[-\\\\s]?[0-9]+' OR COALESCE(rp.title, '') ~* '^RRC\\\\M'
                THEN 'RRC'
              ELSE 'RIP'
            END AS category,
            'RIPs'::text AS repo_group
          FROM rips rp
          WHERE rp.rip_number <> 0
        )
        SELECT status, COUNT(*)::bigint AS count
        FROM unified
        WHERE ${bucketField} = $1::text
        GROUP BY status
        ORDER BY count DESC
        `,
        input.bucket
      );

      return results.map(r => ({
        status: r.status,
        count: Number(r.count),
      }));
    }),

  // ——— Category Sub-Distribution (for sub-filter chips when status is selected) ———
  getCategorySubDistribution: optionalAuthProcedure
    .input(z.object({
      status: z.string(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{ category: string; count: bigint }>>(
        `
        WITH unified AS (
          SELECT
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category
          FROM eip_snapshots s
          JOIN eips e ON e.id = s.eip_id
          LEFT JOIN repositories r ON r.id = s.repository_id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
          UNION ALL
          SELECT
            COALESCE(NULLIF(rp.status, ''), 'Unknown') AS status,
            CASE
              WHEN COALESCE(rp.title, '') ~* '\\\\mRRC[-\\\\s]?[0-9]+' OR COALESCE(rp.title, '') ~* '^RRC\\\\M'
                THEN 'RRC'
              ELSE 'RIP'
            END AS category
          FROM rips rp
          WHERE rp.rip_number <> 0
        )
        SELECT category, COUNT(*)::bigint AS count
        FROM unified
        WHERE status = $1::text
        GROUP BY category
        ORDER BY count DESC
        `,
        input.status
      );

      return results.map(r => ({
        category: r.category,
        count: Number(r.count),
      }));
    }),

  // ——— Stages Distribution (EIP inclusion stages from upgrade_composition_current) ———

  // ——— Stage Status Sub-Distribution (for sub-filter chips when a stage is selected) ———
  getStageStatusSubDistribution: optionalAuthProcedure
    .input(z.object({
      stage: z.string(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{ status: string; count: bigint }>>(
        `
        WITH stage_eips AS (
          SELECT DISTINCT ucc.eip_number
          FROM upgrade_composition_current ucc
          WHERE LOWER(ucc.bucket) = $1::text
            AND ucc.bucket IS NOT NULL AND TRIM(ucc.bucket) <> ''
        )
        SELECT
          COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
          COUNT(*)::bigint AS count
        FROM stage_eips se
        JOIN eips e ON e.eip_number = se.eip_number
        JOIN eip_snapshots s ON s.eip_id = e.id
        WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
        GROUP BY status
        ORDER BY count DESC
        `,
        input.stage.toLowerCase()
      );

      return results.map(r => ({
        status: r.status,
        count: Number(r.count),
      }));
    }),
  getStagesDistribution: optionalAuthProcedure
    .input(z.object({}))
    .handler(async () => {
      const results = await prisma.$queryRawUnsafe<Array<{ stage: string; count: bigint }>>(
        `
        SELECT
          LOWER(ucc.bucket) AS stage,
          COUNT(DISTINCT ucc.eip_number)::bigint AS count
        FROM upgrade_composition_current ucc
        WHERE ucc.bucket IS NOT NULL AND TRIM(ucc.bucket) <> ''
        GROUP BY LOWER(ucc.bucket)
        ORDER BY
          CASE LOWER(ucc.bucket)
            WHEN 'included' THEN 1
            WHEN 'scheduled' THEN 2
            WHEN 'considered' THEN 3
            WHEN 'proposed' THEN 4
            WHEN 'declined' THEN 5
            ELSE 6
          END
        `
      );

      return results.map(r => ({
        bucket: r.stage,
        count: Number(r.count),
      }));
    }),

  // ——— Stage Proposals (paginated proposals filtered by upgrade inclusion stage) ———
  getStageProposals: optionalAuthProcedure
    .input(z.object({
      stage: z.string().optional(),
      sortBy: z.enum(['eip', 'title', 'author', 'type', 'category', 'status', 'updated_at']).optional().default('updated_at'),
      sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
      page: z.number().optional().default(1),
      pageSize: z.number().optional().default(25),
      columnSearch: z.object({
        eip: z.string().optional(),
        github: z.string().optional(),
        title: z.string().optional(),
        author: z.string().optional(),
        type: z.string().optional(),
        status: z.string().optional(),
        category: z.string().optional(),
        updatedAt: z.string().optional(),
        upgrade: z.string().optional(),
      }).optional(),
    }))
    .handler(async ({ input }) => {
      const offset = ((input.page ?? 1) - 1) * (input.pageSize ?? 25);
      const hasStage = Boolean(input.stage);
      const columnSearch = input.columnSearch ?? {};
      const eipSearch = columnSearch.eip?.trim() ?? '';
      const githubSearch = columnSearch.github?.trim() ?? '';
      const titleSearch = columnSearch.title?.trim() ?? '';
      const authorSearch = columnSearch.author?.trim() ?? '';
      const typeSearch = columnSearch.type?.trim() ?? '';
      const statusSearch = columnSearch.status?.trim() ?? '';
      const categorySearch = columnSearch.category?.trim() ?? '';
      const updatedAtSearch = columnSearch.updatedAt?.trim() ?? '';
      const upgradeSearch = columnSearch.upgrade?.trim() ?? '';
      const hasEipSearch = eipSearch.length > 0;
      const hasGithubSearch = githubSearch.length > 0;
      const hasTitleSearch = titleSearch.length > 0;
      const hasAuthorSearch = authorSearch.length > 0;
      const hasTypeSearch = typeSearch.length > 0;
      const hasStatusSearch = statusSearch.length > 0;
      const hasCategorySearch = categorySearch.length > 0;
      const hasUpdatedAtSearch = updatedAtSearch.length > 0;
      const hasUpgradeSearch = upgradeSearch.length > 0;

      const sortMap: Record<string, string> = {
        eip: 'proposals.number',
        title: 'proposals.title',
        author: 'proposals.author',
        type: 'proposals.type',
        status: 'proposals.status',
        category: 'proposals.category',
        updated_at: 'proposals.updated_at',
      };
      const orderCol = sortMap[input.sortBy ?? 'updated_at'] ?? 'proposals.updated_at';
      const orderDir = input.sortDir === 'asc' ? 'ASC' : 'DESC';

      // Count query
      const countResults = await prisma.$queryRawUnsafe<Array<{ total: bigint }>>(
        `
        WITH stage_eips AS (
          SELECT DISTINCT eip_number, LOWER(bucket) AS stage
          FROM upgrade_composition_current
          WHERE bucket IS NOT NULL AND TRIM(bucket) <> ''
        ),
        proposals AS (
          SELECT
            e.eip_number AS number,
            e.title,
            e.author,
            COALESCE(NULLIF(s.type, ''), 'Unknown') AS type,
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            COALESCE(r.name, 'ethereum/EIPs') AS repo,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERC'
              ELSE 'EIP'
            END AS kind,
            COALESCE(s.updated_at, e.created_at, NOW()) AS updated_at,
            se.stage
          FROM stage_eips se
          JOIN eips e ON e.eip_number = se.eip_number
          JOIN eip_snapshots s ON s.eip_id = e.id
          LEFT JOIN repositories r ON r.id = s.repository_id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
        )
        SELECT COUNT(*)::bigint AS total
        FROM proposals
        LEFT JOIN upgrade_composition_current ucc_c ON ucc_c.eip_number = proposals.number AND LOWER(ucc_c.bucket) = proposals.stage
        LEFT JOIN upgrades u_c ON u_c.id = ucc_c.upgrade_id
        WHERE (($1::boolean = false) OR proposals.stage = $2::text)
          AND (($3::boolean = false) OR proposals.number::text ILIKE '%' || $4 || '%')
          AND (($5::boolean = false) OR proposals.repo ILIKE '%' || $6 || '%')
          AND (($7::boolean = false) OR COALESCE(proposals.title, '') ILIKE '%' || $8 || '%')
          AND (($9::boolean = false) OR COALESCE(proposals.author, '') ILIKE '%' || $10 || '%')
          AND (($11::boolean = false) OR COALESCE(proposals.type, '') ILIKE '%' || $12 || '%')
          AND (($13::boolean = false) OR proposals.status ILIKE '%' || $14 || '%')
          AND (($15::boolean = false) OR proposals.category ILIKE '%' || $16 || '%')
          AND (($17::boolean = false) OR TO_CHAR(proposals.updated_at, 'YYYY-MM-DD') ILIKE '%' || $18 || '%')
          AND (($19::boolean = false) OR COALESCE(u_c.name, '') ILIKE '%' || $20 || '%')
        `,
        hasStage,
        input.stage?.toLowerCase() ?? null,
        hasEipSearch, eipSearch,
        hasGithubSearch, githubSearch,
        hasTitleSearch, titleSearch,
        hasAuthorSearch, authorSearch,
        hasTypeSearch, typeSearch,
        hasStatusSearch, statusSearch,
        hasCategorySearch, categorySearch,
        hasUpdatedAtSearch, updatedAtSearch,
        hasUpgradeSearch, upgradeSearch
      );

      const total = Number(countResults[0]?.total ?? 0);

      // Data query
      const rows = await prisma.$queryRawUnsafe<Array<{
        number: number;
        title: string | null;
        author: string | null;
        type: string;
        status: string;
        category: string;
        repo: string;
        kind: string;
        stage: string;
        upgrade_name: string | null;
        updated_at: Date;
      }>>(
        `
        WITH stage_eips AS (
          SELECT DISTINCT eip_number, LOWER(bucket) AS stage
          FROM upgrade_composition_current
          WHERE bucket IS NOT NULL AND TRIM(bucket) <> ''
        ),
        proposals AS (
          SELECT
            e.eip_number AS number,
            e.title,
            e.author,
            COALESCE(NULLIF(s.type, ''), 'Unknown') AS type,
            COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
            COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
            COALESCE(r.name, 'ethereum/EIPs') AS repo,
            CASE
              WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR s.category = 'ERC' THEN 'ERC'
              ELSE 'EIP'
            END AS kind,
            COALESCE(s.updated_at, e.created_at, NOW()) AS updated_at,
            se.stage
          FROM stage_eips se
          JOIN eips e ON e.eip_number = se.eip_number
          JOIN eip_snapshots s ON s.eip_id = e.id
          LEFT JOIN repositories r ON r.id = s.repository_id
          WHERE e.eip_number NOT IN ${HOMEPAGE_EXCLUDED_EIP_NUMBERS_SQL}
        )
        SELECT proposals.number, proposals.title, proposals.author, proposals.type, proposals.status, proposals.category, proposals.repo, proposals.kind, proposals.stage, COALESCE(u.name, '') AS upgrade_name, proposals.updated_at
        FROM proposals
        LEFT JOIN upgrade_composition_current ucc3 ON ucc3.eip_number = proposals.number AND LOWER(ucc3.bucket) = proposals.stage
        LEFT JOIN upgrades u ON u.id = ucc3.upgrade_id
        WHERE (($1::boolean = false) OR proposals.stage = $2::text)
          AND (($3::boolean = false) OR proposals.number::text ILIKE '%' || $4 || '%')
          AND (($5::boolean = false) OR proposals.repo ILIKE '%' || $6 || '%')
          AND (($7::boolean = false) OR COALESCE(proposals.title, '') ILIKE '%' || $8 || '%')
          AND (($9::boolean = false) OR COALESCE(proposals.author, '') ILIKE '%' || $10 || '%')
          AND (($11::boolean = false) OR COALESCE(proposals.type, '') ILIKE '%' || $12 || '%')
          AND (($13::boolean = false) OR proposals.status ILIKE '%' || $14 || '%')
          AND (($15::boolean = false) OR proposals.category ILIKE '%' || $16 || '%')
          AND (($17::boolean = false) OR TO_CHAR(proposals.updated_at, 'YYYY-MM-DD') ILIKE '%' || $18 || '%')
          AND (($19::boolean = false) OR COALESCE(u.name, '') ILIKE '%' || $20 || '%')
        ORDER BY ${orderCol} ${orderDir} NULLS LAST, proposals.number DESC
        LIMIT $21 OFFSET $22
        `,
        hasStage,
        input.stage?.toLowerCase() ?? null,
        hasEipSearch, eipSearch,
        hasGithubSearch, githubSearch,
        hasTitleSearch, titleSearch,
        hasAuthorSearch, authorSearch,
        hasTypeSearch, typeSearch,
        hasStatusSearch, statusSearch,
        hasCategorySearch, categorySearch,
        hasUpdatedAtSearch, updatedAtSearch,
        hasUpgradeSearch, upgradeSearch,
        input.pageSize ?? 25,
        offset
      );

      return {
        total,
        page: input.page ?? 1,
        pageSize: input.pageSize ?? 25,
        totalPages: Math.ceil(total / (input.pageSize ?? 25)),
        rows: rows.map(r => ({
          number: r.number,
          title: r.title,
          author: r.author,
          type: r.type,
          status: r.status,
          category: r.category,
          repo: r.repo,
          kind: r.kind,
          stage: r.stage,
          upgradeName: r.upgrade_name || null,
          updatedAt: r.updated_at.toISOString(),
        })),
      };
    }),
};
