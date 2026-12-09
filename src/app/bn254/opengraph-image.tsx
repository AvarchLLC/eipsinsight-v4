import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'BN254 Exposure & Live Flow Tracker | EIPsInsight';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'BN254 LIVE TRACKER',
      meta: 'Mainnet + TVL',
      section: 'CRYPTOGRAPHIC READINESS',
      title: 'BN254 Exposure & Live Flow Tracker',
      rows: [
        'Live mainnet deposits, withdrawals & TVL across RAILGUN, Privacy Pools, and Tornado Cash.',
        '30D verifier activity & standards map: alt_bn128 (EIP-196/197/1108) -> BLS12-381 (EIP-2537).',
      ],
      chips: ['RAILGUN', 'Privacy Pools', 'EIP-196/197', 'EIP-2537'],
    }),
    size,
  );
}
