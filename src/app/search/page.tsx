"use client";

import { Children, Suspense, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  Download,
  ExternalLink,
  Layers,
  Loader2,
  Package,
  Search as SearchIcon,
  Users,
  X,
} from "lucide-react";
import { client } from "@/lib/orpc";
import { cn } from "@/lib/utils";
import { InlineBrandLoader } from "@/components/inline-brand-loader";
import { PageHead } from "@/components/ledger/page-head";
import { LedgerBadge } from "@/components/ledger/badge";
import { upgradeRegistry } from "@/data/upgrade-registry";

type SearchKind = "all" | "proposals" | "prs" | "issues" | "people";
type RepoFilter = "all" | "eip" | "erc" | "rip";
type ProposalStatusFilter = "all" | "draft" | "review" | "last call" | "final" | "living" | "other";

interface ProposalSearchResult {
  kind: "proposal";
  number: number;
  repo: "eip" | "erc" | "rip";
  title: string;
  status: string;
  category: string | null;
  type: string | null;
  author: string | null;
  score: number;
}

interface PRSearchResult {
  kind: "pr";
  prNumber: number;
  repo: string;
  title: string | null;
  author: string | null;
  state: string | null;
  mergedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  labels: string[];
  governanceState: string | null;
}

interface IssueSearchResult {
  kind: "issue";
  issueNumber: number;
  repo: string;
  title: string | null;
  author: string | null;
  state: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  closedAt: string | null;
  labels: string[];
}

interface AuthorSearchResult {
  kind: "author";
  name: string;
  role: string | null;
  eipCount: number;
  prCount: number;
  issueCount: number;
  reviewCount: number;
  lastActivity: string | null;
}

const QUICK_SEARCHES = [
  "EIP-4844",
  "EIP-7702",
  "Account abstraction",
  "Glamsterdam",
  "Tim Beiko",
];

const BROWSE_DESTINATIONS = [
  {
    href: "/standards",
    title: "Standards",
    sub: "EIPs, ERCs, and RIPs",
    icon: Layers,
  },
  {
    href: "/upgrade",
    title: "Upgrades",
    sub: "Glamsterdam, Hegotá, Fusaka",
    icon: Package,
  },
  {
    href: "/calls",
    title: "Protocol Calls",
    sub: "ACD, Breakouts, PQ, EthProof",
    icon: CalendarClock,
  },
  {
    href: "/contributors",
    title: "Contributors",
    sub: "Authors, editors, reviewers",
    icon: Users,
  },
];

function normalizeStatus(status: string | null | undefined): ProposalStatusFilter {
  const value = (status || "").trim().toLowerCase();
  if (value === "draft") return "draft";
  if (value === "review") return "review";
  if (value === "last call") return "last call";
  if (value === "final") return "final";
  if (value === "living") return "living";
  return "other";
}

function getScopeFromLegacy(scope: string | null): SearchKind {
  if (scope === "prs") return "prs";
  if (scope === "issues") return "issues";
  if (scope === "eips" || scope === "ercs" || scope === "rips") return "proposals";
  return "all";
}

function getRepoFromLegacy(scope: string | null): RepoFilter {
  if (scope === "eips") return "eip";
  if (scope === "ercs") return "erc";
  if (scope === "rips") return "rip";
  return "all";
}

function getKindFromQuery(tab: string | null, kind: string | null, scope: string | null): SearchKind {
  if (kind === "all" || kind === "proposals" || kind === "prs" || kind === "issues" || kind === "people") {
    return kind;
  }
  if (tab === "people") return "people";
  if (tab === "prs") return scope === "issues" ? "issues" : "prs";
  if (tab === "eips") return "proposals";
  return getScopeFromLegacy(scope);
}

function getRepoFromQuery(repo: string | null, scope: string | null): RepoFilter {
  if (repo === "all" || repo === "eip" || repo === "erc" || repo === "rip") return repo;
  return getRepoFromLegacy(scope);
}

function useSearchQueryState() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const q = searchParams.get("q") ?? "";
  const kind = getKindFromQuery(searchParams.get("tab"), searchParams.get("kind"), searchParams.get("scope"));
  const repo = getRepoFromQuery(searchParams.get("repo"), searchParams.get("scope"));

  const update = (next: { q?: string; kind?: SearchKind; repo?: RepoFilter }) => {
    const params = new URLSearchParams(searchParams.toString());
    const nextQuery = next.q ?? q;
    const nextKind = next.kind ?? kind;
    const nextRepo = next.repo ?? repo;

    if (nextQuery.trim()) {
      params.set("q", nextQuery.trim());
    } else {
      params.delete("q");
    }

    if (nextKind === "all") {
      params.delete("kind");
      params.delete("tab");
      if (nextRepo === "all") {
        params.delete("scope");
      }
    } else {
      params.set("kind", nextKind);
      params.delete("scope");
      params.set(
        "tab",
        nextKind === "people" ? "people" : nextKind === "proposals" ? "eips" : "prs"
      );
    }

    if (nextRepo === "all") {
      params.delete("repo");
      if (!(nextKind === "proposals")) {
        params.delete("scope");
      }
    } else {
      params.set("repo", nextRepo);
      if (nextKind === "proposals") {
        params.set("scope", nextRepo === "eip" ? "eips" : nextRepo === "erc" ? "ercs" : "rips");
      }
    }

    const qs = params.toString();
    router.replace(qs ? `/search?${qs}` : "/search");
  };

  return {
    q,
    kind,
    repo,
    setQuery: (value: string) => update({ q: value }),
    setKind: (value: SearchKind) => update({ kind: value }),
    setRepo: (value: RepoFilter) => update({ repo: value }),
  };
}

function getInternalRepoSegment(repo: string) {
  const lower = repo.toLowerCase();
  if (lower.includes("erc")) return "ercs";
  if (lower.includes("rip")) return "rips";
  return "eips";
}

function matchesRepoFilter(repoName: string, repoFilter: RepoFilter) {
  if (repoFilter === "all") return true;
  const lower = repoName.toLowerCase();
  if (repoFilter === "eip") return lower.includes("eip");
  if (repoFilter === "erc") return lower.includes("erc");
  return lower.includes("rip");
}

function formatDate(value: string | null) {
  if (!value) return null;
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return null;
  }
}

function SearchPageContent() {
  const { q, kind, repo, setKind, setQuery, setRepo } = useSearchQueryState();

  const [inputValue, setInputValue] = useState(q);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposalStatusFilter, setProposalStatusFilter] = useState<ProposalStatusFilter>("all");
  const [proposalResults, setProposalResults] = useState<ProposalSearchResult[]>([]);
  const [prResults, setPrResults] = useState<PRSearchResult[]>([]);
  const [issueResults, setIssueResults] = useState<IssueSearchResult[]>([]);
  const [authorResults, setAuthorResults] = useState<AuthorSearchResult[]>([]);

  useEffect(() => {
    setInputValue(q);
  }, [q]);

  // NOTE: the empty-state search box is submit-driven (Enter or the Search
  // button), NOT live-as-you-type. It lives inside `{!q && …}`, so pushing the
  // query on every keystroke would flip `q` to non-empty after the first
  // character and unmount the input mid-typing. Live search still happens in the
  // always-mounted navbar search bar.

  useEffect(() => {
    if (!q.trim()) {
      setProposalResults([]);
      setPrResults([]);
      setIssueResults([]);
      setAuthorResults([]);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const run = async () => {
      setLoading(true);
      setError(null);

      const [proposalsRes, prsRes, issuesRes, authorsRes] = await Promise.allSettled([
        client.search.searchProposals({ query: q.trim(), limit: 60 }),
        client.search.searchPRs({ query: q.trim(), limit: 40 }),
        client.search.searchIssues({ query: q.trim(), limit: 40 }),
        client.search.searchAuthors({ query: q.trim(), limit: 40 }),
      ]);

      if (cancelled) return;

      setProposalResults(proposalsRes.status === "fulfilled" ? (proposalsRes.value as ProposalSearchResult[]) : []);
      setPrResults(prsRes.status === "fulfilled" ? (prsRes.value as PRSearchResult[]) : []);
      setIssueResults(issuesRes.status === "fulfilled" ? (issuesRes.value as IssueSearchResult[]) : []);
      setAuthorResults(authorsRes.status === "fulfilled" ? (authorsRes.value as AuthorSearchResult[]) : []);

      const failures = [proposalsRes, prsRes, issuesRes, authorsRes].filter((result) => result.status === "rejected");
      if (failures.length > 0 && failures.length < 4) {
        setError("Some result groups could not be loaded. Showing what is available.");
      } else if (failures.length === 4) {
        setError("Search failed. Please try again.");
      }

      setLoading(false);
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [q]);

  const filteredProposals = useMemo(() => {
    return proposalResults.filter((item) => {
      if (repo !== "all" && item.repo !== repo) return false;
      if (proposalStatusFilter !== "all" && normalizeStatus(item.status) !== proposalStatusFilter) return false;
      return true;
    });
  }, [proposalResults, proposalStatusFilter, repo]);

  const filteredPrs = useMemo(
    () => prResults.filter((item) => matchesRepoFilter(item.repo, repo)),
    [prResults, repo]
  );

  const filteredIssues = useMemo(
    () => issueResults.filter((item) => matchesRepoFilter(item.repo, repo)),
    [issueResults, repo]
  );

  const filteredPeople = useMemo(() => {
    if (repo === "all") return authorResults;
    return authorResults.filter((item) => {
      if (repo === "eip") return item.eipCount > 0;
      if (repo === "erc") return item.eipCount > 0;
      if (repo === "rip") return item.eipCount > 0;
      return true;
    });
  }, [authorResults, repo]);

  const matchedUpgrades = useMemo(() => {
    if (!q.trim()) return [];
    const queryLower = q.trim().toLowerCase();
    return Object.values(upgradeRegistry).filter((entry) => {
      return (
        entry.name.toLowerCase().includes(queryLower) ||
        entry.slug.toLowerCase().includes(queryLower) ||
        (entry.executionName && entry.executionName.toLowerCase().includes(queryLower)) ||
        (entry.consensusName && entry.consensusName.toLowerCase().includes(queryLower)) ||
        (entry.tagline && entry.tagline.toLowerCase().includes(queryLower)) ||
        (entry.headliners &&
          entry.headliners.some(
            (h) =>
              h.title.toLowerCase().includes(queryLower) ||
              String(h.eip).includes(queryLower) ||
              (h.note && h.note.toLowerCase().includes(queryLower))
          ))
      );
    });
  }, [q]);

  const handleDownloadSearchResultsCsv = () => {
    const headers = ["Sr. No.", "Kind", "Number", "Repo", "Title", "Status", "Category", "Type", "Author"];
    const rows = filteredProposals.map((p, index) => [
      index + 1,
      p.kind,
      p.number,
      p.repo,
      `"${(p.title || "").replace(/"/g, '""')}"`,
      p.status || "",
      p.category || "",
      p.type || "",
      `"${(p.author || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `search_results_${q || "all"}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const visibleSections = useMemo(() => {
    const sections = [
      { key: "proposals" as const, count: filteredProposals.length },
      { key: "prs" as const, count: filteredPrs.length },
      { key: "issues" as const, count: filteredIssues.length },
      { key: "people" as const, count: filteredPeople.length },
    ];
    return kind === "all" ? sections : sections.filter((section) => section.key === kind);
  }, [filteredIssues.length, filteredPeople.length, filteredProposals.length, filteredPrs.length, kind]);

  const totalResults =
    matchedUpgrades.length +
    filteredProposals.length +
    filteredPrs.length +
    filteredIssues.length +
    filteredPeople.length;

  const topProposalCategories = useMemo(() => {
    const buckets: Record<string, number> = {};
    for (const item of filteredProposals) {
      const label = item.category || item.type || "Unknown";
      buckets[label] = (buckets[label] ?? 0) + 1;
    }
    return Object.entries(buckets)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  }, [filteredProposals]);

  // Exact proposal-number match ("1559", "EIP-1559", "erc 20"). When the query
  // is a number the matching proposal page must be the single top result, so we
  // surface it in a prominent hero above the grouped result lists. A bare number
  // prefers EIP, then ERC, then RIP; an explicit prefix wins.
  const bestMatch = useMemo(() => {
    const m = q.trim().match(/^(eip|erc|rip)?[-\s]?0*(\d{1,7})$/i);
    if (!m) return null;
    const num = Number.parseInt(m[2], 10);
    if (!Number.isFinite(num)) return null;
    const preferred = m[1]?.toLowerCase() as "eip" | "erc" | "rip" | undefined;
    const exact = filteredProposals.filter((p) => p.number === num);
    if (exact.length === 0) return null;
    if (preferred) return exact.find((p) => p.repo === preferred) ?? exact[0];
    const rank: Record<string, number> = { eip: 0, erc: 1, rip: 2 };
    return [...exact].sort((a, b) => (rank[a.repo] ?? 9) - (rank[b.repo] ?? 9))[0];
  }, [filteredProposals, q]);

  const showHero = Boolean(bestMatch) && (kind === "all" || kind === "proposals");

  // The proposals list drops the hero row so it isn't shown twice.
  const proposalsForList = useMemo(() => {
    if (!showHero || !bestMatch) return filteredProposals;
    return filteredProposals.filter(
      (p) => !(p.repo === bestMatch.repo && p.number === bestMatch.number)
    );
  }, [filteredProposals, showHero, bestMatch]);

  const runQuickSearch = (value: string) => {
    setInputValue(value);
    setQuery(value);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setQuery(inputValue.trim());
  };

  return (
    <div data-ledger className="min-h-screen bg-[var(--paper)] pb-16">
      <PageHead
        eyebrow="Directory · Search"
        title={q ? "Search Results" : "Search"}
        lead={
          q
            ? `Showing matches for "${q}" across proposals, pull requests, issues, upgrades, and contributors.`
            : "Find any EIP, ERC, RIP, pull request, issue, upgrade, or contributor."
        }
      />

      <div className="wrap space-y-6 py-6 sm:py-8">
        {/* Always-visible Ledger search bar */}
        <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
          <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row">
            <label className="flex flex-1 items-center gap-2.5 rounded border-[1.5px] border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 transition-colors focus-within:border-[var(--ink)]">
              <SearchIcon className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" />
              <input
                value={inputValue}
                onChange={(event) => setInputValue(event.target.value)}
                placeholder="Search EIP-7702, blob, Glamsterdam, or contributor name..."
                className="w-full bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--ink-faint)]"
              />
              {inputValue && (
                <button
                  type="button"
                  onClick={() => {
                    setInputValue("");
                    if (q) setQuery("");
                  }}
                  className="rounded p-0.5 text-[var(--ink-faint)] hover:text-[var(--ink)]"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>
            <button
              type="submit"
              className="btn-primary inline-flex h-11 shrink-0 items-center justify-center gap-2 px-5 text-xs"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <SearchIcon className="h-3.5 w-3.5" />}
              Search
            </button>
          </form>

          {!q && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="eyebrow mr-1">Try:</span>
              {QUICK_SEARCHES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => runQuickSearch(item)}
                  className="chip cursor-pointer text-xs"
                >
                  {item}
                </button>
              ))}
            </div>
          )}
        </section>

        {!q && (
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {BROWSE_DESTINATIONS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex items-center justify-between rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--ink)]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                      <Icon className="h-4 w-4 text-[var(--brand-strong)]" />
                      <span>{item.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">{item.sub}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--ink-faint)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--ink)]" />
                </Link>
              );
            })}
          </section>
        )}

        {q && (
          <section className="space-y-5">
            {/* Result tabs + inline Repo/Status filters */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "all", label: "All", count: totalResults },
                    { key: "proposals", label: "Proposals", count: filteredProposals.length },
                    { key: "prs", label: "PRs", count: filteredPrs.length },
                    { key: "issues", label: "Issues", count: filteredIssues.length },
                    { key: "people", label: "Users", count: filteredPeople.length },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    data-active={kind === tab.key ? "true" : undefined}
                    onClick={() => setKind(tab.key)}
                    className="chip cursor-pointer"
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] opacity-75">
                      {loading ? "..." : tab.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={repo}
                  onChange={(e) => setRepo(e.target.value as RepoFilter)}
                  className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                  aria-label="Repository filter"
                >
                  <option value="all">All repos</option>
                  <option value="eip">EIPs</option>
                  <option value="erc">ERCs</option>
                  <option value="rip">RIPs</option>
                </select>

                {(kind === "all" || kind === "proposals") && (
                  <select
                    value={proposalStatusFilter}
                    onChange={(e) => setProposalStatusFilter(e.target.value as ProposalStatusFilter)}
                    className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                    aria-label="Proposal status filter"
                  >
                    <option value="all">Any status</option>
                    <option value="draft">Draft</option>
                    <option value="review">Review</option>
                    <option value="last call">Last Call</option>
                    <option value="final">Final</option>
                    <option value="living">Living</option>
                    <option value="other">Other</option>
                  </select>
                )}

                {filteredProposals.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDownloadSearchResultsCsv}
                    className="btn inline-flex h-8 items-center gap-1.5 text-xs"
                    title="Download current proposal results as CSV"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export CSV</span>
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--ink-muted)]">
                {error}
              </div>
            )}

            {loading ? (
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 py-12 text-center">
                <InlineBrandLoader size="sm" label="Searching proposals, PRs, issues, and users..." />
              </div>
            ) : totalResults === 0 ? (
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
                <p className="t-h3">No results for &ldquo;{q}&rdquo;</p>
                <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                  Try a proposal number, a broader keyword, or reset the repo/status filters.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Network Upgrade match */}
                {matchedUpgrades.length > 0 && (kind === "all" || kind === "proposals") && (
                  <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                      <div className="flex items-center gap-2">
                        <Package className="h-4 w-4 text-[var(--brand-strong)] shrink-0" />
                        <h2 className="t-h3">Network Upgrades ({matchedUpgrades.length})</h2>
                      </div>
                      <Link href="/upgrade" className="font-mono text-xs text-[var(--brand-strong)] hover:underline">
                        Upgrade Hub →
                      </Link>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {matchedUpgrades.map((u) => (
                        <Link
                          key={u.slug}
                          href={`/upgrade/${u.slug}`}
                          className="group flex flex-col justify-between rounded border border-[var(--border)] bg-[var(--paper)] p-4 transition-colors hover:border-[var(--ink)]"
                        >
                          <div>
                            <div className="mb-1.5 flex items-center justify-between gap-2">
                              <span className="dec-title text-base font-bold text-[var(--ink)] group-hover:text-[var(--brand-strong)]">
                                {u.name}
                              </span>
                              <LedgerBadge token={u.status.toLowerCase().includes("ship") ? "final" : "review"}>
                                {u.status}
                              </LedgerBadge>
                            </div>
                            <p className="mb-3 line-clamp-2 text-xs text-[var(--ink-muted)]">
                              {u.tagline}
                            </p>
                          </div>
                          {u.headliners && u.headliners.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2.5">
                              <span className="eyebrow">Headliners:</span>
                              {u.headliners.map((h) => (
                                <span
                                  key={h.eip}
                                  className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink)]"
                                >
                                  EIP-{h.eip}
                                </span>
                              ))}
                            </div>
                          )}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {showHero && bestMatch && <TopResultCard item={bestMatch} />}

                {proposalsForList.length > 0 && (kind === "all" || kind === "proposals") && (
                  <ResultSection
                    title={showHero ? "More proposals" : "Proposals"}
                    description={
                      topProposalCategories.length > 0
                        ? topProposalCategories.map(([name, count]) => `${name}: ${count}`).join(" · ")
                        : "EIPs, ERCs, and RIPs"
                    }
                    count={proposalsForList.length}
                  >
                    {proposalsForList.slice(0, 20).map((item) => {
                      const prefix = item.repo === "erc" ? "ERC" : item.repo === "rip" ? "RIP" : "EIP";
                      return (
                        <li key={`${item.repo}-${item.number}`}>
                          <Link
                            href={`/${item.repo}/${item.number}`}
                            className="block px-5 py-3.5 transition-colors hover:bg-[var(--surface-2)]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-[var(--brand-strong)]">
                                  {prefix}-{item.number}
                                </span>
                                <LedgerBadge token={item.status}>{item.status}</LedgerBadge>
                                {(item.category || item.type) && (
                                  <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                                    {item.category || item.type}
                                  </span>
                                )}
                              </div>
                              {item.author && (
                                <span className="truncate text-xs text-[var(--ink-faint)]">{item.author}</span>
                              )}
                            </div>
                            <p className="mt-1.5 text-sm font-medium text-[var(--ink)]">{item.title}</p>
                          </Link>
                        </li>
                      );
                    })}
                  </ResultSection>
                )}

                {visibleSections.some((section) => section.key === "prs" && section.count > 0) && (
                  <ResultSection title="Pull Requests" description="Matched by title, number, author, or labels" count={filteredPrs.length}>
                    {filteredPrs.slice(0, 16).map((item) => {
                      const repoSegment = getInternalRepoSegment(item.repo);
                      const internalHref = `/pr/${repoSegment}/${item.prNumber}`;
                      const githubHref = `https://github.com/${item.repo}/pull/${item.prNumber}`;
                      const stateLabel = item.mergedAt ? "Merged" : item.state || "Closed";
                      return (
                        <li key={`${item.repo}-${item.prNumber}`} className="px-5 py-3.5 transition-colors hover:bg-[var(--surface-2)]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                              <Link href={internalHref} className="font-mono text-xs font-semibold text-[var(--brand-strong)] hover:underline">
                                #{item.prNumber}
                              </Link>
                              <LedgerBadge token={item.mergedAt ? "final" : item.state === "open" ? "review" : "draft"}>
                                {stateLabel}
                              </LedgerBadge>
                              {item.governanceState && (
                                <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                                  {item.governanceState.replace(/_/g, " ")}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 text-xs text-[var(--ink-faint)]">
                              <span className="font-mono">{item.repo.split("/")[1] || item.repo}</span>
                              <a
                                href={githubHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 hover:text-[var(--ink)]"
                              >
                                GitHub <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          </div>
                          <Link href={internalHref} className="mt-1.5 block text-sm font-medium text-[var(--ink)] hover:text-[var(--brand-strong)]">
                            {item.title || "Untitled PR"}
                          </Link>
                          <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[11px] text-[var(--ink-faint)]">
                            {item.author && <span>Author: {item.author}</span>}
                            {formatDate(item.updatedAt) && <span>Updated: {formatDate(item.updatedAt)}</span>}
                          </div>
                        </li>
                      );
                    })}
                  </ResultSection>
                )}

                {visibleSections.some((section) => section.key === "issues" && section.count > 0) && (
                  <ResultSection title="Issues" description="Repository issues matching your query" count={filteredIssues.length}>
                    {filteredIssues.slice(0, 16).map((item) => {
                      const repoSegment = getInternalRepoSegment(item.repo);
                      const internalHref = `/issue/${repoSegment}/${item.issueNumber}`;
                      const githubHref = `https://github.com/${item.repo}/issues/${item.issueNumber}`;
                      return (
                        <li key={`${item.repo}-${item.issueNumber}`} className="px-5 py-3.5 transition-colors hover:bg-[var(--surface-2)]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <Link href={internalHref} className="font-mono text-xs font-semibold text-[var(--brand-strong)] hover:underline">
                                #{item.issueNumber}
                              </Link>
                              <LedgerBadge token={item.state === "open" ? "review" : "draft"}>
                                {item.state || "Closed"}
                              </LedgerBadge>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-[var(--ink-faint)]">
                              <span className="font-mono">{item.repo.split("/")[1] || item.repo}</span>
                              <a
                                href={githubHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 hover:text-[var(--ink)]"
                              >
                                GitHub <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          </div>
                          <Link href={internalHref} className="mt-1.5 block text-sm font-medium text-[var(--ink)] hover:text-[var(--brand-strong)]">
                            {item.title || "Untitled issue"}
                          </Link>
                          <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[11px] text-[var(--ink-faint)]">
                            {item.author && <span>Author: {item.author}</span>}
                            {formatDate(item.updatedAt) && <span>Updated: {formatDate(item.updatedAt)}</span>}
                          </div>
                        </li>
                      );
                    })}
                  </ResultSection>
                )}

                {visibleSections.some((section) => section.key === "people" && section.count > 0) && (
                  <ResultSection title="Users" description="Authors, reviewers, editors, and contributors" count={filteredPeople.length}>
                    {filteredPeople.slice(0, 16).map((item) => {
                      const total = item.eipCount + item.prCount + item.issueCount + item.reviewCount;
                      const href = `/contributors/${encodeURIComponent(item.name)}`;
                      return (
                        <li key={item.name}>
                          <Link
                            href={href}
                            className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--surface-2)]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-[var(--ink)]">{item.name}</span>
                                {item.role && (
                                  <LedgerBadge token="interface">{item.role}</LedgerBadge>
                                )}
                              </div>
                              <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[11px] text-[var(--ink-faint)]">
                                <span>EIPs: {item.eipCount}</span>
                                <span>PRs: {item.prCount}</span>
                                <span>Issues: {item.issueCount}</span>
                                <span>Reviews: {item.reviewCount}</span>
                              </div>
                            </div>
                            <div className="text-right">
                              <p className="eyebrow">Total</p>
                              <p className="t-figure text-xl">{total}</p>
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ResultSection>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

/** Prominent single "best match" card for exact proposal-number queries. */
function TopResultCard({ item }: { item: ProposalSearchResult }) {
  const prefix = item.repo === "erc" ? "ERC" : item.repo === "rip" ? "RIP" : "EIP";
  return (
    <Link
      href={`/${item.repo}/${item.number}`}
      className="group block rounded-md border-[1.5px] border-[var(--ink)] bg-[var(--surface)] p-5 transition-colors hover:bg-[var(--surface-2)] sm:p-6"
    >
      <div className="mb-2.5 flex items-center gap-2">
        <span className="inline-block h-[7px] w-[7px] rounded-[1px] bg-[var(--brand)]" />
        <span className="eyebrow text-[var(--brand-strong)]">Top Match</span>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-lg font-bold text-[var(--brand-strong)]">
              {prefix}-{item.number}
            </span>
            <LedgerBadge token={item.status}>{item.status}</LedgerBadge>
            {(item.category || item.type) && (
              <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                {item.category || item.type}
              </span>
            )}
          </div>
          <p className="dec-title mt-2 text-lg font-bold text-[var(--ink)] sm:text-xl">{item.title}</p>
          {item.author && <p className="mt-1 text-xs text-[var(--ink-muted)]">{item.author}</p>}
        </div>
        <span className="btn-primary inline-flex shrink-0 items-center gap-1.5 text-xs">
          Open {prefix}-{item.number}
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

/** How many rows a section shows before "Show all" — keeps the page scannable. */
const SECTION_PREVIEW_ROWS = 5;

function ResultSection({
  title,
  description,
  count,
  children,
}: {
  title: string;
  description: string;
  count: number;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const rows = Children.toArray(children);
  const hiddenCount = rows.length - SECTION_PREVIEW_ROWS;
  const visibleRows = expanded ? rows : rows.slice(0, SECTION_PREVIEW_ROWS);

  return (
    <section className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
        <div>
          <h2 className="t-h3">{title}</h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{description}</p>
        </div>
        <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
          {count} result{count === 1 ? "" : "s"}
        </span>
      </div>
      <ul className="divide-y divide-[var(--border)]">{visibleRows}</ul>
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 border-t border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5 text-xs font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
        >
          {expanded ? "Show less" : `Show all ${rows.length}`}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")} />
        </button>
      )}
    </section>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background">
          <InlineBrandLoader size="md" label="Loading search..." />
        </div>
      }
    >
      <SearchPageContent />
    </Suspense>
  );
}
