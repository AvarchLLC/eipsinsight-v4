import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'The Journal | EIPsInsight';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'THE JOURNAL',
      meta: 'eipsinsight.com/blogs',
      section: 'EDITORIAL & RESEARCH',
      title: 'Ethereum Standards Weekly, Monthly Digests & Deep Dives',
      rows: [
        'Weekly protocol progress, monthly upgrade digests, and on-chain analysis.',
      ],
      chips: ['Weekly', 'Monthly', 'Research', 'Upgrades'],
    }),
    size
  );
}
