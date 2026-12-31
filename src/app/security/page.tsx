import type { Metadata } from 'next';
import { Suspense } from 'react';
import { buildMetadata } from '@/lib/seo';
import { getBn254TrackerData } from '@/lib/bn254';
import { getBn254ExtendedStats, getBn254LiveData } from '@/lib/bn254-live';
import { getSecurityPrecompileTelemetry } from '@/lib/security-live';
import { prisma } from '@/lib/prisma';
import { InlineBrandLoader } from '@/components/inline-brand-loader';
import { SecurityHubClient, type SecurityCurveEip } from './_client';

export const revalidate = 60;

export const metadata: Metadata = buildMetadata({
  title: 'Cryptographic Security & Curve Exposure',
  description:
    'Live cryptographic exposure and classical/post-quantum research tracking across BN254 (EIP-196/197), P-256 (EIP-7951 / RIP-7212), P-521, and BLS12-381 (EIP-2537).',
  path: '/security',
  image: null,
  keywords: [
    'BN254',
    'P-256',
    'EIP-7951',
    'RIP-7212',
    'P-521',
    'BLS12-381',
    'EIP-2537',
    'Project ManhattAIn',
    'Ethereum Security',
  ],
});

const TRACKED_CURVE_EIPS = [196, 197, 1108, 2537, 7951, 8141, 8571];

async function getTrackedCurveEips(): Promise<SecurityCurveEip[]> {
  try {
    const rows = await prisma.$queryRaw<
      Array<{
        eip_number: number;
        title: string | null;
        status: string | null;
        category: string | null;
      }>
    >`
      SELECT
        e.eip_number,
        e.title,
        s.status,
        COALESCE(NULLIF(s.category, ''), NULLIF(s.type, ''), 'Core') AS category
      FROM eips e
      LEFT JOIN eip_snapshots s ON s.eip_id = e.id
      WHERE e.eip_number = ANY(${TRACKED_CURVE_EIPS})
      ORDER BY e.eip_number ASC
    `;
    return rows.map((r) => ({
      eipNumber: r.eip_number,
      title: r.title || `EIP-${r.eip_number}`,
      status: r.status || 'Unknown',
      category: r.category || 'Core',
    }));
  } catch {
    return [];
  }
}

export default async function SecurityPage() {
  const [bn254Data, bn254Live, bn254Extended, curveEips, telemetry] = await Promise.all([
    getBn254TrackerData(),
    getBn254LiveData(),
    getBn254ExtendedStats(),
    getTrackedCurveEips(),
    getSecurityPrecompileTelemetry(),
  ]);

  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <InlineBrandLoader size="md" label="Loading cryptographic security hub..." />
        </div>
      }
    >
      <SecurityHubClient
        bn254Data={bn254Data}
        bn254Live={bn254Live}
        bn254Extended={bn254Extended}
        curveEips={curveEips}
        telemetry={telemetry}
      />
    </Suspense>
  );
}
