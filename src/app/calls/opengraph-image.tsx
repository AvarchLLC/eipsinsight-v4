import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'Protocol Calls | EIPsInsight';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'PROTOCOL CALLS',
      meta: 'eipsinsight.com/calls',
      section: 'ACDE · ACDC · ACDT',
      title: 'AllCoreDevs & Breakout Call Archive',
      rows: [
        'Searchable transcripts, key decisions, targets, and EIP mentions across call series.',
      ],
      chips: ['ACDE', 'ACDC', 'ACDT', 'Breakouts'],
    }),
    size
  );
}
