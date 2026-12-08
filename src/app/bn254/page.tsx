import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/seo';
import { getBn254TrackerData } from '@/lib/bn254';
import { Bn254TrackerClient } from './_client';

export const revalidate = 300;

export const metadata: Metadata = buildMetadata({
  title: 'BN254 Exposure & Precompile Readiness',
  description:
    'Track live TVL across BN254-dependent systems, affected alt_bn128 precompiles (EIP-196/197/1108), and the BLS12-381 (EIP-2537) migration path.',
  path: '/bn254',
  keywords: ['BN254', 'alt_bn128', 'EIP-196', 'EIP-197', 'EIP-1108', 'EIP-2537', 'BLS12-381'],
});

export default async function Bn254Page() {
  const data = await getBn254TrackerData();
  return <Bn254TrackerClient data={data} />;
}
