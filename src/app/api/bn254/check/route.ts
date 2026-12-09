import { NextRequest, NextResponse } from 'next/server';
import { clickhouseConfigured, clickhouseQuery } from '@/lib/clickhouse';

export const dynamic = 'force-dynamic';

interface KnownSystem {
  name: string;
  curve: string;
  precompiles: string;
  status: string;
  target: string;
}

const KNOWN_CONTRACTS: Record<string, KnownSystem> = {
  '0xfa7093cdd9ee6932b4eb2c9e1cde7ce00b1fa4b9': {
    name: 'RAILGUN SmartWallet',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08 (EIP-196/197/1108)',
    status: 'Active Mitigation',
    target: 'EIP-2537 (BLS12-381) / Poseidon upgrade',
  },
  '0xf241d57c6debae225c0f2e6ea1529373c9a9c9fb': {
    name: 'Privacy Pools ETH Pool',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08 (EIP-196/197/1108)',
    status: 'Urgent Review',
    target: 'EIP-2537 (BLS12-381)',
  },
  '0x6818809eefce719e480a7526d76bd3e561526b46': {
    name: 'Privacy Pools Entrypoint',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08 (EIP-196/197/1108)',
    status: 'Urgent Review',
    target: 'EIP-2537 (BLS12-381)',
  },
  '0xd90e2f925da726b50c4ed8d0fb90ad053324f31b': {
    name: 'Tornado Cash Router',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08 (EIP-196/197/1108)',
    status: 'Legacy / Immutable',
    target: 'Immutable contract (no migration path)',
  },
  '0x12d66f87a04a9e220743712ce6d9bb1b5616b8fc': {
    name: 'Tornado Cash 0.1 ETH Pool',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08',
    status: 'Legacy / Immutable',
    target: 'Immutable contract',
  },
  '0x47ce0c6ed5b0ce3d3a51fdb1c52dc66a7c3c2936': {
    name: 'Tornado Cash 1 ETH Pool',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08',
    status: 'Legacy / Immutable',
    target: 'Immutable contract',
  },
  '0x910cbd523d972eb0a6f4cae4618ad62622b39dbf': {
    name: 'Tornado Cash 10 ETH Pool',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08',
    status: 'Legacy / Immutable',
    target: 'Immutable contract',
  },
  '0xa160cdab225685da1d56aa342ad8841c3b53f291': {
    name: 'Tornado Cash 100 ETH Pool',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08',
    status: 'Legacy / Immutable',
    target: 'Immutable contract',
  },
  '0xa13baf47339d63b743e7da8741db5456dac1e556': {
    name: 'Scroll Rollup L1',
    curve: 'BN254 (Halo2/KZG)',
    precompiles: '0x06, 0x07, 0x08',
    status: 'Defense-in-Depth',
    target: 'EIP-2537 (BLS12-381)',
  },
  '0xd19d4b5d358258f05d7b411e21a1460d11b0876f': {
    name: 'Linea Rollup L1',
    curve: 'BN254 (Plonk)',
    precompiles: '0x06, 0x07, 0x08',
    status: 'Defense-in-Depth',
    target: 'EIP-2537 (BLS12-381)',
  },
  '0x32400084c286cf3e17e7b677ea9583e60a000324': {
    name: 'ZKsync Era Diamond',
    curve: 'BN254 (Boojum/Plonk)',
    precompiles: '0x06, 0x07, 0x08',
    status: 'Defense-in-Depth',
    target: 'EIP-2537 (BLS12-381)',
  },
};

export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get('q') ?? '').trim().toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(raw) && !/^0x[0-9a-f]{64}$/.test(raw)) {
    return NextResponse.json(
      { error: 'Enter a valid Ethereum tx hash (0x + 64 hex) or address (0x + 40 hex).' },
      { status: 400 },
    );
  }

  const isTx = raw.length === 66;
  if (!isTx) {
    const direct = KNOWN_CONTRACTS[raw];
    if (direct) {
      return NextResponse.json({
        found: true,
        queryType: 'address',
        query: raw,
        matches: [direct],
        note: 'Matched known BN254 mainnet contract.',
      });
    }
    if (!clickhouseConfigured()) {
      return NextResponse.json({
        found: false,
        queryType: 'address',
        query: raw,
        matches: [],
        note: 'Not in known BN254 contract registry.',
      });
    }
    const addrList = Object.keys(KNOWN_CONTRACTS).map((a) => `'${a}'`).join(',');
    const rows = await clickhouseQuery<{ contract: string; cnt: string }>(
      `SELECT to_address AS contract, count() AS cnt
       FROM ethereum.transactions
       WHERE from_address = '${raw}'
         AND to_address IN (${addrList})
         AND block_timestamp >= today() - INTERVAL 90 DAY
       GROUP BY contract
       LIMIT 10`,
      { timeoutMs: 8000 },
    ).catch(() => []);
    const matches = rows
      .map((r) => KNOWN_CONTRACTS[r.contract?.toLowerCase()])
      .filter((x): x is KnownSystem => Boolean(x));
    return NextResponse.json({
      found: matches.length > 0,
      queryType: 'address',
      query: raw,
      matches,
      note:
        matches.length > 0
          ? `Address interacted with ${matches.length} known BN254 contract(s) in the last 90 days.`
          : 'No interactions with tracked BN254 contracts found in the last 90 days.',
    });
  }

  // Transaction hash lookup
  if (!clickhouseConfigured()) {
    return NextResponse.json({
      found: false,
      queryType: 'tx',
      query: raw,
      matches: [],
      note: 'Mainnet index unavailable in this environment.',
    });
  }

  const [txRows, logRows] = await Promise.all([
    clickhouseQuery<{ block_number: string; block_timestamp: string; to_address: string | null }>(
      `SELECT block_number, block_timestamp, to_address
       FROM ethereum.transactions
       WHERE tx_hash = '${raw}'
       LIMIT 1`,
      { timeoutMs: 8000 },
    ).catch(() => []),
    clickhouseQuery<{ address: string }>(
      `SELECT DISTINCT address
       FROM ethereum.logs
       WHERE tx_hash = '${raw}' AND is_deleted = 0
       LIMIT 50`,
      { timeoutMs: 8000 },
    ).catch(() => []),
  ]);

  const touched = new Set<string>();
  if (txRows[0]?.to_address) touched.add(txRows[0].to_address.toLowerCase());
  for (const l of logRows) touched.add(l.address.toLowerCase());

  const matches = Array.from(touched)
    .map((a) => KNOWN_CONTRACTS[a])
    .filter((x): x is KnownSystem => Boolean(x));

  return NextResponse.json({
    found: txRows.length > 0,
    queryType: 'tx',
    query: raw,
    blockNumber: txRows[0] ? Number(txRows[0].block_number) : null,
    timestamp: txRows[0]?.block_timestamp ?? null,
    matches,
    note:
      txRows.length === 0
        ? 'Transaction not found in mainnet index.'
        : matches.length > 0
          ? `Transaction touches ${matches.length} tracked BN254 contract(s).`
          : 'Transaction found on mainnet, but did not emit events from tracked BN254 pool/verifier contracts.',
  });
}
