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

export const prsAnalyticsProcedures = {
  getPRMonthlyActivity: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});

      return getPRMonthlyActivityCached(
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null
      );
    }),

  getPROpenState: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      try {
        void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});
        return await getPROpenStateCached(input.repo ?? null);
      } catch (error) {
        if (isConnectionSaturationError(error)) {
          console.warn("analytics.getPROpenState: returning fallback due to DB connection saturation");
          return {
            totalOpen: 0,
            medianAge: 0,
            oldestPR: null,
          };
        }
        throw error;
      }
    }),

  getPRGovernanceStates: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});
      return getPRGovernanceStatesCached(input.repo ?? null);
    }),

  getPRLabels: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});

      const results = await prisma.$queryRawUnsafe<Array<{
        label: string;
        count: bigint;
      }>>(`
        WITH pr_metadata AS (
          SELECT 
            pr.pr_number,
            pr.repository_id,
            CASE 
              WHEN pr.merged_at IS NOT NULL THEN 'merged'
              WHEN pr.created_at <= NOW() AND pr.merged_at IS NULL AND pr.closed_at IS NULL THEN 'open'
              ELSE 'closed'
            END as state
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          WHERE pr.created_at <= NOW()
            AND pr.merged_at IS NULL
            AND pr.closed_at IS NULL
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ),
        current_labels AS (
          SELECT DISTINCT ON (e.pr_number, e.repository_id, e.metadata->>'label')
            e.pr_number,
            e.repository_id,
            e.metadata->>'label' as label
          FROM pr_events e
          WHERE e.event_type IN ('labeled', 'unlabeled')
          ORDER BY e.pr_number, e.repository_id, e.metadata->>'label', 
                   CASE WHEN e.event_type = 'labeled' THEN 1 ELSE 0 END DESC,
                   e.created_at DESC
        )
        SELECT 
          cl.label,
          COUNT(DISTINCT cl.pr_number)::bigint as count
        FROM current_labels cl
        JOIN pr_metadata pm ON cl.pr_number = pm.pr_number AND cl.repository_id = pm.repository_id
        WHERE cl.label IS NOT NULL
        GROUP BY cl.label
        ORDER BY count DESC
      `, input.repo || null);

      return results.map(r => ({
        label: r.label,
        count: Number(r.count),
      }));
    }),

  getPRLifecycleFunnel: optionalAuthProcedure
    .input(z.object({}))
    .handler(async () => {

      const results = await prisma.$queryRawUnsafe<Array<{
        stage: string;
        count: bigint;
        percentage: number;
      }>>(`
        WITH pr_stages AS (
          SELECT 
            pr.pr_number,
            CASE 
              WHEN pr.merged_at IS NOT NULL THEN 'merged'
              WHEN pr.closed_at IS NOT NULL THEN 'closed'
              WHEN EXISTS (
                SELECT 1 FROM contributor_activity ca 
                WHERE ca.pr_number = pr.pr_number 
                  AND ca.repository_id = pr.repository_id
                  AND ca.action_type = 'reviewed'
              ) THEN 'reviewed'
              ELSE 'created'
            END as stage
          FROM pull_requests pr
        )
        SELECT 
          stage,
          COUNT(*)::bigint as count,
          ROUND((COUNT(*) * 100.0 / (SELECT COUNT(*) FROM pull_requests))::numeric, 1)::numeric as percentage
        FROM pr_stages
        GROUP BY stage
        ORDER BY 
          CASE stage
            WHEN 'created' THEN 1
            WHEN 'reviewed' THEN 2
            WHEN 'merged' THEN 3
            WHEN 'closed' THEN 4
          END
      `);

      return results.map(r => ({
        stage: r.stage,
        count: Number(r.count),
        percentage: Number(r.percentage),
      }));
    }),

  getPRTimeToOutcome: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      return getPRTimeToOutcomeCached(input.repo ?? null);
    }),

  getPRStaleness: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      return getPRStalenessCached(input.repo ?? null);
    }),

  getPRStaleHighRisk: optionalAuthProcedure
    .input(z.object({
      days: z.number().optional().default(30),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {

      const results = await prisma.$queryRawUnsafe<Array<{
        pr_number: number;
        repo: string;
        title: string;
        author: string;
        age_days: number;
        last_activity: string;
      }>>(`
        open_prs AS (
          SELECT 
            pr.pr_number,
            r.name as repo,
            pr.title,
            pr.author,
            EXTRACT(DAY FROM (NOW() - pr.created_at))::int as age_days,
            GREATEST(
              (SELECT MAX(created_at) FROM pr_events e 
               WHERE e.pr_number = pr.pr_number 
                 AND e.repository_id = pr.repository_id),
              (SELECT MAX(occurred_at) FROM contributor_activity ca 
               WHERE ca.pr_number = pr.pr_number 
                 AND ca.repository_id = pr.repository_id)
            ) as last_activity
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          WHERE pr.created_at <= NOW()
            AND pr.merged_at IS NULL
            AND pr.closed_at IS NULL
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            AND EXISTS (
              SELECT 1 FROM pr_governance_state gs
              WHERE gs.pr_number = pr.pr_number
                AND gs.repository_id = pr.repository_id
            )
        )
        SELECT 
          pr_number,
          repo,
          title,
          author,
          age_days,
          COALESCE(TO_CHAR(last_activity, 'YYYY-MM-DD'), 'Never') as last_activity
        FROM open_prs
        WHERE last_activity IS NULL 
           OR EXTRACT(DAY FROM (NOW() - last_activity)) >= $2
        ORDER BY age_days DESC
        LIMIT 20
      `, input.repo || null, input.days);

      return results.map(r => ({
        prNumber: r.pr_number,
        repo: r.repo,
        title: r.title,
        author: r.author,
        ageDays: r.age_days,
        lastActivity: r.last_activity,
      }));
    }),

  // Month-scoped hero KPIs (end-of-period snapshot)
  getPRMonthHeroKPIs: optionalAuthProcedure
    .input(z.object({
      year: z.number(),
      month: z.number(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const monthStr = `${input.year}-${String(input.month).padStart(2, '0')}`;
      try {
        void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});
        return await getPRMonthHeroKPIsCached(input.repo ?? null, monthStr);
      } catch (error) {
        if (isConnectionSaturationError(error)) {
          console.warn("analytics.getPRMonthHeroKPIs: returning fallback due to DB connection saturation");
          return {
            month: monthStr,
            openPRs: 0,
            newPRs: 0,
            mergedPRs: 0,
            closedUnmerged: 0,
            netDelta: 0,
          };
        }
        throw error;
      }
    }),

  // Open PR classification (DRAFT, TYPO, NEW_EIP, STATUS_CHANGE, OTHER) — one bucket per PR
  getPROpenClassification: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});

      const results = await prisma.$queryRawUnsafe<Array<{
        category: string;
        count: bigint;
      }>>(`
        WITH month_ctx AS (
          SELECT
            $2::text AS month_key,
            ($2::text || '-01')::date AS month_start,
            (($2::text || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::timestamp AS month_end
        ),
        snapshot_ctx AS (
          SELECT
            CASE
              WHEN $2::text IS NULL THEN NOW()::timestamp
              WHEN (SELECT month_key FROM month_ctx) = TO_CHAR(CURRENT_DATE, 'YYYY-MM') THEN NOW()::timestamp
              ELSE (SELECT month_end FROM month_ctx)
            END AS snapshot_ts
        ),
        open_prs AS (
          SELECT pr.id AS pr_id, pr.pr_number, pr.repository_id, pr.title, pr.labels, gs.category
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          LEFT JOIN pr_governance_state gs ON pr.pr_number = gs.pr_number AND pr.repository_id = gs.repository_id
          CROSS JOIN snapshot_ctx sc
          WHERE pr.created_at <= sc.snapshot_ts
            AND (pr.merged_at IS NULL OR pr.merged_at > sc.snapshot_ts)
            AND (pr.closed_at IS NULL OR pr.closed_at > sc.snapshot_ts)
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ),
        classified AS (
          SELECT op.pr_id,
            COALESCE(op.category, CASE
              WHEN LOWER(COALESCE(op.title, '')) LIKE '%typo%' OR LOWER(COALESCE(op.title, '')) LIKE '%fix typo%'
                OR LOWER(COALESCE(op.title, '')) LIKE '%editorial%' OR LOWER(COALESCE(op.title, '')) LIKE '%grammar%' THEN 'Typo'
              WHEN COALESCE(op.labels, ARRAY[]::text[]) && ARRAY['c-status', 'c-update']::text[] THEN 'Status Change'
              WHEN EXISTS (
                SELECT 1 FROM pull_request_eips pre
                JOIN eips e ON e.eip_number = pre.eip_number
                JOIN eip_snapshots s ON s.eip_id = e.id
                WHERE pre.pr_number = op.pr_number AND pre.repository_id = op.repository_id AND s.status = 'Draft'
              ) THEN 'New EIP'
              WHEN LOWER(COALESCE(op.title, '')) LIKE '%status%' OR LOWER(COALESCE(op.title, '')) LIKE '%draft%'
                OR LOWER(COALESCE(op.title, '')) LIKE '%review%' OR LOWER(COALESCE(op.title, '')) LIKE '%last call%'
                OR LOWER(COALESCE(op.title, '')) LIKE '%final%' OR LOWER(COALESCE(op.title, '')) LIKE '%withdrawn%'
                OR LOWER(COALESCE(op.title, '')) LIKE '%stagnant%' OR LOWER(COALESCE(op.title, '')) LIKE '%living%'
                OR LOWER(COALESCE(op.title, '')) LIKE '%wip%' THEN 'PR DRAFT'
              ELSE 'Content Edit'
            END) AS category
          FROM open_prs op
        )
        SELECT category, COUNT(*)::bigint AS count
        FROM classified
        GROUP BY category
        ORDER BY count DESC
      `, input.repo || null, input.month ?? null);

      const order = ['PR DRAFT', 'Typo', 'New EIP', 'Status Change', 'Website', 'Tooling', 'EIP-1', 'Content Edit'];
      const byCat = Object.fromEntries(results.map(r => [r.category, Number(r.count)]));
      return order.map(category => ({ category, count: byCat[category] ?? 0 }));
    }),

  // Real cross-tab: process type × governance state per PR for a given month context
  getPRProcessParticipantCrossTab: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});
      const results = await prisma.$queryRawUnsafe<Array<{
        process_type: string;
        gov_state: string;
        count: bigint;
      }>>(`
        WITH month_ctx AS (
          SELECT
            $2::text AS month_key,
            ($2::text || '-01')::date AS month_start,
            (($2::text || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::timestamp AS month_end
        ),
        snapshot_ctx AS (
          SELECT
            CASE
              WHEN $2::text IS NULL THEN NOW()::timestamp
              WHEN (SELECT month_key FROM month_ctx) = TO_CHAR(CURRENT_DATE, 'YYYY-MM') THEN NOW()::timestamp
              ELSE (SELECT month_end FROM month_ctx)
            END AS snapshot_ts
        ),
        open_prs AS (
          SELECT pr.pr_number, pr.repository_id, pr.title, pr.labels, gs.category, gs.current_state, gs.subcategory
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          LEFT JOIN pr_governance_state gs ON pr.pr_number = gs.pr_number AND pr.repository_id = gs.repository_id
          CROSS JOIN snapshot_ctx sc
          WHERE pr.created_at <= sc.snapshot_ts
            AND (pr.merged_at IS NULL OR pr.merged_at > sc.snapshot_ts)
            AND (pr.closed_at IS NULL OR pr.closed_at > sc.snapshot_ts)
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ),
        classified AS (
          SELECT pr_number, repository_id,
            COALESCE(category, CASE
              WHEN LOWER(COALESCE(title, '')) ~ 'typo|fix typo|editorial|grammar' THEN 'Typo'
              WHEN COALESCE(labels, ARRAY[]::text[]) && ARRAY['c-status', 'c-update']::text[] THEN 'Status Change'
              WHEN LOWER(COALESCE(title, '')) ~ 'status|draft|review|last call|final|withdrawn|stagnant|living|wip' THEN 'PR DRAFT'
              ELSE 'Content Edit'
            END) AS process_type,
            COALESCE(
              CASE WHEN subcategory IN ('Waiting on Editor', 'Waiting on Author', 'AWAITED') THEN subcategory END,
              CASE
                WHEN COALESCE(current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR', 'WAITING_EDITOR') THEN 'Waiting on Editor'
                WHEN COALESCE(current_state, 'NO_STATE') IN ('WAITING_ON_AUTHOR', 'WAITING_AUTHOR') THEN 'Waiting on Author'
                WHEN COALESCE(current_state, 'NO_STATE') = 'DRAFT' THEN 'AWAITED'
                ELSE 'Uncategorized'
              END
            ) AS gov_state
          FROM open_prs
        )
        SELECT process_type, gov_state, COUNT(*)::bigint AS count
        FROM classified
        GROUP BY process_type, gov_state
        ORDER BY process_type, count DESC
      `, input.repo || null, input.month ?? null);

      return results.map(r => ({
        processType: r.process_type,
        govState: r.gov_state,
        count: Number(r.count),
      }));
    }),

  // Batch: process classification counts for every month in [from, to] — replaces N individual calls
  getPROpenClassificationTimeline: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      to: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});
      const results = await prisma.$queryRawUnsafe<Array<{
        month: string;
        category: string;
        count: bigint;
      }>>(`
        WITH months AS (
          SELECT TO_CHAR(gs, 'YYYY-MM') AS month,
                 (gs + INTERVAL '1 month' - INTERVAL '1 day')::timestamp AS snapshot_ts
          FROM GENERATE_SERIES(
            COALESCE($2::text || '-01', TO_CHAR(NOW() - INTERVAL '24 months', 'YYYY-MM-01'))::date,
            COALESCE($3::text || '-01', TO_CHAR(NOW(), 'YYYY-MM-01'))::date,
            '1 month'::interval
          ) gs
        ),
        open_prs AS (
          SELECT m.month,
                 pr.id AS pr_id, pr.pr_number, pr.repository_id, pr.title, pr.labels, gs.category
          FROM months m
          JOIN pull_requests pr ON pr.created_at <= m.snapshot_ts
            AND (pr.merged_at IS NULL OR pr.merged_at > m.snapshot_ts)
            AND (pr.closed_at IS NULL OR pr.closed_at > m.snapshot_ts)
          JOIN repositories r ON pr.repository_id = r.id
          LEFT JOIN pr_governance_state gs ON pr.pr_number = gs.pr_number AND pr.repository_id = gs.repository_id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ),
        classified AS (
          SELECT month, pr_id,
            COALESCE(category, CASE
              WHEN LOWER(COALESCE(title, '')) ~ 'typo|fix typo|editorial|grammar' THEN 'Typo'
              WHEN COALESCE(labels, ARRAY[]::text[]) && ARRAY['c-status', 'c-update']::text[] THEN 'Status Change'
              WHEN LOWER(COALESCE(title, '')) ~ 'status|draft|review|last call|final|withdrawn|stagnant|living|wip' THEN 'PR DRAFT'
              ELSE 'Content Edit'
            END) AS category
          FROM open_prs
        )
        SELECT month, category, COUNT(*)::bigint AS count
        FROM classified
        GROUP BY month, category
        ORDER BY month, count DESC
      `, input.repo || null, input.from ?? null, input.to ?? null);

      const byMonth: Record<string, Array<{ category: string; count: number }>> = {};
      const order = ['PR DRAFT', 'Typo', 'New EIP', 'Status Change', 'Website', 'Tooling', 'EIP-1', 'Content Edit'];
      for (const r of results) {
        if (!byMonth[r.month]) byMonth[r.month] = [];
        byMonth[r.month].push({ category: r.category, count: Number(r.count) });
      }
      return Object.entries(byMonth).map(([month, rows]) => ({
        month,
        rows: order.map(cat => ({ category: cat, count: rows.find(r => r.category === cat)?.count ?? 0 })),
      }));
    }),

  // Batch: governance waiting state counts for every month in [from, to] — replaces N individual calls
  getPRGovernanceWaitingStateTimeline: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      to: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});
      const results = await prisma.$queryRawUnsafe<Array<{
        month: string;
        state: string;
        count: bigint;
      }>>(`
        WITH months AS (
          SELECT TO_CHAR(gs, 'YYYY-MM') AS month,
                 (gs + INTERVAL '1 month' - INTERVAL '1 day')::timestamp AS snapshot_ts
          FROM GENERATE_SERIES(
            COALESCE($2::text || '-01', TO_CHAR(NOW() - INTERVAL '24 months', 'YYYY-MM-01'))::date,
            COALESCE($3::text || '-01', TO_CHAR(NOW(), 'YYYY-MM-01'))::date,
            '1 month'::interval
          ) gs
        ),
        open_with_state AS (
          SELECT m.month, pr.pr_number,
                 COALESCE(
                   CASE WHEN gs.subcategory IN ('Waiting on Editor', 'Waiting on Author', 'AWAITED') THEN gs.subcategory END,
                   CASE
                     WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR', 'WAITING_EDITOR') THEN 'Waiting on Editor'
                     WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_AUTHOR', 'WAITING_AUTHOR') THEN 'Waiting on Author'
                     WHEN COALESCE(gs.current_state, 'NO_STATE') = 'DRAFT' THEN 'AWAITED'
                     ELSE NULL
                   END
                 ) AS state
          FROM months m
          JOIN pull_requests pr ON pr.created_at <= m.snapshot_ts
            AND (pr.merged_at IS NULL OR pr.merged_at > m.snapshot_ts)
            AND (pr.closed_at IS NULL OR pr.closed_at > m.snapshot_ts)
          JOIN repositories r ON pr.repository_id = r.id
          LEFT JOIN pr_governance_state gs ON pr.pr_number = gs.pr_number AND pr.repository_id = gs.repository_id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            AND COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR','WAITING_EDITOR','WAITING_ON_AUTHOR','WAITING_AUTHOR','DRAFT','NO_STATE')
        )
        SELECT month, state, COUNT(*)::bigint AS count
        FROM open_with_state
        WHERE state IS NOT NULL
          AND state IN ('Waiting on Editor', 'Waiting on Author', 'AWAITED')
        GROUP BY month, state
        ORDER BY month, count DESC
      `, input.repo || null, input.from ?? null, input.to ?? null);

      const byMonth: Record<string, Array<{ state: string; label: string; count: number; medianWaitDays: null; oldestPRNumber: null; oldestWaitDays: null }>> = {};
      for (const r of results) {
        if (!byMonth[r.month]) byMonth[r.month] = [];
        byMonth[r.month].push({ state: r.state, label: r.state, count: Number(r.count), medianWaitDays: null, oldestPRNumber: null, oldestWaitDays: null });
      }
      return Object.entries(byMonth).map(([month, rows]) => ({ month, rows }));
    }),

  // Governance waiting state with median wait and oldest PR per bucket
  getPRGovernanceWaitingState: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});

      const results = await prisma.$queryRawUnsafe<Array<{
        state: string;
        label: string;
        count: bigint;
        median_wait_days: number | null;
        oldest_pr_number: number | null;
        oldest_wait_days: number | null;
      }>>(`
        WITH month_ctx AS (
          SELECT
            $2::text AS month_key,
            ($2::text || '-01')::date AS month_start,
            (($2::text || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::timestamp AS month_end
        ),
        snapshot_ctx AS (
          SELECT
            CASE
              WHEN $2::text IS NULL THEN NOW()::timestamp
              WHEN (SELECT month_key FROM month_ctx) = TO_CHAR(CURRENT_DATE, 'YYYY-MM') THEN NOW()::timestamp
              ELSE (SELECT month_end FROM month_ctx)
            END AS snapshot_ts
        ),
        open_with_state AS (
          SELECT pr.pr_number, pr.repository_id, r.name AS repo_name,
                 COALESCE(
                   CASE WHEN gs.subcategory IN ('Waiting on Editor', 'Waiting on Author', 'AWAITED') THEN gs.subcategory END,
                   CASE
                     WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR', 'WAITING_EDITOR') THEN 'Waiting on Editor'
                     WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_AUTHOR', 'WAITING_AUTHOR') THEN 'Waiting on Author'
                     WHEN COALESCE(gs.current_state, 'NO_STATE') = 'DRAFT' THEN 'AWAITED'
                     ELSE NULL
                   END
                 ) AS state,
                 gs.waiting_since,
                 sc.snapshot_ts
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          LEFT JOIN pr_governance_state gs ON pr.pr_number = gs.pr_number AND pr.repository_id = gs.repository_id
          CROSS JOIN snapshot_ctx sc
          WHERE pr.created_at <= sc.snapshot_ts
            AND (pr.merged_at IS NULL OR pr.merged_at > sc.snapshot_ts)
            AND (pr.closed_at IS NULL OR pr.closed_at > sc.snapshot_ts)
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            AND COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR', 'WAITING_EDITOR', 'WAITING_ON_AUTHOR', 'WAITING_AUTHOR', 'DRAFT', 'NO_STATE')
        ),
        wait_days AS (
          SELECT state, pr_number,
                 GREATEST(
                   0,
                   EXTRACT(DAY FROM (snapshot_ts - COALESCE(waiting_since, snapshot_ts)))
                 )::int AS wait_days
          FROM open_with_state
          WHERE state IS NOT NULL
        ),
        by_state AS (
          SELECT state,
                 COUNT(*)::bigint AS count,
                 PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY wait_days)::numeric AS median_wait_days,
                 MIN(wait_days) AS min_days
          FROM wait_days GROUP BY state
        ),
        oldest_per_state AS (
          SELECT DISTINCT ON (wd.state) wd.state, wd.pr_number AS oldest_pr_number, wd.wait_days AS oldest_wait_days
          FROM wait_days wd
          ORDER BY wd.state, wd.wait_days DESC
        )
        SELECT bs.state,
               bs.state AS label,
               bs.count,
               bs.median_wait_days::numeric,
               op.oldest_pr_number,
               op.oldest_wait_days::numeric
        FROM by_state bs
        LEFT JOIN oldest_per_state op ON op.state = bs.state
        ORDER BY bs.count DESC
      `, input.repo || null, input.month ?? null);

      return results.map(r => ({
        state: r.state,
        label: r.label,
        count: Number(r.count),
        medianWaitDays: r.median_wait_days != null ? Math.round(Number(r.median_wait_days)) : null,
        oldestPRNumber: r.oldest_pr_number ?? null,
        oldestWaitDays: r.oldest_wait_days != null ? Math.round(Number(r.oldest_wait_days)) : null,
      }));
    }),

  // Export: open PRs with governance state (for CSV/JSON download)
  getPROpenExport: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      void maybeReconcileOpenPRs(input.repo ?? null).catch(() => {});

      const rows = await prisma.$queryRawUnsafe<Array<{
        pr_number: number;
        repo: string;
        title: string | null;
        author: string | null;
        created_at: string;
        state: string;
        waiting_since: string | null;
        last_event_type: string | null;
        linked_eips: string | null;
        labels: string[];
        process_type: string;
        last_review_date: string | null;
        last_activity_date: string | null;
      }>>(`
        WITH month_ctx AS (
          SELECT
            $2::text AS month_key,
            ($2::text || '-01')::date AS month_start,
            (($2::text || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::timestamp AS month_end
        ),
        snapshot_ctx AS (
          SELECT
            CASE
              WHEN $2::text IS NULL THEN NOW()::timestamp
              WHEN (SELECT month_key FROM month_ctx) = TO_CHAR(CURRENT_DATE, 'YYYY-MM') THEN NOW()::timestamp
              ELSE (SELECT month_end FROM month_ctx)
            END AS snapshot_ts
        )
        SELECT pr.pr_number, r.name AS repo, pr.title, pr.author,
               TO_CHAR(pr.created_at, 'YYYY-MM-DD') AS created_at,
               COALESCE(
                 CASE WHEN gs.subcategory IN ('Waiting on Editor', 'Waiting on Author', 'AWAITED') THEN gs.subcategory END,
                 CASE
                   WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR', 'WAITING_EDITOR') THEN 'Waiting on Editor'
                   WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_AUTHOR', 'WAITING_AUTHOR') THEN 'Waiting on Author'
                   WHEN COALESCE(gs.current_state, 'NO_STATE') = 'DRAFT' THEN 'AWAITED'
                   ELSE 'Uncategorized'
                 END
               ) AS state,
               TO_CHAR(gs.waiting_since, 'YYYY-MM-DD') AS waiting_since,
               COALESCE(gs.reason, gs.last_event_type) AS last_event_type,
               (SELECT STRING_AGG(pre.eip_number::text, ',') FROM pull_request_eips pre WHERE pre.pr_number = pr.pr_number AND pre.repository_id = pr.repository_id) AS linked_eips,
               COALESCE(pr.labels, ARRAY[]::text[]) AS labels,
               CASE
                 WHEN LOWER(COALESCE(pr.title, '')) ~ 'typo|spelling|grammar|editorial' THEN 'Typo'
                 WHEN pr.labels @> ARRAY['c-new']::text[] THEN 'New EIP'
                 WHEN LOWER(COALESCE(pr.title, '')) ~ 'website|jekyll|_config' THEN 'Website'
                 WHEN pr.labels && ARRAY['dependencies']::text[] OR LOWER(COALESCE(pr.title, '')) ~ '^bump ' THEN 'Tooling'
                 WHEN pr.labels @> ARRAY['c-status']::text[] THEN 'Status Change'
                 WHEN pr.labels @> ARRAY['c-update']::text[] THEN 'Content Edit'
                 ELSE 'Other'
               END AS process_type,
               (SELECT TO_CHAR(MAX(pe.created_at), 'YYYY-MM-DD') 
                FROM pr_events pe 
                WHERE pe.pr_number = pr.pr_number 
                  AND pe.repository_id = pr.repository_id 
                  AND pe.event_type = 'reviewed'
                  AND pe.created_at <= sc.snapshot_ts) AS last_review_date,
               TO_CHAR(
                 GREATEST(
                   COALESCE(pr.created_at, NOW()),
                   COALESCE((SELECT MAX(pe.created_at) FROM pr_events pe WHERE pe.pr_number = pr.pr_number AND pe.repository_id = pr.repository_id AND pe.created_at <= sc.snapshot_ts), pr.created_at)
                 ),
                 'YYYY-MM-DD'
               ) AS last_activity_date
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        LEFT JOIN pr_governance_state gs ON pr.pr_number = gs.pr_number AND pr.repository_id = gs.repository_id
        CROSS JOIN snapshot_ctx sc
        WHERE pr.created_at <= sc.snapshot_ts
          AND (pr.merged_at IS NULL OR pr.merged_at > sc.snapshot_ts)
          AND (pr.closed_at IS NULL OR pr.closed_at > sc.snapshot_ts)
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY pr.created_at ASC
        LIMIT 5000
      `, input.repo || null, input.month ?? null);

      return rows.map(r => ({
        prNumber: r.pr_number,
        repo: r.repo,
        title: r.title,
        author: r.author,
        createdAt: r.created_at,
        governanceState: r.state,
        waitingSince: r.waiting_since,
        lastEventType: r.last_event_type,
        linkedEIPs: r.linked_eips ?? null,
        labels: Array.isArray(r.labels) ? r.labels : [],
        processType: r.process_type,
        lastReviewAt: r.last_review_date ?? null,
        lastActivityAt: r.last_activity_date ?? null,
      }));
    }),

  getPRMergedExport: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      const rows = await prisma.$queryRawUnsafe<Array<{
        pr_number: number;
        repo: string;
        title: string | null;
        author: string | null;
        created_at: string;
        state: string;
        waiting_since: string | null;
        last_event_type: string | null;
        linked_eips: string | null;
        labels: string[];
        process_type: string;
        last_review_date: string | null;
        last_activity_date: string | null;
      }>>(`
        WITH month_ctx AS (
          SELECT
            $2::text AS month_key,
            ($2::text || '-01')::date AS month_start,
            (($2::text || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::timestamp AS month_end
        ),
        snapshot_ctx AS (
          SELECT
            CASE
              WHEN $2::text IS NULL THEN NOW()::timestamp
              WHEN (SELECT month_key FROM month_ctx) = TO_CHAR(CURRENT_DATE, 'YYYY-MM') THEN NOW()::timestamp
              ELSE (SELECT month_end FROM month_ctx)
            END AS snapshot_ts
        )
        SELECT pr.pr_number, r.name AS repo, pr.title, pr.author,
               TO_CHAR(pr.created_at, 'YYYY-MM-DD') AS created_at,
               COALESCE(
                 CASE WHEN gs.subcategory IN ('Waiting on Editor', 'Waiting on Author', 'AWAITED') THEN gs.subcategory END,
                 CASE
                   WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR', 'WAITING_EDITOR') THEN 'Waiting on Editor'
                   WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_AUTHOR', 'WAITING_AUTHOR') THEN 'Waiting on Author'
                   WHEN COALESCE(gs.current_state, 'NO_STATE') = 'DRAFT' THEN 'AWAITED'
                   ELSE 'Uncategorized'
                 END
               ) AS state,
               TO_CHAR(gs.waiting_since, 'YYYY-MM-DD') AS waiting_since,
               COALESCE(gs.reason, gs.last_event_type) AS last_event_type,
               (SELECT STRING_AGG(pre.eip_number::text, ',') FROM pull_request_eips pre WHERE pre.pr_number = pr.pr_number AND pre.repository_id = pr.repository_id) AS linked_eips,
               COALESCE(pr.labels, ARRAY[]::text[]) AS labels,
               CASE
                 WHEN LOWER(COALESCE(pr.title, '')) ~ 'typo|spelling|grammar|editorial' THEN 'Typo'
                 WHEN pr.labels @> ARRAY['c-new']::text[] THEN 'New EIP'
                 WHEN LOWER(COALESCE(pr.title, '')) ~ 'website|jekyll|_config' THEN 'Website'
                 WHEN pr.labels && ARRAY['dependencies']::text[] OR LOWER(COALESCE(pr.title, '')) ~ '^bump ' THEN 'Tooling'
                 WHEN pr.labels @> ARRAY['c-status']::text[] THEN 'Status Change'
                 WHEN pr.labels @> ARRAY['c-update']::text[] THEN 'Content Edit'
                 ELSE 'Other'
               END AS process_type,
               (SELECT TO_CHAR(MAX(pe.created_at), 'YYYY-MM-DD') 
                FROM pr_events pe 
                WHERE pe.pr_number = pr.pr_number 
                  AND pe.repository_id = pr.repository_id 
                  AND pe.event_type = 'reviewed'
                  AND pe.created_at <= sc.snapshot_ts) AS last_review_date,
               TO_CHAR(
                 GREATEST(
                   COALESCE(pr.created_at, NOW()),
                   COALESCE((SELECT MAX(pe.created_at) FROM pr_events pe WHERE pe.pr_number = pr.pr_number AND pe.repository_id = pr.repository_id AND pe.created_at <= sc.snapshot_ts), pr.created_at)
                 ),
                 'YYYY-MM-DD'
               ) AS last_activity_date
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        LEFT JOIN pr_governance_state gs ON pr.pr_number = gs.pr_number AND pr.repository_id = gs.repository_id
        CROSS JOIN snapshot_ctx sc
        WHERE pr.created_at <= sc.snapshot_ts
          AND pr.merged_at IS NOT NULL
          AND (CASE WHEN $2::text IS NOT NULL THEN pr.merged_at >= (SELECT month_start FROM month_ctx) ELSE TRUE END)
          AND pr.merged_at <= sc.snapshot_ts
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY pr.merged_at DESC
        LIMIT 5000
      `, input.repo || null, input.month ?? null);

      return rows.map(r => ({
        prNumber: r.pr_number,
        repo: r.repo,
        title: r.title,
        author: r.author,
        createdAt: r.created_at,
        governanceState: r.state,
        waitingSince: r.waiting_since,
        lastEventType: r.last_event_type,
        linkedEIPs: r.linked_eips ?? null,
        labels: Array.isArray(r.labels) ? r.labels : [],
        processType: r.process_type,
        lastReviewAt: r.last_review_date ?? null,
        lastActivityAt: r.last_activity_date ?? null,
      }));
    }),

  getPRClosedExport: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      const rows = await prisma.$queryRawUnsafe<Array<{
        pr_number: number;
        repo: string;
        title: string | null;
        author: string | null;
        created_at: string;
        state: string;
        waiting_since: string | null;
        last_event_type: string | null;
        linked_eips: string | null;
        labels: string[];
        process_type: string;
        last_review_date: string | null;
        last_activity_date: string | null;
      }>>(`
        WITH month_ctx AS (
          SELECT
            $2::text AS month_key,
            ($2::text || '-01')::date AS month_start,
            (($2::text || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::timestamp AS month_end
        ),
        snapshot_ctx AS (
          SELECT
            CASE
              WHEN $2::text IS NULL THEN NOW()::timestamp
              WHEN (SELECT month_key FROM month_ctx) = TO_CHAR(CURRENT_DATE, 'YYYY-MM') THEN NOW()::timestamp
              ELSE (SELECT month_end FROM month_ctx)
            END AS snapshot_ts
        )
        SELECT pr.pr_number, r.name AS repo, pr.title, pr.author,
               TO_CHAR(pr.created_at, 'YYYY-MM-DD') AS created_at,
               COALESCE(
                 CASE WHEN gs.subcategory IN ('Waiting on Editor', 'Waiting on Author', 'AWAITED') THEN gs.subcategory END,
                 CASE
                   WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR', 'WAITING_EDITOR') THEN 'Waiting on Editor'
                   WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_AUTHOR', 'WAITING_AUTHOR') THEN 'Waiting on Author'
                   WHEN COALESCE(gs.current_state, 'NO_STATE') = 'DRAFT' THEN 'AWAITED'
                   ELSE 'Uncategorized'
                 END
               ) AS state,
               TO_CHAR(gs.waiting_since, 'YYYY-MM-DD') AS waiting_since,
               COALESCE(gs.reason, gs.last_event_type) AS last_event_type,
               (SELECT STRING_AGG(pre.eip_number::text, ',') FROM pull_request_eips pre WHERE pre.pr_number = pr.pr_number AND pre.repository_id = pr.repository_id) AS linked_eips,
               COALESCE(pr.labels, ARRAY[]::text[]) AS labels,
               CASE
                 WHEN LOWER(COALESCE(pr.title, '')) ~ 'typo|spelling|grammar|editorial' THEN 'Typo'
                 WHEN pr.labels @> ARRAY['c-new']::text[] THEN 'New EIP'
                 WHEN LOWER(COALESCE(pr.title, '')) ~ 'website|jekyll|_config' THEN 'Website'
                 WHEN pr.labels && ARRAY['dependencies']::text[] OR LOWER(COALESCE(pr.title, '')) ~ '^bump ' THEN 'Tooling'
                 WHEN pr.labels @> ARRAY['c-status']::text[] THEN 'Status Change'
                 WHEN pr.labels @> ARRAY['c-update']::text[] THEN 'Content Edit'
                 ELSE 'Other'
               END AS process_type,
               (SELECT TO_CHAR(MAX(pe.created_at), 'YYYY-MM-DD') 
                FROM pr_events pe 
                WHERE pe.pr_number = pr.pr_number 
                  AND pe.repository_id = pr.repository_id 
                  AND pe.event_type = 'reviewed'
                  AND pe.created_at <= sc.snapshot_ts) AS last_review_date,
               TO_CHAR(
                 GREATEST(
                   COALESCE(pr.created_at, NOW()),
                   COALESCE((SELECT MAX(pe.created_at) FROM pr_events pe WHERE pe.pr_number = pr.pr_number AND pe.repository_id = pr.repository_id AND pe.created_at <= sc.snapshot_ts), pr.created_at)
                 ),
                 'YYYY-MM-DD'
               ) AS last_activity_date
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        LEFT JOIN pr_governance_state gs ON pr.pr_number = gs.pr_number AND pr.repository_id = gs.repository_id
        CROSS JOIN snapshot_ctx sc
        WHERE pr.created_at <= sc.snapshot_ts
          AND pr.closed_at IS NOT NULL
          AND pr.merged_at IS NULL
          AND (CASE WHEN $2::text IS NOT NULL THEN pr.closed_at >= (SELECT month_start FROM month_ctx) ELSE TRUE END)
          AND pr.closed_at <= sc.snapshot_ts
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY pr.closed_at DESC
        LIMIT 5000
      `, input.repo || null, input.month ?? null);

      return rows.map(r => ({
        prNumber: r.pr_number,
        repo: r.repo,
        title: r.title,
        author: r.author,
        createdAt: r.created_at,
        governanceState: r.state,
        waitingSince: r.waiting_since,
        lastEventType: r.last_event_type,
        linkedEIPs: r.linked_eips ?? null,
        labels: Array.isArray(r.labels) ? r.labels : [],
        processType: r.process_type,
        lastReviewAt: r.last_review_date ?? null,
        lastActivityAt: r.last_activity_date ?? null,
      }));
    }),

  getIssueOpenExport: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      const rows = await prisma.$queryRawUnsafe<Array<{
        issue_number: number;
        repo: string;
        title: string | null;
        author: string | null;
        created_at: string;
        state: string;
        updated_at: string | null;
        linked_eips: string | null;
        labels: string[];
        num_comments: number;
      }>>(`
        SELECT i.issue_number, r.name AS repo, i.title, i.author,
               TO_CHAR(i.created_at, 'YYYY-MM-DD') AS created_at,
               COALESCE(i.state, 'open') AS state,
               TO_CHAR(i.updated_at, 'YYYY-MM-DD') AS updated_at,
               (SELECT STRING_AGG(ie.eip_number::text, ',') FROM issue_eips ie WHERE ie.issue_number = i.issue_number AND ie.repository_id = i.repository_id) AS linked_eips,
               COALESCE(i.labels, ARRAY[]::text[]) AS labels,
               COALESCE(i.num_comments, 0) AS num_comments
        FROM issues i
        JOIN repositories r ON i.repository_id = r.id
        WHERE i.state = 'open'
          AND i.created_at < NOW()
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ORDER BY i.created_at DESC
        LIMIT 5000
      `, input.repo || null);

      return rows.map(r => ({
        issueNumber: r.issue_number,
        repo: r.repo,
        title: r.title,
        author: r.author,
        createdAt: r.created_at,
        state: r.state,
        updatedAt: r.updated_at,
        linkedEIPs: r.linked_eips ?? null,
        labels: Array.isArray(r.labels) ? r.labels : [],
        numComments: r.num_comments,
      }));
    }),

  // Issue Analytics
  getIssueMonthlyActivity: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      to: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      const rows = await prisma.$queryRawUnsafe<Array<{
        month: string;
        created: number;
        closed: number;
        open_eom: number;
      }>>(`
        WITH repo_ids AS (
          SELECT id FROM repositories
          WHERE $1::text IS NULL OR LOWER(SPLIT_PART(name, '/', 2)) = LOWER($1)
        ),
        month_series AS (
          SELECT DATE_TRUNC('month', d)::date AS month
          FROM GENERATE_SERIES(
            COALESCE((SELECT DATE_TRUNC('month', MIN(created_at))::date FROM issues WHERE repository_id IN (SELECT id FROM repo_ids)), '2015-01-01'::date),
            CURRENT_DATE,
            INTERVAL '1 month'
          ) AS d
        )
        SELECT 
          TO_CHAR(ms.month, 'YYYY-MM') AS month,
          COUNT(*) FILTER (WHERE DATE_TRUNC('month', i.created_at)::date = ms.month) AS created,
          COUNT(*) FILTER (WHERE DATE_TRUNC('month', i.closed_at)::date = ms.month) AS closed,
          COUNT(*) FILTER (WHERE i.created_at <= (ms.month + INTERVAL '1 month' - INTERVAL '1 day')::timestamp
                             AND (i.closed_at IS NULL OR i.closed_at > (ms.month + INTERVAL '1 month' - INTERVAL '1 day')::timestamp)) AS open_eom
        FROM month_series ms
        LEFT JOIN issues i ON i.repository_id IN (SELECT id FROM repo_ids)
          AND i.created_at >= '2015-01-01'
        WHERE TO_CHAR(ms.month, 'YYYY-MM') >= COALESCE($2, '2015-01')
          AND TO_CHAR(ms.month, 'YYYY-MM') <= COALESCE($3, TO_CHAR(CURRENT_DATE, 'YYYY-MM'))
        GROUP BY ms.month
        ORDER BY ms.month
      `, input.repo || null, input.from || null, input.to || null);

      return rows.map(r => ({
        month: r.month,
        created: Number(r.created),
        closed: Number(r.closed),
        openAtMonthEnd: Number(r.open_eom),
      }));
    }),

  getIssueLabels: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const rows = await prisma.$queryRawUnsafe<Array<{
        label: string;
        count: number;
      }>>(`
        SELECT label, COUNT(*) AS count
        FROM (
          SELECT UNNEST(i.labels) AS label
          FROM issues i
          JOIN repositories r ON i.repository_id = r.id
          WHERE i.state = 'open'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        ) t
        GROUP BY label
        ORDER BY count DESC
        LIMIT 30
      `, input.repo || null);

      return rows.map(r => ({
        label: r.label,
        count: Number(r.count),
      }));
    }),

  getIssueOpenState: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const result = await prisma.$queryRawUnsafe<Array<{
        total_open: number;
        median_age: number;
        oldest_issue_number: number;
        oldest_title: string | null;
        oldest_author: string | null;
        oldest_age_days: number;
      }>>(`
        WITH open_issues AS (
          SELECT 
            i.issue_number,
            i.title,
            i.author,
            CEIL(EXTRACT(EPOCH FROM (NOW() - i.created_at)) / 86400)::int AS age_days
          FROM issues i
          JOIN repositories r ON i.repository_id = r.id
          WHERE i.state = 'open'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        )
        SELECT
          COUNT(*)::int AS total_open,
          PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY age_days)::int AS median_age,
          (ARRAY_AGG(issue_number ORDER BY age_days DESC))[1]::int AS oldest_issue_number,
          (ARRAY_AGG(title ORDER BY age_days DESC))[1] AS oldest_title,
          (ARRAY_AGG(author ORDER BY age_days DESC))[1] AS oldest_author,
          (ARRAY_AGG(age_days ORDER BY age_days DESC))[1]::int AS oldest_age_days
        FROM open_issues
      `, input.repo || null);

      const row = result[0];
      if (!row) {
        return {
          totalOpen: 0,
          medianAge: 0,
          oldestIssue: null,
        };
      }

      return {
        totalOpen: row.total_open,
        medianAge: row.median_age,
        oldestIssue: row.oldest_issue_number
          ? {
              issueNumber: row.oldest_issue_number,
              title: row.oldest_title,
              author: row.oldest_author,
              ageDays: row.oldest_age_days,
            }
          : null,
      };
    }),

  getIssueMonthlySummary: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      year: z.number().int(),
      month: z.number().int().min(1).max(12),
    }))
    .handler(async ({ input }) => {
      const monthStr = `${input.year}-${String(input.month).padStart(2, '0')}`;
      const monthStart = `${monthStr}-01`;
      const monthEnd = new Date(input.year, input.month, 0);
      const monthEndStr = `${input.year}-${String(input.month).padStart(2, '0')}-${String(monthEnd.getDate()).padStart(2, '0')}`;

      const result = await prisma.$queryRawUnsafe<Array<{
        open_issues: number;
        new_issues: number;
        closed_issues: number;
      }>>(`
        SELECT
          COUNT(*) FILTER (WHERE i.state = 'open' AND i.created_at <= ($2 || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day') AS open_issues,
          COUNT(*) FILTER (WHERE DATE_TRUNC('month', i.created_at)::date = ($1 || '-01')::date) AS new_issues,
          COUNT(*) FILTER (WHERE DATE_TRUNC('month', i.closed_at)::date = ($1 || '-01')::date) AS closed_issues
        FROM issues i
        JOIN repositories r ON i.repository_id = r.id
        WHERE $3::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($3)
      `, monthStr, monthStr, input.repo || null);

      const row = result[0];
      return {
        month: monthStr,
        openIssues: Number(row?.open_issues ?? 0),
        newIssues: Number(row?.new_issues ?? 0),
        closedIssues: Number(row?.closed_issues ?? 0),
      };
    }),

  exportPRAnalyticsDetailedCSV: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      fromMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      toMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      contextMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    }))
    .handler(async ({ input }) => {
      const fromMonth = input.fromMonth ?? null;
      const toMonth = input.toMonth ?? null;
      const contextMonth = input.contextMonth ?? null;

      const monthly = await getPRMonthlyActivityCached(input.repo ?? null, fromMonth, toMonth);

      const detailRows = await prisma.$queryRawUnsafe<Array<{
        pr_number: number;
        repo: string;
        title: string | null;
        author: string | null;
        state: string | null;
        created_at: Date | null;
        merged_at: Date | null;
        closed_at: Date | null;
        governance_state: string | null;
        waiting_since: Date | null;
        linked_eips: string | null;
        created_in_window: boolean;
        merged_in_window: boolean;
        closed_unmerged_in_window: boolean;
        open_in_context_month: boolean;
      }>>(
        `
        WITH bounds AS (
          SELECT
            CASE WHEN $2::text IS NULL THEN NULL ELSE TO_DATE($2 || '-01', 'YYYY-MM-DD')::timestamp END AS from_ts,
            CASE WHEN $3::text IS NULL THEN NULL ELSE (TO_DATE($3 || '-01', 'YYYY-MM-DD') + INTERVAL '1 month')::timestamp END AS to_exclusive_ts
        ),
        context AS (
          SELECT
            CASE
              WHEN $4::text IS NULL THEN NULL
              WHEN $4::text = TO_CHAR(CURRENT_DATE, 'YYYY-MM') THEN NOW()::timestamp
              ELSE (TO_DATE($4 || '-01', 'YYYY-MM-DD') + INTERVAL '1 month' - INTERVAL '1 second')::timestamp
            END AS snapshot_ts
        )
        SELECT
          pr.pr_number,
          r.name AS repo,
          pr.title,
          pr.author,
          pr.state,
          pr.created_at,
          pr.merged_at,
          pr.closed_at,
          COALESCE(
            CASE WHEN gs.subcategory IN ('Waiting on Editor', 'Waiting on Author', 'AWAITED') THEN gs.subcategory END,
            CASE
              WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_EDITOR', 'WAITING_EDITOR') THEN 'Waiting on Editor'
              WHEN COALESCE(gs.current_state, 'NO_STATE') IN ('WAITING_ON_AUTHOR', 'WAITING_AUTHOR') THEN 'Waiting on Author'
              WHEN COALESCE(gs.current_state, 'NO_STATE') = 'DRAFT' THEN 'AWAITED'
              ELSE 'Uncategorized'
            END
          ) AS governance_state,
          gs.waiting_since,
          (SELECT STRING_AGG(pre.eip_number::text, '|')
           FROM pull_request_eips pre
           WHERE pre.pr_number = pr.pr_number
             AND pre.repository_id = pr.repository_id) AS linked_eips,
          (
            (SELECT from_ts FROM bounds) IS NULL
            OR (
              pr.created_at >= (SELECT from_ts FROM bounds)
              AND ((SELECT to_exclusive_ts FROM bounds) IS NULL OR pr.created_at < (SELECT to_exclusive_ts FROM bounds))
            )
          ) AS created_in_window,
          (
            pr.merged_at IS NOT NULL
            AND ((SELECT from_ts FROM bounds) IS NULL OR pr.merged_at >= (SELECT from_ts FROM bounds))
            AND ((SELECT to_exclusive_ts FROM bounds) IS NULL OR pr.merged_at < (SELECT to_exclusive_ts FROM bounds))
          ) AS merged_in_window,
          (
            pr.closed_at IS NOT NULL
            AND pr.merged_at IS NULL
            AND ((SELECT from_ts FROM bounds) IS NULL OR pr.closed_at >= (SELECT from_ts FROM bounds))
            AND ((SELECT to_exclusive_ts FROM bounds) IS NULL OR pr.closed_at < (SELECT to_exclusive_ts FROM bounds))
          ) AS closed_unmerged_in_window,
          (
            (SELECT snapshot_ts FROM context) IS NOT NULL
            AND pr.created_at <= (SELECT snapshot_ts FROM context)
            AND (pr.merged_at IS NULL OR pr.merged_at > (SELECT snapshot_ts FROM context))
            AND (pr.closed_at IS NULL OR pr.closed_at > (SELECT snapshot_ts FROM context))
          ) AS open_in_context_month
        FROM pull_requests pr
        JOIN repositories r ON r.id = pr.repository_id
        LEFT JOIN pr_governance_state gs
          ON gs.pr_number = pr.pr_number
         AND gs.repository_id = pr.repository_id
        WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          AND (
            ((SELECT from_ts FROM bounds) IS NULL AND (SELECT to_exclusive_ts FROM bounds) IS NULL)
            OR (
              pr.created_at >= COALESCE((SELECT from_ts FROM bounds), pr.created_at)
              AND pr.created_at < COALESCE((SELECT to_exclusive_ts FROM bounds), pr.created_at + INTERVAL '1 second')
            )
            OR (
              pr.merged_at IS NOT NULL
              AND pr.merged_at >= COALESCE((SELECT from_ts FROM bounds), pr.merged_at)
              AND pr.merged_at < COALESCE((SELECT to_exclusive_ts FROM bounds), pr.merged_at + INTERVAL '1 second')
            )
            OR (
              pr.closed_at IS NOT NULL
              AND pr.closed_at >= COALESCE((SELECT from_ts FROM bounds), pr.closed_at)
              AND pr.closed_at < COALESCE((SELECT to_exclusive_ts FROM bounds), pr.closed_at + INTERVAL '1 second')
            )
          )
        ORDER BY COALESCE(pr.closed_at, pr.merged_at, pr.created_at) DESC, pr.pr_number DESC
        LIMIT 10000
        `,
        input.repo ?? null,
        fromMonth,
        toMonth,
        contextMonth
      );

      const escapeCsv = (value: string | number | null | undefined | boolean) =>
        `"${String(value ?? '').replace(/"/g, '""')}"`;

      const summaryHeader = [
        'record_type',
        'repo_filter',
        'from_month',
        'to_month',
        'context_month',
        'month',
        'created',
        'merged',
        'closed_unmerged',
        'open_at_month_end',
        'metric_definition',
      ].join(',');
      const summaryBody = monthly.map((row) =>
        [
          'summary',
          escapeCsv(input.repo ?? 'all'),
          escapeCsv(fromMonth ?? ''),
          escapeCsv(toMonth ?? ''),
          escapeCsv(contextMonth ?? ''),
          escapeCsv(row.month),
          row.created,
          row.merged,
          row.closed,
          row.openAtMonthEnd,
          escapeCsv('Monthly PR activity counts used in the open PR trend chart'),
        ].join(',')
      );

      const detailHeader = [
        'record_type',
        'repo_filter',
        'from_month',
        'to_month',
        'context_month',
        'pr_number',
        'repo',
        'title',
        'author',
        'state',
        'created_at_utc',
        'merged_at_utc',
        'closed_at_utc',
        'governance_state',
        'waiting_since_utc',
        'linked_eips',
        'created_in_window',
        'merged_in_window',
        'closed_unmerged_in_window',
        'open_in_context_month',
        'metric_definition',
      ].join(',');
      const detailBody = detailRows.map((row) =>
        [
          'detail',
          escapeCsv(input.repo ?? 'all'),
          escapeCsv(fromMonth ?? ''),
          escapeCsv(toMonth ?? ''),
          escapeCsv(contextMonth ?? ''),
          row.pr_number,
          escapeCsv(row.repo),
          escapeCsv(row.title),
          escapeCsv(row.author),
          escapeCsv(row.state),
          escapeCsv(row.created_at?.toISOString() ?? ''),
          escapeCsv(row.merged_at?.toISOString() ?? ''),
          escapeCsv(row.closed_at?.toISOString() ?? ''),
          escapeCsv(row.governance_state),
          escapeCsv(row.waiting_since?.toISOString() ?? ''),
          escapeCsv(row.linked_eips),
          escapeCsv(row.created_in_window),
          escapeCsv(row.merged_in_window),
          escapeCsv(row.closed_unmerged_in_window),
          escapeCsv(row.open_in_context_month),
          escapeCsv('PR-level metadata row aligned to selected report window'),
        ].join(',')
      );

      const stamp = new Date().toISOString().slice(0, 10);
      return {
        csv: [summaryHeader, ...summaryBody, '', detailHeader, ...detailBody].join('\n'),
        filename: `pr-analytics-detailed-${input.repo ?? 'all'}-${fromMonth ?? 'all'}-${toMonth ?? 'all'}-${stamp}.csv`,
      };
    }),

  // PR detail page payload (legacy parity route support)
  getPRDetail: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']),
      number: z.number().int().positive(),
    }))
    .handler(async ({ input }) => {
      const prRows = await prisma.$queryRawUnsafe<Array<{
        pr_number: number;
        repository_id: number;
        repo_name: string;
        repo_short: string;
        title: string | null;
        author: string | null;
        state: string | null;
        created_at: Date | null;
        updated_at: Date | null;
        merged_at: Date | null;
        closed_at: Date | null;
        num_commits: number | null;
        num_files: number | null;
        num_comments: number | null;
        num_reviews: number | null;
        labels: string[] | null;
        body: string | null;
        governance_state: string | null;
        waiting_since: Date | null;
        last_actor: string | null;
        last_event_type: string | null;
      }>>(
        `
        SELECT
          pr.pr_number,
          pr.repository_id,
          r.name AS repo_name,
          LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_short,
          pr.title,
          pr.author,
          pr.state,
          pr.created_at,
          pr.updated_at,
          pr.merged_at,
          pr.closed_at,
          pr.num_commits,
          pr.num_files,
          pr.num_comments,
          pr.num_reviews,
          pr.labels,
          pr.body,
          gs.current_state AS governance_state,
          gs.waiting_since,
          gs.last_actor,
          gs.last_event_type
        FROM pull_requests pr
        JOIN repositories r ON r.id = pr.repository_id
        LEFT JOIN pr_governance_state gs
          ON gs.pr_number = pr.pr_number
         AND gs.repository_id = pr.repository_id
        WHERE pr.pr_number = $1
          AND LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2)
        LIMIT 1
        `,
        input.number,
        input.repo
      );

      const pr = prRows[0];
      if (!pr) return null;

      const reviews = await prisma.$queryRawUnsafe<Array<{
        id: bigint;
        reviewer: string;
        review_state: string;
        submitted_at: Date;
        github_id: string | null;
      }>>(
        `
        SELECT id, reviewer, review_state, submitted_at, github_id
        FROM pr_reviews
        WHERE pr_number = $1
          AND repository_id = $2
        ORDER BY submitted_at DESC
        `,
        pr.pr_number,
        pr.repository_id
      );

      const events = await prisma.$queryRawUnsafe<Array<{
        id: bigint;
        event_type: string;
        actor: string;
        actor_role: string | null;
        commit_sha: string | null;
        created_at: Date;
        body: string | null;
        label: string | null;
        review_state: string | null;
        comment_id: string | null;
        review_id: string | null;
        html_url: string | null;
        check_name: string | null;
        check_status: string | null;
        check_conclusion: string | null;
        details_url: string | null;
        unresolved: boolean | null;
      }>>(
        `
        SELECT
          e.id,
          e.event_type,
          e.actor,
          e.actor_role,
          e.commit_sha,
          e.created_at,
          e.metadata->>'body' AS body,
          e.metadata->>'label' AS label,
          e.metadata->>'review_state' AS review_state,
          e.metadata->>'comment_id' AS comment_id,
          e.metadata->>'review_id' AS review_id,
          e.metadata->>'html_url' AS html_url,
          COALESCE(e.metadata->>'check_name', e.metadata->>'name') AS check_name,
          e.metadata->>'status' AS check_status,
          e.metadata->>'conclusion' AS check_conclusion,
          COALESCE(e.metadata->>'details_url', e.metadata->>'target_url') AS details_url,
          CASE
            WHEN LOWER(COALESCE(e.metadata->>'unresolved', '')) IN ('true', 'false')
              THEN (e.metadata->>'unresolved')::boolean
            WHEN LOWER(COALESCE(e.metadata->>'is_resolved', '')) IN ('true', 'false')
              THEN NOT (e.metadata->>'is_resolved')::boolean
            WHEN LOWER(COALESCE(e.metadata->>'resolved', '')) IN ('true', 'false')
              THEN NOT (e.metadata->>'resolved')::boolean
            ELSE NULL
          END AS unresolved
        FROM pr_events e
        WHERE e.pr_number = $1
          AND e.repository_id = $2
        ORDER BY e.created_at DESC
        `,
        pr.pr_number,
        pr.repository_id
      );

      const related = await prisma.$queryRawUnsafe<Array<{
        eip_number: number;
        title: string | null;
        status: string | null;
        category: string | null;
        repo_short: string | null;
      }>>(
        `
        SELECT
          pre.eip_number,
          e.title,
          s.status,
          s.category,
          LOWER(SPLIT_PART(r2.name, '/', 2)) AS repo_short
        FROM pull_request_eips pre
        LEFT JOIN eips e ON e.eip_number = pre.eip_number
        LEFT JOIN eip_snapshots s ON s.eip_id = e.id
        LEFT JOIN repositories r2 ON r2.id = s.repository_id
        WHERE pre.pr_number = $1
          AND pre.repository_id = $2
        ORDER BY pre.eip_number ASC
        `,
        pr.pr_number,
        pr.repository_id
      );

      const repoOwner = pr.repo_name || 'ethereum/EIPs';
      const prUrl = `https://github.com/${repoOwner}/pull/${pr.pr_number}`;
      const filesUrl = `${prUrl}/files`;
      const commitsUrl = `${prUrl}/commits`;

      const mapEventUrl = (e: {
        html_url: string | null;
        comment_id: string | null;
        review_id: string | null;
        event_type: string;
      }) => {
        if (e.html_url) return e.html_url;
        if ((e.event_type === 'commented' || e.event_type === 'issue_comment') && e.comment_id) {
          return `${prUrl}#issuecomment-${e.comment_id}`;
        }
        if (e.event_type === 'review_comment' && e.comment_id) {
          return `${prUrl}#discussion_r${e.comment_id}`;
        }
        if (e.event_type === 'reviewed' && e.review_id) {
          return `${prUrl}#pullrequestreview-${e.review_id}`;
        }
        return prUrl;
      };

      const conversationEventTypes = new Set(['commented', 'issue_comment', 'review_comment', 'reviewed']);
      const conversationFromEvents = events
        .filter((e) => conversationEventTypes.has(e.event_type))
        .map((e) => ({
          id: `event-${String(e.id)}`,
          kind: e.event_type,
          actor: e.actor,
          actorRole: e.actor_role,
          createdAt: e.created_at.toISOString(),
          reviewState: e.review_state,
          body: e.body,
          url: mapEventUrl(e),
          unresolved: e.unresolved,
        }));

      const conversationFromReviews = reviews.map((r) => ({
        id: `review-${String(r.id)}`,
        kind: 'reviewed',
        actor: r.reviewer,
        actorRole: 'REVIEWER',
        createdAt: r.submitted_at.toISOString(),
        reviewState: r.review_state,
        body: null as string | null,
        url: r.github_id ? `${prUrl}#pullrequestreview-${r.github_id}` : prUrl,
        unresolved: null as boolean | null,
      }));

      const conversation = [...conversationFromEvents, ...conversationFromReviews]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const timeline = events.map((e) => ({
        id: `timeline-${String(e.id)}`,
        type: e.event_type,
        actor: e.actor,
        actorRole: e.actor_role,
        createdAt: e.created_at.toISOString(),
        summary: e.label
          ? `${e.event_type.replace(/_/g, ' ')}: ${e.label}`
          : e.review_state
            ? `${e.event_type.replace(/_/g, ' ')} (${e.review_state})`
            : e.event_type.replace(/_/g, ' '),
        url: mapEventUrl(e),
        commitSha: e.commit_sha,
      }));

      const checksRaw = events.filter((e) => e.check_name || e.check_status || e.check_conclusion);
      const checks = checksRaw.map((e) => ({
        id: `check-${String(e.id)}`,
        name: e.check_name || 'Unnamed check',
        status: (e.check_conclusion || e.check_status || 'unknown').toLowerCase(),
        url: e.details_url || mapEventUrl(e),
      }));
      const failedChecks = checks.filter((c) => ['failure', 'failed', 'timed_out', 'cancelled', 'error'].includes(c.status));
      const pendingChecks = checks.filter((c) => ['queued', 'in_progress', 'pending', 'requested', 'waiting'].includes(c.status));
      const passedChecks = checks.filter((c) => ['success', 'passed', 'completed'].includes(c.status));

      const approvals = reviews.filter((r) => r.review_state === 'APPROVED').length;
      const changesRequested = reviews.filter((r) => r.review_state === 'CHANGES_REQUESTED').length;

      const checklist = {
        editorApprovalRequired: true,
        editorApprovalMet: approvals > 0,
        ciGreenRequired: checks.length > 0,
        ciGreenMet: failedChecks.length === 0 && pendingChecks.length === 0,
        requiredReviewsMet: approvals > 0 && changesRequested === 0,
        templateComplianceMet: true,
      };

      const blockers: string[] = [];
      if (failedChecks.length > 0) blockers.push(`Failing checks: ${failedChecks.slice(0, 2).map((c) => c.name).join(', ')}`);
      if (pendingChecks.length > 0) blockers.push(`Checks still running: ${pendingChecks.slice(0, 2).map((c) => c.name).join(', ')}`);
      if (changesRequested > 0) blockers.push(`${changesRequested} review(s) requested changes`);
      if (approvals === 0) blockers.push('Missing reviewer/editor approval');
      if ((pr.state || '').toLowerCase() !== 'open') blockers.push(`PR is ${pr.state?.toLowerCase() || 'closed'}`);

      const nextActions: string[] = [];
      if (failedChecks.length > 0) nextActions.push('Fix failing CI checks');
      if (changesRequested > 0) nextActions.push('Address requested changes and request re-review');
      if (approvals === 0) nextActions.push('Get at least one approval from reviewer/editor');
      if (nextActions.length === 0) nextActions.push('Ready for merge from governance perspective');

      const relatedProposals = related.map((r) => {
        const kind = r.category === 'ERC' ? 'ERC' : (r.repo_short === 'rips' ? 'RIP' : 'EIP');
        return {
          kind,
          number: r.eip_number,
          title: r.title,
          status: r.status,
          category: r.category,
          repo: r.repo_short || (kind === 'RIP' ? 'rips' : kind === 'ERC' ? 'ercs' : 'eips'),
          url: kind === 'RIP' ? `/rip/${r.eip_number}` : kind === 'ERC' ? `/erc/${r.eip_number}` : `/eip/${r.eip_number}`,
        };
      });

      return {
        pr: {
          number: pr.pr_number,
          repositoryId: pr.repository_id,
          repo: pr.repo_short,
          repoName: pr.repo_name,
          title: pr.title,
          author: pr.author,
          state: pr.state,
          createdAt: pr.created_at?.toISOString() ?? null,
          updatedAt: pr.updated_at?.toISOString() ?? null,
          mergedAt: pr.merged_at?.toISOString() ?? null,
          closedAt: pr.closed_at?.toISOString() ?? null,
          commits: pr.num_commits ?? 0,
          files: pr.num_files ?? 0,
          comments: pr.num_comments ?? 0,
          reviews: pr.num_reviews ?? 0,
          labels: pr.labels ?? [],
          body: pr.body ?? null,
          githubUrl: prUrl,
          filesUrl,
          commitsUrl,
        },
        governance: {
          stage: pr.governance_state || 'NO_STATE',
          waitingSince: pr.waiting_since?.toISOString() ?? null,
          lastActor: pr.last_actor,
          lastEventType: pr.last_event_type,
          checklist,
          blockers,
          nextActions,
        },
        checks: {
          total: checks.length,
          passed: passedChecks.length,
          failed: failedChecks.length,
          pending: pendingChecks.length,
          failedChecks: failedChecks,
          items: checks,
        },
        relatedProposals,
        conversation,
        timeline,
      };
    }),

  // Issue detail page payload (legacy parity route support)
  getIssueDetail: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']),
      number: z.number().int().positive(),
    }))
    .handler(async ({ input, context }) => {
      const issueRows = await prisma.$queryRawUnsafe<Array<{
        issue_number: number;
        repository_id: number;
        repo_name: string;
        repo_short: string;
        title: string | null;
        author: string | null;
        state: string | null;
        created_at: Date | null;
        updated_at: Date | null;
        closed_at: Date | null;
        labels: string[] | null;
        num_comments: number | null;
        body: string | null;
      }>>(
        `
        SELECT
          i.issue_number,
          i.repository_id,
          r.name AS repo_name,
          LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_short,
          i.title,
          i.author,
          i.state,
          i.created_at,
          i.updated_at,
          i.closed_at,
          i.labels,
          i.num_comments,
          i.body
        FROM issues i
        JOIN repositories r ON r.id = i.repository_id
        WHERE i.issue_number = $1
          AND LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2)
        LIMIT 1
        `,
        input.number,
        input.repo
      );

      const issue = issueRows[0];
      if (!issue) return null;

      const events = await prisma.$queryRawUnsafe<Array<{
        id: bigint;
        event_type: string;
        actor: string;
        actor_role: string | null;
        created_at: Date;
        github_id: string | null;
        body: string | null;
        label: string | null;
        html_url: string | null;
        comment_id: string | null;
        review_id: string | null;
        milestone: string | null;
        assignee: string | null;
        referenced_url: string | null;
        related_pr_number: number | null;
      }>>(
        `
        SELECT
          e.id,
          e.event_type,
          e.actor,
          e.actor_role,
          e.created_at,
          e.github_id,
          e.metadata->>'body' AS body,
          COALESCE(e.metadata->>'label', e.metadata->>'name') AS label,
          e.metadata->>'html_url' AS html_url,
          e.metadata->>'comment_id' AS comment_id,
          e.metadata->>'review_id' AS review_id,
          COALESCE(e.metadata->>'milestone', e.metadata->>'milestone_title') AS milestone,
          COALESCE(e.metadata->>'assignee', e.metadata->>'assignee_login') AS assignee,
          COALESCE(e.metadata->>'referenced_url', e.metadata->>'source_url', e.metadata->>'target_url') AS referenced_url,
          CASE
            WHEN COALESCE(e.metadata->>'pr_number', '') ~ '^[0-9]+$' THEN (e.metadata->>'pr_number')::int
            ELSE NULL
          END AS related_pr_number
        FROM issue_events e
        WHERE e.issue_number = $1
          AND e.repository_id = $2
        ORDER BY e.created_at DESC
        `,
        issue.issue_number,
        issue.repository_id
      );

      const issueEipLinks = await prisma.$queryRawUnsafe<Array<{
        eip_number: number;
        title: string | null;
        status: string | null;
        category: string | null;
        repo_short: string | null;
      }>>(
        `
        SELECT
          ie.eip_number,
          e.title,
          s.status,
          s.category,
          LOWER(SPLIT_PART(r2.name, '/', 2)) AS repo_short
        FROM issue_eips ie
        LEFT JOIN eips e ON e.eip_number = ie.eip_number
        LEFT JOIN LATERAL (
          SELECT s.status, s.category, s.repository_id
          FROM eip_snapshots s
          WHERE s.eip_id = e.id
          ORDER BY s.updated_at DESC NULLS LAST
          LIMIT 1
        ) s ON TRUE
        LEFT JOIN repositories r2 ON r2.id = s.repository_id
        WHERE ie.issue_number = $1
          AND ie.repository_id = $2
        ORDER BY ie.eip_number ASC
        `,
        issue.issue_number,
        issue.repository_id
      );

      const issueUrl = `https://github.com/${issue.repo_name}/issues/${issue.issue_number}`;

      const mapEventUrl = (e: {
        html_url: string | null;
        comment_id: string | null;
        review_id: string | null;
        event_type: string;
      }) => {
        if (e.html_url) return e.html_url;
        if ((e.event_type === 'commented' || e.event_type === 'issue_comment') && e.comment_id) {
          return `${issueUrl}#issuecomment-${e.comment_id}`;
        }
        if (e.event_type === 'review_comment' && e.comment_id) {
          return `${issueUrl}#discussion_r${e.comment_id}`;
        }
        if (e.event_type === 'reviewed' && e.review_id) {
          return `${issueUrl}#pullrequestreview-${e.review_id}`;
        }
        return issueUrl;
      };

      const textPool = [
        issue.title || '',
        issue.body || '',
        ...events.map((e) => e.body || ''),
      ].join('\n');

      const proposalRegex = /\b(EIP|ERC|RIP)[-\s#:]?(\d{1,6})\b/gi;
      const proposalFromText = new Map<string, { kind: 'EIP' | 'ERC' | 'RIP'; number: number }>();
      let proposalMatch: RegExpExecArray | null;
      while ((proposalMatch = proposalRegex.exec(textPool)) !== null) {
        const kind = proposalMatch[1].toUpperCase() as 'EIP' | 'ERC' | 'RIP';
        const number = Number(proposalMatch[2]);
        if (!Number.isFinite(number)) continue;
        proposalFromText.set(`${kind}-${number}`, { kind, number });
      }

      const linkedPRNumbers = new Set<number>();
      const pullUrlRegex = /\/pull\/(\d+)\b/gi;
      let pullMatch: RegExpExecArray | null;
      while ((pullMatch = pullUrlRegex.exec(textPool)) !== null) {
        const n = Number(pullMatch[1]);
        if (Number.isFinite(n)) linkedPRNumbers.add(n);
      }
      for (const e of events) {
        if (e.related_pr_number != null) linkedPRNumbers.add(e.related_pr_number);
        if (e.referenced_url) {
          let m: RegExpExecArray | null;
          while ((m = pullUrlRegex.exec(e.referenced_url)) !== null) {
            const n = Number(m[1]);
            if (Number.isFinite(n)) linkedPRNumbers.add(n);
          }
        }
      }

      const linkedPRArray = Array.from(linkedPRNumbers).sort((a, b) => a - b);
      const linkedPRRows = linkedPRArray.length
        ? await prisma.$queryRawUnsafe<Array<{
            pr_number: number;
            title: string | null;
            state: string | null;
            updated_at: Date | null;
            merged_at: Date | null;
          }>>(
            `
            SELECT pr.pr_number, pr.title, pr.state, pr.updated_at, pr.merged_at
            FROM pull_requests pr
            WHERE pr.repository_id = $1
              AND pr.pr_number = ANY($2::int[])
            ORDER BY pr.pr_number DESC
            `,
            issue.repository_id,
            linkedPRArray
          )
        : [];

      const mergedLinkedPR = linkedPRRows.find((r) => (r.state || '').toLowerCase() === 'merged' || r.merged_at != null);

      const tableProposalMap = new Map<string, {
        kind: 'EIP' | 'ERC' | 'RIP';
        number: number;
        title: string | null;
        status: string | null;
        category: string | null;
        repo: string;
        upgrades: string[];
      }>();
      for (const row of issueEipLinks) {
        const inferredKind = row.category === 'ERC' ? 'ERC' : (row.repo_short === 'rips' ? 'RIP' : 'EIP');
        const repo = row.repo_short || (inferredKind === 'RIP' ? 'rips' : inferredKind === 'ERC' ? 'ercs' : 'eips');
        tableProposalMap.set(`${inferredKind}-${row.eip_number}`, {
          kind: inferredKind,
          number: row.eip_number,
          title: row.title,
          status: row.status,
          category: row.category,
          repo,
          upgrades: [],
        });
      }

      for (const value of proposalFromText.values()) {
        const k = `${value.kind}-${value.number}`;
        if (!tableProposalMap.has(k)) {
          tableProposalMap.set(k, {
            kind: value.kind,
            number: value.number,
            title: null,
            status: null,
            category: null,
            repo: value.kind === 'RIP' ? 'rips' : value.kind === 'ERC' ? 'ercs' : 'eips',
            upgrades: [],
          });
        }
      }

      const allEipNumbers = Array.from(new Set(Array.from(tableProposalMap.values()).map((v) => v.number)));
      if (allEipNumbers.length > 0) {
        const upgradeRows = await prisma.$queryRawUnsafe<Array<{
          eip_number: number;
          slug: string;
          name: string | null;
        }>>(
          `
          SELECT
            ucc.eip_number,
            u.slug,
            u.name
          FROM upgrade_composition_current ucc
          JOIN upgrades u ON u.id = ucc.upgrade_id
          WHERE ucc.eip_number = ANY($1::int[])
          `,
          allEipNumbers
        );
        for (const row of upgradeRows) {
          for (const entry of tableProposalMap.values()) {
            if (entry.number === row.eip_number) {
              const label = row.name || row.slug;
              if (!entry.upgrades.includes(label)) entry.upgrades.push(label);
            }
          }
        }
      }

      const relatedProposals = Array.from(tableProposalMap.values())
        .sort((a, b) => a.number - b.number)
        .map((p) => ({
          kind: p.kind,
          number: p.number,
          title: p.title,
          status: p.status,
          category: p.category,
          repo: p.repo,
          upgrades: p.upgrades,
          url: p.kind === 'RIP' ? `/rip/${p.number}` : p.kind === 'ERC' ? `/erc/${p.number}` : `/eip/${p.number}`,
        }));

      const labelHistory = events
        .filter((e) => (e.event_type === 'labeled' || e.event_type === 'unlabeled') && !!e.label)
        .map((e) => ({
          id: `label-${String(e.id)}`,
          action: e.event_type === 'labeled' ? 'added' : 'removed',
          label: e.label || 'unknown',
          actor: e.actor,
          createdAt: e.created_at.toISOString(),
        }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

      const assignees = Array.from(new Set(
        events
          .filter((e) => (e.event_type === 'assigned' || e.event_type === 'unassigned') && !!e.assignee)
          .map((e) => e.assignee!)
      ));

      const milestoneEvent = events.find((e) =>
        (e.event_type === 'milestoned' || e.event_type === 'demilestoned') && e.milestone
      );
      const currentMilestone = milestoneEvent?.milestone || null;

      let viewerHandle: string | null = null;
      if (context.user?.id) {
        const viewer = await prisma.user.findUnique({
          where: { id: context.user.id },
          select: { name: true },
        });
        if (viewer?.name && !viewer.name.includes(' ')) viewerHandle = viewer.name.toLowerCase();
      }

      const mentionRegex = /@([a-z0-9_-]+)/gi;
      const conversation = events
        .filter((e) => ['commented', 'issue_comment', 'edited'].includes(e.event_type) || !!e.body)
        .map((e) => {
          const mentions = new Set<string>();
          if (e.body) {
            let m: RegExpExecArray | null;
            while ((m = mentionRegex.exec(e.body)) !== null) {
              mentions.add(m[1].toLowerCase());
            }
          }
          return {
            id: `event-${String(e.id)}`,
            kind: e.event_type,
            actor: e.actor,
            actorRole: e.actor_role,
            createdAt: e.created_at.toISOString(),
            body: e.body,
            url: mapEventUrl(e),
            mentions: Array.from(mentions),
            isEditorLike: (e.actor_role || '').toLowerCase().includes('editor') || (e.actor_role || '').toLowerCase().includes('reviewer'),
            label: e.label,
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const timeline = events.map((e) => ({
        id: `timeline-${String(e.id)}`,
        type: e.event_type,
        actor: e.actor,
        actorRole: e.actor_role,
        createdAt: e.created_at.toISOString(),
        summary: e.label
          ? `${e.event_type.replace(/_/g, ' ')}: ${e.label}`
          : e.milestone
            ? `${e.event_type.replace(/_/g, ' ')}: ${e.milestone}`
            : e.assignee
              ? `${e.event_type.replace(/_/g, ' ')}: ${e.assignee}`
              : e.event_type.replace(/_/g, ' '),
        url: mapEventUrl(e),
      }));

      const normalizedLabels = (issue.labels || []).map((l) => l.toLowerCase());
      let impactType: 'INFORMATIONAL' | 'DISCUSSION' | 'BLOCKING' | 'DECISION' | 'EDITORIAL' = 'INFORMATIONAL';
      const impactSignals: string[] = [];

      if (normalizedLabels.some((l) => l.includes('last call'))) {
        impactType = 'DECISION';
        impactSignals.push('Last Call label present');
      }
      if (normalizedLabels.some((l) => l.includes('process') || l.includes('editor'))) {
        impactType = impactType === 'DECISION' ? 'DECISION' : 'EDITORIAL';
        impactSignals.push('Process/editor label detected');
      }
      if (normalizedLabels.some((l) => l.includes('block') || l.includes('objection'))) {
        impactType = 'BLOCKING';
        impactSignals.push('Blocking/objection label detected');
      }
      if (mergedLinkedPR) {
        impactType = 'DECISION';
        impactSignals.push(`Resolved via PR #${mergedLinkedPR.pr_number}`);
      }
      if (impactType === 'INFORMATIONAL' && ((issue.num_comments || 0) > 10 || conversation.length > 10)) {
        impactType = 'DISCUSSION';
        impactSignals.push('High discussion activity');
      }
      if (impactSignals.length === 0) impactSignals.push('No strong governance signal detected');

      const governanceImpactSummary =
        impactType === 'BLOCKING'
          ? 'Issue likely blocks progress until concerns are resolved.'
          : impactType === 'DECISION'
            ? 'Issue likely influenced or finalized a governance decision.'
            : impactType === 'EDITORIAL'
              ? 'Issue appears to be editorial/process clarification.'
              : impactType === 'DISCUSSION'
                ? 'Issue appears to be ongoing governance discussion.'
                : 'Issue appears informational with limited governance impact.';

      const linkedPRs = linkedPRRows.map((r) => ({
        number: r.pr_number,
        title: r.title,
        state: r.state,
        updatedAt: r.updated_at?.toISOString() ?? null,
        relationship: mergedLinkedPR?.pr_number === r.pr_number ? 'Resolved via' : 'Referenced in',
        url: `https://github.com/${issue.repo_name}/pull/${r.pr_number}`,
      }));

      return {
        issue: {
          number: issue.issue_number,
          repositoryId: issue.repository_id,
          repo: issue.repo_short,
          repoName: issue.repo_name,
          title: issue.title,
          author: issue.author,
          state: issue.state,
          createdAt: issue.created_at?.toISOString() ?? null,
          updatedAt: issue.updated_at?.toISOString() ?? null,
          closedAt: issue.closed_at?.toISOString() ?? null,
          labels: issue.labels ?? [],
          comments: issue.num_comments ?? 0,
          body: issue.body ?? '',
          githubUrl: issueUrl,
        },
        metadata: {
          assignees,
          milestone: currentMilestone,
        },
        viewer: {
          handle: viewerHandle,
        },
        governanceImpact: {
          type: impactType,
          summary: governanceImpactSummary,
          signals: impactSignals,
        },
        labelHistory,
        relatedProposals,
        linkedPRs,
        conversation,
        timeline,
      };
    }),

  // ——— Contributors Analytics ———
};
