import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'Ethereum Standards Registry | EIPsInsight';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'STANDARDS',
      meta: 'eipsinsight.com/standards',
      section: 'REGISTRY',
      title: 'EIPs, ERCs & RIPs Registry',
      rows: [
        'Filter Ethereum proposals by status, track, category, and repository.',
        'Live status counts, creation trends, and plain-language summaries.',
      ],
      chips: ['Final', 'Last Call', 'Review', 'Draft'],
    }),
    size
  );
}
