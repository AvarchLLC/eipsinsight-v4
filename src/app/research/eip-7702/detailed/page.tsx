import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ExternalLink } from 'lucide-react';
import { PageHead } from '@/components/ledger/page-head';

export const metadata: Metadata = {
  title: 'EIP-7702 Explained Simply: Risks, Data & Fixes | EIPsInsight Research',
  description:
    'A plain-English breakdown of every EIP-7702 concept: how delegation works, why attacks happened, what formal proofs found, and what ACDE #250 is debating next.',
};

const CONCEPTS = [
  {
    term: 'What is an EOA vs. a Delegate?',
    simple:
      'An EOA (Externally Owned Account) is a normal wallet controlled by one private key. EIP-7702 lets that wallet sign a short message ("authorization") that points it to a smart contract ("delegate"), so the wallet temporarily or permanently runs that contract’s code as its own.',
  },
  {
    term: 'What does 0xef0100 || address mean?',
    simple:
      'When your authorization is processed, Ethereum writes a 23-byte pointer (0xef0100 followed by the contract address) into your account’s code slot. It stays there, even if the transaction fails, until you replace it or revoke it by delegating to 0x0.',
  },
  {
    term: 'Why did 63% of early authorizations look malicious?',
    simple:
      'A USENIX Security ’26 study looked at 3.66M authorizations across 7 chains before July 15, 2025, right during the CrimeEnjoyor phishing wave. Attackers tricked users into signing delegations to tiny "sweeper" contracts that drain any ETH or tokens as soon as they arrive, then sometimes re-delegated to harmless contracts to hide tracks.',
  },
  {
    term: 'Why does our mainnet data show 97% real wallets instead?',
    simple:
      'Two reasons: different window and different metric. By late 2026 on Ethereum mainnet, major wallets blocked chain_id: 0 and restricted users to audited allowlists. Measuring current mainnet volume (our 4,000-tx sample, Dec 2026), 97% of authorizations go to real smart-account contracts (0.77–24.5 KB) and 3% are revocations.',
  },
  {
    term: 'Why did volume drop ~48% in November 2026?',
    simple:
      'After peaking at 1.71M (Aug) and 1.67M (Oct), type-4 transactions fell to 870.5k in November (39.7k unique senders) following the October 29 Binance 14 exploit (~$2.5B on Ethereum via 50 consecutive-nonce 7702 authorizations from a compromised MPC signer), tighter wallet lock-downs, and cooled relayer bursts.',
  },
  {
    term: 'What is chain_id: 0 cross-chain replay?',
    simple:
      'If an authorization sets chain_id = 0, that exact signature is valid on EVERY EVM chain where your account’s nonce matches (brand-new accounts at nonce 0 are exposed everywhere). Banning chain_id = 0 eliminates cross-chain replay.',
  },
  {
    term: 'Why is ERC-4337 EntryPoint initialization risky?',
    simple:
      'In ERC-4337 v0.8/v0.9, the EntryPoint calls initEip7702Sender before checking validateUserOp. Without an account-bound signature over the setup data (initWithSig with EIP-712 domain separation), an attacker can front-run your wallet’s initialization.',
  },
  {
    term: 'How can a temporary [delegate, revoke] bundle silently fail?',
    simple:
      'Authorization lists skip invalid tuples instead of reverting the transaction. If an attacker consumes nonces n and n+1 first (e.g. from earlier phished signatures), your [delegate @ n, revoke @ n+1] transaction still succeeds while skipping the revoke and leaving the malicious delegate installed.',
  },
  {
    term: 'Why do ERC-1271 and tx.origin checks break?',
    simple:
      'Contracts used to assume "if an account has code, it’s a smart contract; if msg.sender == tx.origin, it’s a plain EOA." Under 7702, an EOA can have code at any moment, hijacking ERC-1271 isValidSignature fallbacks and bypassing tx.origin guards.',
  },
  {
    term: 'What is ERC-7201 namespaced storage?',
    simple:
      'Switching delegates does not wipe your account’s storage slots. If Delegate A wrote an address to slot 0 and Delegate B reads slot 0 as a token balance, things break. ERC-7201 prefixes storage keys per delegate so slots never collide.',
  },
  {
    term: 'What is SETCODEFROM (EIP-8298) vs. EIP-7851 vs. EIP-8151?',
    simple:
      'On the post-quantum / Frame Transactions (EIP-8141) roadmap discussed at ACDE #250 (Dec 3, 2026), core devs kept SETCODEFROM (EIP-8298) in bogota-devnet-3, proposed EIP-7851 (SETSELFDELEGATE) as a simpler alternative, and treated EIP-8151 (restricting ecrecover) as the controversial piece, because it could break signature-based access (like ERC-2612 permits) in some legacy contracts.',
  },
  {
    term: 'How do I check and revoke a delegation safely?',
    simple:
      'Follow ethereum.org’s guide: check block explorers across every chain (even 0-balance chains), revoke inside your wallet’s own security settings (not on random websites), and never send ETH to top up a compromised EOA because a sweeper can drain it in the same block.',
  },
];

export default function Eip7702DetailedPage() {
  return (
    <div data-ledger className="min-h-screen">
      <PageHead
        eyebrow="EIPsInsight research"
        title={<>EIP-7702, plain-English notes</>}
        lead="How 7702 delegation works, why the 63% and 97% numbers both hold up, and what ACDE #250 is changing next."
      />

      <div className="wrap py-6 sm:py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link href="/research/eip-7702" className="btn inline-flex items-center gap-1.5 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to visual report
          </Link>
          <div className="flex flex-wrap gap-2">
            <Link href="/blogs/why-eip-7702-delegations-pulled-back-in-late-2026" className="btn inline-flex items-center gap-1.5 text-xs">
              Read the Nov pullback post <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link href="/aa/eip-7702" className="btn btn-primary inline-flex items-center gap-1.5 text-xs">
              Live 7702 dashboard <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {CONCEPTS.map((c, idx) => (
            <article
              key={c.term}
              className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5"
            >
              <div className="mb-1.5 font-mono text-[11px] font-semibold text-[var(--brand-strong)]">
                {String(idx + 1).padStart(2, '0')}
              </div>
              <h2 className="text-base font-semibold text-[var(--ink)]">{c.term}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">{c.simple}</p>
            </article>
          ))}
        </div>

        <div className="mt-8 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="eyebrow mb-2.5">Primary sources &amp; specs</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--ink-muted)]">
            <Link href="/eip/7702" className="text-[var(--brand-strong)] hover:underline">EIP-7702</Link>
            <Link href="/erc/4337" className="text-[var(--brand-strong)] hover:underline">ERC-4337</Link>
            <Link href="/erc/7201" className="text-[var(--brand-strong)] hover:underline">ERC-7201</Link>
            <Link href="/erc/5792" className="text-[var(--brand-strong)] hover:underline">ERC-5792</Link>
            <Link href="/erc/7779" className="text-[var(--brand-strong)] hover:underline">ERC-7779</Link>
            <a href="https://ethereum.org/guides/how-to-check-and-remove-eip-7702-delegation/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
              ethereum.org removal guide <ExternalLink className="h-3 w-3" />
            </a>
            <a href="https://www.usenix.org/conference/usenixsecurity26/presentation/huang-mingyuan" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
              USENIX Security &apos;26 <ExternalLink className="h-3 w-3" />
            </a>
            <a href="https://github.com/chengyu-cs/delegproof-artifact" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
              DelegProof (Tamarin) <ExternalLink className="h-3 w-3" />
            </a>
            <a href="https://www.dgi.io/2026-11-04-binance-eip-7702-delegation-security/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--brand-strong)] hover:underline">
              DGI Binance report <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
