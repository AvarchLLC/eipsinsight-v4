export type Bn254Group = 'privacy' | 'rollup' | 'identity';

export interface Bn254ProtocolConfig {
  slug: string;
  llamaChain?: string;
  nonTvl?: boolean;
  name: string;
  logo: string;
  group: Bn254Group;
  curve: string;
  precompiles: string;
  advisoryStatus: 'Urgent Review' | 'Active Mitigation' | 'Legacy / Immutable' | 'Defense-in-Depth';
  guidance: string;
  guidanceUrl: string;
  sourceLabel: string;
}

export interface Bn254ProtocolRow extends Bn254ProtocolConfig {
  currentTvl: number;
  tvl7dAgo: number | null;
  tvlDec6: number | null;
  change7dPct: number | null;
  changeSinceDec6Usd: number | null;
  changeSinceDec6Pct: number | null;
  history: Array<{ date: string; tvl: number }>;
  tokens: Record<string, number>;
}

export interface Bn254TrackerData {
  fetchedAt: string;
  advisoryDate: string;
  privacyProtocols: Bn254ProtocolRow[];
  rollupProtocols: Bn254ProtocolRow[];
  identityProtocols: Bn254ProtocolRow[];
  allProtocols: Bn254ProtocolRow[];
  totalPrivacyTvl: number;
  totalPrivacyDec6Tvl: number;
  privacyDeltaUsd: number;
  privacyDeltaPct: number | null;
  totalRollupTvl: number;
  tokenBreakdown: Array<{ symbol: string; usd: number }>;
  dailySeries: Array<{
    date: string;
    totalPrivacy: number;
    bySlug: Record<string, number>;
  }>;
}

const ADVISORY_DATE = '2026-12-06';
const ADVISORY_TS = Math.floor(Date.UTC(2026, 11, 6) / 1000);

const PROTOCOLS: Bn254ProtocolConfig[] = [
  {
    slug: 'railgun',
    name: 'RAILGUN',
    logo: 'https://icons.llamao.fi/icons/protocols/railgun',
    group: 'privacy',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08',
    advisoryStatus: 'Active Mitigation',
    guidance: 'Monitor circuit & verifier migration',
    guidanceUrl: 'https://www.railgun.org/',
    sourceLabel: 'railgun.org',
  },
  {
    slug: 'privacy-pools',
    name: 'Privacy Pools',
    logo: 'https://icons.llamao.fi/icons/protocols/privacy-pools',
    group: 'privacy',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08',
    advisoryStatus: 'Urgent Review',
    guidance: 'Track 0xbow verifier & exit updates',
    guidanceUrl: 'https://privacypools.com/',
    sourceLabel: 'privacypools.com',
  },
  {
    slug: 'tornado-cash',
    name: 'Tornado Cash (Legacy)',
    logo: 'https://icons.llamao.fi/icons/protocols/tornado-cash',
    group: 'privacy',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08',
    advisoryStatus: 'Legacy / Immutable',
    guidance: 'EF advises calm exit (immutable)',
    guidanceUrl: 'https://ethresear.ch/',
    sourceLabel: 'EF Advisory',
  },
  {
    slug: 'aztec',
    name: 'Aztec Connect (Legacy)',
    logo: 'https://icons.llamao.fi/icons/protocols/aztec-connect',
    group: 'privacy',
    curve: 'BN254 (Plonk)',
    precompiles: '0x06, 0x07, 0x08',
    advisoryStatus: 'Legacy / Immutable',
    guidance: 'Sunset bridge (withdrawals open)',
    guidanceUrl: 'https://aztec.network/',
    sourceLabel: 'aztec.network',
  },
  {
    slug: 'loopring',
    name: 'Loopring',
    logo: 'https://icons.llamao.fi/icons/protocols/loopring',
    group: 'rollup',
    curve: 'BN254 ZK-Rollup',
    precompiles: '0x06, 0x07, 0x08',
    advisoryStatus: 'Defense-in-Depth',
    guidance: 'Review SNARK verifier & exit path',
    guidanceUrl: 'https://loopring.org/',
    sourceLabel: 'loopring.org',
  },
  {
    slug: 'linea',
    llamaChain: 'Linea',
    name: 'Linea',
    logo: 'https://icons.llamao.fi/icons/chains/rsz_linea.jpg',
    group: 'rollup',
    curve: 'BN254 SNARK wrapper',
    precompiles: '0x06, 0x07, 0x08',
    advisoryStatus: 'Defense-in-Depth',
    guidance: 'Upgradeable L1 verifier',
    guidanceUrl: 'https://linea.build/',
    sourceLabel: 'linea.build',
  },
  {
    slug: 'zksync-era',
    llamaChain: 'ZKsync Era',
    name: 'ZKsync Era',
    logo: 'https://icons.llamao.fi/icons/chains/rsz_zksync%20era.jpg',
    group: 'rollup',
    curve: 'BN254 SNARK wrapper',
    precompiles: '0x06, 0x07, 0x08',
    advisoryStatus: 'Defense-in-Depth',
    guidance: 'Upgradeable L1 verifier',
    guidanceUrl: 'https://zksync.io/',
    sourceLabel: 'zksync.io',
  },
  {
    slug: 'scroll',
    llamaChain: 'Scroll',
    name: 'Scroll',
    logo: 'https://icons.llamao.fi/icons/chains/rsz_scroll.jpg',
    group: 'rollup',
    curve: 'BN254 SNARK wrapper',
    precompiles: '0x06, 0x07, 0x08',
    advisoryStatus: 'Defense-in-Depth',
    guidance: 'Upgradeable L1 verifier',
    guidanceUrl: 'https://scroll.io/',
    sourceLabel: 'scroll.io',
  },
  {
    slug: 'world-id',
    nonTvl: true,
    name: 'World ID / Semaphore',
    logo: 'https://icons.llamao.fi/icons/chains/rsz_world%20chain.jpg',
    group: 'identity',
    curve: 'BN254 (Groth16)',
    precompiles: '0x06, 0x07, 0x08',
    advisoryStatus: 'Defense-in-Depth',
    guidance: 'ZK identity proofs (no TVL held)',
    guidanceUrl: 'https://semaphore.pse.dev/',
    sourceLabel: 'semaphore.pse.dev',
  },
];

type LlamaPoint = { date: number; tvl: number };

function toIsoDay(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10);
}

async function fetchProtocol(config: Bn254ProtocolConfig): Promise<Bn254ProtocolRow> {
  if (config.nonTvl) {
    return {
      ...config,
      currentTvl: 0,
      tvl7dAgo: null,
      tvlDec6: null,
      change7dPct: null,
      changeSinceDec6Usd: null,
      changeSinceDec6Pct: null,
      history: [],
      tokens: {},
    };
  }

  try {
    let raw: LlamaPoint[] = [];
    let resolvedLogo = config.logo;
    let tokens: Record<string, number> = {};

    if (config.llamaChain) {
      const res = await fetch(
        `https://api.llama.fi/v2/historicalChainTvl/${encodeURIComponent(config.llamaChain)}`,
        { next: { revalidate: 300 }, signal: AbortSignal.timeout(20000) }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arr = (await res.json()) as Array<{ date: number; tvl: number }>;
      raw = Array.isArray(arr) ? arr : [];
    } else {
      const res = await fetch(`https://api.llama.fi/protocol/${config.slug}`, {
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        logo?: string;
        tvl?: Array<{ date: number; totalLiquidityUSD: number }>;
        tokensInUsd?: Array<{ date: number; tokens: Record<string, number> }>;
      };
      if (data.logo) resolvedLogo = data.logo;
      raw = Array.isArray(data.tvl)
        ? data.tvl.map((p) => ({ date: p.date, tvl: p.totalLiquidityUSD }))
        : [];
      const lastTokens = Array.isArray(data.tokensInUsd)
        ? data.tokensInUsd[data.tokensInUsd.length - 1]?.tokens
        : undefined;
      if (lastTokens && typeof lastTokens === 'object') {
        tokens = lastTokens;
      }
    }

    const byDay = new Map<string, number>();
    const cutoffTs = Math.floor(Date.now() / 1000) - 62 * 86400;
    for (const pt of raw) {
      if (pt.date >= cutoffTs && Number.isFinite(pt.tvl)) {
        byDay.set(toIsoDay(pt.date), pt.tvl);
      }
    }

    const history = Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, tvl]) => ({ date, tvl }));

    const currentTvl = history[history.length - 1]?.tvl ?? raw[raw.length - 1]?.tvl ?? 0;

    const sevenDaysAgo = toIsoDay(Math.floor(Date.now() / 1000) - 7 * 86400);
    const tvl7dAgo = history.find((h) => h.date >= sevenDaysAgo)?.tvl ?? null;

    const dec6Fallback = raw.find((pt) => pt.date >= ADVISORY_TS - 86400);
    const dec6Point =
      [...history].reverse().find((h) => h.date <= ADVISORY_DATE) ??
      history.find((h) => h.date >= ADVISORY_DATE) ??
      (dec6Fallback ? { tvl: dec6Fallback.tvl } : null);
    const tvlDec6 = dec6Point?.tvl ?? null;

    const change7dPct =
      tvl7dAgo && tvl7dAgo > 0 ? ((currentTvl - tvl7dAgo) / tvl7dAgo) * 100 : null;
    const changeSinceDec6Usd = tvlDec6 != null ? currentTvl - tvlDec6 : null;
    const changeSinceDec6Pct =
      tvlDec6 && tvlDec6 > 0 && changeSinceDec6Usd != null
        ? (changeSinceDec6Usd / tvlDec6) * 100
        : null;

    return {
      ...config,
      logo: resolvedLogo,
      currentTvl,
      tvl7dAgo,
      tvlDec6,
      change7dPct,
      changeSinceDec6Usd,
      changeSinceDec6Pct,
      history,
      tokens,
    };
  } catch {
    return {
      ...config,
      currentTvl: 0,
      tvl7dAgo: null,
      tvlDec6: null,
      change7dPct: null,
      changeSinceDec6Usd: null,
      changeSinceDec6Pct: null,
      history: [],
      tokens: {},
    };
  }
}

function normalizeTokenSymbol(sym: string): string {
  const s = sym.toUpperCase();
  if (s === 'ETH' || s === 'WETH') return 'ETH / WETH';
  if (s === 'WBTC' || s === 'TBTC' || s === 'CBBTC') return 'BTC (Wrapped)';
  if (s === 'USDT' || s === 'USDT0') return 'USDT';
  if (s === 'USDC' || s === 'AXLUSDC') return 'USDC';
  if (s === 'DAI' || s === 'SUSDS') return 'DAI / sUSDS';
  return s;
}

export async function getBn254TrackerData(): Promise<Bn254TrackerData> {
  const rows = await Promise.all(PROTOCOLS.map(fetchProtocol));
  const privacyProtocols = rows
    .filter((r) => r.group === 'privacy')
    .sort((a, b) => b.currentTvl - a.currentTvl);
  const rollupProtocols = rows
    .filter((r) => r.group === 'rollup')
    .sort((a, b) => b.currentTvl - a.currentTvl);
  const identityProtocols = rows.filter((r) => r.group === 'identity');
  const allProtocols = [...privacyProtocols, ...rollupProtocols, ...identityProtocols];

  const totalPrivacyTvl = privacyProtocols.reduce((s, r) => s + r.currentTvl, 0);
  const totalPrivacyDec6Tvl = privacyProtocols.reduce((s, r) => s + (r.tvlDec6 ?? r.currentTvl), 0);
  const privacyDeltaUsd = totalPrivacyTvl - totalPrivacyDec6Tvl;
  const privacyDeltaPct =
    totalPrivacyDec6Tvl > 0 ? (privacyDeltaUsd / totalPrivacyDec6Tvl) * 100 : null;
  const totalRollupTvl = rollupProtocols.reduce((s, r) => s + r.currentTvl, 0);

  // Aggregate asset exposure across privacy protocols
  const tokenTotals = new Map<string, number>();
  for (const p of privacyProtocols) {
    for (const [rawSym, usd] of Object.entries(p.tokens)) {
      if (!Number.isFinite(usd) || usd <= 0) continue;
      const key = normalizeTokenSymbol(rawSym);
      tokenTotals.set(key, (tokenTotals.get(key) ?? 0) + usd);
    }
  }
  const sortedTokens = Array.from(tokenTotals.entries())
    .sort((a, b) => b[1] - a[1]);
  const topTokens = sortedTokens.slice(0, 5).map(([symbol, usd]) => ({ symbol, usd }));
  const otherUsd = sortedTokens.slice(5).reduce((s, [, u]) => s + u, 0);
  const tokenBreakdown =
    otherUsd > 0 ? [...topTokens, { symbol: 'Other', usd: otherUsd }] : topTokens;

  const allDates = Array.from(
    new Set(privacyProtocols.flatMap((p) => p.history.map((h) => h.date)))
  ).sort();

  const lastKnown: Record<string, number> = {};
  const dailySeries = allDates.map((date) => {
    const bySlug: Record<string, number> = {};
    let totalPrivacy = 0;
    for (const p of privacyProtocols) {
      const pt = p.history.find((h) => h.date === date);
      if (pt) lastKnown[p.slug] = pt.tvl;
      const val = lastKnown[p.slug] ?? 0;
      bySlug[p.slug] = val;
      totalPrivacy += val;
    }
    return { date, totalPrivacy, bySlug };
  });

  return {
    fetchedAt: new Date().toISOString(),
    advisoryDate: ADVISORY_DATE,
    privacyProtocols,
    rollupProtocols,
    identityProtocols,
    allProtocols,
    totalPrivacyTvl,
    totalPrivacyDec6Tvl,
    privacyDeltaUsd,
    privacyDeltaPct,
    totalRollupTvl,
    tokenBreakdown,
    dailySeries,
  };
}
