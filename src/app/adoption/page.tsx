import type { Metadata } from 'next';
import { client } from '@/lib/orpc';
import type { AdoptionMarket } from '@/server/orpc/procedures/adoption-market';
import { AdoptionDashboard } from './_client';

export const metadata: Metadata = {
  title: 'EIP & ERC On-chain Adoption | EIPsInsight',
  description:
    'Top 25 Ethereum standards by implementations and USD value, contract-to-standard lookup, and standard-to-contract discovery. Measured from our own mainnet archive index.',
  openGraph: {
    title: 'EIP & ERC On-chain Adoption',
    description:
      'Which EIPs and ERCs are actually implemented and used on Ethereum, and how much value moves through them.',
  },
};

export const revalidate = 600;

// The market view is cached in memory once computed; a cold compute can take
// ~30s, so SSR waits briefly and otherwise lets the client fetch it.
function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

export default async function AdoptionPage() {
  const [overview, market] = await Promise.all([
    client.adoption.overview(),
    within<AdoptionMarket>(client.adoption.market({ window: '30d' }), 3_000),
  ]);
  return <AdoptionDashboard overview={overview} initialMarket={market?.available ? market : null} />;
}
