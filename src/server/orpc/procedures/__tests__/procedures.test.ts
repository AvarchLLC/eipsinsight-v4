import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { call, ORPCError } from '@orpc/server';

const mockQueryRawUnsafe = vi.fn();
const mockRepoFindUnique = vi.fn();
const mockEipFindUnique = vi.fn();
const mockApiTokenFindUnique = vi.fn();
const mockApiTokenUpdate = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRawUnsafe: (...args: unknown[]) => mockQueryRawUnsafe(...args),
    repositories: {
      findUnique: (...args: unknown[]) => mockRepoFindUnique(...args),
    },
    eips: {
      findUnique: (...args: unknown[]) => mockEipFindUnique(...args),
    },
    apiToken: {
      findUnique: (...args: unknown[]) => mockApiTokenFindUnique(...args),
      update: (...args: unknown[]) => mockApiTokenUpdate(...args),
    },
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: vi.fn().mockResolvedValue(null) } },
}));

vi.mock('next/headers', () => ({
  headers: vi.fn(),
}));

vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidateTag: vi.fn(),
}));

vi.mock('@/server/orpc/middleware/rate-limit', () => ({
  applyRateLimit: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/env', () => ({
  env: {},
}));

import { proposalsProcedures } from '@/server/orpc/procedures/proposals';
import { standardsProcedures } from '@/server/orpc/procedures/standards';
import { analyticsProcedures } from '@/server/orpc/procedures/analytics';

describe('core oRPC procedures (proposals, standards, analytics)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockQueryRawUnsafe.mockReset();
    mockRepoFindUnique.mockReset();
    mockEipFindUnique.mockReset();
    mockApiTokenFindUnique.mockReset();
    mockApiTokenUpdate.mockReset();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('proposalsProcedures.getProposal', () => {
    it('enforces proposals:read scope when x-api-token lacks it', async () => {
      mockApiTokenFindUnique.mockResolvedValueOnce({
        id: 't1',
        scopes: ['blog:read'],
        expiresAt: null,
        user: { id: 'u1', role: 'user' },
      });
      mockApiTokenUpdate.mockResolvedValueOnce({});

      await expect(
        call(
          proposalsProcedures.getProposal,
          { repo: 'eip', number: 1559 },
          { context: { headers: { 'x-api-token': 'token-without-scope' } } }
        )
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('throws NOT_FOUND when repository does not exist', async () => {
      mockRepoFindUnique.mockResolvedValueOnce(null);

      await expect(
        call(
          proposalsProcedures.getProposal,
          { repo: 'eip', number: 1559 },
          { context: { headers: {} } }
        )
      ).rejects.toBeInstanceOf(ORPCError);
    });

    it('returns normalized proposal data from DB + frontmatter', async () => {
      mockRepoFindUnique.mockResolvedValueOnce({ id: 1, name: 'ethereum/EIPs' });
      mockEipFindUnique.mockResolvedValueOnce({
        eip_number: 1559,
        title: 'Fee market change for ETH 1.0 chain',
        author: 'Vitalik Buterin (@vbuterin), Eric Conner (@econoar)',
        created_at: new Date('2019-04-13T00:00:00Z'),
        eip_snapshots: {
          type: 'Standards Track',
          category: 'Core',
          status: 'Final',
          deadline: null,
        },
      });
      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        new Response(
          '---\neip: 1559\ndescription: A transaction pricing mechanism\ndiscussions-to: https://ethereum-magicians.org/t/1559\nrequires: 2718\n---\n# Abstract',
          { status: 200 }
        )
      ) as unknown as typeof fetch;

      const res = await call(
        proposalsProcedures.getProposal,
        { repo: 'eips', number: 1559 },
        { context: { headers: {} } }
      );

      expect(res.repo).toBe('eip');
      expect(res.number).toBe(1559);
      expect(res.status).toBe('Final');
      expect(res.authors).toHaveLength(2);
      expect(res.requires).toEqual([2718]);
    });
  });

  describe('standardsProcedures.getCreationTrends', () => {
    it('queries excluding phantom EIPs and converts bigint counts to numbers', async () => {
      mockQueryRawUnsafe.mockResolvedValueOnce([
        { year: 2024, repo_short: 'eips', count: BigInt(42) },
        { year: 2024, repo_short: 'ercs', count: BigInt(18) },
      ]);

      const res = await call(
        standardsProcedures.getCreationTrends,
        { repo: 'eips' },
        { context: { headers: {} } }
      );

      expect(mockQueryRawUnsafe).toHaveBeenCalledTimes(1);
      const [sql] = mockQueryRawUnsafe.mock.calls[0] as [string];
      expect(sql).toContain('(2512, 3297, 1047)');
      expect(res).toEqual([
        { year: 2024, repo: 'eips', count: 42 },
        { year: 2024, repo: 'ercs', count: 18 },
      ]);
    });
  });

  describe('analyticsProcedures.getActiveProposals', () => {
    it('maps bigint status counts to numbers', async () => {
      mockQueryRawUnsafe.mockResolvedValueOnce([
        {
          draft: BigInt(478),
          review: BigInt(72),
          last_call: BigInt(50),
          total: BigInt(600),
        },
      ]);

      const res = await call(
        analyticsProcedures.getActiveProposals,
        { repo: 'eips' },
        { context: { headers: {} } }
      );

      expect(res).toEqual({
        total: 600,
        draft: 478,
        review: 72,
        lastCall: 50,
      });
    });
  });
});
