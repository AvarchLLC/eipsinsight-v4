import type { Metadata } from 'next';
import { PrivacyAnalyticsClient } from './_client';

export const metadata: Metadata = {
  title: 'Privacy Analytics · EIPsInsight',
  description:
    'Verifiable privacy for Ethereum: measuring mempool order-flow exposure and private-transfer adoption from public chain data.',
};

export default function PrivacyAnalyticsPage() {
  return <PrivacyAnalyticsClient />;
}
