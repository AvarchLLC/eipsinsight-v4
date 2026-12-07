import { ImageResponse } from 'next/og';
import { ogCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og-card';

export const runtime = 'nodejs';
export const revalidate = 3600;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'EIPsInsight Research';

export default function Image() {
  return new ImageResponse(
    ogCard({
      badge: 'RESEARCH',
      meta: 'eipsinsight.com/research',
      section: 'ON-CHAIN FORENSICS',
      title: 'Protocol & Mainnet Research',
      rows: [
        'Data-backed investigations across EIP-7702, Glamsterdam, AA, and PQ readiness.',
      ],
      chips: ['EIP-7702', 'Glamsterdam', 'Account Abstraction', 'PQ'],
    }),
    size
  );
}
