import { clickhouseConfigured, clickhouseQuery } from '@/lib/clickhouse';

export interface DailyPrecompilePoint {
  date: string; // YYYY-MM-DD
  bn254Calls: number;
  p256Calls: number;
  bls12381Calls: number;
}

export interface PrecompileTelemetry {
  available: boolean;
  latestBlock: number;
  bn254Total30d: number;
  p256Total30d: number;
  bls12381Total30d: number;
  daily: DailyPrecompilePoint[];
}

const BN254_ADDRS = [
  '0x0000000000000000000000000000000000000006',
  '0x0000000000000000000000000000000000000007',
  '0x0000000000000000000000000000000000000008',
];

const P256_ADDR = '0x0000000000000000000000000000000000000100';

const BLS12381_ADDRS = [
  '0x000000000000000000000000000000000000000b',
  '0x000000000000000000000000000000000000000c',
  '0x000000000000000000000000000000000000000d',
  '0x000000000000000000000000000000000000000e',
  '0x000000000000000000000000000000000000000f',
  '0x0000000000000000000000000000000000000010',
  '0x0000000000000000000000000000000000000011',
];

const ALL_PRECOMPILE_ADDRS = [...BN254_ADDRS, P256_ADDR, ...BLS12381_ADDRS];

export async function getSecurityPrecompileTelemetry(): Promise<PrecompileTelemetry> {
  const empty: PrecompileTelemetry = {
    available: false,
    latestBlock: 0,
    bn254Total30d: 0,
    p256Total30d: 0,
    bls12381Total30d: 0,
    daily: [],
  };

  if (!clickhouseConfigured()) {
    return empty;
  }

  try {
    const addrSql = ALL_PRECOMPILE_ADDRS.map((a) => `'${a}'`).join(',');
    const [blockRows, precompileRows] = await Promise.all([
      clickhouseQuery<{ b: string }>(
        `SELECT toString(max(number)) AS b FROM ethereum.blocks`,
        { timeoutMs: 5000 }
      ).catch(() => []),
      clickhouseQuery<{ day: string; to_address: string; cnt: string }>(
        `SELECT
           toString(toDate(block_timestamp)) AS day,
           lower(to_address) AS to_address,
           count() AS cnt
         FROM ethereum.transactions
         WHERE block_timestamp >= today() - INTERVAL 30 DAY
           AND lower(to_address) IN (${addrSql})
         GROUP BY day, to_address
         ORDER BY day ASC`,
        { timeoutMs: 10000 }
      ).catch(() => []),
    ]);

    const latestBlock = Number(blockRows[0]?.b || 0);
    const bnSet = new Set(BN254_ADDRS);
    const blsSet = new Set(BLS12381_ADDRS);

    const dayMap = new Map<string, DailyPrecompilePoint>();
    for (let i = 29; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      dayMap.set(d, { date: d, bn254Calls: 0, p256Calls: 0, bls12381Calls: 0 });
    }

    let bn254Total30d = 0;
    let p256Total30d = 0;
    let bls12381Total30d = 0;

    for (const r of precompileRows) {
      const cnt = Number(r.cnt || 0);
      const pt = dayMap.get(r.day) ?? {
        date: r.day,
        bn254Calls: 0,
        p256Calls: 0,
        bls12381Calls: 0,
      };
      if (bnSet.has(r.to_address)) {
        pt.bn254Calls += cnt;
        bn254Total30d += cnt;
      } else if (r.to_address === P256_ADDR) {
        pt.p256Calls += cnt;
        p256Total30d += cnt;
      } else if (blsSet.has(r.to_address)) {
        pt.bls12381Calls += cnt;
        bls12381Total30d += cnt;
      }
      dayMap.set(r.day, pt);
    }

    return {
      available: latestBlock > 0 || precompileRows.length > 0,
      latestBlock,
      bn254Total30d,
      p256Total30d,
      bls12381Total30d,
      daily: Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    };
  } catch {
    return empty;
  }
}
