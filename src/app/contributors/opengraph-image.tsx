import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'Contributors | EIPsInsight';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'CONTRIBUTORS',
      meta: 'eipsinsight.com/contributors',
      section: 'GOVERNANCE DIRECTORY',
      title: 'EIP Editors, Reviewers & Authors',
      rows: [
        'PR review velocity, merge activity, and contributor profiles across Ethereum repos.',
      ],
      chips: ['Editors', 'Reviewers', 'Authors', 'Activity'],
    }),
    size
  );
}
