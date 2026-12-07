import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'EIPsInsight — Ethereum Standards & Governance Ledger';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'EIPSINSIGHT',
      meta: 'eipsinsight.com',
      section: 'ETHEREUM STANDARDS LEDGER',
      title: 'Ethereum Standards, Upgrades & Governance',
      rows: [
        'Track EIPs, ERCs, and RIPs across Draft, Review, Last Call, and Final.',
        'Follow network upgrades, protocol calls, editor queues, and on-chain adoption.',
      ],
      chips: ['EIPs', 'ERCs', 'RIPs', 'Upgrades'],
    }),
    size
  );
}
