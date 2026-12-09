import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/seo';
import { getBn254TrackerData } from '@/lib/bn254';
import { getBn254ExtendedStats, getBn254LiveData } from '@/lib/bn254-live';
import { Bn254TrackerClient } from './_client';

export const revalidate = 60;

export const metadata: Metadata = buildMetadata({
  title: 'BN254 Exposure & Live Flow Tracker',
  description:
    'Live deposits, withdrawals, TVL, and on-chain verifier activity across BN254-dependent systems (EIP-196/197/1108) and the BLS12-381 (EIP-2537) migration.',
  path: '/bn254',
  image: null, // use src/app/bn254/opengraph-image.tsx instead of static fallback
  keywords: ['BN254', 'alt_bn128', 'EIP-196', 'EIP-197', 'EIP-1108', 'EIP-2537', 'BLS12-381'],
});

export default async function Bn254Page() {
  const [data, liveData, extendedStats] = await Promise.all([
    getBn254TrackerData(),
    getBn254LiveData(),
    getBn254ExtendedStats(),
  ]);
  return <Bn254TrackerClient data={data} initialLive={liveData} extendedStats={extendedStats} />;
}
