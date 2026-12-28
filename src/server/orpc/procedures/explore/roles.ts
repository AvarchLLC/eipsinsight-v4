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

export const rolesProcedures = {
  getRoleCounts: publicProcedure
    .input(z.object({
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('90d'),
    }).optional())
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);

      const repo = input?.repo ?? 'all';
      const category = input?.category ?? 'all';
      const timeRange = input?.timeRange ?? '90d';
      const from = getFromForTimeRange(timeRange);
      const repoFilter = repo === 'all' ? null : repo;
      const categoryFilter = category === 'all' ? null : category;

      const rows = await prisma.$queryRaw<Array<{
        actor: string;
        unique_actors: bigint;
        total_actions: bigint;
      }>>`
        WITH filtered AS (
          SELECT ca.*
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
            AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
            AND (
              ${categoryFilter}::text IS NULL
              OR EXISTS (
                SELECT 1
                FROM pull_request_eips pre
                JOIN eips e ON e.eip_number = pre.eip_number
                JOIN eip_snapshots s ON s.eip_id = e.id
                WHERE pre.pr_number = ca.pr_number
                  AND pre.repository_id = ca.repository_id
                  AND LOWER(COALESCE(s.category, '')) = ${categoryFilter}
              )
            )
            AND ca.actor NOT LIKE '%[bot]%'
            AND ca.actor NOT LIKE '%-bot'
            AND LOWER(ca.actor) NOT LIKE '%bot'
            AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
        )
        SELECT actor, 1::bigint AS unique_actors, COUNT(*) AS total_actions
        FROM filtered
        GROUP BY actor
      `;

      const aggregate = new Map<string, { role: string; uniqueActors: number; totalActions: number }>();
      for (const role of ['EDITOR', 'REVIEWER', 'CONTRIBUTOR'] as const) {
        aggregate.set(role, { role, uniqueActors: 0, totalActions: 0 });
      }
      for (const row of rows) {
        const role = resolveCanonicalRole(row.actor);
        const entry = aggregate.get(role)!;
        entry.uniqueActors += 1;
        entry.totalActions += Number(row.total_actions);
      }
      return Array.from(aggregate.values());
    }),

  getRoleLeaderboard: optionalAuthProcedure
    .input(z.object({
      role: z.enum(['EDITOR', 'REVIEWER', 'CONTRIBUTOR']).optional(),
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('90d'),
      actor: z.string().trim().min(1).optional(),
      limit: z.number().min(1).max(100).default(20),
    }))
    .handler(async ({ input }) => {
      const from = getFromForTimeRange(input.timeRange);
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const categoryFilter = input.category === 'all' ? null : input.category;

      const rows = await prisma.$queryRaw<Array<{
        actor: string;
        total_actions: bigint;
        prs_touched: bigint;
        prs_created: bigint;
        prs_merged: bigint;
        comments: bigint;
        reviews: bigint;
        last_activity: Date | null;
      }>>`
        WITH filtered AS (
          SELECT ca.*
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
            AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
            AND (${input.actor ?? null}::text IS NULL OR LOWER(ca.actor) = LOWER(${input.actor ?? null}))
            AND (
              ${categoryFilter}::text IS NULL
              OR EXISTS (
                SELECT 1
                FROM pull_request_eips pre
                JOIN eips e ON e.eip_number = pre.eip_number
                JOIN eip_snapshots s ON s.eip_id = e.id
                WHERE pre.pr_number = ca.pr_number
                  AND pre.repository_id = ca.repository_id
                  AND LOWER(COALESCE(s.category, '')) = ${categoryFilter}
              )
            )
            AND ca.actor NOT LIKE '%[bot]%'
            AND ca.actor NOT LIKE '%-bot'
            AND LOWER(ca.actor) NOT LIKE '%bot'
            AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
        )
        SELECT
          f.actor,
          COUNT(*) AS total_actions,
          COUNT(DISTINCT f.pr_number) AS prs_touched,
          COUNT(DISTINCT CASE WHEN LOWER(COALESCE(f.action_type, '')) = 'opened' THEN f.pr_number END) AS prs_created,
          COUNT(DISTINCT CASE WHEN LOWER(COALESCE(f.action_type, '')) = 'merged' THEN f.pr_number END) AS prs_merged,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(f.action_type, '')) IN ('commented', 'issue_comment')) AS comments,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(f.action_type, '')) = 'reviewed') AS reviews,
          MAX(f.occurred_at) AS last_activity
        FROM filtered f
        GROUP BY f.actor
        ORDER BY total_actions DESC, last_activity DESC NULLS LAST
        LIMIT ${Math.min(input.limit * 5, 500)}
      `;

      return rows
        .map((entry) => {
          const canonicalRole = resolveCanonicalRole(entry.actor);
          return {
            actor: entry.actor,
            totalActions: Number(entry.total_actions),
            totalScore:
              Number(entry.prs_touched) +
              Number(entry.reviews) * 2 +
              Number(entry.prs_merged) * 3 +
              Number(entry.prs_created),
            prsReviewed: Number(entry.reviews),
            comments: Number(entry.comments),
            prsCreated: Number(entry.prs_created),
            prsMerged: Number(entry.prs_merged),
            avgResponseHours: null,
            lastActivity: entry.last_activity?.toISOString() || null,
            role: canonicalRole,
            prsTouched: Number(entry.prs_touched),
          };
        })
        .filter((entry) => !input.role || entry.role === input.role)
        .slice(0, input.limit)
        .map((entry, index) => ({
          ...entry,
          rank: index + 1,
        }));
    }),

  getLeaderboard: optionalAuthProcedure
    .input(z.object({
      role: z.enum(['ALL', 'COORDINATOR', 'EDITOR', 'ASSOCIATE_EDITOR', 'REVIEWER', 'CONTRIBUTOR']).default('ALL'),
      repo: z.enum(['all', 'eips', 'ercs', 'rips']).default('all'),
      from: z.string().optional(),
      to: z.string().optional(),
      sortBy: z.enum(['score', 'actions', 'reviews', 'merged', 'created', 'comments', 'prs_touched', 'recent']).default('actions'),
      sortDir: z.enum(['asc', 'desc']).default('desc'),
      search: z.string().trim().optional(),
      limit: z.number().min(1).max(250).default(150),
    }))
    .handler(async ({ input }) => {
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const fromDate = input.from ? new Date(`${input.from}T00:00:00.000Z`) : null;
      const toDate = input.to ? new Date(`${input.to}T23:59:59.999Z`) : null;
      const rawSearch = input.search?.trim().toLowerCase() || '';
      const searchFilter = rawSearch.length > 0 ? `%${rawSearch}%` : null;
      const compactSearch = rawSearch.replace(/[\s_-]+/g, '');
      const compactSearchFilter = compactSearch.length > 0 ? `%${compactSearch}%` : null;

      const rows = await prisma.$queryRaw<Array<{
        preferred_actor: string | null;
        fallback_actor: string | null;
        canonical_actor: string;
        total_actions: bigint;
        prs_touched: bigint;
        prs_created: bigint;
        prs_merged: bigint;
        comments: bigint;
        reviews: bigint;
        last_activity: Date | null;
      }>>`
        WITH filtered AS (
          SELECT
            ca.*,
            CASE
              WHEN LOWER(TRIM(ca.actor)) = 'pooja ranjan' THEN 'poojaranjan'
              WHEN LOWER(TRIM(ca.actor)) = 'marc harvey-hill' THEN 'marchhill'
              WHEN LOWER(TRIM(ca.actor)) = 'thomas coratger' THEN 'tcoratger'
              WHEN LOWER(TRIM(ca.actor)) = 'manu nalepa' THEN 'nalepae'
              -- Mirror of CANONICAL_ACTOR_ALIASES in eip-contributor-roles.ts
              -- (targets lowercased to match this CASE's ELSE branch).
              WHEN LOWER(TRIM(ca.actor)) = 'sam wilson' THEN 'samwilsn'
              WHEN LOWER(TRIM(ca.actor)) = 'zainan victor zhou' THEN 'xinbenlv'
              WHEN LOWER(TRIM(ca.actor)) = 'alex beregszaszi' THEN 'axic'
              WHEN LOWER(TRIM(ca.actor)) = 'nick johnson' THEN 'arachnid'
              WHEN LOWER(TRIM(ca.actor)) = 'micah zoltu' THEN 'micahzoltu'
              WHEN LOWER(TRIM(ca.actor)) = 'nick mudge' THEN 'mudgen'
              WHEN LOWER(TRIM(ca.actor)) = 'william entriken' THEN 'fulldecent'
              WHEN LOWER(TRIM(ca.actor)) = 'greg colvin' THEN 'gcolvin'
              WHEN LOWER(TRIM(ca.actor)) = 'francisco giordano' THEN 'frangio'
              WHEN LOWER(TRIM(ca.actor)) = 'tim beiko' THEN 'timbeiko'
              WHEN LOWER(TRIM(ca.actor)) = 'toni wahrstätter' THEN 'nerolation'
              WHEN LOWER(TRIM(ca.actor)) = 'etan kissling' THEN 'etan-status'
              WHEN LOWER(TRIM(ca.actor)) = 'alex forshtat' THEN 'forshtat'
              WHEN LOWER(TRIM(ca.actor)) = 'christian fries' THEN 'cfries'
              WHEN LOWER(TRIM(ca.actor)) = 'gavin john' THEN 'pandapip1'
              WHEN LOWER(TRIM(ca.actor)) = 'gary yang - finchtech' THEN 'garyyang-finchip'
              WHEN LOWER(TRIM(ca.actor)) = 'ahmad sghaier' THEN 'asghaier76'
              ELSE LOWER(TRIM(ca.actor))
            END AS canonical_actor
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE (${fromDate}::timestamp IS NULL OR ca.occurred_at >= ${fromDate})
            AND (${toDate}::timestamp IS NULL OR ca.occurred_at <= ${toDate})
            AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
            AND (
              ${searchFilter}::text IS NULL
              OR LOWER(ca.actor) LIKE ${searchFilter}
              OR REPLACE(REPLACE(REPLACE(LOWER(ca.actor), ' ', ''), '-', ''), '_', '') LIKE ${compactSearchFilter}
            )
            AND ca.actor NOT LIKE '%[bot]%'
            AND ca.actor NOT LIKE '%-bot'
            AND LOWER(ca.actor) NOT LIKE '%bot'
            AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
        )
        SELECT
          MIN(CASE WHEN LOWER(TRIM(f.actor)) = f.canonical_actor THEN TRIM(f.actor) END) AS preferred_actor,
          MAX(TRIM(f.actor)) AS fallback_actor,
          f.canonical_actor,
          COUNT(*) AS total_actions,
          COUNT(DISTINCT f.pr_number) AS prs_touched,
          COUNT(DISTINCT CASE WHEN LOWER(COALESCE(f.action_type, '')) = 'opened' THEN f.pr_number END) AS prs_created,
          COUNT(DISTINCT CASE WHEN LOWER(COALESCE(f.action_type, '')) = 'merged' THEN f.pr_number END) AS prs_merged,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(f.action_type, '')) IN ('commented', 'issue_comment')) AS comments,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(f.action_type, '')) = 'reviewed') AS reviews,
          MAX(f.occurred_at) AS last_activity
        FROM filtered f
        GROUP BY f.canonical_actor
      `;

      const mapped = rows
        .map((entry) => {
          const displayActor = canonicalizeActor(entry.preferred_actor || entry.fallback_actor || entry.canonical_actor);
          const canonicalRole = resolveDisplayRole(displayActor);
          const totalActions = Number(entry.total_actions);
          const prsTouched = Number(entry.prs_touched);
          const prsReviewed = Number(entry.reviews);
          const prsMerged = Number(entry.prs_merged);
          const prsCreated = Number(entry.prs_created);
          const comments = Number(entry.comments);
          const totalScore = prsTouched + prsReviewed * 2 + prsMerged * 3 + prsCreated;

          return {
            actor: displayActor,
            role: canonicalRole,
            totalScore,
            totalActions,
            prsTouched,
            prsReviewed,
            prsMerged,
            prsCreated,
            comments,
            lastActivity: entry.last_activity?.toISOString() || null,
          };
        })
        // "Contributors" is an inclusive bucket: everyone contributes, so it
        // also surfaces coordinators, editors, associate editors and reviewers.
        .filter(
          (entry) =>
            input.role === 'ALL' ||
            input.role === 'CONTRIBUTOR' ||
            entry.role === input.role,
        );

      mapped.sort((a, b) => {
        const dir = input.sortDir === 'asc' ? 1 : -1;
        switch (input.sortBy) {
          case 'actions':
            return (a.totalActions - b.totalActions) * dir;
          case 'reviews':
            return (a.prsReviewed - b.prsReviewed) * dir;
          case 'merged':
            return (a.prsMerged - b.prsMerged) * dir;
          case 'created':
            return (a.prsCreated - b.prsCreated) * dir;
          case 'comments':
            return (a.comments - b.comments) * dir;
          case 'prs_touched':
            return (a.prsTouched - b.prsTouched) * dir;
          case 'recent': {
            const ta = a.lastActivity ? new Date(a.lastActivity).getTime() : 0;
            const tb = b.lastActivity ? new Date(b.lastActivity).getTime() : 0;
            return (ta - tb) * dir;
          }
          case 'score':
          default:
            return (a.totalScore - b.totalScore) * dir;
        }
      });

      const summary = mapped.reduce(
        (acc, item) => {
          acc.totalContributors += 1;
          acc.totalActions += item.totalActions;
          acc.totalReviews += item.prsReviewed;
          acc.totalMerged += item.prsMerged;
          acc.totalCreated += item.prsCreated;
          acc.totalComments += item.comments;
          return acc;
        },
        {
          totalContributors: 0,
          totalActions: 0,
          totalReviews: 0,
          totalMerged: 0,
          totalCreated: 0,
          totalComments: 0,
        },
      );

      const items = mapped.slice(0, input.limit).map((item, idx) => ({
        ...item,
        rank: idx + 1,
      }));

      return { items, summary };
    }),

  // Per-repository breakdown of a single contributor's PR-action metrics
  // (created, reviewed, merged, comments, PRs touched), so the Contribution Mix
  // bars can be stacked by repo (EIPs/ERCs/RIPs) like the trend chart. Metric
  // SQL mirrors getLeaderboard so segment sums match the leaderboard totals;
  // aliases fold in via actorCanonicalSql (single source of truth).
  getActorContributionMix: optionalAuthProcedure
    .input(z.object({
      actor: z.string().trim().min(1),
      repo: z.enum(['all', 'eips', 'ercs', 'rips']).default('all'),
      from: z.string().optional(),
      to: z.string().optional(),
    }))
    .handler(async ({ input }) => {
      const canonicalActor = canonicalizeActor(input.actor).toLowerCase();
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const fromIso = input.from ? `${input.from}T00:00:00.000Z` : null;
      const toIso = input.to ? `${input.to}T23:59:59.999Z` : null;

      const rows = await prisma.$queryRawUnsafe<Array<{
        repo_short: string;
        prs_touched: bigint;
        prs_created: bigint;
        prs_merged: bigint;
        comments: bigint;
        reviews: bigint;
      }>>(
        `
        WITH filtered AS (
          SELECT
            ca.pr_number,
            ca.action_type,
            ${actorCanonicalSql('ca.actor')} AS canonical_actor,
            LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) AS repo_short
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ($1::timestamp IS NULL OR ca.occurred_at >= $1::timestamp)
            AND ($2::timestamp IS NULL OR ca.occurred_at <= $2::timestamp)
            AND ($3::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = $3)
        )
        SELECT
          repo_short,
          COUNT(DISTINCT pr_number) AS prs_touched,
          COUNT(DISTINCT CASE WHEN LOWER(COALESCE(action_type, '')) = 'opened' THEN pr_number END) AS prs_created,
          COUNT(DISTINCT CASE WHEN LOWER(COALESCE(action_type, '')) = 'merged' THEN pr_number END) AS prs_merged,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(action_type, '')) IN ('commented', 'issue_comment')) AS comments,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(action_type, '')) = 'reviewed') AS reviews
        FROM filtered
        WHERE canonical_actor = $4
          AND repo_short IN ('eips', 'ercs', 'rips')
        GROUP BY repo_short
        `,
        fromIso,
        toIso,
        repoFilter,
        canonicalActor,
      );

      const byRepo = (short: string) => {
        const r = rows.find((x) => x.repo_short === short);
        return {
          prsCreated: Number(r?.prs_created ?? 0),
          prsReviewed: Number(r?.reviews ?? 0),
          prsMerged: Number(r?.prs_merged ?? 0),
          comments: Number(r?.comments ?? 0),
          prsTouched: Number(r?.prs_touched ?? 0),
        };
      };

      return {
        actor: canonicalizeActor(input.actor),
        repos: {
          eips: byRepo('eips'),
          ercs: byRepo('ercs'),
          rips: byRepo('rips'),
        },
      };
    }),

  // Monthly contribution trend as per-actor series for the top-N contributors
  // (editors, reviewers, contributors) in the window. Respects the same repo /
  // date filters as getLeaderboard. Returns aligned months + one series per actor.
  getContributionTrend: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(['all', 'eips', 'ercs', 'rips']).default('all'),
      from: z.string().optional(),
      to: z.string().optional(),
      limit: z.number().min(1).max(15).default(10),
      // Role filter for the top-N view — mirrors getLeaderboard (CONTRIBUTOR and
      // ALL are both unfiltered; the specific roles filter by resolveDisplayRole).
      role: z.enum(['ALL', 'COORDINATOR', 'EDITOR', 'ASSOCIATE_EDITOR', 'REVIEWER', 'CONTRIBUTOR']).default('ALL'),
      // When set, returns the monthly trend for this single contributor instead
      // of the top-N. With splitByRepo, one series per repository (EIPs/ERCs/RIPs).
      actor: z.string().trim().min(1).optional(),
      splitByRepo: z.boolean().default(false),
    }))
    .handler(async ({ input }) => {
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const fromDate = input.from ? new Date(`${input.from}T00:00:00.000Z`) : null;
      const toDate = input.to ? new Date(`${input.to}T23:59:59.999Z`) : null;

      // ── Single-contributor mode (search / row-click focus) ─────────────────
      if (input.actor) {
        const actor = canonicalizeActor(input.actor);
        const aliases = actorAliases(actor);
        const arows = await prisma.$queryRaw<Array<{ month: string; repo: string | null; n: bigint }>>`
          SELECT
            TO_CHAR(date_trunc('month', ca.occurred_at), 'YYYY-MM') AS month,
            LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) AS repo,
            COUNT(*) AS n
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE LOWER(TRIM(ca.actor)) = ANY(${aliases})
            AND (${fromDate}::timestamp IS NULL OR ca.occurred_at >= ${fromDate})
            AND (${toDate}::timestamp IS NULL OR ca.occurred_at <= ${toDate})
            AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
            AND ca.occurred_at IS NOT NULL
          GROUP BY date_trunc('month', ca.occurred_at), LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2))
          ORDER BY date_trunc('month', ca.occurred_at)
        `;
        const months = Array.from(new Set(arows.map((r) => r.month))).sort();
        const monthIdx = new Map(months.map((m, i) => [m, i]));
        const repoLabel: Record<string, string> = { eips: 'EIPs', ercs: 'ERCs', rips: 'RIPs' };

        if (input.splitByRepo) {
          const byRepo = new Map<string, { total: number; data: number[] }>();
          for (const r of arows) {
            const key = r.repo && repoLabel[r.repo] ? r.repo : 'other';
            let s = byRepo.get(key);
            if (!s) { s = { total: 0, data: new Array(months.length).fill(0) }; byRepo.set(key, s); }
            s.data[monthIdx.get(r.month)!] += Number(r.n);
            s.total += Number(r.n);
          }
          const series = Array.from(byRepo.entries())
            .map(([k, s]) => ({ actor: repoLabel[k] || 'Other', role: 'REPO', total: s.total, data: s.data }))
            .sort((a, b) => b.total - a.total);
          return { months, series };
        }

        const data = new Array(months.length).fill(0);
        for (const r of arows) data[monthIdx.get(r.month)!] += Number(r.n);
        return {
          months,
          series: [{ actor, role: resolveDisplayRole(actor), total: data.reduce((a, b) => a + b, 0), data }],
        };
      }

      // Role filter mirrors getLeaderboard: ALL and CONTRIBUTOR are unfiltered;
      // the specific roles keep only actors whose resolveDisplayRole matches.
      const roleNeedsFilter = input.role !== 'ALL' && input.role !== 'CONTRIBUTOR';
      // When filtering by a specific role we pull a wider candidate pool (the
      // role is resolved in JS, not SQL) and then slice to `limit` after; the
      // canonical role sets are small, so a generous pool always covers them.
      const candidatePool = roleNeedsFilter ? 500 : input.limit;

      // Canonicalize actors (fold display-name rows into their handle) exactly
      // like getLeaderboard, so top-N / roles / series all agree with the table.
      const rows = await prisma.$queryRawUnsafe<Array<{
        month: string;
        actor: string;
        n: bigint;
        actor_total: bigint;
      }>>(
        `
        WITH filtered AS (
          SELECT ${actorCanonicalSql('ca.actor')} AS actor, ca.occurred_at
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE ($1::timestamp IS NULL OR ca.occurred_at >= $1::timestamp)
            AND ($2::timestamp IS NULL OR ca.occurred_at <= $2::timestamp)
            AND ($3::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = $3)
            AND ca.occurred_at IS NOT NULL
            AND ca.actor NOT LIKE '%[bot]%'
            AND LOWER(ca.actor) NOT LIKE '%bot'
            AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
        ),
        top_actors AS (
          SELECT actor, COUNT(*) AS actor_total
          FROM filtered
          GROUP BY actor
          ORDER BY COUNT(*) DESC
          LIMIT $4
        )
        SELECT
          TO_CHAR(date_trunc('month', f.occurred_at), 'YYYY-MM') AS month,
          f.actor,
          COUNT(*) AS n,
          t.actor_total
        FROM filtered f
        JOIN top_actors t ON t.actor = f.actor
        GROUP BY date_trunc('month', f.occurred_at), f.actor, t.actor_total
        ORDER BY date_trunc('month', f.occurred_at)
        `,
        fromDate,
        toDate,
        repoFilter,
        candidatePool,
      );

      // Aligned month axis
      const months = Array.from(new Set(rows.map((r) => r.month))).sort();
      const monthIdx = new Map(months.map((m, i) => [m, i]));

      // Per-actor series, ordered by total activity desc
      const byActor = new Map<string, { total: number; data: number[] }>();
      for (const r of rows) {
        let s = byActor.get(r.actor);
        if (!s) {
          s = { total: Number(r.actor_total), data: new Array(months.length).fill(0) };
          byActor.set(r.actor, s);
        }
        s.data[monthIdx.get(r.month)!] = Number(r.n);
      }

      let series = Array.from(byActor.entries())
        .map(([actor, s]) => ({
          actor,
          role: resolveDisplayRole(actor),
          total: s.total,
          data: s.data,
        }))
        .sort((a, b) => b.total - a.total);

      if (roleNeedsFilter) series = series.filter((e) => e.role === input.role);
      series = series.slice(0, input.limit);

      return { months, series };
    }),

  getTopActorsByRole: optionalAuthProcedure
    .input(z.object({
      role: z.enum(['EDITOR', 'REVIEWER', 'CONTRIBUTOR']),
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('90d'),
      limit: z.number().min(1).max(10).default(3),
    }))
    .handler(async ({ input }) => {
      const from = getFromForTimeRange(input.timeRange);
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const categoryFilter = input.category === 'all' ? null : input.category;

      const topActors = await prisma.$queryRaw<Array<{
        actor: string;
        actions: bigint;
      }>>`
        SELECT ca.actor, COUNT(*) as actions
        FROM contributor_activity ca
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE UPPER(COALESCE(ca.role, '')) = ${input.role}
          AND (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
          AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
          AND (
            ${categoryFilter}::text IS NULL
            OR EXISTS (
              SELECT 1
              FROM pull_request_eips pre
              JOIN eips e ON e.eip_number = pre.eip_number
              JOIN eip_snapshots s ON s.eip_id = e.id
              WHERE pre.pr_number = ca.pr_number
                AND pre.repository_id = ca.repository_id
                AND LOWER(COALESCE(s.category, '')) = ${categoryFilter}
            )
          )
          AND ca.actor NOT LIKE '%[bot]%'
          AND ca.actor NOT LIKE '%-bot'
          AND LOWER(ca.actor) NOT LIKE '%bot'
        GROUP BY ca.actor
        ORDER BY actions DESC
        LIMIT ${input.limit}
      `;

      return topActors.map(a => ({ actor: a.actor, actions: Number(a.actions) }));
    }),

  getRoleActivityTimeline: optionalAuthProcedure
    .input(z.object({
      role: z.enum(['EDITOR', 'REVIEWER', 'CONTRIBUTOR']).optional(),
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('90d'),
      actor: z.string().trim().min(1).optional(),
      limit: z.number().min(1).max(100).default(20),
    }))
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);

      const from = getFromForTimeRange(input.timeRange);
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const categoryFilter = input.category === 'all' ? null : input.category;

      const actorFilterAliases = input.actor ? actorAliases(input.actor) : null;
      const events = await prisma.$queryRaw<Array<{
        id: bigint;
        actor: string;
        role: string | null;
        event_type: string;
        pr_number: number;
        occurred_at: Date;
        github_id: string | null;
        repo_name: string | null;
      }>>`
        SELECT
          ca.id,
          ca.actor,
          ca.role,
          UPPER(COALESCE(ca.action_type, 'ACTIVITY')) AS event_type,
          ca.pr_number,
          ca.occurred_at,
          NULL::text AS github_id,
          r.name AS repo_name
        FROM contributor_activity ca
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
          AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
          AND (${actorFilterAliases}::text[] IS NULL OR LOWER(TRIM(ca.actor)) = ANY(${actorFilterAliases}))
          AND (
            ${categoryFilter}::text IS NULL
            OR EXISTS (
              SELECT 1
              FROM pull_request_eips pre
              JOIN eips e ON e.eip_number = pre.eip_number
              JOIN eip_snapshots s ON s.eip_id = e.id
              WHERE pre.pr_number = ca.pr_number
                AND pre.repository_id = ca.repository_id
                AND LOWER(COALESCE(s.category, '')) = ${categoryFilter}
            )
          )
          AND ca.actor NOT LIKE '%[bot]%'
          AND ca.actor NOT LIKE '%-bot'
          AND LOWER(ca.actor) NOT LIKE '%bot'
          AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
        ORDER BY ca.occurred_at DESC
        LIMIT ${Math.min(input.limit * 5, 500)}
      `;

      let normalized = events.map(e => ({
        id: e.id.toString(),
        actor: e.actor,
        role: resolveCanonicalRole(e.actor),
        eventType: e.event_type,
        prNumber: e.pr_number,
        createdAt: e.occurred_at.toISOString(),
        githubId: e.github_id,
        repoName: e.repo_name || 'ethereum/EIPs',
      }));

      // Fallback when category linkage is sparse (e.g. pull_request_eips not fully populated)
      if (normalized.length === 0 && categoryFilter) {
        const fallback = await prisma.$queryRaw<Array<{
          id: bigint;
          actor: string;
          role: string | null;
          event_type: string;
          pr_number: number;
          occurred_at: Date;
          repo_name: string | null;
        }>>`
          SELECT
            ca.id,
            ca.actor,
            ca.role,
            UPPER(COALESCE(ca.action_type, 'ACTIVITY')) AS event_type,
            ca.pr_number,
            ca.occurred_at,
            r.name AS repo_name
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
            AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
            AND (${input.actor ?? null}::text IS NULL OR LOWER(ca.actor) = LOWER(${input.actor ?? null}))
            AND ca.actor NOT LIKE '%[bot]%'
            AND ca.actor NOT LIKE '%-bot'
            AND LOWER(ca.actor) NOT LIKE '%bot'
            AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
          ORDER BY ca.occurred_at DESC
          LIMIT ${Math.min(input.limit * 5, 500)}
        `;
        normalized = fallback.map(e => ({
          id: e.id.toString(),
          actor: e.actor,
          role: resolveCanonicalRole(e.actor),
          eventType: e.event_type,
          prNumber: e.pr_number,
          createdAt: e.occurred_at.toISOString(),
          githubId: null,
          repoName: e.repo_name || 'ethereum/EIPs',
        }));
      }

      // Final fallback to pr_events if contributor_activity is missing/sparse.
      if (normalized.length === 0) {
        const fromDate = from;
        const fallbackEvents = await prisma.$queryRaw<Array<{
          id: bigint;
          actor: string;
          actor_role: string | null;
          event_type: string;
          pr_number: number;
          created_at: Date;
          github_id: string | null;
          repo_name: string | null;
        }>>`
          SELECT
            pe.id,
            pe.actor,
            pe.actor_role,
            pe.event_type,
            pe.pr_number,
            pe.created_at,
            pe.github_id,
            r.name AS repo_name
          FROM pr_events pe
          LEFT JOIN repositories r ON r.id = pe.repository_id
          WHERE (${fromDate}::timestamp IS NULL OR pe.created_at >= ${fromDate})
            AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
            AND (${input.actor ?? null}::text IS NULL OR LOWER(pe.actor) = LOWER(${input.actor ?? null}))
            AND pe.actor NOT LIKE '%[bot]%'
            AND pe.actor NOT LIKE '%-bot'
            AND LOWER(pe.actor) NOT LIKE '%bot'
            AND pe.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
          ORDER BY pe.created_at DESC
          LIMIT ${Math.min(input.limit * 5, 500)}
        `;

        normalized = fallbackEvents.map((e) => ({
          id: e.id.toString(),
          actor: e.actor,
          role: resolveCanonicalRole(e.actor),
          eventType: String(e.event_type || '').toUpperCase(),
          prNumber: e.pr_number,
          createdAt: e.created_at.toISOString(),
          githubId: e.github_id,
          repoName: e.repo_name || 'ethereum/EIPs',
        }));
      }

      return normalized
        .filter((event) => !input.role || event.role === input.role)
        .slice(0, input.limit);
    }),

  getRoleContributionMix: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('90d'),
      actor: z.string().trim().min(1).optional(),
    }))
    .handler(async ({ input }) => {
      const from = getFromForTimeRange(input.timeRange);
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const categoryFilter = input.category === 'all' ? null : input.category;

      const rows = await prisma.$queryRaw<Array<{
        actor: string;
        action_type: string | null;
        count: bigint;
      }>>`
        SELECT
          ca.actor,
          LOWER(COALESCE(ca.action_type, 'activity')) AS action_type,
          COUNT(*)::bigint AS count
        FROM contributor_activity ca
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
          AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
          AND (${input.actor ?? null}::text IS NULL OR LOWER(ca.actor) = LOWER(${input.actor ?? null}))
          AND (
            ${categoryFilter}::text IS NULL
            OR EXISTS (
              SELECT 1
              FROM pull_request_eips pre
              JOIN eips e ON e.eip_number = pre.eip_number
              JOIN eip_snapshots s ON s.eip_id = e.id
              WHERE pre.pr_number = ca.pr_number
                AND pre.repository_id = ca.repository_id
                AND LOWER(COALESCE(s.category, '')) = ${categoryFilter}
            )
          )
          AND ca.actor NOT LIKE '%[bot]%'
          AND ca.actor NOT LIKE '%-bot'
          AND LOWER(ca.actor) NOT LIKE '%bot'
          AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
        GROUP BY ca.actor, LOWER(COALESCE(ca.action_type, 'activity'))
      `;

      const metrics = [
        { metric: 'Reviews', EDITOR: 0, REVIEWER: 0, CONTRIBUTOR: 0, total: 0 },
        { metric: 'Comments', EDITOR: 0, REVIEWER: 0, CONTRIBUTOR: 0, total: 0 },
        { metric: 'PR Created', EDITOR: 0, REVIEWER: 0, CONTRIBUTOR: 0, total: 0 },
        { metric: 'PR Merged', EDITOR: 0, REVIEWER: 0, CONTRIBUTOR: 0, total: 0 },
      ];

      for (const row of rows) {
        const role = resolveCanonicalRole(row.actor);
        const c = Number(row.count);
        const action = row.action_type ?? 'activity';
        if (action === 'reviewed') metrics[0][role] += c;
        if (action === 'commented' || action === 'issue_comment') metrics[1][role] += c;
        if (action === 'opened') metrics[2][role] += c;
        if (action === 'merged') metrics[3][role] += c;
      }

      for (const m of metrics) {
        m.total = m.EDITOR + m.REVIEWER + m.CONTRIBUTOR;
      }

      return metrics;
    }),

  getRoleActorBreakdown: optionalAuthProcedure
    .input(z.object({
      actor: z.string().trim().min(1),
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('90d'),
      limit: z.number().min(1).max(500).default(200),
    }))
    .handler(async ({ input }) => {
      const from = getFromForTimeRange(input.timeRange);
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const categoryFilter = input.category === 'all' ? null : input.category;

      const rows = await prisma.$queryRaw<Array<{
        id: bigint;
        actor: string;
        role: string | null;
        action_type: string | null;
        pr_number: number;
        occurred_at: Date;
        repo_name: string | null;
      }>>`
        SELECT
          ca.id,
          ca.actor,
          ca.role,
          ca.action_type,
          ca.pr_number,
          ca.occurred_at,
          r.name AS repo_name
        FROM contributor_activity ca
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE LOWER(ca.actor) = LOWER(${input.actor})
          AND (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
          AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
          AND (
            ${categoryFilter}::text IS NULL
            OR EXISTS (
              SELECT 1
              FROM pull_request_eips pre
              JOIN eips e ON e.eip_number = pre.eip_number
              JOIN eip_snapshots s ON s.eip_id = e.id
              WHERE pre.pr_number = ca.pr_number
                AND pre.repository_id = ca.repository_id
                AND LOWER(COALESCE(s.category, '')) = ${categoryFilter}
            )
          )
          AND ca.actor NOT LIKE '%[bot]%'
          AND ca.actor NOT LIKE '%-bot'
          AND LOWER(ca.actor) NOT LIKE '%bot'
          AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
        ORDER BY ca.occurred_at DESC
        LIMIT ${input.limit}
      `;

      return rows.map((row) => ({
        id: row.id.toString(),
        actor: row.actor,
        role: resolveCanonicalRole(row.actor),
        actionType: String(row.action_type || 'activity').toUpperCase(),
        prNumber: row.pr_number,
        occurredAt: row.occurred_at.toISOString(),
        repoName: row.repo_name || 'ethereum/EIPs',
      }));
    }),

  getRoleActivitySparkline: optionalAuthProcedure
    .input(z.object({
      role: z.enum(['EDITOR', 'REVIEWER', 'CONTRIBUTOR']).optional(),
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('365d'),
      actor: z.string().trim().min(1).optional(),
    }))
    .handler(async ({ input }) => {
      const from = getFromForTimeRange(input.timeRange);
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const categoryFilter = input.category === 'all' ? null : input.category;

      let monthlyData = await prisma.$queryRaw<Array<{
        year_month: string;
        count: bigint;
      }>>`
        SELECT
          TO_CHAR(ca.occurred_at, 'YYYY-MM') as year_month,
          COUNT(*) as count
        FROM contributor_activity ca
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
          AND (${input.role ?? null}::text IS NULL OR UPPER(COALESCE(ca.role, '')) = ${input.role ?? null})
          AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
          AND (${input.actor ?? null}::text IS NULL OR LOWER(ca.actor) = LOWER(${input.actor ?? null}))
          AND (
            ${categoryFilter}::text IS NULL
            OR EXISTS (
              SELECT 1
              FROM pull_request_eips pre
              JOIN eips e ON e.eip_number = pre.eip_number
              JOIN eip_snapshots s ON s.eip_id = e.id
              WHERE pre.pr_number = ca.pr_number
                AND pre.repository_id = ca.repository_id
                AND LOWER(COALESCE(s.category, '')) = ${categoryFilter}
            )
          )
          AND ca.actor NOT LIKE '%[bot]%'
          AND ca.actor NOT LIKE '%-bot'
          AND LOWER(ca.actor) NOT LIKE '%bot'
          AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
        GROUP BY TO_CHAR(ca.occurred_at, 'YYYY-MM')
        ORDER BY year_month
      `;

      if (monthlyData.length === 0 && categoryFilter) {
        monthlyData = await prisma.$queryRaw<Array<{
          year_month: string;
          count: bigint;
        }>>`
          SELECT
            TO_CHAR(ca.occurred_at, 'YYYY-MM') as year_month,
            COUNT(*) as count
          FROM contributor_activity ca
          LEFT JOIN repositories r ON r.id = ca.repository_id
          WHERE (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
            AND (${input.role ?? null}::text IS NULL OR UPPER(COALESCE(ca.role, '')) = ${input.role ?? null})
            AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
            AND (${input.actor ?? null}::text IS NULL OR LOWER(ca.actor) = LOWER(${input.actor ?? null}))
            AND ca.actor NOT LIKE '%[bot]%'
            AND ca.actor NOT LIKE '%-bot'
            AND LOWER(ca.actor) NOT LIKE '%bot'
            AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
          GROUP BY TO_CHAR(ca.occurred_at, 'YYYY-MM')
          ORDER BY year_month
        `;
      }

      // Final fallback to pr_events monthly buckets when contributor_activity is sparse.
      if (monthlyData.length === 0) {
        const peMonthly = await prisma.$queryRaw<Array<{
          year_month: string;
          count: bigint;
        }>>`
          SELECT
            TO_CHAR(pe.created_at, 'YYYY-MM') as year_month,
            COUNT(*) as count
          FROM pr_events pe
          LEFT JOIN repositories r ON r.id = pe.repository_id
          WHERE (${from}::timestamp IS NULL OR pe.created_at >= ${from})
            AND (${input.role ?? null}::text IS NULL OR UPPER(COALESCE(pe.actor_role, '')) = ${input.role ?? null})
            AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
            AND (${input.actor ?? null}::text IS NULL OR LOWER(pe.actor) = LOWER(${input.actor ?? null}))
            AND pe.actor NOT LIKE '%[bot]%'
            AND pe.actor NOT LIKE '%-bot'
            AND LOWER(pe.actor) NOT LIKE '%bot'
            AND pe.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
          GROUP BY TO_CHAR(pe.created_at, 'YYYY-MM')
          ORDER BY year_month
        `;
        monthlyData = peMonthly;
      }

      const points = monthlyData.map(m => ({
        month: m.year_month,
        count: Number(m.count),
      }));

      // Fill month buckets so chart never appears blank for sparse windows.
      const now = new Date();
      const start = from ? new Date(from) : new Date(now.getFullYear(), now.getMonth() - 5, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 1);
      const byMonth = new Map(points.map((p) => [p.month, p.count]));
      const filled: Array<{ month: string; count: number }> = [];
      const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
      while (cursor <= end) {
        const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
        filled.push({ month: key, count: byMonth.get(key) ?? 0 });
        cursor.setMonth(cursor.getMonth() + 1);
      }

      return filled;
    }),

  getEditorsByCategory: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('90d'),
    }))
    .handler(async ({ input }) => {
      const from = getFromForTimeRange(input.timeRange);
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const categoryFilter = input.category === 'all' ? null : input.category;
      const categories = Object.keys(OFFICIAL_EDITORS_BY_CATEGORY)
        .filter(c => !categoryFilter || c === categoryFilter);
      const editors = Array.from(new Set(categories.flatMap(c => OFFICIAL_EDITORS_BY_CATEGORY[c] ?? [])));

      if (editors.length === 0) return [];

      const activity = await prisma.$queryRaw<Array<{
        actor: string;
        last_activity: Date | null;
        actions: bigint;
        reviews: bigint;
        comments: bigint;
        prs_touched: bigint;
      }>>`
        SELECT
          ca.actor,
          MAX(ca.occurred_at) AS last_activity,
          COUNT(*) AS actions,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(ca.action_type, '')) = 'reviewed' OR UPPER(COALESCE(ca.role, '')) IN ('EDITOR', 'REVIEWER')) AS reviews,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(ca.action_type, '')) IN ('commented', 'issue_comment')) AS comments,
          COUNT(DISTINCT ca.pr_number) AS prs_touched
        FROM contributor_activity ca
        LEFT JOIN repositories r ON r.id = ca.repository_id
        WHERE ca.actor = ANY(${editors})
          AND (${from}::timestamp IS NULL OR ca.occurred_at >= ${from})
          AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
          AND ca.actor NOT LIKE '%[bot]%'
          AND ca.actor NOT LIKE '%-bot'
          AND LOWER(ca.actor) NOT LIKE '%bot'
          AND ca.actor NOT IN ('dependabot', 'github-actions', 'codecov', 'renovate', 'eth-bot', 'ethereum-bot')
        GROUP BY ca.actor
      `;

      const activityMap = new Map(activity.map((a) => [
        a.actor.toLowerCase(),
        {
          lastActivity: a.last_activity?.toISOString() ?? null,
          actions: Number(a.actions),
          reviews: Number(a.reviews),
          comments: Number(a.comments),
          prsTouched: Number(a.prs_touched),
        },
      ]));

      return categories.map((category) => ({
        category,
        editors: (OFFICIAL_EDITORS_BY_CATEGORY[category] ?? []).map((actor) => {
          const metrics = activityMap.get(actor.toLowerCase());
          return {
            actor,
            lastActivity: metrics?.lastActivity ?? null,
            actions: metrics?.actions ?? 0,
            reviews: metrics?.reviews ?? 0,
            comments: metrics?.comments ?? 0,
            prsTouched: metrics?.prsTouched ?? 0,
          };
        }),
      }));
    }),

  getRoleAuthors: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('365d'),
      limit: z.number().min(1).max(100).default(10),
      offset: z.number().min(0).default(0),
    }))
    .handler(async ({ input }) => {
      const from = getFromForTimeRange(input.timeRange);
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const categoryFilter = input.category === 'all' ? null : input.category;

      const [rows, totalRows] = await Promise.all([
        prisma.$queryRaw<Array<{
          author: string;
          eips_created: bigint;
          last_created_at: Date | null;
        }>>`
          WITH expanded AS (
            SELECT
              TRIM(a.author_name) AS author_name,
              e.created_at
            FROM eips e
            JOIN eip_snapshots s ON s.eip_id = e.id
            LEFT JOIN repositories r ON r.id = s.repository_id
            CROSS JOIN LATERAL regexp_split_to_table(COALESCE(e.author, ''), '\\s*,\\s*|\\s+and\\s+') AS a(author_name)
            WHERE COALESCE(e.eip_number, 0) <> 0
              AND TRIM(a.author_name) <> ''
              AND (${from}::timestamp IS NULL OR e.created_at >= ${from})
              AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
              AND (${categoryFilter}::text IS NULL OR LOWER(COALESCE(s.category, '')) = ${categoryFilter})
          )
          SELECT
            author_name AS author,
            COUNT(*) AS eips_created,
            MAX(created_at) AS last_created_at
          FROM expanded
          GROUP BY author_name
          ORDER BY eips_created DESC, last_created_at DESC NULLS LAST
          LIMIT ${input.limit}
          OFFSET ${input.offset}
        `,
        prisma.$queryRaw<Array<{ total: bigint }>>`
          WITH expanded AS (
            SELECT DISTINCT TRIM(a.author_name) AS author_name
            FROM eips e
            JOIN eip_snapshots s ON s.eip_id = e.id
            LEFT JOIN repositories r ON r.id = s.repository_id
            CROSS JOIN LATERAL regexp_split_to_table(COALESCE(e.author, ''), '\\s*,\\s*|\\s+and\\s+') AS a(author_name)
            WHERE COALESCE(e.eip_number, 0) <> 0
              AND TRIM(a.author_name) <> ''
              AND (${from}::timestamp IS NULL OR e.created_at >= ${from})
              AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
              AND (${categoryFilter}::text IS NULL OR LOWER(COALESCE(s.category, '')) = ${categoryFilter})
          )
          SELECT COUNT(*) AS total FROM expanded
        `,
      ]);

      const items = rows.map((r, index) => ({
        rank: input.offset + index + 1,
        author: r.author,
        eipsCreated: Number(r.eips_created),
        lastCreatedAt: r.last_created_at?.toISOString() ?? null,
      }));
      const total = Number(totalRows[0]?.total ?? 0);

      return {
        items,
        total,
        hasMore: input.offset + input.limit < total,
      };
    }),

  getRoleAuthorCount: optionalAuthProcedure
    .input(z.object({
      repo: z.enum(ROLE_FILTER_REPOS).default('all'),
      category: z.enum(ROLE_FILTER_CATEGORIES).default('all'),
      timeRange: z.enum(ROLE_FILTER_TIME_RANGES).default('365d'),
    }))
    .handler(async ({ input }) => {
      const from = getFromForTimeRange(input.timeRange);
      const repoFilter = input.repo === 'all' ? null : input.repo;
      const categoryFilter = input.category === 'all' ? null : input.category;

      const rows = await prisma.$queryRaw<Array<{ author_count: bigint }>>`
        WITH expanded AS (
          SELECT DISTINCT TRIM(a.author_name) AS author_name
          FROM eips e
          JOIN eip_snapshots s ON s.eip_id = e.id
          LEFT JOIN repositories r ON r.id = s.repository_id
          CROSS JOIN LATERAL regexp_split_to_table(COALESCE(e.author, ''), '\\s*,\\s*|\\s+and\\s+') AS a(author_name)
          WHERE COALESCE(e.eip_number, 0) <> 0
            AND TRIM(a.author_name) <> ''
            AND (${from}::timestamp IS NULL OR e.created_at >= ${from})
            AND (${repoFilter}::text IS NULL OR LOWER(SPLIT_PART(COALESCE(r.name, ''), '/', 2)) = ${repoFilter})
            AND (${categoryFilter}::text IS NULL OR LOWER(COALESCE(s.category, '')) = ${categoryFilter})
        )
        SELECT COUNT(*) AS author_count FROM expanded
      `;

      return { count: Number(rows[0]?.author_count ?? 0) };
    }),

  // ============================================
  // TRENDING QUERIES
  // ============================================

  // Get trending proposals
};
