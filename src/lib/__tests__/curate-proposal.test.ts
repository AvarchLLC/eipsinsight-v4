import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockFindUnique = vi.fn();
const mockUpsert = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    eip_curations: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      upsert: (...args: unknown[]) => mockUpsert(...args),
    },
  },
}));

import { isMachineAuthored, extractJson } from '@/lib/ai-curation';
import { ensureProposalCuration } from '@/lib/curate-proposal';

describe('ai-curation helpers', () => {
  it('treats null, machine actors, and layer-backfill as machine-authored', () => {
    expect(isMachineAuthored(null)).toBe(true);
    expect(isMachineAuthored('ai:groq')).toBe(true);
    expect(isMachineAuthored('grok-4.7')).toBe(true);
    expect(isMachineAuthored('layer-backfill (unambiguous EL)')).toBe(true);
    expect(isMachineAuthored('dhanush')).toBe(false);
  });

  it('extracts JSON object from wrapped LLM text', () => {
    expect(extractJson('```json\n{"a":1,"b":{"c":2}}\n```')).toBe('{"a":1,"b":{"c":2}}');
    expect(extractJson('no json here')).toBeNull();
  });
});

describe('ensureProposalCuration', () => {
  const originalFetch = globalThis.fetch;
  const originalXaiKey = process.env.XAI_API_KEY;

  beforeEach(() => {
    mockFindUnique.mockReset();
    mockUpsert.mockReset();
    process.env.XAI_API_KEY = 'test-key';
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalXaiKey === undefined) {
      delete process.env.XAI_API_KEY;
    } else {
      process.env.XAI_API_KEY = originalXaiKey;
    }
  });

  it('returns existing row without calling LLM when already complete', async () => {
    const existing = {
      eip_number: 1559,
      layman_summary: 'Base fee burn',
      enterprise_impact: { summary: 'Predictable gas' },
      updated_by: 'ai:groq',
    };
    mockFindUnique.mockResolvedValueOnce(existing);

    const res = await ensureProposalCuration({ number: 1559, repo: 'eip' });
    expect(res).toEqual({ saved: false, tokens: 0, row: existing });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('skips human-edited rows even if enterprise_impact is null', async () => {
    const existing = {
      eip_number: 20,
      layman_summary: 'Human summary',
      enterprise_impact: null,
      updated_by: 'human-editor',
    };
    mockFindUnique.mockResolvedValueOnce(existing);

    const res = await ensureProposalCuration({ number: 20, repo: 'erc' });
    expect(res).toEqual({ saved: false, tokens: 0, row: existing });
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('skips Moved stub in ethereum/EIPs and falls back to ERCs', async () => {
    mockFindUnique.mockResolvedValueOnce(null);
    const fetchMock = vi
      .fn()
      // 1st call: ethereum/EIPs returns status: Moved stub
      .mockResolvedValueOnce(
        new Response('---\neip: 7651\nstatus: Moved\n---\nMoved to ERCs', { status: 200 })
      )
      // 2nd call: ethereum/ERCs returns full spec
      .mockResolvedValueOnce(
        new Response('---\neip: 7651\ntitle: Test ERC\nstatus: Draft\n---\n# Abstract\nHello', {
          status: 200,
        })
      )
      // 3rd call: xAI Responses API
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            usage: { total_tokens: 1234 },
            output: [
              {
                type: 'message',
                content: [
                  {
                    type: 'output_text',
                    text: JSON.stringify({
                      layman_title: 'Test Title',
                      layman_summary: 'Plain summary',
                      benefits: ['b1'],
                      tradeoffs: ['t1'],
                      stakeholder_impacts: { developers: { description: 'Easy' } },
                      faq: [{ q: 'What?', a: 'This.' }],
                      enterprise_impact: { summary: 'Low risk' },
                    }),
                  },
                ],
              },
            ],
          }),
          { status: 200 }
        )
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    mockUpsert.mockResolvedValueOnce({ eip_number: 7651 });

    const res = await ensureProposalCuration({ number: 7651, repo: 'eip', title: 'Test ERC' });
    expect(res.saved).toBe(true);
    expect(res.tokens).toBe(1234);
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('throws QUOTA_EXHAUSTED when xAI returns 402', async () => {
    mockFindUnique.mockResolvedValueOnce(null);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('---\neip: 9999\ntitle: Demo\n---\n# Spec', { status: 200 })
      )
      .mockResolvedValueOnce(new Response('Credit exhausted', { status: 402 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      ensureProposalCuration({ number: 9999, repo: 'eip', title: 'Demo' })
    ).rejects.toThrow(/QUOTA_EXHAUSTED:402/);
  });
});
