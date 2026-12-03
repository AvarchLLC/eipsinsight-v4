# EIPsInsight — Active Tasks

> Audit baseline: December 2026.
> Goal: Keep only pending work here; moved completed items to archive.

---

## 1. API Security, Scopes, and Limits

| No. | Task | Priority | Est. | Where | Notes |
|-----|------|----------|------|-------|-------|
| 1.1 | Procedure-level auth policy audit | P0 | 3h | `src/server/orpc/procedures/*` | Confirm each procedure is intentionally `publicProcedure`, `optionalAuthProcedure`, or `protectedProcedure`. |
| 1.2 | Enforce API token scopes across remaining procedures | P0 | 3h | `src/server/orpc/procedures/*` | `requireScope` is wired in `pageComment.ts`, `feedback.ts`, `commentVote.ts`; audit and apply to remaining token-accessible procedures. |
| 1.3 | Wire rate limiting consistently into oRPC | P0 | 3h | `src/server/orpc/middleware/rate-limit.ts` | Rate-limit middleware exists and is used in `/api/example`; attach consistently across oRPC procedures. |

---

## 2. Technical Debt & Modularization

| No. | Task | Priority | Est. | Where | Notes |
|-----|------|----------|------|-------|-------|
| 2.1 | Refactor `analytics.ts` procedure | P1 | 6h | `src/server/orpc/procedures/analytics.ts` | File is ~280KB. Split into `contributor-analytics.ts`, `editor-analytics.ts`, etc. |
| 2.2 | Refactor `explore.ts` procedure | P1 | 4h | `src/server/orpc/procedures/explore.ts` | File is ~130KB; needs better domain isolation. |
| 2.3 | Fix stale `/upgrade/cancun` internal links | P0 | 30m | `src/data/resources/featured.ts`, `src/components/upgrade/upgrade-stats-panel.tsx`, `src/app/oldupgrade/page.tsx` | `/resources/getting-started` is already resolved; `/upgrade/cancun` references remain. |

---

## 3. Testing Infrastructure

| No. | Task | Priority | Est. | Where | Notes |
|-----|------|----------|------|-------|-------|
| 3.3 | Expand unit test coverage across remaining oRPC procedures | P1 | 6h | `src/server/orpc/procedures` | Vitest (`bun run test`) and Playwright (`bun run test:e2e`) are configured with starter auth/curation/smoke tests; expand coverage to `proposals`, `standards`, and `analytics`. |

---

## 4. Product IA & Content

| No. | Task | Priority | Est. | Where | Notes |
|-----|------|----------|------|-------|-------|
| 4.1 | Add lifecycle-first mapping doc | P1 | 2h | `docs/` | Add “Idea → Draft → Review → Merge → Upgrade → Post-upgrade” mapping to product surfaces. |
| 4.3 | Align docs with live routing | P1 | 1h | `docs/architecture.md`, `docs/sitemap.md` | Update to current behavior (remove legacy `/all` mentions). |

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
