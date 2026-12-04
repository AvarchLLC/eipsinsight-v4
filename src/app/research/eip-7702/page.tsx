import type { Metadata } from 'next';
import { Eip7702Research } from './_client';

export const metadata: Metadata = {
  title: 'EIP-7702, past the headlines | EIPsInsight Research',
  description:
    'We checked 12.08M mainnet type-4 transactions in ClickHouse and decoded 4,000 authorization lists from our Reth node. Here is what EIP-7702 delegations actually point to, why November dropped 48%, and what ACDE #250 is debating next.',
  openGraph: {
    title: 'EIP-7702, past the headlines',
    description:
      '12.08M mainnet type-4 transactions, 4,000 decoded Reth authorization lists, and what ACDE #250 is debating next.',
  },
};

export const revalidate = 3600;

export default function Eip7702ResearchPage() {
  return <Eip7702Research />;
}
