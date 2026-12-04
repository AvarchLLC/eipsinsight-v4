# EIPsInsight — Lifecycle-First Product Mapping

> Maps the Ethereum standards lifecycle (**Idea → Draft → Review → Merge → Upgrade → Post-upgrade**) to live EIPsInsight surfaces and APIs.

| Stage | What Happens | Primary Surfaces | Supporting Tools & APIs |
| --- | --- | --- | --- |
| **1. Idea** | Problem exploration, early research, community discussion | `/research`, `/calls`, `/search`, `/blogs` | `/aa`, `/pq`, `/blobs`, `/mempool`, `search.*` |
| **2. Draft** | Initial EIP/ERC/RIP spec authored and PR opened | `/eip-builder`, `/standards`, `/eip/:n`, `/erc/:n`, `/rip/:n` | `proposals.getProposal`, `curate-proposal.ts` (plain-language & enterprise summaries) |
| **3. Review** | Peer & editor review, `Review` / `Last Call` transitions, bottleneck tracking | `/board`, `/analytics/prs`, `/analytics/editors`, `/analytics/reviewers`, `/insights/commentary` | `/pr/:repo/:n`, `/issue/:repo/:n`, `governance.*`, `tools.getOpenPRBoard` |
| **4. Merge** | Editorial approval, status transitions (`Final`, `Living`, `Stagnant`, `Withdrawn`), monthly & weekly digests | `/insights`, `/insights/weekly`, `/insights/custom`, `/timeline`, `/contributors` | `insights.*`, `analytics.*`, CSV report exports |
| **5. Upgrade** | Core EIPs scheduled into network forks (SFI/CFI/DFI), client teams & devnets | `/upgrade`, `/upgrade/[slug]`, `/upgrade/schedule`, `/upgrade/devnets`, `/upgrade/eips` | `upgrades.*`, `clientPriority.*`, `devnets.*`, `/decisions` |
| **6. Post-upgrade** | On-chain adoption, ecosystem impact, enterprise readiness, historical archive | `/adoption`, `/adoption/[id]`, `/upgrade/archive`, `/dashboard/watchlist`, `/eip/:n?enterprise=1` | `adoption.*`, `subscriptions.*`, `eip_curations.enterprise_impact` |
