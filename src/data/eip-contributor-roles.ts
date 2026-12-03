export const CANONICAL_EIP_EDITORS = [
  "lightclient",
  "SamWilsn",
  "xinbenlv",
  "g11tech",
  "jochem-brouwer",
] as const;

export const CANONICAL_EIP_REVIEWERS = [
  "bomanaps",
  "Marchhill",
  "SkandaBhat",
  "advaita-saha",
  "nalepae",
  "daniellehrner",
  "jtraglia",
] as const;

// Associate EIP Editors (defined by EIP-5069): execute the EIP process
// (review proposals, approve PRs, move EIPs through their lifecycle) with
// editorial discretion but do NOT participate in governance, so they are not
// listed as EIP editors in EIP-1. Tracked here as a distinct role.
export const ASSOCIATE_EIP_EDITORS = [
  "abcoathup",
] as const;

export const CANONICAL_ASSOCIATE_EDITOR_LOWER = ASSOCIATE_EIP_EDITORS.map((a) => a.toLowerCase());

// EIP Coordinator: a coordination/stewardship role (the "EIP Coordinator"
// added to EIP-1) that sits above the editor track. Currently Pooja Ranjan.
// `poojaranjan` is the GitHub handle; `pooja ranjan` catches the display-name
// actor that some activity rows are keyed by.
export const EIP_COORDINATORS = ['poojaranjan'] as const;
export const EIP_COORDINATOR_LOWER = ['poojaranjan', 'pooja ranjan'];

// Maps lowercased git display-name actors to their canonical GitHub handle so
// activity logged under a commit author name folds into the handle's stats.
// Every handle below was verified to exist as its own actor row in
// contributor_activity (so these merge two real rows, not invent a target).
// NOTE: the same mappings are mirrored in the hardcoded SQL CASE in
// src/server/orpc/procedures/explore.ts — keep the two in sync.
export const CANONICAL_ACTOR_ALIASES: Record<string, string> = {
  'pooja ranjan': 'poojaranjan',
  'marc harvey-hill': 'Marchhill',
  'thomas coratger': 'tcoratger',
  'manu nalepa': 'nalepae',
  // Canonical EIP editors double-counted under their display names.
  'sam wilson': 'SamWilsn',
  'zainan victor zhou': 'xinbenlv',
  // Well-known frequent authors/reviewers with display-name duplicate rows.
  'alex beregszaszi': 'axic',
  'nick johnson': 'Arachnid',
  'micah zoltu': 'MicahZoltu',
  'nick mudge': 'mudgen',
  'william entriken': 'fulldecent',
  'greg colvin': 'gcolvin',
  'francisco giordano': 'frangio',
  'tim beiko': 'timbeiko',
  'toni wahrstätter': 'nerolation',
  'etan kissling': 'etan-status',
  'alex forshtat': 'forshtat',
  'christian fries': 'cfries',
  'gavin john': 'Pandapip1',
  // Team/contributor display names matched to handles present in the data.
  'gary yang - finchtech': 'GaryYang-FinChip',
  'ahmad sghaier': 'asghaier76',
};

/**
 * Builds a SQL expression that maps an actor column to its canonical lowercase
 * handle, generated from CANONICAL_ACTOR_ALIASES so raw-SQL procedures stay in
 * sync with the map above. Rows not in the map fall through to LOWER(TRIM(col)).
 * Safe to interpolate into a query: every key/value is an internal constant
 * (single quotes are escaped defensively regardless).
 */
export function actorCanonicalSql(column: string): string {
  const whens = Object.entries(CANONICAL_ACTOR_ALIASES)
    .map(([name, handle]) => {
      const n = name.toLowerCase().replace(/'/g, "''");
      const h = handle.toLowerCase().replace(/'/g, "''");
      return `WHEN LOWER(TRIM(${column})) = '${n}' THEN '${h}'`;
    })
    .join(' ');
  return `(CASE ${whens} ELSE LOWER(TRIM(${column})) END)`;
}

export function canonicalizeActor(actor: string): string {
  const trimmed = actor.trim();
  const lower = trimmed.toLowerCase();
  return CANONICAL_ACTOR_ALIASES[lower] ?? trimmed;
}

export function actorAliases(actor: string): string[] {
  const lower = canonicalizeActor(actor).toLowerCase();
  const aliases = new Set<string>([lower, actor.trim().toLowerCase()]);
  for (const [alias, target] of Object.entries(CANONICAL_ACTOR_ALIASES)) {
    if (target.toLowerCase() === lower) {
      aliases.add(alias);
    }
  }
  return Array.from(aliases);
}

export const EXCLUDED_EDITOR_HANDLES = [
  "abcoathup",
  "eip-review-bot",
] as const;

export const EXCLUDED_EDITOR_HANDLES_LOWER = new Set<string>(
  EXCLUDED_EDITOR_HANDLES.map((h) => h.toLowerCase())
);

export function isExcludedEditor(actor?: string | null): boolean {
  if (!actor) return false;
  return EXCLUDED_EDITOR_HANDLES_LOWER.has(actor.trim().toLowerCase());
}

export const CANONICAL_EIP_EDITOR_LOWER = CANONICAL_EIP_EDITORS.map((editor) => editor.toLowerCase());
export const CANONICAL_EIP_REVIEWER_LOWER = CANONICAL_EIP_REVIEWERS.map((reviewer) => reviewer.toLowerCase());

// Governance-defined editor coverage map used by Explore/Analytics editor coverage views.
export const OFFICIAL_EDITORS_BY_CATEGORY: Record<string, string[]> = {
  governance: ["lightclient", "SamWilsn", "xinbenlv", "nconsigny", "jochem-brouwer"],
  core: ["axic", "Pandapip1", "gcolvin", "lightclient"],
  erc: ["SamWilsn", "xinbenlv"],
  networking: ["yoavw", "CarlBeek", "adietrichs"],
  interface: ["yoavw", "CarlBeek", "lightclient"],
  meta: ["lightclient", "SamWilsn", "nconsigny", "jochem-brouwer"],
  informational: ["lightclient", "SamWilsn", "xinbenlv"],
};
