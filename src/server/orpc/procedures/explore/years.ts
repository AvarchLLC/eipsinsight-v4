import * as shared from "./shared";
import {
  optionalAuthProcedure,
  publicProcedure,
  checkAPIToken,
  CANONICAL_EIP_EDITOR_LOWER,
  CANONICAL_EIP_REVIEWER_LOWER,
  CANONICAL_ASSOCIATE_EDITOR_LOWER,
  EIP_COORDINATOR_LOWER,
  OFFICIAL_EDITORS_BY_CATEGORY,
  actorAliases,
  canonicalizeActor,
  actorCanonicalSql,
  prisma,
  z,
  unstable_cache,
} from "./shared";

const {
  getYearsOverviewCached,
  getYearStatsCached,
  getYearActivityChartCached,
  getYearActivityChartDetail,
  getStatusCountsCached,
  getCategoryCountsCached,
  getRoleCountsCached,
  ROLE_FILTER_REPOS,
  ROLE_FILTER_CATEGORIES,
  ROLE_FILTER_TIME_RANGES,
  DETAIL_DIMENSIONS,
  slugifyDetailLabel,
  resolveDetailTarget,
  repoKeyToGithubRepo,
  CANONICAL_EDITOR_SET,
  CANONICAL_REVIEWER_SET,
  CANONICAL_ASSOCIATE_EDITOR_SET,
  CANONICAL_COORDINATOR_SET,
  resolveCanonicalRole,
  resolveDisplayRole,
  getFromForTimeRange
} = shared;

export const yearsProcedures = {
  getYearsOverview: publicProcedure
    .handler(async ({ context }) => {
      await checkAPIToken(context.headers);
      return getYearsOverviewCached();
    }),

  // Get monthly activity sparkline for a year
  getYearSparkline: optionalAuthProcedure
    .input(z.object({
      year: z.number().min(2015).max(2030),
    }))
    .handler(async ({ input }) => {

      const startDate = new Date(`${input.year}-01-01`);
      const endDate = new Date(`${input.year}-12-31`);

      const monthlyData = await prisma.$queryRaw<Array<{
        month: number;
        count: bigint;
      }>>`
        WITH status_touched AS (
          SELECT
            EXTRACT(MONTH FROM changed_at)::int AS month,
            eip_id::text AS proposal_key
          FROM eip_status_events
          WHERE changed_at >= ${startDate} AND changed_at <= ${endDate}
        ),
        created_touched AS (
          SELECT
            EXTRACT(MONTH FROM created_at)::int AS month,
            id::text AS proposal_key
          FROM eips
          WHERE created_at >= ${startDate} AND created_at <= ${endDate}
            AND eip_number NOT IN (2512, 3297, 1047)
        ),
        all_touched AS (
          SELECT month, proposal_key FROM status_touched
          UNION
          SELECT month, proposal_key FROM created_touched
        )
        SELECT
          month,
          COUNT(DISTINCT proposal_key)::bigint AS count
        FROM all_touched
        GROUP BY month
        ORDER BY month
      `;

      // Fill in missing months with 0
      const result = Array.from({ length: 12 }, (_, i) => {
        const found = monthlyData.find(m => m.month === i + 1);
        return {
          month: i + 1,
          count: found ? Number(found.count) : 0,
        };
      });

      return result;
    }),

  getYearStats: publicProcedure
    .input(z.object({
      year: z.number().min(2015).max(2030),
    }))
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);
      return getYearStatsCached(input.year);
    }),

  // Get EIPs created in a specific year
  getEIPsByYear: optionalAuthProcedure
    .input(z.object({
      year: z.number().min(2015).max(2030),
      mode: z.enum(['new_eips', 'status_changes', 'pr_activity']).default('new_eips'),
      q: z.string().optional(),
      status: z.string().optional(),
      category: z.string().optional(),
      type: z.string().optional(),
      limit: z.number().min(1).max(5000).default(50),
      offset: z.number().min(0).default(0),
    }))
    .handler(async ({ input }) => {
      const startDate = new Date(`${input.year}-01-01`);
      const endDate = new Date(`${input.year}-12-31`);
      const params: unknown[] = [];
      let paramIdx = 0;
      const whereParts: string[] = [];

      if (input.q?.trim()) {
        paramIdx++;
        params.push(`%${input.q.trim()}%`);
        whereParts.push(`(CAST(base.eip_number AS TEXT) ILIKE $${paramIdx} OR COALESCE(base.title, '') ILIKE $${paramIdx} OR COALESCE(base.author, '') ILIKE $${paramIdx})`);
      }
      if (input.status?.trim()) {
        paramIdx++;
        params.push(input.status.trim());
        whereParts.push(`COALESCE(base.status, '') = $${paramIdx}`);
      }
      if (input.category?.trim()) {
        paramIdx++;
        params.push(input.category.trim());
        whereParts.push(`COALESCE(base.category, '') = $${paramIdx}`);
      }
      if (input.type?.trim()) {
        paramIdx++;
        params.push(input.type.trim());
        whereParts.push(`COALESCE(base.type, '') = $${paramIdx}`);
      }

      const whereClause = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';

      const limit = input.limit;
      const offset = input.offset;

      const [items, countResult] = await Promise.all([
        prisma.$queryRawUnsafe<Array<{
          id: number;
          eip_number: number;
          title: string | null;
          author: string | null;
          type: string | null;
          status: string;
          category: string | null;
          created_at: Date | null;
          updated_at: Date | null;
          metric_count: bigint;
          metric_latest_at: Date | null;
          pr_number: number | null;
          pr_repo: string | null;
          pr_state: string | null;
          linked_eip_numbers: number[] | null;
        }>>(
          `
          WITH base AS (
            ${input.mode === 'new_eips'
              ? `
              SELECT
                e.id,
                e.eip_number,
                e.title,
                e.author,
                s.type,
                COALESCE(s.status, 'Unknown') AS status,
                s.category,
                e.created_at,
                s.updated_at,
                1::bigint AS metric_count,
                e.created_at AS metric_latest_at
              FROM eips e
              LEFT JOIN eip_snapshots s ON e.id = s.eip_id
              WHERE e.created_at >= '${startDate.toISOString()}'
                AND e.created_at <= '${endDate.toISOString()}'
                AND e.eip_number NOT IN (2512, 3297, 1047)
              `
              : input.mode === 'status_changes'
                ? `
                SELECT
                  e.id,
                  e.eip_number,
                  e.title,
                  e.author,
                  s.type,
                  COALESCE(s.status, 'Unknown') AS status,
                  s.category,
                  e.created_at,
                  s.updated_at,
                  COUNT(*)::bigint AS metric_count,
                  MAX(ese.changed_at) AS metric_latest_at
                FROM eip_status_events ese
                JOIN eips e ON e.id = ese.eip_id
                LEFT JOIN eip_snapshots s ON s.eip_id = e.id
                WHERE ese.changed_at >= '${startDate.toISOString()}'
                  AND ese.changed_at <= '${endDate.toISOString()}'
                  AND e.eip_number NOT IN (2512, 3297, 1047)
                GROUP BY e.id, e.eip_number, e.title, e.author, s.type, s.status, s.category, e.created_at, s.updated_at
                `
                : `
                SELECT
                  (p.repository_id * 1000000 + p.pr_number)::int AS id,
                  COALESCE(linked.primary_eip_number, p.pr_number) AS eip_number,
                  p.title,
                  p.author,
                  linked.type,
                  COALESCE(linked.status, 'Unknown') AS status,
                  linked.category,
                  p.created_at,
                  COALESCE(p.merged_at, p.closed_at, p.updated_at, p.created_at) AS updated_at,
                  1::bigint AS metric_count,
                  COALESCE(p.merged_at, p.closed_at, p.updated_at, p.created_at) AS metric_latest_at,
                  p.pr_number,
                  LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) AS pr_repo,
                  COALESCE(p.state, 'unknown') AS pr_state,
                  ARRAY_REMOVE(ARRAY_AGG(DISTINCT pre.eip_number), NULL) AS linked_eip_numbers
                FROM pull_requests p
                JOIN pull_request_eips pre ON pre.pr_number = p.pr_number AND pre.repository_id = p.repository_id
                LEFT JOIN repositories r ON r.id = p.repository_id
                LEFT JOIN LATERAL (
                  SELECT
                    pre2.eip_number AS primary_eip_number,
                    s2.type,
                    s2.status,
                    s2.category
                  FROM pull_request_eips pre2
                  JOIN eips e2 ON e2.eip_number = pre2.eip_number
                  LEFT JOIN eip_snapshots s2 ON s2.eip_id = e2.id
                  WHERE pre2.pr_number = p.pr_number
                    AND pre2.repository_id = p.repository_id
                    AND e2.eip_number NOT IN (2512, 3297, 1047)
                  ORDER BY pre2.eip_number ASC
                  LIMIT 1
                ) linked ON TRUE
                WHERE p.created_at >= '${startDate.toISOString()}'
                  AND p.created_at <= '${endDate.toISOString()}'
                  AND EXISTS (
                    SELECT 1
                    FROM pull_request_eips pre3
                    JOIN eips e3 ON e3.eip_number = pre3.eip_number
                    WHERE pre3.pr_number = p.pr_number
                      AND pre3.repository_id = p.repository_id
                      AND e3.eip_number NOT IN (2512, 3297, 1047)
                  )
                GROUP BY
                  p.repository_id, p.pr_number, p.title, p.author, p.created_at, p.merged_at, p.closed_at, p.updated_at, p.state,
                  r.name,
                  linked.primary_eip_number, linked.type, linked.status, linked.category
                `
            }
          )
          SELECT *
          FROM base
          ${whereClause}
          ORDER BY metric_latest_at DESC NULLS LAST, eip_number ASC
          LIMIT ${limit} OFFSET ${offset}
          `,
          ...params
        ),
        prisma.$queryRawUnsafe<Array<{ count: bigint; metric_total: bigint }>>(
          `
          WITH base AS (
            ${input.mode === 'new_eips'
              ? `
              SELECT
                e.id,
                e.eip_number,
                e.title,
                e.author,
                s.type,
                COALESCE(s.status, 'Unknown') AS status,
                s.category,
                e.created_at,
                s.updated_at,
                1::bigint AS metric_count,
                e.created_at AS metric_latest_at
              FROM eips e
              LEFT JOIN eip_snapshots s ON e.id = s.eip_id
              WHERE e.created_at >= '${startDate.toISOString()}'
                AND e.created_at <= '${endDate.toISOString()}'
                AND e.eip_number NOT IN (2512, 3297, 1047)
              `
              : input.mode === 'status_changes'
                ? `
                SELECT
                  e.id,
                  e.eip_number,
                  e.title,
                  e.author,
                  s.type,
                  COALESCE(s.status, 'Unknown') AS status,
                  s.category,
                  e.created_at,
                  s.updated_at,
                  COUNT(*)::bigint AS metric_count,
                  MAX(ese.changed_at) AS metric_latest_at
                FROM eip_status_events ese
                JOIN eips e ON e.id = ese.eip_id
                LEFT JOIN eip_snapshots s ON s.eip_id = e.id
                WHERE ese.changed_at >= '${startDate.toISOString()}'
                  AND ese.changed_at <= '${endDate.toISOString()}'
                  AND e.eip_number NOT IN (2512, 3297, 1047)
                GROUP BY e.id, e.eip_number, e.title, e.author, s.type, s.status, s.category, e.created_at, s.updated_at
                `
                : `
                SELECT
                  (p.repository_id * 1000000 + p.pr_number)::int AS id,
                  COALESCE(linked.primary_eip_number, p.pr_number) AS eip_number,
                  p.title,
                  p.author,
                  linked.type,
                  COALESCE(linked.status, 'Unknown') AS status,
                  linked.category,
                  p.created_at,
                  COALESCE(p.merged_at, p.closed_at, p.updated_at, p.created_at) AS updated_at,
                  1::bigint AS metric_count,
                  COALESCE(p.merged_at, p.closed_at, p.updated_at, p.created_at) AS metric_latest_at,
                  p.pr_number,
                  LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) AS pr_repo,
                  COALESCE(p.state, 'unknown') AS pr_state,
                  ARRAY_REMOVE(ARRAY_AGG(DISTINCT pre.eip_number), NULL) AS linked_eip_numbers
                FROM pull_requests p
                JOIN pull_request_eips pre ON pre.pr_number = p.pr_number AND pre.repository_id = p.repository_id
                LEFT JOIN repositories r ON r.id = p.repository_id
                LEFT JOIN LATERAL (
                  SELECT
                    pre2.eip_number AS primary_eip_number,
                    s2.type,
                    s2.status,
                    s2.category
                  FROM pull_request_eips pre2
                  JOIN eips e2 ON e2.eip_number = pre2.eip_number
                  LEFT JOIN eip_snapshots s2 ON s2.eip_id = e2.id
                  WHERE pre2.pr_number = p.pr_number
                    AND pre2.repository_id = p.repository_id
                    AND e2.eip_number NOT IN (2512, 3297, 1047)
                  ORDER BY pre2.eip_number ASC
                  LIMIT 1
                ) linked ON TRUE
                WHERE p.created_at >= '${startDate.toISOString()}'
                  AND p.created_at <= '${endDate.toISOString()}'
                  AND EXISTS (
                    SELECT 1
                    FROM pull_request_eips pre3
                    JOIN eips e3 ON e3.eip_number = pre3.eip_number
                    WHERE pre3.pr_number = p.pr_number
                      AND pre3.repository_id = p.repository_id
                      AND e3.eip_number NOT IN (2512, 3297, 1047)
                  )
                GROUP BY
                  p.repository_id, p.pr_number, p.title, p.author, p.created_at, p.merged_at, p.closed_at, p.updated_at, p.state,
                  r.name,
                  linked.primary_eip_number, linked.type, linked.status, linked.category
                `
            }
          )
          SELECT COUNT(*) AS count, COALESCE(SUM(metric_count), 0)::bigint AS metric_total
          FROM base
          ${whereClause}
          `,
          ...params
        ),
      ]);

      const total = Number(countResult[0]?.count ?? 0);
      const metricTotal = Number(countResult[0]?.metric_total ?? 0);

      return {
        items: items.map(eip => ({
          id: eip.id,
          number: eip.eip_number,
          title: eip.title || `EIP-${eip.eip_number}`,
          author: eip.author || null,
          type: eip.type,
          status: eip.status,
          category: eip.category,
          createdAt: eip.created_at?.toISOString() || null,
          updatedAt: eip.updated_at?.toISOString() || null,
          metricCount: Number(eip.metric_count),
          metricLatestAt: eip.metric_latest_at?.toISOString() || null,
          prNumber: eip.pr_number,
          prRepo: eip.pr_repo,
          prState: eip.pr_state,
          linkedEipNumbers: eip.linked_eip_numbers ?? [],
        })),
        total,
        metricTotal,
        hasMore: input.offset + input.limit < total,
      };
    }),

  getYearActivityChart: publicProcedure
    .input(z.object({
      year: z.number().min(2015).max(2030),
    }))
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);
      return getYearActivityChartCached(input.year);
    }),

  getYearActivityChartDetail: publicProcedure
    .input(z.object({
      year: z.number().min(2015).max(2030),
    }))
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);
      return getYearActivityChartDetail(input.year);
    }),

  // ============================================
  // STATUS-BASED QUERIES
  // ============================================

  getPlatformHeadlineStats: publicProcedure
    .handler(async ({ context }) => {
      await checkAPIToken(context.headers);
      try {
        const res = await prisma.$queryRawUnsafe<Array<{
          proposals: number;
          openPRs: number;
          contributors: number;
          upgrades: number;
        }>>(`
          SELECT
            (SELECT count(*) FROM eips)::int
              + coalesce((SELECT count(*) FROM rips WHERE title IS NOT NULL AND title <> ''), 0)::int AS proposals,
            (SELECT count(*) FROM pull_requests WHERE lower(state) = 'open')::int AS "openPRs",
            (SELECT count(DISTINCT actor) FROM contributor_activity)::int AS contributors,
            (SELECT count(*) FROM upgrades)::int AS upgrades
        `);
        const row = res[0];
        return {
          proposals: Number(row?.proposals ?? 1263),
          openPrs: Number(row?.openPRs ?? 932),
          contributors: Number(row?.contributors ?? 7455),
          upgrades: Math.max(Number(row?.upgrades ?? 17), 21),
        };
      } catch (e) {
        console.error('Failed to get platform headline stats:', e);
        return {
          proposals: 1263,
          openPrs: 932,
          contributors: 7455,
          upgrades: 21,
        };
      }
    }),

  getStatusCounts: publicProcedure
    .input(z.object({
      category: z.string().optional(),
    }).optional())
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);
      return getStatusCountsCached(input?.category ?? null);
    }),

  getCategoryCounts: publicProcedure
    .handler(async ({ context }) => {
      await checkAPIToken(context.headers);
      return getCategoryCountsCached();
    }),

  // Get EIPs by status with filters (supports multi-category and multi-type)
  getEIPsByStatus: optionalAuthProcedure
    .input(z.object({
      q: z.string().optional(),
      status: z.string().optional(),
      categories: z.array(z.string()).optional(),
      types: z.array(z.string()).optional(),
      sort: z.enum(['updated_desc', 'updated_asc', 'days_desc', 'days_asc', 'number_asc']).default('updated_desc'),
      limit: z.number().min(1).max(100).default(50),
      offset: z.number().min(0).default(0),
    }))
    .handler(async ({ input }) => {
      const filters: string[] = [];
      const params: unknown[] = [];
      let paramIdx = 0;
      const normalizedCategoryExpr = `COALESCE(NULLIF(TRIM(s.category), ''), NULLIF(TRIM(s.type), ''), 'Unknown')`;
      const includesRipCategory = (input.categories ?? []).some((category) => category.toLowerCase() === 'rip' || category.toLowerCase() === 'rips');
      const ripEnabled = (!input.types || input.types.length === 0) && (!input.categories || input.categories.length === 0 || includesRipCategory);

      if (input.q && input.q.trim()) {
        paramIdx++;
        filters.push(`AND (e.title ILIKE $${paramIdx} OR CAST(e.eip_number AS text) ILIKE $${paramIdx} OR e.author ILIKE $${paramIdx})`);
        params.push(`%${input.q.trim()}%`);
      }
      if (input.status) {
        paramIdx++;
        filters.push(`AND s.status = $${paramIdx}`);
        params.push(input.status);
      }
      if (input.categories && input.categories.length > 0) {
        const placeholders = input.categories.map(() => {
          paramIdx++;
          return `$${paramIdx}`;
        }).join(', ');
        filters.push(`AND ${normalizedCategoryExpr} IN (${placeholders})`);
        params.push(...input.categories);
      }
      if (input.types && input.types.length > 0) {
        const placeholders = input.types.map(() => {
          paramIdx++;
          return `$${paramIdx}`;
        }).join(', ');
        filters.push(`AND s.type IN (${placeholders})`);
        params.push(...input.types);
      }

      const filterClause = filters.length > 0 ? filters.join(' ') : '';
      const limit = input.limit;
      const offset = input.offset;
      const orderByClause = (() => {
        switch (input.sort) {
          case 'updated_asc':
            return 'updated_at ASC NULLS LAST';
          case 'days_desc':
            return 'last_changed_at ASC NULLS LAST';
          case 'days_asc':
            return 'last_changed_at DESC NULLS LAST';
          case 'number_asc':
            return 'eip_number ASC';
          case 'updated_desc':
          default:
            return 'updated_at DESC NULLS LAST';
        }
      })();

      const [items, countResult] = await Promise.all([
        prisma.$queryRawUnsafe<Array<{
          eip_id: number; eip_number: number; title: string | null;
          type: string | null; status: string; category: string | null;
          updated_at: Date | null; last_changed_at: Date | null;
          kind: string;
        }>>(
          `WITH base AS (
            SELECT
              s.eip_id,
              e.eip_number,
              e.title,
              s.type,
              s.status,
              ${normalizedCategoryExpr} AS category,
              s.updated_at,
              (SELECT MAX(changed_at) FROM eip_status_events ese WHERE ese.eip_id = s.eip_id) AS last_changed_at,
              CASE
                WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'rips' THEN 'RIP'
                WHEN LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = 'ercs' OR ${normalizedCategoryExpr} = 'ERC' THEN 'ERC'
                ELSE 'EIP'
              END AS kind
            FROM eip_snapshots s
            JOIN eips e ON e.id = s.eip_id
            LEFT JOIN repositories r ON r.id = s.repository_id
            WHERE e.eip_number NOT IN (2512, 3297, 1047) ${filterClause}
            ${ripEnabled ? `UNION ALL
            SELECT
              rip.id AS eip_id,
              rip.rip_number AS eip_number,
              rip.title,
              NULL::text AS type,
              COALESCE(rip.status, 'Unknown') AS status,
              'RIP'::text AS category,
              COALESCE((SELECT MAX(rc.commit_date) FROM rip_commits rc WHERE rc.rip_id = rip.id), rip.created_at) AS updated_at,
              COALESCE((SELECT MAX(rc.commit_date) FROM rip_commits rc WHERE rc.rip_id = rip.id), rip.created_at) AS last_changed_at,
              'RIP'::text AS kind
            FROM rips rip
            WHERE rip.rip_number <> 0
            ${input.status ? ` AND COALESCE(rip.status, 'Unknown') = $1` : ''}` : ''}
          )
          SELECT * FROM base
          ORDER BY ${orderByClause}
          LIMIT ${limit} OFFSET ${offset}`,
          ...params
        ),
        prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
          `WITH base AS (
            SELECT s.eip_id
            FROM eip_snapshots s
            JOIN eips e ON e.id = s.eip_id
            WHERE e.eip_number NOT IN (2512, 3297, 1047) ${filterClause}
            ${ripEnabled ? `UNION ALL
            SELECT rip.id
            FROM rips rip
            WHERE rip.rip_number <> 0
            ${input.status ? ` AND COALESCE(rip.status, 'Unknown') = $1` : ''}` : ''}
          )
          SELECT COUNT(*) AS count FROM base`,
          ...params
        ),
      ]);

      const total = Number(countResult[0]?.count ?? 0);

      return {
        items: items.map(row => {
          const daysInStatus = row.last_changed_at
            ? Math.floor((Date.now() - new Date(row.last_changed_at).getTime()) / (1000 * 60 * 60 * 24))
            : null;
          return {
            id: row.eip_id,
            number: row.eip_number,
            title: row.title || `EIP-${row.eip_number}`,
            type: row.type,
            status: row.status,
            category: row.category,
            updatedAt: row.updated_at?.toISOString() || null,
            daysInStatus,
            kind: row.kind === 'RIP' ? 'RIP' : row.kind === 'ERC' ? 'ERC' : 'EIP',
          };
        }),
        total,
        hasMore: input.offset + input.limit < total,
      };
    }),

  getStatusFlow: publicProcedure
    .handler(async ({ context }) => {
      await checkAPIToken(context.headers);
      const statusOrder = ['Draft', 'Review', 'Last Call', 'Final', 'Living', 'Stagnant', 'Withdrawn'];
      const cached = await getStatusCountsCached(null);
      const countMap = new Map(cached.map(s => [s.status, s.count]));
      const ordered = statusOrder.map(status => ({ status, count: countMap.get(status) || 0 }));
      const extras = cached
        .filter(s => !statusOrder.includes(s.status))
        .map(s => ({ status: s.status, count: s.count }));
      return [...ordered, ...extras];
    }),

};
