---
title: "Why EIP-7702 Delegations Pulled Back in Late 2026, and What ACD Is Debating Next"
slug: "why-eip-7702-delegations-pulled-back-in-late-2026"
date: 2026-12-04
author: "Dhanush Naik"
category: "Research"
tags: ["EIP-7702", "Account Abstraction", "Security", "ACDE", "Pectra", "Hegota", "Research"]
readTime: 6
featured: true
excerpt: "Ethereum mainnet type-4 transactions dropped ~48% from 1.67M in October 2026 to 870.5k in November. Here is what our ClickHouse and Reth data, plus ACDE #250, reveal about why delegations cooled off without collapsing."
summaryPoints:
  - "Type-4 transactions fell ~48% from 1.67M in Oct 2026 (1.51% of mainnet) to 870.5k in Nov 2026 (1.36% share)."
  - "The pullback followed the Oct 29 Binance 14 delegation exploit, strict wallet allowlists, and chain_id 0 blocks."
  - "In our 4,000-tx Reth sample, 97% of mainnet authorizations still point to real smart-account contracts."
  - "At ACDE #250 (Dec 3, 2026), core devs kept SETCODEFROM (EIP-8298) in bogota-devnet-3 while debating EIP-7851 and deferring EIP-8151."
---

# Why EIP-7702 Delegations Pulled Back in Late 2026, and What ACD Is Debating Next

After surging to **1.71 million** transactions in August 2026 and **1.67 million** in October 2026, Ethereum’s [EIP-7702](/eip/7702) set-code (`type-4`) volume dropped **~48%** in November 2026 to **870,502** transactions, with unique sending accounts falling from **51,253** in October (and a peak of **67,655** in September) to **39,736** in November.

At first glance, that looks like a crisis of confidence. Yet look one column deeper in our [ClickHouse mainnet dataset](/aa/eip-7702) (`12,083,230` type-4 transactions since Pectra through December 4, 2026) and our [Reth node forensics report](/research/eip-7702): **1.36% of all Ethereum mainnet transactions in November** still used EIP-7702 (up from `0.21%` at Pectra launch and `0.56%` in November 2025), and **97%** of sampled mainnet authorizations point to real smart-account contracts.

So why did volume pull back so sharply right after October, and what does it mean for the next delegation-shaped designs currently moving through All Core Devs?

---

## 1. The Four Drivers Behind the November 2026 Pullback

### 1. The October 29 Binance Breach Changed Custody Threat Models
On October 29, 2026, attackers compromised an internal MPC signing service at Binance, stealing roughly **$6.3 billion** across multiple chains. On Ethereum (**Binance 14**, estimated by Blockaid at **~$2.5 billion** in the first major operation), TRM Labs traced a single transaction packing **50 consecutive-nonce EIP-7702 authorizations**.

Ethereum’s protocol rules were not broken (the signatures were valid), but EIP-7702 amplified the blast radius. Instead of a single transfer, one applied authorization installed persistent attacker code (`0xef0100 || address`) that kept draining even *incoming* deposits after withdrawals were paused.

### 2. Wallets Locked Down Open Delegation & Blocked `chain_id: 0`
Across late 2025 and late 2026, major wallets and hardware signers moved away from permissive delegation UX:
- Enforcing **audited, immutable contract allowlists** (avoiding upgradeable proxies and metamorphic targets).
- Blocking **`chain_id: 0`** universal authorizations that replay across every chain with a matching nonce.
- Shifting dApps onto wallet interfaces like **[ERC-5792](/erc/5792)** and **[ERC-6900](/erc/6900)** rather than raw site-initiated 7702 signing prompts.
- Adding in-wallet opt-out and revocation controls, culminating in `ethereum.org`’s December 4, 2026 guide on checking and clearing delegations across every chain (including zero-balance networks).

### 3. Academic & Formal Verification Scrutiny Exposed Subtle Edges
Empirical and formal research made the hidden risks explicit:
- **USENIX Security ’26 (Huang et al.):** Across **3,664,166** authorization transactions on seven chains before July 15, 2025, **over 63%** were associated with malicious EOA attacks (**924** malicious contracts, **$2.36M** confirmed losses, **$10.14M** exposed). Because attackers often re-delegate to harmless code afterward, only full authorization history reveals the compromise.
- **DelegProof (Qian et al., Tamarin 1.12.0):** Machine-checked proofs confirmed that in **[ERC-4337](/erc/4337) v0.8/v0.9**, `initEip7702Sender` runs *before* `validateUserOp` (requiring an **account-bound** `initWithSig`), that `[delegate, revoke]` bundles can silently no-op under nonce races, and that delegated EOAs break legacy `msg.sender == tx.origin` and **[ERC-1271](/erc/1271)** assumptions.
- **Protocol-level opt-out:** On October 30, 2026, developers drafted a Core EIP for **Permanent EOA Delegation Opt-Out** so owners can permanently disable 7702 delegation on an address.

### 4. Cooling of Sponsored / Relayer Volume Spikes
In August (`1.71M` txns, `52.2k` senders) and October (`1.67M` txns, `51.3k` senders), mainnet averaged **~32.6 type-4 transactions per sender**, reflecting heavy sponsored/relayer activity. In November (`870.5k` txns, `39.7k` senders), intensity normalized to **~21.9 txns/sender** as wallets tightened delegation policies.

---

## 2. What Core Devs Just Discussed at ACDE #250 (December 3, 2026)

Even as EIP-7702 settles into stricter wallet guardrails, All Core Devs is already debating the **next delegation-like primitive** on the Hegota / post-quantum Frame Transactions (**EIP-8141**) path:

- **`SETCODEFROM` (`EIP-8298`) stays in `bogota-devnet-3`:** Following **ACDT #105** (Nov 30, 2026, which updated `EIP-8298` with PR #12716 alongside Proof Frame), **ACDE #250** kept `SETCODEFROM` in `bogota-devnet-3` scope to gather implementation feedback.
- **`EIP-7851` (`SETSELFDELEGATE`) proposed as a simpler alternative:** Raised at ACDE #250 as a leaner alternative to `SETCODEFROM` (`EIP-8298`), scheduled for debate on the Tuesday EL-PQ breakout call.
- **`EIP-8151` (`ecRecover` restriction) deferred:** Disabling `ecrecover` on migrated accounts proved contentious because protocols that rely solely on `ecrecover` could lock user funds. The majority view at ACDE #250 was to defer `EIP-8151` until an actual attack is confirmed.

---

## Bottom Line

EIP-7702 did not fail; **unrestricted, blind-signed delegation failed**. November’s ~48% volume pullback reflects wallets closing `chain_id: 0` replay, restricting delegates to audited immutable contracts, and reacting to the October 29 Binance exploit. Meanwhile, real smart-account usage remains durable at **1.36% of all Ethereum mainnet transactions**, and the lessons from 7702 are actively shaping how core devs evaluate `SETCODEFROM`, `EIP-7851`, and `EIP-8151` for Hegota.

Explore the full dataset and Tamarin proof breakdown on our **[EIP-7702 Research Page](/research/eip-7702)** and **[live AA Dashboard](/aa/eip-7702)**.
