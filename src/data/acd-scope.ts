export type ForkLayer = 'EL' | 'CL' | 'EL + CL';

export interface AcdScopeItem {
  id: string;
  eip?: number;
  title: string;
  layer: ForkLayer;
  role: 'Headliner' | 'SFI' | 'Networking' | 'Informational' | 'CL Spec';
  note?: string;
  href: string;
  source: 'ACD' | 'consensus-specs' | 'Meta EIP';
}

export interface AcdDecisionNote {
  call: string;
  date: string;
  summary: string;
  href?: string;
}

export interface AcdForkScope {
  slug: 'glamsterdam' | 'hegota' | 'izar';
  name: string;
  subtitle: string;
  status: string;
  confirmedCountLabel: string;
  metaEip?: {
    eip?: number;
    considered: number;
    proposed: number;
    declined: number;
    consideredList?: number[];
    proposedList?: number[];
  };
  items: AcdScopeItem[];
  recentDecisions: AcdDecisionNote[];
  markdownSummary: string;
}

export const ACD_SCOPE_LAST_VERIFIED = '2026-12-18';

export const ACD_FORK_SCOPES: AcdForkScope[] = [
  {
    slug: 'hegota',
    name: 'Hegotá',
    subtitle: 'Heze (CL) + Bogotá (EL)',
    status: 'Active Scoping',
    confirmedCountLabel: '7 confirmed',
    metaEip: {
      considered: 0,
      proposed: 2,
      declined: 62,
      proposedList: [4758, 8116],
    },
    items: [
      {
        id: 'eip-8141',
        eip: 8141,
        title: 'Frame Transaction',
        layer: 'EL',
        role: 'Headliner',
        note: 'Sole headliner after FOCIL was declined',
        href: '/eip/8141',
        source: 'ACD',
      },
      {
        id: 'eip-7851',
        eip: 7851,
        title: 'Code-Controlled EOA Delegation',
        layer: 'EL',
        role: 'SFI',
        note: 'Moved to SFI at ACDE #251',
        href: '/eip/7851',
        source: 'ACD',
      },
      {
        id: 'eip-8015',
        eip: 8015,
        title: 'Remove deposit and eth1data fields',
        layer: 'CL',
        role: 'SFI',
        href: '/eip/8015',
        source: 'ACD',
      },
      {
        id: 'eip-8151',
        eip: 8151,
        title: 'Account Code Restricted ecRecover',
        layer: 'EL',
        role: 'SFI',
        note: 'Moved to SFI at ACDE #251',
        href: '/eip/8151',
        source: 'ACD',
      },
      {
        id: 'eip-8163',
        eip: 8163,
        title: 'Reserve EXTENSION (0xae) opcode',
        layer: 'EL',
        role: 'SFI',
        note: 'Moved to SFI at ACDE #251',
        href: '/eip/8163',
        source: 'ACD',
      },
      {
        id: 'eip-8365',
        eip: 8365,
        title: 'Disallow new 0x00 validators',
        layer: 'CL',
        role: 'SFI',
        href: '/eip/8365',
        source: 'ACD',
      },
      {
        id: 'eip-8483',
        eip: 8483,
        title: 'Post-Quantum Material Registration',
        layer: 'CL',
        role: 'SFI',
        note: 'Moved into Heze (Jan 27 target) at ACDE #252',
        href: '/eip/8483',
        source: 'ACD',
      },
    ],
    recentDecisions: [
      {
        call: 'ACDE #252',
        date: 'Dec 29, 2026',
        summary: 'Roadmap split into Heze (CL+EL companion fork, Jan 27 target, takes EIP-8483), Izar (CL-only PQ Orbit, late Jan/early Feb), and Bogotá (Frame TX fork, spec freeze Jan 16–18, late Q1/early Q2). EIP-4758 dropped for PR #13016; EIP-8560 attester slashing pause moved to Jan 7; SSZ tree hashing adopted for Frame TX.',
        href: '/calls/acde/252',
      },
      {
        call: 'ACDE #251',
        date: 'Dec 17, 2026',
        summary: 'Most of the EL scope settled: 7851, 8151 and 8163 moved to SFI (7 confirmed total). 20 EIPs declined, including 7709, 8253, 8298, plus 8455 (RESERVOIR) and 8456 (CALLSTATUS).',
        href: '/calls/acde/251?tab=overview#notes',
      },
      {
        call: 'ACDC #193',
        date: 'Dec 2026',
        summary: 'FOCIL (EIP-7805) declined; Frame Transaction (EIP-8141) is the sole headliner.',
        href: '/calls/acdc',
      },
    ],
    markdownSummary: `## Hegotá / Heze-Izar-Bogotá (7 confirmed)
- ★ EIP-8141 (EL, Bogotá): Frame Transaction (sole headliner)
- EIP-7851 (EL, Bogotá): Code-Controlled EOA Delegation
- EIP-8015 (CL): Remove deposit and eth1data fields
- EIP-8151 (EL, Bogotá): Account Code Restricted ecRecover
- EIP-8163 (EL, Bogotá): Reserve EXTENSION (0xae) opcode
- EIP-8365 (CL): Disallow new 0x00 validators
- EIP-8483 (CL, Heze): Post-Quantum Material Registration
Note: At ACDE #252 (Dec 29, 2026), devs split the sequence into Heze (Jan 27, takes EIP-8483), Izar (CL-only PQ Orbit, late Jan/early Feb), and Bogotá (Frame TX, spec freeze Jan 16–18). EIP-4758 was dropped in favor of PR #13016.`,
  },
  {
    slug: 'izar',
    name: 'Izar',
    subtitle: 'Consensus Layer Only (EL unnamed)',
    status: 'CL Spec',
    confirmedCountLabel: '3 CL specs',
    items: [
      {
        id: 'izar-xmss',
        title: 'XMSS post-quantum validator signatures (replacing BLS)',
        layer: 'CL',
        role: 'CL Spec',
        href: 'https://ethereum.github.io/consensus-specs/specs/izar/beacon-chain/',
        source: 'consensus-specs',
      },
      {
        id: 'izar-vrf',
        title: 'VRF-based proposer selection',
        layer: 'CL',
        role: 'CL Spec',
        href: 'https://ethereum.github.io/consensus-specs/specs/izar/beacon-chain/',
        source: 'consensus-specs',
      },
      {
        id: 'izar-pq-prereg',
        title: 'Validator and builder post-quantum material preregistration',
        layer: 'CL',
        role: 'CL Spec',
        href: 'https://ethereum.github.io/consensus-specs/specs/izar/beacon-chain/',
        source: 'consensus-specs',
      },
    ],
    recentDecisions: [
      {
        call: 'consensus-specs',
        date: 'Dec 2026',
        summary: 'Beacon-chain spec defines 3 consensus-layer changes. Execution layer is not yet named or scoped.',
        href: 'https://ethereum.github.io/consensus-specs/specs/izar/beacon-chain/',
      },
    ],
    markdownSummary: `## Izar (3 CL specs, EL unscoped)
- XMSS post-quantum validator signatures, replacing BLS
- VRF-based proposer selection
- Validator and builder post-quantum material preregistration
Source: ethereum.github.io/consensus-specs/specs/izar/beacon-chain/`,
  },
  {
    slug: 'glamsterdam',
    name: 'Glamsterdam',
    subtitle: 'Gloas (CL) + Amsterdam (EL)',
    status: 'Upcoming',
    confirmedCountLabel: '20 SFI · 5 Net · 2 Info',
    metaEip: {
      eip: 7773,
      considered: 0,
      proposed: 0,
      declined: 37,
    },
    items: [
      { id: 'eip-7732', eip: 7732, title: 'Enshrined Proposer-Builder Separation (ePBS)', layer: 'CL', role: 'Headliner', href: '/eip/7732', source: 'ACD' },
      { id: 'eip-7928', eip: 7928, title: 'Block-Level Access Lists (BALs)', layer: 'EL', role: 'Headliner', href: '/eip/7928', source: 'ACD' },
      { id: 'eip-2780', eip: 2780, title: 'Resource-Based Intrinsic Transaction Gas', layer: 'EL', role: 'SFI', href: '/eip/2780', source: 'ACD' },
      { id: 'eip-7495', eip: 7495, title: 'SSZ ProgressiveContainer', layer: 'CL', role: 'SFI', href: '/eip/7495', source: 'ACD' },
      { id: 'eip-7688', eip: 7688, title: 'Forward Compatible Consensus Data Structures', layer: 'CL', role: 'SFI', href: '/eip/7688', source: 'ACD' },
      { id: 'eip-7708', eip: 7708, title: 'ETH Transfers Emit a Log', layer: 'EL', role: 'SFI', href: '/eip/7708', source: 'ACD' },
      { id: 'eip-7778', eip: 7778, title: 'Block Gas Accounting without Refunds', layer: 'EL', role: 'SFI', href: '/eip/7778', source: 'ACD' },
      { id: 'eip-7843', eip: 7843, title: 'SLOTNUM Opcode', layer: 'EL', role: 'SFI', href: '/eip/7843', source: 'ACD' },
      { id: 'eip-7916', eip: 7916, title: 'SSZ ProgressiveList', layer: 'CL', role: 'SFI', href: '/eip/7916', source: 'ACD' },
      { id: 'eip-7954', eip: 7954, title: 'Increase Maximum Contract Size', layer: 'EL', role: 'SFI', href: '/eip/7954', source: 'ACD' },
      { id: 'eip-7976', eip: 7976, title: 'Increase Calldata Floor Cost', layer: 'EL', role: 'SFI', href: '/eip/7976', source: 'ACD' },
      { id: 'eip-7981', eip: 7981, title: 'Increase Access List Cost', layer: 'EL', role: 'SFI', href: '/eip/7981', source: 'ACD' },
      { id: 'eip-7997', eip: 7997, title: 'Deterministic Factory Contract', layer: 'EL', role: 'SFI', href: '/eip/7997', source: 'ACD' },
      { id: 'eip-8024', eip: 8024, title: 'Backward Compatible SWAPN, DUPN, EXCHANGE', layer: 'EL', role: 'SFI', href: '/eip/8024', source: 'ACD' },
      { id: 'eip-8037', eip: 8037, title: 'State Creation Gas Cost Increase', layer: 'EL', role: 'SFI', href: '/eip/8037', source: 'ACD' },
      { id: 'eip-8038', eip: 8038, title: 'State-Access Gas Cost Update', layer: 'EL', role: 'SFI', href: '/eip/8038', source: 'ACD' },
      { id: 'eip-8045', eip: 8045, title: 'Exclude Slashed Validators from Proposing', layer: 'CL', role: 'SFI', href: '/eip/8045', source: 'ACD' },
      { id: 'eip-8061', eip: 8061, title: 'Increase Exit and Consolidation Churn', layer: 'CL', role: 'SFI', href: '/eip/8061', source: 'ACD' },
      { id: 'eip-8246', eip: 8246, title: 'Remove SELFDESTRUCT Burn', layer: 'EL', role: 'SFI', href: '/eip/8246', source: 'ACD' },
      { id: 'eip-8282', eip: 8282, title: 'Builder Execution Requests', layer: 'CL', role: 'SFI', href: '/eip/8282', source: 'ACD' },
      { id: 'eip-7975', eip: 7975, title: 'eth/70', layer: 'EL', role: 'Networking', href: '/eip/7975', source: 'ACD' },
      { id: 'eip-8070', eip: 8070, title: 'eth/72 Sparse Blobpool', layer: 'EL', role: 'Networking', href: '/eip/8070', source: 'ACD' },
      { id: 'eip-8136', eip: 8136, title: 'Cell-Level Deltas', layer: 'CL', role: 'Networking', href: '/eip/8136', source: 'ACD' },
      { id: 'eip-8159', eip: 8159, title: 'eth/71 BAL Exchange', layer: 'EL', role: 'Networking', href: '/eip/8159', source: 'ACD' },
      { id: 'eip-8189', eip: 8189, title: 'snap/2 BAL-Based State Healing', layer: 'EL', role: 'Networking', href: '/eip/8189', source: 'ACD' },
      { id: 'eip-7904', eip: 7904, title: 'Compute Gas Cost Analysis', layer: 'EL', role: 'Informational', href: '/eip/7904', source: 'ACD' },
      { id: 'eip-8261', eip: 8261, title: 'Gas Limit Schedule', layer: 'EL', role: 'Informational', href: '/eip/8261', source: 'ACD' },
    ],
    recentDecisions: [
      {
        call: 'Scheduled Scope',
        date: '2026',
        summary: '20 SFI (2 headliners + 18), 5 Networking, 2 Informational. 0 Considered, 0 Proposed, 37 Declined.',
        href: '/upgrade/glamsterdam',
      },
    ],
    markdownSummary: `## Glamsterdam (20 SFI, 5 Networking, 2 Informational)
Headliners: ★ EIP-7732 (CL, ePBS), ★ EIP-7928 (EL, BALs)
SFI (18): EIP-2780, 7495, 7688, 7708, 7778, 7843, 7916, 7954, 7976, 7981, 7997, 8024, 8037, 8038, 8045, 8061, 8246, 8282
Networking (5): EIP-7975, 8070, 8136, 8159, 8189
Informational (2): EIP-7904, 8261`,
  },
];
