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

export const editorsAnalyticsProcedures = {
  getEditorsLeaderboard: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(30),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      return getEditorsLeaderboardCached(
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null,
        input.limit
      );
    }),

  getEditorsLeaderboardExport: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      actor: z.string().optional(),
      detailsOnly: z.boolean().optional(),
    }))
    .handler(async ({ context, input }) => {
      await requireTier(context, 'pro');

      const [summary, details] = await Promise.all([
        getEditorsLeaderboardCached(input.repo ?? null, input.from ?? null, input.to ?? null, 500),
        prisma.$queryRawUnsafe<Array<{
          actor: string;
          pr_number: number;
          repo_name: string | null;
          occurred_at: string;
          action_type: string;
        }>>(
          `
          WITH editor_map AS (
            SELECT canonical, actor_lc
            FROM UNNEST($4::text[], $5::text[]) AS x(canonical, actor_lc)
          ),
          raw_events AS (
            SELECT
              em.canonical AS actor,
              pe.pr_number,
              pe.repository_id,
              pe.event_type AS action_type,
              CASE
                WHEN pe.created_at > COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at) + INTERVAL '30 days'
                  THEN COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at)
                ELSE pe.created_at
              END AS occurred_at
            FROM pr_events pe
            JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
            LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
            WHERE pe.pr_number > 0
              AND pe.created_at <= NOW()
              AND pe.event_type NOT IN ('subscribed', 'mentioned', 'referenced')
          )
          SELECT re.actor, re.pr_number, r.name AS repo_name,
                 TO_CHAR(re.occurred_at, 'YYYY-MM-DD HH24:MI:SS') AS occurred_at,
                 re.action_type
          FROM raw_events re
          LEFT JOIN repositories r ON r.id = re.repository_id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            AND ($2::text IS NULL OR re.occurred_at >= $2::timestamp)
            AND ($3::text IS NULL OR re.occurred_at <= $3::timestamp)
            AND ($6::text IS NULL OR LOWER(re.actor) = LOWER($6))
          ORDER BY re.actor, re.occurred_at ASC
          LIMIT 10000
          `,
          input.repo ?? null,
          input.from ?? null,
          input.to ?? null,
          Array.from(CANONICAL_EIP_EDITORS),
          CANONICAL_EIP_EDITOR_LOWER,
          input.actor ?? null
        ),
      ]);

      const filteredSummary = input.actor
        ? summary.filter((row) => row.actor.toLowerCase() === input.actor!.toLowerCase())
        : summary;

      const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

      const summaryRows = [
        'Rank,Editor,Total Actions,Reviews,Comments,PRs Touched,Median Response (days)',
        ...filteredSummary.map((r, i) =>
          [i + 1, r.actor, r.totalActions, r.reviews, r.comments, r.prsTouched, r.medianResponseDays ?? ''].map(escape).join(',')
        ),
      ];

      const detailRows = [
        '',
        'Editor,PR Number,Repository,Occurred At,Action Type,PR Link',
        ...details.map((r) =>
          [
            r.actor,
            r.pr_number,
            r.repo_name ?? '',
            r.occurred_at,
            r.action_type,
            r.repo_name ? `https://github.com/${r.repo_name}/pull/${r.pr_number}` : '',
          ].map(escape).join(',')
        ),
      ];

      const csv = input.detailsOnly
        ? ['Editor,PR Number,Repository,Occurred At,Action Type,PR Link', ...details.map((r) =>
            [
              r.actor,
              r.pr_number,
              r.repo_name ?? '',
              r.occurred_at,
              r.action_type,
              r.repo_name ? `https://github.com/${r.repo_name}/pull/${r.pr_number}` : '',
            ].map(escape).join(',')
          )].join('\n')
        : [...summaryRows, ...detailRows].join('\n');
      const monthLabel = input.from
        ? `${input.from.slice(0, 7)}`
        : new Date().toISOString().slice(0, 7);
      const actorSuffix = input.actor ? `-${input.actor.toLowerCase()}` : '';
      const filename = `editors-leaderboard${actorSuffix}-${monthLabel}.csv`;

      return { csv, filename };
    }),

  getReviewersLeaderboard: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(30),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      return getReviewersLeaderboardCached(
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null,
        input.limit
      );
    }),

  getEditorsByCategory: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      return getEditorsByCategoryCached(
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null
      );
    }),

  getEditorsRepoDistribution: optionalAuthProcedure
    .input(z.object({
      actor: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      return getEditorsRepoDistributionCached(
        input.actor ?? null,
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null
      );
    }),

  getReviewersRepoDistribution: optionalAuthProcedure
    .input(z.object({
      actor: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      return getReviewersRepoDistributionCached(
        input.actor ?? null,
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null
      );
    }),

  getEditorsMonthlyTrend: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      months: z.number().optional().default(12),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        month: string;
        actor: string;
        count: bigint;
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
              WHEN pe.created_at > COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at) + INTERVAL '30 days'
                THEN COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at)
              ELSE pe.created_at
            END AS occurred_at
          FROM pr_events pe
          JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
          LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
          WHERE pe.pr_number > 0
            AND pe.created_at <= NOW()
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
        )
        SELECT
          TO_CHAR(date_trunc('month', de.occurred_at), 'YYYY-MM') as month,
          de.actor AS actor,
          COUNT(*)::bigint as count
        FROM deduped_events de
        LEFT JOIN repositories r ON r.id = de.repository_id
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND ($2::text IS NULL OR de.occurred_at >= $2::timestamp)
          AND ($3::text IS NULL OR de.occurred_at < (($3::date + INTERVAL '1 day')::timestamp))
          AND (
            ($2::text IS NOT NULL OR $3::text IS NOT NULL)
            OR de.occurred_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $4)
          )
        GROUP BY date_trunc('month', de.occurred_at), de.actor
        ORDER BY month ASC, count DESC
      `,
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null,
        (input.months || 12) - 1,
        Array.from(CANONICAL_EIP_EDITORS),
        CANONICAL_EIP_EDITOR_LOWER
      );
      
      // Group by month and aggregate top editors
      const byMonth: Record<string, Record<string, number>> = {};
      results.forEach(r => {
        if (!byMonth[r.month]) byMonth[r.month] = {};
        byMonth[r.month][r.actor] = Number(r.count);
      });
      
      // Get top editors across all months
      const editorTotals: Record<string, number> = {};
      results.forEach(r => {
        editorTotals[r.actor] = (editorTotals[r.actor] || 0) + Number(r.count);
      });
      const topEditors = Object.entries(editorTotals)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([actor]) => actor);
      
      return Object.entries(byMonth).map(([month, actors]) => ({
        month,
        ...Object.fromEntries(topEditors.map(actor => [actor, actors[actor] || 0])),
      }));
    }),

  getEditorsMonthlyReviewedPRs: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      months: z.number().optional().default(12),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        month: string;
        actor: string;
        count: bigint;
      }>>(
        `
        WITH editor_map AS (
          SELECT canonical, actor_lc
          FROM UNNEST($5::text[], $6::text[]) AS x(canonical, actor_lc)
        ),
        raw_reviews AS (
          SELECT
            em.canonical AS actor,
            pe.pr_number,
            pe.repository_id,
            pe.event_type,
            CASE
              WHEN pe.created_at > COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at) + INTERVAL '30 days'
                THEN COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at)
              ELSE pe.created_at
            END AS occurred_at
          FROM pr_events pe
          JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
          LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
          WHERE pe.pr_number > 0
            AND pe.created_at <= NOW()
            AND pe.event_type IN ('reviewed', 'approved', 'changes_requested')
        ),
        deduped_reviews AS (
          SELECT
            actor,
            pr_number,
            repository_id,
            event_type,
            date_trunc('second', occurred_at) AS occurred_at
          FROM raw_reviews
          GROUP BY actor, pr_number, repository_id, event_type, date_trunc('second', occurred_at)
        )
        SELECT
          TO_CHAR(date_trunc('month', dr.occurred_at), 'YYYY-MM') as month,
          dr.actor,
          COUNT(DISTINCT CONCAT(dr.repository_id::text, ':', dr.pr_number::text))::bigint as count
        FROM deduped_reviews dr
        LEFT JOIN repositories r ON r.id = dr.repository_id
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND ($2::text IS NULL OR dr.occurred_at >= $2::timestamp)
          AND ($3::text IS NULL OR dr.occurred_at < (($3::date + INTERVAL '1 day')::timestamp))
          AND (
            ($2::text IS NOT NULL OR $3::text IS NOT NULL)
            OR dr.occurred_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $4)
          )
        GROUP BY date_trunc('month', dr.occurred_at), dr.actor
        ORDER BY month ASC, count DESC
      `,
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null,
        (input.months || 12) - 1,
        Array.from(CANONICAL_EIP_EDITORS),
        CANONICAL_EIP_EDITOR_LOWER
      );

      const byMonth: Record<string, Record<string, number>> = {};
      results.forEach((r) => {
        if (!byMonth[r.month]) byMonth[r.month] = {};
        byMonth[r.month][r.actor] = Number(r.count);
      });

      const totals: Record<string, number> = {};
      results.forEach((r) => {
        totals[r.actor] = (totals[r.actor] || 0) + Number(r.count);
      });
      const topActors = Object.entries(totals)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([actor]) => actor);

      return Object.entries(byMonth).map(([month, actors]) => ({
        month,
        ...Object.fromEntries(topActors.map((actor) => [actor, actors[actor] || 0])),
      }));
    }),

  getReviewersMonthlyTrend: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      months: z.number().optional().default(12),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        month: string;
        actor: string;
        count: bigint;
      }>>(
        `
        WITH reviewer_map AS (
          SELECT canonical, actor_lc
          FROM UNNEST($3::text[], $4::text[]) AS x(canonical, actor_lc)
        )
        SELECT
          TO_CHAR(date_trunc('month', ca.occurred_at), 'YYYY-MM') as month,
          rm.canonical as actor,
          COUNT(*)::bigint as count
        FROM contributor_activity ca
        JOIN reviewer_map rm ON LOWER(ca.actor) = rm.actor_lc
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE ca.occurred_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $2)
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        GROUP BY date_trunc('month', ca.occurred_at), rm.canonical
        ORDER BY month ASC, count DESC
      `,
        input.repo ?? null,
        (input.months || 12) - 1,
        Array.from(CANONICAL_EIP_REVIEWERS),
        CANONICAL_EIP_REVIEWER_LOWER
      );
      
      // Group by month and aggregate top reviewers
      const byMonth: Record<string, Record<string, number>> = {};
      results.forEach(r => {
        if (!byMonth[r.month]) byMonth[r.month] = {};
        byMonth[r.month][r.actor] = Number(r.count);
      });
      
      // Get top reviewers across all months
      const reviewerTotals: Record<string, number> = {};
      results.forEach(r => {
        reviewerTotals[r.actor] = (reviewerTotals[r.actor] || 0) + Number(r.count);
      });
      const topReviewers = Object.entries(reviewerTotals)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([actor]) => actor);
      
      return Object.entries(byMonth).map(([month, actors]) => ({
        month,
        ...Object.fromEntries(topReviewers.map(actor => [actor, actors[actor] || 0])),
      }));
    }),

  getReviewersMonthlyReviewedPRs: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      months: z.number().optional().default(12),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        month: string;
        actor: string;
        count: bigint;
      }>>(
        `
        WITH reviewer_map AS (
          SELECT canonical, actor_lc
          FROM UNNEST($3::text[], $4::text[]) AS x(canonical, actor_lc)
        ),
        raw_reviews AS (
          SELECT
            rm.canonical AS actor,
            ca.pr_number,
            ca.repository_id,
            ca.occurred_at
          FROM contributor_activity ca
          JOIN reviewer_map rm ON LOWER(ca.actor) = rm.actor_lc
          WHERE ca.pr_number > 0
            AND ca.action_type = 'reviewed'
        )
        SELECT
          TO_CHAR(date_trunc('month', rr.occurred_at), 'YYYY-MM') as month,
          rr.actor,
          COUNT(DISTINCT rr.pr_number)::bigint as count
        FROM raw_reviews rr
        LEFT JOIN repositories r ON r.id = rr.repository_id
        WHERE rr.occurred_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $2)
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        GROUP BY date_trunc('month', rr.occurred_at), rr.actor
        ORDER BY month ASC, count DESC
      `,
        input.repo ?? null,
        (input.months || 12) - 1,
        Array.from(CANONICAL_EIP_REVIEWERS),
        CANONICAL_EIP_REVIEWER_LOWER
      );

      const byMonth: Record<string, Record<string, number>> = {};
      results.forEach((r) => {
        if (!byMonth[r.month]) byMonth[r.month] = {};
        byMonth[r.month][r.actor] = Number(r.count);
      });

      const totals: Record<string, number> = {};
      results.forEach((r) => {
        totals[r.actor] = (totals[r.actor] || 0) + Number(r.count);
      });
      const topActors = Object.entries(totals)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([actor]) => actor);

      return Object.entries(byMonth).map(([month, actors]) => ({
        month,
        ...Object.fromEntries(topActors.map((actor) => [actor, actors[actor] || 0])),
      }));
    }),

  getReviewerCyclesPerPR: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        cycles: number;
        count: bigint;
      }>>(
        `
        WITH reviewer_map AS (
          SELECT canonical, actor_lc
          FROM UNNEST($2::text[], $3::text[]) AS x(canonical, actor_lc)
        ),
        pr_review_counts AS (
          SELECT 
            ca.pr_number,
            ca.repository_id,
            COUNT(DISTINCT rm.canonical) FILTER (WHERE ca.action_type = 'reviewed') as review_cycles
          FROM contributor_activity ca
          JOIN reviewer_map rm ON LOWER(ca.actor) = rm.actor_lc
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          GROUP BY ca.pr_number, ca.repository_id
        )
        SELECT 
          review_cycles::int as cycles,
          COUNT(*)::bigint as count
        FROM pr_review_counts
        WHERE review_cycles > 0
        GROUP BY review_cycles
        ORDER BY cycles ASC
      `,
        input.repo ?? null,
        Array.from(CANONICAL_EIP_REVIEWERS),
        CANONICAL_EIP_REVIEWER_LOWER
      );
      
      return results.map(r => ({
        cycles: r.cycles,
        count: Number(r.count),
      }));
    }),

  getMonthlyReviewTrend: optionalAuthProcedure
    .input(z.object({
      actor: z.string().optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{ month: string; count: bigint }>>(
        `
        SELECT TO_CHAR(date_trunc('month', pe.created_at), 'YYYY-MM') AS month, COUNT(*)::bigint AS count
        FROM pr_events pe
        LEFT JOIN repositories r ON r.id = pe.repository_id
        WHERE (pe.actor_role = 'EDITOR' OR pe.event_type = 'reviewed')
          AND ($1::text IS NULL OR pe.actor = $1)
          AND ($2::text IS NULL OR pe.created_at >= $2::timestamp)
          AND ($3::text IS NULL OR pe.created_at <= $3::timestamp)
          AND ($4::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($4))
        GROUP BY date_trunc('month', pe.created_at)
        ORDER BY month ASC
      `,
        input.actor ?? null,
        input.from ?? '2015-01-01',
        input.to ?? null,
        input.repo ?? null
      );
      return results.map((r) => ({ month: r.month, count: Number(r.count) }));
    }),

  // EIP Analytics Procedures
  getMonthlyEditorLeaderboard: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(10),
      monthYear: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      fromMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      toMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const now = new Date();
      const defaultMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const effectiveFrom = input.fromMonth ?? input.monthYear ?? defaultMonth;
      const effectiveTo = input.toMonth ?? input.monthYear ?? defaultMonth;

      const monthStart = `${effectiveFrom}-01`;
      const [toYear, toMon] = effectiveTo.split('-').map(Number);
      const nextDate = new Date(Date.UTC(toYear, toMon, 1));
      const nextMonth = `${nextDate.getUTCFullYear()}-${String(nextDate.getUTCMonth() + 1).padStart(2, '0')}-01`;

      const allEditors = Array.from(CANONICAL_EIP_EDITORS);
      const repoRows = input.repo
        ? await prisma.$queryRawUnsafe<Array<{ id: number }>>(
            `SELECT id
             FROM repositories
             WHERE LOWER(SPLIT_PART(name, '/', 2)) = LOWER($1)`,
            input.repo
          )
        : [];
      const repoIds = input.repo ? repoRows.map((row) => row.id) : null;

      const results = await prisma.$queryRawUnsafe<Array<{
        actor: string;
        total_actions: bigint;
        prs_touched: bigint;
        eips_actions: bigint;
        ercs_actions: bigint;
        rips_actions: bigint;
        latest_occurred_at: Date | null;
      }>>(
        `
        WITH editor_map AS (
          SELECT canonical, actor_lc
          FROM UNNEST($1::text[], $6::text[]) AS x(canonical, actor_lc)
        ),
        raw_events AS (
          SELECT
            em.canonical AS actor,
            pe.pr_number,
            pe.repository_id,
            pe.event_type,
            LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) AS repo_short,
            CASE
              WHEN pe.created_at > COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at) + INTERVAL '30 days'
                THEN COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at)
              ELSE pe.created_at
            END AS occurred_at
          FROM pr_events pe
          JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
          LEFT JOIN repositories r ON r.id = pe.repository_id
          LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
          WHERE pe.pr_number > 0
            AND pe.created_at <= NOW()
            AND pe.event_type NOT IN ('subscribed', 'mentioned', 'referenced')
        ),
        deduped_events AS (
          SELECT
            actor,
            pr_number,
            repository_id,
            event_type,
            repo_short,
            date_trunc('second', occurred_at) AS occurred_at
          FROM raw_events
          GROUP BY actor, pr_number, repository_id, event_type, repo_short, date_trunc('second', occurred_at)
        )
        SELECT
          de.actor AS actor,
          COUNT(*)::bigint AS total_actions,
          COUNT(DISTINCT CONCAT(de.repository_id::text, ':', de.pr_number::text))::bigint AS prs_touched,
          COUNT(*) FILTER (WHERE de.repo_short = 'eips')::bigint AS eips_actions,
          COUNT(*) FILTER (WHERE de.repo_short = 'ercs')::bigint AS ercs_actions,
          COUNT(*) FILTER (WHERE de.repo_short = 'rips')::bigint AS rips_actions,
          MAX(de.occurred_at) AS latest_occurred_at
        FROM deduped_events de
        WHERE de.occurred_at >= $2::date
          AND de.occurred_at < $3::date
          AND ($5::int[] IS NULL OR de.repository_id = ANY($5))
        GROUP BY de.actor
        ORDER BY total_actions DESC, prs_touched DESC, de.actor ASC
        LIMIT $4
        `,
        allEditors, monthStart, nextMonth, input.limit, repoIds, CANONICAL_EIP_EDITOR_LOWER
      );

      const items = results.map((r) => ({
        actor: r.actor,
        totalActions: Number(r.total_actions),
        prsTouched: Number(r.prs_touched),
        eipsActions: Number(r.eips_actions),
        ercsActions: Number(r.ercs_actions),
        ripsActions: Number(r.rips_actions),
      }));
      const updatedAt = results.reduce<Date | null>((latest, row) => {
        if (!row.latest_occurred_at) return latest;
        if (!latest || row.latest_occurred_at > latest) return row.latest_occurred_at;
        return latest;
      }, null);

      return {
        items,
        updatedAt: updatedAt?.toISOString() ?? null,
      };
    }),

  // ——— Monthly Editor Leaderboard Detailed CSV ———
  // Exports per-action rows for leaderboard editors with PR/review/action metadata.
  exportMonthlyEditorLeaderboardDetailedCSV: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(10),
      monthYear: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      actor: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const now = new Date();
      const baseDate = input.monthYear
        ? new Date(`${input.monthYear}-01T00:00:00.000Z`)
        : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const nextDate = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + 1, 1));
      const monthYear = `${baseDate.getUTCFullYear()}-${String(baseDate.getUTCMonth() + 1).padStart(2, '0')}`;
      const monthStart = `${monthYear}-01`;
      const nextMonth = `${nextDate.getUTCFullYear()}-${String(nextDate.getUTCMonth() + 1).padStart(2, '0')}-01`;

      const allEditors = Array.from(CANONICAL_EIP_EDITORS);
      const repoRows = input.repo
        ? await prisma.$queryRawUnsafe<Array<{ id: number }>>(
            `SELECT id
             FROM repositories
             WHERE LOWER(SPLIT_PART(name, '/', 2)) = LOWER($1)`,
            input.repo
          )
        : [];
      const repoIds = input.repo ? repoRows.map((row) => row.id) : null;

      const rows = await prisma.$queryRawUnsafe<Array<{
        editor: string;
        rank: number;
        total_actions: bigint;
        prs_touched: bigint;
        repo: string | null;
        pr_number: number;
        pr_title: string | null;
        action_type: string;
        occurred_at: Date;
        event_type: string | null;
        review_state: string | null;
        governance_state: string | null;
      }>>(
        `
        WITH editor_map AS (
          SELECT canonical, actor_lc
          FROM UNNEST($1::text[], $6::text[]) AS x(canonical, actor_lc)
        ),
        raw_events AS (
          SELECT
            em.canonical AS editor,
            pe.repository_id,
            pe.pr_number,
            pe.event_type,
            pe.metadata,
            CASE
              WHEN pe.created_at > COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at) + INTERVAL '30 days'
                THEN COALESCE(pr.updated_at, pr.closed_at, pr.merged_at, pr.created_at, pe.created_at)
              ELSE pe.created_at
            END AS occurred_at
          FROM pr_events pe
          JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
          LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
          WHERE pe.pr_number > 0
            AND pe.created_at <= NOW()
            AND pe.event_type NOT IN ('subscribed', 'mentioned', 'referenced')
        ),
        leaders AS (
          SELECT
            re.editor,
            COUNT(*)::bigint AS total_actions,
            COUNT(DISTINCT re.pr_number)::bigint AS prs_touched
          FROM raw_events re
          WHERE re.occurred_at >= $2::date
            AND re.occurred_at < $3::date
            AND ($5::int[] IS NULL OR re.repository_id = ANY($5))
            AND ($7::text IS NULL OR LOWER(re.editor) = LOWER($7))
          GROUP BY re.editor
          ORDER BY total_actions DESC, prs_touched DESC, re.editor ASC
          LIMIT $4
        ),
        ranked AS (
          SELECT
            editor,
            total_actions,
            prs_touched,
            ROW_NUMBER() OVER (ORDER BY total_actions DESC, prs_touched DESC, editor ASC) AS rank
          FROM leaders
        ),
        actions AS (
          SELECT
            r.editor,
            r.rank,
            r.total_actions,
            r.prs_touched,
            repo.name AS repo,
            re.pr_number,
            pr.title AS pr_title,
            re.event_type AS action_type,
            re.occurred_at,
            gs.current_state AS governance_state,
            re.event_type,
            re.metadata->>'review_state' AS review_state
          FROM ranked r
          JOIN raw_events re
            ON LOWER(re.editor) = LOWER(r.editor)
          LEFT JOIN repositories repo
            ON repo.id = re.repository_id
          LEFT JOIN pull_requests pr
            ON pr.pr_number = re.pr_number
           AND pr.repository_id = re.repository_id
          LEFT JOIN pr_governance_state gs
            ON gs.pr_number = re.pr_number
           AND gs.repository_id = re.repository_id
          WHERE re.occurred_at >= $2::date
            AND re.occurred_at < $3::date
            AND ($5::int[] IS NULL OR re.repository_id = ANY($5))
        )
        SELECT
          editor,
          rank,
          total_actions,
          prs_touched,
          repo,
          pr_number,
          pr_title,
          action_type,
          occurred_at,
          event_type,
          review_state,
          governance_state
        FROM actions
        ORDER BY rank ASC, editor ASC, occurred_at DESC
        `,
        allEditors,
        monthStart,
        nextMonth,
        input.limit,
        repoIds,
        CANONICAL_EIP_EDITOR_LOWER,
        input.actor ?? null
      );

      const escapeCsv = (value: string | number | null | undefined) =>
        `"${String(value ?? '').replace(/"/g, '""')}"`;

      const header = [
        'month',
        'rank',
        'editor',
        'total_actions_in_month',
        'prs_touched_in_month',
        'repo',
        'pr_number',
        'pr_title',
        'action_type',
        'event_type',
        'review_state',
        'governance_state',
        'occurred_at_utc',
      ].join(',');

      const body = rows.map((r) => [
        escapeCsv(monthYear),
        r.rank,
        escapeCsv(r.editor),
        Number(r.total_actions),
        Number(r.prs_touched),
        escapeCsv(r.repo),
        r.pr_number,
        escapeCsv(r.pr_title),
        escapeCsv(r.action_type),
        escapeCsv(r.event_type),
        escapeCsv(r.review_state),
        escapeCsv(r.governance_state),
        escapeCsv(r.occurred_at.toISOString()),
      ].join(','));

      return {
        csv: [header, ...body].join('\n'),
        filename: `editor-leaderboard-detailed-${input.repo ?? 'all'}-${input.actor ? `${input.actor.toLowerCase()}-` : ''}${monthYear}.csv`,
      };
    }),

  getEditorPrDrilldown: optionalAuthProcedure
    .input(z.object({
      actor: z.string().optional(),
      from: z.string(),
      to: z.string(),
      metric: z.enum(['all', 'reviews', 'merged', 'closed']).default('all'),
      ohDates: z.array(z.string()).optional(),
    }))
    .handler(async ({ input }) => {
      const ohDates = input.ohDates && input.ohDates.length > 0 ? input.ohDates : null;
      const results = await prisma.$queryRawUnsafe<Array<{
        pr_number: number;
        repo_name: string;
        repo_type: string;
        title: string | null;
        state: string | null;
        merged_at: Date | null;
        editors: string[];
        reviews: bigint;
        comments: bigint;
        merges: bigint;
        eip_numbers: number[];
        last_event_at: Date;
      }>>(
        `
        SELECT
          pe.pr_number,
          r.name AS repo_name,
          LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_type,
          pr.title,
          pr.state,
          pr.merged_at,
          ARRAY_AGG(DISTINCT pe.actor ORDER BY pe.actor) AS editors,
          COUNT(*) FILTER (WHERE pe.event_type IN ('reviewed', 'approved', 'changes_requested'))::bigint AS reviews,
          COUNT(*) FILTER (WHERE pe.event_type IN ('commented', 'issue_comment', 'review_comment'))::bigint AS comments,
          COUNT(*) FILTER (WHERE pe.event_type = 'merged')::bigint AS merges,
          COALESCE(ARRAY_AGG(DISTINCT pei.eip_number) FILTER (WHERE pei.eip_number IS NOT NULL), '{}') AS eip_numbers,
          MAX(pe.created_at) AS last_event_at
        FROM pr_events pe
        JOIN repositories r ON pe.repository_id = r.id
        LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
        LEFT JOIN pull_request_eips pei ON pei.pr_number = pe.pr_number AND pei.repository_id = pe.repository_id
        WHERE ($1::text IS NULL OR LOWER(pe.actor) = LOWER($1))
          AND ($1::text IS NOT NULL OR LOWER(pe.actor) = ANY($5::text[]))
          AND pe.created_at >= $2::date
          AND pe.created_at < $3::date + INTERVAL '1 day'
          AND ($4::text[] IS NULL OR TO_CHAR(pe.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') = ANY($4::text[]))
          AND (
            $6::text = 'all'
            OR ($6::text = 'reviews' AND pe.event_type IN ('reviewed', 'approved', 'changes_requested', 'commented', 'issue_comment', 'review_comment'))
            OR ($6::text = 'merged' AND (pr.merged_at IS NOT NULL OR pe.event_type = 'merged'))
            OR ($6::text = 'closed' AND pr.state = 'closed' AND pr.merged_at IS NULL)
          )
        GROUP BY pe.pr_number, r.name, repo_type, pr.title, pr.state, pr.merged_at
        ORDER BY MAX(pe.created_at) DESC
        LIMIT 150
        `,
        input.actor ?? null,
        input.from,
        input.to,
        ohDates,
        CANONICAL_EIP_EDITOR_LOWER,
        input.metric
      );
      return results.map((r) => ({
        prNumber: r.pr_number,
        repoName: r.repo_name,
        repoType: r.repo_type,
        title: r.title ?? `PR #${r.pr_number}`,
        state: r.merged_at ? 'merged' : (r.state ?? 'open'),
        mergedAt: r.merged_at?.toISOString() ?? null,
        editors: r.editors,
        reviews: Number(r.reviews),
        comments: Number(r.comments),
        merges: Number(r.merges),
        eipNumbers: r.eip_numbers.map(Number),
        lastEventAt: r.last_event_at.toISOString(),
        githubUrl: `https://github.com/${r.repo_name}/pull/${r.pr_number}`,
      }));
    }),
};
