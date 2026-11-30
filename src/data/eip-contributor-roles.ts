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
