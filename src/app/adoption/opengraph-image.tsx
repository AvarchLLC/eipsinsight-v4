import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'Standards Adoption | EIPsInsight';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'ADOPTION',
      meta: 'eipsinsight.com/adoption',
      section: 'ON-CHAIN METRICS',
      title: 'Ethereum Standards On-Chain Adoption',
      rows: [
        'Track real-world usage, ERC-20 value moved, and contract adoption across standards.',
      ],
      chips: ['ERC', 'Mainnet', 'Value Moved', 'Usage'],
    }),
    size
  );
}
