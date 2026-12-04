import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ORPCError } from '@orpc/server';

const mockFindUnique = vi.fn();
const mockUpdate = vi.fn();
const mockEnforceRateLimit = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    apiToken: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
    },
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

vi.mock('next/headers', () => ({
  headers: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({
  enforceRateLimit: (...args: unknown[]) => mockEnforceRateLimit(...args),
  buildRateLimitHeaders: (result: { limit: number | null; remaining: number | null; resetAt: number | null }) =>
    result.limit === null || result.remaining === null || result.resetAt === null
      ? {}
      : {
          'X-RateLimit-Limit': String(result.limit),
          'X-RateLimit-Remaining': String(result.remaining),
          'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
        },
}));

import {
  checkAPIToken,
  requireAuth,
  requireScope,
  requireScopeIfToken,
  type Ctx,
} from '@/server/orpc/procedures/types';
import { applyRateLimit } from '@/server/orpc/middleware/rate-limit';

describe('oRPC auth & scope helpers', () => {
  beforeEach(() => {
    mockFindUnique.mockReset();
    mockUpdate.mockReset();
    mockEnforceRateLimit.mockReset();
  });

  describe('requireAuth', () => {
    it('throws UNAUTHORIZED when neither user nor apiToken is present', () => {
      const ctx: Ctx = { headers: {} };
      expect(() => requireAuth(ctx)).toThrow(ORPCError);
      try {
        requireAuth(ctx);
      } catch (err) {
        expect((err as ORPCError<string, unknown>).code).toBe('UNAUTHORIZED');
      }
    });

    it('passes when user is present', () => {
      expect(() =>
        requireAuth({ headers: {}, user: { id: 'u1', role: 'user' } })
      ).not.toThrow();
    });

    it('passes when apiToken is present', () => {
      expect(() =>
        requireAuth({ headers: {}, apiToken: { id: 't1', scopes: [] } })
      ).not.toThrow();
    });
  });

  describe('requireScope', () => {
    it('throws UNAUTHORIZED without an apiToken', () => {
      expect(() => requireScope({ headers: {} }, 'account:write')).toThrow(ORPCError);
    });

    it('throws FORBIDDEN when apiToken lacks required scope', () => {
      try {
        requireScope(
          { headers: {}, apiToken: { id: 't1', scopes: ['account:read'] } },
          'account:write'
        );
        expect.fail('Expected FORBIDDEN');
      } catch (err) {
        expect((err as ORPCError<string, unknown>).code).toBe('FORBIDDEN');
      }
    });

    it('passes when apiToken includes required scope', () => {
      expect(() =>
        requireScope(
          { headers: {}, apiToken: { id: 't1', scopes: ['account:write'] } },
          'account:write'
        )
      ).not.toThrow();
    });
  });

  describe('checkAPIToken', () => {
    it('returns null when x-api-token header is absent', async () => {
      await expect(checkAPIToken({})).resolves.toBeNull();
    });

    it('throws UNAUTHORIZED for unknown token', async () => {
      mockFindUnique.mockResolvedValueOnce(null);
      await expect(checkAPIToken({ 'x-api-token': 'invalid' })).rejects.toThrow(ORPCError);
    });

    it('throws UNAUTHORIZED for expired token', async () => {
      mockFindUnique.mockResolvedValueOnce({
        id: 't1',
        scopes: ['account:read'],
        expiresAt: new Date(Date.now() - 60_000),
        user: { id: 'u1', role: 'user' },
      });
      await expect(checkAPIToken({ 'x-api-token': 'expired' })).rejects.toThrow(ORPCError);
    });

    it('returns user + apiToken and updates lastUsed for valid token', async () => {
      mockFindUnique.mockResolvedValueOnce({
        id: 't1',
        scopes: ['account:read', 'account:write'],
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: 'u1', role: 'admin' },
      });
      mockUpdate.mockResolvedValueOnce({});

      const result = await checkAPIToken({ 'x-api-token': 'valid-secret' });
      expect(result).toEqual({
        user: { id: 'u1', role: 'admin' },
        apiToken: { id: 't1', scopes: ['account:read', 'account:write'] },
      });
      expect(mockUpdate).toHaveBeenCalledTimes(1);
    });
  });

  describe('requireScopeIfToken', () => {
    it('no-ops for anonymous or cookie-session callers without apiToken', () => {
      expect(() => requireScopeIfToken({ headers: {} }, 'proposals:read')).not.toThrow();
      expect(() =>
        requireScopeIfToken({ headers: {}, user: { id: 'u1', role: 'user' } }, 'proposals:read')
      ).not.toThrow();
    });

    it('throws FORBIDDEN when apiToken lacks required scope', () => {
      expect(() =>
        requireScopeIfToken(
          { headers: {}, apiToken: { id: 't1', scopes: ['blog:read'] } },
          'proposals:read'
        )
      ).toThrow(ORPCError);
    });
  });

  describe('applyRateLimit', () => {
    it('skips rate limiting for anonymous callers', async () => {
      await expect(applyRateLimit({ headers: {} })).resolves.toEqual({});
      expect(mockEnforceRateLimit).not.toHaveBeenCalled();
    });

    it('returns rate limit headers when allowed', async () => {
      mockEnforceRateLimit.mockResolvedValueOnce({
        allowed: true,
        limit: 100,
        remaining: 99,
        resetAt: 1_700_000_000_000,
      });

      await expect(
        applyRateLimit({ headers: {}, user: { id: 'u1', role: 'user' } })
      ).resolves.toEqual({
        'X-RateLimit-Limit': '100',
        'X-RateLimit-Remaining': '99',
        'X-RateLimit-Reset': '1700000000',
      });
    });

    it('throws TOO_MANY_REQUESTS when limit is exceeded', async () => {
      mockEnforceRateLimit.mockResolvedValueOnce({
        allowed: false,
        limit: 100,
        remaining: 0,
        resetAt: 1_700_000_000_000,
      });

      await expect(
        applyRateLimit({ headers: {}, user: { id: 'u1', role: 'user' }, apiToken: { id: 't1', scopes: [] } })
      ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    });

    it('fails open when Redis/rate-limit check throws', async () => {
      mockEnforceRateLimit.mockRejectedValueOnce(new Error('Redis connection refused'));
      await expect(
        applyRateLimit({ headers: {}, user: { id: 'u1', role: 'user' } })
      ).resolves.toEqual({});
    });
  });
});
