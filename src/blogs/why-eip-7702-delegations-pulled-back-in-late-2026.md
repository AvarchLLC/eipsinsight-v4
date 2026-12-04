---
title: "Why EIP-7702 delegations dropped in November (and what ACD is debating next)"
slug: "why-eip-7702-delegations-pulled-back-in-late-2026"
date: 2026-12-04
author: "Dhanush Naik"
category: "Research"
tags: ["EIP-7702", "Account Abstraction", "Security", "ACDE", "Pectra", "Hegota", "Research"]
readTime: 5
featured: true
excerpt: "Ethereum mainnet type-4 transactions dropped ~48% from 1.67M in October 2026 to 870.5k in November, yet 7702 still accounts for 1.36% of all mainnet transactions. Here is what our mainnet data and ACDE #250 show."
summaryPoints:
  - "Type-4 volume fell from 1.67M in October 2026 (1.51% of mainnet) to 870.5k in November (1.36% share)."
  - "The drop followed the Oct 29 Binance 14 delegation exploit, stricter wallet allowlists, and chain_id: 0 blocks."
  - "In our 4,000-tx mainnet sample, 97% of authorizations still point to real smart-account contracts."
  - "At ACDE #250 (Dec 3, 2026), core devs kept SETCODEFROM (EIP-8298) in bogota-devnet-3 while debating EIP-7851 and deferring EIP-8151."
---

# Why EIP-7702 delegations dropped in November (and what ACD is debating next)

Mainnet [EIP-7702](/eip/7702) transactions hit 1.71 million in August 2026 and 1.67 million in October. In November, volume dropped ~48% to 870,502 transactions, and unique sending accounts fell from 51,253 (after peaking at 67,655 in September) to 39,736.

If you only look at that drop, it looks like users walked away from 7702. Check the rest of our [mainnet dataset](/aa/eip-7702) (`12,083,230` type-4 transactions since Pectra through December 4, 2026) and our [decoded authorization samples](/research/eip-7702), though, and the picture is quieter: 1.36% of all Ethereum mainnet transactions in November still used EIP-7702 (up from 0.21% at launch and 0.56% a year ago), and 97% of sampled mainnet authorizations point to real smart-account contracts.

What changed between October and November was mostly wallet policy and custody paranoia.

| Month | Type-4 txns | Unique senders | Share of mainnet |
| --- | ---: | ---: | ---: |
| Jul 2026 | 1,332,545 | 57,342 | 0.96% |
| Aug 2026 | 1,706,747 | 52,199 | 1.22% |
| Sep 2026 | 934,208 | 67,655 | 1.44% |
| Oct 2026 | 1,670,722 | 51,253 | 1.51% |
| Nov 2026 | 870,502 | 39,736 | 1.36% |

## What drove the November drop

On October 29, 2026, attackers compromised an internal MPC signing service at Binance and drained roughly USD 6.3B across multiple chains. On Ethereum (Binance 14, estimated by Blockaid at ~USD 2.5B in the first major operation), TRM Labs traced a single transaction packing **50 consecutive-nonce EIP-7702 authorizations**. Ethereum's protocol rules worked as written; the signatures were valid. The problem was persistence: once one authorization landed on-chain, the `0xef0100` designator stayed active and kept draining incoming deposits even after withdrawals were paused.

Wallets and hardware signers had already been tightening delegation UX since the mid-2025 CrimeEnjoyor wave, and the Binance breach accelerated that lock-down. Major wallets moved to audited, immutable contract allowlists (avoiding proxies and metamorphic contracts), blocked `chain_id: 0` authorizations that replay across chains with matching nonces, and pushed dApps toward wallet interfaces like [ERC-5792](/erc/5792) and [ERC-6900](/erc/6900) instead of raw site-initiated signing prompts. On December 4, `ethereum.org` also published an official guide on checking delegations across every chain (including zero-balance networks) and revoking them inside your wallet.

Academic and formal work made the edge cases harder to ignore too. Huang et al. (USENIX Security '26) studied 3,664,166 authorization transactions across seven chains before July 15, 2025 and tied over 63% to attacks on EOAs (924 malicious contracts, USD 2.36M in confirmed losses, USD 10.14M exposed). Then *DelegProof* (Qian et al., Tamarin 1.12.0) machine-checked the [ERC-4337](/erc/4337) v0.8/v0.9 pipeline and showed why unbound `initEip7702Sender` calls can be front-run, how `[delegate, revoke]` bundles can silently no-op under nonce races, and how delegated EOAs break legacy `msg.sender == tx.origin` and [ERC-1271](/erc/1271) assumptions. On October 30, developers also drafted [EIP-8476](/eip/8476) (Permanent EOA Delegation Opt-Out) for owners who want to disable 7702 on an address permanently.

Part of the October-to-November drop is also just relayer intensity normalizing. Both August (`1.71M` txns, `52.2k` senders) and October (`1.67M` txns, `51.3k` senders) averaged ~32.6 type-4 transactions per sender; November normalized to ~21.9 transactions per sender.

## What ACD just discussed on December 3

Even with 7702 settling into stricter wallet rules, All Core Devs is already dealing with the next delegation-shaped primitive on the Hegota / Frame Transactions ([EIP-8141](/eip/8141)) roadmap.

At [ACDE #250](/calls/acde/250) on December 3, 2026 (following ACDT #105 on November 30):

- **`SETCODEFROM` ([EIP-8298](/eip/8298))** stayed in `bogota-devnet-3` scope so client teams can gather implementation feedback.
- **`EIP-7851` (`SETSELFDELEGATE`)** was proposed as a simpler alternative to `SETCODEFROM`, to be debated on Tuesday's EL-PQ breakout call.
- **`EIP-8151` (`ecRecover` restriction)** ran into pushback because disabling `ecrecover` on migrated accounts would lock funds in contracts that rely solely on `ecrecover`; most participants favored deferring `EIP-8151` until an actual attack is confirmed.

Right now, EIP-7702 sits at a stable 1.36% share of Ethereum mainnet traffic with 2% to 5% transaction failure rates. Unrestricted blind-signing got priced out by wallet defaults, while real smart-account usage kept running underneath.

You can inspect the monthly charts and authorization sample on our [EIP-7702 research page](/research/eip-7702) or check the [live AA dashboard](/aa/eip-7702).
