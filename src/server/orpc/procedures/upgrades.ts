import { optionalAuthWithScope, type Ctx, ORPCError } from './types'
import { API_SCOPES } from '@/lib/apiScopes'

const scopedProcedure = optionalAuthWithScope(API_SCOPES.UPGRADES_READ)
import { prisma } from '@/lib/prisma'
import * as z from 'zod'
import { rawData, pairedUpgradeNames, eipTitles, upgradeMetaEIPs } from '@/data/network-upgrades'
import { getUpgradeTimelineData } from '@/data/upgrade-timelines'
import { normalizeUpgradeBucket } from '@/lib/upgrade-stages'
import { getUpgradeRegistryEntry, upgradeRegistry } from '@/data/upgrade-registry'

/**
 * Maps the fork names used in the static historical record (rawData) onto the
 * canonical upgrade slugs in the `upgrades` table, so shipped EIPs slot under
 * the right upgrade in the directory. CL-only forks (Altair, Capella, Deneb…)
 * only carry CONSENSUS/NO-EIP markers, so their mapping is a harmless fallback.
 */
const HISTORICAL_UPGRADE_SLUG: Record<string, string> = {
  Frontier: 'frontier',
  'Frontier Thawing': 'frontier',
  Homestead: 'homestead',
  'DAO Fork': 'dao-fork',
  'Tangerine Whistle': 'tangerine-whistle',
  'Spurious Dragon': 'spurious-dragon',
  Byzantium: 'byzantium',
  Constantinople: 'constantinople',
  Petersburg: 'petersburg',
  Istanbul: 'istanbul',
  'Muir Glacier': 'muir-glacier',
  Berlin: 'berlin',
  'Arrow Glacier': 'arrow-glacier',
  London: 'london',
  'Gray Glacier': 'gray-glacier',
  'Phase 0 (Genesis)': 'paris',
  Altair: 'paris',
  Bellatrix: 'paris',
  Paris: 'paris',
  Shanghai: 'shanghai',
  Capella: 'shanghai',
  Cancun: 'cancun',
  Deneb: 'cancun',
  Prague: 'pectra',
  Electra: 'pectra',
  Osaka: 'fusaka',
  Fulu: 'fusaka',
  BPO1: 'bpo-1',
  BPO2: 'bpo-2',
  BPO3: 'bpo-3',
};

const AUTHOR_CANONICAL_OVERRIDES: Record<string, string> = {
  vitalikbuterin: 'vbuterin',
  vitalikethereumorg: 'vbuterin',
  vitalik: 'vbuterin',
  vbuterin: 'vbuterin',
  timbeiko: 'timbeiko',
  tkstanczak: 'tkstanczak',
};

function compactAuthorKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function toCanonicalAuthorKey(value: string): string {
  const compact = compactAuthorKey(value);
  return AUTHOR_CANONICAL_OVERRIDES[compact] ?? compact;
}

function extractAuthorParts(author: string): {
  handles: string[];
  fallbackKeys: string[];
  namesByHandle: Record<string, string>;
  displayCandidates: string[];
} {
  const pieces = author
    .split(/[,;/]|(?:\s+and\s+)|(?:\s*&\s*)/i)
    .map((part) => part.trim())
    .filter(Boolean);

  const handles = new Set<string>();
  const fallbackKeys = new Set<string>();
  const namesByHandle: Record<string, string> = {};
  const displayCandidates = new Set<string>();

  const addHandle = (rawHandle: string, displayName?: string) => {
    const canonical = toCanonicalAuthorKey(rawHandle.replace(/^@+/, ''));
    if (!canonical) return;
    handles.add(canonical);
    if (displayName) {
      const clean = displayName.trim().replace(/\s+/g, ' ');
      if (clean) {
        namesByHandle[canonical] = clean;
        displayCandidates.add(clean);
      }
    }
  };

  const addFallback = (raw: string) => {
    const clean = raw.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (lower === 'et al.' || lower === 'et al') return;
    displayCandidates.add(clean);
    const canonical = toCanonicalAuthorKey(clean);
    if (canonical) fallbackKeys.add(canonical);
  };

  pieces.forEach((piece) => {
    const parenHandle = piece.match(/^(.+?)\s*\(@([a-z0-9-]+)\)$/i);
    if (parenHandle) {
      addHandle(parenHandle[2], parenHandle[1]);
      addFallback(parenHandle[1]);
      return;
    }

    const angle = piece.match(/^(.+?)\s*<([^>]+)>$/);
    if (angle) {
      const name = angle[1]?.trim();
      const email = angle[2]?.trim();
      if (name) addFallback(name);
      if (email) {
        const local = email.split('@')[0]?.trim();
        if (local) {
          addHandle(local, name || local);
          fallbackKeys.add(toCanonicalAuthorKey(local));
        }
      }
      return;
    }

    const soloHandle = piece.match(/^@([a-z0-9-]+)$/i);
    if (soloHandle) {
      addHandle(soloHandle[1]);
      return;
    }

    const ghUrl = piece.match(/github\.com\/([a-z0-9-]+)/i);
    if (ghUrl) {
      addHandle(ghUrl[1]);
      return;
    }

    addFallback(piece);
  });

  return {
    handles: Array.from(handles),
    fallbackKeys: Array.from(fallbackKeys),
    namesByHandle,
    displayCandidates: Array.from(displayCandidates),
  };
}

function getCanonicalUpgradeName(upgrade: string, date: string): string {
  const mergeTimestamp = new Date('2022-09-15').getTime();
  const upgradeTimestamp = new Date(date).getTime();
  if (upgradeTimestamp > mergeTimestamp && pairedUpgradeNames[date]) {
    return pairedUpgradeNames[date];
  }
  return upgrade;
}

async function computeIndependentIncludedAuthorRows() {
  const eipToUpgrades = new Map<number, Set<string>>();

  rawData.forEach((item) => {
    item.eips.forEach((value) => {
      if (!value.startsWith('EIP-')) return;
      const normalizedNumber = value.replace('EIP-', '').replace('-removed', '');
      const eipNumber = Number(normalizedNumber);
      if (!Number.isFinite(eipNumber)) return;

      const upgradeName = getCanonicalUpgradeName(item.upgrade, item.date);
      if (!eipToUpgrades.has(eipNumber)) {
        eipToUpgrades.set(eipNumber, new Set<string>());
      }
      eipToUpgrades.get(eipNumber)?.add(upgradeName);
    });
  });

  const eipNumbers = Array.from(eipToUpgrades.keys());
  if (eipNumbers.length === 0) return [];

  const eips = await prisma.eips.findMany({
    where: { eip_number: { in: eipNumbers } },
    select: {
      eip_number: true,
      title: true,
      author: true,
    },
  });

  const authorMap = new Map<string, {
    eipNumbers: Set<number>;
    upgrades: Set<string>;
    displayNames: Map<string, number>;
    handles: Map<string, number>;
  }>();
  const eipTitleMap = new Map<number, string>();
  const emptyParsedParts: ReturnType<typeof extractAuthorParts> = {
    handles: [],
    fallbackKeys: [],
    namesByHandle: {},
    displayCandidates: [],
  };

  const parsedByEip = eips.map((eip) => ({
    eip,
    parsed: eip.author ? extractAuthorParts(eip.author) : emptyParsedParts,
  }));

  const aliasToHandle = new Map<string, string>();
  parsedByEip.forEach(({ parsed }) => {
    if (parsed.handles.length !== 1) return;
    const handle = parsed.handles[0];
    parsed.fallbackKeys.forEach((key) => {
      if (!aliasToHandle.has(key)) {
        aliasToHandle.set(key, handle);
      }
    });
  });

  parsedByEip.forEach(({ eip, parsed }) => {
    if (!eip.author) return;
    const authorKeys = parsed.handles.length > 0
      ? parsed.handles
      : parsed.fallbackKeys.map((key) => aliasToHandle.get(key) ?? key);
    const uniqueAuthorKeys = Array.from(new Set(authorKeys.filter(Boolean)));
    if (uniqueAuthorKeys.length === 0) return;

    const upgrades = eipToUpgrades.get(eip.eip_number) ?? new Set<string>();
    eipTitleMap.set(eip.eip_number, eip.title ?? '');

    uniqueAuthorKeys.forEach((authorKey) => {
      if (!authorMap.has(authorKey)) {
        authorMap.set(authorKey, {
          eipNumbers: new Set<number>(),
          upgrades: new Set<string>(),
          displayNames: new Map<string, number>(),
          handles: new Map<string, number>(),
        });
      }
      const record = authorMap.get(authorKey);
      if (!record) return;

      record.eipNumbers.add(eip.eip_number);
      upgrades.forEach((upgrade) => record.upgrades.add(upgrade));

      if (parsed.handles.includes(authorKey)) {
        record.handles.set(authorKey, (record.handles.get(authorKey) ?? 0) + 1);
      }
      const displayForHandle = parsed.namesByHandle[authorKey];
      if (displayForHandle) {
        record.displayNames.set(displayForHandle, (record.displayNames.get(displayForHandle) ?? 0) + 1);
      }
    });
  });

  return Array.from(authorMap.entries())
    .map(([authorKey, value]) => {
      const sortedEips = Array.from(value.eipNumbers).sort((a, b) => a - b);
      const sampleEip = sortedEips[0] ?? null;

      return {
        authorKey,
        displayName:
          Array.from(value.displayNames.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ??
          authorKey.replace(/[-_]/g, ' '),
        githubHandle:
          Array.from(value.handles.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ??
          null,
        totalEips: sortedEips.length,
        eipNumbers: sortedEips,
        sampleEip,
        sampleTitle: sampleEip ? (eipTitleMap.get(sampleEip) ?? '') : '',
        upgrades: Array.from(value.upgrades).sort((a, b) => a.localeCompare(b)),
      };
    })
    .sort((a, b) => (b.totalEips - a.totalEips) || a.authorKey.localeCompare(b.authorKey));
}

export const upgradesProcedures = {
  // List all upgrades with statistics
  listUpgrades: scopedProcedure
    .input(z.object({}))
    .handler(async ({ context }) => {

      const upgrades = await prisma.upgrades.findMany({
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          slug: true,
          name: true,
          meta_eip: true,
          created_at: true,
        },
      });

      if (upgrades.length === 0) return [];

      const upgradeIds = upgrades.map(u => u.id);

      // Batch: total EIPs per upgrade + core EIPs per upgrade in 2 queries (not N)
      const [totalCounts, coreCounts] = await Promise.all([
        prisma.$queryRaw<Array<{ upgrade_id: number; count: bigint }>>`
          SELECT upgrade_id, COUNT(*)::bigint AS count
          FROM upgrade_composition_current
          WHERE upgrade_id = ANY(${upgradeIds})
          GROUP BY upgrade_id
        `,
        prisma.$queryRaw<Array<{ upgrade_id: number; count: bigint }>>`
          SELECT ucc.upgrade_id, COUNT(DISTINCT ucc.eip_number)::bigint AS count
          FROM upgrade_composition_current ucc
          JOIN eips e ON e.eip_number = ucc.eip_number
          JOIN eip_snapshots s ON s.eip_id = e.id
          WHERE ucc.upgrade_id = ANY(${upgradeIds}) AND s.category = 'Core'
          GROUP BY ucc.upgrade_id
        `,
      ]);

      const totalMap = new Map(totalCounts.map(r => [r.upgrade_id, Number(r.count)]));
      const coreMap = new Map(coreCounts.map(r => [r.upgrade_id, Number(r.count)]));

      const dbResult = upgrades.map(u => ({
        id: u.id,
        slug: u.slug,
        name: u.name || '',
        meta_eip: u.meta_eip,
        created_at: u.created_at?.toISOString() || null,
        stats: {
          totalEIPs: totalMap.get(u.id) || 0,
          executionLayer: u.meta_eip ? 1 : 0,
          consensusLayer: u.meta_eip ? 0 : 1,
          coreEIPs: coreMap.get(u.id) || 0,
        },
      }));

      const dbSlugs = new Set(upgrades.map((u) => u.slug));
      const staticItems = Object.values(upgradeRegistry)
        .filter((entry) => !dbSlugs.has(entry.slug))
        .map((entry) => {
          const metaEipStr = upgradeMetaEIPs[entry.name];
          const meta_eip = metaEipStr ? Number.parseInt(metaEipStr.replace('EIP-', ''), 10) : null;
          return {
            id: 0,
            slug: entry.slug,
            name: entry.name,
            meta_eip: Number.isNaN(meta_eip) ? null : meta_eip,
            created_at: null,
            stats: {
              totalEIPs: 1,
              executionLayer: 1,
              consensusLayer: 0,
              coreEIPs: 1,
            },
          };
        });

      return [...dbResult, ...staticItems];
    }),

  // Get aggregate statistics across all upgrades
  getUpgradeStats: scopedProcedure
    .input(z.object({}))
    .handler(async ({ context }) => {
      const [totalUpgrades, totalEIPs, executionUpgrades, consensusUpgrades, totalCoreEIPs, independentAuthorRows] = await Promise.all([
        prisma.upgrades.count(),
        prisma.$queryRawUnsafe<Array<{ count: bigint }>>(`
          SELECT COUNT(DISTINCT eip_number)::bigint as count
          FROM upgrade_composition_current
        `).then(r => Number(r[0]?.count || 0)),
        prisma.upgrades.count({
          where: { meta_eip: { not: null } },
        }),
        prisma.upgrades.count({
          where: { meta_eip: null },
        }),
        prisma.$queryRawUnsafe<Array<{ count: bigint }>>(`
          SELECT COUNT(DISTINCT ucc.eip_number)::bigint as count
          FROM upgrade_composition_current ucc
          JOIN eips e ON e.eip_number = ucc.eip_number
          JOIN eip_snapshots s ON s.eip_id = e.id
          WHERE s.category = 'Core'
        `).then(r => Number(r[0]?.count || 0)),
        computeIndependentIncludedAuthorRows(),
      ]);

      return {
        totalUpgrades,
        totalEIPs,
        executionLayer: executionUpgrades,
        consensusLayer: consensusUpgrades,
        totalCoreEIPs,
        independentIncludedAuthors: independentAuthorRows.length,
      };
    }),

  getIndependentIncludedAuthors: scopedProcedure
    .input(z.object({}))
    .handler(async () => {
      return computeIndependentIncludedAuthorRows();
    }),

  // Get upgrade by slug
  getUpgrade: scopedProcedure
    .input(z.object({
      slug: z.string(),
    }))
    .handler(async ({ context, input }) => {
      let upgrade = null;
      try {
        upgrade = await prisma.upgrades.findUnique({
          where: { slug: input.slug },
        });
      } catch {
        // Fall back to registry if database is unreachable
      }

      if (!upgrade) {
        const reg = getUpgradeRegistryEntry(input.slug);
        const match = rawData.find(
          (r) =>
            r.upgrade.toLowerCase().replace(/[^a-z0-9]/g, '-') === input.slug.toLowerCase() ||
            (reg && r.upgrade === reg.name)
        );
        if (reg || match) {
          const name = reg?.name ?? match?.upgrade ?? input.slug;
          const metaEipStr = upgradeMetaEIPs[name];
          const meta_eip = metaEipStr ? Number.parseInt(metaEipStr.replace('EIP-', ''), 10) : null;
          return {
            id: 0,
            slug: input.slug,
            name,
            meta_eip: reg?.mascot?.eip ?? (Number.isNaN(meta_eip) ? null : meta_eip),
            created_at: null,
          };
        }
        throw new ORPCError('NOT_FOUND', { 
          message: `Upgrade ${input.slug} not found` 
        });
      }

      return {
        id: upgrade.id,
        slug: upgrade.slug,
        name: upgrade.name || '',
        meta_eip: upgrade.meta_eip,
        created_at: upgrade.created_at?.toISOString() || null,
      };
    }),

  // Get current EIP composition for an upgrade
  getUpgradeCompositionCurrent: scopedProcedure
    .input(z.object({
      slug: z.string(),
    }))
    .handler(async ({ context, input }) => {const upgrade = await prisma.upgrades.findUnique({
        where: { slug: input.slug },
      });

      if (!upgrade) {
        throw new ORPCError('NOT_FOUND', { 
          message: `Upgrade ${input.slug} not found` 
        });
      }

      // Get current composition
      const composition = await prisma.upgrade_composition_current.findMany({
        where: { upgrade_id: upgrade.id },
        orderBy: [
          { bucket: 'asc' },
          { eip_number: 'asc' },
        ],
      });

      // Get EIP details + curated layman content for each composition entry
      const eipNumbers = composition.map(c => c.eip_number);
      const [eips, curations] = await Promise.all([
        prisma.eips.findMany({
          where: { eip_number: { in: eipNumbers } },
          include: {
            eip_snapshots: {
              select: {
                status: true,
                category: true,
                type: true,
                updated_at: true,
              },
            },
          },
        }),
        prisma.eip_curations.findMany({
          where: { eip_number: { in: eipNumbers } },
        }),
      ]);

      const curationMap = new Map(curations.map(c => [c.eip_number, c]));

      // Combine data
      return composition.map(comp => {
        const eip = eips.find(e => e.eip_number === comp.eip_number);
        const curation = curationMap.get(comp.eip_number);
        return {
          eip_number: comp.eip_number,
          bucket: normalizeUpgradeBucket(comp.bucket),
          title: eip?.title || '',
          status: eip?.eip_snapshots?.status || null,
          category: eip?.eip_snapshots?.category || eip?.eip_snapshots?.type || null,
          type: eip?.eip_snapshots?.type || null,
          author: eip?.author || null,
          created_at: eip?.created_at?.toISOString() || null,
          updated_at: comp.updated_at?.toISOString() || null,
          curation: curation
            ? {
                layman_title: curation.layman_title,
                layman_summary: curation.layman_summary,
                benefits: Array.isArray(curation.benefits) ? (curation.benefits as string[]) : [],
                tradeoffs: Array.isArray(curation.tradeoffs) ? (curation.tradeoffs as string[]) : [],
                stakeholder_impacts:
                  curation.stakeholder_impacts && typeof curation.stakeholder_impacts === 'object'
                    ? (curation.stakeholder_impacts as Record<string, { description?: string }>)
                    : null,
                north_star:
                  curation.north_star && typeof curation.north_star === 'object'
                    ? (curation.north_star as Record<string, { description?: string }>)
                    : null,
                headliner_of: curation.headliner_of,
                headliner_note: curation.headliner_note,
                layer: curation.layer === 'EL' || curation.layer === 'CL' ? curation.layer : null,
              }
            : null,
        };
      });
    }),

  // Latest composition events across ALL upgrades (overview feed + freshness)
  getRecentCompositionActivity: scopedProcedure
    .input(z.object({
      limit: z.number().int().min(1).max(100).optional().default(15),
    }))
    .handler(async ({ input }) => {
      const events = await prisma.upgrade_composition_events.findMany({
        orderBy: { commit_date: 'desc' },
        take: input.limit,
        select: {
          commit_date: true,
          eip_number: true,
          event_type: true,
          bucket: true,
          upgrades: { select: { slug: true, name: true } },
        },
      });

      const eipNumbers = Array.from(
        new Set(events.map(e => e.eip_number).filter((n): n is number => n != null))
      );
      const eips = eipNumbers.length > 0
        ? await prisma.eips.findMany({
            where: { eip_number: { in: eipNumbers } },
            select: {
              eip_number: true,
              title: true,
              eip_snapshots: { select: { status: true } },
            },
          })
        : [];
      const titleMap = new Map(eips.map(e => [e.eip_number, e.title]));
      const statusMap = new Map(eips.map(e => [e.eip_number, e.eip_snapshots?.status ?? null]));

      return events.map(event => ({
        commit_date: event.commit_date?.toISOString() || null,
        eip_number: event.eip_number,
        title: event.eip_number ? (titleMap.get(event.eip_number) ?? null) : null,
        status: event.eip_number ? (statusMap.get(event.eip_number) ?? null) : null,
        event_type: event.event_type || null,
        bucket: normalizeUpgradeBucket(event.bucket),
        upgrade_slug: event.upgrades?.slug ?? null,
        upgrade_name: event.upgrades?.name ?? null,
      }));
    }),

  // Get upgrade composition events (activity feed)
  getUpgradeCompositionEvents: scopedProcedure
    .input(z.object({
      slug: z.string(),
      limit: z.number().optional().default(50),
    }))
    .handler(async ({ context, input }) => {const upgrade = await prisma.upgrades.findUnique({
        where: { slug: input.slug },
      });

      if (!upgrade) {
        throw new ORPCError('NOT_FOUND', { 
          message: `Upgrade ${input.slug} not found` 
        });
      }

      // Get events
      const events = await prisma.upgrade_composition_events.findMany({
        where: { upgrade_id: upgrade.id },
        orderBy: { commit_date: 'desc' },
        take: input.limit,
        select: {
          commit_date: true,
          eip_number: true,
          event_type: true,
          bucket: true,
          commit_sha: true,
        },
      });

      return events.map(event => ({
        commit_date: event.commit_date?.toISOString() || null,
        eip_number: event.eip_number,
        event_type: event.event_type || null,
        bucket: event.bucket || null,
        commit_sha: event.commit_sha || null,
      }));
    }),

  // Get timeline data for upgrade (grouped by date with bucket statuses)
  getUpgradeTimeline: scopedProcedure
    .input(z.object({
      slug: z.string(),
    }))
    .handler(async ({ context, input }) => {const upgrade = await prisma.upgrades.findUnique({
        where: { slug: input.slug },
      });

      if (!upgrade) {
        throw new ORPCError('NOT_FOUND', {
          message: `Upgrade ${input.slug} not found`,
        });
      }

      // Get all events for this upgrade, ordered by date
      const events = await prisma.upgrade_composition_events.findMany({
        where: { upgrade_id: upgrade.id },
        orderBy: { commit_date: 'asc' },
        select: {
          commit_date: true,
          eip_number: true,
          bucket: true,
          event_type: true,
        },
      });

      // Get current composition to use as final state
      const currentComposition = await prisma.upgrade_composition_current.findMany({
        where: { upgrade_id: upgrade.id },
        select: { eip_number: true, bucket: true },
      });

      // Build timeline by processing events chronologically
      // Track state changes per date
      const dateChanges = new Map<string, Array<{ eipNumber: number; bucket: string | null; type: string }>>();
      const allDates = new Set<string>();

      // Process events to track changes per date
      events.forEach((event) => {
        if (!event.commit_date || !event.eip_number) return;

        const dateStr = new Date(event.commit_date).toISOString().split('T')[0];
        allDates.add(dateStr);

        if (!dateChanges.has(dateStr)) {
          dateChanges.set(dateStr, []);
        }

        dateChanges.get(dateStr)!.push({
          eipNumber: event.eip_number,
          bucket: normalizeUpgradeBucket(event.bucket),
          type: event.event_type || 'added',
        });
      });

      const fallbackFinalDate =
        upgrade.created_at?.toISOString().split('T')[0] ??
        new Date().toISOString().split('T')[0];
      const finalSnapshotDate = events.length > 0
        ? new Date(events[events.length - 1]!.commit_date!).toISOString().split('T')[0]
        : fallbackFinalDate;

      if (currentComposition.length > 0 || allDates.size === 0) {
        allDates.add(finalSnapshotDate);
      }

      // Build cumulative state (each date includes all EIPs up to that point)
      const sortedDates = Array.from(allDates).sort();
      const result: Array<{
        date: string;
        included: string[];
        scheduled: string[];
        declined: string[];
        considered: string[];
        proposed: string[];
      }> = [];

      const cumulativeState = new Map<number, string>();

      sortedDates.forEach((date) => {
        // Apply changes for this date
        const changes = dateChanges.get(date) || [];

        changes.forEach((change) => {
          if (change.type === 'added' || change.type === 'moved') {
            if (change.bucket) {
              cumulativeState.set(change.eipNumber, change.bucket);
            }
          } else if (change.type === 'removed') {
            cumulativeState.delete(change.eipNumber);
          }
        });

        // Anchor the latest composition snapshot to the last real timeline date.
        if (date === finalSnapshotDate) {
          cumulativeState.clear();
          currentComposition.forEach((comp) => {
            const normalizedBucket = normalizeUpgradeBucket(comp.bucket);
            if (normalizedBucket) {
              cumulativeState.set(comp.eip_number, normalizedBucket);
            }
          });
        }

        // Group EIPs by bucket
        const dayData = {
          date,
          included: [] as number[],
          scheduled: [] as number[],
          considered: [] as number[],
          declined: [] as number[],
          proposed: [] as number[],
        };

        cumulativeState.forEach((bucket, eipNumber) => {
          if (bucket === 'included') {
            dayData.included.push(eipNumber);
          } else if (bucket === 'scheduled') {
            dayData.scheduled.push(eipNumber);
          } else if (bucket === 'considered') {
            dayData.considered.push(eipNumber);
          } else if (bucket === 'declined') {
            dayData.declined.push(eipNumber);
          } else if (bucket === 'proposed') {
            dayData.proposed.push(eipNumber);
          }
        });

        result.push({
          date,
          included: dayData.included.map(String),
          scheduled: dayData.scheduled.map(String),
          considered: dayData.considered.map(String),
          declined: dayData.declined.map(String),
          proposed: dayData.proposed.map(String),
        });
      });

      return result;
    }),

  listUpgradeEips: scopedProcedure
    .input(z.object({
      slug: z.string().nullish(),
    }))
    .handler(async ({ input }) => {
      // Every EIP × upgrade pairing comes from two places:
      //  1. Live composition (upgrade_composition_current) — the scheduler only
      //     tracks in-progress upgrades, so this is Glamsterdam/Hegotá/etc.
      //  2. Static historical record (src/data/network-upgrades.ts rawData) —
      //     everything that already shipped (Frontier → Pectra/Fusaka), all
      //     "included". Without this the directory only shows ~86 recent EIPs.
      const upgrades = await prisma.upgrades.findMany({
        select: { id: true, name: true, slug: true },
      });
      const upgradeById = new Map(upgrades.map((u) => [u.id, u]));
      const upgradeBySlug = new Map(upgrades.map((u) => [u.slug, u]));

      // sourceLayer comes from the fork entry itself (execution vs consensus fork). The slug map
      // collapses CL forks into their paired EL slug (Deneb→cancun, Electra→pectra, Fulu→fusaka),
      // so the slug alone can NOT tell you the layer — this preserves it.
      type Pairing = { eip_number: number; slug: string; bucket: string; sourceLayer?: 'EL' | 'CL' };
      const pairings: Pairing[] = [];
      const seen = new Set<string>(); // `${eip}:${slug}` dedupe

      // 1. Live composition
      const composition = await prisma.upgrade_composition_current.findMany();
      for (const c of composition) {
        const upgrade = upgradeById.get(c.upgrade_id);
        if (!upgrade) continue;
        const key = `${c.eip_number}:${upgrade.slug}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pairings.push({ eip_number: c.eip_number, slug: upgrade.slug, bucket: c.bucket ?? 'proposed' });
      }

      // 2. Static historical (shipped ⇒ included)
      for (const item of rawData) {
        const slug = HISTORICAL_UPGRADE_SLUG[item.upgrade];
        if (!slug) continue;
        for (const raw of item.eips) {
          const match = raw.match(/^EIP-(\d+)/);
          if (!match) continue; // skip NO-EIP / CONSENSUS
          const eip_number = Number(match[1]);
          const key = `${eip_number}:${slug}`;
          if (seen.has(key)) continue;
          seen.add(key);
          pairings.push({
            eip_number,
            slug,
            bucket: 'included',
            sourceLayer: item.layer === 'consensus' ? 'CL' : 'EL',
          });
        }
      }

      // 3. Upgrade timelines (including Networking, Informational, BPO, & Meta EIPs)
      for (const upgrade of upgrades) {
        const timeline = getUpgradeTimelineData(upgrade.slug);
        if (!timeline || timeline.length === 0) continue;
        const latest = timeline[timeline.length - 1];
        const allTimelineEntries = [
          ...latest.included.map((e) => ({ raw: e, bucket: 'included' })),
          ...latest.scheduled.map((e) => ({ raw: e, bucket: 'scheduled' })),
          ...latest.considered.map((e) => ({ raw: e, bucket: 'considered' })),
        ];
        for (const item of allTimelineEntries) {
          const match = item.raw.match(/^EIP-(\d+)/);
          if (!match) continue;
          const eip_number = Number(match[1]);
          const key = `${eip_number}:${upgrade.slug}`;
          if (seen.has(key)) continue;
          seen.add(key);
          pairings.push({
            eip_number,
            slug: upgrade.slug,
            bucket: item.bucket,
          });
        }
      }

      // 4. Meta EIPs (Hardfork tracking EIPs)
      for (const [name, metaEipStr] of Object.entries(upgradeMetaEIPs)) {
        const match = metaEipStr.match(/^EIP-(\d+)/);
        if (!match) continue;
        const eip_number = Number(match[1]);
        const reg = Object.values(upgradeRegistry).find((r) => r.name === name || r.slug === name);
        const slug = HISTORICAL_UPGRADE_SLUG[name] ?? reg?.slug ?? name.toLowerCase();
        const key = `${eip_number}:${slug}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pairings.push({
          eip_number,
          slug,
          bucket: 'included',
          sourceLayer: 'EL',
        });
      }

      const filtered = input.slug ? pairings.filter((p) => p.slug === input.slug) : pairings;
      if (filtered.length === 0) return [];

      const eipNumbers = Array.from(new Set(filtered.map((p) => p.eip_number)));
      const [eips, curations] = await Promise.all([
        prisma.eips.findMany({
          where: { eip_number: { in: eipNumbers } },
          include: { eip_snapshots: true },
        }),
        prisma.eip_curations.findMany({
          where: { eip_number: { in: eipNumbers } },
          select: { eip_number: true, layer: true, headliner_of: true },
        }),
      ]);
      const eipMap = new Map(eips.map((e) => [e.eip_number, e]));
      const curationMap = new Map(curations.map((c) => [c.eip_number, c]));

const BOTH_EIP_NUMBERS = new Set([
  3675, 4399, 4788, 4844, 6110, 7002, 7251, 7549, 7569, 7594, 7600, 7607, 7685, 7702, 7732, 7773, 7805, 7840, 7928, 8133
]);

const CL_EIP_NUMBERS = new Set([
  2537, 8045, 8061
]);

function resolveEipLayer(
  eipNumber: number,
  curatedLayer?: string | null,
  title?: string | null,
  category?: string | null,
  type?: string | null,
  sourceLayer?: 'EL' | 'CL' | null
): 'EL' | 'CL' | 'Both' {
  if (curatedLayer === 'Both' || curatedLayer === 'EL,CL' || curatedLayer === 'EL+CL' || curatedLayer === 'EL/CL') {
    return 'Both';
  }
  if (BOTH_EIP_NUMBERS.has(eipNumber)) {
    return 'Both';
  }
  if (curatedLayer === 'CL' || CL_EIP_NUMBERS.has(eipNumber) || sourceLayer === 'CL') {
    return 'CL';
  }
  if (curatedLayer === 'EL') {
    return 'EL';
  }

  const titleStr = (title || eipTitles[String(eipNumber)]?.title || '').toLowerCase();
  if (
    titleStr.includes('beacon chain') ||
    titleStr.includes('consensus layer') ||
    titleStr.includes('slashed validator') ||
    titleStr.includes('attestation')
  ) {
    if (titleStr.includes('execution') || titleStr.includes('evm')) return 'Both';
    return 'CL';
  }

  return 'EL';
}

      return filtered.map((p) => {
        const eip = eipMap.get(p.eip_number);
        const curation = curationMap.get(p.eip_number);
        const snapshot = eip?.eip_snapshots;
        const upgrade = upgradeBySlug.get(p.slug);
        // Historical EIPs are final; live ones keep their real snapshot status.
        const status = snapshot?.status ?? (p.bucket === 'included' ? 'Final' : 'Draft');
        const isMeta = eipTitles[String(p.eip_number)]?.category === 'Meta' || snapshot?.type?.toLowerCase() === 'meta' || snapshot?.category?.toLowerCase() === 'meta';
        const category = isMeta ? 'Meta' : (snapshot?.category ?? eipTitles[String(p.eip_number)]?.category ?? 'Core');
        const type = isMeta ? 'Meta' : (snapshot?.type ?? 'Standards Track');

        return {
          eip_number: p.eip_number,
          title: eip?.title ?? eipTitles[String(p.eip_number)]?.title ?? `EIP-${p.eip_number}`,
          bucket: p.bucket,
          status,
          type,
          category,
          layer: resolveEipLayer(
            p.eip_number,
            curation?.layer,
            eip?.title,
            snapshot?.category,
            snapshot?.type,
            p.sourceLayer
          ),
          is_headliner: curation?.headliner_of === p.slug,
          upgrade_name: upgrade?.name ?? upgradeRegistry[p.slug]?.name ?? p.slug,
          upgrade_slug: p.slug,
        };
      });
    }),
}
