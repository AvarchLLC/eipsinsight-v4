import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'EIP-7702, past the headlines | EIPsInsight Research';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'EIP-7702',
      meta: '9.3M mainnet txns',
      section: 'ON-CHAIN FORENSICS',
      title: 'EIP-7702, past the headlines',
      rows: [
        'Nov 2026 eased ~5% to 795.7k txns; 1.36% of mainnet txs still use 7702.',
        '97% of sampled mainnet delegations point to real smart-account contracts.',
      ],
      chips: ['Final', 'Core', 'Pectra', 'ACDE #250'],
    }),
    size
  );
}
