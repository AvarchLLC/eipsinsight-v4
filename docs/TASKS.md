# EIPsInsight — Active Tasks

> Audit baseline: December 2026.
> Goal: Keep only pending work here; moved completed items to archive.

---

## 1. Technical Debt & Modularization (Optional Refactor)

| No. | Task | Priority | Est. | Where | Notes |
|-----|------|----------|------|-------|-------|
| 2.1 | Refactor `analytics.ts` procedure | P1 | 6h | `src/server/orpc/procedures/analytics.ts` | File is ~280KB. Split into `contributor-analytics.ts`, `editor-analytics.ts`, etc. |
| 2.2 | Refactor `explore.ts` procedure | P1 | 4h | `src/server/orpc/procedures/explore.ts` | File is ~130KB; needs better domain isolation. |

---

## Archived (Completed / Implemented)

| Item | Status |
|------|--------|
| PR Detail Page (`/pr/[repo]/[number]`) | ✅ Implemented |
| Issue Detail Page (`/issue/[repo]/[number]`) | ✅ Implemented |
| About, Privacy, Grants, Terms pages | ✅ Implemented |
| Feedback Operations Dashboard (`/admin/feedback`) | ✅ Implemented |
| Contributor Activity Heatmaps | ✅ Implemented |
| Editor Activity Heatmaps | ✅ Implemented |
| Status Transition Stacked Charts | ✅ Implemented |
| AI EIP Summarizer API | ✅ Implemented |
| API token management UI | ✅ Implemented |
| Stripe payment tiers + checkout | ✅ Implemented |
| News & Videos page implementations | ✅ Implemented |
| Analytics export (CSV/JSON) | ✅ Implemented |
| Author page navigation | ✅ Implemented |
| Explicit API CORS policy (`src/app/api/rpc/[...rest]/route.ts`) | ✅ Implemented |
| Vitest unit testing setup + starter auth/curation tests (`bun run test`) | ✅ Implemented |
| Playwright E2E setup + smoke suite (`bun run test:e2e`) | ✅ Implemented |
| Legacy `src/lib/persona.ts` persona system | ✅ Superseded / Removed |
| Procedure-level auth policy audit (`1.1`) | ✅ Audited (admin mutations verified with `requireAdmin`) |
| Enforce API token scopes (`optionalAuthWithScope` across proposals/upgrades/insights/governance + writes) (`1.2`) | ✅ Implemented |
| Wire `applyRateLimit` consistently into `optionalAuthProcedure` & `protectedProcedure` (`1.3`) | ✅ Implemented |
| Verify `/upgrade/cancun` & `/resources/docs` links (`2.3`) | ✅ Verified live (`cancun` slug in `upgrades` table) |
| Core oRPC procedure unit tests (`proposals`, `standards`, `analytics`) (`3.3`) | ✅ Implemented (`bun run test`) |
| Lifecycle-first mapping doc (`docs/lifecycle-mapping.md`) (`4.1`) | ✅ Implemented |
| Align `docs/architecture.md` & `docs/sitemap.md` with live routing (`4.3`) | ✅ Implemented |
