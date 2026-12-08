import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'BN254 Exposure & Precompile Readiness | EIPsInsight';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'BN254 ADVISORY',
      meta: 'Dec 6, 2026',
      section: 'CRYPTOGRAPHIC READINESS',
      title: 'BN254 Exposure & Precompile Tracker',
      rows: [
        'Live DeFiLlama TVL across BN254-dependent privacy systems and rollups.',
        'Standards mapping: alt_bn128 (EIP-196/197/1108) -> BLS12-381 (EIP-2537).',
      ],
      chips: ['EIP-196', 'EIP-197', 'EIP-1108', 'EIP-2537'],
    }),
    size
  );
}
