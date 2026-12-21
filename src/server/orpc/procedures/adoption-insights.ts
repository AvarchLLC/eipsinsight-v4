import { clickhouseConfigured, clickhouseQuery } from '@/lib/clickhouse'
import { prisma } from '@/lib/prisma'
import { STANDARDS, SIG, type Standard } from '@/data/adoption-standards'
import { CONTRACT_LABELS, type ContractCategory, type InferredCategory } from '@/data/contract-labels'
import type { Window } from './adoption'

/**
 * Chart data for /adoption beyond the leaderboard:
 *  • topContracts  — busiest contracts by transactions, split by tx type, with
 *                    the standards each one emits and a curated app label
 *  • txTypeSeries  — how transactions are sent over time (legacy / 2930 / 1559 / 4844 / 7702)
 *  • standardSeries — per-standard activity series, each on its own scale (sparklines)
 *  • combos        — which standards active contracts implement together
 *  • usage         — distinct active contracts, and how many see real usage
 * All counts deduplicated (uniqExact on log / tx identity).
 */

const N = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : (v as number)
  return Number.isFinite(n) ? n : 0
}
const quote = (xs: string[]) => xs.map((x) => `'${x}'`).join(',')
const SHORT = (w: Window) => w === '24h' || w === '7d' || w === '30d'
const INTERVAL: Record<Exclude<Window, 'all'>, string> = {
  '24h': 'INTERVAL 1 DAY',
  '7d': 'INTERVAL 7 DAY',
  '30d': 'INTERVAL 30 DAY',
  '365d': 'INTERVAL 365 DAY',
}
const since = (col: string, w: Window) => (w === 'all' ? '1=1' : `${col} >= now() - ${INTERVAL[w]}`)

export const TX_TYPES = [
  { type: 0, key: 'legacy', label: 'Legacy (type 0)', eip: 'Pre-2718' },
  { type: 1, key: 'accessList', label: 'Access list (EIP-2930)', eip: 'EIP-2930' },
  { type: 2, key: 'dynamicFee', label: 'Dynamic fee (EIP-1559)', eip: 'EIP-1559' },
  { type: 3, key: 'blob', label: 'Blob (EIP-4844)', eip: 'EIP-4844' },
  { type: 4, key: 'setCode', label: 'Set code (EIP-7702)', eip: 'EIP-7702' },
] as const
export type TxMix = { legacy: number; accessList: number; dynamicFee: number; blob: number; setCode: number }
const emptyMix = (): TxMix => ({ legacy: 0, accessList: 0, dynamicFee: 0, blob: 0, setCode: 0 })

export type TopContract = {
  address: string
  name: string | null
  app: string | null
  category: ContractCategory | InferredCategory
  /** how the label was obtained: curated list, or inferred from a verified name + call pattern */
  labelSource: 'curated' | 'inferred' | null
  /** Sourcify-verified contract name and most-called function, for uncurated contracts */
  inferred: { verifiedName: string | null; topCall: string | null } | null
  txs: number
  senders: number
  mix: TxMix
  standards: string[] // standard ids detected from emitted events
  emitsEvents: boolean
}

export type AppUsage = { app: string; category: ContractCategory; contracts: number; txs: number; senders: number }

export type StandardSeries = {
  id: string
  eip: string
  name: string
  family: 'Tokens' | 'Accounts & vaults' | 'Proxies & extensions' | 'Protocol features'
  unit: string
  points: { t: string; v: number }[]
}

export type AdoptionInsights = {
  available: boolean
  window: Window
  contractsWindow: Window // top contracts use 30d for long windows (a 1y scan is too heavy live)
  topContracts: TopContract[]
  /** tx counts per type, plus execution fees paid per type in USD */
  txTypeSeries: { t: string; mix: TxMix; fees: TxMix }[]
  txTypeGranularity: 'day' | 'month'
  standardSeries: StandardSeries[]
  seriesGranularity: 'day' | 'month'
  combos: { standards: string[]; contracts: number }[]
  /** usage per curated app, summed over its known contracts (contractsWindow) */
  apps: AppUsage[]
  /** false when some parts failed (ClickHouse busy); clients should retry shortly */
  complete: boolean
  usage: { distinctActive: number; distinctAllTime: number; withRealUsage: number | null; realUsageThreshold: number; tinyShare: number | null }
  generatedAt: string
}

// ── standard → family ────────────────────────────────────────────────────────
const FAMILY: Record<string, StandardSeries['family']> = {
  'erc-20': 'Tokens',
  'erc-721': 'Tokens',
  'erc-1155': 'Tokens',
  'erc-777': 'Tokens',
  'erc-5192': 'Tokens',
  'erc-2309': 'Tokens',
  'erc-3525': 'Tokens',
  'erc-4907': 'Tokens',
  'erc-2612': 'Tokens',
  'erc-4626': 'Accounts & vaults',
  'erc-4337': 'Accounts & vaults',
  'erc-6551': 'Accounts & vaults',
  'erc-1967': 'Proxies & extensions',
}
const familyOf = (s: Standard): StandardSeries['family'] =>
  s.detect.kind === 'txtype' || s.detect.kind === 'system_contract' ? 'Protocol features' : (FAMILY[s.id] ?? 'Proxies & extensions')

const EVENT_STDS = STANDARDS.filter((s) => s.detect.kind === 'event') as (Standard & {
  detect: { kind: 'event'; topics: string[] }
})[]
const EVENT_TOPICS = EVENT_STDS.flatMap((s) => s.detect.topics)
const ALL_TOPICS = [SIG.TRANSFER, ...EVENT_TOPICS]
// Transfer is shared by ERC-20 and ERC-721; contract_events has no topic3, so it is 'token' here.
const sidOfTopic = () =>
  `multiIf(topic0 = '${SIG.TRANSFER}', 'token', ${EVENT_STDS.map((s) => `topic0 IN (${quote(s.detect.topics)}), '${s.id}'`).join(', ')}, '')`

async function readSnapshot<T>(key: string): Promise<T | null> {
  try {
    const rows = await prisma.$queryRaw<{ payload: unknown }[]>`
      SELECT payload FROM adoption_snapshots WHERE key = ${key} LIMIT 1`
    return (rows[0]?.payload as T) ?? null
  } catch {
    return null
  }
}

// ── parts ────────────────────────────────────────────────────────────────────
async function topContracts(w: Window): Promise<TopContract[]> {
  // Stage 1: cheap candidate pick. count() over-counts ReplacingMergeTree
  // duplicates (~1.3x) but evenly enough to rank. Mostly-plain ETH transfers
  // mean a wallet (exchange deposit/hot wallet), not a contract.
  const cands = await clickhouseQuery<{ a: string }>(
    `SELECT to_address AS a FROM ethereum.transactions
     WHERE ${since('block_timestamp', w)} AND is_deleted = 0 AND to_address != ''
     GROUP BY to_address HAVING countIf(length(input) > 10) * 2 >= count()
     ORDER BY count() DESC LIMIT 30`,
    { timeoutMs: 45_000 },
  )
  if (!cands.length) return []
  // Stage 2: exact, deduplicated numbers for the candidates only.
  const rows = await clickhouseQuery<{
    a: string; txs: string; senders: string; t0: string; t1: string; t2: string; t3: string; t4: string
  }>(
    `SELECT to_address AS a, uniqExact(tx_hash) AS txs, uniqExact(from_address) AS senders,
            uniqExactIf(tx_hash, tx_type = 0) AS t0, uniqExactIf(tx_hash, tx_type = 1) AS t1,
            uniqExactIf(tx_hash, tx_type = 2) AS t2, uniqExactIf(tx_hash, tx_type = 3) AS t3,
            uniqExactIf(tx_hash, tx_type = 4) AS t4
     FROM ethereum.transactions
     WHERE ${since('block_timestamp', w)} AND is_deleted = 0 AND to_address IN (${quote(cands.map((c) => c.a))})
     GROUP BY to_address ORDER BY txs DESC LIMIT 15`,
    { timeoutMs: 45_000 },
  )
  const addrs = rows.map((r) => r.a)
  const ev = addrs.length
    ? await clickhouseQuery<{ address: string; topic0: string }>(
        `SELECT address, topic0 FROM ethereum.contract_events WHERE address IN (${quote(addrs)})`,
        { timeoutMs: 20_000 },
      )
    : []
  const topicsBy = new Map<string, Set<string>>()
  for (const e of ev) {
    if (!topicsBy.has(e.address)) topicsBy.set(e.address, new Set())
    topicsBy.get(e.address)!.add(e.topic0)
  }
  return rows.map((r) => {
    const topics = topicsBy.get(r.a) ?? new Set<string>()
    const standards = EVENT_STDS.filter((s) => s.detect.topics.some((t) => topics.has(t))).map((s) => s.id)
    if (topics.has(SIG.TRANSFER)) standards.unshift('token')
    const label = CONTRACT_LABELS[r.a]
    return {
      address: r.a,
      name: label?.name ?? null,
      app: label?.app ?? null,
      category: label?.category ?? 'Unlabeled',
      labelSource: label ? ('curated' as const) : null,
      inferred: null,
      txs: N(r.txs),
      senders: N(r.senders),
      mix: { legacy: N(r.t0), accessList: N(r.t1), dynamicFee: N(r.t2), blob: N(r.t3), setCode: N(r.t4) },
      standards,
      emitsEvents: topics.size > 0,
    }
  })
}

// blob_lens.tx_daily_type_stats over-counts some days (the rollup job sometimes
// counts unmerged duplicate rows: 2026-12-18 reads 5.98M vs 1.98M on chain).
// Days far above their neighbours are recounted exactly from ethereum.transactions;
// their fees are scaled by the same per-type correction.
const SPIKE_RATIO = 1.5
async function txTypeSeries(w: Window): Promise<{ series: AdoptionInsights['txTypeSeries']; gran: 'day' | 'month' }> {
  const monthly = w === '365d' || w === 'all'
  const days = w === '24h' || w === '7d' ? 30 : w === '30d' ? 90 : 365
  const cond = w === 'all' ? '1=1' : `s.date > today() - ${days}`
  const rows = await clickhouseQuery<{ t: string; tx_type: string; n: string; usd: string }>(
    `SELECT s.date AS t, s.tx_type AS tx_type, sum(s.tx_count) AS n, sum(s.fees_eth * p.price_usd) AS usd
     FROM blob_lens.tx_daily_type_stats AS s FINAL
     LEFT JOIN blob_lens.eth_daily_price p ON p.date = s.date
     WHERE ${cond} AND s.date < today()
     GROUP BY t, tx_type ORDER BY t`,
    { timeoutMs: 20_000 },
  )
  const keyOf = (txType: unknown) => TX_TYPES.find((x) => x.type === N(txType))?.key
  const daily = new Map<string, { mix: TxMix; fees: TxMix }>()
  for (const r of rows) {
    const t = String(r.t).slice(0, 10)
    const k = keyOf(r.tx_type)
    if (!k) continue
    if (!daily.has(t)) daily.set(t, { mix: emptyMix(), fees: emptyMix() })
    daily.get(t)!.mix[k] += N(r.n)
    daily.get(t)!.fees[k] += N(r.usd)
  }

  // find inflated days against a ±7 day median
  const dayList = [...daily.keys()].sort()
  const total = (m: TxMix) => m.legacy + m.accessList + m.dynamicFee + m.blob + m.setCode
  const totals = dayList.map((d) => total(daily.get(d)!.mix))
  const spikes: string[] = []
  const medianAround = (i: number) => {
    const win = totals.slice(Math.max(0, i - 7), i + 8).filter((_, j) => Math.max(0, i - 7) + j !== i).sort((x, y) => x - y)
    return win.length ? win[Math.floor(win.length / 2)] : totals[i]
  }
  totals.forEach((n, i) => {
    if (n > SPIKE_RATIO * medianAround(i)) spikes.push(dayList[i])
  })
  if (spikes.length) {
    const fixed = await clickhouseQuery<{ d: string; tx_type: string; n: string }>(
      `SELECT toDate(block_timestamp) AS d, tx_type, uniqExact(tx_hash) AS n FROM ethereum.transactions
       WHERE toDate(block_timestamp) IN (${quote(spikes)}) AND is_deleted = 0
       GROUP BY d, tx_type`,
      { timeoutMs: 45_000 },
    ).catch(() => null)
    for (const d of spikes) {
      const cur = daily.get(d)!
      const real = emptyMix()
      if (fixed) {
        for (const r of fixed) if (String(r.d).slice(0, 10) === d && keyOf(r.tx_type)) real[keyOf(r.tx_type)!] += N(r.n)
      }
      const i = dayList.indexOf(d)
      // recount unavailable: fall back to the neighbourhood median, split by this day's mix
      const scaleAll = total(real) > 0 ? null : medianAround(i) / Math.max(1, totals[i])
      for (const t of TX_TYPES) {
        const k = t.key
        const n = scaleAll == null ? real[k] : cur.mix[k] * scaleAll
        const ratio = cur.mix[k] > 0 ? n / cur.mix[k] : 0
        cur.fees[k] *= Math.min(1, ratio)
        cur.mix[k] = Math.round(n)
      }
    }
  }

  if (!monthly) return { series: dayList.map((t) => ({ t, ...daily.get(t)! })), gran: 'day' }
  const by = new Map<string, { mix: TxMix; fees: TxMix }>()
  for (const d of dayList) {
    const m = d.slice(0, 7)
    if (!by.has(m)) by.set(m, { mix: emptyMix(), fees: emptyMix() })
    for (const t of TX_TYPES) {
      by.get(m)!.mix[t.key] += daily.get(d)!.mix[t.key]
      by.get(m)!.fees[t.key] += daily.get(d)!.fees[t.key]
    }
  }
  return { series: [...by.entries()].map(([t, v]) => ({ t, ...v })), gran: 'month' }
}

// ── automatic labels for uncurated contracts ────────────────────────────────
// Sourcify (verified source name) and the OpenChain signature database (4-byte
// selector names) are public and keyless. Only addresses/selectors are sent.
const LOOKUP_TTL = 7 * 86_400_000
const nameCache = new Map<string, { at: number; v: string | null }>()
const selCache = new Map<string, { at: number; v: string | null }>()

async function fetchJson(url: string, ms = 4000): Promise<unknown> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    const res = await fetch(url, { signal: ctl.signal, cache: 'no-store' })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(t)
  }
}

async function verifiedName(address: string): Promise<string | null> {
  const hit = nameCache.get(address)
  if (hit && Date.now() - hit.at < LOOKUP_TTL) return hit.v
  try {
    const d = (await fetchJson(`https://sourcify.dev/server/v2/contract/1/${address}?fields=compilation`)) as
      | { compilation?: { name?: string } }
      | null
    const v = d?.compilation?.name ?? null
    nameCache.set(address, { at: Date.now(), v })
    return v
  } catch {
    return null // transient: retry next time
  }
}

async function selectorNames(sels: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>()
  const todo = sels.filter((s) => {
    const hit = selCache.get(s)
    if (hit && Date.now() - hit.at < LOOKUP_TTL) {
      out.set(s, hit.v)
      return false
    }
    return true
  })
  if (todo.length) {
    try {
      const d = (await fetchJson(
        `https://api.openchain.xyz/signature-database/v1/lookup?function=${todo.join(',')}&filter=true`,
      )) as { result?: { function?: Record<string, { name: string }[] | null> } } | null
      for (const s of todo) {
        const name = d?.result?.function?.[s]?.[0]?.name ?? null
        // "swap(uint256,address)" -> "swap"; drop vanity/obfuscated names
        const clean = name ? name.split('(')[0] : null
        const v = clean && !/_[A-Za-z0-9]{5,}$/.test(clean) && !/^f_[0-9a-f]+/.test(clean) ? clean : null
        selCache.set(s, { at: Date.now(), v })
        out.set(s, v)
      }
    } catch {
      /* leave unresolved */
    }
  }
  return out
}

function inferCategory(senders: number, name: string | null, call: string | null, sel: string | null): InferredCategory {
  const t = `${name ?? ''} ${call ?? ''}`.toLowerCase()
  if (/oracle|pricefeed|aggregator/.test(t)) return 'Oracle'
  if (/bridge|depositor|depository|portal|inbox|deposit(native|erc20)/.test(t)) return 'Bridge'
  if (senders < 1000) {
    if (/swap|arb|bot|flash|liquidat|fulfill/.test(t) || name === 'Router' || sel === '0x00000000') return 'Trading bot'
    return 'Bot or relayer'
  }
  if (/router/.test(t)) return 'Router'
  if (/proxy/.test(t)) return 'Proxy'
  return 'Unlabeled'
}

async function enrichTop(rows: TopContract[], w: Window): Promise<TopContract[]> {
  const todo = rows.filter((r) => !r.labelSource)
  if (!todo.length) return rows
  const [names, sels] = await Promise.all([
    Promise.all(todo.map((r) => verifiedName(r.address))),
    clickhouseQuery<{ a: string; sel: string }>(
      `SELECT to_address AS a, argMax(sel, n) AS sel FROM (
         SELECT to_address, substring(input, 1, 10) AS sel, count() AS n FROM ethereum.transactions
         WHERE block_timestamp >= now() - INTERVAL ${w === '24h' ? '1 DAY' : '2 DAY'} AND is_deleted = 0
           AND to_address IN (${quote(todo.map((r) => r.address))}) AND length(input) >= 10
         GROUP BY to_address, sel)
       GROUP BY to_address`,
      { timeoutMs: 20_000 },
    ).catch(() => [] as { a: string; sel: string }[]),
  ])
  const selBy = new Map(sels.map((x) => [x.a, x.sel]))
  const selNames = await selectorNames([...new Set(sels.map((x) => x.sel))])
  const nameBy = new Map(todo.map((r, i) => [r.address, names[i]]))
  return rows.map((r) => {
    if (r.labelSource) return r
    const vn = nameBy.get(r.address) ?? null
    const sel = selBy.get(r.address) ?? null
    const call = sel ? (selNames.get(sel) ?? null) : null
    const category = inferCategory(r.senders, vn, call, sel)
    return {
      ...r,
      category,
      labelSource: vn || call || category !== 'Unlabeled' ? ('inferred' as const) : null,
      inferred: { verifiedName: vn, topCall: call },
    }
  })
}

// ── apps: usage per curated app ─────────────────────────────────────────────
async function appUsage(w: Window): Promise<AppUsage[]> {
  const addrs = Object.keys(CONTRACT_LABELS)
  const apps = addrs.map((a) => CONTRACT_LABELS[a].app.replace(/'/g, ''))
  const rows = await clickhouseQuery<{ app: string; txs: string; senders: string }>(
    `SELECT transform(to_address, [${quote(addrs)}], [${quote(apps)}], '') AS app,
            uniqExact(tx_hash) AS txs, uniqExact(from_address) AS senders
     FROM ethereum.transactions
     WHERE ${since('block_timestamp', w)} AND is_deleted = 0 AND to_address IN (${quote(addrs)})
     GROUP BY app`,
    { timeoutMs: 45_000 },
  )
  const meta = new Map<string, { category: ContractCategory; contracts: number }>()
  for (const l of Object.values(CONTRACT_LABELS)) {
    const m = meta.get(l.app)
    // an app's category is its most "app-like" contract: prefer anything over Infrastructure/Token
    meta.set(l.app, { category: m && m.category !== 'Infrastructure' ? m.category : l.category, contracts: (m?.contracts ?? 0) + 1 })
  }
  return rows
    .filter((r) => r.app)
    .map((r) => ({ app: r.app, category: meta.get(r.app)?.category ?? 'Infrastructure', contracts: meta.get(r.app)?.contracts ?? 1, txs: N(r.txs), senders: N(r.senders) }))
    .sort((a, b) => b.txs - a.txs)
}

async function standardSeries(w: Window): Promise<{ series: StandardSeries[]; gran: 'day' | 'month' }> {
  const base = (s: Standard): Omit<StandardSeries, 'points'> => ({
    id: s.id,
    eip: s.eip,
    name: s.name,
    family: familyOf(s),
    unit: s.detect.kind === 'txtype' || s.detect.kind === 'system_contract' ? 'txs' : s.detect.kind === 'calldata' ? 'calls' : 'events',
  })

  if (!SHORT(w)) {
    // long windows: monthly series from the scheduler's trend snapshots
    const series = await Promise.all(
      STANDARDS.map(async (s) => {
        const snap = await readSnapshot<{ series: { month: string; events: number }[] }>(`trend:${s.id}`)
        const pts = (snap?.series ?? []).slice(0, -1) // drop partial current month
        const sliced = w === '365d' ? pts.slice(-12) : pts
        return { ...base(s), points: sliced.map((p) => ({ t: p.month, v: N(p.events) })) }
      }),
    )
    return { series: series.filter((s) => s.points.some((p) => p.v > 0)), gran: 'month' }
  }

  // short windows: daily, last 30 days (enough points for a readable line)
  const range = `block_timestamp >= today() - 30 AND block_timestamp < today()`
  const [ev, xfer, tx] = await Promise.all([
    clickhouseQuery<{ sid: string; d: string; n: string }>(
      `SELECT multiIf(${EVENT_STDS.map((s) => `topic0 IN (${quote(s.detect.topics)}), '${s.id}'`).join(', ')}, '') AS sid,
              toDate(block_timestamp) AS d, uniqExact(block_number, log_index) AS n
       FROM ethereum.logs WHERE ${range} AND topic0 IN (${quote(EVENT_TOPICS)}) AND is_deleted = 0
       GROUP BY sid, d`,
      { timeoutMs: 45_000 },
    ),
    clickhouseQuery<{ is20: string; d: string; n: string }>(
      `SELECT (topic3 IS NULL) AS is20, toDate(block_timestamp) AS d, uniqExact(block_number, log_index) AS n
       FROM ethereum.logs WHERE ${range} AND topic0 = '${SIG.TRANSFER}' AND is_deleted = 0
       GROUP BY is20, d`,
      { timeoutMs: 60_000 },
    ),
    clickhouseQuery<{ date: string; tx_type: string; n: string }>(
      `SELECT date, tx_type, sum(tx_count) AS n FROM blob_lens.tx_daily_type_stats FINAL
       WHERE date >= today() - 30 AND date < today() GROUP BY date, tx_type`,
      { timeoutMs: 20_000 },
    ),
  ])
  const pts = new Map<string, Map<string, number>>()
  const put = (id: string, d: string, v: number) => {
    if (!pts.has(id)) pts.set(id, new Map())
    pts.get(id)!.set(String(d).slice(0, 10), v)
  }
  for (const r of ev) if (r.sid) put(r.sid, r.d, N(r.n))
  for (const r of xfer) put(N(r.is20) === 1 ? 'erc-20' : 'erc-721', r.d, N(r.n))
  for (const r of tx) {
    const s = STANDARDS.find((x) => x.detect.kind === 'txtype' && x.detect.txType === N(r.tx_type))
    if (s) put(s.id, r.date, N(r.n))
  }
  const days: string[] = []
  const today = new Date()
  for (let i = 30; i >= 1; i--) days.push(new Date(today.getTime() - i * 86_400_000).toISOString().slice(0, 10))
  const series = STANDARDS.filter((s) => pts.has(s.id)).map((s) => ({
    ...base(s),
    points: days.map((d) => ({ t: d, v: pts.get(s.id)!.get(d) ?? 0 })),
  }))
  return { series: series.filter((s) => s.points.some((p) => p.v > 0)), gran: 'day' }
}

async function combos(w: Window): Promise<AdoptionInsights['combos']> {
  // Standards per contract over all time, for contracts active in the window.
  const rows = await clickhouseQuery<{ combo: string; n: string }>(
    `SELECT arrayStringConcat(arraySort(sids), '+') AS combo, count() AS n
     FROM (
       SELECT address, groupUniqArray(${sidOfTopic()}) AS sids, max(last_seen) AS last
       FROM ethereum.contract_events WHERE topic0 IN (${quote(ALL_TOPICS)})
       GROUP BY address
       HAVING ${since('last', w)}
     )
     GROUP BY combo ORDER BY n DESC LIMIT 12`,
    { timeoutMs: 30_000 },
  )
  return rows.map((r) => ({ standards: r.combo.split('+').filter(Boolean), contracts: N(r.n) }))
}

const REAL_USAGE = 100
async function usage(w: Window): Promise<AdoptionInsights['usage']> {
  const [distinct, real] = await Promise.all([
    clickhouseQuery<{ n: string; all: string }>(
      `SELECT uniqExactIf(address, ${since('last_seen', w)}) AS n, uniqExact(address) AS all
       FROM ethereum.contract_events WHERE topic0 IN (${quote(ALL_TOPICS)})`,
      { timeoutMs: 20_000 },
    ),
    SHORT(w)
      ? clickhouseQuery<{ real: string; tiny: string; total: string }>(
          `SELECT countIf(n >= ${REAL_USAGE}) AS real, countIf(n < 10) AS tiny, count() AS total FROM (
             SELECT address, uniqExact(block_number, log_index) AS n FROM ethereum.logs
             WHERE ${since('block_timestamp', w)} AND topic0 IN (${quote(ALL_TOPICS)}) AND is_deleted = 0
             GROUP BY address)`,
          { timeoutMs: 60_000 },
        )
      : Promise.resolve(null),
  ])
  const total = real ? N(real[0]?.total) : 0
  return {
    distinctActive: N(distinct[0]?.n),
    distinctAllTime: N(distinct[0]?.all),
    withRealUsage: real ? N(real[0]?.real) : null,
    realUsageThreshold: REAL_USAGE,
    tinyShare: real && total ? N(real[0]?.tiny) / total : null,
  }
}

// ── assemble + cache ────────────────────────────────────────────────────────
const TTL = 30 * 60_000
const cache = new Map<Window, { at: number; data: AdoptionInsights }>()
const inflight = new Map<Window, Promise<AdoptionInsights>>()
const safe = <T>(p: Promise<T>, fb: T, label: string): Promise<T> =>
  p.catch((e) => {
    console.warn(`[adoption.insights] ${label} failed:`, e instanceof Error ? e.message.slice(0, 200) : e)
    return fb
  })

async function compute(w: Window): Promise<AdoptionInsights> {
  const cw: Window = SHORT(w) ? w : '30d'
  const generatedAt = new Date().toISOString()
  if (!clickhouseConfigured()) {
    return {
      available: false, window: w, contractsWindow: cw, topContracts: [], txTypeSeries: [], txTypeGranularity: 'day',
      standardSeries: [], seriesGranularity: 'day', combos: [], apps: [], complete: true,
      usage: { distinctActive: 0, distinctAllTime: 0, withRealUsage: null, realUsageThreshold: REAL_USAGE, tinyShare: null }, generatedAt,
    }
  }
  // Small batches: ClickHouse is shared with live trackers, and a burst of
  // heavy scans makes everything time out together.
  const [top, use] = await Promise.all([
    safe(topContracts(cw), [], 'topContracts'),
    safe(usage(w), { distinctActive: 0, distinctAllTime: 0, withRealUsage: null, realUsageThreshold: REAL_USAGE, tinyShare: null }, 'usage'),
  ])
  const [tt, cb, enriched] = await Promise.all([
    safe(txTypeSeries(w), { series: [], gran: 'day' as const }, 'txTypeSeries'),
    safe(combos(w), [], 'combos'),
    safe(enrichTop(top, cw), top, 'enrichTop'),
  ])
  const [ss, apps] = await Promise.all([
    safe(standardSeries(w), { series: [], gran: 'day' as const }, 'standardSeries'),
    safe(appUsage(cw), [], 'apps'),
  ])
  return {
    available: top.length > 0 || tt.series.length > 0,
    window: w,
    contractsWindow: cw,
    topContracts: enriched,
    txTypeSeries: tt.series,
    txTypeGranularity: tt.gran,
    standardSeries: ss.series,
    seriesGranularity: ss.gran,
    combos: cb,
    apps,
    usage: use,
    complete: top.length > 0 && apps.length > 0 && tt.series.length > 0 && ss.series.length > 0 && cb.length > 0 && use.distinctActive > 0,
    generatedAt,
  }
}

export async function getInsights(w: Window): Promise<AdoptionInsights> {
  const hit = cache.get(w)
  if (hit && Date.now() - hit.at < TTL) return hit.data
  const pending = inflight.get(w)
  if (pending) return hit?.data ?? pending
  const run = compute(w)
    .then((data) => {
      const complete = data.complete
      if (data.available && (complete || !hit)) cache.set(w, { at: complete ? Date.now() : Date.now() - TTL + 90_000, data })
      return complete || !hit ? data : hit.data
    })
    .finally(() => inflight.delete(w))
  inflight.set(w, run)
  return hit?.data ?? run
}

// ── single-contract transaction profile (inline lookup) ────────────────────
export type ContractProfile = {
  address: string
  name: string | null
  app: string | null
  category: ContractCategory | 'Unlabeled'
  txs30d: number
  senders30d: number
  mix: TxMix
}
export async function getContractProfile(address: string): Promise<ContractProfile> {
  const a = address.toLowerCase()
  const label = CONTRACT_LABELS[a]
  const base = { address: a, name: label?.name ?? null, app: label?.app ?? null, category: label?.category ?? ('Unlabeled' as const) }
  if (!clickhouseConfigured()) return { ...base, txs30d: 0, senders30d: 0, mix: emptyMix() }
  const rows = await clickhouseQuery<{ txs: string; senders: string; t0: string; t1: string; t2: string; t3: string; t4: string }>(
    `SELECT uniqExact(tx_hash) AS txs, uniqExact(from_address) AS senders,
            uniqExactIf(tx_hash, tx_type = 0) AS t0, uniqExactIf(tx_hash, tx_type = 1) AS t1,
            uniqExactIf(tx_hash, tx_type = 2) AS t2, uniqExactIf(tx_hash, tx_type = 3) AS t3,
            uniqExactIf(tx_hash, tx_type = 4) AS t4
     FROM ethereum.transactions
     WHERE to_address = '${a}' AND block_timestamp >= now() - INTERVAL 30 DAY AND is_deleted = 0`,
    { timeoutMs: 20_000 },
  ).catch(() => [])
  const r = rows[0]
  const mix: TxMix = { legacy: N(r?.t0), accessList: N(r?.t1), dynamicFee: N(r?.t2), blob: N(r?.t3), setCode: N(r?.t4) }
  const txs = N(r?.txs)
  const senders = N(r?.senders)
  return { ...base, txs30d: txs, senders30d: senders, mix }
}
