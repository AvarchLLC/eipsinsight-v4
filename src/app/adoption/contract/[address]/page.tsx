import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildMetadata } from '@/lib/seo';
import { getAddressLookup } from '@/server/orpc/procedures/adoption';
import { AdoptionContractClient } from './_client';

export const revalidate = 120;

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ address: string }>;
}): Promise<Metadata> {
  const { address } = await params;
  const clean = address.trim().toLowerCase();
  return buildMetadata({
    title: `Contract ${clean.slice(0, 8)}…${clean.slice(-6)} · Standards Adoption`,
    description: `Detected EIP/ERC standards, event volume, and adoption evidence for ${clean}.`,
    path: `/adoption/contract/${clean}`,
  });
}

export default async function AdoptionContractPage({
  params,
}: {
  params: Promise<{ address: string }>;
}) {
  const { address } = await params;
  const clean = address.trim().toLowerCase();
  if (!ADDR_RE.test(clean)) notFound();

  const initial = await getAddressLookup(clean);
  return <AdoptionContractClient address={clean} initial={initial} />;
}
