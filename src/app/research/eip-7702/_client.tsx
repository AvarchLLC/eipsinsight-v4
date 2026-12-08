'use client';

import Link from 'next/link';
import ReactECharts from 'echarts-for-react';
import { ArrowRight, Wand2, Landmark, ShieldAlert, ShieldCheck, ExternalLink } from 'lucide-react';
import { PageHead } from '@/components/ledger/page-head';
import { chartTooltip } from '@/lib/chart-theme';

// ── Monthly type-4 transaction counts from ClickHouse `ethereum.transactions`
// (mainnet, 2025-05-07 onward; ~9.3M distinct all-time since Pectra).
// Fail % and decoded authorization-list samples are from our Reth node (3 Dec 2026).

const MONTHLY: [string, number, number, number, number][] = [
  // [month, set-code txns (ClickHouse), fail % (Reth), unique senders (ClickHouse), mainnet share % (ClickHouse)]
  // counts are DISTINCT tx-hashes (ReplacingMergeTree rows are ~2x duplicated for
  // recent months; plain count() over-reports, so these are deduped/true).
  ['May 25', 72548, 1.3, 20836, 0.17], ['Jun 25', 123969, 3.5, 36412, 0.3], ['Jul 25', 175709, 5.5, 48118, 0.38],
  ['Aug 25', 243349, 4.2, 55092, 0.47], ['Sep 25', 247369, 3.4, 51414, 0.51], ['Oct 25', 302122, 3.4, 40762, 0.63],
  ['Nov 25', 254198, 2.9, 27214, 0.56], ['Dec 25', 307688, 4.3, 30145, 0.6], ['Jan 26', 327825, 11.3, 35328, 0.47],
  ['Feb 26', 306967, 14.5, 29105, 0.5], ['Mar 26', 667574, 6.4, 35057, 0.97], ['Apr 26', 718819, 3.2, 52190, 0.99],
  ['May 26', 770520, 3.3, 64100, 1.14], ['Jun 26', 584748, 3.9, 42435, 0.93], ['Jul 26', 697600, 4.1, 57342, 0.96],
  ['Aug 26', 858126, 3.4, 52199, 1.22], ['Sep 26', 832012, 3.5, 67655, 1.46], ['Oct 26', 835270, 2.1, 51253, 1.51],
  ['Nov 26', 795677, 2.5, 39736, 1.36],
];

const TOP_DELEGATES: { addr: string; share: number; bytes: number; label: string }[] = [
  { addr: '0xe6b97aa1490c93c28a14d86c13c9dc9c950643ed', share: 26, bytes: 772, label: 'smart-account delegator' },
  { addr: '0xd2e28229f6f2c235e57de2ebc727025a1d0530fb', share: 11, bytes: 6905, label: 'smart-account contract' },
  { addr: '0x0000fb7702036ff9f76044a501ac1aa74cbab16b', share: 7, bytes: 7314, label: 'smart-account contract' },
  { addr: '0x63c0c19a282a1b52b07dd5a65b58948a07dae32b', share: 5, bytes: 11185, label: "MetaMask's delegator" },
  { addr: '0x34fff33dc9c0ead473a1878923b3858d8ed04dfb', share: 5, bytes: 3266, label: 'smart-account contract' },
  { addr: '0xb94b392b61c16ddb7118849d4970570c07f75dd1', share: 5, bytes: 8974, label: 'smart-account contract' },
];

const CODE_SIZES = [772, 6905, 7314, 11185, 3266, 8974, 23741, 3639, 9768, 24504, 3318, 1467, 2725];

const STATS: { k: string; v: string; sub: string }[] = [
  { k: '9.3M', v: 'set-code txns', sub: 'all-time since Pectra (distinct)' },
  { k: '~800k', v: 'per month', sub: 'easing from ~860k summer peak' },
  { k: '89', v: 'distinct delegates', sub: 'in a 4,000-tx sample' },
  { k: '0', v: 'sweeper-sized', sub: 'in the top of that sample' },
];

const TIMELINE: {
  date: string;
  title: string;
  note: string;
  tone: 'ok' | 'warn' | 'bad';
  href: string;
  linkLabel: string;
  external?: boolean;
}[] = [
  {
    date: 'May 2024',
    title: 'EIP-7702 written',
    note: 'Let an EOA run a contract’s code from one signature. Keeps the same address.',
    tone: 'ok',
    href: '/eip/7702',
    linkLabel: 'EIP-7702',
  },
  {
    date: '7 May 2025',
    title: 'Live with Pectra',
    note: 'Set-code transactions go live on mainnet. Adoption is immediate.',
    tone: 'ok',
    href: '/upgrade/pectra',
    linkLabel: 'Pectra upgrade',
  },
  {
    date: 'Mid 2025',
    title: 'The CrimeEnjoyor wave',
    note: 'Phishing sites harvest authorizations; USENIX Security ’26 (pre-15 Jul 2025, 7 chains) links >63% of 3.66M studied authorizations to attacks ($2.36M confirmed losses).',
    tone: 'bad',
    href: 'https://www.usenix.org/conference/usenixsecurity26/presentation/huang-mingyuan',
    linkLabel: 'USENIX Security ’26',
    external: true,
  },
  {
    date: 'Late 2025',
    title: 'Wallets lock down',
    note: 'Major wallets & hardware signers enforce audited-delegate allowlists, block chain_id 0 cross-chain replay, and warn on unknown delegations.',
    tone: 'warn',
    href: 'https://ethereum.org/roadmap/pectra/7702/',
    linkLabel: 'Pectra 7702 guidelines',
    external: true,
  },
  {
    date: '29 Oct 2026',
    title: 'Binance breach',
    note: '~$6.3B stolen across chains via compromised MPC signing service; ~$2.5B on Ethereum (Binance 14) using 50 consecutive-nonce 7702 authorizations in one tx.',
    tone: 'bad',
    href: 'https://www.dgi.io/2026-11-04-binance-eip-7702-delegation-security/',
    linkLabel: 'DGI report',
    external: true,
  },
  {
    date: '30 Oct 2026',
    title: 'Opt-out EIP drafted (EIP-8476)',
    note: 'Permanent EOA Delegation Opt-Out proposed so an address can permanently disable 7702 delegation on itself.',
    tone: 'warn',
    href: '/eip/8476',
    linkLabel: 'EIP-8476',
  },
  {
    date: '3 Dec 2026',
    title: 'setCodeFrom scoped (EIP-8298)',
    note: 'Core devs kept SETCODEFROM (EIP-8298) in bogota-devnet-3 on ACDE #250 while debating EIP-7851.',
    tone: 'warn',
    href: '/calls/acde/250',
    linkLabel: 'ACDE #250',
  },
  {
    date: 'Dec 2026',
    title: 'ethereum.org removal guide',
    note: 'Official guide published on checking delegations across every chain (even 0-balance) and revoking inside your wallet.',
    tone: 'ok',
    href: 'https://ethereum.org/guides/how-to-check-and-remove-eip-7702-delegation/',
    linkLabel: 'ethereum.org guide',
    external: true,
  },
];

const GREEN = '#0F5E4D';
const RED = '#c0392b';
const GOLD = '#C98A2B';
const toneColor = { ok: GREEN, warn: GOLD, bad: RED } as const;

function Head({ id, eyebrow, title }: { id: string; eyebrow: string; title: string }) {
  return (
    <div id={id} className="mb-5 scroll-mt-24">
      <div className="mb-3 flex items-center">
        <span className="h-px w-10 bg-[var(--brand)]" />
        <span className="h-px flex-1 bg-[var(--ink)]" />
      </div>
      <p className="eyebrow mb-1.5">{eyebrow}</p>
      <h2 className="text-[1.7rem] leading-[1.1] text-[var(--ink)] [font-family:var(--font-instrument-serif)] sm:text-[2.1rem]">
        {title}
      </h2>
    </div>
  );
}

function SplitBar({ title, segs }: { title: string; segs: { label: string; pct: number; color: string }[] }) {
  return (
    <div>
      <div className="mb-1.5 mono text-xs font-semibold text-[var(--ink)]">{title}</div>
      <div className="flex h-9 w-full overflow-hidden rounded-[4px] border border-[var(--border)]">
        {segs.map((s) => (
          <div key={s.label} className="flex items-center justify-center text-[11px] font-bold text-white"
            style={{ width: `${s.pct}%`, backgroundColor: s.color }} title={`${s.label} ${s.pct}%`}>
            {s.pct >= 8 ? `${s.pct}%` : ''}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        {segs.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
            <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: s.color }} />
            {s.label} {s.pct}%
          </span>
        ))}
      </div>
    </div>
  );
}

export function Eip7702UsageCharts({ onChartClick }: { onChartClick?: () => void } = {}) {
  const axisBase = {
    axisLabel: { color: 'var(--ink-faint)', fontSize: 10 },
    axisLine: { lineStyle: { color: 'var(--border)' } }, axisTick: { show: false },
  };

  const volumeOption = {
    backgroundColor: 'transparent', tooltip: chartTooltip({ trigger: 'axis' }),
    grid: { top: 14, left: 46, right: 12, bottom: 24 },
    xAxis: { type: 'category', data: MONTHLY.map((m) => m[0]), boundaryGap: false, ...axisBase, axisLabel: { ...axisBase.axisLabel, interval: 3 } },
    yAxis: { type: 'value', axisLabel: { color: 'var(--ink-faint)', fontSize: 10, formatter: (v: number) => `${v / 1000}k` }, splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } } },
    series: [{ type: 'line', smooth: true, showSymbol: false, data: MONTHLY.map((m) => m[1]), lineStyle: { width: 2, color: GREEN }, itemStyle: { color: GREEN }, areaStyle: { opacity: 0.1, color: GREEN } }],
  };

  const failOption = {
    backgroundColor: 'transparent', tooltip: chartTooltip({ trigger: 'axis', valueFormatter: (v: number) => `${v}%` }),
    grid: { top: 14, left: 34, right: 12, bottom: 24 },
    xAxis: { type: 'category', data: MONTHLY.map((m) => m[0]), ...axisBase, axisLabel: { ...axisBase.axisLabel, interval: 3 } },
    yAxis: { type: 'value', axisLabel: { color: 'var(--ink-faint)', fontSize: 10, formatter: (v: number) => `${v}%` }, splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } } },
    series: [{ type: 'bar', data: MONTHLY.map((m) => m[2]), itemStyle: { color: GOLD, borderRadius: [2, 2, 0, 0] } }],
  };

  const sendersShareOption = {
    backgroundColor: 'transparent',
    tooltip: chartTooltip({ trigger: 'axis' }),
    legend: { top: 0, right: 8, textStyle: { color: 'var(--ink-muted)', fontSize: 10 } },
    grid: { top: 26, left: 42, right: 40, bottom: 24 },
    xAxis: { type: 'category', data: MONTHLY.map((m) => m[0]), ...axisBase, axisLabel: { ...axisBase.axisLabel, interval: 3 } },
    yAxis: [
      { type: 'value', axisLabel: { color: 'var(--ink-faint)', fontSize: 10, formatter: (v: number) => `${Math.round(v / 1000)}k` }, splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } } },
      { type: 'value', axisLabel: { color: 'var(--ink-faint)', fontSize: 10, formatter: (v: number) => `${v}%` }, splitLine: { show: false } },
    ],
    series: [
      { name: 'Unique senders', type: 'bar', yAxisIndex: 0, data: MONTHLY.map((m) => m[3]), itemStyle: { color: 'rgba(15,94,77,0.35)', borderRadius: [2, 2, 0, 0] } },
      { name: 'Mainnet share %', type: 'line', yAxisIndex: 1, smooth: true, showSymbol: false, data: MONTHLY.map((m) => m[4]), lineStyle: { width: 2, color: GREEN }, itemStyle: { color: GREEN } },
    ],
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div
          onClick={onChartClick}
          className={`rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4 ${onChartClick ? 'cursor-pointer transition-colors hover:border-[var(--ink)]' : ''}`}
        >
          <span className="eyebrow">Set-code (7702) transactions / month</span>
          <div className="mt-2 h-[210px] w-full">
            <ReactECharts option={volumeOption} style={{ height: 210, width: '100%' }} opts={{ renderer: 'svg' }} />
          </div>
        </div>
        <div
          onClick={onChartClick}
          className={`rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4 ${onChartClick ? 'cursor-pointer transition-colors hover:border-[var(--ink)]' : ''}`}
        >
          <span className="eyebrow">Failed 7702 transactions / month</span>
          <div className="mt-2 h-[210px] w-full">
            <ReactECharts option={failOption} style={{ height: 210, width: '100%' }} opts={{ renderer: 'svg' }} />
          </div>
        </div>
      </div>
      <div
        onClick={onChartClick}
        className={`rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4 ${onChartClick ? 'cursor-pointer transition-colors hover:border-[var(--ink)]' : ''}`}
      >
        <span className="eyebrow">Unique 7702 senders &amp; share of all mainnet transactions / month</span>
        <div className="mt-2 h-[210px] w-full">
          <ReactECharts option={sendersShareOption} style={{ height: 210, width: '100%' }} opts={{ renderer: 'svg' }} />
        </div>
      </div>
    </div>
  );
}

export function Eip7702Research() {
  const scatterOption = {
    backgroundColor: 'transparent',
    tooltip: chartTooltip({ trigger: 'item', formatter: (p: { value: number[] }) => `${p.value[0].toLocaleString()} bytes` }),
    grid: { top: 34, left: 14, right: 20, bottom: 30 },
    xAxis: { type: 'value', min: 0, max: 26000, name: 'delegate code size (bytes)', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: 'var(--ink-faint)', fontSize: 11 }, axisLabel: { color: 'var(--ink-faint)', fontSize: 10, formatter: (v: number) => `${v / 1000}k` }, splitLine: { lineStyle: { color: 'var(--border)', type: 'dashed' } } },
    yAxis: { type: 'value', min: 0, max: 1, show: false },
    series: [{
      type: 'scatter', symbolSize: 13, data: CODE_SIZES.map((b) => [b, 0.5]),
      itemStyle: { color: GREEN, opacity: 0.85, borderColor: '#fff', borderWidth: 1 },
      markArea: { itemStyle: { color: 'rgba(192,57,43,0.14)' }, data: [[{ xAxis: 0, name: 'sweeper zone (<120 B): empty' }, { xAxis: 1200 }]], label: { color: RED, fontSize: 10, position: 'insideTop', distance: 6 } },
    }],
  };

  return (
    <div data-ledger className="min-h-screen">
      <PageHead
        eyebrow="EIPsInsight research · On-chain forensics"
        title={<>EIP-7702, past the headlines</>}
        lead={
          <>
            Everyone cites the <span className="accent">63% malicious delegations</span> figure. We checked 9.3M
            type-4 transactions and decoded 4,000 authorization lists from our own mainnet data. The result cuts two
            ways: usage has only eased gently from its summer peak (~860k to ~800k a month, a few percent monthly,
            nothing like the &quot;collapse&quot; the duplicate-row count implied), and by code size{' '}
            <strong className="text-[var(--ink)]">97% of sampled delegations</strong> look like real smart-account
            contracts, not sweepers.
          </>
        }
      />

      <div className="wrap py-6 sm:py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[var(--ink-muted)]">Visual summary (our mainnet data, as of 8 Dec 2026)</span>
          <div className="flex flex-wrap gap-2">
            <Link href="/research/eip-7702/detailed" className="btn inline-flex items-center gap-1.5 text-xs">
              Plain-English breakdown <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link href="/blogs/why-eip-7702-delegations-pulled-back-in-late-2026" className="btn inline-flex items-center gap-1.5 text-xs">
              Nov pullback post <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <section className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.k} className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="font-mono text-2xl font-bold text-[var(--ink)]">{s.k}</div>
              <div className="mt-0.5 text-sm font-semibold text-[var(--ink)]">{s.v}</div>
              <div className="mt-1 text-xs leading-snug text-[var(--ink-muted)]">{s.sub}</div>
            </div>
          ))}
        </section>

        <div className="mt-6 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--ink-muted)]">
          <strong className="text-[var(--ink)]">The short version:</strong> EIP-7702 works as specified, but one
          phished or compromised signature installs persistent code (<span className="mono">0xef0100</span>) until
          revoked. Despite the Oct 29 Binance 14 drain and tighter wallet allowlists, monthly volume eased only
          modestly (Oct 835k, Nov 796k, Dec on a ~755k pace), and it is still ~1.4% of all mainnet transactions.
        </div>

        {/* Timeline (historical context) */}
        <section className="mt-10">
          <Head id="timeline" eyebrow="How we got here" title="Eighteen months of 7702" />
          <p className="mb-5 max-w-[50rem] text-sm text-[var(--ink-muted)]">
            A fast ride from a neat idea to the most-abused new feature on Ethereum, and now to a second footgun before
            the first one is even settled.
          </p>
          <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <ol className="relative ml-2 space-y-5 border-l border-[var(--border)] pl-6">
              {TIMELINE.map((t) => (
                <li key={t.date} className="relative">
                  <span className="absolute -left-[1.72rem] top-1 h-3 w-3 rounded-full border-2 border-[var(--surface)]"
                    style={{ backgroundColor: toneColor[t.tone] }} />
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="mono text-xs font-semibold" style={{ color: toneColor[t.tone] }}>{t.date}</span>
                    <span className="text-sm font-semibold text-[var(--ink)]">{t.title}</span>
                    {t.external ? (
                      <a
                        href={t.href}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--brand-strong)] hover:underline"
                      >
                        {t.linkLabel} <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    ) : (
                      <Link
                        href={t.href}
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--brand-strong)] hover:underline"
                      >
                        {t.linkLabel} <ArrowRight className="h-2.5 w-2.5" />
                      </Link>
                    )}
                  </div>
                  <p className="mt-0.5 max-w-[46rem] text-sm leading-relaxed text-[var(--ink-muted)]">{t.note}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* The headline vs what we found */}
        <section className="mt-10">
          <Head id="split" eyebrow="The one chart that matters" title="The headline vs what we found" />
          <div className="space-y-6 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <SplitBar title="USENIX Security ’26 study (3.66M txns across 7 chains, pre-15 Jul 2025)"
              segs={[{ label: 'linked to EOA attacks', pct: 63, color: RED }, { label: 'rest', pct: 37, color: 'var(--surface-3)' }]} />
            <SplitBar title="Our mainnet sample (Ethereum mainnet, 4,000 txns, Dec 2026)"
              segs={[{ label: 'real wallet contracts', pct: 97, color: GREEN }, { label: 'revocations (→0x0)', pct: 3, color: GOLD }, { label: 'sweeper-sized', pct: 0, color: RED }]} />
          </div>
          <p className="mt-3 max-w-[50rem] text-sm leading-relaxed text-[var(--ink-muted)]">
            Both are true, and the difference explains the whole story. Huang et al. (USENIX Security &apos;26) studied{' '}
            <strong className="text-[var(--ink)]">3,664,166</strong> authorizations across seven chains before 15 July
            2025 (during the CrimeEnjoyor peak), finding <strong className="text-[var(--ink)]">924</strong> malicious
            contracts and <strong className="text-[var(--ink)]">$2.36M</strong> in confirmed losses ($10.14M exposed),
            with attackers often re-delegating to harmless code afterward so only full history reveals the attack.
            Measure Ethereum mainnet today by volume after wallet allowlists and <span className="mono">chain_id 0</span>{' '}
            blocks, and 97% of sampled authorizations point to real smart-account contracts.
          </p>
        </section>

        {/* Adoption + fail rate */}
        <section className="mt-10">
          <Head id="adoption" eyebrow="Mainnet usage" title="A gentle decline, not a collapse" />
          <Eip7702UsageCharts />
          <p className="mt-3 text-sm text-[var(--ink-muted)]">
            On the true deduped counts, H2 2026 slopes gently down from the August peak:{' '}
            <strong className="text-[var(--ink)]">858k</strong> (Aug), <strong className="text-[var(--ink)]">832k</strong>{' '}
            (Sep), <strong className="text-[var(--ink)]">835k</strong> (Oct, ~1.5% mainnet share),{' '}
            <strong className="text-[var(--ink)]">796k</strong> (Nov), and December on a{' '}
            <strong className="text-[var(--ink)]">~755k</strong> pace (183k in its first eight days, 1.17% share). That is
            a real but mild softening, a few percent a month and ~12% off the peak, not the &quot;48% November drop&quot;
            you may have seen. That figure is a counting artifact: a plain row count double-counts October&apos;s
            duplicate table rows, so on distinct transactions October to November is only about -5%. Failures sit at
            2 to 5% (Dec ~3.2%), bar an early-2026 spike to ~14% while wallets shook out the flow.
          </p>
        </section>

        {/* Who the delegations point to */}
        <section className="mt-10">
          <Head id="delegates" eyebrow="We checked where each one points" title="Who the delegations point to" />
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <span className="eyebrow">Top delegates, by share of authorizations</span>
              <div className="mt-4 space-y-3">
                {TOP_DELEGATES.map((d) => (
                  <div key={d.addr} className="flex items-center gap-3">
                    <span className="mono w-[9.5rem] shrink-0 truncate text-[11px] text-[var(--ink-muted)]">{d.label}</span>
                    <span className="h-[0.9rem] flex-1 overflow-hidden rounded-[2px] bg-[var(--surface-3)]">
                      <span className="block h-full rounded-[2px]" style={{ width: `${(d.share / 26) * 100}%`, backgroundColor: GREEN }} />
                    </span>
                    <span className="mono w-8 shrink-0 text-right text-[11px] font-semibold tabular-nums text-[var(--ink)]">{d.share}%</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <span className="eyebrow">Delegate code size, nothing in the sweeper zone</span>
              <div className="mt-2 h-[200px] w-full">
                <ReactECharts option={scatterOption} style={{ height: '100%', width: '100%' }} opts={{ renderer: 'svg' }} />
              </div>
            </div>
          </div>
          <p className="mt-3 text-sm text-[var(--ink-muted)]">
            Each dot is a top delegate. A minimal sweeper is tens of bytes (&lt;120 B; red zone shaded to 1.2 KB for
            axis visibility). None land there: every top delegate is a 0.77 to 24.5 KB wallet contract, MetaMask&apos;s
            included. Same shape back in June 2025.
          </p>
        </section>

        {/* Bundles */}
        <section className="mt-10">
          <Head id="bundles" eyebrow="How the attacks actually land" title="One signature, many authorizations" />
          <div className="grid items-center gap-4 sm:grid-cols-[auto_1fr]">
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] px-6 py-5 text-center">
              <div className="font-mono text-4xl font-bold text-[var(--ink)]">13%</div>
              <div className="mt-1 text-xs text-[var(--ink-muted)]">of 7702 txns bundle<br />2+ authorizations</div>
            </div>
            <p className="max-w-[46rem] text-sm leading-relaxed text-[var(--ink-muted)]">
              A single 7702 transaction can carry a whole list of authorizations, one per account. That is the feature
              that makes temporary delegation and sponsored onboarding work. It is also the mechanism behind the{' '}
              <strong className="text-[var(--ink)]">Binance 14</strong> drain: investigators traced a single transaction
              packing <strong className="text-[var(--ink)]">50 consecutive-nonce authorizations</strong> against one
              compromised MPC signer so one would land on-chain, enabling persistent drains (~$2.5B estimated by
              Blockaid on Ethereum out of ~$6.3B total across chains) even after withdrawals were paused.
            </p>
          </div>
        </section>

        {/* Two kinds of damage */}
        <section className="mt-10">
          <Head id="damage" eyebrow="Where the real harm hides" title="The malice is a slice, not the volume" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center gap-2.5">
                <Wand2 className="h-5 w-5 text-[#c0392b]" />
                <span className="font-semibold text-[var(--ink)]">Mass sweepers (CrimeEnjoyor)</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                An account gets delegated, then quietly emptied. You only catch these by following the money, not by
                counting delegates.
              </p>
            </div>
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center gap-2.5">
                <Landmark className="h-5 w-5 text-[#c0392b]" />
                <span className="font-semibold text-[var(--ink)]">Institutional hits (Binance)</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                A handful of authorizations against one high-value signer. Invisible on any volume chart.
              </p>
            </div>
          </div>
          <p className="mt-3 text-sm text-[var(--ink-muted)]">
            The number that would actually prove the &quot;weapon&quot; framing is drain-detection: recover the signer
            from each authorization, then check if the account was emptied right after. That is our next piece. We can
            do it, we just have not yet, and we are not going to hand-wave it.
          </p>
        </section>

        {/* Formal Verification & Protocol Mitigations */}
        <section className="mt-10">
          <Head id="proofs" eyebrow="Machine-checked security (DelegProof & specs)" title="What actually breaks, and what fixes it" />
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-3 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#c0392b]" />
                <span className="eyebrow text-[#c0392b]">Proven attack surfaces</span>
              </div>
              <ul className="space-y-2.5 text-sm leading-relaxed text-[var(--ink-muted)]">
                <li>
                  <strong className="text-[var(--ink)]">Universal <span className="mono">chain_id: 0</span> replay:</strong>{' '}
                  Replays across every chain where the EOA&apos;s nonce matches (fresh nonce-0 accounts are maximally exposed).
                </li>
                <li>
                  <strong className="text-[var(--ink)]">Unauthenticated EntryPoint init:</strong>{' '}
                  In ERC-4337 v0.8/v0.9, <span className="mono">initEip7702Sender</span> runs before{' '}
                  <span className="mono">validateUserOp</span>, letting anyone front-run setup calls.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">Silent bundle &amp; revoke races:</strong>{' '}
                  Permissive authorization lists skip invalid tuples without reverting. An attacker consuming nonces{' '}
                  <span className="mono">n</span>, <span className="mono">n+1</span> makes a{' '}
                  <span className="mono">[delegate, revoke]</span> bundle silently no-op.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">Broken caller &amp; signature assumptions:</strong>{' '}
                  Delegated EOAs break <span className="mono">msg.sender == tx.origin</span> guards (124 malicious
                  contracts in USENIX &apos;26) and hijack <span className="mono">ERC-1271</span>{' '}
                  <span className="mono">isValidSignature</span> checks.
                </li>
              </ul>
            </div>
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-3 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#0F5E4D]" />
                <span className="eyebrow text-[#0F5E4D]">Verified mitigations &amp; wallet checks</span>
              </div>
              <ul className="space-y-2.5 text-sm leading-relaxed text-[var(--ink-muted)]">
                <li>
                  <strong className="text-[var(--ink)]">Ban <span className="mono">chain_id: 0</span>:</strong>{' '}
                  Tamarin proofs (DelegProof) confirm removing universal authorizations eliminates cross-chain replay
                  (both delegation and revocation).
                </li>
                <li>
                  <strong className="text-[var(--ink)]">Account-bound <span className="mono">initWithSig</span>:</strong>{' '}
                  An unbound signature gate is still bypassable; binding the target EOA address + calldata into an
                  EIP-712 domain-separated signature closes init front-running.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">Namespaced storage (<Link href="/erc/7201" className="text-[var(--brand-strong)] hover:underline">ERC-7201</Link>):</strong>{' '}
                  Prefixing slots by delegate identity makes cross-re-delegation storage confusion structurally
                  inexpressible.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">Five pre-sign wallet checks:</strong>{' '}
                  Refuse <span className="mono">chain_id = 0</span>, verify expected nonce, require an audited
                  immutable allowlist (no proxies/metamorphic targets), verify codehash match, and surface per-tuple
                  status (<Link href="/erc/7779" className="text-[var(--brand-strong)] hover:underline">ERC-7779</Link>).
                </li>
                <li>
                  <strong className="text-[var(--ink)]">dApp &amp; user hygiene (ethereum.org):</strong>{' '}
                  dApps should integrate via <Link href="/erc/5792" className="text-[var(--brand-strong)] hover:underline">ERC-5792</Link>{' '}
                  / <Link href="/erc/6900" className="text-[var(--brand-strong)] hover:underline">ERC-6900</Link> rather
                  than requesting raw 7702 signatures; users should revoke inside their wallet across all chains and
                  never top up ETH into a compromised EOA.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* setCodeFrom */}
        <section className="mt-10">
          <Head id="setcodefrom" eyebrow="The risk still being debated" title="The next footgun: the setCodeFrom path" />
          <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <svg viewBox="0 0 900 150" className="w-full" role="img" aria-label="setCodeFrom, EIP-3607 and EIP-8151 chain">
              {[
                { x: 6, t: 'EOA with a', b: '7702 delegation', c: GREEN },
                { x: 184, t: 'adopts code:', b: 'setCodeFrom', c: GOLD },
                { x: 362, t: 'EIP-3607 stops', b: 'ECDSA txns', c: GOLD },
                { x: 540, t: 'if EIP-8151:', b: 'ecrecover limited', c: GOLD },
                { x: 718, t: 'some permit', b: 'flows break', c: RED },
              ].map((s, i) => (
                <g key={s.x}>
                  <rect x={s.x} y={45} width={150} height={60} rx={8} fill="var(--surface-2)" stroke={s.c} strokeWidth={1.5} />
                  <text x={s.x + 75} y={72} textAnchor="middle" fontSize={11} fill="var(--ink-muted)">{s.t}</text>
                  <text x={s.x + 75} y={92} textAnchor="middle" fontSize={12.5} fontWeight="700" fill={s.c} fontFamily="ui-monospace,monospace">{s.b}</text>
                  {i < 4 && <text x={s.x + 167} y={80} textAnchor="middle" fontSize={18} fill="var(--ink-faint)">→</text>}
                </g>
              ))}
            </svg>
            <p className="mt-2 text-center text-xs text-[var(--ink-faint)]">
              Two separate proposals, not one step. <span className="mono">setCodeFrom</span> (EIP-8298) only swaps in
              new code; EIP-3607 is what then blocks plain ECDSA transactions, and only the separate, still-debated
              EIP-8151 would also restrict <span className="mono">ecrecover</span>. Even then it is specific signature
              paths (like ERC-2612 permits) that break, not every asset frozen.
            </p>
          </div>
          <p className="mt-3 max-w-[50rem] text-sm leading-relaxed text-[var(--ink-muted)]">
            Core devs kept <span className="mono">setCodeFrom</span> (<Link href="/eip/8298" className="text-[var(--brand-strong)] hover:underline">EIP-8298</Link>){' '}
            in bogota-devnet-3 on{' '}
            <Link href="/calls/acde/250" className="text-[var(--brand-strong)] hover:underline">ACDE #250</Link>{' '}
            (3 Dec 2026) while debating <Link href="/eip/7851" className="text-[var(--brand-strong)] hover:underline">EIP-7851</Link>{' '}
            as an alternative and the controversial <Link href="/eip/8151" className="text-[var(--brand-strong)] hover:underline">EIP-8151</Link>{' '}
            (the one that touches <span className="mono">ecrecover</span>). The worry is the same shape as the phishing
            story: a migration that quietly removes an authority the owner was still relying on, showing up a year early
            through a different door.
          </p>
        </section>

        {/* Methodology */}
        <section className="mt-10">
          <Head id="method" eyebrow="So you can check us" title="How we worked it out" />
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { k: 'Volume', v: 'Every set-code (type-4) transaction since Pectra, counted on-chain per day and month.' },
              { k: 'Delegates', v: 'Pulled from each transaction’s authorization list, then we checked each delegate’s code size on-chain.' },
              { k: 'Not done yet', v: 'A real malicious-vs-benign split needs drain-detection, not code size. That is the next piece.' },
            ].map((m) => (
              <div key={m.k} className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="eyebrow mb-1.5">{m.k}</div>
                <div className="text-sm leading-relaxed text-[var(--ink-muted)]">{m.v}</div>
              </div>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/research/eip-7702/detailed" className="btn btn-primary inline-flex items-center gap-1.5">
              Plain-English breakdown <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link href="/aa/eip-7702" className="btn inline-flex items-center gap-1.5">
              Live 7702 dashboard <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link href="/blogs/why-eip-7702-delegations-pulled-back-in-late-2026" className="btn inline-flex items-center gap-1.5">
              Nov pullback post <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link href="/research" className="btn inline-flex items-center gap-1.5">More research</Link>
          </div>
          <p className="mt-6 text-xs text-[var(--ink-faint)]">
            Volume figures as of 8 December 2026, worked out from on-chain data ourselves. Delegate shares are from a
            4,000-transaction sample (3 December 2026) and shift with the window.
          </p>

          <div className="mt-8 border-t border-[var(--border)] pt-5">
            <p className="eyebrow mb-2.5">Primary sources &amp; references</p>
            <ul className="grid gap-1.5 text-xs text-[var(--ink-muted)] sm:grid-cols-2">
              <li>
                <Link href="/eip/7702" className="text-[var(--brand-strong)] hover:underline">EIP-7702</Link>{' '}
                · <Link href="/eip/8476" className="text-[var(--brand-strong)] hover:underline">EIP-8476</Link>{' '}
                · <Link href="/eip/8298" className="text-[var(--brand-strong)] hover:underline">EIP-8298</Link>{' '}
                · <Link href="/eip/7851" className="text-[var(--brand-strong)] hover:underline">EIP-7851</Link>{' '}
                · <Link href="/eip/8151" className="text-[var(--brand-strong)] hover:underline">EIP-8151</Link>{' '}
                · <Link href="/erc/4337" className="text-[var(--brand-strong)] hover:underline">ERC-4337</Link>{' '}
                · <Link href="/erc/7201" className="text-[var(--brand-strong)] hover:underline">ERC-7201</Link>{' '}
                · <Link href="/erc/7739" className="text-[var(--brand-strong)] hover:underline">ERC-7739</Link>{' '}
                · <Link href="/erc/7779" className="text-[var(--brand-strong)] hover:underline">ERC-7779</Link>{' '}
                · <Link href="/erc/5792" className="text-[var(--brand-strong)] hover:underline">ERC-5792</Link>
              </li>
              <li>
                <a href="https://ethereum.org/guides/how-to-check-and-remove-eip-7702-delegation/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
                  ethereum.org: How to check &amp; remove 7702 delegation <ExternalLink className="h-3 w-3" />
                </a>
              </li>
              <li>
                <a href="https://ethereum.org/roadmap/pectra/7702/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
                  ethereum.org: Pectra EIP-7702 guidelines <ExternalLink className="h-3 w-3" />
                </a>
              </li>
              <li>
                <a href="https://www.usenix.org/conference/usenixsecurity26/presentation/huang-mingyuan" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
                  Huang et al., USENIX Security &apos;26 (7-chain 7702 study) <ExternalLink className="h-3 w-3" />
                </a>
              </li>
              <li>
                <a href="https://github.com/chengyu-cs/delegproof-artifact" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
                  Qian et al., DelegProof (Tamarin 7702×4337 proofs) <ExternalLink className="h-3 w-3" />
                </a>
              </li>
              <li>
                <a href="https://www.dgi.io/2026-11-04-binance-eip-7702-delegation-security/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
                  Digital Gold Institute, Binance &amp; 7702 security (Nov 2026) <ExternalLink className="h-3 w-3" />
                </a>
              </li>
              <li>
                <a href="https://adam-boudjemaa.com/blog/smart-accounts/1/4" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
                  Adam Boudjemaa, EIP-7702 Delegation Risks (Nov 2026) <ExternalLink className="h-3 w-3" />
                </a>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
