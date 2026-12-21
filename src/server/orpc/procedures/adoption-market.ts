import { clickhouseConfigured, clickhouseQuery } from '@/lib/clickhouse'
import { prisma } from '@/lib/prisma'
import { STANDARDS, COVERAGE, SIG, type Standard } from '@/data/adoption-standards'
import { getLeaderboard, type Window } from './adoption'

/**
 * Top-25 market view for /adoption: one ranked list of every tracked standard
 * with implementation counts AND a USD figure, both computed so they hold up.
 *
 * Counting fixes vs the older leaderboard path:
 *  • ethereum.logs / erc20_transfers are ReplacingMergeTree with unmerged
 *    duplicate parts (1.0–2.0x). Event counts use uniqExact(block_number,
 *    log_index); tx counts use uniqExact(tx_hash); transfers are read FINAL.
 *
 * USD, per standard (each row says which metric it is):
 *  • ERC-20   net settlement: per (tx, token, account) net inflow over trusted
 *             priced tokens (stablecoins ≈ $1, WETH/stETH × daily ETH price).
 *             Mint/burn excluded; flash loans and router hops net to ~0. Long
 *             windows come from scheduler snapshots (built month by month).
 *  • ERC-4626 priced assets deposited into vaults (transfer into the vault in
 *             the same tx as a Deposit event).
 *  • ERC-4337 gas paid by UserOperations (actualGasCost × ETH price).
 *  • EIP-1559 / 2930 / 7702  execution fees paid by that tx type.
 *  • EIP-4844 blob fees; only for windows that avoid the Dec 2025–Apr 2026
 *             blob-price corruption in the index.
 *  • others   null, with a plain reason.
 */

const N = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : (v as number)
  return Number.isFinite(n) ? n : 0
}

const WINDOW_SQL: Record<Exclude<Window, 'all'>, string> = {
  '24h': 'INTERVAL 1 DAY',
  '7d': 'INTERVAL 7 DAY',
  '30d': 'INTERVAL 30 DAY',
  '365d': 'INTERVAL 365 DAY',
}
const WINDOW_DAYS: Record<Exclude<Window, 'all'>, number> = { '24h': 1, '7d': 7, '30d': 30, '365d': 365 }
const ts = (col: string, w: Window) => (w === 'all' ? '1=1' : `${col} >= now() - ${WINDOW_SQL[w]}`)
const SHORT = (w: Window) => w === '24h' || w === '7d' || w === '30d'
const quote = (xs: string[]) => xs.map((x) => `'${x}'`).join(',')

// ── trusted priced tokens ────────────────────────────────────────────────────
export const PRICED_TOKENS: { address: string; symbol: string; decimals: 6 | 18; peg: 'usd' | 'eth' }[] = [
  { address: '0xdac17f958d2ee523a2206206994597c13d831ec7', symbol: 'USDT', decimals: 6, peg: 'usd' },
  { address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', symbol: 'USDC', decimals: 6, peg: 'usd' },
  { address: '0x6c3ea9036406852006290770bedfcaba0e23a0e8', symbol: 'PYUSD', decimals: 6, peg: 'usd' },
  { address: '0x6b175474e89094c44da98b954eedeac495271d0f', symbol: 'DAI', decimals: 18, peg: 'usd' },
  { address: '0x4c9edd5852cd905f086c759e8383e09bff1e68b3', symbol: 'USDe', decimals: 18, peg: 'usd' },
  { address: '0xdc035d45d973e3ec169d2276ddab16f1e407384f', symbol: 'USDS', decimals: 18, peg: 'usd' },
  { address: '0xc5f0f7b66764f6ec8c8dff7ba683102295e16409', symbol: 'FDUSD', decimals: 18, peg: 'usd' },
  { address: '0x0000000000085d4780b73119b644ae5ecd22b376', symbol: 'TUSD', decimals: 18, peg: 'usd' },
  { address: '0xf939e0a03fb07f59a73314e73794be0e57ac1b4e', symbol: 'crvUSD', decimals: 18, peg: 'usd' },
  { address: '0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f', symbol: 'GHO', decimals: 18, peg: 'usd' },
  { address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', symbol: 'WETH', decimals: 18, peg: 'eth' },
  { address: '0xae7ab96520de3a18e5e111b5eaab095312d7fe84', symbol: 'stETH', decimals: 18, peg: 'eth' },
]
const TOKEN_LIST = quote(PRICED_TOKENS.map((t) => t.address))
const USD6 = quote(PRICED_TOKENS.filter((t) => t.decimals === 6).map((t) => t.address))
const ETH18 = quote(PRICED_TOKENS.filter((t) => t.peg === 'eth').map((t) => t.address))
const AMT = `toFloat64(reinterpretAsUInt256(reverse(unhex(substring(amount_raw, 3)))))`
const ZERO = `'0000000000000000000000000000000000000000'`
// USD value of a raw token amount `x` for token column `tok`, given ETH price `px`.
const usdOf = (x: string, tok: string, px: string) =>
  `multiIf(${tok} IN (${USD6}), ${x}/1e6, ${tok} IN (${ETH18}), ${x}/1e18 * ${px}, ${x}/1e18)`

// ── types ────────────────────────────────────────────────────────────────────
export type UsdMetric = 'net_settlement' | 'vault_deposits' | 'gas_paid' | 'fees_paid' | 'blob_fees'

export type MarketRow = {
  id: string
  eip: string
  name: string
  category: Standard['category']
  kind: 'contract' | 'feature'
  blurb: string
  specUrl: string
  confidence: Standard['confidence']
  evidence: string
  implementations: number | null // contracts within coverage (contract standards only)
  active: number // active contracts (contract) or sending accounts (feature) in window
  activity: number // deduped events / calls / txs in window
  activityUnit: 'events' | 'calls' | 'txs'
  activityApprox: boolean // long windows: event volume from monthly snapshots
  activeBasis: 'window' | 'peak_month'
  usd: number | null
  usdMetric: UsdMetric | null
  usdNote: string | null // why usd is null, or a caveat
  growthPct: number
}

export type MarketToken = { address: string; symbol: string; usd: number; settlements: number }

export type AdoptionMarket = {
  available: boolean
  window: Window
  rows: MarketRow[]
  tokens: MarketToken[]
  /** ERC-20 net settled USD per token symbol over time (daily for short windows, monthly otherwise) */
  settlementSeries: { t: string; tokens: Record<string, number> }[]
  settlementGranularity: 'day' | 'month'
  totals: {
    usdTracked: number // sum of usd across rows that have one
    erc20Settlement: number | null
    settlements: number
    activeContracts: number
    implementations: number
    activeAccounts: number
  }
  countsExact: boolean // true when counts were recomputed with dedup for this window
  /** false when some components failed (ClickHouse busy); clients should retry shortly */
  complete: boolean
  coverage: typeof COVERAGE
  generatedAt: string
}

export const USD_METRIC_LABEL: Record<UsdMetric, string> = {
  net_settlement: 'Net settled',
  vault_deposits: 'Deposited',
  gas_paid: 'Gas paid',
  fees_paid: 'Fees paid',
  blob_fees: 'Blob fees',
}

const NO_USD: Record<string, string> = {
  'erc-721': 'NFT prices need marketplace data',
  'erc-1155': 'Multi-token prices vary per id',
  'erc-1967': 'Proxy pattern; value is counted under the token standard',
  'erc-777': 'Rarely used; not priced',
  'erc-2612': 'Signature approval; no value moves',
  'erc-5192': 'Soulbound tokens carry no price',
  'erc-2309': 'Batch mint signal; not priced',
  'erc-3525': 'Semi-fungible values are issuer-defined',
  'erc-4907': 'Rental metadata; not priced',
  'erc-6551': 'Account creation; not priced',
  'eip-7002': 'Exit requests; fee is negligible',
  'eip-7251': 'Consolidation requests; fee is negligible',
  'eip-4788': 'Beacon root reads; no value moves',
}

// ── snapshots (scheduler-written) ───────────────────────────────────────────
async function readSnapshot<T>(key: string, maxAgeMs = 36 * 3_600_000): Promise<T | null> {
  try {
    const rows = await prisma.$queryRaw<{ payload: unknown; updated_at: Date }[]>`
      SELECT payload, updated_at FROM adoption_snapshots WHERE key = ${key} LIMIT 1`
    const row = rows[0]
    if (!row) return null
    if (maxAgeMs > 0 && Date.now() - new Date(row.updated_at).getTime() > maxAgeMs) return null
    return row.payload as T
  } catch {
    return null
  }
}

// ── USD components ──────────────────────────────────────────────────────────
type Settlement = { total: number; settlements: number; tokens: MarketToken[]; series?: { t: string; tokens: Record<string, number> }[] }

async function monthlySettlement(w: Window): Promise<{ t: string; tokens: Record<string, number> }[]> {
  try {
    const rows = await prisma.$queryRaw<{ key: string; payload: Settlement }[]>`
      SELECT key, payload FROM adoption_snapshots WHERE key LIKE 'usd_settlement_month:%' ORDER BY key`
    const out = rows
      .filter((r) => Array.isArray(r.payload?.tokens))
      .map((r) => ({
        t: r.key.slice('usd_settlement_month:'.length),
        tokens: Object.fromEntries(r.payload.tokens.map((t) => [t.symbol, t.usd])),
      }))
    return w === '365d' ? out.slice(-12) : out
  } catch {
    return []
  }
}

async function erc20Settlement(w: Window): Promise<Settlement | null> {
  if (!SHORT(w)) {
    // 365d / all are too heavy for a request; the scheduler builds them from monthly chunks.
    const snap = await readSnapshot<Settlement>(`usd_settlement:${w}`)
    if (!snap || !Array.isArray(snap.tokens)) return null
    return { ...snap, series: await monthlySettlement(w) }
  }
  const leg = (side: 'from' | 'to', sign: string) => `
    SELECT t.ts AS ts, t.tx_hash, t.token_address, t.${side}_address AS addr, ${sign}t.amt AS delta, p.price_usd AS px
    FROM (SELECT block_timestamp AS ts, tx_hash, token_address, from_address, to_address, toDate(block_timestamp) AS d, ${AMT} AS amt
          FROM ethereum.erc20_transfers FINAL
          WHERE ${ts('block_timestamp', w)} AND token_address IN (${TOKEN_LIST})
            AND from_address != ${ZERO} AND to_address != ${ZERO}) t
    LEFT JOIN blob_lens.eth_daily_price p ON p.date = t.d`
  const bucket = w === '24h' ? 'toStartOfHour(tsx)' : 'toDate(tsx)'
  const rows = await clickhouseQuery<{ token: string; b: string; usd: string; settlements: string }>(
    `SELECT token_address AS token, ${bucket} AS b, sum(${usdOf('net', 'token_address', 'px')}) AS usd, count() AS settlements
     FROM (
       SELECT tx_hash, token_address, addr, sum(delta) AS net, any(px) AS px, any(ts) AS tsx
       FROM (${leg('from', '-')} UNION ALL ${leg('to', '')})
       GROUP BY tx_hash, token_address, addr
       HAVING net > 0
     )
     GROUP BY token, b ORDER BY b`,
    { timeoutMs: 60_000 },
  )
  const sym = (a: string) => PRICED_TOKENS.find((t) => t.address === a)?.symbol ?? a.slice(0, 8)
  const agg = new Map<string, MarketToken>()
  const byT = new Map<string, Record<string, number>>()
  for (const r of rows) {
    const cur = agg.get(r.token) ?? { address: r.token, symbol: sym(r.token), usd: 0, settlements: 0 }
    cur.usd += N(r.usd)
    cur.settlements += N(r.settlements)
    agg.set(r.token, cur)
    const t = String(r.b).slice(0, w === '24h' ? 16 : 10)
    const rec = byT.get(t) ?? {}
    rec[sym(r.token)] = (rec[sym(r.token)] ?? 0) + N(r.usd)
    byT.set(t, rec)
  }
  const tokens = [...agg.values()].sort((a, b) => b.usd - a.usd)
  return {
    total: tokens.reduce((s, t) => s + t.usd, 0),
    settlements: tokens.reduce((s, t) => s + t.settlements, 0),
    tokens,
    series: [...byT.entries()].map(([t, tk]) => ({ t, tokens: tk })),
  }
}

async function vaultDeposits(w: Window): Promise<number | null> {
  if (w === 'all') return null
  const rows = await clickhouseQuery<{ usd: string }>(
    `SELECT sum(${usdOf('t.amt', 't.token_address', 'p.price_usd')}) AS usd
     FROM (SELECT tx_hash, token_address, to_address, toDate(block_timestamp) AS d, ${AMT} AS amt
           FROM ethereum.erc20_transfers FINAL
           WHERE ${ts('block_timestamp', w)} AND token_address IN (${TOKEN_LIST})) t
     INNER JOIN (SELECT DISTINCT tx_hash, substring(address, 3) AS vault FROM ethereum.logs
                 WHERE ${ts('block_timestamp', w)} AND topic0 = '${SIG.ERC4626_DEPOSIT}' AND is_deleted = 0) d
       ON d.tx_hash = t.tx_hash AND d.vault = t.to_address
     LEFT JOIN blob_lens.eth_daily_price p ON p.date = t.d`,
    { timeoutMs: 60_000 },
  )
  return N(rows[0]?.usd)
}

async function userOpGas(w: Window): Promise<number> {
  const rows = await clickhouseQuery<{ usd: string }>(
    `SELECT sum(g / 1e18 * p.price_usd) AS usd
     FROM (SELECT block_number, log_index,
                  any(toFloat64(reinterpretAsUInt256(reverse(unhex(substring(data, 131, 64)))))) AS g,
                  any(toDate(block_timestamp)) AS d
           FROM ethereum.logs
           WHERE ${ts('block_timestamp', w)} AND topic0 = '${SIG.ERC4337_USEROP}' AND is_deleted = 0
           GROUP BY block_number, log_index) l
     LEFT JOIN blob_lens.eth_daily_price p ON p.date = l.d`,
    { timeoutMs: 45_000 },
  )
  return N(rows[0]?.usd)
}

// Execution fees per tx type. Short windows read receipts (deduped by tx_hash);
// 30d and longer read the daily rollup, which is already one row per day/type.
async function feesByType(w: Window): Promise<Map<number, number>> {
  const out = new Map<number, number>()
  if (w === '24h' || w === '7d') {
    const rows = await clickhouseQuery<{ tx_type: string; usd: string }>(
      `SELECT t.tx_type AS tx_type, sum(r.fee * p.price_usd) AS usd
       FROM (SELECT DISTINCT tx_hash, tx_type FROM ethereum.transactions
             WHERE ${ts('block_timestamp', w)} AND is_deleted = 0 AND tx_type IN (1, 2, 4)) t
       INNER JOIN (SELECT tx_hash, any(toDate(block_timestamp)) AS d,
                          any(toFloat64(gas_used) * toFloat64(effective_gas_price)) / 1e18 AS fee
                   FROM ethereum.receipts WHERE ${ts('block_timestamp', w)} AND is_deleted = 0
                   GROUP BY tx_hash) r ON r.tx_hash = t.tx_hash
       LEFT JOIN blob_lens.eth_daily_price p ON p.date = r.d
       GROUP BY t.tx_type`,
      { timeoutMs: 45_000 },
    )
    for (const r of rows) out.set(N(r.tx_type), N(r.usd))
    return out
  }
  const dateCond = w === 'all' ? '1=1' : `s.date > today() - ${WINDOW_DAYS[w]}`
  const rows = await clickhouseQuery<{ tx_type: string; usd: string }>(
    `SELECT s.tx_type AS tx_type, sum(s.fees_eth * p.price_usd) AS usd
     FROM blob_lens.tx_daily_type_stats AS s FINAL
     LEFT JOIN blob_lens.eth_daily_price p ON p.date = s.date
     WHERE ${dateCond} AND s.tx_type IN (1, 2, 4)
     GROUP BY s.tx_type`,
    { timeoutMs: 20_000 },
  )
  for (const r of rows) out.set(N(r.tx_type), N(r.usd))
  return out
}

async function blobFees(w: Window): Promise<number | null> {
  if (!SHORT(w)) return null // blob price is corrupt in the index Dec 2025–Apr 2026
  const rows = await clickhouseQuery<{ usd: string }>(
    `SELECT sum(f * p.price_usd) AS usd
     FROM (SELECT tx_hash, any(toFloat64(blob_gas_used) * toFloat64(blob_gas_price)) / 1e18 AS f,
                  any(toDate(block_timestamp)) AS d
           FROM ethereum.receipts
           WHERE ${ts('block_timestamp', w)} AND blob_gas_used > 0 AND is_deleted = 0
           GROUP BY tx_hash) r
     LEFT JOIN blob_lens.eth_daily_price p ON p.date = r.d`,
    { timeoutMs: 30_000 },
  )
  return N(rows[0]?.usd)
}

// ── deduped counts (short windows) ──────────────────────────────────────────
type Counts = Map<string, { implementations: number | null; active: number; activity: number }>

const EVENT_STDS = STANDARDS.filter((s) => s.detect.kind === 'event') as (Standard & {
  detect: { kind: 'event'; topics: string[] }
})[]
const EVENT_TOPICS = EVENT_STDS.flatMap((s) => s.detect.topics)
const sidSql = () =>
  `multiIf(${EVENT_STDS.map((s) => `topic0 IN (${quote(s.detect.topics)}),'${s.id}'`).join(', ')}, '')`

async function exactCounts(w: Window): Promise<Counts> {
  const out: Counts = new Map()
  const permit = STANDARDS.find((s) => s.detect.kind === 'calldata')
  const sysStds = STANDARDS.filter((s) => s.detect.kind === 'system_contract')
  const sysAddrs = sysStds.map((s) => (s.detect.kind === 'system_contract' ? s.detect.address.toLowerCase() : ''))

  const [evWin, evAll, xfer, split, permitWin, permitAll, txTypes, sys] = await Promise.all([
    clickhouseQuery<{ sid: string; active: string; events: string }>(
      `SELECT ${sidSql()} AS sid, uniqExact(address) AS active, uniqExact(block_number, log_index) AS events
       FROM ethereum.logs WHERE ${ts('block_timestamp', w)} AND topic0 IN (${quote(EVENT_TOPICS)}) AND is_deleted = 0
       GROUP BY sid`,
      { timeoutMs: 45_000 },
    ),
    clickhouseQuery<{ sid: string; contracts: string }>(
      `SELECT ${sidSql()} AS sid, uniqExact(address) AS contracts
       FROM ethereum.contract_events WHERE topic0 IN (${quote(EVENT_TOPICS)}) GROUP BY sid`,
      { timeoutMs: 20_000 },
    ),
    clickhouseQuery<{ is20: string; active: string; events: string }>(
      `SELECT (topic3 IS NULL) AS is20, uniqExact(address) AS active, uniqExact(block_number, log_index) AS events
       FROM ethereum.logs WHERE ${ts('block_timestamp', w)} AND topic0 = '${SIG.TRANSFER}' AND is_deleted = 0
       GROUP BY is20`,
      { timeoutMs: 60_000 },
    ),
    readSnapshot<{ erc20: number; erc721: number }>('alltime_transfer_split', 0),
    permit
      ? clickhouseQuery<{ active: string; calls: string }>(
          `SELECT uniqExact(to_address) AS active, uniqExact(tx_hash) AS calls FROM ethereum.transactions
           WHERE ${ts('block_timestamp', w)} AND startsWith(input, '0xd505accf') AND to_address != '' AND is_deleted = 0`,
          { timeoutMs: 30_000 },
        )
      : Promise.resolve([]),
    readSnapshot<{ contracts: number }>('alltime_calldata:erc-2612', 0),
    clickhouseQuery<{ tx_type: string; accounts: string; txs: string }>(
      `SELECT tx_type, uniqExact(from_address) AS accounts, uniqExact(tx_hash) AS txs FROM ethereum.transactions
       WHERE ${ts('block_timestamp', w)} AND is_deleted = 0 AND tx_type IN (1, 2, 3, 4) GROUP BY tx_type`,
      { timeoutMs: 60_000 },
    ),
    clickhouseQuery<{ to: string; accounts: string; txs: string }>(
      `SELECT to_address AS to, uniqExact(from_address) AS accounts, uniqExact(tx_hash) AS txs FROM ethereum.transactions
       WHERE ${ts('block_timestamp', w)} AND is_deleted = 0 AND to_address IN (${quote(sysAddrs)}) GROUP BY to_address`,
      { timeoutMs: 30_000 },
    ),
  ])

  const allBy = new Map(evAll.map((r) => [r.sid, N(r.contracts)]))
  for (const r of evWin) {
    if (r.sid) out.set(r.sid, { implementations: allBy.get(r.sid) ?? 0, active: N(r.active), activity: N(r.events) })
  }
  for (const s of EVENT_STDS) if (!out.has(s.id)) out.set(s.id, { implementations: allBy.get(s.id) ?? 0, active: 0, activity: 0 })
  for (const r of xfer) {
    const is20 = N(r.is20) === 1
    out.set(is20 ? 'erc-20' : 'erc-721', {
      implementations: split ? N(is20 ? split.erc20 : split.erc721) : null,
      active: N(r.active),
      activity: N(r.events),
    })
  }
  if (permit) {
    out.set(permit.id, {
      implementations: permitAll ? N(permitAll.contracts) : null,
      active: N(permitWin[0]?.active),
      activity: N(permitWin[0]?.calls),
    })
  }
  for (const s of STANDARDS) {
    if (s.detect.kind === 'txtype') {
      const t = s.detect.txType
      const r = txTypes.find((x) => N(x.tx_type) === t)
      out.set(s.id, { implementations: null, active: N(r?.accounts), activity: N(r?.txs) })
    } else if (s.detect.kind === 'system_contract') {
      const a = s.detect.address.toLowerCase()
      const r = sys.find((x) => x.to === a)
      out.set(s.id, { implementations: null, active: N(r?.accounts), activity: N(r?.txs) })
    }
  }
  return out
}

// Long windows (365d / all). Implementations and active contracts are exact
// (contract_events rollup + a single transfer scan); event volume and feature
// accounts come from the monthly trend snapshots, where "active" is the peak
// month rather than a distinct count across the whole window.
async function longCounts(w: Window): Promise<{ counts: Counts; peak: Set<string> }> {
  const counts: Counts = new Map()
  const peak = new Set<string>()
  const lb = await getLeaderboard(w)
  for (const r of lb.rows) counts.set(r.id, { implementations: r.contracts, active: r.active, activity: r.events })
  for (const f of lb.txFeatures) {
    counts.set(f.id, { implementations: null, active: f.accounts, activity: f.txs })
    peak.add(f.id)
  }

  const [evAll, split, xfer] = await Promise.all([
    safe(
      clickhouseQuery<{ sid: string; contracts: string; active: string }>(
        `SELECT ${sidSql()} AS sid, uniqExact(address) AS contracts, uniqExactIf(address, ${ts('last_seen', w)}) AS active
         FROM ethereum.contract_events WHERE topic0 IN (${quote(EVENT_TOPICS)}) GROUP BY sid`,
        { timeoutMs: 20_000 },
      ),
      [],
    ),
    readSnapshot<{ erc20: number; erc721: number }>('alltime_transfer_split', 0),
    w === 'all'
      ? Promise.resolve([])
      : safe(
          clickhouseQuery<{ is20: string; active: string }>(
            `SELECT (topic3 IS NULL) AS is20, uniqExact(address) AS active
             FROM ethereum.logs WHERE ${ts('block_timestamp', w)} AND topic0 = '${SIG.TRANSFER}' AND is_deleted = 0
             GROUP BY is20`,
            { timeoutMs: 60_000 },
          ),
          [],
        ),
  ])
  for (const r of evAll) {
    if (!r.sid) continue
    const prev = counts.get(r.sid)
    counts.set(r.sid, { implementations: N(r.contracts), active: N(r.active), activity: prev?.activity ?? 0 })
  }
  for (const id of ['erc-20', 'erc-721'] as const) {
    const prev = counts.get(id)
    const impl = split ? N(id === 'erc-20' ? split.erc20 : split.erc721) : (prev?.implementations ?? null)
    const x = xfer.find((r) => (N(r.is20) === 1) === (id === 'erc-20'))
    const active = w === 'all' ? (impl ?? 0) : x ? N(x.active) : (prev?.active ?? 0)
    if (w !== 'all' && !x) peak.add(id)
    counts.set(id, { implementations: impl, active, activity: prev?.activity ?? 0 })
  }
  if (!evAll.length) for (const s of EVENT_STDS) peak.add(s.id)
  peak.add('erc-2612')
  return { counts, peak }
}

// ── assemble ────────────────────────────────────────────────────────────────
const MARKET_TTL_MS = 30 * 60_000
const marketCache = new Map<Window, { at: number; ttl: number; data: AdoptionMarket }>()
const marketInFlight = new Map<Window, Promise<AdoptionMarket>>()

const safe = <T>(p: Promise<T>, fallback: T, label = ''): Promise<T> =>
  p.catch((e) => {
    if (label) console.warn(`[adoption.market] ${label} failed:`, e instanceof Error ? e.message.slice(0, 200) : e)
    return fallback
  })

// Partial results (a component timed out) are served but cached only briefly,
// so a transient ClickHouse timeout does not stick for half an hour.
const PARTIAL_TTL_MS = 90_000

async function computeMarket(w: Window): Promise<{ data: AdoptionMarket; complete: boolean }> {
  const generatedAt = new Date().toISOString()
  if (!clickhouseConfigured()) {
    return {
      complete: false,
      data: {
        available: false, window: w, rows: [], tokens: [], countsExact: false, complete: true, settlementSeries: [], settlementGranularity: 'day', coverage: COVERAGE, generatedAt,
        totals: { usdTracked: 0, erc20Settlement: null, settlements: 0, activeContracts: 0, implementations: 0, activeAccounts: 0 },
      },
    }
  }

  const exact = SHORT(w)
  // Two batches keep ClickHouse concurrency modest (a single burst of ~14
  // heavy scans was timing out on ba-data).
  const [countsRes, growthLb] = await Promise.all([
    exact ? safe(exactCounts(w), null, 'counts') : Promise.resolve(null),
    // growth comes from monthly trend snapshots; the 30d leaderboard carries it cheaply
    safe(getLeaderboard(exact ? '30d' : w), null, 'leaderboard'),
  ])
  const [settlement, vault, gas, fees, blobs] = await Promise.all([
    safe(erc20Settlement(w), null, 'settlement'),
    safe(vaultDeposits(w), null, 'vault'),
    safe(userOpGas(w), null, 'userop'),
    safe(feesByType(w), new Map<number, number>(), 'fees'),
    safe(blobFees(w), null, 'blob'),
  ])

  let counts: Counts
  let peak = new Set<string>()
  if (countsRes) counts = countsRes
  else {
    const long = await longCounts(w)
    counts = long.counts
    peak = long.peak
  }
  const countsExact = exact && countsRes !== null

  const growth = new Map<string, number>()
  for (const r of growthLb?.rows ?? []) growth.set(r.id, r.growthPct)

  const rows: MarketRow[] = STANDARDS.map((s) => {
    const c = counts.get(s.id) ?? { implementations: null, active: 0, activity: 0 }
    const isFeature = s.detect.kind === 'txtype' || s.detect.kind === 'system_contract'
    let usd: number | null = null
    let usdMetric: UsdMetric | null = null
    let usdNote: string | null = NO_USD[s.id] ?? null

    if (s.id === 'erc-20') {
      usdMetric = 'net_settlement'
      usd = settlement ? settlement.total : null
      usdNote = settlement ? null : 'Long-window history is being backfilled'
    } else if (s.id === 'erc-4626') {
      usdMetric = 'vault_deposits'
      usd = vault
      usdNote = vault === null ? 'All-time deposits are too heavy to scan live' : null
    } else if (s.id === 'erc-4337') {
      usdMetric = 'gas_paid'
      usd = gas
      usdNote = null
    } else if (s.detect.kind === 'txtype' && s.detect.txType !== 3) {
      usdMetric = 'fees_paid'
      usd = fees.get(s.detect.txType) ?? null
      usdNote = null
    } else if (s.id === 'eip-4844') {
      usdMetric = 'blob_fees'
      usd = blobs
      usdNote = blobs === null ? 'Blob price data has a gap (Dec 2025 to Apr 2026)' : null
    }

    return {
      id: s.id,
      eip: s.eip,
      name: s.name,
      category: s.category,
      kind: isFeature ? 'feature' : 'contract',
      blurb: s.blurb,
      specUrl: s.specUrl,
      confidence: s.confidence,
      evidence: s.evidence,
      implementations: isFeature ? null : c.implementations,
      active: c.active,
      activity: c.activity,
      activityUnit: s.detect.kind === 'calldata' ? 'calls' : isFeature ? 'txs' : 'events',
      activityApprox: !countsExact,
      activeBasis: peak.has(s.id) ? 'peak_month' : 'window',
      usd,
      usdMetric,
      usdNote,
      growthPct: growth.get(s.id) ?? 0,
    }
  })

  // Default ranking: active implementations (contracts or accounts). Rows with
  // no measurable activity (e.g. EIP-4788, read via system calls, not txs) are
  // left out rather than shown as a misleading zero.
  rows.sort((a, b) => b.active - a.active)
  const ranked = rows.filter((r) => r.active > 0 || r.activity > 0)

  const contractRows = rows.filter((r) => r.kind === 'contract')
  const featureRows = rows.filter((r) => r.kind === 'feature')
  const data: AdoptionMarket = {
    available: rows.some((r) => r.active > 0),
    window: w,
    rows: ranked.slice(0, 25),
    tokens: settlement?.tokens ?? [],
    settlementSeries: settlement?.series ?? [],
    settlementGranularity: SHORT(w) ? 'day' : 'month',
    totals: {
      usdTracked: rows.reduce((s, r) => s + (r.usd ?? 0), 0),
      erc20Settlement: settlement ? settlement.total : null,
      settlements: settlement?.settlements ?? 0,
      activeContracts: contractRows.reduce((s, r) => s + r.active, 0),
      implementations: contractRows.reduce((s, r) => s + (r.implementations ?? 0), 0),
      activeAccounts: featureRows.find((r) => r.id === 'eip-1559')?.active ?? 0,
    },
    countsExact,
    complete: false,
    coverage: COVERAGE,
    generatedAt,
  }
  // complete = every component that should exist for this window came back
  const complete = !exact || (countsRes !== null && settlement !== null)
  data.complete = complete
  return { data, complete }
}

export async function getMarket(w: Window): Promise<AdoptionMarket> {
  const hit = marketCache.get(w)
  if (hit && Date.now() - hit.at < hit.ttl) return hit.data
  const pending = marketInFlight.get(w)
  if (pending) return pending
  const run = computeMarket(w)
    .then(({ data, complete }) => {
      if (data.available) {
        const prev = marketCache.get(w)
        // never replace a complete result with a partial one
        if (complete || !prev) marketCache.set(w, { at: Date.now(), ttl: complete ? MARKET_TTL_MS : PARTIAL_TTL_MS, data })
        else marketCache.set(w, { ...prev, at: Date.now() - prev.ttl + PARTIAL_TTL_MS })
        if (!complete && prev) return prev.data
      }
      return data
    })
    .finally(() => marketInFlight.delete(w))
  marketInFlight.set(w, run)
  // Serve a stale copy instantly while the refresh runs.
  if (hit) return hit.data
  return run
}
