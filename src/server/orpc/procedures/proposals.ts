import { optionalAuthWithScope, publicProcedure, checkAPIToken, ORPCError } from './types'
import { API_SCOPES } from '@/lib/apiScopes'

const scopedProcedure = optionalAuthWithScope(API_SCOPES.PROPOSALS_READ)
import { prisma } from '@/lib/prisma'
import { getUpgradeTimelineData } from '@/data/upgrade-timelines'
import { rawData, pairedUpgradeNames } from '@/data/network-upgrades'
import * as z from 'zod'

// ─── Helper: Fetch and parse EIP/ERC/RIP markdown from GitHub ────────────────

interface FrontmatterData {
  discussions_to: string | null;
  requires: number[];
  title: string | null;
  description: string | null;
  author: string | null;
  status: string | null;
  type: string | null;
  category: string | null;
  created: string | null;
  last_call_deadline: string | null;
}

function getConstantUpgradeOverrides(eipNumber: number): Map<string, { bucket: string; date: string }> {
  const slugs = ['pectra', 'fusaka'] as const;
  const overrides = new Map<string, { bucket: string; date: string }>();
  const eipLabel = `EIP-${eipNumber}`;

  for (const slug of slugs) {
    const timeline = getUpgradeTimelineData(slug);
    if (!timeline || timeline.length === 0) continue;

    const lastEntry = timeline[timeline.length - 1];
    if (lastEntry.included.includes(eipLabel)) {
      overrides.set(slug, { bucket: 'included', date: lastEntry.date });
      continue;
    }
    if (lastEntry.scheduled.includes(eipLabel)) {
      overrides.set(slug, { bucket: 'scheduled', date: lastEntry.date });
      continue;
    }
    if (lastEntry.considered.includes(eipLabel)) {
      overrides.set(slug, { bucket: 'considered', date: lastEntry.date });
      continue;
    }
    if (lastEntry.declined.includes(eipLabel)) {
      overrides.set(slug, { bucket: 'declined', date: lastEntry.date });
      continue;
    }
    if (lastEntry.proposed.includes(eipLabel)) {
      overrides.set(slug, { bucket: 'proposed', date: lastEntry.date });
    }
  }

  return overrides;
}

function getHistoricalUpgradeSlug(name: string, date: string): string {
  const pairedName = pairedUpgradeNames[date];
  if (pairedName === 'Shapella') return 'shanghai';
  if (pairedName === 'Dencun') return 'cancun';
  if (pairedName === 'Pectra') return 'pectra';
  if (pairedName === 'Fusaka') return 'fusaka';

  const directMap: Record<string, string> = {
    'frontier thawing': 'frontier-thawing',
    frontier: 'frontier',
    homestead: 'homestead',
    'dao fork': 'dao-fork',
    'tangerine whistle': 'tangerine-whistle',
    'spurious dragon': 'spurious-dragon',
    byzantium: 'byzantium',
    constantinople: 'constantinople',
    petersburg: 'petersburg',
    istanbul: 'istanbul',
    'muir glacier': 'muir-glacier',
    berlin: 'berlin',
    london: 'london',
    altair: 'altair',
    'arrow glacier': 'arrow-glacier',
    'gray glacier': 'gray-glacier',
    bellatrix: 'bellatrix',
    paris: 'paris',
    shanghai: 'shanghai',
    capella: 'capella',
    cancun: 'cancun',
    deneb: 'deneb',
    prague: 'pectra',
    electra: 'pectra',
    osaka: 'fusaka',
    fulu: 'fusaka',
  };

  return directMap[name.toLowerCase()] ?? name.toLowerCase().replace(/\s+/g, '-');
}

function getHistoricalIncludedUpgrades(eipNumber: number): Array<{
  name: string;
  slug: string;
  bucket: string;
  commit_date: string;
  layer: string | null;
}> {
  const normalized = String(eipNumber);
  const mergeTimestamp = new Date('2022-09-15').getTime();
  const entries = new Map<string, { name: string; slug: string; bucket: string; commit_date: string; layer: string | null }>();

  rawData.forEach((item) => {
    const includesEip = item.eips.some((value) => value.replace('EIP-', '').replace('-removed', '') === normalized);
    if (!includesEip) return;

    const itemTime = new Date(item.date).getTime();
    const displayName =
      itemTime > mergeTimestamp && pairedUpgradeNames[item.date]
        ? pairedUpgradeNames[item.date]
        : item.upgrade;
    const slug = getHistoricalUpgradeSlug(displayName, item.date);
    const key = `${item.date}:${slug}`;
    if (!entries.has(key)) {
      entries.set(key, {
        name: displayName,
        slug,
        bucket: 'included',
        commit_date: new Date(item.date).toISOString(),
        layer: item.layer || null,
      });
    }
  });

  return Array.from(entries.values());
}

/**
 * Fetch markdown content from GitHub and parse frontmatter
 */
async function fetchProposalContent(
  repo: string,
  number: number
): Promise<{ content: string; frontmatter: FrontmatterData }> {
  const repoName = repo.toLowerCase().replace(/s$/, '');
  const repoPath =
    repoName === 'eip' ? 'EIPs' :
    repoName === 'erc' ? 'ERCs' :
    'RIPs';

  const filePath =
    repoName === 'eip' ? 'EIPS' :
    repoName === 'erc' ? 'ERCS' :
    'RIPS';

  const fileName = `${repoName}-${number}.md`;
  const rawUrl = `https://raw.githubusercontent.com/ethereum/${repoPath}/master/${filePath}/${fileName}`;

  const res = await fetch(rawUrl);
  if (!res.ok) {
    throw new ORPCError('NOT_FOUND', {
      message: `Proposal content not found at ${rawUrl}`,
    });
  }

  const content = await res.text();

  // Parse frontmatter
  const fm_data: FrontmatterData = {
    discussions_to: null,
    requires: [],
    title: null,
    description: null,
    author: null,
    status: null,
    type: null,
    category: null,
    created: null,
    last_call_deadline: null,
  };

  const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
  if (frontmatterMatch) {
    const fm = frontmatterMatch[1];

    const str = (pattern: RegExp) => {
      const m = fm.match(pattern);
      return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
    };

    fm_data.discussions_to = str(/^discussions-to:\s*(.+)$/im);
    fm_data.title          = str(/^title:\s*(.+)$/im);
    fm_data.description    = str(/^description:\s*(.+)$/im);
    fm_data.author         = str(/^author:\s*(.+)$/im);
    fm_data.status         = str(/^status:\s*(.+)$/im);
    fm_data.type           = str(/^type:\s*(.+)$/im);
    fm_data.category       = str(/^category:\s*(.+)$/im);
    fm_data.created        = str(/^created:\s*(.+)$/im);
    fm_data.last_call_deadline = str(/^last-call-deadline:\s*(.+)$/im);

    const requiresMatch = fm.match(/^requires:\s*(.+)$/im);
    if (requiresMatch) {
      fm_data.requires = requiresMatch[1]
        .trim()
        .split(/[,\s\n\[\]]+/)
        .map((s) => parseInt(s, 10))
        .filter((n) => !Number.isNaN(n));
    }
  }

  return {
    content,
    frontmatter: fm_data,
  };
}

export const proposalsProcedures = {
  // A. Proposal Overview
  getProposal: scopedProcedure
    .input(z.object({
      repo: z.enum(['eip', 'erc', 'rip', 'eips', 'ercs', 'rips']),
      number: z.number(),
    }))
    .handler(async ({ input }) => {
// Normalize repo name
      const repoName = input.repo.toLowerCase().replace(/s$/, '');
      const repoMap: Record<string, string> = {
        'eip': 'ethereum/EIPs',
        'erc': 'ethereum/ERCs',
        'rip': 'ethereum/RIPs',
      };
      const repositoryName = repoMap[repoName] || `ethereum/${input.repo}`;

      // Find repository
      const repository = await prisma.repositories.findUnique({
        where: { name: repositoryName },
      });

      if (!repository) {
        throw new ORPCError('NOT_FOUND', { 
          message: `Repository ${repositoryName} not found` 
        });
      }

      // Find EIP by number
      const eip = await prisma.eips.findUnique({
        where: { eip_number: input.number },
        include: {
          eip_snapshots: {
            include: {
              repositories: true,
            },
          },
        },
      });

      if (!eip) {
        // DB row missing — fall back to parsing the GitHub markdown directly.
        // This handles proposals that exist on GitHub but haven't been synced yet.
        try {
          const { frontmatter } = await fetchProposalContent(repoName, input.number);
          if (!frontmatter.title) {
            throw new ORPCError('NOT_FOUND', {
              message: `${repoName.toUpperCase()}-${input.number} not found`,
            });
          }
          const authors = frontmatter.author
            ? frontmatter.author.split(',').map((a) => a.trim()).filter(Boolean)
            : [];
          return {
            repo: repoName,
            number: input.number,
            title: frontmatter.title,
            authors,
            created: frontmatter.created ?? null,
            type: frontmatter.type ?? null,
            category: frontmatter.category ?? null,
            status: frontmatter.status ?? 'Unknown',
            last_call_deadline: frontmatter.last_call_deadline ?? null,
            discussions_to: frontmatter.discussions_to,
            requires: frontmatter.requires,
          };
        } catch (err) {
          if (err instanceof ORPCError) throw err;
          throw new ORPCError('NOT_FOUND', {
            message: `${repoName.toUpperCase()}-${input.number} not found`,
          });
        }
      }

      const snapshot = eip.eip_snapshots;

      // Parse authors (assuming comma-separated in author field)
      const authors = eip.author
        ? eip.author.split(',').map(a => a.trim()).filter(Boolean)
        : [];

      // Fetch discussions_to, description, and requires from GitHub frontmatter
      let discussions_to: string | null = null;
      let description: string | null = null;
      let requires: number[] = [];

      try {
        const { frontmatter } = await fetchProposalContent(repoName, input.number);
        discussions_to = frontmatter.discussions_to;
        description = frontmatter.description;
        requires = frontmatter.requires;
      } catch (error) {
        console.error(`Failed to fetch discussions_to for ${repoName}-${input.number}:`, error);
      }

      return {
        repo: repoName,
        number: eip.eip_number,
        title: eip.title || '',
        description,
        authors,
        created: eip.created_at?.toISOString().split('T')[0] || null,
        type: snapshot?.type || null,
        category: snapshot?.category || null,
        status: snapshot?.status || 'Unknown',
        last_call_deadline: snapshot?.deadline?.toISOString().split('T')[0] || null,
        discussions_to,
        requires,
      };
    }),

  // B. Status Timeline
  getStatusEvents: scopedProcedure
    .input(z.object({
      repo: z.enum(['eip', 'erc', 'rip', 'eips', 'ercs', 'rips']),
      number: z.number(),
    }))
    .handler(async ({ input }) => {
      const repoName = input.repo.toLowerCase().replace(/s$/, '');
      const eip = await prisma.eips.findUnique({
        where: { eip_number: input.number },
      });

      if (!eip) {
        // Proposal exists on GitHub but hasn't been synced — no events yet.
        console.warn(`${repoName.toUpperCase()}-${input.number} not in DB; returning empty status events`);
        return [];
      }

      const events = await prisma.eip_status_events.findMany({
        where: { eip_id: eip.id },
        orderBy: { changed_at: 'asc' },
        select: {
          from_status: true,
          to_status: true,
          changed_at: true,
          commit_sha: true,
        },
      });

      return events.map(e => ({
        from: e.from_status || null,
        to: e.to_status,
        changed_at: e.changed_at.toISOString(),
        commit_sha: e.commit_sha && e.commit_sha.trim() !== '' ? e.commit_sha : undefined,
      }));
    }),

  // B2. Upgrade stage history — the EIP's journey through fork buckets
  // (proposed → considered → scheduled → included, plus declines/re-proposals).
  // Each "added" event is one entry into a bucket; ordered oldest → newest.
  getStageEvents: scopedProcedure
    .input(z.object({
      repo: z.enum(['eip', 'erc', 'rip', 'eips', 'ercs', 'rips']),
      number: z.number(),
    }))
    .handler(async ({ input }) => {
      const events = await prisma.upgrade_composition_events.findMany({
        where: {
          eip_number: input.number,
          event_type: 'added',
          bucket: { in: ['included', 'considered', 'scheduled', 'proposed', 'declined'] },
        },
        orderBy: [{ commit_date: 'asc' }, { id: 'asc' }],
        select: { upgrade_id: true, bucket: true, commit_sha: true, commit_date: true },
      });
      if (events.length === 0) return [];

      const upgradeIds = Array.from(
        new Set(events.map((e) => e.upgrade_id).filter((v): v is number => v != null)),
      );
      const upgrades = await prisma.upgrades.findMany({
        where: { id: { in: upgradeIds } },
        select: { id: true, name: true, slug: true },
      });
      const byId = new Map(upgrades.map((u) => [u.id, u]));

      return events.map((e) => {
        const u = e.upgrade_id != null ? byId.get(e.upgrade_id) : undefined;
        return {
          upgrade_id: e.upgrade_id,
          upgrade: u?.name ?? '',
          slug: u?.slug ?? '',
          bucket: (e.bucket ?? '').toLowerCase(),
          commit_sha: e.commit_sha && e.commit_sha.trim() !== '' ? e.commit_sha : null,
          commit_date: e.commit_date?.toISOString() ?? null,
        };
      });
    }),

  // C. Type Timeline
  getTypeEvents: scopedProcedure
    .input(z.object({
      repo: z.enum(['eip', 'erc', 'rip', 'eips', 'ercs', 'rips']),
      number: z.number(),
    }))
    .handler(async ({ input }) => {
      const repoName = input.repo.toLowerCase().replace(/s$/, '');
      const eip = await prisma.eips.findUnique({
        where: { eip_number: input.number },
      });

      if (!eip) {
        console.warn(`${repoName.toUpperCase()}-${input.number} not in DB; returning empty type events`);
        return [];
      }

      const events = await prisma.eip_type_events.findMany({
        where: { eip_id: eip.id },
        orderBy: { changed_at: 'asc' },
        select: {
          from_type: true,
          to_type: true,
          changed_at: true,
        },
      });

      return events.map(e => ({
        from: e.from_type || null,
        to: e.to_type,
        changed_at: e.changed_at.toISOString(),
      }));
    }),

  // D. Upgrade Inclusion
  getUpgrades: scopedProcedure
    .input(z.object({
      repo: z.enum(['eip', 'erc', 'rip', 'eips', 'ercs', 'rips']),
      number: z.number(),
    }))
    .handler(async ({ input }) => {
      const historicalIncluded = getHistoricalIncludedUpgrades(input.number);
      const constantUpgradeOverrides = getConstantUpgradeOverrides(input.number);

      const currentComposition = await prisma.upgrade_composition_current.findMany({
        where: { eip_number: input.number },
        select: {
          upgrade_id: true,
          bucket: true,
          updated_at: true,
        },
      });

      const currentUpgradeIds = currentComposition
        .map((entry) => entry.upgrade_id)
        .filter((value): value is number => value !== null);

      const constantUpgradeSlugs = Array.from(constantUpgradeOverrides.keys());
      const constantUpgrades = constantUpgradeSlugs.length > 0
        ? await prisma.upgrades.findMany({
            where: { slug: { in: constantUpgradeSlugs } },
            select: {
              id: true,
              name: true,
              slug: true,
            },
          })
        : [];

      const currentUpgradeMap = new Map<number, { bucket: string; commit_date: Date | null }>();
      for (const entry of currentComposition) {
        if (!entry.upgrade_id || !entry.bucket) continue;
        currentUpgradeMap.set(entry.upgrade_id, {
          bucket: entry.bucket.toLowerCase(),
          commit_date: entry.updated_at,
        });
      }

      // Get all historical events for this proposal number (eip_number stores the proposal number regardless of type)
      const events = await prisma.upgrade_composition_events.findMany({
        where: { 
          eip_number: input.number,
          ...(currentUpgradeIds.length > 0
            ? { upgrade_id: { notIn: currentUpgradeIds } }
            : {}),
          bucket: { in: ['included', 'considered', 'scheduled', 'proposed', 'declined'] },
        },
        orderBy: { commit_date: 'desc' },
        select: {
          upgrade_id: true,
          bucket: true,
          commit_date: true,
        },
      });

      if (events.length === 0) {
        if (currentUpgradeMap.size === 0) return [];
      }

      // Get unique upgrade_ids and their latest bucket from historical events
      const upgradeMap = new Map<number, { bucket: string; commit_date: Date | null }>();
      
      for (const event of events) {
        if (!event.upgrade_id) continue;
        
        if (!upgradeMap.has(event.upgrade_id)) {
          upgradeMap.set(event.upgrade_id, {
            bucket: event.bucket || '',
            commit_date: event.commit_date,
          });
        }
      }

      currentUpgradeMap.forEach((value, key) => {
        upgradeMap.set(key, value);
      });

      for (const upgrade of constantUpgrades) {
        const override = constantUpgradeOverrides.get(upgrade.slug);
        if (!override) continue;
        upgradeMap.set(upgrade.id, {
          bucket: override.bucket,
          commit_date: new Date(override.date),
        });
      }

      const upgradeIds = Array.from(upgradeMap.keys());
      
      // Get upgrade details
      const upgradesData = await prisma.upgrades.findMany({
        where: { id: { in: upgradeIds } },
        select: {
          id: true,
          name: true,
          slug: true,
        },
      });

      // Combine DB + constants first
      const combined = Array.from(upgradeMap.entries())
        .map(([upgradeId, eventData]) => {
        const upgrade = upgradesData.find(u => u.id === upgradeId);
        const rawUpgrade = rawData.find(
          (u) =>
            u.upgrade.toLowerCase() === upgrade?.name?.toLowerCase() ||
            u.upgrade.toLowerCase() === upgrade?.slug?.toLowerCase()
        );
        
        return {
          upgrade_id: upgradeId,
          name: upgrade?.name || '',
          slug: upgrade?.slug || '',
          bucket: eventData.bucket,
          commit_date: eventData.commit_date?.toISOString() || null,
          layer: rawUpgrade?.layer || null,
        };
      });

      // Merge historical dataset fallback for legacy upgrades
      const bySlug = new Map<string, {
        upgrade_id: number;
        name: string;
        slug: string;
        bucket: string;
        commit_date: string | null;
        layer: string | null;
      }>();
      combined.forEach((item) => bySlug.set(item.slug || item.name.toLowerCase(), item));
      historicalIncluded.forEach((item, index) => {
        const key = item.slug || item.name.toLowerCase();
        if (bySlug.has(key)) return;
        bySlug.set(key, {
          upgrade_id: -(index + 1),
          name: item.name,
          slug: item.slug,
          bucket: item.bucket,
          commit_date: item.commit_date,
          layer: item.layer,
        });
      });

      return Array.from(bySlug.values()).sort((a, b) => {
        const aTime = a.commit_date ? new Date(a.commit_date).getTime() : 0;
        const bTime = b.commit_date ? new Date(b.commit_date).getTime() : 0;
        return bTime - aTime;
      });
    }),

  // E. Markdown Content (fetched from GitHub raw)
  getContent: publicProcedure
    .input(z.object({
      repo: z.enum(['eip', 'erc', 'rip', 'eips', 'ercs', 'rips']),
      number: z.number(),
    }))
    .handler(async ({ context, input }) => {
      await checkAPIToken(context.headers);

      const repoName = input.repo.toLowerCase().replace(/s$/, '');
      const filePath =
        repoName === 'eip' ? 'EIPS' :
        repoName === 'erc' ? 'ERCS' :
        'RIPS';

      const fileName = `${repoName}-${input.number}.md`;

      const { content, frontmatter } = await fetchProposalContent(repoName, input.number);

      return {
        content,
        file_path: `${filePath}/${fileName}`,
        updated_at: null as string | null,
        discussions_to: frontmatter.discussions_to,
        requires: frontmatter.requires,
      };
    }),

  // Governance Signals
  getGovernanceState: scopedProcedure
    .input(z.object({
      repo: z.enum(['eip', 'erc', 'rip', 'eips', 'ercs', 'rips']),
      number: z.number(),
    }))
    .handler(async ({ input }) => {
      const emptyState = {
        pr_number: null as number | null,
        pr_url: null as string | null,
        current_pr_state: null as string | null,
        waiting_on: null as string | null,
        days_since_last_action: null as number | null,
        review_velocity: null as number | null,
      };

      const repoPathMap: Record<string, string> = {
        eip: 'EIPs',
        erc: 'ERCs',
        rip: 'RIPs',
        eips: 'EIPs',
        ercs: 'ERCs',
        rips: 'RIPs',
      };
      const repoPath = repoPathMap[input.repo] || 'EIPs';
      const repoFullName = `ethereum/${repoPath}`;
      const repoRecord = await prisma.repositories.findFirst({
        where: { name: { equals: repoFullName, mode: 'insensitive' } },
        select: { id: true },
      });

      // Find PRs linked to this proposal number (prefer matching repo, prefer open PR)
      const linkedPRs = await prisma.pull_request_eips.findMany({
        where: {
          eip_number: input.number,
          ...(repoRecord ? { repository_id: repoRecord.id } : {}),
        },
        orderBy: { pr_number: 'desc' },
        take: 15,
        select: {
          pr_number: true,
          repository_id: true,
        },
      });

      if (!linkedPRs.length) return emptyState;

      const prs = await prisma.pull_requests.findMany({
        where: {
          OR: linkedPRs.map((l) => ({ pr_number: l.pr_number, repository_id: l.repository_id })),
        },
        orderBy: { updated_at: 'desc' },
        select: { state: true, merged_at: true, updated_at: true, pr_number: true, repository_id: true },
      });

      const pr = prs.find((p) => p.state === 'open') ?? prs[0];
      if (!pr) return emptyState;

      const pr_url = `https://github.com/ethereum/${repoPath}/pull/${pr.pr_number}`;
      const isClosedOrMerged = pr.state !== 'open' || pr.merged_at != null;
      const effectiveState = pr.merged_at ? 'merged' : pr.state || null;

      // If the PR is already merged or closed, it is NOT waiting on anyone
      if (isClosedOrMerged) {
        return {
          pr_number: pr.pr_number,
          pr_url,
          current_pr_state: effectiveState,
          waiting_on: null,
          days_since_last_action: pr.updated_at
            ? Math.floor((Date.now() - new Date(pr.updated_at).getTime()) / (1000 * 60 * 60 * 24))
            : null,
          review_velocity: null,
        };
      }

      // Fetch governance state for open PRs
      const governanceState = pr.repository_id
        ? await prisma.pr_governance_state.findUnique({
            where: {
              repository_id_pr_number: {
                repository_id: pr.repository_id,
                pr_number: pr.pr_number,
              },
            },
          })
        : null;

      if (!governanceState) {
        return {
          pr_number: pr.pr_number,
          pr_url,
          current_pr_state: effectiveState,
          waiting_on: null,
          days_since_last_action: pr.updated_at
            ? Math.floor((Date.now() - new Date(pr.updated_at).getTime()) / (1000 * 60 * 60 * 24))
            : null,
          review_velocity: null,
        };
      }

      return {
        pr_number: pr.pr_number,
        pr_url,
        current_pr_state: effectiveState,
        waiting_on: governanceState.current_state || null,
        days_since_last_action: governanceState.waiting_since
          ? Math.floor((Date.now() - new Date(governanceState.waiting_since).getTime()) / (1000 * 60 * 60 * 24))
          : null,
        review_velocity: null,
      };
    }),

  getProposalExtras: scopedProcedure
    .input(z.object({
      number: z.number(),
    }))
    .handler(async ({ input }) => {
      const { number } = input;
      try {
        const [requiredByRows, prRows, meetingRows] = await Promise.all([
          prisma.$queryRawUnsafe<Array<{ number: number; title: string; kind: string }>>(
            `SELECT DISTINCT ON (e.id) e.eip_number AS number, e.title,
               CASE lower(split_part(r.name, '/', 2))
                 WHEN 'ercs' THEN 'erc' WHEN 'rips' THEN 'rip' ELSE 'eip' END AS kind
             FROM eip_snapshots s
             JOIN eips e ON e.id = s.eip_id
             JOIN repositories r ON r.id = s.repository_id
             WHERE s.requires @> ARRAY[$1]::int[]
             ORDER BY e.id DESC
             LIMIT 24`,
            number,
          ).catch(() => []),
          prisma.$queryRawUnsafe<Array<{
            pr_number: number;
            title: string;
            state: string;
            merged_at: Date | null;
            author: string | null;
            updated_at: Date;
            repo: string;
          }>>(
            `SELECT pr.pr_number, pr.title, pr.state, pr.merged_at, pr.author, pr.updated_at, r.name AS repo
             FROM pull_request_eips pe
             JOIN pull_requests pr ON pr.pr_number = pe.pr_number AND pr.repository_id = pe.repository_id
             JOIN repositories r ON r.id = pr.repository_id
             WHERE pe.eip_number = $1
             ORDER BY pr.updated_at DESC
             LIMIT 60`,
            number,
          ).catch(() => []),
          prisma.$queryRawUnsafe<Array<{
            title: string;
            occurs_on: Date | null;
            issue_url: string;
            source_url: string | null;
            snippet: string | null;
            mentioned_by: string | null;
          }>>(
            `SELECT DISTINCT ON (pa.issue_number)
               pa.issue_title AS title, pa.occurs_on, pa.issue_url, pa.source_url, pa.snippet, pa.mentioned_by
             FROM pm_agenda_eips pa
             WHERE pa.eip_number = $1 AND pa.issue_url IS NOT NULL
             ORDER BY pa.issue_number, pa.occurs_on DESC NULLS LAST`,
            number,
          ).catch(() => []),
        ]);

        const editsRe = new RegExp(`\\b(?:eip|erc|rip)[-\\s]?${number}\\b`, 'i');
        const editorialPRs = prRows.map((r) => ({
          pr_number: Number(r.pr_number),
          repo: r.repo,
          title: r.title,
          state: r.state,
          merged: r.merged_at != null,
          author: r.author,
          updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : '',
          edits: editsRe.test(r.title ?? ''),
        }));

        const meetings = meetingRows
          .map((r) => ({
            title: r.title,
            date: r.occurs_on ? new Date(r.occurs_on).toISOString() : null,
            url: r.source_url || r.issue_url,
            snippet: r.snippet,
            mentionedBy: r.mentioned_by,
          }))
          .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
          .slice(0, 6);

        return {
          requiredBy: requiredByRows.map((r) => ({
            kind: r.kind,
            number: Number(r.number),
            title: r.title,
          })),
          editorialPRs,
          meetings,
        };
      } catch {
        return { requiredBy: [], editorialPRs: [], meetings: [] };
      }
    }),
}
