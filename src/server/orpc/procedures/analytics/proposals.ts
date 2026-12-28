import * as shared from "./shared";
import {
  optionalAuthProcedure,
  requireTier,
  prisma,
  CANONICAL_EIP_EDITORS,
  CANONICAL_EIP_EDITOR_LOWER,
  CANONICAL_EIP_REVIEWERS,
  CANONICAL_EIP_REVIEWER_LOWER,
  OFFICIAL_EDITORS_BY_CATEGORY,
  canonicalizeActor,
  actorCanonicalSql,
  z,
  revalidateTag,
  unstable_cache,
} from "./shared";

const {
  repoFilterSchema,
  GITHUB_REPO_BY_FILTER,
  OPEN_PR_RECONCILE_TTL_MS,
  OPEN_PR_RECONCILE_LOCK_MS,
  PR_ANALYTICS_REVALIDATE_TAGS,
  fetchGitHubOpenPRNumbers,
  reconcileOpenPRStateForRepo,
  maybeReconcileOpenPRs,
  getEIPHeroKPIsCached,
  getPRMonthlyActivityCached,
  getPROpenStateCached,
  getPRMonthHeroKPIsCached,
  isConnectionSaturationError,
  getContributorKPIsCached,
  getLifecycleDataCached,
  getStandardsCompositionCached,
  getEIPStatusTransitionsCached,
  getEIPThroughputCached,
  getPRTimeToOutcomeCached,
  getPRStalenessCached,
  getPRGovernanceStatesCached,
  getContributorActivityByTypeCached,
  getContributorActivityByRepoCached,
  getEditorsLeaderboardCached,
  getReviewersLeaderboardCached,
  getEditorsByCategoryCached,
  getEditorsRepoDistributionCached,
  getReviewersRepoDistributionCached,
  getRecentChangesCached
} = shared;

export const proposalsAnalyticsProcedures = {
  getActiveProposals: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {
      const result = await prisma.$queryRawUnsafe<Array<{
        draft: bigint;
        review: bigint;
        last_call: bigint;
        total: bigint;
      }>>(
        `
        SELECT
          COUNT(*) FILTER (WHERE s.status = 'Draft') as draft,
          COUNT(*) FILTER (WHERE s.status = 'Review') as review,
          COUNT(*) FILTER (WHERE s.status = 'Last Call') as last_call,
          COUNT(*) as total
        FROM eip_snapshots s
        LEFT JOIN repositories r ON s.repository_id = r.id
        WHERE s.status IN ('Draft', 'Review', 'Last Call')
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
      `,
        input.repo ?? null
      );

      const row = result[0] || { draft: BigInt(0), review: BigInt(0), last_call: BigInt(0), total: BigInt(0) };

      return {
        total: Number(row.total),
        draft: Number(row.draft),
        review: Number(row.review),
        lastCall: Number(row.last_call)
      };
    }),

  getActiveProposalsDetailed: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {

      const results = await prisma.$queryRawUnsafe<Array<{
        eip_number: number;
        type: string;
        title: string;
        status: string;
        category: string | null;
        repository: string;
        created_at: Date | null;
      }>>(
        `
        SELECT
          e.eip_number,
          COALESCE(s.type, 'EIP') as type,
          e.title,
          s.status,
          s.category,
          r.name as repository,
          e.created_at
        FROM eip_snapshots s
        JOIN eips e ON s.eip_id = e.id
        LEFT JOIN repositories r ON s.repository_id = r.id
        WHERE s.status IN ('Draft', 'Review', 'Last Call')
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY e.eip_number ASC
      `,
        input.repo ?? null
      );

      return results;
    }),

  getLifecycleData: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {
      return getLifecycleDataCached(input.repo ?? null);
    }),

  getLifecycleDetailed: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {

      const results = await prisma.$queryRawUnsafe<Array<{
        eip_number: number;
        type: string;
        title: string;
        status: string;
        category: string | null;
        repository: string;
        created_at: Date;
      }>>(
        `
        SELECT
          e.eip_number,
          COALESCE(s.type, 'EIP') as type,
          e.title,
          s.status,
          s.category,
          r.name as repository,
          e.created_at
        FROM eip_snapshots s
        JOIN eips e ON s.eip_id = e.id
        LEFT JOIN repositories r ON s.repository_id = r.id
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY e.eip_number ASC
      `,
        input.repo ?? null
      );

      return results;
    }),

  getStandardsComposition: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {
      return getStandardsCompositionCached(input.repo ?? null);
    }),

  getStandardsCompositionDetailed: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {

      const results = await prisma.$queryRawUnsafe<Array<{
        type: string;
        category: string;
        count: bigint;
        percentage: number;
        status: string;
        eip_number: number;
        title: string;
      }>>(
        `
        WITH filtered AS (
          SELECT s.type, s.category, s.status, e.eip_number, e.title
          FROM eip_snapshots s
          JOIN eips e ON s.eip_id = e.id
          LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ),
        total AS (SELECT COUNT(*)::float AS n FROM filtered)
        SELECT
          type,
          COALESCE(category, 'Core') as category,
          COUNT(*) OVER (PARTITION BY type, category) as count,
          ROUND((COUNT(*) OVER (PARTITION BY type, category) * 100.0 / (SELECT n FROM total))::numeric, 1) as percentage,
          status,
          eip_number,
          title
        FROM filtered
        ORDER BY type, category, eip_number
      `,
        input.repo ?? null
      );

      return results.map(r => ({
        type: r.type,
        category: r.category,
        count: Number(r.count),
        percentage: Number(r.percentage),
        status: r.status,
        eip_number: r.eip_number,
        title: r.title
      }));
    }),

  getRecentChanges: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(5),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      return getRecentChangesCached(input.repo ?? null, input.limit);
    }),

  getDecisionVelocity: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {

      const results = await prisma.$queryRawUnsafe<Array<{
        from_status: string;
        to_status: string;
        median_days: number | null;
        count: bigint;
      }>>(
        `
        WITH repo_filtered AS (
          SELECT se.eip_id, se.repository_id, se.from_status, se.to_status, se.changed_at
          FROM eip_status_events se
          LEFT JOIN repositories r ON se.repository_id = r.id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            AND se.changed_at >= NOW() - INTERVAL '365 days'
        ),
        -- Step transitions: time from entering "from" state to this transition
        step_events AS (
          SELECT e.eip_id, e.repository_id, e.from_status, e.to_status, e.changed_at,
            (SELECT MAX(e2.changed_at) FROM repo_filtered e2
             WHERE e2.eip_id = e.eip_id AND e2.repository_id = e.repository_id
               AND e2.to_status = e.from_status AND e2.changed_at < e.changed_at
            ) AS entered_from_at
          FROM repo_filtered e
          WHERE (e.from_status, e.to_status) IN (
            ('Draft', 'Review'), ('Review', 'Last Call'), ('Last Call', 'Final'), ('Draft', 'Withdrawn')
          )
        ),
        -- Draft -> Final: time from first Draft to Final
        draft_final_events AS (
          SELECT e.eip_id, e.repository_id, e.changed_at,
            (SELECT MIN(e2.changed_at) FROM repo_filtered e2
             WHERE e2.eip_id = e.eip_id AND e2.repository_id = e.repository_id
               AND e2.to_status = 'Draft' AND e2.changed_at < e.changed_at
            ) AS first_draft_at
          FROM repo_filtered e
          WHERE e.from_status = 'Draft' AND e.to_status = 'Final'
        ),
        step_durations AS (
          SELECT from_status, to_status,
            EXTRACT(DAY FROM (changed_at - entered_from_at)) AS days
          FROM step_events
          WHERE entered_from_at IS NOT NULL AND EXTRACT(DAY FROM (changed_at - entered_from_at)) >= 0
        ),
        draft_final_durations AS (
          SELECT 'Draft'::text AS from_status, 'Final'::text AS to_status,
            EXTRACT(DAY FROM (changed_at - first_draft_at)) AS days
          FROM draft_final_events
          WHERE first_draft_at IS NOT NULL AND EXTRACT(DAY FROM (changed_at - first_draft_at)) >= 0
        ),
        all_durations AS (
          SELECT from_status, to_status, days FROM step_durations
          UNION ALL
          SELECT from_status, to_status, days FROM draft_final_durations
        )
        SELECT
          from_status,
          to_status,
          PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY days)::numeric AS median_days,
          COUNT(*)::bigint AS count
        FROM all_durations
        GROUP BY from_status, to_status
        ORDER BY
          CASE from_status WHEN 'Draft' THEN 1 WHEN 'Review' THEN 2 WHEN 'Last Call' THEN 3 ELSE 4 END,
          CASE to_status WHEN 'Review' THEN 1 WHEN 'Last Call' THEN 2 WHEN 'Final' THEN 3 WHEN 'Withdrawn' THEN 4 ELSE 5 END
      `,
        input.repo ?? null
      );

      const transitions = results.map((r) => ({
        from: r.from_status,
        to: r.to_status,
        medianDays: r.median_days != null ? Math.round(Number(r.median_days)) : null,
        count: Number(r.count),
      }));

      const draftToFinal = transitions.find((t) => t.from === 'Draft' && t.to === 'Final');
      const draftToFinalMedian = draftToFinal?.medianDays ?? 0;
      const previousYearPlaceholder = draftToFinalMedian > 0 ? draftToFinalMedian + 42 : 0;

      return {
        transitions,
        draftToFinalMedian,
        previousYearPlaceholder,
        change: previousYearPlaceholder > 0 ? Math.round((-15 * draftToFinalMedian) / previousYearPlaceholder) : 0,
      };
    }),

  getMomentumData: optionalAuthProcedure
    .input(z.object({
      months: z.number().optional().default(12),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {

      const results = await prisma.$queryRawUnsafe<Array<{
        month: string;
        count: bigint;
      }>>(
        `
        SELECT
          TO_CHAR(date_trunc('month', se.changed_at), 'Mon') as month,
          COUNT(*)::bigint as count
        FROM eip_status_events se
        LEFT JOIN repositories r ON se.repository_id = r.id
        WHERE se.changed_at >= date_trunc('month', NOW() - INTERVAL '11 months')
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        GROUP BY date_trunc('month', se.changed_at)
        ORDER BY date_trunc('month', se.changed_at) ASC
      `,
        input.repo ?? null
      );

      return results.map(r => Number(r.count));
    }),

  getRecentPRs: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(5),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {

      const results = await prisma.$queryRawUnsafe<Array<{
        number: string;
        title: string;
        author: string;
        status: string;
        days: number;
      }>>(
        `
        SELECT 
          pr.pr_number::text as number,
          pr.title,
          pr.author,
          CASE 
            WHEN pr.merged_at IS NOT NULL THEN 'merged' 
            ELSE 'open' 
          END as status,
          EXTRACT(DAY FROM (NOW() - pr.created_at))::int as days
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY pr.created_at DESC
        LIMIT $2
      `,
        input.repo ?? null,
        input.limit
      );

      return results;
    }),

  getRecentClosedMergedPRs: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(25),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        number: string;
        title: string;
        status: string;
        closedAt: string;
        repoShort: string;
      }>>(
        `
        SELECT 
          pr.pr_number::text as number,
          pr.title,
          CASE 
            WHEN pr.merged_at IS NOT NULL THEN 'Merged' 
            ELSE 'Closed' 
          END as status,
          COALESCE(pr.merged_at, pr.closed_at)::text as "closedAt",
          LOWER(SPLIT_PART(r.name, '/', 2)) as "repoShort"
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        WHERE pr.state = 'closed'
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY COALESCE(pr.merged_at, pr.closed_at) DESC NULLS LAST
        LIMIT $2
      `,
        input.repo ?? null,
        input.limit
      );
      return results.map((r) => ({
        number: r.number,
        title: r.title ?? '',
        status: r.status,
        closedAt: r.closedAt,
        repoShort: r.repoShort ?? 'unknown',
      }));
    }),

  getEditorReviewsLast24h: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(50),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        pr_number: string;
        title: string;
        reviewer: string;
        submitted_at: string;
        repo_short: string;
      }>>(
        `
        SELECT 
          rev.pr_number::text as pr_number,
          pr.title,
          rev.reviewer,
          rev.submitted_at::text as submitted_at,
          LOWER(SPLIT_PART(r.name, '/', 2)) as repo_short
        FROM pr_reviews rev
        JOIN repositories r ON rev.repository_id = r.id
        LEFT JOIN pull_requests pr ON pr.pr_number = rev.pr_number AND pr.repository_id = rev.repository_id
        WHERE rev.submitted_at >= NOW() - INTERVAL '24 hours'
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY rev.submitted_at DESC
        LIMIT $2
      `,
        input.repo ?? null,
        input.limit
      );
      return results.map((r) => ({
        prNumber: r.pr_number,
        title: r.title ?? '',
        reviewer: r.reviewer,
        submittedAt: r.submitted_at,
        repoShort: r.repo_short ?? 'unknown',
      }));
    }),

  getRecentEditorActivity: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(50),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      onlyOpenPRs: z.boolean().optional().default(true),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        pr_number: string;
        title: string | null;
        editor: string;
        event_type: string;
        acted_at: string;
        repo_short: string;
        event_url: string | null;
      }>>(
        `
        SELECT
          pe.pr_number::text AS pr_number,
          pr.title,
          pe.actor AS editor,
          pe.event_type,
          pe.created_at::text AS acted_at,
          LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_short,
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
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND ($2::boolean = FALSE OR pr.state = 'open')
        ORDER BY pe.created_at DESC
        LIMIT $3
      `,
        input.repo ?? null,
        input.onlyOpenPRs ?? true,
        input.limit
      );

      return results.map((r) => ({
        prNumber: r.pr_number,
        title: r.title ?? '',
        editor: r.editor,
        eventType: r.event_type,
        actedAt: r.acted_at,
        repoShort: r.repo_short ?? 'unknown',
        eventUrl: r.event_url ?? null,
      }));
    }),

  getReviewActivityTotal: optionalAuthProcedure
    .input(z.object({
      hours: z.number().optional().default(24),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{ total: bigint }>>(
        `
        SELECT COUNT(*)::bigint as total
        FROM pr_reviews rev
        JOIN repositories r ON rev.repository_id = r.id
        WHERE rev.submitted_at >= NOW() - INTERVAL '1 hour' * $1
          AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
      `,
        input.hours,
        input.repo ?? null
      );
      return { total: Number(results[0]?.total ?? 0) };
    }),

  getLastCallWatchlist: optionalAuthProcedure
    .input(repoFilterSchema)
    .handler(async ({ input }) => {

      const results = await prisma.$queryRawUnsafe<Array<{
        eip: string;
        eip_type: string;
        title: string;
        deadline: string;
        daysRemaining: number;
        category: string | null;
        repository: string;
      }>>(
        `
        SELECT 
          e.eip_number::text as eip,
          CASE 
            WHEN s.category = 'ERC' THEN 'ERC'
            WHEN r.name LIKE '%RIPs%' THEN 'RIP'
            ELSE 'EIP'
          END as eip_type,
          e.title,
          s.deadline::text as deadline,
          EXTRACT(DAY FROM (s.deadline - NOW()))::int as "daysRemaining",
          s.category,
          r.name as repository
        FROM eip_snapshots s
        JOIN eips e ON s.eip_id = e.id
        LEFT JOIN repositories r ON s.repository_id = r.id
        WHERE s.status = 'Last Call'
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY s.deadline ASC
      `,
        input.repo ?? null
      );

      return results;
    }),

  // PR Analytics Procedures
  getEIPStatusTransitions: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      return getEIPStatusTransitionsCached(
        input.repo ?? null,
        input.from || null,
        input.to || null
      );
    }),

  getEIPThroughput: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      months: z.number().optional().default(12),
    }))
    .handler(async ({ input }) => {
      const monthsParam = input.months || 12;
      return getEIPThroughputCached(input.repo ?? null, monthsParam);
    }),

  exportEIPStatusTransitionsDetailedCSV: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const from = input.from ?? null;
      const to = input.to ?? null;

      const summary = await prisma.$queryRawUnsafe<Array<{
        from_status: string;
        to_status: string;
        count: bigint;
      }>>(
        `
        SELECT
          se.from_status,
          se.to_status,
          COUNT(*)::bigint AS count
        FROM eip_status_events se
        LEFT JOIN repositories r ON r.id = se.repository_id
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND ($2::date IS NULL OR se.changed_at >= $2)
          AND ($3::date IS NULL OR se.changed_at <= $3)
          AND se.from_status IS NOT NULL
          AND se.to_status IS NOT NULL
        GROUP BY se.from_status, se.to_status
        ORDER BY count DESC, se.from_status ASC, se.to_status ASC
        `,
        input.repo ?? null,
        from,
        to
      );

      const details = await prisma.$queryRawUnsafe<Array<{
        eip_number: number;
        title: string | null;
        author: string | null;
        category: string | null;
        repository: string | null;
        from_status: string;
        to_status: string;
        changed_at: Date;
        pr_number: number | null;
      }>>(
        `
        SELECT
          e.eip_number,
          e.title,
          e.author,
          COALESCE(NULLIF(snap.category, ''), NULLIF(snap.type, ''), 'Other') AS category,
          COALESCE(r.name, 'ethereum/EIPs') AS repository,
          se.from_status,
          se.to_status,
          se.changed_at,
          se.pr_number
        FROM eip_status_events se
        JOIN eips e ON e.id = se.eip_id
        LEFT JOIN repositories r ON r.id = se.repository_id
        LEFT JOIN LATERAL (
          SELECT s1.type, s1.category
          FROM eip_snapshots s1
          WHERE s1.eip_id = se.eip_id
            AND (se.repository_id IS NULL OR s1.repository_id = se.repository_id)
          ORDER BY s1.updated_at DESC NULLS LAST
          LIMIT 1
        ) snap ON TRUE
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND ($2::date IS NULL OR se.changed_at >= $2)
          AND ($3::date IS NULL OR se.changed_at <= $3)
          AND se.from_status IS NOT NULL
          AND se.to_status IS NOT NULL
        ORDER BY se.changed_at DESC, e.eip_number DESC
        `,
        input.repo ?? null,
        from,
        to
      );

      const escapeCsv = (value: string | number | null | undefined) =>
        `"${String(value ?? '').replace(/"/g, '""')}"`;

      const totalTransitions = summary.reduce((sum, row) => sum + Number(row.count), 0);
      const summaryHeader = [
        'record_type',
        'repo_filter',
        'from_date',
        'to_date',
        'from_status',
        'to_status',
        'transition_count',
        'share_percent',
        'metric_definition',
      ].join(',');
      const summaryBody = summary.map((row) => {
        const count = Number(row.count);
        const pct = totalTransitions > 0 ? ((count * 100) / totalTransitions).toFixed(2) : '0.00';
        return [
          'summary',
          escapeCsv(input.repo ?? 'all'),
          escapeCsv(from ?? ''),
          escapeCsv(to ?? ''),
          escapeCsv(row.from_status),
          escapeCsv(row.to_status),
          count,
          pct,
          escapeCsv('Number of status transition events matching this from→to pair'),
        ].join(',');
      });

      const detailsHeader = [
        'record_type',
        'repo_filter',
        'proposal_number',
        'title',
        'author',
        'category',
        'repository',
        'from_status',
        'to_status',
        'changed_at_utc',
        'pr_number',
        'metric_definition',
      ].join(',');
      const detailsBody = details.map((row) => [
        'detail',
        escapeCsv(input.repo ?? 'all'),
        row.eip_number,
        escapeCsv(row.title),
        escapeCsv(row.author),
        escapeCsv(row.category),
        escapeCsv(row.repository),
        escapeCsv(row.from_status),
        escapeCsv(row.to_status),
        escapeCsv(row.changed_at.toISOString()),
        row.pr_number ?? '',
        escapeCsv('Event-level row contributing to status transition flow counts'),
      ].join(','));

      const stamp = new Date().toISOString().slice(0, 10);
      return {
        csv: [summaryHeader, ...summaryBody, '', detailsHeader, ...detailsBody].join('\n'),
        filename: `eip-status-transitions-detailed-${stamp}.csv`,
      };
    }),

  exportEIPThroughputDetailedCSV: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      months: z.number().optional().default(12),
    }))
    .handler(async ({ input }) => {
      const monthsParam = Math.max(1, input.months || 12);

      const summary = await prisma.$queryRawUnsafe<Array<{
        month: string;
        status: string;
        count: bigint;
      }>>(
        `
        SELECT
          TO_CHAR(date_trunc('month', se.changed_at), 'YYYY-MM') AS month,
          se.to_status AS status,
          COUNT(*)::bigint AS count
        FROM eip_status_events se
        LEFT JOIN repositories r ON r.id = se.repository_id
        WHERE se.changed_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $2)
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND se.to_status IN ('Draft', 'Review', 'Last Call', 'Final')
        GROUP BY date_trunc('month', se.changed_at), se.to_status
        ORDER BY month ASC, status ASC
        `,
        input.repo ?? null,
        monthsParam - 1
      );

      const details = await prisma.$queryRawUnsafe<Array<{
        month: string;
        eip_number: number;
        title: string | null;
        author: string | null;
        category: string | null;
        repository: string | null;
        to_status: string;
        changed_at: Date;
        pr_number: number | null;
      }>>(
        `
        SELECT
          TO_CHAR(date_trunc('month', se.changed_at), 'YYYY-MM') AS month,
          e.eip_number,
          e.title,
          e.author,
          COALESCE(NULLIF(snap.category, ''), NULLIF(snap.type, ''), 'Other') AS category,
          COALESCE(r.name, 'ethereum/EIPs') AS repository,
          se.to_status,
          se.changed_at,
          se.pr_number
        FROM eip_status_events se
        JOIN eips e ON e.id = se.eip_id
        LEFT JOIN repositories r ON r.id = se.repository_id
        LEFT JOIN LATERAL (
          SELECT s1.type, s1.category
          FROM eip_snapshots s1
          WHERE s1.eip_id = se.eip_id
            AND (se.repository_id IS NULL OR s1.repository_id = se.repository_id)
          ORDER BY s1.updated_at DESC NULLS LAST
          LIMIT 1
        ) snap ON TRUE
        WHERE se.changed_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $2)
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND se.to_status IN ('Draft', 'Review', 'Last Call', 'Final')
        ORDER BY se.changed_at DESC, e.eip_number DESC
        `,
        input.repo ?? null,
        monthsParam - 1
      );

      const escapeCsv = (value: string | number | null | undefined) =>
        `"${String(value ?? '').replace(/"/g, '""')}"`;

      const summaryHeader = [
        'record_type',
        'repo_filter',
        'months_window',
        'month',
        'status',
        'count',
        'metric_definition',
      ].join(',');
      const summaryBody = summary.map((row) => [
        'summary',
        escapeCsv(input.repo ?? 'all'),
        monthsParam,
        escapeCsv(row.month),
        escapeCsv(row.status),
        Number(row.count),
        escapeCsv('Number of status-change events to this status in the given month'),
      ].join(','));

      const detailsHeader = [
        'record_type',
        'repo_filter',
        'months_window',
        'month',
        'proposal_number',
        'title',
        'author',
        'category',
        'repository',
        'to_status',
        'changed_at_utc',
        'pr_number',
        'metric_definition',
      ].join(',');
      const detailsBody = details.map((row) => [
        'detail',
        escapeCsv(input.repo ?? 'all'),
        monthsParam,
        escapeCsv(row.month),
        row.eip_number,
        escapeCsv(row.title),
        escapeCsv(row.author),
        escapeCsv(row.category),
        escapeCsv(row.repository),
        escapeCsv(row.to_status),
        escapeCsv(row.changed_at.toISOString()),
        row.pr_number ?? '',
        escapeCsv('Event-level row contributing to monthly throughput counts'),
      ].join(','));

      const stamp = new Date().toISOString().slice(0, 10);
      return {
        csv: [summaryHeader, ...summaryBody, '', detailsHeader, ...detailsBody].join('\n'),
        filename: `eip-throughput-detailed-${stamp}.csv`,
      };
    }),

  getEIPHeroKPIs: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {

      const periodStart =
        input.from ||
        new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
          .toISOString()
          .split('T')[0];

      return getEIPHeroKPIsCached(input.repo ?? null, periodStart);
    }),

  // ——— Monthly Editor Leaderboard ———
  // Activity-based metric for official editors in the selected month.
};
