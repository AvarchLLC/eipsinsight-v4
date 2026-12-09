import { clickhouseConfigured, clickhouseQuery } from '@/lib/clickhouse';

export type FlowDirection = 'deposit' | 'withdrawal';
export type LiveProtocolId = 'railgun' | 'privacy-pools' | 'tornado-cash';

export interface LiveFlowEvent {
  id: string;
  txHash: string;
  blockNumber: number;
  timestamp: string; // ISO UTC
  epochMs: number;
  protocol: LiveProtocolId;
  protocolName: string;
  direction: FlowDirection;
  symbol: string;
  amount: number;
  usdValue: number;
}

export interface MinuteBucket {
  minuteIso: string;
  label: string; // HH:MM
  depositUsd: number;
  withdrawalUsd: number;
  depositCount: number;
  withdrawalCount: number;
  events: Array<{
    txHash: string;
    protocol: LiveProtocolId;
    direction: FlowDirection;
    symbol: string;
    amount: number;
    usdValue: number;
  }>;
}

export interface FiveMinBucket {
  bucketIso: string;
  depositUsd: number;
  withdrawalUsd: number;
  byProtocol: Record<LiveProtocolId, { depositUsd: number; withdrawalUsd: number; depositCount: number; withdrawalCount: number }>;
}

export interface TokenFlowSummary {
  symbol: string;
  depositAmount: number;
  withdrawalAmount: number;
  depositUsd: number;
  withdrawalUsd: number;
  netUsd: number;
  txCount: number;
}

export interface ProtocolFlowSummary {
  id: LiveProtocolId;
  name: string;
  depositUsd24h: number;
  withdrawalUsd24h: number;
  netUsd24h: number;
  depositCount24h: number;
  withdrawalCount24h: number;
}

export interface DailyVerifierActivity {
  date: string; // YYYY-MM-DD
  railgun: number;
  privacyPools: number;
  l2Verifiers: number;
  legacyPools: number;
}

export interface DailyUsdFlow {
  date: string;
  depositUsd: number;
  withdrawalUsd: number;
  netUsd: number;
  depositCount: number;
  withdrawalCount: number;
}

export interface ProtocolAdvisoryFlow {
  id: LiveProtocolId;
  name: string;
  depositedUsd: number;
  withdrawnUsd: number;
  netFlowUsd: number;
  depositCount: number;
  withdrawalCount: number;
}

export interface ProtocolGasStat {
  id: LiveProtocolId;
  name: string;
  txs24h: number;
  medianGasLimit: number;
  medianGwei: number;
  estUsd: number;
}

export interface Bn254ExtendedStats {
  available: boolean;
  dailyFlows30d: DailyUsdFlow[];
  gasCosts24h: ProtocolGasStat[];
  sinceAdvisory: {
    depositedUsd: number;
    withdrawnUsd: number;
    netFlowUsd: number;
    depositCount: number;
    withdrawalCount: number;
    byProtocol: ProtocolAdvisoryFlow[];
  };
}

export type FlowWindowKey = '1h' | '6h' | '24h';

export interface FlowWindowStats {
  summary: {
    depositUsd: number;
    withdrawalUsd: number;
    netUsd: number;
    depositCount: number;
    withdrawalCount: number;
    uniqueTxs: number;
  };
  tokenFlows: TokenFlowSummary[];
  protocolFlows: ProtocolFlowSummary[];
}

export interface Bn254LiveData {
  available: boolean;
  latestBlock: number;
  latestBlockTs: string | null;
  ethPriceUsd: number;
  fetchedAt: string;
  summary30m: {
    depositUsd: number;
    withdrawalUsd: number;
    depositCount: number;
    withdrawalCount: number;
  };
  summary24h: {
    depositUsd: number;
    withdrawalUsd: number;
    netUsd: number;
    depositCount: number;
    withdrawalCount: number;
    uniqueTxs: number;
  };
  windows: Record<FlowWindowKey, FlowWindowStats>;
  minuteBuckets30m: MinuteBucket[];
  minuteBuckets60m: MinuteBucket[];
  fiveMinBuckets24h: FiveMinBucket[];
  recentEvents: LiveFlowEvent[];
  tokenFlows24h: TokenFlowSummary[];
  protocolFlows24h: ProtocolFlowSummary[];
  verifierActivity30d: DailyVerifierActivity[];
}

// Contract addresses (lowercase)
const RAILGUN_WALLET = '0xfa7093cdd9ee6932b4eb2c9e1cde7ce00b1fa4b9';
const RAILGUN_PADDED = `0x000000000000000000000000${RAILGUN_WALLET.slice(2)}`;
const RAILGUN_TREASURY_PADDED = '0x000000000000000000000000e8a8b458bcd1ececc6b6b58f80929b29ccecff40';
const ERC20_TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const PRIVACY_POOLS_ETH = '0xf241d57c6debae225c0f2e6ea1529373c9a9c9fb';
const PP_DEPOSITED_TOPIC = '0xe3b53cd1a44fbf11535e145d80b8ef1ed6d57a73bf5daa7e939b6b01657d6549';
const PP_WITHDRAWN_TOPIC = '0x75e161b3e824b114fc1a33274bd7091918dd4e639cede50b78b15a4eea956a21';

const TORNADO_POOLS: Record<string, number> = {
  '0x12d66f87a04a9e220743712ce6d9bb1b5616b8fc': 0.1,
  '0x47ce0c6ed5b0ce3d3a51fdb1c52dc66a7c3c2936': 1,
  '0x910cbd523d972eb0a6f4cae4618ad62622b39dbf': 10,
  '0xa160cdab225685da1d56aa342ad8841c3b53f291': 100,
};
const TORNADO_DEPOSIT_TOPIC = '0xa945e51eec50ab98c161376f0db4cf2aeba3ec92755fe2fcd388bdbbb80ff196';
const TORNADO_WITHDRAWAL_TOPIC = '0xe9e508bad6d4c3227e881ca19068f099da81b5164dd6d62b2eaf1e8bc6c34931';

// L1 BN254 verifier / rollup contracts for 30d activity chart
const SCROLL_CHAIN = '0xa13baf47339d63b743e7da8741db5456dac1e556';
const LINEA_ROLLUP = '0xd19d4b5d358258f05d7b411e21a1460d11b0876f';
const ZKSYNC_DIAMOND = '0x32400084c286cf3e17e7b677ea9583e60a000324';
const TORNADO_ROUTER = '0xd90e2f925da726b50c4ed8d0fb90ad053324f31b';

const TOKENS: Record<string, { symbol: string; decimals: number; priceMode: 'eth' | 'usd1' | 'wbtc' | 'rail' }> = {
  '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2': { symbol: 'WETH', decimals: 18, priceMode: 'eth' },
  '0xdac17f958d2ee523a2206206994597c13d831ec7': { symbol: 'USDT', decimals: 6, priceMode: 'usd1' },
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': { symbol: 'USDC', decimals: 6, priceMode: 'usd1' },
  '0x6b175474e89094c44da98b954eedeac495271d0f': { symbol: 'DAI', decimals: 18, priceMode: 'usd1' },
  '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599': { symbol: 'WBTC', decimals: 8, priceMode: 'wbtc' },
  '0xe76c6c83af64e4c60245d8c7de953df673a7a33d': { symbol: 'RAIL', decimals: 18, priceMode: 'rail' },
};

function parseHexBigInt(hex: string): bigint {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (!clean) return BigInt(0);
  return BigInt('0x' + clean);
}

function hexWordToNumber(data: string, wordIndex: number, decimals: number): number {
  const clean = data.startsWith('0x') ? data.slice(2) : data;
  const start = wordIndex * 64;
  const slice = clean.slice(start, start + 64);
  if (!slice) return 0;
  const raw = BigInt('0x' + slice);
  const scale = 10 ** Math.min(decimals, 8);
  const div = BigInt(10) ** BigInt(Math.max(0, decimals - Math.min(decimals, 8)));
  return Number(raw / div) / scale;
}

function toUtcIso(chTs: string): string {
  // ClickHouse DateTime 'YYYY-MM-DD HH:MM:SS' -> 'YYYY-MM-DDTHH:MM:SSZ'
  return chTs.includes('T') ? chTs : `${chTs.replace(' ', 'T')}Z`;
}

async function fetchSpotPrices(fallbackEth: number): Promise<{ eth: number; wbtc: number; rail: number }> {
  try {
    const coins = [
      'coingecko:ethereum',
      'coingecko:wrapped-bitcoin',
      'coingecko:railgun',
    ].join(',');
    const res = await fetch(`https://coins.llama.fi/prices/current/${coins}`, {
      next: { revalidate: 120 },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return { eth: fallbackEth, wbtc: 95000, rail: 1 };
    const json = (await res.json()) as { coins?: Record<string, { price?: number }> };
    return {
      eth: json.coins?.['coingecko:ethereum']?.price ?? fallbackEth,
      wbtc: json.coins?.['coingecko:wrapped-bitcoin']?.price ?? 95000,
      rail: json.coins?.['coingecko:railgun']?.price ?? 1,
    };
  } catch {
    return { eth: fallbackEth, wbtc: 95000, rail: 1 };
  }
}

function emptyWindowStats(): FlowWindowStats {
  return {
    summary: { depositUsd: 0, withdrawalUsd: 0, netUsd: 0, depositCount: 0, withdrawalCount: 0, uniqueTxs: 0 },
    tokenFlows: [],
    protocolFlows: [
      { id: 'railgun', name: 'RAILGUN', depositUsd24h: 0, withdrawalUsd24h: 0, netUsd24h: 0, depositCount24h: 0, withdrawalCount24h: 0 },
      { id: 'privacy-pools', name: 'Privacy Pools', depositUsd24h: 0, withdrawalUsd24h: 0, netUsd24h: 0, depositCount24h: 0, withdrawalCount24h: 0 },
      { id: 'tornado-cash', name: 'Tornado Cash', depositUsd24h: 0, withdrawalUsd24h: 0, netUsd24h: 0, depositCount24h: 0, withdrawalCount24h: 0 },
    ],
  };
}

function buildWindowStats(events: LiveFlowEvent[], cutoffMs: number): FlowWindowStats {
  const summary = { depositUsd: 0, withdrawalUsd: 0, netUsd: 0, depositCount: 0, withdrawalCount: 0, uniqueTxs: 0 };
  const txSet = new Set<string>();
  const tokenMap = new Map<string, TokenFlowSummary>();
  const protoMap = new Map<LiveProtocolId, ProtocolFlowSummary>([
    ['railgun', { id: 'railgun', name: 'RAILGUN', depositUsd24h: 0, withdrawalUsd24h: 0, netUsd24h: 0, depositCount24h: 0, withdrawalCount24h: 0 }],
    ['privacy-pools', { id: 'privacy-pools', name: 'Privacy Pools', depositUsd24h: 0, withdrawalUsd24h: 0, netUsd24h: 0, depositCount24h: 0, withdrawalCount24h: 0 }],
    ['tornado-cash', { id: 'tornado-cash', name: 'Tornado Cash', depositUsd24h: 0, withdrawalUsd24h: 0, netUsd24h: 0, depositCount24h: 0, withdrawalCount24h: 0 }],
  ]);

  for (const ev of events) {
    if (ev.epochMs < cutoffMs) continue;
    txSet.add(ev.txHash);
    if (ev.direction === 'deposit') {
      summary.depositUsd += ev.usdValue;
      summary.depositCount += 1;
    } else {
      summary.withdrawalUsd += ev.usdValue;
      summary.withdrawalCount += 1;
    }

    const pSum = protoMap.get(ev.protocol)!;
    if (ev.direction === 'deposit') {
      pSum.depositUsd24h += ev.usdValue;
      pSum.depositCount24h += 1;
    } else {
      pSum.withdrawalUsd24h += ev.usdValue;
      pSum.withdrawalCount24h += 1;
    }
    pSum.netUsd24h = pSum.depositUsd24h - pSum.withdrawalUsd24h;

    const tSum = tokenMap.get(ev.symbol) ?? {
      symbol: ev.symbol,
      depositAmount: 0,
      withdrawalAmount: 0,
      depositUsd: 0,
      withdrawalUsd: 0,
      netUsd: 0,
      txCount: 0,
    };
    if (ev.direction === 'deposit') {
      tSum.depositAmount += ev.amount;
      tSum.depositUsd += ev.usdValue;
    } else {
      tSum.withdrawalAmount += ev.amount;
      tSum.withdrawalUsd += ev.usdValue;
    }
    tSum.netUsd = tSum.depositUsd - tSum.withdrawalUsd;
    tSum.txCount += 1;
    tokenMap.set(ev.symbol, tSum);
  }

  summary.netUsd = summary.depositUsd - summary.withdrawalUsd;
  summary.uniqueTxs = txSet.size;
  const tokenFlows = Array.from(tokenMap.values()).sort(
    (a, b) => b.depositUsd + b.withdrawalUsd - (a.depositUsd + a.withdrawalUsd),
  );
  return {
    summary,
    tokenFlows,
    protocolFlows: Array.from(protoMap.values()),
  };
}

export async function getBn254LiveData(): Promise<Bn254LiveData> {
  const nowIso = new Date().toISOString();
  if (!clickhouseConfigured()) {
    return {
      available: false,
      latestBlock: 0,
      latestBlockTs: null,
      ethPriceUsd: 0,
      fetchedAt: nowIso,
      summary30m: { depositUsd: 0, withdrawalUsd: 0, depositCount: 0, withdrawalCount: 0 },
      summary24h: { depositUsd: 0, withdrawalUsd: 0, netUsd: 0, depositCount: 0, withdrawalCount: 0, uniqueTxs: 0 },
      windows: {
        '1h': emptyWindowStats(),
        '6h': emptyWindowStats(),
        '24h': emptyWindowStats(),
      },
      minuteBuckets30m: [],
      minuteBuckets60m: [],
      fiveMinBuckets24h: [],
      recentEvents: [],
      tokenFlows24h: [],
      protocolFlows24h: [],
      verifierActivity30d: [],
    };
  }

  const tornadoAddrsSql = Object.keys(TORNADO_POOLS)
    .map((a) => `'${a}'`)
    .join(',');

  const [blockRows, ethPriceRows, railgunLogs, ppLogs, tornadoLogs, verifierRows] = await Promise.all([
    clickhouseQuery<{ max_block: string; max_ts: string }>(
      `SELECT max(number) AS max_block, max(timestamp) AS max_ts
       FROM ethereum.blocks
       WHERE is_deleted = 0`,
      { timeoutMs: 5000 },
    ).catch(() => []),

    clickhouseQuery<{ price_usd: string }>(
      `SELECT price_usd FROM blob_lens.eth_daily_price ORDER BY date DESC LIMIT 1`,
      { timeoutMs: 5000 },
    ).catch(() => []),

    // RAILGUN 24h ERC20 transfers (excluding protocol treasury fee transfers)
    clickhouseQuery<{
      block_number: string;
      block_timestamp: string;
      tx_hash: string;
      log_index: string;
      address: string;
      topic1: string;
      topic2: string;
      data: string;
    }>(
      `SELECT block_number, block_timestamp, tx_hash, log_index, address, topic1, topic2, data
       FROM ethereum.logs
       WHERE block_timestamp >= now() - INTERVAL 24 HOUR
         AND topic0 = '${ERC20_TRANSFER_TOPIC}'
         AND (topic1 = '${RAILGUN_PADDED}' OR topic2 = '${RAILGUN_PADDED}')
         AND topic1 != '${RAILGUN_TREASURY_PADDED}'
         AND topic2 != '${RAILGUN_TREASURY_PADDED}'
         AND is_deleted = 0
       ORDER BY block_timestamp DESC, log_index DESC
       LIMIT 2000`,
      { timeoutMs: 10000 },
    ).catch(() => []),

    // Privacy Pools 24h Deposited / Withdrawn
    clickhouseQuery<{
      block_number: string;
      block_timestamp: string;
      tx_hash: string;
      log_index: string;
      topic0: string;
      data: string;
    }>(
      `SELECT block_number, block_timestamp, tx_hash, log_index, topic0, data
       FROM ethereum.logs
       WHERE block_timestamp >= now() - INTERVAL 24 HOUR
         AND address = '${PRIVACY_POOLS_ETH}'
         AND topic0 IN ('${PP_DEPOSITED_TOPIC}', '${PP_WITHDRAWN_TOPIC}')
         AND is_deleted = 0
       ORDER BY block_timestamp DESC, log_index DESC
       LIMIT 1000`,
      { timeoutMs: 8000 },
    ).catch(() => []),

    // Tornado Cash 24h Deposit / Withdrawal
    clickhouseQuery<{
      block_number: string;
      block_timestamp: string;
      tx_hash: string;
      log_index: string;
      address: string;
      topic0: string;
    }>(
      `SELECT block_number, block_timestamp, tx_hash, log_index, address, topic0
       FROM ethereum.logs
       WHERE block_timestamp >= now() - INTERVAL 24 HOUR
         AND address IN (${tornadoAddrsSql})
         AND topic0 IN ('${TORNADO_DEPOSIT_TOPIC}', '${TORNADO_WITHDRAWAL_TOPIC}')
         AND is_deleted = 0
       ORDER BY block_timestamp DESC, log_index DESC
       LIMIT 2000`,
      { timeoutMs: 8000 },
    ).catch(() => []),

    // 30d daily BN254 contract activity
    clickhouseQuery<{
      day: string;
      railgun: string;
      privacy_pools: string;
      l2_verifiers: string;
      legacy_pools: string;
    }>(
      `SELECT
         toString(toDate(block_timestamp)) AS day,
         countIf(address = '${RAILGUN_WALLET}') AS railgun,
         countIf(address = '${PRIVACY_POOLS_ETH}') AS privacy_pools,
         countIf(address IN ('${SCROLL_CHAIN}', '${LINEA_ROLLUP}', '${ZKSYNC_DIAMOND}')) AS l2_verifiers,
         countIf(address = '${TORNADO_ROUTER}') AS legacy_pools
       FROM ethereum.logs
       WHERE block_timestamp >= today() - INTERVAL 30 DAY
         AND address IN ('${RAILGUN_WALLET}', '${PRIVACY_POOLS_ETH}', '${SCROLL_CHAIN}', '${LINEA_ROLLUP}', '${ZKSYNC_DIAMOND}', '${TORNADO_ROUTER}')
         AND is_deleted = 0
       GROUP BY day
       ORDER BY day ASC`,
      { timeoutMs: 12000 },
    ).catch(() => []),
  ]);

  const fallbackEth = Number(ethPriceRows[0]?.price_usd ?? 3000) || 3000;
  const prices = await fetchSpotPrices(fallbackEth);

  const latestBlock = Number(blockRows[0]?.max_block ?? 0);
  const latestBlockTs = blockRows[0]?.max_ts ? toUtcIso(blockRows[0].max_ts) : null;
  const anchorMs = latestBlockTs ? Date.parse(latestBlockTs) : Date.now();

  const events: LiveFlowEvent[] = [];

  for (const r of railgunLogs) {
    const tokenMeta = TOKENS[r.address.toLowerCase()];
    if (!tokenMeta) continue;
    const amount = hexWordToNumber(r.data, 0, tokenMeta.decimals);
    if (amount <= 0) continue;
    const unitPrice =
      tokenMeta.priceMode === 'eth'
        ? prices.eth
        : tokenMeta.priceMode === 'wbtc'
          ? prices.wbtc
          : tokenMeta.priceMode === 'rail'
            ? prices.rail
            : 1;
    const usdValue = amount * unitPrice;
    const direction: FlowDirection = r.topic2?.toLowerCase() === RAILGUN_PADDED ? 'deposit' : 'withdrawal';
    const tsIso = toUtcIso(r.block_timestamp);
    events.push({
      id: `${r.tx_hash}-${r.log_index}`,
      txHash: r.tx_hash,
      blockNumber: Number(r.block_number),
      timestamp: tsIso,
      epochMs: Date.parse(tsIso),
      protocol: 'railgun',
      protocolName: 'RAILGUN',
      direction,
      symbol: tokenMeta.symbol,
      amount,
      usdValue,
    });
  }

  for (const p of ppLogs) {
    const isDeposit = p.topic0.toLowerCase() === PP_DEPOSITED_TOPIC;
    // Deposited: word 2 is _value; Withdrawn: word 0 is _value
    const amount = hexWordToNumber(p.data, isDeposit ? 2 : 0, 18);
    if (amount <= 0) continue;
    const tsIso = toUtcIso(p.block_timestamp);
    events.push({
      id: `${p.tx_hash}-${p.log_index}`,
      txHash: p.tx_hash,
      blockNumber: Number(p.block_number),
      timestamp: tsIso,
      epochMs: Date.parse(tsIso),
      protocol: 'privacy-pools',
      protocolName: 'Privacy Pools',
      direction: isDeposit ? 'deposit' : 'withdrawal',
      symbol: 'ETH',
      amount,
      usdValue: amount * prices.eth,
    });
  }

  for (const t of tornadoLogs) {
    const ethAmt = TORNADO_POOLS[t.address.toLowerCase()];
    if (!ethAmt) continue;
    const isDeposit = t.topic0.toLowerCase() === TORNADO_DEPOSIT_TOPIC;
    const tsIso = toUtcIso(t.block_timestamp);
    events.push({
      id: `${t.tx_hash}-${t.log_index}`,
      txHash: t.tx_hash,
      blockNumber: Number(t.block_number),
      timestamp: tsIso,
      epochMs: Date.parse(tsIso),
      protocol: 'tornado-cash',
      protocolName: 'Tornado Cash',
      direction: isDeposit ? 'deposit' : 'withdrawal',
      symbol: 'ETH',
      amount: ethAmt,
      usdValue: ethAmt * prices.eth,
    });
  }

  events.sort((a, b) => b.epochMs - a.epochMs);

  // Build 60-minute per-minute buckets anchored to latestBlockTs (or now)
  const endMinuteMs = Math.floor(anchorMs / 60_000) * 60_000;
  const start60mMs = endMinuteMs - 59 * 60_000;
  const minuteMap = new Map<number, MinuteBucket>();
  for (let i = 0; i < 60; i++) {
    const mMs = start60mMs + i * 60_000;
    const d = new Date(mMs);
    minuteMap.set(mMs, {
      minuteIso: d.toISOString(),
      label: `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`,
      depositUsd: 0,
      withdrawalUsd: 0,
      depositCount: 0,
      withdrawalCount: 0,
      events: [],
    });
  }
  const start30mMs = endMinuteMs - 29 * 60_000;

  // Build 24h 5-minute buckets (288 slots)
  const end5mMs = Math.floor(anchorMs / 300_000) * 300_000;
  const start24hMs = end5mMs - 287 * 300_000;
  const fiveMinMap = new Map<number, FiveMinBucket>();
  for (let i = 0; i < 288; i++) {
    const bMs = start24hMs + i * 300_000;
    fiveMinMap.set(bMs, {
      bucketIso: new Date(bMs).toISOString(),
      depositUsd: 0,
      withdrawalUsd: 0,
      byProtocol: {
        railgun: { depositUsd: 0, withdrawalUsd: 0, depositCount: 0, withdrawalCount: 0 },
        'privacy-pools': { depositUsd: 0, withdrawalUsd: 0, depositCount: 0, withdrawalCount: 0 },
        'tornado-cash': { depositUsd: 0, withdrawalUsd: 0, depositCount: 0, withdrawalCount: 0 },
      },
    });
  }

  const summary30m = { depositUsd: 0, withdrawalUsd: 0, depositCount: 0, withdrawalCount: 0 };
  const summary24h = { depositUsd: 0, withdrawalUsd: 0, netUsd: 0, depositCount: 0, withdrawalCount: 0, uniqueTxs: 0 };
  const txSet = new Set<string>();
  const tokenMap = new Map<string, TokenFlowSummary>();
  const protoMap = new Map<LiveProtocolId, ProtocolFlowSummary>([
    ['railgun', { id: 'railgun', name: 'RAILGUN', depositUsd24h: 0, withdrawalUsd24h: 0, netUsd24h: 0, depositCount24h: 0, withdrawalCount24h: 0 }],
    ['privacy-pools', { id: 'privacy-pools', name: 'Privacy Pools', depositUsd24h: 0, withdrawalUsd24h: 0, netUsd24h: 0, depositCount24h: 0, withdrawalCount24h: 0 }],
    ['tornado-cash', { id: 'tornado-cash', name: 'Tornado Cash', depositUsd24h: 0, withdrawalUsd24h: 0, netUsd24h: 0, depositCount24h: 0, withdrawalCount24h: 0 }],
  ]);

  for (const ev of events) {
    txSet.add(ev.txHash);
    if (ev.direction === 'deposit') {
      summary24h.depositUsd += ev.usdValue;
      summary24h.depositCount += 1;
    } else {
      summary24h.withdrawalUsd += ev.usdValue;
      summary24h.withdrawalCount += 1;
    }

    const pSum = protoMap.get(ev.protocol)!;
    if (ev.direction === 'deposit') {
      pSum.depositUsd24h += ev.usdValue;
      pSum.depositCount24h += 1;
    } else {
      pSum.withdrawalUsd24h += ev.usdValue;
      pSum.withdrawalCount24h += 1;
    }
    pSum.netUsd24h = pSum.depositUsd24h - pSum.withdrawalUsd24h;

    const tSum = tokenMap.get(ev.symbol) ?? {
      symbol: ev.symbol,
      depositAmount: 0,
      withdrawalAmount: 0,
      depositUsd: 0,
      withdrawalUsd: 0,
      netUsd: 0,
      txCount: 0,
    };
    if (ev.direction === 'deposit') {
      tSum.depositAmount += ev.amount;
      tSum.depositUsd += ev.usdValue;
    } else {
      tSum.withdrawalAmount += ev.amount;
      tSum.withdrawalUsd += ev.usdValue;
    }
    tSum.netUsd = tSum.depositUsd - tSum.withdrawalUsd;
    tSum.txCount += 1;
    tokenMap.set(ev.symbol, tSum);

    const mKey = Math.floor(ev.epochMs / 60_000) * 60_000;
    const mBucket = minuteMap.get(mKey);
    if (mBucket) {
      if (ev.direction === 'deposit') {
        mBucket.depositUsd += ev.usdValue;
        mBucket.depositCount += 1;
        if (mKey >= start30mMs) {
          summary30m.depositUsd += ev.usdValue;
          summary30m.depositCount += 1;
        }
      } else {
        mBucket.withdrawalUsd += ev.usdValue;
        mBucket.withdrawalCount += 1;
        if (mKey >= start30mMs) {
          summary30m.withdrawalUsd += ev.usdValue;
          summary30m.withdrawalCount += 1;
        }
      }
      mBucket.events.push({
        txHash: ev.txHash,
        protocol: ev.protocol,
        direction: ev.direction,
        symbol: ev.symbol,
        amount: ev.amount,
        usdValue: ev.usdValue,
      });
    }

    const fKey = Math.floor(ev.epochMs / 300_000) * 300_000;
    const fBucket = fiveMinMap.get(fKey);
    if (fBucket) {
      const bp = fBucket.byProtocol[ev.protocol];
      if (ev.direction === 'deposit') {
        fBucket.depositUsd += ev.usdValue;
        bp.depositUsd += ev.usdValue;
        bp.depositCount += 1;
      } else {
        fBucket.withdrawalUsd += ev.usdValue;
        bp.withdrawalUsd += ev.usdValue;
        bp.withdrawalCount += 1;
      }
    }
  }

  summary24h.netUsd = summary24h.depositUsd - summary24h.withdrawalUsd;
  summary24h.uniqueTxs = txSet.size;

  const tokenFlows24h = Array.from(tokenMap.values()).sort(
    (a, b) => b.depositUsd + b.withdrawalUsd - (a.depositUsd + a.withdrawalUsd),
  );

  const verifierActivity30d: DailyVerifierActivity[] = verifierRows.map((r) => ({
    date: r.day,
    railgun: Number(r.railgun),
    privacyPools: Number(r.privacy_pools),
    l2Verifiers: Number(r.l2_verifiers),
    legacyPools: Number(r.legacy_pools),
  }));

  const minuteBuckets60m = Array.from(minuteMap.values());
  const windows: Record<FlowWindowKey, FlowWindowStats> = {
    '1h': buildWindowStats(events, anchorMs - 3_600_000),
    '6h': buildWindowStats(events, anchorMs - 6 * 3_600_000),
    '24h': {
      summary: summary24h,
      tokenFlows: tokenFlows24h,
      protocolFlows: Array.from(protoMap.values()),
    },
  };

  return {
    available: true,
    latestBlock,
    latestBlockTs,
    ethPriceUsd: prices.eth,
    fetchedAt: nowIso,
    summary30m,
    summary24h,
    windows,
    minuteBuckets30m: minuteBuckets60m.slice(-30),
    minuteBuckets60m,
    fiveMinBuckets24h: Array.from(fiveMinMap.values()),
    recentEvents: events.slice(0, 60),
    tokenFlows24h,
    protocolFlows24h: Array.from(protoMap.values()),
    verifierActivity30d,
  };
}

let extendedCache: { expiresAt: number; value: Bn254ExtendedStats } | null = null;

export async function getBn254ExtendedStats(): Promise<Bn254ExtendedStats> {
  if (!clickhouseConfigured()) {
    return {
      available: false,
      dailyFlows30d: [],
      gasCosts24h: [],
      sinceAdvisory: {
        depositedUsd: 0,
        withdrawnUsd: 0,
        netFlowUsd: 0,
        depositCount: 0,
        withdrawalCount: 0,
        byProtocol: [],
      },
    };
  }
  if (extendedCache && Date.now() < extendedCache.expiresAt) {
    return extendedCache.value;
  }

  const tornadoAddrsSql = Object.keys(TORNADO_POOLS)
    .map((a) => `'${a}'`)
    .join(',');

  const [ethPrices30d, rg30d, pp30d, tornado30d, gasRows] = await Promise.all([
    clickhouseQuery<{ day: string; price_usd: string }>(
      `SELECT toString(date) AS day, price_usd
       FROM blob_lens.eth_daily_price
       WHERE date >= today() - INTERVAL 32 DAY
       ORDER BY date ASC`,
      { timeoutMs: 5000 },
    ).catch(() => []),

    clickhouseQuery<{ day: string; token: string; dir: string; raw_sum: string; cnt: string }>(
      `SELECT
         toString(toDate(block_timestamp)) AS day,
         address AS token,
         if(topic2 = '${RAILGUN_PADDED}', 'deposit', 'withdrawal') AS dir,
         toString(sum(reinterpretAsUInt256(reverse(unhex(substring(data, 3, 64)))))) AS raw_sum,
         count() AS cnt
       FROM ethereum.logs
       WHERE block_timestamp >= today() - INTERVAL 30 DAY
         AND topic0 = '${ERC20_TRANSFER_TOPIC}'
         AND (topic1 = '${RAILGUN_PADDED}' OR topic2 = '${RAILGUN_PADDED}')
         AND topic1 != '${RAILGUN_TREASURY_PADDED}'
         AND topic2 != '${RAILGUN_TREASURY_PADDED}'
         AND address IN ('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2','0xdac17f958d2ee523a2206206994597c13d831ec7','0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48','0x6b175474e89094c44da98b954eedeac495271d0f')
         AND is_deleted = 0
       GROUP BY day, token, dir`,
      { timeoutMs: 12000 },
    ).catch(() => []),

    clickhouseQuery<{ day: string; dir: string; raw_sum: string; cnt: string }>(
      `SELECT
         toString(toDate(block_timestamp)) AS day,
         if(topic0 = '${PP_DEPOSITED_TOPIC}', 'deposit', 'withdrawal') AS dir,
         toString(sum(reinterpretAsUInt256(reverse(unhex(substring(data, if(topic0 = '${PP_DEPOSITED_TOPIC}', 131, 3), 64)))))) AS raw_sum,
         count() AS cnt
       FROM ethereum.logs
       WHERE block_timestamp >= today() - INTERVAL 30 DAY
         AND address = '${PRIVACY_POOLS_ETH}'
         AND topic0 IN ('${PP_DEPOSITED_TOPIC}', '${PP_WITHDRAWN_TOPIC}')
         AND is_deleted = 0
       GROUP BY day, dir`,
      { timeoutMs: 8000 },
    ).catch(() => []),

    clickhouseQuery<{ day: string; address: string; dir: string; cnt: string }>(
      `SELECT
         toString(toDate(block_timestamp)) AS day,
         address,
         if(topic0 = '${TORNADO_DEPOSIT_TOPIC}', 'deposit', 'withdrawal') AS dir,
         count() AS cnt
       FROM ethereum.logs
       WHERE block_timestamp >= today() - INTERVAL 30 DAY
         AND address IN (${tornadoAddrsSql})
         AND topic0 IN ('${TORNADO_DEPOSIT_TOPIC}', '${TORNADO_WITHDRAWAL_TOPIC}')
         AND is_deleted = 0
       GROUP BY day, address, dir`,
      { timeoutMs: 10000 },
    ).catch(() => []),

    clickhouseQuery<{ address: string; txs: string; med_gas_limit: number; med_gwei: number }>(
      `SELECT
         l.address,
         count() AS txs,
         median(toFloat64(t.gas_limit)) AS med_gas_limit,
         median(toFloat64(coalesce(t.gas_price, t.max_fee_per_gas, 0))) / 1e9 AS med_gwei
       FROM (
         SELECT DISTINCT tx_hash, address
         FROM ethereum.logs
         WHERE block_timestamp >= now() - INTERVAL 24 HOUR
           AND address IN ('${RAILGUN_WALLET}', '${PRIVACY_POOLS_ETH}', '${TORNADO_ROUTER}')
           AND is_deleted = 0
       ) l
       INNER JOIN ethereum.transactions t ON l.tx_hash = t.tx_hash
       WHERE t.block_timestamp >= now() - INTERVAL 24 HOUR
       GROUP BY l.address`,
      { timeoutMs: 8000 },
    ).catch(() => []),
  ]);

  const ethByDay = new Map<string, number>();
  let latestEth = 3000;
  for (const r of ethPrices30d) {
    const p = Number(r.price_usd);
    if (p > 0) {
      ethByDay.set(r.day, p);
      latestEth = p;
    }
  }
  const getEthPrice = (day: string) => ethByDay.get(day) ?? latestEth;

  const dayMap = new Map<string, DailyUsdFlow>();
  const ensureDay = (day: string) => {
    let cur = dayMap.get(day);
    if (!cur) {
      cur = { date: day, depositUsd: 0, withdrawalUsd: 0, netUsd: 0, depositCount: 0, withdrawalCount: 0 };
      dayMap.set(day, cur);
    }
    return cur;
  };

  const ADVISORY_START_DAY = '2026-12-06';
  const advProtoMap = new Map<LiveProtocolId, ProtocolAdvisoryFlow>([
    ['tornado-cash', { id: 'tornado-cash', name: 'Tornado Cash', depositedUsd: 0, withdrawnUsd: 0, netFlowUsd: 0, depositCount: 0, withdrawalCount: 0 }],
    ['railgun', { id: 'railgun', name: 'RAILGUN', depositedUsd: 0, withdrawnUsd: 0, netFlowUsd: 0, depositCount: 0, withdrawalCount: 0 }],
    ['privacy-pools', { id: 'privacy-pools', name: 'Privacy Pools', depositedUsd: 0, withdrawnUsd: 0, netFlowUsd: 0, depositCount: 0, withdrawalCount: 0 }],
  ]);

  for (const r of rg30d) {
    const meta = TOKENS[r.token.toLowerCase()];
    if (!meta) continue;
    const raw = BigInt(r.raw_sum || '0');
    const scale = 10 ** 6;
    const div = BigInt(10) ** BigInt(Math.max(0, meta.decimals - 6));
    const amt = Number(raw / div) / scale;
    const usd = amt * (meta.priceMode === 'eth' ? getEthPrice(r.day) : 1);
    const cnt = Number(r.cnt || 0);
    const d = ensureDay(r.day);
    if (r.dir === 'deposit') {
      d.depositUsd += usd;
      d.depositCount += cnt;
    } else {
      d.withdrawalUsd += usd;
      d.withdrawalCount += cnt;
    }
    if (r.day >= ADVISORY_START_DAY) {
      const p = advProtoMap.get('railgun')!;
      if (r.dir === 'deposit') { p.depositedUsd += usd; p.depositCount += cnt; }
      else { p.withdrawnUsd += usd; p.withdrawalCount += cnt; }
    }
  }

  for (const r of pp30d) {
    const raw = BigInt(r.raw_sum || '0');
    const eth = Number(raw / BigInt(10 ** 12)) / 1e6;
    const usd = eth * getEthPrice(r.day);
    const cnt = Number(r.cnt || 0);
    const d = ensureDay(r.day);
    if (r.dir === 'deposit') {
      d.depositUsd += usd;
      d.depositCount += cnt;
    } else {
      d.withdrawalUsd += usd;
      d.withdrawalCount += cnt;
    }
    if (r.day >= ADVISORY_START_DAY) {
      const p = advProtoMap.get('privacy-pools')!;
      if (r.dir === 'deposit') { p.depositedUsd += usd; p.depositCount += cnt; }
      else { p.withdrawnUsd += usd; p.withdrawalCount += cnt; }
    }
  }

  for (const r of tornado30d) {
    const ethAmt = TORNADO_POOLS[r.address.toLowerCase()] ?? 0;
    const cnt = Number(r.cnt || 0);
    const usd = ethAmt * cnt * getEthPrice(r.day);
    const d = ensureDay(r.day);
    if (r.dir === 'deposit') {
      d.depositUsd += usd;
      d.depositCount += cnt;
    } else {
      d.withdrawalUsd += usd;
      d.withdrawalCount += cnt;
    }
    if (r.day >= ADVISORY_START_DAY) {
      const p = advProtoMap.get('tornado-cash')!;
      if (r.dir === 'deposit') { p.depositedUsd += usd; p.depositCount += cnt; }
      else { p.withdrawnUsd += usd; p.withdrawalCount += cnt; }
    }
  }

  const byProtocol = Array.from(advProtoMap.values()).map((p) => ({
    ...p,
    netFlowUsd: p.depositedUsd - p.withdrawnUsd,
  }));
  const sinceAdvisory = {
    depositedUsd: byProtocol.reduce((s, p) => s + p.depositedUsd, 0),
    withdrawnUsd: byProtocol.reduce((s, p) => s + p.withdrawnUsd, 0),
    netFlowUsd: byProtocol.reduce((s, p) => s + p.netFlowUsd, 0),
    depositCount: byProtocol.reduce((s, p) => s + p.depositCount, 0),
    withdrawalCount: byProtocol.reduce((s, p) => s + p.withdrawalCount, 0),
    byProtocol,
  };

  const dailyFlows30d = Array.from(dayMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({ ...d, netUsd: d.depositUsd - d.withdrawalUsd }));

  const addrMeta: Record<string, { id: LiveProtocolId; name: string }> = {
    [RAILGUN_WALLET]: { id: 'railgun', name: 'RAILGUN' },
    [PRIVACY_POOLS_ETH]: { id: 'privacy-pools', name: 'Privacy Pools' },
    [TORNADO_ROUTER]: { id: 'tornado-cash', name: 'Tornado Cash' },
  };

  const gasCosts24h: ProtocolGasStat[] = gasRows
    .map((r) => {
      const m = addrMeta[r.address.toLowerCase()];
      if (!m) return null;
      const medGasLimit = Math.round(Number(r.med_gas_limit || 0));
      const medGwei = Number(r.med_gwei || 0);
      const ethCost = (medGasLimit * medGwei) / 1e9;
      return {
        id: m.id,
        name: m.name,
        txs24h: Number(r.txs),
        medianGasLimit: medGasLimit,
        medianGwei: medGwei,
        estUsd: ethCost * latestEth,
      };
    })
    .filter((x): x is ProtocolGasStat => x !== null);

  const value: Bn254ExtendedStats = { available: true, dailyFlows30d, gasCosts24h, sinceAdvisory };
  extendedCache = { expiresAt: Date.now() + 5 * 60_000, value };
  return value;
}
