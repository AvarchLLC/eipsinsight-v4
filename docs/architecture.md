# EIPsInsight — Architecture & Routing

> **Aligned with live App Router routes (December 2026).** See [TASKS.md](./TASKS.md) for active engineering tasks and [lifecycle-mapping.md](./lifecycle-mapping.md) for lifecycle-to-surface mapping.

## Top-Level Structure

| Path | Description | Status |
|------|-------------|--------|
| `/` | Home — Ledger landing & quick explorer | ✅ |
| `/landing` | Marketing / overview landing page | ✅ |
| `/dashboard` | Personal & platform dashboard (`/dashboard/watchlist`) | ✅ |
| `/explore` | Explore hub (`/years`, `/status`, `/roles`, `/trending`) | ✅ |
| `/search` | Unified search (EIPs, ERCs, RIPs, PRs, issues, authors) | ✅ |
| `/standards` | Standards registry (EIPs, ERCs, RIPs) | ✅ |
| `/analytics` | Analytics hub (`/eips`, `/prs`, `/issues`, `/editors`, `/reviewers`, `/authors`, `/contributors`) | ✅ |
| `/contributors` | Contributor intelligence & profiles (`/contributors/[name]`) | ✅ |
| `/insights` | Monthly protocol insight (`/weekly`, `/custom`, `/commentary`) | ✅ |
| `/tools` | Tools hub (`/board`, `/eip-builder`, `/dependencies`, `/timeline`) | ✅ |
| `/upgrade` | Network Upgrades (`/upgrade/[slug]`, `/schedule`, `/devnets`, `/eips`, `/archive`) | ✅ |
| `/calls` | AllCoreDevs & governance calls (`/calls/[series]`, `/decisions`, `/recap`) | ✅ |
| `/adoption` | Standards adoption & value moved (`/adoption/[id]`) | ✅ |
| `/research` | Deep research tracks (`/aa`, `/pq`, `/blobs`, `/mempool`, `/lucid`, `/research/glamsterdam`, `/research/eip-7702`) | ✅ |
| `/resources` | Resources (`/docs`, `/faq`, `/milestones`, `/news`, `/videos`, `/blogs`) | ✅ |
| `/leaderboard` | Governance & contributor leaderboard | ✅ |
| `/api-tokens` | API token management | ✅ |
| `/profile` & `/settings` | User profile, preferences, and billing (`/settings/billing`) | ✅ |
| `/admin` | Admin operations (`/blogs`, `/curations`, `/client-priority`, `/editors`, `/feedback`, `/videos`, `/weekly-recap`) | ✅ |
| `/login` | Auth login (`/verify-request`) | ✅ |

---

## Canonical Feature URLs

| URL | Content |
|-----|---------|
| `/upgrade/pectra` | Pectra upgrade |
| `/upgrade/fusaka` | Fusaka upgrade |
| `/upgrade/glamsterdam` | Glamsterdam upgrade |
| `/upgrade/hegota` | Hegotá upgrade |
| `/eip/1559` | EIP-1559 detail page |
| `/erc/20` | ERC-20 detail page |
| `/rip/7212` | RIP-7212 detail page |
| `/pr/:repo/:number` | PR detail page |
| `/issue/:repo/:number` | Issue detail page |
| `/analytics/prs` | PRs & issues analytics |
| `/analytics/editors` | Editors analytics |
| `/insights` | Monthly insight report |
| `/insights/weekly` | Weekly insight report |
| `/insights/custom` | Custom timeline insight report |
| `/board` | Open PR & proposals board |

---

## Next.js App Router Structure (Summary)

```
src/app/
  (public)/page.tsx                  → /
  (auth)/login/, verify-request/     → /login, /verify-request
  (proposal)/[repo]/[number]/        → /eip/:n, /erc/:n, /rip/:n
  (tools)/                           → /tools, /board, /eip-builder, /dependencies, /timeline
  analytics/                         → /analytics, /eips, /prs, /issues, /editors, /reviewers, /authors, /contributors
  contributors/                      → /contributors, /contributors/[name]
  insights/                          → /insights, /weekly, /custom, /commentary
  upgrade/                           → /upgrade, /[slug], /schedule, /devnets, /eips, /archive
  standards/                         → /standards
  explore/                           → /explore, /years, /status, /roles, /trending
  search/                            → /search
  calls/, decisions/, recap/         → /calls, /calls/[series], /decisions, /recap
  adoption/, blobs/, mempool/        → /adoption, /adoption/[id], /blobs, /mempool
  aa/, pq/, lucid/, research/        → /aa/*, /pq/*, /lucid/*, /research/*
  resources/, blogs/                 → /resources/*, /blogs, /blogs/[slug]
  pr/[repo]/[number]/, issue/[repo]/[number]/ → /pr/*, /issue/*
  admin/                             → /admin/* (admin auth required)
  dashboard/, profile/, settings/    → /dashboard, /dashboard/watchlist, /profile, /settings/*
```

---

## Redirects (`next.config.ts`)

| Source | Destination |
|--------|-------------|
| `/standards-by-repo` | `/standards` |
| `/n-w-upgrades` | `/upgrade` |
| `/eips/:path*` | `/eip/:path*` |
| `/ercs/:path*` | `/erc/:path*` |
| `/rips/:path*` | `/rip/:path*` |
| `/insights/year-month-analysis` | `/insights` |
| `/tools/board` | `/board` |
| `/tools/eip-builder` | `/eip-builder` |
| `/tools/dependencies` | `/dependencies` |
| `/tools/timeline` | `/timeline` |
