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

export const contributorsAnalyticsProcedures = {
  getContributorKPIs: optionalAuthProcedure
    .input(z.object({}))
    .handler(async () => {
      return getContributorKPIsCached();
    }),

  getContributorActivityByType: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      return getContributorActivityByTypeCached(
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null
      );
    }),

  getContributorActivityByRepo: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      return getContributorActivityByRepoCached(
        input.from ?? null,
        input.to ?? null
      );
    }),

  getContributorRankings: optionalAuthProcedure
    .input(z.object({
      sortBy: z.enum(['total', 'reviews', 'status_changes', 'prs_authored', 'prs_reviewed']).optional().default('total'),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      limit: z.number().optional().default(50),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        actor: string;
        total: bigint;
        reviews: bigint;
        status_changes: bigint;
        prs_authored: bigint;
        prs_reviewed: bigint;
      }>>(
        `
        WITH filtered AS (
          SELECT ca.actor, ca.action_type, ca.pr_number
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            AND ($2::text IS NULL OR ca.occurred_at >= $2::timestamp)
            AND ($3::text IS NULL OR ca.occurred_at <= $3::timestamp)
        ),
        agg AS (
          SELECT actor,
            COUNT(*)::bigint AS total,
            COUNT(*) FILTER (WHERE action_type = 'reviewed')::bigint AS reviews,
            COUNT(*) FILTER (WHERE action_type = 'status_change')::bigint AS status_changes,
            COUNT(DISTINCT pr_number) FILTER (WHERE action_type = 'opened')::bigint AS prs_authored,
            COUNT(DISTINCT pr_number) FILTER (WHERE action_type = 'reviewed')::bigint AS prs_reviewed
          FROM filtered
          GROUP BY actor
        )
        SELECT * FROM agg
        ORDER BY total DESC
        LIMIT $4
      `,
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null,
        input.limit
      );
      const rows = results.map((r) => ({
        actor: r.actor,
        total: Number(r.total),
        reviews: Number(r.reviews),
        statusChanges: Number(r.status_changes),
        prsAuthored: Number(r.prs_authored),
        prsReviewed: Number(r.prs_reviewed),
      }));
      const key = input.sortBy === 'reviews' ? 'reviews' : input.sortBy === 'status_changes' ? 'statusChanges' : input.sortBy === 'prs_authored' ? 'prsAuthored' : input.sortBy === 'prs_reviewed' ? 'prsReviewed' : 'total';
      rows.sort((a, b) => (b[key as keyof typeof b] as number) - (a[key as keyof typeof a] as number));
      return rows;
    }),

  getContributorProfile: optionalAuthProcedure
    .input(z.object({
      actor: z.string(),
      limit: z.number().optional().default(300),
      months: z.number().optional().default(24),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const repo = input.repo ?? null;
      const from = input.from ?? null;
      const to = input.to ?? null;

      // Fold the requested handle and all its display-name aliases into one
      // canonical identity so a contributor's split rows (e.g. "Sam Wilson"
      // vs "SamWilsn") count together, consistently with the leaderboard.
      const canonicalActor = canonicalizeActor(input.actor);
      const canonicalTarget = canonicalActor.toLowerCase();

      // Best-cased display name among the merged group (most-active variant).
      const actorLookup = await prisma.$queryRawUnsafe<Array<{ actor: string }>>(
        `
        SELECT ca.actor
        FROM contributor_activity ca
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE ${actorCanonicalSql('ca.actor')} = LOWER($1)
          AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
        GROUP BY ca.actor
        ORDER BY COUNT(*) DESC
        LIMIT 1
      `,
        canonicalTarget,
        repo
      );

      const displayActor = actorLookup[0]?.actor ?? canonicalActor;
      // All actor-scoped queries below bind the canonical lowercase handle and
      // canonicalize the actor column via actorCanonicalSql() before matching.
      const actor = canonicalTarget;

      const [
        summaryRows,
        actionRows,
        repoRows,
        monthlyRows,
        timelineRows,
        detailedTimelineRows,
        involvedPRRows,
        topMonthRows,
        topActionRows,
        toppedMonthsRows,
        allTimeRankRows,
        monthRankRows,
        editorRankRows,
        reviewerRankRows,
        authoredRows,
        prDetailsRows,
        issueDetailsRows,
      ] = await Promise.all([
        prisma.$queryRawUnsafe<Array<{
          total_activities: bigint;
          prs_touched: bigint;
          first_activity: Date | null;
          last_activity: Date | null;
          reviews: bigint;
          comments: bigint;
          commits: bigint;
          opened: bigint;
          status_changes: bigint;
        }>>(
          `
          SELECT
            COUNT(*)::bigint AS total_activities,
            COUNT(DISTINCT ca.pr_number)::bigint AS prs_touched,
            MIN(ca.occurred_at) AS first_activity,
            MAX(ca.occurred_at) AS last_activity,
            COUNT(*) FILTER (WHERE ca.action_type = 'reviewed')::bigint AS reviews,
            COUNT(*) FILTER (WHERE ca.action_type IN ('commented', 'issue_comment'))::bigint AS comments,
            COUNT(*) FILTER (WHERE ca.action_type = 'committed')::bigint AS commits,
            COUNT(*) FILTER (WHERE ca.action_type = 'opened')::bigint AS opened,
            COUNT(*) FILTER (WHERE ca.action_type = 'status_change')::bigint AS status_changes
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ${actorCanonicalSql('ca.actor')} = $1
            AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            AND ($3::text IS NULL OR ca.occurred_at >= $3::timestamp)
            AND ($4::text IS NULL OR ca.occurred_at <= $4::timestamp)
        `,
          actor,
          repo,
          from,
          to
        ),
        prisma.$queryRawUnsafe<Array<{ action_type: string; count: bigint }>>(
          `
          SELECT ca.action_type, COUNT(*)::bigint AS count
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ${actorCanonicalSql('ca.actor')} = $1
            AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            AND ($3::text IS NULL OR ca.occurred_at >= $3::timestamp)
            AND ($4::text IS NULL OR ca.occurred_at <= $4::timestamp)
          GROUP BY ca.action_type
          ORDER BY count DESC
        `,
          actor,
          repo,
          from,
          to
        ),
        prisma.$queryRawUnsafe<Array<{ repo: string; count: bigint }>>(
          `
          SELECT COALESCE(r.name, 'Unknown') AS repo, COUNT(*)::bigint AS count
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ${actorCanonicalSql('ca.actor')} = $1
            AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            AND ($3::text IS NULL OR ca.occurred_at >= $3::timestamp)
            AND ($4::text IS NULL OR ca.occurred_at <= $4::timestamp)
          GROUP BY r.name
          ORDER BY count DESC
        `,
          actor,
          repo,
          from,
          to
        ),
        prisma.$queryRawUnsafe<Array<{ month: string; action_type: string; count: bigint }>>(
          `
          SELECT
            TO_CHAR(date_trunc('month', ca.occurred_at), 'YYYY-MM') AS month,
            ca.action_type,
            COUNT(*)::bigint AS count
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ${actorCanonicalSql('ca.actor')} = $1
            AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            AND ($3::text IS NULL OR ca.occurred_at >= $3::timestamp)
            AND ($4::text IS NULL OR ca.occurred_at <= $4::timestamp)
            AND ($3::text IS NOT NULL OR ca.occurred_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $5))
          GROUP BY date_trunc('month', ca.occurred_at), ca.action_type
          ORDER BY month ASC, ca.action_type ASC
        `,
          actor,
          repo,
          from,
          to,
          (input.months || 24) - 1
        ),
        prisma.$queryRawUnsafe<Array<{
          action_type: string;
          role: string | null;
          pr_number: number;
          repo: string | null;
          occurred_at: Date;
        }>>(
          `
          SELECT
            ca.action_type,
            ca.role,
            ca.pr_number,
            r.name AS repo,
            ca.occurred_at
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ${actorCanonicalSql('ca.actor')} = $1
            AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            AND ($3::text IS NULL OR ca.occurred_at >= $3::timestamp)
            AND ($4::text IS NULL OR ca.occurred_at <= $4::timestamp)
          ORDER BY ca.occurred_at DESC
          LIMIT $5
        `,
          actor,
          repo,
          from,
          to,
          input.limit
        ),
        prisma.$queryRawUnsafe<Array<{
          action_type: string;
          role: string | null;
          pr_number: number;
          repo: string | null;
          occurred_at: Date;
          pr_title: string | null;
          pr_state: string | null;
          governance_state: string | null;
          pr_labels: string[] | null;
          event_type: string | null;
          github_id: string | null;
          commit_sha: string | null;
        }>>(
          `
          SELECT
            ca.action_type,
            ca.role,
            ca.pr_number,
            r.name AS repo,
            ca.occurred_at,
            pr.title AS pr_title,
            pr.state AS pr_state,
            gs.current_state AS governance_state,
            pr.labels AS pr_labels,
            pe.event_type,
            pe.github_id,
            pe.commit_sha
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          LEFT JOIN pull_requests pr ON pr.pr_number = ca.pr_number AND pr.repository_id = ca.repository_id
          LEFT JOIN pr_governance_state gs ON gs.pr_number = ca.pr_number AND gs.repository_id = ca.repository_id
          LEFT JOIN LATERAL (
            SELECT
              e.event_type,
              e.github_id,
              e.commit_sha,
              e.created_at
            FROM pr_events e
            WHERE e.pr_number = ca.pr_number
              AND e.repository_id = ca.repository_id
              AND ${actorCanonicalSql('e.actor')} = ${actorCanonicalSql('ca.actor')}
              AND e.created_at BETWEEN ca.occurred_at - INTERVAL '12 hours' AND ca.occurred_at + INTERVAL '12 hours'
            ORDER BY ABS(EXTRACT(EPOCH FROM (e.created_at - ca.occurred_at))) ASC
            LIMIT 1
          ) pe ON TRUE
          WHERE ${actorCanonicalSql('ca.actor')} = $1
            AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            AND ($3::text IS NULL OR ca.occurred_at >= $3::timestamp)
            AND ($4::text IS NULL OR ca.occurred_at <= $4::timestamp)
          ORDER BY ca.occurred_at DESC
          LIMIT $5
        `,
          actor,
          repo,
          from,
          to,
          input.limit
        ),
        prisma.$queryRawUnsafe<Array<{
          pr_number: number;
          repo: string | null;
          title: string | null;
          state: string | null;
          governance_state: string | null;
          created_at: Date | null;
          updated_at: Date | null;
          merged_at: Date | null;
          closed_at: Date | null;
          total_actions: bigint;
          actions_breakdown: string[];
          last_occurred_at: Date;
        }>>(
          `
          WITH activity_by_pr AS (
            SELECT
              ca.pr_number,
              ca.repository_id,
              COUNT(*)::bigint AS total_actions,
              MAX(ca.occurred_at) AS last_occurred_at,
              ARRAY(
                SELECT (x.action_type || ':' || x.cnt::text)
                FROM (
                  SELECT action_type, COUNT(*)::bigint AS cnt
                  FROM contributor_activity ca2
                  WHERE ca2.pr_number = ca.pr_number
                    AND ca2.repository_id = ca.repository_id
                    AND ${actorCanonicalSql('ca2.actor')} = $1
                    AND ($2::text IS NULL OR ca2.occurred_at >= $2::timestamp)
                    AND ($3::text IS NULL OR ca2.occurred_at <= $3::timestamp)
                  GROUP BY action_type
                  ORDER BY cnt DESC, action_type ASC
                ) x
              ) AS actions_breakdown
            FROM contributor_activity ca
            LEFT JOIN repositories r ON r.id = ca.repository_id
            WHERE ${actorCanonicalSql('ca.actor')} = $1
              AND ($4::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($4))
              AND ($2::text IS NULL OR ca.occurred_at >= $2::timestamp)
              AND ($3::text IS NULL OR ca.occurred_at <= $3::timestamp)
            GROUP BY ca.pr_number, ca.repository_id
          )
          SELECT
            abp.pr_number,
            r.name AS repo,
            pr.title,
            pr.state,
            gs.current_state AS governance_state,
            pr.created_at,
            pr.updated_at,
            pr.merged_at,
            pr.closed_at,
            abp.total_actions,
            abp.actions_breakdown,
            abp.last_occurred_at
          FROM activity_by_pr abp
          LEFT JOIN repositories r ON r.id = abp.repository_id
          LEFT JOIN pull_requests pr ON pr.pr_number = abp.pr_number AND pr.repository_id = abp.repository_id
          LEFT JOIN pr_governance_state gs ON gs.pr_number = abp.pr_number AND gs.repository_id = abp.repository_id
          ORDER BY abp.last_occurred_at DESC
          LIMIT 300
        `,
          actor,
          from,
          to,
          repo
        ),
        prisma.$queryRawUnsafe<Array<{ month: string; count: bigint }>>(
          `
          SELECT
            TO_CHAR(date_trunc('month', ca.occurred_at), 'YYYY-MM') AS month,
            COUNT(*)::bigint AS count
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ${actorCanonicalSql('ca.actor')} = $1
            AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            AND ($3::text IS NULL OR ca.occurred_at >= $3::timestamp)
            AND ($4::text IS NULL OR ca.occurred_at <= $4::timestamp)
          GROUP BY date_trunc('month', ca.occurred_at)
          ORDER BY count DESC, month DESC
          LIMIT 1
        `,
          actor,
          repo,
          from,
          to
        ),
        prisma.$queryRawUnsafe<Array<{ action_type: string; month: string; count: bigint }>>(
          `
          WITH per_month AS (
            SELECT
              ca.action_type,
              TO_CHAR(date_trunc('month', ca.occurred_at), 'YYYY-MM') AS month,
              COUNT(*)::bigint AS count
            FROM contributor_activity ca
            LEFT JOIN repositories r ON r.id = ca.repository_id
            WHERE ${actorCanonicalSql('ca.actor')} = $1
              AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
              AND ($3::text IS NULL OR ca.occurred_at >= $3::timestamp)
              AND ($4::text IS NULL OR ca.occurred_at <= $4::timestamp)
            GROUP BY ca.action_type, date_trunc('month', ca.occurred_at)
          ),
          ranked AS (
            SELECT
              action_type,
              month,
              count,
              ROW_NUMBER() OVER (PARTITION BY action_type ORDER BY count DESC, month DESC) AS rn
            FROM per_month
          )
          SELECT action_type, month, count
          FROM ranked
          WHERE rn = 1
          ORDER BY count DESC
        `,
          actor,
          repo,
          from,
          to
        ),
        prisma.$queryRawUnsafe<Array<{ topped_months: bigint }>>(
          `
          WITH monthly_actor AS (
            SELECT
              TO_CHAR(date_trunc('month', ca.occurred_at), 'YYYY-MM') AS month,
              ${actorCanonicalSql('ca.actor')} AS actor,
              COUNT(*)::bigint AS total
            FROM contributor_activity ca
            LEFT JOIN repositories r ON r.id = ca.repository_id
            WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            GROUP BY date_trunc('month', ca.occurred_at), ${actorCanonicalSql('ca.actor')}
          ),
          ranked AS (
            SELECT
              month,
              actor,
              RANK() OVER (PARTITION BY month ORDER BY total DESC) AS rank_in_month
            FROM monthly_actor
          )
          SELECT COUNT(*)::bigint AS topped_months
          FROM ranked
          WHERE actor = $2 AND rank_in_month = 1
        `,
          repo,
          actor
        ),
        prisma.$queryRawUnsafe<Array<{ total_rank: number; reviews_rank: number; participants: bigint }>>(
          `
          WITH agg AS (
            SELECT
              ${actorCanonicalSql('ca.actor')} AS actor,
              COUNT(*)::bigint AS total,
              COUNT(*) FILTER (WHERE ca.action_type = 'reviewed')::bigint AS reviews
            FROM contributor_activity ca
            LEFT JOIN repositories r ON r.id = ca.repository_id
            WHERE ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            GROUP BY ${actorCanonicalSql('ca.actor')}
          ),
          ranked AS (
            SELECT
              actor,
              RANK() OVER (ORDER BY total DESC) AS total_rank,
              RANK() OVER (ORDER BY reviews DESC) AS reviews_rank,
              COUNT(*) OVER ()::bigint AS participants
            FROM agg
          )
          SELECT total_rank, reviews_rank, participants
          FROM ranked
          WHERE actor = $2
          LIMIT 1
        `,
          repo,
          actor
        ),
        prisma.$queryRawUnsafe<Array<{ total_rank: number; reviews_rank: number; participants: bigint }>>(
          `
          WITH agg AS (
            SELECT
              ${actorCanonicalSql('ca.actor')} AS actor,
              COUNT(*)::bigint AS total,
              COUNT(*) FILTER (WHERE ca.action_type = 'reviewed')::bigint AS reviews
            FROM contributor_activity ca
            LEFT JOIN repositories r ON r.id = ca.repository_id
            WHERE ca.occurred_at >= date_trunc('month', NOW())
              AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            GROUP BY ${actorCanonicalSql('ca.actor')}
          ),
          ranked AS (
            SELECT
              actor,
              RANK() OVER (ORDER BY total DESC) AS total_rank,
              RANK() OVER (ORDER BY reviews DESC) AS reviews_rank,
              COUNT(*) OVER ()::bigint AS participants
            FROM agg
          )
          SELECT total_rank, reviews_rank, participants
          FROM ranked
          WHERE actor = $2
          LIMIT 1
        `,
          repo,
          actor
        ),
        prisma.$queryRawUnsafe<Array<{ role_rank: number; participants: bigint }>>(
          `
          WITH agg AS (
            SELECT
              ${actorCanonicalSql('ca.actor')} AS actor,
              COUNT(*)::bigint AS total
            FROM contributor_activity ca
            LEFT JOIN repositories r ON r.id = ca.repository_id
            WHERE UPPER(ca.role) = 'EDITOR'
              AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            GROUP BY ${actorCanonicalSql('ca.actor')}
          ),
          ranked AS (
            SELECT
              actor,
              RANK() OVER (ORDER BY total DESC) AS role_rank,
              COUNT(*) OVER ()::bigint AS participants
            FROM agg
          )
          SELECT role_rank, participants
          FROM ranked
          WHERE actor = $2
          LIMIT 1
        `,
          repo,
          actor
        ),
        prisma.$queryRawUnsafe<Array<{ role_rank: number; participants: bigint }>>(
          `
          WITH agg AS (
            SELECT
              ${actorCanonicalSql('ca.actor')} AS actor,
              COUNT(*)::bigint AS total
            FROM contributor_activity ca
            LEFT JOIN repositories r ON r.id = ca.repository_id
            WHERE (UPPER(ca.role) = 'REVIEWER' OR (ca.action_type = 'reviewed' AND (ca.role IS NULL OR UPPER(ca.role) != 'EDITOR')))
              AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            GROUP BY ${actorCanonicalSql('ca.actor')}
          ),
          ranked AS (
            SELECT
              actor,
              RANK() OVER (ORDER BY total DESC) AS role_rank,
              COUNT(*) OVER ()::bigint AS participants
            FROM agg
          )
          SELECT role_rank, participants
          FROM ranked
          WHERE actor = $2
          LIMIT 1
        `,
          repo,
          actor
        ),
        prisma.$queryRawUnsafe<Array<{
          prs_authored: bigint;
          prs_merged: bigint;
          issues_authored: bigint;
          eips_authored: bigint;
        }>>(
          `
          SELECT
            (
              SELECT COUNT(*)::bigint
              FROM pull_requests pr
              LEFT JOIN repositories r ON r.id = pr.repository_id
              WHERE ${actorCanonicalSql("COALESCE(pr.author, '')")} = $1
                AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            ) AS prs_authored,
            (
              SELECT COUNT(*)::bigint
              FROM pull_requests pr
              LEFT JOIN repositories r ON r.id = pr.repository_id
              WHERE ${actorCanonicalSql("COALESCE(pr.author, '')")} = $1
                AND pr.merged_at IS NOT NULL
                AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            ) AS prs_merged,
            (
              SELECT COUNT(*)::bigint
              FROM issues i
              LEFT JOIN repositories r ON r.id = i.repository_id
              WHERE ${actorCanonicalSql("COALESCE(i.author, '')")} = $1
                AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
            ) AS issues_authored,
            (
              SELECT COUNT(*)::bigint
              FROM eips e
              WHERE COALESCE(e.author, '') ILIKE '%(@' || $1 || ')%'
            ) AS eips_authored
        `,
          actor,
          repo
        ),
        prisma.$queryRawUnsafe<Array<{
          pr_number: number;
          repo: string | null;
          title: string | null;
          state: string | null;
          created_at: Date | null;
          merged_at: Date | null;
          closed_at: Date | null;
          updated_at: Date | null;
          labels: string[] | null;
          governance_state: string | null;
        }>>(
          `
          SELECT
            pr.pr_number,
            r.name AS repo,
            pr.title,
            pr.state,
            pr.created_at,
            pr.merged_at,
            pr.closed_at,
            pr.updated_at,
            pr.labels,
            gs.current_state AS governance_state
          FROM pull_requests pr
          LEFT JOIN repositories r ON r.id = pr.repository_id
          LEFT JOIN pr_governance_state gs ON gs.pr_number = pr.pr_number AND gs.repository_id = pr.repository_id
          WHERE ${actorCanonicalSql("COALESCE(pr.author, '')")} = $1
            AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
          ORDER BY COALESCE(pr.updated_at, pr.created_at) DESC
          LIMIT 200
        `,
          actor,
          repo
        ),
        prisma.$queryRawUnsafe<Array<{
          issue_number: number;
          repo: string | null;
          title: string | null;
          state: string | null;
          created_at: Date | null;
          updated_at: Date | null;
          closed_at: Date | null;
          labels: string[] | null;
        }>>(
          `
          SELECT
            i.issue_number,
            r.name AS repo,
            i.title,
            i.state,
            i.created_at,
            i.updated_at,
            i.closed_at,
            i.labels
          FROM issues i
          LEFT JOIN repositories r ON r.id = i.repository_id
          WHERE ${actorCanonicalSql("COALESCE(i.author, '')")} = $1
            AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
          ORDER BY COALESCE(i.updated_at, i.created_at) DESC
          LIMIT 200
        `,
          actor,
          repo
        ),
      ]);

      const summary = summaryRows[0] || {
        total_activities: BigInt(0),
        prs_touched: BigInt(0),
        first_activity: null,
        last_activity: null,
        reviews: BigInt(0),
        comments: BigInt(0),
        commits: BigInt(0),
        opened: BigInt(0),
        status_changes: BigInt(0),
      };

      const authored = authoredRows[0] || {
        prs_authored: BigInt(0),
        prs_merged: BigInt(0),
        issues_authored: BigInt(0),
        eips_authored: BigInt(0),
      };

      const monthlyMap = new Map<string, Map<string, number>>();
      for (const row of monthlyRows) {
        if (!monthlyMap.has(row.month)) {
          monthlyMap.set(row.month, new Map<string, number>());
        }
        monthlyMap.get(row.month)!.set(row.action_type, Number(row.count));
      }

      const monthlyActivity = Array.from(monthlyMap.entries()).map(([month, actions]) => {
        const actionCounts = Array.from(actions.entries()).map(([actionType, count]) => ({
          actionType,
          count,
        }));
        const total = actionCounts.reduce((acc, item) => acc + item.count, 0);
        return { month, total, actionCounts };
      });

      // The actual EIPs/ERCs this person is a preamble author of (the summary
      // only carries the count). Matches the same ILIKE the count uses so the
      // list length lines up with `eipsAuthored`. Latest snapshot per proposal
      // supplies status/type/category and the owning repo.
      const authoredEipRows = await prisma.$queryRawUnsafe<Array<{
        eip_number: number;
        repo: string | null;
        repo_short: string | null;
        title: string | null;
        author: string | null;
        status: string;
        type: string;
        category: string;
        created_at: Date | null;
      }>>(
        `
        SELECT
          e.eip_number,
          r.name AS repo,
          LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) AS repo_short,
          e.title,
          e.author,
          COALESCE(NULLIF(s.status, ''), 'Unknown') AS status,
          COALESCE(NULLIF(s.type, ''), 'Unknown') AS type,
          COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Other') AS category,
          e.created_at::timestamp AS created_at
        FROM eips e
        LEFT JOIN LATERAL (
          SELECT s.status, s.type, s.category, s.repository_id, s.updated_at
          FROM eip_snapshots s
          WHERE s.eip_id = e.id
          ORDER BY s.updated_at DESC NULLS LAST
          LIMIT 1
        ) s ON TRUE
        LEFT JOIN repositories r ON r.id = s.repository_id
        WHERE COALESCE(e.author, '') ILIKE '%(@' || $1 || ')%'
          AND ($2::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = LOWER($2))
        ORDER BY e.eip_number ASC
      `,
        actor,
        repo
      );

      return {
        actor: displayActor,
        summary: {
          totalActivities: Number(summary.total_activities),
          prsTouched: Number(summary.prs_touched),
          firstActivity: summary.first_activity?.toISOString() ?? null,
          lastActivity: summary.last_activity?.toISOString() ?? null,
          reviews: Number(summary.reviews),
          comments: Number(summary.comments),
          commits: Number(summary.commits),
          opened: Number(summary.opened),
          statusChanges: Number(summary.status_changes),
          prsAuthored: Number(authored.prs_authored),
          prsMerged: Number(authored.prs_merged),
          issuesAuthored: Number(authored.issues_authored),
          eipsAuthored: Number(authored.eips_authored),
        },
        actionBreakdown: actionRows.map((r) => ({
          actionType: r.action_type,
          count: Number(r.count),
        })),
        repoBreakdown: repoRows.map((r) => ({
          repo: r.repo,
          count: Number(r.count),
        })),
        monthlyActivity,
        timeline: timelineRows.map((r) => ({
          actionType: r.action_type,
          role: r.role,
          prNumber: r.pr_number,
          repo: r.repo,
          occurredAt: r.occurred_at.toISOString(),
        })),
        activityDetails: detailedTimelineRows.map((r) => ({
          actionType: r.action_type,
          role: r.role,
          prNumber: r.pr_number,
          repo: r.repo,
          occurredAt: r.occurred_at.toISOString(),
          prTitle: r.pr_title,
          prState: r.pr_state,
          governanceState: r.governance_state,
          prLabels: r.pr_labels ?? [],
          eventType: r.event_type,
          githubId: r.github_id,
          commitSha: r.commit_sha,
        })),
        involvedPRs: involvedPRRows.map((r) => ({
          prNumber: r.pr_number,
          repo: r.repo,
          title: r.title,
          state: r.state,
          governanceState: r.governance_state,
          createdAt: r.created_at?.toISOString() ?? null,
          updatedAt: r.updated_at?.toISOString() ?? null,
          mergedAt: r.merged_at?.toISOString() ?? null,
          closedAt: r.closed_at?.toISOString() ?? null,
          totalActions: Number(r.total_actions),
          actionsBreakdown: r.actions_breakdown ?? [],
          lastOccurredAt: r.last_occurred_at.toISOString(),
        })),
        peaks: {
          topMonth: topMonthRows[0]
            ? {
                month: topMonthRows[0].month,
                count: Number(topMonthRows[0].count),
              }
            : null,
          topActionMonths: topActionRows.map((r) => ({
            actionType: r.action_type,
            month: r.month,
            count: Number(r.count),
          })),
          toppedMonths: Number(toppedMonthsRows[0]?.topped_months ?? 0),
        },
        leaderboard: {
          allTime: {
            totalRank: allTimeRankRows[0]?.total_rank ?? null,
            reviewsRank: allTimeRankRows[0]?.reviews_rank ?? null,
            participants: Number(allTimeRankRows[0]?.participants ?? 0),
          },
          thisMonth: {
            totalRank: monthRankRows[0]?.total_rank ?? null,
            reviewsRank: monthRankRows[0]?.reviews_rank ?? null,
            participants: Number(monthRankRows[0]?.participants ?? 0),
          },
          editor: {
            rank: editorRankRows[0]?.role_rank ?? null,
            participants: Number(editorRankRows[0]?.participants ?? 0),
          },
          reviewer: {
            rank: reviewerRankRows[0]?.role_rank ?? null,
            participants: Number(reviewerRankRows[0]?.participants ?? 0),
          },
        },
        authoredPRs: prDetailsRows.map((r) => ({
          prNumber: r.pr_number,
          repo: r.repo,
          title: r.title,
          state: r.state,
          createdAt: r.created_at?.toISOString() ?? null,
          mergedAt: r.merged_at?.toISOString() ?? null,
          closedAt: r.closed_at?.toISOString() ?? null,
          updatedAt: r.updated_at?.toISOString() ?? null,
          labels: r.labels ?? [],
          governanceState: r.governance_state,
        })),
        authoredIssues: issueDetailsRows.map((r) => ({
          issueNumber: r.issue_number,
          repo: r.repo,
          title: r.title,
          state: r.state,
          createdAt: r.created_at?.toISOString() ?? null,
          updatedAt: r.updated_at?.toISOString() ?? null,
          closedAt: r.closed_at?.toISOString() ?? null,
          labels: r.labels ?? [],
        })),
        authoredEips: authoredEipRows.map((r) => ({
          eipNumber: r.eip_number,
          repo: r.repo,
          repoShort: r.repo_short,
          title: r.title,
          author: r.author,
          status: r.status,
          type: r.type,
          category: r.category,
          createdAt: r.created_at?.toISOString() ?? null,
        })),
      };
    }),

  getContributorLiveFeed: optionalAuthProcedure
    .input(z.object({ hours: z.number().optional().default(48), limit: z.number().optional().default(50) }))
    .handler(async ({ input }) => {
      const since = new Date(Date.now() - input.hours * 60 * 60 * 1000);
      const activities = await prisma.contributor_activity.findMany({
        where: { occurred_at: { gte: since } },
        orderBy: { occurred_at: 'desc' },
        take: input.limit,
        include: { repositories: true },
      });
      return activities.map((a) => ({
        actor: a.actor,
        actionType: a.action_type,
        prNumber: a.pr_number,
        repo: a.repositories?.name ?? null,
        occurredAt: a.occurred_at.toISOString(),
      }));
    }),

  getContributorDailyActivity: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
      actor: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        date: string;
        count: bigint;
      }>>(
        `
        SELECT
          TO_CHAR(date_trunc('day', ca.occurred_at), 'YYYY-MM-DD') AS date,
          COUNT(*)::bigint AS count
        FROM contributor_activity ca
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE ($1::text IS NULL OR ca.actor = $1)
          AND ($2::text IS NULL OR ca.occurred_at >= $2::timestamp)
          AND ($3::text IS NULL OR ca.occurred_at <= $3::timestamp)
          AND ($4::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($4))
        GROUP BY date_trunc('day', ca.occurred_at)
        ORDER BY date ASC
      `,
        input.actor ?? null,
        input.from ?? null,
        input.to ?? null,
        input.repo ?? null
      );

      return results.map((r) => ({
        date: r.date,
        count: Number(r.count),
      }));
    }),

  getEditorDailyActivity: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
      actor: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        date: string;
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
            pe.repository_id,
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
        SELECT
          TO_CHAR(date_trunc('day', re.occurred_at), 'YYYY-MM-DD') AS date,
          COUNT(*)::bigint AS count
        FROM raw_events re
        LEFT JOIN repositories r ON r.id = re.repository_id
        WHERE ($1::text IS NULL OR LOWER(re.actor) = LOWER($1))
          AND ($2::text IS NULL OR re.occurred_at >= $2::timestamp)
          AND ($3::text IS NULL OR re.occurred_at <= $3::timestamp)
          AND ($4::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($4))
        GROUP BY date_trunc('day', re.occurred_at)
        ORDER BY date ASC
      `,
        input.actor ?? null,
        input.from ?? null,
        input.to ?? null,
        input.repo ?? null,
        Array.from(CANONICAL_EIP_EDITORS),
        CANONICAL_EIP_EDITOR_LOWER
      );

      return results.map((r) => ({
        date: r.date,
        count: Number(r.count),
      }));
    }),

  getEditorDailyActivityStacked: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        date: string;
        actor: string;
        count: bigint;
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
          TO_CHAR(date_trunc('day', de.occurred_at), 'YYYY-MM-DD') AS date,
          de.actor,
          COUNT(*)::bigint AS count
        FROM deduped_events de
        LEFT JOIN repositories r ON r.id = de.repository_id
        WHERE ($1::text IS NULL OR de.occurred_at >= $1::timestamp)
          AND ($2::text IS NULL OR de.occurred_at < (($2::date + INTERVAL '1 day')::timestamp))
          AND ($3::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($3))
        GROUP BY date_trunc('day', de.occurred_at), de.actor
        ORDER BY date ASC, de.actor ASC
      `,
        input.from ?? null,
        input.to ?? null,
        input.repo ?? null,
        Array.from(CANONICAL_EIP_EDITORS),
        CANONICAL_EIP_EDITOR_LOWER
      );

      return results.map((r) => ({
        date: r.date,
        actor: r.actor,
        count: Number(r.count),
      }));
    }),

  getEditorActionDetails: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      limit: z.number().optional().default(500),
    }))
    .handler(async ({ input }) => {
      const rows = await prisma.$queryRawUnsafe<Array<{
        actor: string;
        event_type: string;
        acted_at: string;
        pr_number: number;
        repo_short: string | null;
        title: string | null;
        event_url: string | null;
      }>>(
        `
        WITH editor_map AS (
          SELECT canonical, actor_lc
          FROM UNNEST($5::text[], $6::text[]) AS x(canonical, actor_lc)
        ),
        raw_events AS (
          SELECT
            em.canonical AS actor,
            pe.event_type,
            pe.pr_number,
            pe.repository_id,
            CASE
              WHEN pe.created_at > COALESCE(pr.closed_at, pr.merged_at, NOW()) + INTERVAL '30 days'
                THEN COALESCE(pr.closed_at, pr.merged_at, pr.created_at, pe.created_at)
              ELSE pe.created_at
            END AS occurred_at
          FROM pr_events pe
          JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
          LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
          WHERE pe.pr_number > 0
            AND pe.event_type NOT IN ('subscribed', 'mentioned', 'referenced')
        )
        SELECT
          re.actor,
          re.event_type,
          TO_CHAR(re.occurred_at, 'YYYY-MM-DD HH24:MI:SS') AS acted_at,
          re.pr_number,
          LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_short,
          pr.title,
          CONCAT('https://github.com/', r.name, '/pull/', re.pr_number::text) AS event_url
        FROM raw_events re
        LEFT JOIN repositories r ON r.id = re.repository_id
        LEFT JOIN pull_requests pr ON pr.pr_number = re.pr_number AND pr.repository_id = re.repository_id
        WHERE ($1::text IS NULL OR re.occurred_at >= $1::timestamp)
          AND ($2::text IS NULL OR re.occurred_at <= $2::timestamp)
          AND ($3::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($3))
        ORDER BY re.occurred_at DESC
        LIMIT $4
      `,
        input.from ?? null,
        input.to ?? null,
        input.repo ?? null,
        input.limit ?? 500,
        Array.from(CANONICAL_EIP_EDITORS),
        CANONICAL_EIP_EDITOR_LOWER
      );

      return rows.map((r) => ({
        actor: r.actor,
        eventType: r.event_type,
        actedAt: r.acted_at,
        prNumber: r.pr_number,
        repoShort: r.repo_short ?? 'unknown',
        title: r.title ?? '',
        eventUrl: r.event_url,
      }));
    }),

  // GitHub-style, server-paginated explorer over editor actions. Filters by
  // date range + repo (from the page) plus editor, action type, proposal
  // category, PR state and a free-text search (PR number or title). Returns
  // the page of action rows, the total action count, and the distinct-PR
  // count — so you can reproduce a GitHub query and see both numbers.
  getEditorActionsExplorer: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      actor: z.string().optional(),
      actionType: z.enum(['review', 'comment', 'commit', 'other']).optional(),
      category: z.enum(['core', 'erc', 'networking', 'interface', 'meta', 'informational']).optional(),
      state: z.enum(['open', 'closed', 'merged']).optional(),
      search: z.string().max(120).optional(),
      sort: z.enum(['newest', 'oldest']).optional().default('newest'),
      page: z.number().int().min(1).optional().default(1),
      pageSize: z.number().int().min(5).max(100).optional().default(25),
    }))
    .handler(async ({ input }) => {
      const pageSize = input.pageSize ?? 25;
      const page = input.page ?? 1;
      const offset = (page - 1) * pageSize;
      const dir = input.sort === 'oldest' ? 'ASC' : 'DESC';
      const search = input.search?.trim() || null;

      // Shared CTE: editor events reduced by the cheap filters first, then
      // category is resolved only on that smaller set.
      const cte = `
        WITH editor_map AS (
          SELECT canonical, actor_lc FROM UNNEST($9::text[], $10::text[]) AS x(canonical, actor_lc)
        ),
        raw AS (
          SELECT
            em.canonical AS actor,
            pe.event_type,
            pe.pr_number,
            pe.repository_id,
            CASE
              WHEN pe.event_type IN ('reviewed','approved','changes_requested') THEN 'review'
              WHEN pe.event_type IN ('commented','issue_comment','review_comment') THEN 'comment'
              WHEN pe.event_type = 'committed' THEN 'commit'
              ELSE 'other'
            END AS action_type,
            CASE
              WHEN pe.created_at > COALESCE(pr.closed_at, pr.merged_at, NOW()) + INTERVAL '30 days'
                THEN COALESCE(pr.closed_at, pr.merged_at, pr.created_at, pe.created_at)
              ELSE pe.created_at
            END AS occurred_at,
            pr.title,
            pr.state AS pr_state,
            pr.merged_at,
            r.name AS repo_name,
            LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_short
          FROM pr_events pe
          JOIN editor_map em ON LOWER(pe.actor) = em.actor_lc
          LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
          LEFT JOIN repositories r ON r.id = pe.repository_id
          WHERE pe.pr_number > 0 AND pe.event_type NOT IN ('subscribed','mentioned','referenced')
        ),
        base AS (
          SELECT * FROM raw
          WHERE ($1::text IS NULL OR occurred_at >= $1::timestamp)
            AND ($2::text IS NULL OR occurred_at < (($2::date + INTERVAL '1 day')::timestamp))
            AND ($3::text IS NULL OR repo_short = LOWER($3))
            AND ($4::text IS NULL OR actor = $4)
            AND ($5::text IS NULL OR action_type = $5)
            AND ($7::text IS NULL OR
                 ($7 = 'open'   AND pr_state ILIKE 'open') OR
                 ($7 = 'merged' AND merged_at IS NOT NULL) OR
                 ($7 = 'closed' AND pr_state ILIKE 'closed' AND merged_at IS NULL))
            AND ($8::text IS NULL OR
                 ((($8 ~ '^[0-9]+$') AND pr_number = NULLIF($8,'')::int) OR title ILIKE '%'||$8||'%'))
        ),
        withcat AS (
          SELECT b.*,
            (SELECT COALESCE(NULLIF(LOWER(TRIM(es.category)), ''), LOWER(TRIM(es.type)))
               FROM pull_request_eips pre
               JOIN eips e ON e.eip_number = pre.eip_number
               JOIN eip_snapshots es ON es.eip_id = e.id
              WHERE pre.pr_number = b.pr_number AND pre.repository_id = b.repository_id
              LIMIT 1) AS category
          FROM base b
        ),
        filtered AS (
          SELECT * FROM withcat WHERE ($6::text IS NULL OR category = LOWER($6))
        )`;

      const baseParams = [
        input.from ?? null,
        input.to ?? null,
        input.repo ?? null,
        input.actor ?? null,
        input.actionType ?? null,
        input.category ?? null,
        input.state ?? null,
        search,
        Array.from(CANONICAL_EIP_EDITORS),
        CANONICAL_EIP_EDITOR_LOWER,
      ];

      const [rows, counts] = await Promise.all([
        prisma.$queryRawUnsafe<Array<{
          actor: string; action_type: string; event_type: string; pr_number: number;
          repo_short: string | null; repo_name: string | null; title: string | null;
          pr_state: string | null; merged_at: Date | null; category: string | null; acted_at: string;
        }>>(
          `${cte}
           SELECT actor, action_type, event_type, pr_number, repo_short, repo_name, title,
             pr_state, merged_at, category,
             TO_CHAR(occurred_at, 'YYYY-MM-DD HH24:MI:SS') AS acted_at
           FROM filtered
           ORDER BY occurred_at ${dir}, pr_number ${dir}
           LIMIT $11 OFFSET $12`,
          ...baseParams, pageSize, offset,
        ),
        prisma.$queryRawUnsafe<Array<{ total_actions: bigint; distinct_prs: bigint }>>(
          `${cte}
           SELECT COUNT(*)::bigint AS total_actions,
             COUNT(DISTINCT CONCAT(repository_id::text, ':', pr_number::text))::bigint AS distinct_prs
           FROM filtered`,
          ...baseParams,
        ),
      ]);

      const totalActions = Number(counts[0]?.total_actions ?? 0);
      const distinctPrs = Number(counts[0]?.distinct_prs ?? 0);
      return {
        rows: rows.map((r) => ({
          actor: r.actor,
          actionType: r.action_type,
          eventType: r.event_type,
          prNumber: r.pr_number,
          repoShort: r.repo_short ?? 'unknown',
          title: r.title ?? '',
          state: r.merged_at ? 'merged' : (r.pr_state?.toLowerCase() ?? 'unknown'),
          category: r.category ?? null,
          actedAt: r.acted_at,
          url: r.repo_name ? `https://github.com/${r.repo_name}/pull/${r.pr_number}` : null,
        })),
        totalActions,
        distinctPrs,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(totalActions / pageSize)),
      };
    }),

  getReviewerDailyActivityStacked: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        date: string;
        actor: string;
        count: bigint;
      }>>(
        `
        WITH reviewer_map AS (
          SELECT canonical, actor_lc
          FROM UNNEST($4::text[], $5::text[]) AS x(canonical, actor_lc)
        ),
        raw_events AS (
          SELECT
            rm.canonical AS actor,
            ca.repository_id,
            ca.occurred_at
          FROM contributor_activity ca
          JOIN reviewer_map rm ON LOWER(ca.actor) = rm.actor_lc
          WHERE ca.pr_number > 0
        )
        SELECT
          TO_CHAR(date_trunc('day', re.occurred_at), 'YYYY-MM-DD') AS date,
          re.actor,
          COUNT(*)::bigint AS count
        FROM raw_events re
        LEFT JOIN repositories r ON r.id = re.repository_id
        WHERE ($1::text IS NULL OR re.occurred_at >= $1::timestamp)
          AND ($2::text IS NULL OR re.occurred_at <= $2::timestamp)
          AND ($3::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($3))
        GROUP BY date_trunc('day', re.occurred_at), re.actor
        ORDER BY date ASC, re.actor ASC
      `,
        input.from ?? null,
        input.to ?? null,
        input.repo ?? null,
        Array.from(CANONICAL_EIP_REVIEWERS),
        CANONICAL_EIP_REVIEWER_LOWER
      );

      return results.map((r) => ({
        date: r.date,
        actor: r.actor,
        count: Number(r.count),
      }));
    }),

  getReviewerActionDetails: optionalAuthProcedure
    .input(z.object({
      from: z.string().optional(),
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      limit: z.number().optional().default(500),
    }))
    .handler(async ({ input }) => {
      const rows = await prisma.$queryRawUnsafe<Array<{
        actor: string;
        event_type: string;
        acted_at: string;
        pr_number: number;
        repo_short: string | null;
        title: string | null;
        event_url: string | null;
      }>>(
        `
        WITH reviewer_map AS (
          SELECT canonical, actor_lc
          FROM UNNEST($5::text[], $6::text[]) AS x(canonical, actor_lc)
        ),
        raw_events AS (
          SELECT
            rm.canonical AS actor,
            ca.action_type AS event_type,
            ca.pr_number,
            ca.repository_id,
            ca.occurred_at
          FROM contributor_activity ca
          JOIN reviewer_map rm ON LOWER(ca.actor) = rm.actor_lc
          WHERE ca.pr_number > 0
        )
        SELECT
          re.actor,
          re.event_type,
          TO_CHAR(re.occurred_at, 'YYYY-MM-DD HH24:MI:SS') AS acted_at,
          re.pr_number,
          LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_short,
          pr.title,
          CONCAT('https://github.com/', r.name, '/pull/', re.pr_number::text) AS event_url
        FROM raw_events re
        LEFT JOIN repositories r ON r.id = re.repository_id
        LEFT JOIN pull_requests pr ON pr.pr_number = re.pr_number AND pr.repository_id = re.repository_id
        WHERE ($1::text IS NULL OR re.occurred_at >= $1::timestamp)
          AND ($2::text IS NULL OR re.occurred_at <= $2::timestamp)
          AND ($3::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($3))
        ORDER BY re.occurred_at DESC
        LIMIT $4
      `,
        input.from ?? null,
        input.to ?? null,
        input.repo ?? null,
        input.limit ?? 500,
        Array.from(CANONICAL_EIP_REVIEWERS),
        CANONICAL_EIP_REVIEWER_LOWER
      );

      return rows.map((r) => ({
        actor: r.actor,
        eventType: r.event_type,
        actedAt: r.acted_at,
        prNumber: r.pr_number,
        repoShort: r.repo_short ?? 'unknown',
        title: r.title ?? '',
        eventUrl: r.event_url,
      }));
    }),

  // ——— Authors Analytics ———
  getAuthorKPIs: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const periodStart = input.from || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      
      const [prStats, eipStats] = await Promise.all([
        prisma.$queryRawUnsafe<Array<{
          total_authors: bigint;
          new_authors: bigint;
          repeat_authors: bigint;
          prs_created: bigint;
          authors_with_merged: bigint;
        }>>(
          `
          WITH scoped_prs AS (
            SELECT pr.author, pr.created_at, pr.merged_at
            FROM pull_requests pr
            JOIN repositories r ON pr.repository_id = r.id
            WHERE pr.author IS NOT NULL
              AND LOWER(pr.author) NOT LIKE '%bot%'
              AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
              AND ($2::text IS NULL OR pr.created_at >= $2::timestamp)
              AND ($3::text IS NULL OR pr.created_at <= $3::timestamp)
          ),
          author_first_seen AS (
            SELECT pr.author, MIN(pr.created_at) AS first_created_at
            FROM pull_requests pr
            JOIN repositories r ON pr.repository_id = r.id
            WHERE pr.author IS NOT NULL
              AND LOWER(pr.author) NOT LIKE '%bot%'
              AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            GROUP BY pr.author
          ),
          scoped_authors AS (
            SELECT DISTINCT author FROM scoped_prs
          )
          SELECT
            (SELECT COUNT(*)::bigint FROM scoped_authors) as total_authors,
            (SELECT COUNT(*)::bigint
             FROM scoped_authors sa
             JOIN author_first_seen afs ON afs.author = sa.author
             WHERE afs.first_created_at >= $4::timestamp) as new_authors,
            (SELECT COUNT(*)::bigint
             FROM scoped_authors sa
             JOIN author_first_seen afs ON afs.author = sa.author
             WHERE afs.first_created_at < $4::timestamp) as repeat_authors,
            (SELECT COUNT(*)::bigint FROM scoped_prs) as prs_created,
            (SELECT COUNT(DISTINCT author)::bigint FROM scoped_prs WHERE merged_at IS NOT NULL) as authors_with_merged
        `,
          input.repo ?? null,
          input.from ?? null,
          input.to ?? null,
          periodStart
        ),
        prisma.$queryRawUnsafe<Array<{
          eips_authored: bigint;
        }>>(
          `
          SELECT COUNT(DISTINCT e.author)::bigint as eips_authored
          FROM eips e
          JOIN eip_snapshots s ON s.eip_id = e.id
          LEFT JOIN repositories r ON s.repository_id = r.id
          WHERE e.author IS NOT NULL
            AND LOWER(e.author) NOT LIKE '%bot%'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        `,
          input.repo ?? null
        ),
      ]);

      const prRow = prStats[0] || {
        total_authors: BigInt(0),
        new_authors: BigInt(0),
        repeat_authors: BigInt(0),
        prs_created: BigInt(0),
        authors_with_merged: BigInt(0),
      };
      const eipRow = eipStats[0] || {
        eips_authored: BigInt(0),
      };

      return {
        totalAuthors: Number(prRow.total_authors),
        newAuthors: Number(prRow.new_authors),
        repeatAuthors: Number(prRow.repeat_authors),
        prsCreated: Number(prRow.prs_created),
        proposalsAuthored: Number(prRow.prs_created),
        authorsWithMerged: Number(prRow.authors_with_merged),
        eipsAuthored: Number(eipRow.eips_authored),
      };
    }),

  getAuthorCohortTimeline: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      months: z.number().optional().default(12),
    }))
    .handler(async ({ input }) => {
      const rows = await prisma.$queryRawUnsafe<Array<{
        month: string;
        active_authors: bigint;
        new_authors: bigint;
        returning_authors: bigint;
        proposals_authored: bigint;
      }>>(
        `
        WITH author_first_month AS (
          SELECT
            pr.author,
            date_trunc('month', MIN(pr.created_at)) AS first_month
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          WHERE pr.author IS NOT NULL
            AND LOWER(pr.author) NOT LIKE '%bot%'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          GROUP BY pr.author
        ),
        monthly_author_activity AS (
          SELECT
            date_trunc('month', pr.created_at) AS month_bucket,
            pr.author,
            COUNT(*)::bigint AS proposals
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          WHERE pr.author IS NOT NULL
            AND LOWER(pr.author) NOT LIKE '%bot%'
            AND ($2::text IS NULL OR pr.created_at >= $2::timestamp)
            AND ($3::text IS NULL OR pr.created_at <= $3::timestamp)
            AND (
              ($2::text IS NOT NULL OR $3::text IS NOT NULL)
              OR $4::int IS NULL
              OR pr.created_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $4)
            )
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
          GROUP BY date_trunc('month', pr.created_at), pr.author
        )
        SELECT
          TO_CHAR(maa.month_bucket, 'YYYY-MM') AS month,
          COUNT(DISTINCT maa.author)::bigint AS active_authors,
          COUNT(DISTINCT maa.author) FILTER (WHERE afm.first_month = maa.month_bucket)::bigint AS new_authors,
          (COUNT(DISTINCT maa.author) - COUNT(DISTINCT maa.author) FILTER (WHERE afm.first_month = maa.month_bucket))::bigint AS returning_authors,
          SUM(maa.proposals)::bigint AS proposals_authored
        FROM monthly_author_activity maa
        JOIN author_first_month afm ON afm.author = maa.author
        GROUP BY maa.month_bucket
        ORDER BY month ASC
      `,
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null,
        input.months != null ? (input.months || 12) - 1 : null
      );

      return rows.map((r) => ({
        month: r.month,
        activeAuthors: Number(r.active_authors),
        newAuthors: Number(r.new_authors),
        returningAuthors: Number(r.returning_authors),
        proposalsAuthored: Number(r.proposals_authored),
      }));
    }),

  getAuthorRepoComposition: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const rows = await prisma.$queryRawUnsafe<Array<{
        repo: string;
        unique_authors: bigint;
        repeat_authors: bigint;
        proposals: bigint;
      }>>(
        `
        WITH base AS (
          SELECT
            pr.author,
            LOWER(SPLIT_PART(r.name, '/', 2)) AS repo
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          WHERE pr.author IS NOT NULL
            AND LOWER(pr.author) NOT LIKE '%bot%'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            AND ($2::text IS NULL OR pr.created_at >= $2::timestamp)
            AND ($3::text IS NULL OR pr.created_at <= $3::timestamp)
        ),
        author_totals AS (
          SELECT author, COUNT(*) AS authored_count
          FROM base
          GROUP BY author
        )
        SELECT
          b.repo,
          COUNT(DISTINCT b.author)::bigint AS unique_authors,
          COUNT(DISTINCT b.author) FILTER (WHERE at.authored_count > 1)::bigint AS repeat_authors,
          COUNT(*)::bigint AS proposals
        FROM base b
        JOIN author_totals at ON at.author = b.author
        GROUP BY b.repo
        ORDER BY proposals DESC
      `,
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null
      );

      return rows.map((r) => ({
        repo: r.repo,
        uniqueAuthors: Number(r.unique_authors),
        repeatAuthors: Number(r.repeat_authors),
        proposals: Number(r.proposals),
      }));
    }),

  getAuthorActivityTimeline: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      months: z.number().optional().default(12),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        month: string;
        active_authors: bigint;
      }>>(
        `
        SELECT
          TO_CHAR(date_trunc('month', pr.created_at), 'YYYY-MM') as month,
          COUNT(DISTINCT pr.author)::bigint as active_authors
        FROM pull_requests pr
        JOIN repositories r ON pr.repository_id = r.id
        WHERE pr.author IS NOT NULL
          AND pr.created_at >= date_trunc('month', NOW() - INTERVAL '1 month' * $2)
          AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        GROUP BY date_trunc('month', pr.created_at)
        ORDER BY month ASC
      `,
        input.repo ?? null,
        (input.months || 12) - 1
      );

      return results.map(r => ({
        month: r.month,
        activeAuthors: Number(r.active_authors),
      }));
    }),

  getAuthorSuccessRates: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      limit: z.number().optional().default(20),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        author: string;
        total_prs: bigint;
        merged: bigint;
        closed: bigint;
        open: bigint;
        avg_time_to_merge: number | null;
      }>>(
        `
        WITH author_prs AS (
          SELECT 
            pr.author,
            pr.pr_number,
            pr.repository_id,
            CASE 
              WHEN pr.merged_at IS NOT NULL THEN 'merged'
              WHEN pr.state = 'closed' THEN 'closed'
              ELSE 'open'
            END as status,
            EXTRACT(DAY FROM (pr.merged_at - pr.created_at))::int as days_to_merge
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          WHERE pr.author IS NOT NULL
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        )
        SELECT
          author,
          COUNT(*)::bigint as total_prs,
          COUNT(*) FILTER (WHERE status = 'merged')::bigint as merged,
          COUNT(*) FILTER (WHERE status = 'closed')::bigint as closed,
          COUNT(*) FILTER (WHERE status = 'open')::bigint as open,
          PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY days_to_merge) FILTER (WHERE status = 'merged')::numeric as avg_time_to_merge
        FROM author_prs
        GROUP BY author
        HAVING COUNT(*) >= 3
        ORDER BY total_prs DESC
        LIMIT $2
      `,
        input.repo ?? null,
        input.limit
      );

      return results.map(r => ({
        author: r.author,
        totalPRs: Number(r.total_prs),
        merged: Number(r.merged),
        closed: Number(r.closed),
        open: Number(r.open),
        mergedPct: r.total_prs > 0 ? Math.round((Number(r.merged) / Number(r.total_prs)) * 100) : 0,
        closedPct: r.total_prs > 0 ? Math.round((Number(r.closed) / Number(r.total_prs)) * 100) : 0,
        openPct: r.total_prs > 0 ? Math.round((Number(r.open) / Number(r.total_prs)) * 100) : 0,
        avgTimeToMerge: r.avg_time_to_merge != null ? Math.round(Number(r.avg_time_to_merge)) : null,
      }));
    }),

  getTopAuthors: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      limit: z.number().optional().default(50),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        author: string;
        prs_created: bigint;
        prs_merged: bigint;
        prs_open: bigint;
        prs_closed: bigint;
        avg_time_to_merge: number | null;
        first_seen: string | null;
        last_activity: string | null;
        top_repo: string | null;
      }>>(
        `
        WITH author_stats AS (
          SELECT 
            pr.author,
            COUNT(*)::bigint as prs_created,
            COUNT(*) FILTER (WHERE pr.merged_at IS NOT NULL)::bigint as prs_merged,
            COUNT(*) FILTER (WHERE pr.merged_at IS NULL AND pr.state = 'open')::bigint as prs_open,
            COUNT(*) FILTER (WHERE pr.merged_at IS NULL AND pr.state = 'closed')::bigint as prs_closed,
            PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(DAY FROM (pr.merged_at - pr.created_at))) FILTER (WHERE pr.merged_at IS NOT NULL)::numeric as avg_time_to_merge,
            MIN(pr.created_at)::text as first_seen,
            MAX(pr.updated_at)::text as last_activity
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          WHERE pr.author IS NOT NULL
            AND LOWER(pr.author) NOT LIKE '%bot%'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            AND ($2::text IS NULL OR pr.created_at >= $2::timestamp)
            AND ($3::text IS NULL OR pr.created_at <= $3::timestamp)
          GROUP BY pr.author
        ),
        author_repo_rank AS (
          SELECT
            pr.author,
            LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_short,
            COUNT(*)::bigint AS cnt,
            ROW_NUMBER() OVER (PARTITION BY pr.author ORDER BY COUNT(*) DESC, LOWER(SPLIT_PART(r.name, '/', 2)) ASC) AS rn
          FROM pull_requests pr
          JOIN repositories r ON pr.repository_id = r.id
          WHERE pr.author IS NOT NULL
            AND LOWER(pr.author) NOT LIKE '%bot%'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
            AND ($2::text IS NULL OR pr.created_at >= $2::timestamp)
            AND ($3::text IS NULL OR pr.created_at <= $3::timestamp)
          GROUP BY pr.author, LOWER(SPLIT_PART(r.name, '/', 2))
        )
        SELECT a.*, rr.repo_short AS top_repo
        FROM author_stats a
        LEFT JOIN author_repo_rank rr ON rr.author = a.author AND rr.rn = 1
        ORDER BY a.prs_created DESC
        LIMIT $4
      `,
        input.repo ?? null,
        input.from ?? null,
        input.to ?? null,
        input.limit
      );

      return results.map(r => ({
        author: r.author,
        prsCreated: Number(r.prs_created),
        prsMerged: Number(r.prs_merged),
        prsOpen: Number(r.prs_open),
        prsClosed: Number(r.prs_closed),
        avgTimeToMerge: r.avg_time_to_merge != null ? Math.round(Number(r.avg_time_to_merge)) : null,
        firstSeen: r.first_seen,
        lastActivity: r.last_activity,
        topRepo: r.top_repo,
      }));
    }),

  // ——— Editors & Reviewers Analytics (cached) ———
  getAllRecentActivity: optionalAuthProcedure
    .input(z.object({
      limit: z.number().optional().default(20),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const results = await prisma.$queryRawUnsafe<Array<{
        kind: string;
        occurred_at: Date;
        eip: string;
        eip_type: string;
        title: string;
        from_status: string | null;
        to_status: string | null;
        actor: string;
        repository: string;
        pr_number: string | null;
        event_type: string | null;
        event_url: string | null;
        days: number;
      }>>(
        `
        (
          SELECT
            'status_change' AS kind,
            se.changed_at AS occurred_at,
            e.eip_number::text AS eip,
            CASE WHEN s.category = 'ERC' THEN 'ERC' WHEN r.name LIKE '%RIPs%' THEN 'RIP' ELSE 'EIP' END AS eip_type,
            e.title,
            se.from_status,
            se.to_status,
            COALESCE(pe_actor.actor, ca_actor.actor, 'system') AS actor,
            r.name AS repository,
            NULL::text AS pr_number,
            NULL::text AS event_type,
            NULL::text AS event_url,
            EXTRACT(DAY FROM (NOW() - se.changed_at))::int AS days
          FROM eip_status_events se
          JOIN eips e ON se.eip_id = e.id
          LEFT JOIN eip_snapshots s ON s.eip_id = e.id
          LEFT JOIN repositories r ON se.repository_id = r.id
          LEFT JOIN LATERAL (
            SELECT pe.actor FROM pr_events pe
            WHERE pe.repository_id = se.repository_id
              AND (se.pr_number IS NULL OR pe.pr_number = se.pr_number)
              AND pe.created_at >= se.changed_at - INTERVAL '7 days'
              AND pe.created_at <= se.changed_at + INTERVAL '1 day'
            ORDER BY ABS(EXTRACT(EPOCH FROM (se.changed_at - pe.created_at))) ASC
            LIMIT 1
          ) pe_actor ON true
          LEFT JOIN LATERAL (
            SELECT ca.actor FROM contributor_activity ca
            WHERE ca.repository_id = se.repository_id
              AND (se.pr_number IS NULL OR ca.pr_number = se.pr_number)
              AND ca.occurred_at >= se.changed_at - INTERVAL '7 days'
              AND ca.occurred_at <= se.changed_at + INTERVAL '1 day'
            ORDER BY ABS(EXTRACT(EPOCH FROM (se.changed_at - ca.occurred_at))) ASC
            LIMIT 1
          ) ca_actor ON true
          WHERE se.changed_at >= NOW() - INTERVAL '7 days'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        )
        UNION ALL
        (
          SELECT
            'pr_event' AS kind,
            pe.created_at AS occurred_at,
            pe.pr_number::text AS eip,
            LOWER(SPLIT_PART(r.name, '/', 2)) AS eip_type,
            COALESCE(pr.title, 'PR #' || pe.pr_number::text) AS title,
            NULL::text AS from_status,
            pe.event_type AS to_status,
            pe.actor,
            r.name AS repository,
            pe.pr_number::text AS pr_number,
            pe.event_type,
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
            ) AS event_url,
            EXTRACT(DAY FROM (NOW() - pe.created_at))::int AS days
          FROM pr_events pe
          JOIN repositories r ON pe.repository_id = r.id
          LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
          WHERE pe.actor_role = 'EDITOR'
            AND LOWER(pe.actor) NOT IN ('abcoathup', 'eip-review-bot')
            AND pe.created_at >= NOW() - INTERVAL '7 days'
            AND ($1::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($1))
        )
        ORDER BY occurred_at DESC
        LIMIT $2
        `,
        input.repo ?? null,
        input.limit
      );
      return results.map((r) => ({
        kind: r.kind as 'status_change' | 'pr_event',
        occurredAt: r.occurred_at,
        eip: r.eip,
        eipType: r.eip_type,
        title: r.title,
        fromStatus: r.from_status,
        toStatus: r.to_status,
        actor: r.actor,
        repository: r.repository,
        prNumber: r.pr_number,
        eventType: r.event_type,
        eventUrl: r.event_url,
        days: r.days,
      }));
    }),

  getEventDayActivity: optionalAuthProcedure
    .input(z.object({
      date: z.string().optional(),
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const targetDate = input.date ?? new Date().toISOString().slice(0, 10);
      const results = await prisma.$queryRawUnsafe<Array<{
        hour: Date;
        prs_checked: bigint;
        total_events: bigint;
      }>>(
        `
        SELECT
          DATE_TRUNC('hour', pe.created_at) AS hour,
          COUNT(DISTINCT pe.pr_number)::bigint AS prs_checked,
          COUNT(*)::bigint AS total_events
        FROM pr_events pe
        JOIN repositories r ON pe.repository_id = r.id
        WHERE LOWER(pe.actor) = ANY($3::text[])
          AND pe.created_at >= $1::date
          AND pe.created_at < (COALESCE($4::text, $1::text))::date + INTERVAL '1 day'
          AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
        GROUP BY DATE_TRUNC('hour', pe.created_at)
        ORDER BY hour ASC
        `,
        targetDate,
        input.repo ?? null,
        CANONICAL_EIP_EDITOR_LOWER,
        input.to ?? null
      );
      return results.map((r) => ({
        hour: r.hour.toISOString(),
        prsChecked: Number(r.prs_checked),
        totalEvents: Number(r.total_events),
      }));
    }),

  getEventDayTotalPRs: optionalAuthProcedure
    .input(z.object({
      date: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const targetDate = input.date ?? new Date().toISOString().slice(0, 10);
      // Without `to`: keep the blitz window (15:30–18:00 UTC) so /eipoh100 is
      // unchanged. With `to`: count distinct PRs across the full day range.
      const [row] = await prisma.$queryRawUnsafe<Array<{ total_prs: bigint }>>(
        `
        SELECT COUNT(DISTINCT pe.pr_number)::bigint AS total_prs
        FROM pr_events pe
        WHERE LOWER(pe.actor) = ANY($2::text[])
          AND pe.created_at >= CASE WHEN $3::text IS NULL THEN $1::date + INTERVAL '15 hours 30 minutes' ELSE $1::date END
          AND pe.created_at < CASE WHEN $3::text IS NULL THEN $1::date + INTERVAL '18 hours' ELSE ($3)::date + INTERVAL '1 day' END
        `,
        targetDate,
        CANONICAL_EIP_EDITOR_LOWER,
        input.to ?? null
      );
      return { totalPRs: Number(row?.total_prs ?? 0) };
    }),

  getEventDayEditorLeaderboard: optionalAuthProcedure
    .input(z.object({
      date: z.string().optional(),
      // Optional range end (inclusive). Omit for a single day (unchanged).
      to: z.string().optional(),
      repo: z.enum(['eips', 'ercs', 'rips']).optional(),
    }))
    .handler(async ({ input }) => {
      const targetDate = input.date ?? new Date().toISOString().slice(0, 10);
      const results = await prisma.$queryRawUnsafe<Array<{
        editor: string;
        prs_reviewed: bigint;
        total_events: bigint;
        reviews: bigint;
        comments: bigint;
        merges: bigint;
      }>>(
        `
        SELECT
          pe.actor AS editor,
          COUNT(DISTINCT pe.pr_number)::bigint AS prs_reviewed,
          COUNT(*)::bigint AS total_events,
          COUNT(*) FILTER (WHERE pe.event_type IN ('reviewed', 'approved', 'changes_requested'))::bigint AS reviews,
          COUNT(*) FILTER (WHERE pe.event_type IN ('commented', 'issue_comment', 'review_comment'))::bigint AS comments,
          COUNT(*) FILTER (WHERE pe.event_type = 'merged')::bigint AS merges
        FROM pr_events pe
        JOIN repositories r ON pe.repository_id = r.id
        WHERE LOWER(pe.actor) = ANY($3::text[])
          AND pe.created_at >= $1::date
          AND pe.created_at < (COALESCE($4::text, $1::text))::date + INTERVAL '1 day'
          AND ($2::text IS NULL OR LOWER(SPLIT_PART(r.name, '/', 2)) = LOWER($2))
        GROUP BY pe.actor
        ORDER BY prs_reviewed DESC, total_events DESC
        `,
        targetDate,
        input.repo ?? null,
        CANONICAL_EIP_EDITOR_LOWER,
        input.to ?? null
      );
      return results.map((r) => ({
        editor: r.editor,
        prsReviewed: Number(r.prs_reviewed),
        totalEvents: Number(r.total_events),
        reviews: Number(r.reviews),
        comments: Number(r.comments),
        merges: Number(r.merges),
      }));
    }),

  getEventDayTypeComparison: optionalAuthProcedure
    .input(z.object({
      date: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const targetDate = input.date ?? new Date().toISOString().slice(0, 10);
      const results = await prisma.$queryRawUnsafe<Array<{
        repo_type: string;
        prs_checked: bigint;
        total_events: bigint;
      }>>(
        `
        SELECT
          LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_type,
          COUNT(DISTINCT pe.pr_number)::bigint AS prs_checked,
          COUNT(*)::bigint AS total_events
        FROM pr_events pe
        JOIN repositories r ON pe.repository_id = r.id
        WHERE pe.created_at >= $1::date
          AND pe.created_at < $1::date + INTERVAL '1 day'
        GROUP BY LOWER(SPLIT_PART(r.name, '/', 2))
        ORDER BY prs_checked DESC
        `,
        targetDate
      );
      return results.map((r) => ({
        repoType: r.repo_type,
        label: r.repo_type.toUpperCase(),
        prsChecked: Number(r.prs_checked),
        totalEvents: Number(r.total_events),
      }));
    }),

  getEventDayStatusChanges: optionalAuthProcedure
    .input(z.object({
      date: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const targetDate = input.date ?? new Date().toISOString().slice(0, 10);
      const results = await prisma.$queryRawUnsafe<Array<{
        from_status: string | null;
        to_status: string;
        count: bigint;
      }>>(
        `
        SELECT
          se.from_status,
          se.to_status,
          COUNT(DISTINCT se.eip_id)::bigint AS count
        FROM eip_status_events se
        WHERE se.changed_at >= $1::date
          AND se.changed_at < (COALESCE($2::text, $1::text))::date + INTERVAL '1 day'
          AND se.eip_id != 8136
        GROUP BY se.from_status, se.to_status
        ORDER BY count DESC
        `,
        targetDate,
        input.to ?? null
      );
      return results.map((r) => ({
        fromStatus: r.from_status ?? '—',
        toStatus: r.to_status,
        proposalType: '',
        count: Number(r.count),
        label: `${r.from_status ?? 'New'} → ${r.to_status}`,
      }));
    }),

  /**
   * The individual proposals whose status changed in the window (not just the
   * aggregate transition counts). Used by the Office Hours "Status changes"
   * card so editors can see exactly which EIP/ERC/RIP moved, and jump to it.
   */
  getEventDayStatusChangeList: optionalAuthProcedure
    .input(z.object({
      date: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const targetDate = input.date ?? new Date().toISOString().slice(0, 10);
      const results = await prisma.$queryRawUnsafe<Array<{
        eip: string;
        eip_type: string;
        title: string;
        from_status: string | null;
        to_status: string;
        changed_at: Date;
      }>>(
        `
        SELECT
          e.eip_number::text AS eip,
          CASE WHEN s.category = 'ERC' THEN 'ERC' WHEN r.name LIKE '%RIPs%' THEN 'RIP' ELSE 'EIP' END AS eip_type,
          e.title,
          se.from_status,
          se.to_status,
          se.changed_at
        FROM eip_status_events se
        JOIN eips e ON se.eip_id = e.id
        LEFT JOIN eip_snapshots s ON s.eip_id = e.id
        LEFT JOIN repositories r ON se.repository_id = r.id
        WHERE se.changed_at >= $1::date
          AND se.changed_at < (COALESCE($2::text, $1::text))::date + INTERVAL '1 day'
          AND se.eip_id != 8136
        ORDER BY se.changed_at DESC
        `,
        targetDate,
        input.to ?? null
      );
      return results.map((r) => ({
        eip: r.eip,
        eipType: r.eip_type,
        title: r.title,
        fromStatus: r.from_status ?? '—',
        toStatus: r.to_status,
        changedAt: r.changed_at.toISOString(),
      }));
    }),

  getEventDayHourlyByType: optionalAuthProcedure
    .input(z.object({
      date: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const targetDate = input.date ?? new Date().toISOString().slice(0, 10);
      const results = await prisma.$queryRawUnsafe<Array<{
        hour: Date;
        repo_type: string;
        prs_checked: bigint;
      }>>(
        `
        SELECT
          DATE_TRUNC('hour', pe.created_at) AS hour,
          LOWER(SPLIT_PART(r.name, '/', 2)) AS repo_type,
          COUNT(DISTINCT pe.pr_number)::bigint AS prs_checked
        FROM pr_events pe
        JOIN repositories r ON pe.repository_id = r.id
        WHERE LOWER(pe.actor) = ANY($2::text[])
          AND pe.created_at >= $1::date
          AND pe.created_at < (COALESCE($3::text, $1::text))::date + INTERVAL '1 day'
        GROUP BY DATE_TRUNC('hour', pe.created_at), LOWER(SPLIT_PART(r.name, '/', 2))
        ORDER BY hour ASC
        `,
        targetDate,
        CANONICAL_EIP_EDITOR_LOWER,
        input.to ?? null
      );
      return results.map((r) => ({
        hour: r.hour.toISOString(),
        repoType: r.repo_type,
        prsChecked: Number(r.prs_checked),
      }));
    }),

  getEventDayProposalBreakdown: optionalAuthProcedure
    .input(z.object({
      date: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const targetDate = input.date ?? new Date().toISOString().slice(0, 10);
      const results = await prisma.$queryRawUnsafe<Array<{
        proposal_type: string;
        category: string | null;
        status: string;
        prs_checked: bigint;
      }>>(
        `
        SELECT
          CASE WHEN r.name ILIKE '%ERCs%' THEN 'ERC'
               WHEN r.name ILIKE '%RIPs%' THEN 'RIP'
               ELSE 'EIP' END AS proposal_type,
          COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Unknown') AS category,
          se.to_status AS status,
          COUNT(DISTINCT se.eip_id)::bigint AS prs_checked
        FROM eip_status_events se
        JOIN eips e ON se.eip_id = e.id
        LEFT JOIN eip_snapshots s ON s.eip_id = e.id
        LEFT JOIN repositories r ON se.repository_id = r.id
        WHERE se.changed_at >= $1::date
          AND se.changed_at < CASE WHEN $2::text IS NULL THEN $1::date + INTERVAL '18 hours' ELSE ($2)::date + INTERVAL '1 day' END
          AND se.eip_id != 8136
        GROUP BY proposal_type, COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Unknown'), se.to_status
        ORDER BY prs_checked DESC
        `,
        targetDate,
        input.to ?? null
      );
      return results.map(r => ({
        category: r.category ?? 'Unknown',
        proposalType: r.proposal_type ?? 'Unknown',
        status: r.status ?? 'Unknown',
        prsChecked: Number(r.prs_checked),
      }));
    }),

  getEventDayPRList: optionalAuthProcedure
    .input(z.object({
      date: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const targetDate = input.date ?? new Date().toISOString().slice(0, 10);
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
          COALESCE(ARRAY_AGG(DISTINCT pei.eip_number) FILTER (WHERE pei.eip_number IS NOT NULL), '{}') AS eip_numbers
        FROM pr_events pe
        JOIN repositories r ON pe.repository_id = r.id
        LEFT JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
        LEFT JOIN pull_request_eips pei ON pei.pr_number = pe.pr_number AND pei.repository_id = pe.repository_id
        WHERE LOWER(pe.actor) = ANY($2::text[])
          AND pe.created_at >= $1::date
          AND pe.created_at < (COALESCE($3::text, $1::text))::date + INTERVAL '1 day'
        GROUP BY pe.pr_number, r.name, repo_type, pr.title, pr.state, pr.merged_at
        ORDER BY MAX(pe.created_at) DESC
        LIMIT 200
        `,
        targetDate,
        CANONICAL_EIP_EDITOR_LOWER,
        input.to ?? null
      );
      return results.map(r => ({
        prNumber: r.pr_number,
        repoName: r.repo_name,
        repoType: r.repo_type,
        title: r.title ?? `PR #${r.pr_number}`,
        state: r.state ?? 'open',
        mergedAt: r.merged_at?.toISOString() ?? null,
        editors: r.editors,
        reviews: Number(r.reviews),
        comments: Number(r.comments),
        merges: Number(r.merges),
        eipNumbers: r.eip_numbers.map(Number),
        githubUrl: `https://github.com/${r.repo_name}/pull/${r.pr_number}`,
      }));
    }),

};
