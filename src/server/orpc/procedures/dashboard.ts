/**
 * Batch procedures to reduce parallel RPC calls and DB connections.
 * One page load = one request = one serverless instance = one connection.
 */
import { os, checkAPIToken, type Ctx } from './types'
import { prisma } from '@/lib/prisma'
import * as z from 'zod'
import { getLifecycleDataCached, getStandardsCompositionCached } from './analytics'

const repoFilterSchema = z.object({
  repo: z.enum(['eips', 'ercs', 'rips']).optional(),
})

export const dashboardProcedures = {
  /** Batch: KPIs, crosstab, status dist, category breakdown, status flow, repo dist, monthly delta, upgrade impact, decision velocity, RIP KPIs */
  getDashboardOverview: os
    .$context<Ctx>()
    .input(repoFilterSchema)
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);
      const repo = input.repo ?? null;

      try {
      // Run in batches to avoid exhausting DB connection pool (max ~4 concurrent)
      const [kpisRes, crosstabRes, statusDistRes, categoryBreakdownRes, freshnessRes] = await Promise.all([
        prisma.$queryRawUnsafe<Array<{ total: bigint; in_review: bigint; finalized: bigint; new_this_year: bigint }>>(
          `SELECT COUNT(*)::bigint AS total,
            COUNT(*) FILTER (WHERE s.status IN ('Draft', 'Review', 'Last Call'))::bigint AS in_review,
            COUNT(*) FILTER (WHERE s.status = 'Final')::bigint AS finalized,
            COUNT(*) FILTER (WHERE EXTRACT(YEAR FROM e.created_at) = EXTRACT(YEAR FROM CURRENT_DATE))::bigint AS new_this_year
          FROM eip_snapshots s JOIN eips e ON s.eip_id = e.id LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))`,
          repo
        ),
        prisma.$queryRawUnsafe<Array<{ category: string; status: string; repo_group: string; count: bigint }>>(
          `SELECT COALESCE(NULLIF(s.category, ''), s.type, 'Unknown') AS category, s.status,
            CASE WHEN s.category = 'ERC' OR LOWER(SPLIT_PART(r.name, '/', 2)) = 'ercs' THEN 'ERCs'
              WHEN LOWER(SPLIT_PART(r.name, '/', 2)) = 'rips' THEN 'RIPs' ELSE 'EIPs' END AS repo_group,
            COUNT(*)::bigint AS count
          FROM eip_snapshots s LEFT JOIN repositories r ON s.repository_id = r.id
          GROUP BY COALESCE(NULLIF(s.category, ''), s.type, 'Unknown'), s.status,
            CASE WHEN s.category = 'ERC' OR LOWER(SPLIT_PART(r.name, '/', 2)) = 'ercs' THEN 'ERCs'
              WHEN LOWER(SPLIT_PART(r.name, '/', 2)) = 'rips' THEN 'RIPs' ELSE 'EIPs' END
          ORDER BY 1, 2`
        ),
        prisma.$queryRawUnsafe<Array<{ status: string; repo_short: string; count: bigint }>>(
          `SELECT s.status, LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_short, COUNT(*)::bigint AS count
          FROM eip_snapshots s LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          GROUP BY s.status, LOWER(SPLIT_PART(r.name, '/', 2)) ORDER BY count DESC`,
          repo
        ),
        prisma.$queryRawUnsafe<Array<{ category: string; count: bigint }>>(
          `SELECT CASE WHEN s.category IS NOT NULL AND TRIM(s.category) <> '' THEN s.category
            WHEN TRIM(COALESCE(s.type, '')) <> '' THEN s.type ELSE 'Other' END AS category,
            COUNT(*)::bigint AS count
          FROM eip_snapshots s LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          GROUP BY CASE WHEN s.category IS NOT NULL AND TRIM(s.category) <> '' THEN s.category
            WHEN TRIM(COALESCE(s.type, '')) <> '' THEN s.type ELSE 'Other' END ORDER BY count DESC`,
          repo
        ),
        prisma.$queryRawUnsafe<Array<{ updated_at: Date | null }>>(
          `SELECT MAX(updated_at) AS updated_at
           FROM (
             SELECT MAX(s.updated_at) AS updated_at
             FROM eip_snapshots s
             LEFT JOIN repositories r ON s.repository_id = r.id
             WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))

             UNION ALL

             SELECT MAX(se.changed_at) AS updated_at
             FROM eip_status_events se
             LEFT JOIN repositories r ON se.repository_id = r.id
             WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))

             UNION ALL

             SELECT MAX(pr.updated_at) AS updated_at
             FROM pull_requests pr
             JOIN repositories r ON pr.repository_id = r.id
             WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))

             UNION ALL

             SELECT MAX(rc.commit_date) AS updated_at
             FROM rip_commits rc
           ) freshness`,
          repo
        ),
      ]);

      const [statusFlowRes, repoDistRes, monthlyDeltaRes] = await Promise.all([
        prisma.eip_snapshots.groupBy({
          by: ['status'],
          _count: { status: true },
        }),
        (async () => {
          try {
            const eips = await prisma.$queryRawUnsafe<Array<{ proposals: bigint; active_prs: bigint; finals: bigint }>>(
              `SELECT COUNT(DISTINCT s.eip_id)::bigint AS proposals,
                (SELECT COUNT(*)::bigint FROM pull_requests pr JOIN repositories r2 ON pr.repository_id = r2.id
                 WHERE pr.state = 'open' AND LOWER(SPLIT_PART(r2.name, '/', 2)) = 'eips')::bigint AS active_prs,
                COUNT(DISTINCT s.eip_id) FILTER (WHERE s.status = 'Final')::bigint AS finals
              FROM eip_snapshots s LEFT JOIN repositories r ON s.repository_id = r.id
              WHERE LOWER(SPLIT_PART(r.name, '/', 2)) = 'eips' AND r.active = true`
            );
            const ercs = await prisma.$queryRawUnsafe<Array<{ proposals: bigint; active_prs: bigint; finals: bigint }>>(
              `SELECT COUNT(DISTINCT s.eip_id)::bigint AS proposals,
                (SELECT COUNT(*)::bigint FROM pull_requests pr JOIN repositories r2 ON pr.repository_id = r2.id
                 WHERE pr.state = 'open' AND LOWER(SPLIT_PART(r2.name, '/', 2)) = 'ercs')::bigint AS active_prs,
                COUNT(DISTINCT s.eip_id) FILTER (WHERE s.status = 'Final')::bigint AS finals
              FROM eip_snapshots s LEFT JOIN repositories r ON s.repository_id = r.id
              WHERE s.category = 'ERC' AND r.id IS NOT NULL`
            );
            const rips = await prisma.$queryRawUnsafe<Array<{ proposals: bigint; finals: bigint; active_prs: bigint }>>(
              `SELECT (SELECT COUNT(*)::bigint FROM rips)::bigint AS proposals,
                (SELECT COUNT(*) FILTER (WHERE status = 'Final')::bigint FROM rips)::bigint AS finals,
                (SELECT COUNT(*)::bigint FROM pull_requests pr JOIN repositories r2 ON pr.repository_id = r2.id
                 WHERE pr.state = 'open' AND LOWER(SPLIT_PART(r2.name, '/', 2)) = 'rips')::bigint AS active_prs`
            );
            const rows: Array<{ repo: string; proposals: number; activePRs: number; finals: number }> = [
              { repo: 'ethereum/EIPs', proposals: Number(eips[0]?.proposals ?? 0), activePRs: Number(eips[0]?.active_prs ?? 0), finals: Number(eips[0]?.finals ?? 0) },
              { repo: 'ethereum/ERCs', proposals: Number(ercs[0]?.proposals ?? 0), activePRs: Number(ercs[0]?.active_prs ?? 0), finals: Number(ercs[0]?.finals ?? 0) },
            ];
            if (Number(rips[0]?.proposals ?? 0) > 0) {
              rows.push({ repo: 'ethereum/RIPs', proposals: Number(rips[0]?.proposals ?? 0), activePRs: Number(rips[0]?.active_prs ?? 0), finals: Number(rips[0]?.finals ?? 0) });
            }
            return rows;
          } catch (e) {
            console.warn('[getDashboardOverview] getRepoDistribution failed:', e);
            return [];
          }
        })(),
        prisma.$queryRawUnsafe<Array<{ to_status: string; count: bigint }>>(
          `SELECT se.to_status, COUNT(*)::bigint AS count FROM eip_status_events se
           WHERE se.changed_at >= date_trunc('month', CURRENT_DATE) GROUP BY se.to_status ORDER BY count DESC`
        ),
      ]);

      const [upgradeImpactRes, decisionVelocityRes, ripKpisRes] = await Promise.all([
        (async () => {
          try {
            return await prisma.$queryRawUnsafe<Array<{ upgrade_name: string; slug: string; total: bigint; finalized: bigint; in_review: bigint; draft: bigint; last_call: bigint }>>(
              `SELECT u.name AS upgrade_name, u.slug, COUNT(*)::bigint AS total,
                COUNT(*) FILTER (WHERE s.status = 'Final')::bigint AS finalized,
                COUNT(*) FILTER (WHERE s.status = 'Review')::bigint AS in_review,
                COUNT(*) FILTER (WHERE s.status = 'Draft')::bigint AS draft,
                COUNT(*) FILTER (WHERE s.status = 'Last Call')::bigint AS last_call
              FROM upgrades u JOIN upgrade_composition_current ucc ON ucc.upgrade_id = u.id
              JOIN eips e ON e.eip_number = ucc.eip_number JOIN eip_snapshots s ON s.eip_id = e.id
              GROUP BY u.id, u.name, u.slug ORDER BY u.id DESC LIMIT 6`
            );
          } catch (e) {
            console.warn('[getDashboardOverview] getUpgradeImpact failed:', e);
            return [];
          }
        })(),
        prisma.$queryRawUnsafe<Array<{ from_status: string; to_status: string; median_days: number | null; count: bigint }>>(
          `WITH repo_filtered AS (
            SELECT se.eip_id, se.repository_id, se.from_status, se.to_status, se.changed_at
            FROM eip_status_events se LEFT JOIN repositories r ON se.repository_id = r.id
            WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
              AND se.changed_at >= NOW() - INTERVAL '365 days'
          ),
          step_events AS (
            SELECT e.eip_id, e.repository_id, e.from_status, e.to_status, e.changed_at,
              (SELECT MAX(e2.changed_at) FROM repo_filtered e2 WHERE e2.eip_id = e.eip_id AND e2.repository_id = e.repository_id
                AND e2.to_status = e.from_status AND e2.changed_at < e.changed_at) AS entered_from_at
            FROM repo_filtered e
            WHERE (e.from_status, e.to_status) IN (('Draft', 'Review'), ('Review', 'Last Call'), ('Last Call', 'Final'), ('Draft', 'Withdrawn'))
          ),
          draft_final_events AS (
            SELECT e.eip_id, e.repository_id, e.changed_at,
              (SELECT MIN(e2.changed_at) FROM repo_filtered e2 WHERE e2.eip_id = e.eip_id AND e2.repository_id = e.repository_id
                AND e2.to_status = 'Draft' AND e2.changed_at < e.changed_at) AS first_draft_at
            FROM repo_filtered e WHERE e.from_status = 'Draft' AND e.to_status = 'Final'
          ),
          step_durations AS (
            SELECT from_status, to_status, EXTRACT(DAY FROM (changed_at - entered_from_at)) AS days
            FROM step_events WHERE entered_from_at IS NOT NULL AND EXTRACT(DAY FROM (changed_at - entered_from_at)) >= 0
          ),
          draft_final_durations AS (
            SELECT 'Draft'::text AS from_status, 'Final'::text AS to_status,
              EXTRACT(DAY FROM (changed_at - first_draft_at)) AS days
            FROM draft_final_events WHERE first_draft_at IS NOT NULL AND EXTRACT(DAY FROM (changed_at - first_draft_at)) >= 0
          ),
          all_durations AS (
            SELECT from_status, to_status, days FROM step_durations UNION ALL SELECT from_status, to_status, days FROM draft_final_durations
          )
          SELECT from_status, to_status,
            PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY days)::numeric AS median_days, COUNT(*)::bigint AS count
          FROM all_durations GROUP BY from_status, to_status
          ORDER BY CASE from_status WHEN 'Draft' THEN 1 WHEN 'Review' THEN 2 WHEN 'Last Call' THEN 3 ELSE 4 END,
            CASE to_status WHEN 'Review' THEN 1 WHEN 'Last Call' THEN 2 WHEN 'Final' THEN 3 WHEN 'Withdrawn' THEN 4 ELSE 5 END`,
          repo
        ),
        prisma.$queryRawUnsafe<Array<{ total: bigint; active: bigint }>>(
          `SELECT (SELECT COUNT(*)::bigint FROM rips) AS total,
            (SELECT COUNT(*)::bigint FROM rips WHERE status NOT IN ('Withdrawn', 'Stagnant') OR status IS NULL) AS active`
        ),
      ]);

      const kpisRow = kpisRes[0];
      const statusOrder = ['Draft', 'Review', 'Last Call', 'Final', 'Stagnant', 'Withdrawn'];
      const statusFlowCountMap = new Map(statusFlowRes.map(s => [s.status, s._count.status]));
      const transitions = decisionVelocityRes.map(r => ({
        from: r.from_status,
        to: r.to_status,
        medianDays: r.median_days != null ? Math.round(Number(r.median_days)) : null,
        count: Number(r.count),
      }));
      const draftToFinal = transitions.find(t => t.from === 'Draft' && t.to === 'Final');
      const draftToFinalMedian = draftToFinal?.medianDays ?? 0;
      const previousYearPlaceholder = draftToFinalMedian > 0 ? draftToFinalMedian + 42 : 0;
      const ripRow = ripKpisRes[0];
      const updatedAt = freshnessRes[0]?.updated_at ?? null;

      return {
        kpis: {
          total: Number(kpisRow?.total ?? 0),
          inReview: Number(kpisRow?.in_review ?? 0),
          finalized: Number(kpisRow?.finalized ?? 0),
          newThisYear: Number(kpisRow?.new_this_year ?? 0),
        },
        categoryStatusCrosstab: crosstabRes.map(r => ({
          category: r.category,
          status: r.status,
          repo: r.repo_group,
          count: Number(r.count),
        })),
        statusDistribution: statusDistRes.map(r => ({
          status: r.status,
          repo: r.repo_short || 'unknown',
          count: Number(r.count),
        })),
        categoryBreakdown: categoryBreakdownRes.map(r => ({ category: r.category, count: Number(r.count) })),
        statusFlow: statusOrder.map(status => ({ status, count: statusFlowCountMap.get(status) || 0 })),
        repoDistribution: repoDistRes,
        monthlyDelta: monthlyDeltaRes.map(r => ({ status: r.to_status, count: Number(r.count) })),
        upgradeImpact: upgradeImpactRes.map(r => ({
          name: r.upgrade_name || r.slug,
          slug: r.slug,
          total: Number(r.total),
          finalized: Number(r.finalized),
          inReview: Number(r.in_review),
          draft: Number(r.draft),
          lastCall: Number(r.last_call),
        })),
        decisionVelocity: {
          transitions,
          draftToFinalMedian,
          previousYearPlaceholder,
          change: previousYearPlaceholder > 0 ? Math.round((-15 * draftToFinalMedian) / previousYearPlaceholder) : 0,
        },
        ripKpis: { total: Number(ripRow?.total ?? 0), active: Number(ripRow?.active ?? 0) },
        meta: {
          updatedAt: updatedAt?.toISOString() ?? null,
        },
      };
      } catch (err) {
        console.error('[getDashboardOverview]', err);
        throw err;
      }
    }),

  /** Batch: active proposals, lifecycle, standards composition, recent changes, decision velocity, momentum, recent PRs, last call watchlist */
  getProtocolBentoData: os
    .$context<Ctx>()
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      recentChangesLimit: z.number().optional().default(20),
      recentPRsLimit: z.number().optional().default(3),
    }))
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);
      const repo = input.repo ?? null;

      const [
        activeProposalsRes,
        lifecycleRes,
        standardsRes,
        recentChangesRes,
        decisionVelocityRes,
        momentumRes,
        recentPRsRes,
        lastCallRes,
      ] = await Promise.all([
        prisma.$queryRawUnsafe<Array<{ draft: bigint; review: bigint; last_call: bigint; total: bigint }>>(
          `SELECT COUNT(*) FILTER (WHERE s.status = 'Draft') as draft,
            COUNT(*) FILTER (WHERE s.status = 'Review') as review,
            COUNT(*) FILTER (WHERE s.status = 'Last Call') as last_call, COUNT(*) as total
          FROM eip_snapshots s LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE s.status IN ('Draft', 'Review', 'Last Call')
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))`,
          repo
        ),
        getLifecycleDataCached(repo),
        getStandardsCompositionCached(repo),
        prisma.$queryRawUnsafe<Array<{ eip: string; eip_type: string; title: string; from: string; to: string; days: number; statusColor: string; repository: string; changed_at: Date }>>(
          `SELECT e.eip_number::text as eip,
            CASE WHEN s.category = 'ERC' THEN 'ERC' WHEN r.name LIKE '%RIPs%' THEN 'RIP' ELSE 'EIP' END as eip_type,
            e.title, se.from_status as "from", se.to_status as "to",
            EXTRACT(DAY FROM (NOW() - se.changed_at))::int as days,
            CASE WHEN se.to_status = 'Final' THEN 'emerald' WHEN se.to_status IN ('Review', 'Last Call') THEN 'blue' ELSE 'slate' END as "statusColor",
            r.name as repository, se.changed_at
          FROM eip_status_events se JOIN eips e ON se.eip_id = e.id
          LEFT JOIN eip_snapshots s ON s.eip_id = e.id LEFT JOIN repositories r ON se.repository_id = r.id
          WHERE se.changed_at >= NOW() - INTERVAL '7 days'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          ORDER BY se.changed_at DESC LIMIT $2`,
          repo,
          input.recentChangesLimit
        ),
        prisma.$queryRawUnsafe<Array<{ from_status: string; to_status: string; median_days: number | null; count: bigint }>>(
          `WITH repo_filtered AS (
            SELECT se.eip_id, se.repository_id, se.from_status, se.to_status, se.changed_at
            FROM eip_status_events se LEFT JOIN repositories r ON se.repository_id = r.id
            WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
              AND se.changed_at >= NOW() - INTERVAL '365 days'
          ),
          step_events AS (
            SELECT e.eip_id, e.repository_id, e.from_status, e.to_status, e.changed_at,
              (SELECT MAX(e2.changed_at) FROM repo_filtered e2 WHERE e2.eip_id = e.eip_id AND e2.repository_id = e.repository_id
                AND e2.to_status = e.from_status AND e2.changed_at < e.changed_at) AS entered_from_at
            FROM repo_filtered e
            WHERE (e.from_status, e.to_status) IN (('Draft', 'Review'), ('Review', 'Last Call'), ('Last Call', 'Final'), ('Draft', 'Withdrawn'))
          ),
          draft_final_events AS (
            SELECT e.eip_id, e.repository_id, e.changed_at,
              (SELECT MIN(e2.changed_at) FROM repo_filtered e2 WHERE e2.eip_id = e.eip_id AND e2.repository_id = e.repository_id
                AND e2.to_status = 'Draft' AND e2.changed_at < e.changed_at) AS first_draft_at
            FROM repo_filtered e WHERE e.from_status = 'Draft' AND e.to_status = 'Final'
          ),
          step_durations AS (
            SELECT from_status, to_status, EXTRACT(DAY FROM (changed_at - entered_from_at)) AS days
            FROM step_events WHERE entered_from_at IS NOT NULL AND EXTRACT(DAY FROM (changed_at - entered_from_at)) >= 0
          ),
          draft_final_durations AS (
            SELECT 'Draft'::text AS from_status, 'Final'::text AS to_status,
              EXTRACT(DAY FROM (changed_at - first_draft_at)) AS days
            FROM draft_final_events WHERE first_draft_at IS NOT NULL AND EXTRACT(DAY FROM (changed_at - first_draft_at)) >= 0
          ),
          all_durations AS (
            SELECT from_status, to_status, days FROM step_durations UNION ALL SELECT from_status, to_status, days FROM draft_final_durations
          )
          SELECT from_status, to_status,
            PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY days)::numeric AS median_days, COUNT(*)::bigint AS count
          FROM all_durations GROUP BY from_status, to_status
          ORDER BY CASE from_status WHEN 'Draft' THEN 1 WHEN 'Review' THEN 2 WHEN 'Last Call' THEN 3 ELSE 4 END,
            CASE to_status WHEN 'Review' THEN 1 WHEN 'Last Call' THEN 2 WHEN 'Final' THEN 3 WHEN 'Withdrawn' THEN 4 ELSE 5 END`,
          repo
        ),
        prisma.$queryRawUnsafe<Array<{ month: string; count: bigint }>>(
          `SELECT TO_CHAR(date_trunc('month', se.changed_at), 'Mon') as month, COUNT(*)::bigint as count
          FROM eip_status_events se LEFT JOIN repositories r ON se.repository_id = r.id
          WHERE se.changed_at >= date_trunc('month', NOW() - INTERVAL '11 months')
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          GROUP BY date_trunc('month', se.changed_at) ORDER BY date_trunc('month', se.changed_at) ASC`,
          repo
        ),
        prisma.$queryRawUnsafe<Array<{ number: string; title: string; author: string; status: string; days: number }>>(
          `SELECT pr.pr_number::text as number, pr.title, pr.author,
            CASE WHEN pr.merged_at IS NOT NULL THEN 'merged' ELSE 'open' END as status,
            EXTRACT(DAY FROM (NOW() - pr.created_at))::int as days
          FROM pull_requests pr JOIN repositories r ON pr.repository_id = r.id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          ORDER BY pr.created_at DESC LIMIT $2`,
          repo,
          input.recentPRsLimit
        ),
        prisma.$queryRawUnsafe<Array<{ eip: string; eip_type: string; title: string; deadline: string; daysRemaining: number; category: string | null; repository: string }>>(
          `SELECT e.eip_number::text as eip,
            CASE WHEN s.category = 'ERC' THEN 'ERC' WHEN r.name LIKE '%RIPs%' THEN 'RIP' ELSE 'EIP' END as eip_type,
            e.title, s.deadline::text as deadline,
            EXTRACT(DAY FROM (s.deadline - NOW()))::int as "daysRemaining", s.category, r.name as repository
          FROM eip_snapshots s JOIN eips e ON s.eip_id = e.id LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE s.status = 'Last Call'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          ORDER BY s.deadline ASC`,
          repo
        ),
      ]);

      const apRow = activeProposalsRes[0];
      const transitions = decisionVelocityRes.map(r => ({
        from: r.from_status,
        to: r.to_status,
        medianDays: r.median_days != null ? Math.round(Number(r.median_days)) : null,
        count: Number(r.count),
      }));
      const draftToFinal = transitions.find(t => t.from === 'Draft' && t.to === 'Final');
      const draftToFinalMedian = draftToFinal?.medianDays ?? 0;
      const previousYearPlaceholder = draftToFinalMedian > 0 ? draftToFinalMedian + 42 : 0;

      return {
        activeProposals: {
          total: Number(apRow?.total ?? 0),
          draft: Number(apRow?.draft ?? 0),
          review: Number(apRow?.review ?? 0),
          lastCall: Number(apRow?.last_call ?? 0),
        },
        lifecycleData: lifecycleRes,
        standardsComposition: standardsRes,
        recentChanges: recentChangesRes.map(r => ({
          eip: r.eip,
          eip_type: r.eip_type,
          title: r.title,
          from: r.from,
          to: r.to,
          days: r.days,
          statusColor: r.statusColor,
          repository: r.repository,
          changed_at: r.changed_at,
        })),
        decisionVelocity: {
          transitions,
          draftToFinalMedian,
          previousYearPlaceholder,
          change: previousYearPlaceholder > 0 ? Math.round((-15 * draftToFinalMedian) / previousYearPlaceholder) : 0,
        },
        momentumData: momentumRes.map(r => Number(r.count)),
        recentPRs: recentPRsRes.map(r => ({
          number: r.number,
          title: r.title,
          author: r.author,
          status: r.status,
          days: r.days,
        })),
        lastCallWatchlist: lastCallRes.map(r => ({
          eip: r.eip,
          eip_type: r.eip_type,
          title: r.title,
          deadline: r.deadline,
          daysRemaining: r.daysRemaining,
          category: r.category,
          repository: r.repository,
        })),
      };
    }),

  /** Batch: timeline by category, timeline by status */
  getGovernanceTimelineData: os
    .$context<Ctx>()
    .input(z.object({ includeRIPs: z.boolean().optional().default(true) }))
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);
      const includeRIPs = input.includeRIPs ?? true;

      try {
      const [categoryRes, statusRes] = await Promise.all([
        prisma.$queryRawUnsafe<Array<{ year: number | null; category: string; count: bigint }>>(
          `WITH CombinedProposals AS (
            SELECT EXTRACT(YEAR FROM COALESCE(e.created_at, (SELECT MIN(se.changed_at) FROM eip_status_events se WHERE se.eip_id = e.id)))::int as year,
              CASE WHEN s.category IS NOT NULL AND s.category != '' THEN s.category
                WHEN s.type = 'Meta' THEN 'Meta' WHEN s.type = 'Informational' THEN 'Informational' ELSE 'Core' END as dimension
            FROM eips e JOIN eip_snapshots s ON e.id = s.eip_id
            WHERE COALESCE(e.created_at, (SELECT MIN(se.changed_at) FROM eip_status_events se WHERE se.eip_id = e.id)) IS NOT NULL
              AND e.eip_number NOT IN (2512, 3297, 1047)
            UNION ALL
            SELECT EXTRACT(YEAR FROM created_at)::int as year, 'RIP' as dimension FROM rips WHERE created_at IS NOT NULL ${!includeRIPs ? 'AND 1=0' : ''}
          )
          SELECT year, dimension as category, COUNT(*) as count FROM CombinedProposals GROUP BY year, dimension ORDER BY year ASC, count DESC`
        ),
        prisma.$queryRawUnsafe<Array<{ year: number | null; status: string; count: bigint }>>(
          `WITH CombinedProposals AS (
            SELECT EXTRACT(YEAR FROM COALESCE(e.created_at, (SELECT MIN(se.changed_at) FROM eip_status_events se WHERE se.eip_id = e.id)))::int as year,
              s.status as dimension
            FROM eips e JOIN eip_snapshots s ON e.id = s.eip_id
            WHERE COALESCE(e.created_at, (SELECT MIN(se.changed_at) FROM eip_status_events se WHERE se.eip_id = e.id)) IS NOT NULL
              AND e.eip_number NOT IN (2512, 3297, 1047)
            UNION ALL
            SELECT EXTRACT(YEAR FROM created_at)::int as year, status as dimension FROM rips WHERE created_at IS NOT NULL ${!includeRIPs ? 'AND 1=0' : ''}
          )
          SELECT year, dimension as status, COUNT(*) as count FROM CombinedProposals GROUP BY year, dimension ORDER BY year ASC, count DESC`
        ),
      ]);

      const buildTimeline = (rows: Array<{ year: number | null; [k: string]: unknown; count: bigint }>, key: string) => {
        const map = new Map<number, { year: number; total: number; breakdown: Array<{ key: string; count: number }> }>();
        for (const row of rows) {
          const year = row.year;
          if (year == null) continue;
          if (!map.has(year)) map.set(year, { year, total: 0, breakdown: [] });
          const entry = map.get(year)!;
          const count = Number(row.count);
          entry.total += count;
          entry.breakdown.push({ key: String(row[key]), count });
        }
        return Array.from(map.values()).sort((a, b) => a.year - b.year);
      };

      return {
        timelineByCategory: buildTimeline(categoryRes, 'category'),
        timelineByStatus: buildTimeline(statusRes, 'status'),
      };
      } catch (err) {
        console.error('[getGovernanceTimelineData]', err);
        throw err;
      }
    }),

  getWeeklyRecap: os
    .$context<Ctx>()
    .input(z.object({
      days: z.number().int().min(1).max(90).optional().default(7),
    }))
    .handler(async ({ input }) => {
      const daysAgo = new Date();
      daysAgo.setDate(daysAgo.getDate() - (input?.days ?? 7));

      const [newProposals, statusChanges, mergedPRs, devnets, recentCalls, upcomingCalls, lastCallEIPs, editorActions] = await Promise.all([
        prisma.eips.findMany({
          where: {
            created_at: { gte: daysAgo },
          },
          select: {
            eip_number: true,
            title: true,
            created_at: true,
            eip_snapshots: {
              select: {
                status: true,
                category: true,
              }
            }
          },
          orderBy: { created_at: "desc" },
        }),

        prisma.$queryRawUnsafe<Array<{ eip_number: number; title: string; from_status: string; to_status: string; changed_at: Date; category: string | null }>>(
          `SELECT e.eip_number, e.title, se.from_status, se.to_status, se.changed_at, s.category
           FROM eip_status_events se
           JOIN eips e ON se.eip_id = e.id
           LEFT JOIN eip_snapshots s ON s.eip_id = e.id
           WHERE se.changed_at >= $1
           ORDER BY se.changed_at DESC`,
          daysAgo
        ),

        prisma.pull_requests.findMany({
          where: {
            merged_at: { gte: daysAgo },
          },
          select: {
            pr_number: true,
            title: true,
            author: true,
            merged_at: true,
            repositories: {
              select: {
                name: true,
              }
            }
          },
          orderBy: { merged_at: "desc" },
        }),

        prisma.devnet_specs.findMany({
          orderBy: [{ series: "asc" }, { devnet_number: "desc" }],
          take: 6,
          select: {
            id: true,
            series: true,
            devnet_number: true,
            title: true,
            active: true,
            genesis_time: true,
            scraped_at: true,
          }
        }),

        prisma.protocol_calls.findMany({
          orderBy: { occurred_on: "desc" },
          take: 3,
          select: {
            series: true,
            call_number: true,
            occurred_on: true,
            display_name: true,
            tldr: true,
            key_decisions: true,
          }
        }),

        prisma.protocol_calls_upcoming.findMany({
          where: {
            OR: [
              { occurs_on: null },
              { occurs_on: { gte: new Date() } },
            ]
          },
          orderBy: [{ occurs_on: "asc" }, { occurs_at: "asc" }],
          take: 5,
        }),

        prisma.eip_snapshots.findMany({
          where: {
            status: "Last Call",
          },
          select: {
            deadline: true,
            eips: {
              select: {
                eip_number: true,
                title: true,
              }
            }
          },
          orderBy: { deadline: "asc" },
        }),

        prisma.$queryRawUnsafe<Array<{
          pr_number: number;
          title: string | null;
          editor: string;
          event_type: string;
          created_at: Date;
          repo_name: string;
          event_url: string | null;
        }>>(
          `SELECT
            pe.pr_number::int AS pr_number,
            pr.title,
            pe.actor AS editor,
            pe.event_type,
            pe.created_at,
            r.name AS repo_name,
            COALESCE(
              pe.metadata->>'html_url',
              CASE
                WHEN pe.event_type IN ('commented', 'issue_comment') AND pe.metadata->>'comment_id' IS NOT NULL
                  THEN 'https://github.com/' || r.name || '/pull/' || pe.pr_number::text || '#issuecomment-' || (pe.metadata->>'comment_id')
                WHEN pe.event_type = 'review_comment' AND pe.metadata->>'comment_id' IS NOT NULL
                  THEN 'https://github.com/' || r.name || '/pull/' || pe.pr_number::text || '#discussion_r' || (pe.metadata->>'comment_id')
                WHEN pe.event_type = 'reviewed' AND pe.metadata->>'review_id' IS NOT NULL
                  THEN 'https://github.com/' || r.name || '/pull/' || pe.pr_number::text || '#pullrequestreview-' || (pe.metadata->>'review_id')
                ELSE 'https://github.com/' || r.name || '/pull/' || pe.pr_number::text
              END
            ) AS event_url
          FROM pr_events pe
          JOIN repositories r ON pe.repository_id = r.id
          LEFT JOIN pull_requests pr
            ON pr.pr_number = pe.pr_number
           AND pr.repository_id = pe.repository_id
          WHERE pe.actor_role = 'EDITOR'
            AND LOWER(pe.actor) NOT IN ('abcoathup', 'eip-review-bot')
            AND pe.created_at >= $1
          ORDER BY pe.created_at DESC
          LIMIT 50`,
          daysAgo
        ),
      ]);

      return {
        newProposals: newProposals.map(p => ({
          number: p.eip_number,
          title: p.title || "",
          category: p.eip_snapshots?.category || null,
          status: p.eip_snapshots?.status || "Draft",
          createdAt: p.created_at?.toISOString() || null,
        })),
        statusChanges: statusChanges.map(sc => ({
          number: sc.eip_number,
          title: sc.title || "",
          from: sc.from_status,
          to: sc.to_status,
          changedAt: sc.changed_at.toISOString(),
          category: sc.category,
        })),
        mergedPRs: mergedPRs.map(pr => ({
          number: pr.pr_number,
          title: pr.title || "",
          author: pr.author || "",
          mergedAt: pr.merged_at ? pr.merged_at.toISOString() : null,
          repoName: pr.repositories?.name || "",
        })),
        editorActions: editorActions.map(ea => ({
          number: ea.pr_number,
          title: ea.title || "",
          editor: ea.editor || "",
          eventType: ea.event_type || "",
          actedAt: ea.created_at ? ea.created_at.toISOString() : null,
          repoName: ea.repo_name || "",
          eventUrl: ea.event_url || null,
        })),
        devnets: devnets.map(d => ({
          id: d.id,
          series: d.series,
          number: d.devnet_number,
          title: d.title || "",
          active: d.active,
          genesisTime: d.genesis_time ? Number(d.genesis_time) : null,
          scrapedAt: d.scraped_at ? d.scraped_at.toISOString() : null,
        })),
        recentCalls: recentCalls.map(c => ({
          series: c.series,
          number: c.call_number,
          occurredOn: c.occurred_on.toISOString().slice(0, 10),
          displayName: c.display_name,
          tldr: c.tldr || null,
          keyDecisions: c.key_decisions || null,
        })),
        upcomingCalls: upcomingCalls.map(c => ({
          series: c.series,
          title: c.title || "",
          occursOn: c.occurs_on ? c.occurs_on.toISOString().slice(0, 10) : null,
          callNumber: c.call_number,
          issueNumber: c.issue_number,
          issueUrl: c.issue_url,
        })),
        lastCallEIPs: lastCallEIPs.map(lc => ({
          number: lc.eips?.eip_number || 0,
          title: lc.eips?.title || "",
          deadline: lc.deadline ? lc.deadline.toISOString().slice(0, 10) : null,
        })),
      };
    }),

  /**
   * Editorial Pulse: the weekly scorecard Pooja asked for plus supporting
   * breakdowns, in one round trip.
   *  - scorecard: window counts (PRs opened/merged/closed, status transitions)
   *    and current awaiting-editor / awaiting-author counts
   *  - pendingBuckets: open PRs grouped by how long they have been waiting
   *  - backlog: open-PR backlog at the end of each of the last 12 months
   *  - funFacts: most-discussed PRs this window + PRs with the most unique
   *    technical contributors
   */
  getEditorialPulse: os
    .$context<Ctx>()
    .input(z.object({
      days: z.number().int().min(1).max(90).optional().default(7),
    }))
    .handler(async ({ input }) => {
      const daysAgo = new Date();
      daysAgo.setDate(daysAgo.getDate() - (input?.days ?? 7));

      const [scorecardRows, awaitingRows, bucketRows, backlogRows, discussedRows, contributorRows] = await Promise.all([
        prisma.$queryRaw<Array<{ prs_opened: bigint; prs_merged: bigint; prs_closed: bigint; status_transitions: bigint }>>`
          SELECT
            (SELECT COUNT(*) FROM pull_requests WHERE created_at >= ${daysAgo}) AS prs_opened,
            (SELECT COUNT(*) FROM pull_requests WHERE merged_at >= ${daysAgo}) AS prs_merged,
            (SELECT COUNT(*) FROM pull_requests WHERE closed_at >= ${daysAgo} AND merged_at IS NULL) AS prs_closed,
            (SELECT COUNT(*) FROM eip_status_events WHERE changed_at >= ${daysAgo}) AS status_transitions
        `,
        prisma.$queryRaw<Array<{ awaiting_editor: bigint; awaiting_author: bigint }>>`
          SELECT
            COUNT(*) FILTER (WHERE current_state = 'WAITING_ON_EDITOR') AS awaiting_editor,
            COUNT(*) FILTER (WHERE current_state = 'WAITING_ON_AUTHOR') AS awaiting_author
          FROM pr_governance_state
        `,
        prisma.$queryRaw<Array<{ d7: bigint; d14: bigint; d30: bigint; d90: bigint }>>`
          SELECT
            COUNT(*) FILTER (WHERE age >= 7  AND age < 14) AS d7,
            COUNT(*) FILTER (WHERE age >= 14 AND age < 30) AS d14,
            COUNT(*) FILTER (WHERE age >= 30 AND age < 90) AS d30,
            COUNT(*) FILTER (WHERE age >= 90) AS d90
          FROM (
            SELECT EXTRACT(EPOCH FROM (now() - waiting_since)) / 86400 AS age
            FROM pr_governance_state
            WHERE current_state NOT IN ('MERGED', 'CLOSED') AND waiting_since IS NOT NULL
          ) t
        `,
        prisma.$queryRaw<Array<{ month: string; open: bigint }>>`
          WITH months AS (
            SELECT
              date_trunc('month', now()) - (interval '1 month' * g) + interval '1 month' - interval '1 second' AS month_end,
              to_char(date_trunc('month', now()) - interval '1 month' * g, 'YYYY-MM') AS ym
            FROM generate_series(0, 11) g
          )
          SELECT m.ym AS month,
            (SELECT COUNT(*) FROM pull_requests p
              WHERE p.created_at <= m.month_end
                AND (p.merged_at IS NULL OR p.merged_at > m.month_end)
                AND (p.closed_at IS NULL OR p.closed_at > m.month_end)) AS open
          FROM months m
          ORDER BY m.ym
        `,
        prisma.$queryRaw<Array<{ pr_number: number; title: string | null; comments: number | null; repo: string | null }>>`
          SELECT p.pr_number, p.title, p.num_comments AS comments, r.name AS repo
          FROM pull_requests p
          LEFT JOIN repositories r ON r.id = p.repository_id
          WHERE p.updated_at >= ${daysAgo} AND COALESCE(p.num_comments, 0) > 0
          ORDER BY p.num_comments DESC NULLS LAST
          LIMIT 5
        `,
        prisma.$queryRaw<Array<{ pr_number: number; title: string | null; participants: bigint; repo: string | null }>>`
          SELECT ca.pr_number,
                 MAX(pr.title) AS title,
                 COUNT(DISTINCT ca.actor) AS participants,
                 MAX(r.name) AS repo
          FROM contributor_activity ca
          JOIN pull_requests pr ON pr.pr_number = ca.pr_number AND pr.repository_id = ca.repository_id
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ca.pr_number IS NOT NULL
            AND ca.actor NOT LIKE '%[bot]%'
            AND LOWER(ca.actor) NOT LIKE '%bot'
          GROUP BY ca.pr_number, ca.repository_id
          ORDER BY COUNT(DISTINCT ca.actor) DESC
          LIMIT 5
        `,
      ]);

      const sc = scorecardRows[0];
      const aw = awaitingRows[0];
      const bk = bucketRows[0];
      const shortRepo = (name: string | null) => {
        const n = (name || '').toLowerCase();
        if (n.includes('erc')) return 'ercs';
        if (n.includes('rip')) return 'rips';
        return 'eips';
      };

      return {
        days: input?.days ?? 7,
        scorecard: {
          prsOpened: Number(sc?.prs_opened ?? 0),
          prsMerged: Number(sc?.prs_merged ?? 0),
          prsClosed: Number(sc?.prs_closed ?? 0),
          statusTransitions: Number(sc?.status_transitions ?? 0),
          awaitingEditor: Number(aw?.awaiting_editor ?? 0),
          awaitingAuthor: Number(aw?.awaiting_author ?? 0),
        },
        pendingBuckets: [
          { label: '7–13d', count: Number(bk?.d7 ?? 0) },
          { label: '14–29d', count: Number(bk?.d14 ?? 0) },
          { label: '30–89d', count: Number(bk?.d30 ?? 0) },
          { label: '90+ d', count: Number(bk?.d90 ?? 0) },
        ],
        backlog: backlogRows.map((r) => ({ month: r.month, open: Number(r.open) })),
        funFacts: {
          mostDiscussed: discussedRows.map((r) => ({
            prNumber: r.pr_number,
            title: r.title || `PR #${r.pr_number}`,
            comments: Number(r.comments ?? 0),
            repo: shortRepo(r.repo),
          })),
          mostContributors: contributorRows.map((r) => ({
            prNumber: r.pr_number,
            title: r.title || `PR #${r.pr_number}`,
            participants: Number(r.participants ?? 0),
            repo: shortRepo(r.repo),
          })),
        },
      };
    }),
}
