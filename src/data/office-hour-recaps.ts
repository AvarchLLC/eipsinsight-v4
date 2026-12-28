/**
 * Static EIP Editing Office Hour recaps.
 *
 * Hand-curated summaries of past office hours, shown in the Office Hours hub
 * (Calls tab + Overview) until the automated call-artifact pipeline covers the
 * office-hour series. Every PR row below was cross-checked against the live
 * governance backend (title / author / status), so it reflects reality rather
 * than the raw meeting notes.
 */

export type OhPrStatus =
  "MERGED" | "WAITING_ON_EDITOR" | "WAITING_ON_AUTHOR" | "OPEN";

export type OhPrItem = {
  repo: "ercs" | "eips" | "rips";
  pr: number;
  title: string;
  author: string;
  status: OhPrStatus;
  note: string;
};

// Call series slugs used in /calls/<series>/<number> for static office-hour
// style calls (EIP Editing Office Hours now; EIPIP meetings later).
export const OFFICE_HOUR_SERIES = new Set(["eipoh", "eipip", "ethproofs"]);

import ethproofsTldr009 from "./ethproofs-009-tldr.json";
import ethproofsDecisions009 from "./ethproofs-009-decisions.json";
import ethproofsTldr from "./ethproofs-010-tldr.json";
import ethproofsDecisions from "./ethproofs-010-decisions.json";

export type OhRecap = {
  series: "eipoh" | "eipip" | "ethproofs";
  meeting: number;
  dateISO: string; // yyyy-mm-dd
  displayDate: string;
  title: string;
  youtube: string;
  issueUrl: string;
  /** Full recording embedded from X when the YouTube upload seems incomplete. */
  xStatusUrl?: string;
  /** Short note shown below the video explaining a non-default source. */
  videoNote?: string;
  summary: string;
  prs: OhPrItem[];
  decisions: string[];
  actionItems: string[];
  nextMeeting: string;
  tldr?: any;
  keyDecisions?: any[];
};

export const OFFICE_HOUR_RECAPS: OhRecap[] = [
  {
    series: "eipoh",
    meeting: 122,
    dateISO: "2026-12-15",
    displayDate: "Dec 15, 2026",
    title: "EIP Editing Office Hour (EIP + ERC) #122",
    youtube: "https://www.youtube.com/watch?v=uuouAenm8GY",
    issueUrl: "https://github.com/ethereum/pm/issues/2350",
    summary:
      "Short one this week. Sam ran the review on his own and had to leave early for another call, so the queue only got through the EIP agenda and the ERCs roll over to next time. The practical takeaway for authors was a license reminder: permissive licenses like MIT, Apache and most Creative Commons licenses are fine, but GPL and AGPL are out, since they put restrictions on the downstream code. EIP-1930 came up as a quick \"has this been withdrawn?\" question; it hadn't, the author was pointing at a different proposal, so it was left alone and has since merged to Draft. The EIP-4758 change that halts execution without deleting the account right away got a nod in principle, mostly because it still needs both the author and an editor to sign off before anything happens. A few EIP-8141 PRs are stuck on the authors' side, with merge conflicts around the scope operand rename and a data efficiency table that needs fixing. The editor bot is also still not pinging authors even after a close-and-reopen, so Sam is chasing that down. On the post-quantum side, most PRs carried over from last week and the authors aren't done updating yet, so Sam held his reviews there rather than rushing them.",
    prs: [
      {
        repo: "eips",
        pr: 12791,
        title: "Update EIP-1930: Move to Draft",
        author: "wighawag",
        status: "MERGED",
        note: "Confirmed as not withdrawn: the author was referring to a different proposal, so the editors left it as is rather than making a statement, since it could get merged later. The PR has since merged to Draft.",
      },
      {
        repo: "eips",
        pr: 12823,
        title: "Update EIP-4758: send to the beneficiary and halt",
        author: "tcoratger",
        status: "OPEN",
        note: "Halts execution but does not delete the account right away. Viewed as a good approach because it requires approval from both authors and editors.",
      },
      {
        repo: "eips",
        pr: 12819,
        title: "Update EIP-8141: treat SETCODEFROM code as mutable in the CALL trace rule",
        author: "tcoratger",
        status: "WAITING_ON_AUTHOR",
        note: "Has a merge conflict around the scope operand rename (entry point, improve scope). The PR author needs to resolve it before it can move.",
      },
      {
        repo: "eips",
        pr: 12820,
        title: "Update EIP-8141: fix the data efficiency tables",
        author: "tcoratger",
        status: "WAITING_ON_AUTHOR",
        note: "The data efficiency tables need to be fixed by the author.",
      },
      {
        repo: "eips",
        pr: 12821,
        title: "Update EIP-8141: use the defined APPROVE_NONE constant",
        author: "tcoratger",
        status: "WAITING_ON_AUTHOR",
        note: "Part of the EIP-8141 batch waiting on the author to clear conflicts.",
      },
      {
        repo: "eips",
        pr: 12822,
        title: "Update EIP-8272: place the recent root verifier frame after the proof frames",
        author: "tcoratger",
        status: "OPEN",
        note: "On the agenda and carried forward with the rest of the EIP-8141 and related updates.",
      },
      {
        repo: "eips",
        pr: 12794,
        title: "Update EIP-8298: lock to a delegation indicator with a key hash",
        author: "nerolation",
        status: "OPEN",
        note: "Reviewed briefly. Left for now, with most changes carried over from the previous week.",
      },
      {
        repo: "eips",
        pr: 12812,
        title: "Add EIP: Precompiles for SLH-DSA Verification",
        author: "quantova-inc",
        status: "OPEN",
        note: "New post-quantum precompile proposal. Sam held his last review because the authors did not look done updating.",
      },
      {
        repo: "eips",
        pr: 12811,
        title: "Add EIP: Remove P256VERIFY Precompile",
        author: "nconsigny",
        status: "OPEN",
        note: "Flagged to keep moving along.",
      },
    ],
    decisions: [
      "License policy: EIPs and ERCs may use permissive licenses (MIT, Apache, most Creative Commons), but not copyleft licenses like GPL or AGPL, which restrict downstream use.",
      "EIP-1930 (EIPs#12791) is not withdrawn; the author was referring to a different proposal, so it is left as is, and it has since merged to Draft.",
      "The EIP-4758 approach (EIPs#12823) that halts execution without immediately deleting the account is sound because it requires approval from both authors and editors.",
    ],
    actionItems: [
      "Sam: follow up on the editor bot that is not notifying authors, even after PRs are closed and reopened.",
      "PR authors (tcoratger): resolve the EIP-8141 merge conflicts (scope operand rename, SETCODEFROM) and fix the data efficiency tables (EIPs#12819, EIPs#12820, EIPs#12821).",
      "Pooja and Sam: follow up on the post-quantum EIPs and PRs where authors are still updating.",
    ],
    nextMeeting: "Meeting #123, Dec 22, 2026",
    tldr: {
      "Key outcomes": [
        "License policy clarified: permissive licenses (MIT, Apache, most Creative Commons) are acceptable, but copyleft licenses like GPL or AGPL are not, because they restrict downstream use.",
        "EIP-1930 (EIPs#12791) confirmed not withdrawn; the author was referring to a different proposal, and it has since merged to Draft.",
        "The EIP-4758 halt approach (EIPs#12823), which stops execution without immediately deleting the account, was accepted in principle because it needs both author and editor approval.",
        "Post-quantum PRs were left for now, with most changes carried over from the previous week and authors still updating.",
      ],
      Blockers: [
        "The editor bot is still not notifying authors, even after PRs are closed and reopened; @SamWilsn will follow up.",
        "Several EIP-8141 PRs (EIPs#12819, EIPs#12820, EIPs#12821) have merge conflicts and table fixes that only the PR author can resolve.",
      ],
      "Next meeting": "Meeting #123, December 22, 2026 at 16:00 UTC.",
    },
    keyDecisions: [
      {
        original_text:
          "Permissive licenses (MIT, Apache, most Creative Commons) are acceptable; copyleft licenses like GPL or AGPL are not, because they restrict downstream use.",
        timestamp: "00:05:02",
      },
      {
        original_text:
          "EIP-1930 (EIPs#12791) is not withdrawn; the author was referring to a different proposal, so it is left as is.",
        timestamp: "00:08:47",
      },
      {
        original_text:
          "The EIP-4758 approach (EIPs#12823) that halts execution without immediately deleting the account is accepted in principle because it requires both author and editor approval.",
        timestamp: "00:13:46",
      },
    ],
  },
  {
    series: "eipoh",
    meeting: 121,
    dateISO: "2026-12-08",
    displayDate: "Dec 8, 2026",
    title: "EIP Editing Office Hour (EIP + ERC) #121",
    youtube: "https://www.youtube.com/watch?v=8aHaSE2XNWc",
    issueUrl: "https://github.com/ethereum/pm/issues/2325",
    summary:
      "A post-quantum heavy session that ran into a broken editor bot. The headline blocker was that the bot had stopped commenting on and processing PRs, which left a batch of PQ and EIP-8141 update PRs (12825, 12819, 12820, 12821, 12822) stuck with no status: Sam confirmed it is the same GitHub-settings problem he flagged in Discord, that he lacks the permissions to fix it, and that he will escalate to the EF after the call. Authors will need to close and reopen their PRs once it is fixed. On the proposals that could move, ERC-8330 went to Final (the sixth of David Hay's family of ERCs) after confirming its stream keys off a subject-ID currency from a publicly available list, and two ERC-7656 errata (a 173-byte deployed-bytecode correction and an IERC165 import-path fix) were merged with author Francesco Sullo on the call. EIP-1930 was brought back to Draft with a few minor readability suggestions for Ronan to address. Sam also reviewed two new PQ precompile proposals: SLH-DSA verification precompiles (NIST security levels 1-3, returning a 32-byte word for valid or invalid signatures) and Remove P256VERIFY, which prompted a wry note that his earlier campaign against adding P256 now feels justified. Marlene checked in on her merged Post-Quantum Anchored Key-Binding ERC and was encouraged to take it to the Core Dev calls. Cyber Sentry's Stagnant bot was reported as still misbehaving and needs a look.",
    prs: [
      {
        repo: "ercs",
        pr: 2252,
        title: "Update ERC-8330: Move to Final",
        author: "david-hay",
        status: "MERGED",
        note: "The sixth of David Hay's family of ERCs. Approved to Final after confirming the stream is keyed by a subject-ID currency drawn from a publicly available list of currencies.",
      },
      {
        repo: "ercs",
        pr: 1977,
        title: "Update ERC-7656: Correct deployed bytecode size to 173 bytes",
        author: "BhariGowda",
        status: "MERGED",
        note: "Errata fix to the construction-prefix byte count, reported by a contributor and confirmed by ERC author Francesco Sullo (sullof) on the call. Merged.",
      },
      {
        repo: "ercs",
        pr: 1978,
        title: "Update ERC-7656: Fix IERC165 import path in reference implementation",
        author: "BhariGowda",
        status: "MERGED",
        note: "Corrects the library path after the reference implementation was moved to a separate file. Confirmed by author Francesco Sullo (sullof) and merged alongside the bytecode-size fix.",
      },
      {
        repo: "ercs",
        pr: 1932,
        title: "Add ERC-8373: Post-Quantum Anchored Key-Binding",
        author: "TMerlini",
        status: "MERGED",
        note: "ERC-8373 (Anchored Key-Binding for PQ). Already merged before the call. Author Marlene joined to check for editor questions; still refining integrations with other ERCs (ERC-8295). Encouraged to take it to the Core Dev calls for PQ feedback.",
      },
      {
        repo: "eips",
        pr: 12791,
        title: "Update EIP-1930: Move to Draft",
        author: "wighawag",
        status: "WAITING_ON_AUTHOR",
        note: "An old EIP brought back to Draft. Sam left a few minor readability suggestions (not requirements) for author Ronan Sandford to address before it merges as a Draft.",
      },
      {
        repo: "eips",
        pr: 12794,
        title: "Update EIP-8298: lock to a delegation indicator with a key hash",
        author: "nerolation",
        status: "WAITING_ON_EDITOR",
        note: "The translation-tier and batch-anchoring changes raised in the agenda comment were reviewed and accepted.",
      },
      {
        repo: "eips",
        pr: 12812,
        title: "Add EIP: Precompiles for SLH-DSA Verification",
        author: "quantova-inc",
        status: "WAITING_ON_EDITOR",
        note: "New PQ signature-verification precompiles across NIST security levels 1-3, each taking a fixed-form input with no length prefixes and returning a 32-byte word (1 for a valid signature, 0 otherwise). Reviewed and in good shape; the spec cites a DOI.",
      },
      {
        repo: "eips",
        pr: 12811,
        title: "Add EIP: Remove P256VERIFY Precompile",
        author: "nconsigny",
        status: "WAITING_ON_EDITOR",
        note: "A quick review. Sam noted he was the lone voice against adding P256 and that the removal now feels justified.",
      },
      {
        repo: "eips",
        pr: 12825,
        title: "Update EIP-8530: accept any leaf and take leaves from a counter",
        author: "tcoratger",
        status: "OPEN",
        note: "Small PQ-related update to an existing EIP. Blocked only by the broken editor bot, which never left its status comment. Good to merge once the bot is fixed and the PR is closed and reopened.",
      },
      {
        repo: "eips",
        pr: 12819,
        title: "Update EIP-8141: treat SETCODEFROM code as mutable in the CALL trace rule",
        author: "tcoratger",
        status: "OPEN",
        note: "One of three EIP-8141 update PRs. Blocked by the broken bot, not by editor review; should auto-merge once the bot is fixed.",
      },
      {
        repo: "eips",
        pr: 12820,
        title: "Update EIP-8141: fix the data efficiency tables",
        author: "tcoratger",
        status: "OPEN",
        note: "EIP-8141 update. Blocked by the broken bot; good to merge once it resumes and the PR is touched.",
      },
      {
        repo: "eips",
        pr: 12821,
        title: "Update EIP-8141: use the defined APPROVE_NONE constant",
        author: "tcoratger",
        status: "OPEN",
        note: "EIP-8141 update. Blocked by the broken bot; good to merge once it resumes and the PR is touched.",
      },
      {
        repo: "eips",
        pr: 12822,
        title: "Update EIP-8272: place the recent root verifier frame after the proof frames",
        author: "tcoratger",
        status: "OPEN",
        note: "Blocked by the broken bot again. Good to merge once the bot is fixed and the PR is closed and reopened.",
      },
    ],
    decisions: [
      "ERC-8330 (ERCs#2252) is approved to move to Final, after confirming its stream keys off a subject-ID currency from a publicly available currency list.",
      "EIP-1930 (EIPs#12791) returns to Draft; Sam left minor readability suggestions for the author to address.",
      "ERC-7656 errata (ERCs#1977 and #1978): the 173-byte bytecode-size correction and the IERC165 import-path fix are accepted and merged.",
      "EIP-8298 (EIPs#12794): the translation-tier and batch-anchoring changes are accepted.",
      "The bot-blocked PQ and EIP-8141 update PRs (12825, 12819, 12820, 12821, 12822) are considered good to merge once the bot is fixed.",
      "No PRs will be force-merged while the bot is down; the queue waits for the bot to resume.",
    ],
    actionItems: [
      "Sam: contact the EF after the call to fix the GitHub settings so the editor bot can resume commenting on and processing PRs.",
      "Pooja: notify authors of bot-blocked PRs to close and reopen their PRs once the bot is fixed.",
      "Ronan (wighawag): address Sam's readability suggestions on EIP-1930.",
      "Marlene (TMerlini): continue refining the ERC-8373 Post-Quantum Anchored Key-Binding spec and attend Core Dev calls for PQ-related feedback.",
      "Sam: look into the Stagnant bot, reported as still creating issues.",
    ],
    nextMeeting: "Meeting #122, Dec 15, 2026",
    tldr: {
      "Key outcomes": [
        "ERC-8330 moved to Final, the sixth of @david-hay's family of ERCs, after confirming its stream keys off a subject-ID currency from a publicly available list.",
        "ERC-7656 errata merged: a 173-byte deployed-bytecode fix (ERCs#1977) and an IERC165 import-path fix (ERCs#1978), with ERC author @sullof on the call.",
        "EIP-1930 brought back to Draft with minor readability suggestions for @wighawag to address.",
        "Two new post-quantum precompile proposals reviewed: SLH-DSA verification (EIPs#12812) and Remove P256VERIFY (EIPs#12811).",
        "@TMerlini checked in on the merged ERC-8373 Post-Quantum Anchored Key-Binding and was encouraged to take it to the Core Dev calls.",
      ],
      Blockers: [
        "The editor bot stopped commenting on and processing PRs, leaving EIPs#12825, EIPs#12819, EIPs#12820, EIPs#12821 and EIPs#12822 stuck with no status. @SamWilsn lacks the permissions to fix it and will escalate to the EF; authors must close and reopen their PRs once it is fixed.",
        "Cyber Sentry's Stagnant bot was reported as still creating issues and needs a look.",
      ],
      "Next meeting": "Meeting #122, December 15, 2026 at 16:00 UTC.",
    },
    keyDecisions: [
      {
        original_text: "ERC-8330 (ERCs#2252) is approved to move to Final, after confirming its stream keys off a subject-ID currency from a publicly available list.",
        timestamp: "00:05:28",
      },
      {
        original_text: "ERC-7656 errata (ERCs#1977 and ERCs#1978) are accepted and merged.",
        timestamp: "00:14:00",
      },
      {
        original_text: "EIP-1930 (EIPs#12791) returns to Draft; @SamWilsn left minor readability suggestions for the author to address.",
        timestamp: "00:22:24",
      },
      {
        original_text: "The bot-blocked PRs (EIPs#12825, EIPs#12819, EIPs#12820, EIPs#12821, EIPs#12822) are good to merge once the bot is fixed.",
        timestamp: "00:33:01",
      },
      {
        original_text: "No PRs will be force-merged while the bot is down; the queue waits for the bot to resume.",
        timestamp: "00:31:20",
      },
      {
        original_text: "EIP-8298 (EIPs#12794) translation-tier and batch-anchoring changes are accepted.",
        timestamp: "00:34:58",
      },
    ],
  },
  {
    series: "eipoh",
    meeting: 120,
    dateISO: "2026-11-24",
    displayDate: "Nov 24, 2026",
    title: "EIP Editing Office Hour (EIP + ERC) #120",
    youtube: "https://www.youtube.com/watch?v=JppKHbUdwBw",
    issueUrl: "https://github.com/ethereum/pm/issues/2307",
    summary:
      "A lighter session built around status-change PRs and two new proposals, with Sam running the review solo and dropping early for a noon call. The headline was ERC-8001, an ENS-based trust registry for agent coordination, which moved to Last Call: it defines a trust registry that lets agents establish and query transitive trust relationships using ENS names as identifiers, expressing trust across four levels that propagate along certification paths in the style of the OpenPGP web of trust. Path verification checks a single path against a minimum per-edge trust level and does not accumulate marginal associations. At roughly 2,329 lines it drew a running joke for being the third-longest EIP by line count. Review of ERC-7962, which proposes two token-operation interfaces, was only started before Sam had to leave, so its full review carries to a future call. On process, editors agreed that agenda comments should be handled in text unless an author has a specific question for the call, and that older proposals should be prioritized to stay fair to contributors who cannot attend. Sam still owes a reply on the EIP coordinator PR.",
    prs: [
      {
        repo: "ercs",
        pr: 1375,
        title: "Update ERC-8001: Move to Last Call",
        author: "KBryan",
        status: "MERGED",
        note: "ENS trust registry for agent coordination: a web-of-trust registry using ENS names for multi-party coordination. Approved to Last Call. At ~2,329 lines, the third-longest EIP by line count.",
      },
      {
        repo: "ercs",
        pr: 2063,
        title: "Update ERC-7962: Move to Last Call",
        author: "dugubuyan",
        status: "WAITING_ON_EDITOR",
        note: "Proposes two token-operation transfer interfaces. Review was cut short when Sam had to leave early; full review continues in a future meeting.",
      },
    ],
    decisions: [
      "ERC-8001 (ENS trust registry for agent coordination) is approved to move to Last Call.",
      "Agenda comments should be addressed in text unless authors have a specific question for the call.",
      "Older proposals should be prioritized for review to stay fair to contributors who do not attend the calls.",
    ],
    actionItems: [
      "Sam: review and address the EIP coordinator call-for-input PR.",
      "Sam: continue the review of ERC-7962, which was interrupted.",
    ],
    nextMeeting: "Meeting #121, Dec 8, 2026",
  },
  {
    series: "eipoh",
    meeting: 119,
    dateISO: "2026-11-10",
    displayDate: "Nov 10, 2026",
    title: "EIP Editing Office Hour (EIP + ERC) #119",
    youtube: "https://www.youtube.com/watch?v=mVVbQkfq5p8",
    issueUrl: "https://github.com/ethereum/pm/issues/2297",
    summary:
      "The first office hour after Devcon worked through a gas repricing EIP, website build fixes, and a batch of David Hay's ERCs moving to Final. Editors pinned the Ubuntu runner version to clear the broken site build on both the EIP and ERC repositories, and agreed that the Versioned Opcodes for Gas Repricing EIP is acceptable to move forward pending Sam's comment on the discussion thread and final editor approval. Three of David's ERCs (ERC-8325 Asset Anchor Registry, ERC-8326 Canonical Document Bundle Anchor, ERC-8327 Directional Transfer Domain Registry) were merged to Final after the requested changes were verified; a fourth was not pushed correctly and needs to be re-pushed. A large dark/light mode design-tokens CSS PR was left for another editor to pick up, a contributing.md PR narrowing the guide to ERC-20 was flagged as spam for closure, and a long proposal (PR 2099/2117) was deferred for asynchronous review due to its length.",
    prs: [
      {
        repo: "ercs",
        pr: 2086,
        title: "Update ERC-8325: Move to Final",
        author: "david-hay",
        status: "MERGED",
        note: "Asset Anchor Registry. Approved to Final after the requested changes were verified.",
      },
      {
        repo: "ercs",
        pr: 2087,
        title: "Update ERC-8326: Move to Final",
        author: "david-hay",
        status: "MERGED",
        note: "Canonical Document Bundle Anchor. Approved to Final.",
      },
      {
        repo: "ercs",
        pr: 2088,
        title: "Update ERC-8327: Move to Final",
        author: "david-hay",
        status: "MERGED",
        note: "Directional Transfer Domain Registry. Approved to Final.",
      },
      {
        repo: "eips",
        pr: 12640,
        title: "CI: Pin Jekyll build runner to ubuntu-24.04",
        author: "nxt3d",
        status: "MERGED",
        note: "Pins the Ubuntu runner to fix the broken EIPs site build. Force-merged once the required approvals were met.",
      },
      {
        repo: "ercs",
        pr: 2160,
        title: "CI: Pin ubuntu version for ruby",
        author: "SamWilsn",
        status: "MERGED",
        note: "The same Ubuntu version pin applied to the ERCs repository.",
      },
      {
        repo: "eips",
        pr: 12638,
        title: "Add EIP: Versioned Opcodes for Gas Repricing",
        author: "lglisic60",
        status: "WAITING_ON_AUTHOR",
        note: "Gas repricing via versioned opcodes. Acceptable to move forward; Sam to leave a comment on the discussion thread. Final editor approval still pending.",
      },
      {
        repo: "ercs",
        pr: 2089,
        title: "Update ERC-8328: Move to Final",
        author: "david-hay",
        status: "WAITING_ON_AUTHOR",
        note: "Subject-Linked Compliance Event Log. One of David's proposals was not pushed correctly and needs to be re-pushed before review can continue.",
      },
      {
        repo: "ercs",
        pr: 2099,
        title: "Update ERC-8107: Move to Last Call",
        author: "KBryan",
        status: "WAITING_ON_EDITOR",
        note: "A long proposal flagged for review; continuing asynchronously or in a future meeting due to its length.",
      },
      {
        repo: "ercs",
        pr: 2117,
        title: "Update ERC-8376: Move to Review",
        author: "Cybercentry",
        status: "WAITING_ON_EDITOR",
        note: "A long proposal; review deferred due to its length.",
      },
    ],
    decisions: [
      "Versioned Opcodes for Gas Repricing EIP: acceptable to move forward; Sam will leave a comment on the discussion thread, with final editor approval still pending.",
      "EIP website build fix: the PR pinning the Ubuntu version to resolve the broken Jekyll build is approved and force-merged.",
      "ERC website build fix: the same Ubuntu version pin is applied to the ERCs repository.",
      "Comprehensive CSS PR: the large dark/light mode design-tokens PR will not be reviewed by Sam unless another editor takes it up.",
      "contributing.md PR: the PR narrowing the guide to ERC-20 is considered spam and can be closed.",
      "David's proposals: three ERCs (8325, 8326, 8327) were approved to move to Final after the requested changes were verified; a fourth was not pushed correctly and needs to be re-pushed.",
      "Large proposal (PR 2099/2117): review will continue asynchronously or in a future meeting due to its length.",
    ],
    actionItems: [
      "Sam: leave a comment on the Versioned Opcodes for Gas Repricing discussion thread.",
      "Sam: force-merge the EIP website build-fix PR once Yoham removes his review and the two required approvals are met.",
      "Sam: create a corresponding PR for the ERCs repository to pin the Ubuntu version.",
      "David: re-push the proposal changes that were not included in the previous push.",
      "Editors: close the spam contributing.md PR that narrows the guide to ERC-20.",
    ],
    nextMeeting: "Meeting #120, Nov 17, 2026",
  },
  {
    series: "eipip",
    meeting: 132,
    dateISO: "2026-11-18",
    displayDate: "Nov 18, 2026",
    title: "EIPIP Meeting #132",
    youtube: "https://www.youtube.com/watch?v=pQa3ylesZZQ",
    issueUrl: "https://github.com/ethereum/pm/issues/2288",
    summary:
      "EIPIP Meeting #132 focused on using AI to help editors manage a growing proposal backlog without compromising neutrality or author control. Editors agreed to pilot an AI review bot as a read-only process that posts structural and formatting feedback as comments, with no auto-merging, and to keep its scope to formal checks such as backward references, abbreviations, copyright, and RFC 2119 keywords rather than changing an author's ideas. EIPsInsight's EIP Builder was demonstrated for drafting, validating, and reviewing proposals, and editors were open to hosting it on eips.ethereum.org if it can be fully client-side, pending a discussion with Matt. The meeting rejected exceptional PR merging without author approval, even for factual corrections, to preserve neutrality and author responsibility, and confirmed the Keeper of Consensus election stays open for 30 days due to quorum rules. With over 550 open PRs, editors agreed to add themselves to upcoming office hours to help clear the backlog.",
    tldr: {
      "Key Outcomes": [
        "AI-assisted EIP reviews will be piloted as a read-only process to help editors manage high proposal volume without auto-merging.",
        "EIP Builder was demonstrated for drafting, validating, and reviewing EIPs, with potential for integration into the official EIP site.",
        "Exceptional PR merging by editors was rejected to maintain neutrality and author responsibility.",
        "The Keeper of Consensus election remains open for 30 days due to quorum rules.",
      ],
      "Decisions": [
        "AI Review Pilot: Start with a read-only AI bot that posts reviews as comments; no auto-merging of PRs.",
        "AI Scope: Focus on structural and formal checks (backward references, abbreviations, copyright, RFC 2119 keywords) rather than changing original ideas.",
        "Exceptional Merging: Editors will not merge PRs without author approval, even for clearly factual corrections like the postponed Hoodi activation date on EIP-7773; it stays the authors' responsibility.",
        "EIP Builder Integration: Open to hosting the EIP Builder on eips.ethereum.org if it can be self-contained and client-side, pending discussion with Matt.",
      ],
      "Progress & Status": [
        "AI Review Bot: Currently in a hybrid mode where Jochem reviews AI-generated comments before posting.",
        "EIP Builder: Validates against EIP-1, the EIP template, and eipw lint; can import existing EIPs and PRs and suggest RFC 2119 boilerplate.",
        "PR Backlog: Over 550 open PRs; many are waiting on authors or are design updates to EIPs not opened by the original authors.",
        "Stagnant Bot: Change request reviewed by Sam; pending Jochem's final check.",
        "EIP-1 Update: PR 12643 to add the EIP coordinator's name is pending editor approval.",
      ],
      "Risks & Blockers": [
        "AI Feedback Loop: Risk that AI-generated EIPs reviewed by AI could drift from the original author's intent.",
        "False Positives: AI reviews may produce incorrect comments, increasing author workload.",
        "Neutrality: Promoting external tools on the EIP repository could compromise perceived neutrality.",
        "Editor Capacity: High volume of complex EIPs makes manual review difficult; some editors have limited availability.",
      ],
      "Open Questions": [
        "AI Review Triggers: Whether the bot should re-review after every commit or use a manual trigger or delay.",
        "PR Limits: Whether to limit the number of open PRs per contributor (currently viewed as inappropriate for an open ecosystem).",
        "Keeper of Consensus: Who will take over the role after Sam steps down.",
      ],
      "Action Items": [
        "Jochem: Start the AI review pilot as a read-only bot and advance the AGENTS.md guideline (PR 12661, still in draft).",
        "Dhanush: Discuss EIP Builder integration with Matt and explore client-side hosting.",
        "Pooja: Edit the Keeper of Consensus call for input to reflect a 30-day voting window.",
        "Editors: Give PR 12643 (EIP-1 update) its second approval, and finish the Stagnant Bot review.",
        "Editors: Add themselves to upcoming office hours to help manage the PR backlog.",
      ],
      "Next Meeting": ["EIPIP Meeting #133 · Dec 16, 2026, 16:00 UTC"],
    },
    keyDecisions: [
      {
        original_text: "AI review pilot approved as a read-only bot that posts reviews as comments, with no auto-merging of PRs.",
        timestamp: "00:13:22",
      },
      {
        original_text: "AI review scope is limited to structural and formal checks (backward references, abbreviations, copyright, RFC 2119 keywords), not changes to an author's ideas.",
        timestamp: "00:04:12",
      },
      {
        original_text: "Exceptional merging without author approval is rejected, even for factual corrections, to preserve neutrality and author responsibility.",
        timestamp: "00:50:46",
      },
      {
        original_text: "Editors are open to hosting the EIP Builder on eips.ethereum.org if it is fully client-side, pending a discussion with Matt.",
        timestamp: "00:42:23",
      },
      {
        original_text: "The Keeper of Consensus election remains open for 30 days due to quorum rules.",
        timestamp: "01:01:07",
      },
    ],
    prs: [
      {
        repo: "eips",
        pr: 12643,
        title: "Update EIP-1: Update EIP-1 with EIP Coordinator details",
        author: "poojaranjan",
        status: "WAITING_ON_EDITOR",
        note: "Adds the EIP coordinator's name to EIP-1 (from CFI 414). Needs a second editor approval to merge.",
      },
    ],
    decisions: [],
    actionItems: [
      "Jochem: Start the AI review pilot as a read-only bot and advance the AGENTS.md guideline (PR 12661, still in draft).",
      "Dhanush: Discuss EIP Builder integration with Matt and explore client-side hosting.",
      "Pooja: Edit the Keeper of Consensus call for input to reflect a 30-day voting window.",
      "Editors: Give PR 12643 (EIP-1 update) its second approval, and finish the Stagnant Bot review.",
      "Editors: Add themselves to upcoming office hours to help manage the PR backlog.",
    ],
    nextMeeting: "EIPIP Meeting #133 · Dec 16, 2026, 16:00 UTC",
  },
  {
    series: "eipip",
    meeting: 131,
    dateISO: "2026-10-21",
    displayDate: "Oct 21, 2026",
    title: "EIPIP Meeting #131",
    youtube: "https://www.youtube.com/watch?v=ZtBOSbF-m-k",
    issueUrl: "https://github.com/ethereum/pm/issues/2231",
    summary:
      "EIPIP Meeting #131 confirmed the EIP Coordinator role as distinct from associate editors and nominated Pooja as the first coordinator (call for input open until Nov 4). Editors agreed a discretionary merge policy for typo/formatting fixes on active, non-final EIPs, closed Calls-for-Input 409 and 413, and will merge EIP-5069 once conflicts are resolved. Sam is stepping down as Keeper of Consensus, with a successor vote added to the next agenda; Justin is onboarding as an editor starting with CL-related reviews. The team is moving toward AI tooling to help authors and editors follow EIP/ERC rules, and flagged a shortage of ERC reviewers. 24 proposals reached Last Call in the past month as Glamsterdam EIPs moved to testnet.",
    tldr: {
      "Key Outcomes": [
        "The discretionary merge policy for typo/formatting fixes on active or non-final EIPs is acceptable, provided it does not affect style or intent.",
        "The EIP coordinator role is distinct from associate editors; the existing proposal will proceed, and Pooja is nominated as the first coordinator.",
        "Sam is stepping down as Keeper of Consensus; a vote for a successor will be added to the next meeting agenda.",
        "Justin will begin contributing as an editor, starting with technical reviews of CL-related EIPs.",
        "The team is moving toward integrating AI tooling to help authors and editors follow EIP/ERC rules more consistently.",
      ],
      "Decisions": [
        "Typo/Formatting Merges: Editors may merge typo or formatting fixes for active/non-final EIPs if the author is unresponsive or has approved; this should not apply to style-only changes.",
        "EIP Coordinator Role: Confirmed as separate from associate editors with its own responsibilities; the decision to proceed stands.",
        "Call for Input 409: Closed due to lack of consensus (one in favor, two opposed).",
        "Call for Input 413: Closed after incorporating additional points from Matt.",
        "EIP-5069: The PR will be merged after Sam resolves conflicts.",
      ],
      "Progress & Status": [
        "Contributing.md: PR merged; the “don'ts” section for editors and reviewers is now active.",
        "Status Update Checklist: Being added to contributing.md and the bot's comment to ensure valid PR numbers, template adherence, and correct repository placement.",
        "EIP Insights: 24 proposals reached Last Call in the last month, largely due to Glamsterdam EIPs moving to testnet.",
        "Glamsterdam Meta: Some Glamsterdam-related EIPs are still in review and not yet in Last Call; to be raised at the next All Core Devs meeting.",
        "DEVCON 8 Community Hub: The EIP Hub is organizing a four-day event covering process, protocol/clients, applications/ERCs, and enterprise implementation, including a workshop for beginners and students.",
      ],
      "Pending Confirmation": [
        "EIP Coordinator Nomination: Call for input open until November 4th; additional coordinators may be onboarded if needed.",
        "EIP-1 Update: A PR to add the EIP coordinator role to EIP-1 will be opened after the nomination decision is finalized.",
        "Engineering Support: Securing engineering support for EIP tooling remains an open action item.",
        "Office Hours: October 27th and the following session need an editor to host; otherwise, they may resume after DEVCON from November 10th.",
      ],
      "Open Questions": [
        "AI Tooling Scope: Define which rules can be automated via AI (e.g., abbreviation definitions, formatting) versus which require human judgment.",
        "ERC Review Capacity: There is a shortage of editors for ERCs; more contributors are needed to support this side of the process.",
      ],
      "Action Items": [
        "Sam: Resolve conflicts and merge the PR for EIP-5069.",
        "Sam: Close the call for input on 413 after adding Matt's points.",
        "Pooja: Follow up on the EIP Insights action item regarding engineering support.",
        "Pooja: Bring up the Glamsterdam EIP status at the next All Core Devs meeting.",
        "Justin: Begin reviewing EIPs and leaving approvals/comments to start editor onboarding.",
        "Team: Add a vote for the next Keeper of Consensus to the next EIPIP meeting agenda.",
      ],
      "Next Meeting": ["EIPIP Meeting #132 · Nov 18, 2026, 16:00 UTC"],
    },
    keyDecisions: [
      { original_text: "The discretionary merge policy for typo/formatting fixes on active or non-final EIPs is acceptable, provided it does not affect style or intent." },
      { original_text: "The EIP coordinator role is distinct from associate editors; the proposal proceeds, with Pooja nominated as the first coordinator." },
      { original_text: "Call for Input 409 is closed due to lack of consensus; Call for Input 413 is closed after incorporating Matt's points." },
      { original_text: "EIP-5069 will be merged once Sam resolves the conflicts." },
      { original_text: "Sam is stepping down as Keeper of Consensus; a successor vote is added to the next meeting agenda." },
    ],
    prs: [],
    decisions: [],
    actionItems: [
      "Sam: Resolve conflicts and merge the PR for EIP-5069.",
      "Sam: Close the call for input on 413 after adding Matt's points.",
      "Pooja: Follow up on the EIP Insights action item regarding engineering support.",
      "Pooja: Bring up the Glamsterdam EIP status at the next All Core Devs meeting.",
      "Justin: Begin reviewing EIPs and leaving approvals/comments to start editor onboarding.",
      "Team: Add a vote for the next Keeper of Consensus to the next EIPIP meeting agenda.",
    ],
    nextMeeting: "EIPIP Meeting #132 · Nov 18, 2026, 16:00 UTC",
  },
  {
    series: "ethproofs",
    meeting: 9,
    dateISO: "2026-08-01",
    displayDate: "Aug 1, 2026",
    title: "EthProofs Call #9: Formal Verification",
    youtube: "https://www.youtube.com/watch?v=6tExs7i1y9A",
    issueUrl: "",
    summary: "Call #9 focusing on formal verification across consensus, ZK systems, cryptography, compilers and the EVM.",
    tldr: ethproofsTldr009,
    keyDecisions: ethproofsDecisions009,
    prs: [],
    decisions: [],
    actionItems: [],
    nextMeeting: "Call #10",
  },
  {
    series: "ethproofs",
    meeting: 10,
    dateISO: "2026-09-02",
    displayDate: "Sep 2, 2026",
    title: "EthProofs Call #10: Binary Fields",
    youtube: "https://www.youtube.com/watch?v=m2Jf2lLHfG0",
    issueUrl: "",
    summary:
      "Call #10 focusing on the future of hash-based proof systems, moving away from prime fields to binary fields. Featuring updates on ZISK, zk.golf, snark.fast, a new auto research challenge on proximity gaps, and multiple presentations on binary fields.",
    tldr: ethproofsTldr,
    keyDecisions: ethproofsDecisions,
    prs: [],
    decisions: [
      "EF is moving away from Poseidon and embracing traditional hash functions via new hash-friendly snark proof systems.",
      "ZISK v1.1 is launching with significant optimizations and sub-10 second proofs on four 5090s.",
      "Flock v2 introduces jagged PCS to support multiple hashes, grand product arguments, and can recursively verify its own circuit (2:1 recursion in 200ms).",
    ],
    actionItems: [],
    nextMeeting: "Call #11 (Tentative: Oct 2nd)",
  },
  {
    series: "eipoh",
    meeting: 112,
    dateISO: "2026-09-01",
    displayDate: "Sep 1, 2026",
    title: "EIP Editing Office Hour (EIP + ERC) #112",
    youtube: "https://www.youtube.com/watch?v=s6a4NUwRx8g",
    issueUrl: "https://github.com/ethereum/pm/issues/2202",
    summary:
      "Session #112 worked through the review queue and live author questions. ERC-8167 (Modular Dispatch Proxies) advanced to Last Call and the ML-DSA verification precompile EIP was reviewed and merged. Editors closed a batch of duplicate or outdated Meta EIP PRs and typo fixes, and clarified that a multi-author proposal needs approval from an existing co-author before it can merge. Authors were guided to use the Ethereum Magicians forum for public feedback and the EIPsInsight board to track the review queue.",
    prs: [
      {
        repo: "ercs",
        pr: 1958,
        title: "Update ERC-8167: Move to Last Call",
        author: "wjmelements",
        status: "MERGED",
        note: "Modular Dispatch Proxies. Reviewed and approved; the dispatch-proxy standard advanced to Last Call.",
      },
      {
        repo: "eips",
        pr: 12048,
        title: "Add EIP: Precompiles for ML-DSA Verification",
        author: "shemnon",
        status: "MERGED",
        note: "Reviewed as well-written with proper citations and test cases. Merged.",
      },
      {
        repo: "eips",
        pr: 11962,
        title: "Update EIP-7716: Move to Draft",
        author: "OisinKyne",
        status: "WAITING_ON_AUTHOR",
        note: "Author asked what the block was. The eip-review-bot needs an approval from a co-author (an author other than the PR opener) before an editor can act.",
      },
      {
        repo: "ercs",
        pr: 1952,
        title: "Website: Fix the Auto Stagnant Bot",
        author: "Cybercentry",
        status: "WAITING_ON_AUTHOR",
        note: "Carried in the quick-actions queue; still waiting on the author.",
      },
    ],
    decisions: [
      "ERC-8167 (Modular Dispatch Proxies) was approved to move to Last Call.",
      "The ML-DSA verification precompile EIP was reviewed as well-written (proper citations and test cases) and merged.",
      "Minimal Sovereign Bridge Token (ERC-7905) was reviewed and marked as accepted.",
      "Eight duplicate or outdated PRs on the Glamsterdam (EIP-7773) and Hegota (EIP-8081) Meta EIPs, plus typo fixes, were identified for closure.",
      "Review process clarified: an author must obtain approval from at least one existing author to merge a PR; otherwise the proposal should be resubmitted under a new number.",
      "ERC-8009 is waiting for a reviewer. Editors do not assign technical reviewers, so authors should proactively reach out to interested parties.",
    ],
    actionItems: [
      "Mark (ERC-8009): invite industry partners to post feedback on the Ethereum Magicians forum to demonstrate community interest.",
      "Oisín (EIP-7716): obtain approval from a co-author (Tony) to proceed with the PR merge.",
      "Authors: direct public feedback and company comments to the Ethereum Magicians forum, and track the review queue via EIPsInsight.",
      "Consider adding an eipw lint rule to automate certain checks.",
    ],
    nextMeeting: "Meeting #113, Sep 8, 2026",
  },
  {
    series: "eipoh",
    meeting: 111,
    dateISO: "2026-08-25",
    displayDate: "Aug 25, 2026",
    title: "EIP Editing Office Hour (EIP + ERC) #111",
    youtube: "https://www.youtube.com/watch?v=ROL9QuD07bc",
    issueUrl: "https://github.com/ethereum/pm/issues/2192",
    summary:
      "Session #111 worked through live and offline reviews of several ERC pull requests. Most needed only minor changes before approval. Sam Wilson gave immediate feedback on structure and formatting and deferred detailed review of the larger PRs to after the call. One submission was flagged for the wrong repository (interface-category proposals belong in the EIP repo, not ERC).",
    prs: [
      {
        repo: "ercs",
        pr: 1909,
        title: "Add ERC: Index-Based Multi-Facet Proxy",
        author: "Arhemius",
        status: "MERGED",
        note: "Quick scan, no changes needed. Approved and merged.",
      },
      {
        repo: "ercs",
        pr: 1919,
        title: "Add ERC: Confidential Agent Policy Verdicts",
        author: "mzf11125",
        status: "MERGED",
        note: "Reviewed with no blocking issues. Merged.",
      },
      {
        repo: "ercs",
        pr: 1956,
        title: "Update ERC-5516: Move to Final",
        author: "LucasGrasso",
        status: "MERGED",
        note: "Approved after a quick review; one date field corrected before merge.",
      },
      {
        repo: "ercs",
        pr: 1935,
        title: "Add ERC: Reference-Relative Slippage Bounds",
        author: "zexoverz",
        status: "WAITING_ON_EDITOR",
        note: "A duplicate interface import was flagged. Author to remove the duplicate before merge.",
      },
      {
        repo: "ercs",
        pr: 1942,
        title: "Add ERC: Token Launch Abuse Detection and Remediation",
        author: "Cybercentry",
        status: "WAITING_ON_EDITOR",
        note: "Reference implementation is large. Sam recommended adding a README linking all relevant files and keeping the implementation minimal.",
      },
      {
        repo: "ercs",
        pr: 1910,
        title: "Add ERC: Agent Memory State Registry",
        author: "everest-an",
        status: "WAITING_ON_AUTHOR",
        note: "Reviewed and considered clean; currently waiting on the author.",
      },
      {
        repo: "ercs",
        pr: 1957,
        title: "Update ERC-8107: Move to Review",
        author: "KBryan",
        status: "WAITING_ON_AUTHOR",
        note: "Reviewed as solid, with a few small changes needed before approval.",
      },
      {
        repo: "ercs",
        pr: 1952,
        title: "Website: Fix the Auto Stagnant Bot",
        author: "Cybercentry",
        status: "WAITING_ON_AUTHOR",
        note: "Larger scope, deferred to offline review after the call.",
      },
    ],
    decisions: [
      "Interface-category submissions must go to the EIP repository, not ERC. Authors submitting interface-type proposals to ERC should be redirected.",
      "ERC-5516 (#1956) approved to move to Final after a quick review; one date field corrected before merge.",
      "A Last Call PR was reviewed and approved; its deadline date was updated to the required format.",
    ],
    actionItems: [
      "Sam: complete the offline detailed review of #1942 and #1952 after the call.",
      "Cybercentry (#1942): add a README to the reference implementation linking all relevant files.",
      "zexoverz (#1935): remove the duplicate interface import to clear the PR for merge.",
      "#1957 author: apply the small changes flagged to finalize the submission.",
      "Editors: leave a note for the miscategorized interface PR author to resubmit to the EIP repository.",
    ],
    nextMeeting: "Meeting #112, Sep 1, 2026",
  },
  {
    series: "eipip",
    meeting: 129,
    dateISO: "2026-08-12",
    displayDate: "Aug 12, 2026",
    title: "EIPIP Meeting #129",
    youtube: "https://www.youtube.com/watch?v=jR1rJEimFFQ",
    issueUrl: "https://github.com/ethereum/pm/issues/2159",
    summary:
      "EIPIP Meeting #129 reviewed open Calls for Input—including Unicode technical standards (Sam to force-merge the conflicted EIPs PR), Associate EIP Editors, and CFI #409 on strict rules for changing/removing EIP authors—alongside bot and contributing.md updates. Editors confirmed the Requires non-final check was re-enabled on EIPs and ERCs, reviewed Pooja's contributing.md PR prohibiting EIP number self-allocation (after EIP-8363), and discussed adding an AGENTS.md file so LLMs don't self-allocate numbers. Pooja flagged that Glamsterdam Meta (EIP-7773) is blocked from moving to Review by a Draft mascot EIP (EIP-8066) and an un-PFI'd DFI entry (EIP-8254), and agreed to follow up with Meta authors on Discord. Sam noted he may drop the Rust EIP Working Group rewrite without editor buy-in, automated EIP numbering was paused for lack of an owner, and Pooja announced a 4-day EIP Hub application for Devcon India.",
    prs: [],
    tldr: {
      "Key Outcomes": [
        "Sam agreed to resolve the conflict and force-merge the Unicode technical standards PR on ethereum/EIPs (ERC PR already merged).",
        "CFI #409 (strict rules for author removal, due Aug 15) explored a 1-2 week waiting/dispute hold period when an author is removed.",
        "Reviewed Pooja's contributing.md PR (moving Don'ts, barring EIP number self-allocation after EIP-8363) and Jochem's proposal to add AGENTS.md for LLMs.",
        "Pooja announced a 4-day EIP Hub application for Devcon India and invited programming partners.",
      ],
      "Decisions": [
        "Unicode CFI PR: SamWilsn to resolve conflict and force-merge on ethereum/EIPs.",
        "EIP Number Self-Allocation: Document explicitly in contributing.md, EIP template, and eipw error message that authors/LLMs must wait for editors to assign EIP numbers.",
        "EIP Numbering Automation: Drop from recurring agenda until a new owner steps up after the protocol support team transition.",
        "Next EIPIP Date: Scheduled EIPIP #130 for September 16, 2026 at 16:00 UTC (Sam at RustConf on Sep 9).",
      ],
      "Progress & Status": [
        "CFI #409 (Author Removal): Open until Aug 15; Sam and Jochem discussed a 1-2 week objection window before removing co-authors.",
        "Associate EIP Editors CFI: Still awaits final merge.",
        "Requires Bot Check: Sam merged PRs re-enabling non-final Requires checks on both EIPs and ERCs; Jochem confirmed it is flagging on EIPs.",
        "Rust EIP Working Group: Sam stated he is neutral/ready to drop the Rust rendering rewrite unless other editors buy in; Jochem plans to review it when bandwidth allows.",
        "Early August Insights: 7 Draft, 7 Review, and 1 Last Call in ERCs (~15 status transitions); August Office Hours fully staffed (Sep 8 open).",
      ],
      "Risks & Blockers": [
        "Glamsterdam Meta (EIP-7773) Blocked: Merging Draft mascot EIP-8066 into EIP-7773 blocks moving 7773 to Review; EIP-8254 was also added directly as DFI without PFI.",
        "Author-Removal Edge Cases: Compromised GitHub accounts vs. co-author lockouts.",
      ],
      "Action Items": [
        "SamWilsn: Resolve conflict and force-merge the Unicode CFI PR, and add number-assignment instructions to the EIP template and eipw.",
        "jochem-brouwer: Open a draft AGENTS.md PR instructing LLMs not to self-allocate EIP numbers, and review the Rust EIPWG rewrite when able.",
        "Pooja: Ping Glamsterdam Meta (EIP-7773) authors on Ethereum R&D Discord regarding EIP-8066/EIP-8254, and coordinate Devcon India EIP Hub partners.",
        "Editors: Review Pooja's contributing.md PR (2 approvals needed), comment on CFI #409 by Aug 15, and cover Sep 8 Office Hours.",
      ],
    },
    keyDecisions: [
      {
        original_text: "Sam agreed to resolve the conflict and force-merge the Unicode technical standards PR on ethereum/EIPs.",
        timestamp: "00:08:15",
      },
      {
        original_text: "Discussed adding a waiting/objection window when an EIP author is removed from an authorship list (CFI #409).",
        timestamp: "00:18:32",
      },
      {
        original_text: "Add explicit instructions in contributing.md, EIP template, eipw, and a draft AGENTS.md not to self-allocate EIP numbers.",
        timestamp: "00:25:01",
      },
      {
        original_text: "Sam noted he will drop the Rust EIP Working Group rendering rewrite unless other editors buy in and review.",
        timestamp: "00:41:13",
      },
      {
        original_text: "Drop automated EIP numbering from the recurring agenda until an active owner steps up.",
        timestamp: "00:42:57",
      },
      {
        original_text: "Scheduled EIPIP Meeting #130 for September 16, 2026 at 16:00 UTC.",
        timestamp: "00:47:47",
      },
    ],
    decisions: [
      "SamWilsn to resolve the conflict and force-merge the Unicode technical standards PR on ethereum/EIPs.",
      "Document across contributing.md, EIP template, eipw, and draft AGENTS.md that authors/LLMs must not self-allocate EIP numbers.",
      "Keep CFI #409 (author removal rules) open through Aug 15; explored a 1-2 week objection window.",
      "Drop automated EIP numbering from the recurring agenda until a new owner steps up.",
      "Schedule EIPIP #130 for September 16, 2026 at 16:00 UTC.",
    ],
    actionItems: [
      "SamWilsn: Force-merge the Unicode CFI PR and update the EIP template and eipw with number-assignment guidance.",
      "jochem-brouwer: Open a draft AGENTS.md PR barring LLM EIP-number allocation and review the Rust EIPWG rewrite when able.",
      "Pooja: Ping EIP-7773 Meta authors on Ethereum R&D Discord regarding EIP-8066/EIP-8254 and coordinate Devcon India EIP Hub partners.",
      "Editors: Give contributing.md PR two approvals, comment on CFI #409, and sign up for Sep 8 Office Hours.",
    ],
    nextMeeting: "Meeting #130, Sep 16, 2026 at 16:00 UTC",
  },
  {
    series: "eipip",
    meeting: 123,
    dateISO: "2026-01-21",
    displayDate: "Jan 21, 2026",
    title: "EIPIP Meeting #123",
    youtube: "https://www.youtube.com/watch?v=TY6F8XuBJ70",
    issueUrl: "https://github.com/ethereum/pm/issues/1886",
    summary:
      "EIPIP Meeting #123 (the first EIPIP call of 2026) reviewed open Calls for Input, Fusaka Meta EIP blockers, Office Hour tooling requests, and the growing backlog of typo/airdrop-farming PRs. Editors closed CFI #400 (Fusaka status changes), debated Matt's Associate Editor CFI (merge rights without governance voting) vs. the existing EIP Reviewer role, and leaned toward keeping CFIs in ethcatherders/EIPIP rather than ethereum/pm. On Fusaka, editors reviewed pending PRs for EIP-7723, EIP-7607, EIP-7910, and EIP-7935 so Fusaka Meta can advance to Final. Sam confirmed that HTML comments (not TBD/TODO keywords) block Draft-to-Review transitions, agreed to add a typo/force-merge label requested by Gajinder, and noted that asset-only PRs and the citation 'in draft' bug need tooling fixes. Editors rejected rebranding EIPIP to ACDG, reviewed Pooja's contributor.md guideline PR to reduce frequent EIP-1 edits, and discussed handling ~93 typo PRs out of ~400 open PRs without compromising EIP authorship.",
    prs: [],
    tldr: {
      "Key Outcomes": [
        "CFI #400 (Force merge Fusaka status changes) was closed after Pooja collected comments from all editors.",
        "Editors kept EIPIP as-is rather than rebranding to ACDG, surfacing action items to ACD when needed.",
        "Sam agreed to add a typo / force-merge label so non-merging reviewers can flag trivial PRs for editors.",
        "Fusaka Meta remains blocked on EIP-7723 and remaining status moves for EIP-7910, EIP-7935, and 3 other Fusaka EIPs.",
      ],
      "Decisions": [
        "CFI Location: Keep Calls for Input in the ethcatherders/EIPIP repository rather than moving to ethereum/pm (unless other editors object before the next meeting).",
        "EIPIP Naming: Do not rebrand EIPIP to ACDG due to weak editor support; continue EIPIP meetings and share action items with ACD.",
        "Typo / Force-Merge Label: Add a typo or force-merge label so Gajinder and reviewers can queue trivial fixes without tagging Sam individually.",
        "TBD vs. TODO: No bot change needed; Sam clarified HTML comments (not specific TBD/TODO strings) block proposals from moving past Draft.",
        "Airdrop-Farming Policy: Editors will not alter EIP workflows or rewrite git commit history for airdrop farmers; the upcoming eipw spell checker will reduce trivial typo PRs.",
      ],
      "Progress & Status": [
        "Associate Editor CFI (Matt, due Feb 10): Jochem (jochem-brouwer) to review and comment; discussion continues on aligning 'Associate Editor' vs. 'EIP Reviewer' and Fellowship of Ethereum Magicians outreach.",
        "CFI 100565: Deadline passed and closed; kept open only as a reminder until a PR updates EIP-1 and eipw.",
        "Fusaka PRs: EIP-7723 ('statuses' -> 'stages' wording PR) awaiting editor/author review; EIP-7910 and EIP-7935 Final-move PRs have author approval and await editor approval; 2 redundant EIP-7607 PRs and 2 unwanted EIP-7910 PRs can be closed; 3 additional Fusaka EIPs await author response.",
        "Network Upgrade Names: Sam is implementing direct Meta EIP lookup for the new eipw without adding a new header field.",
        "contributor.md: Pooja opened contributor.md and an associated EIP-1 reference PR (positive feedback from Jochem).",
        "January Stats: 9 new EIPs, 3 new ERCs, 5 moved proposals, and 44 EIPs reviewed by Sam.",
      ],
      "Risks & Blockers": [
        "PR Backlog (~400 open PRs): ~93 are typo, grammar, or one-line fixes, including edits to Finalized EIPs (e.g. EIP-5) where original authors are unresponsive.",
        "Bot Maintenance: The review bot cannot handle asset-only PRs and lacks an active maintainer since PandaPip left.",
        "Jekyll / Gemfile PRs: Dependency PRs requiring 2+ editor approvals stall because editors lack Jekyll expertise.",
      ],
      "Action Items": [
        "jochem-brouwer: Read and leave a comment on Matt's Associate Editor CFI.",
        "Editors: Approve the ready Final-move PRs for EIP-7910 and EIP-7935, and close redundant EIP-7607 / EIP-7910 PRs.",
        "Editors: Review Pooja's contributor.md PR and the associated EIP-1 PR.",
        "Editors: Fill out the EIP Editing Office Hours scheduling sheet in advance.",
        "SamWilsn: Add the typo / force-merge label, open issues for the asset-only review bot bug and the citation 'in draft' bug, and revisit granting force-merge permissions next week.",
        "Pooja: Follow up with the remaining 3 Fusaka EIP authors and compile the stalled Gemfile/website dependency PRs for Sam.",
      ],
      "Next Meeting": ["EIPIP Meeting #124 · Feb 17, 2026, 16:00 UTC"],
    },
    keyDecisions: [
      {
        original_text: "CFI #400 (force merge Fusaka status changes) closed after all editor comments were collected.",
        timestamp: "00:04:41",
      },
      {
        original_text: "Keep Calls for Input in the ethcatherders/EIPIP repository rather than moving to ethereum/pm.",
        timestamp: "00:12:43",
      },
      {
        original_text: "Agreed to add a typo or force-merge label so reviewers can flag trivial PRs for editors with merge rights.",
        timestamp: "00:20:56",
      },
      {
        original_text: "Continue EIPIP meetings as-is instead of rebranding to ACDG, surfacing action items to ACD.",
        timestamp: "00:26:24",
      },
      {
        original_text: "Editors will not modify workflows or git commit authors to counter airdrop-farming PRs; eipw spell-checking will address trivial fixes.",
        timestamp: "00:42:00",
      },
    ],
    decisions: [
      "Closed CFI #400 (force merge Fusaka status changes) after collecting all editor comments.",
      "Keep Calls for Input in ethcatherders/EIPIP rather than moving to ethereum/pm.",
      "Add a typo / force-merge label so reviewers can queue trivial fixes for editors with merge permissions.",
      "Continue EIPIP as-is (do not rebrand to ACDG) and surface action items to ACD.",
      "Do not change workflows or commit authorship for airdrop-farming PRs; rely on upcoming eipw spell-checking.",
    ],
    actionItems: [
      "jochem-brouwer: Review and comment on Matt's Associate Editor CFI (due Feb 10).",
      "Editors: Approve Final-move PRs for EIP-7910 and EIP-7935; close redundant EIP-7607 and EIP-7910 PRs.",
      "Editors: Review contributor.md and the associated EIP-1 PR, and fill in the Office Hours schedule sheet.",
      "SamWilsn: Add the typo/force-merge label, open bugs for asset-only PRs and citation 'in draft' status, and revisit force-merge permissions.",
      "Pooja: Follow up with 3 remaining Fusaka EIP authors and list stalled Gemfile/website PRs for Sam.",
    ],
    nextMeeting: "Meeting #124, Feb 17, 2026 at 16:00 UTC",
  },
  {
    series: "eipip",
    meeting: 124,
    dateISO: "2026-02-25",
    displayDate: "Feb 25, 2026",
    title: "EIPIP Meeting #124",
    youtube: "https://www.youtube.com/watch?v=c6zHq6sov7U",
    issueUrl: "https://github.com/ethereum/pm/issues/1934",
    summary:
      "EIPIP Meeting #124 covered open Calls for Input (Unicode technical standards links, citation formatting/status tags, and Final vs. Living status for informational EIPs), solutions for overwhelming eip-bot @-mentions across ~600 open PRs, bot bugs on asset-only and author-rejected PRs, and a live EIPsInsight demo by Dhanush. Editors aligned on defaulting informational EIPs to Final (reserving Living for editor-maintained governance docs like EIP-1), agreed to replace @-mentions in eip-bot with backticked editor handles, and decided to place reference-implementation and test-case templates inside CONTRIBUTING.md. Dhanush demoed the new content-filtered EIP Board and Contributor Analysis pages and shared February Insights, while Pooja requested tracking non-client-team authors in network upgrades.",
    prs: [],
    tldr: {
      "Key Outcomes": [
        "Editors aligned on defaulting informational/external EIPs to Final rather than Living, reserving Living for internal editor-maintained documents (EIP-1, handbook).",
        "Agreed to remove @-pings from eip-bot editor mentions (e.g. using backticks) to stop GitHub notification spam across ~600 open PRs.",
        "Agreed to add reference-implementation and test-case guidelines/templates inside CONTRIBUTING.md.",
        "Dhanush demoed EIPsInsight's new content-filtered PR Board and Contributor Analysis pages and presented February Insights.",
      ],
      "Decisions": [
        "Informational EIPs Status: Default informational/historical EIPs (such as upgrade nomenclature proposals, following EIP-6953) to Final; reserve Living for internal governance docs authored/maintained by EIP editors.",
        "eip-bot Mentions: Remove @-mentions from eip-bot comments (keep handles in backticks or a generic list) so authors still know whom to ping without spamming editors.",
        "AI / Bot Permissions: Human editors must retain merge and close authority; AI/review agents may only assist with labeling or low-hanging review feedback.",
        "Reference Implementation & Test Templates: Place author templates/guidelines for reference implementations and test cases in CONTRIBUTING.md.",
        "Associate Editor CFI: Finished; Sam to close in favor of adding a new tier of editors.",
      ],
      "Progress & Status": [
        "Unicode Technical Standards CFI: Two PRs await editor approval.",
        "Citation Serial & Status Tag CFIs: Removing 'online serial' closes March 7; citation status-tag PR (fixing the bug where eips.ethereum.org shows 'draft' for Final EIPs like EIP-1) awaits editor consensus on whether to display status for all non-Final/non-Living EIPs.",
        "EIP-7904 & EIP-7873: EIP-7904 asset-only PR pinged editors instead of the author due to a known eip-bot limitation; EIP-7873 typo PR has an author request to close.",
        "EIPsInsight February Insights: 10 Draft EIPs, 1 Draft ERC, 3 ERCs in Review, 3 in Last Call, 3 EIPs Final, 2 ERCs Final, 3 EIPs Stagnant, 1 ERC Withdrawn; top editor: g11tech.",
      ],
      "Risks & Blockers": [
        "Notification Overload: eip-bot @-mentions across ~600 open EIP/ERC PRs cause editors to miss urgent mentions on other repositories.",
        "Bot Limitations: eip-bot cannot map asset-only PRs to their parent EIP/author and has no author-triggered close command (relies on stale-bot or manual editor close).",
        "Process Accessibility: Blur between EIP status and upgrade stages, plus daunting EIP-1 docs, makes it harder for non-client-team authors to navigate upgrades.",
      ],
      "Action Items": [
        "Editors: Approve the two Unicode technical standards PRs and comment on the citation status-tag and online-serial CFIs (due March 7).",
        "Editors: Sign up for upcoming EIP Editing Office Hours (March 3 and March 10 slots open).",
        "Editors: Review EIPsInsight's new PR Board (boards-new) to decide on replacing the old board.",
        "SamWilsn: Close the finished Associate Editor CFI and update eip-bot to stop @-pinging editors.",
        "Pooja & xinbenlv: Coordinate on CONTRIBUTING.md sections for reference implementations and test cases.",
        "Dhanush / EIPsInsight: Explore tracking non-client-team authors in network upgrades to measure process decentralization.",
      ],
    },
    keyDecisions: [
      {
        original_text: "Associate Editor CFI finished; Sam to close in favor of adding a new tier of editors.",
        timestamp: "00:04:58",
      },
      {
        original_text: "Informational and external EIPs should default to Final, reserving Living status for internal editor-maintained governance documents like EIP-1.",
        timestamp: "00:10:32",
      },
      {
        original_text: "Remove @-mentions from eip-bot comments (e.g. using backticked usernames) so editors are not spammed on every PR.",
        timestamp: "00:19:00",
      },
      {
        original_text: "Automated agents/bots should not be given rights to close or merge PRs; closing and merging remain human editor responsibilities.",
        timestamp: "00:25:33",
      },
      {
        original_text: "Add reference implementation and test case templates/guidelines to CONTRIBUTING.md.",
        timestamp: "00:30:02",
      },
    ],
    decisions: [
      "Close the finished Associate Editor CFI in favor of adding a new editor tier.",
      "Default informational/external EIPs to Final; reserve Living for internal editor-maintained governance docs (EIP-1, handbook).",
      "Replace @-mentions in eip-bot with backticked handles/generic text to stop GitHub notification spam.",
      "Keep PR closing and merging strictly human-only; bots/agents may only label or surface low-hanging feedback.",
      "Add reference implementation and test case templates/guidelines inside CONTRIBUTING.md.",
    ],
    actionItems: [
      "Editors: Approve the two Unicode technical standards PRs and comment on the citation status-tag and online-serial CFIs (closes March 7).",
      "Editors: Sign up for March 3 and March 10 Office Hours and review EIPsInsight's new PR Board.",
      "SamWilsn: Close the Associate Editor CFI and update eip-bot to remove @-mentions.",
      "Pooja & xinbenlv: Add reference implementation and test case guidelines to CONTRIBUTING.md.",
      "Dhanush / EIPsInsight: Investigate tracking non-client-team authors in network upgrades.",
    ],
    nextMeeting: "EIPIP Meeting #125",
  },
  {
    series: "eipip",
    meeting: 125,
    dateISO: "2026-04-15",
    displayDate: "Apr 15, 2026",
    title: "EIPIP Meeting #125",
    youtube: "https://www.youtube.com/watch?v=ABUHMfRdFg0",
    issueUrl: "https://github.com/ethereum/pm/issues/1975",
    summary:
      "EIPIP Meeting #125 reviewed affirmed Calls for Input (#393 Unicode technical standards, #398 Associate EIP Editor, and the merged removal of 'online serial' from citations), debated citation status tags (#405) and whether external informational EIPs like EIP-7870 (node hardware requirements) should be Living or Final (#406), and approved merging Greg's control-flow informational EIP (supporting Core EIPs 7979 and 8013). Editors also confirmed Jochem now has force-merge permissions, noted progress with EF developers on automated EIP number allocation, and heard a showcase from Reto (Retovision) on a multi-repo local build and editorial validation system for the Zola-based EIP working group.",
    prs: [],
    tldr: {
      "Key Outcomes": [
        "CFI #393 (Unicode technical standards) and CFI #398 (Associate EIP Editor) are affirmed; removing 'online serial' from citations is merged and live.",
        "Sam withdrew his objection to Greg's control-flow informational EIP (referenced by EIP-7979 and EIP-8013), clearing it to merge as Draft once footnote formatting is fixed.",
        "Jochem (jochem-brouwer) confirmed he now has force-merge permissions on the repository.",
        "Reto (Retovision) presented a multi-repo local build and editorial lint/preview system for the Zola-based EIP working group (Issue #8).",
      ],
      "Decisions": [
        "Citation Online Serial: Removed from the rendering system as affirmed.",
        "Greg's Informational EIP: Approved to merge as an Informational Draft EIP rather than forcing it into Core EIP motivation or assets.",
        "Reverse Dependencies UI: Do not add a retroactive 'future required-by' preamble field; display reverse dependencies and upgrade stages in the website UI instead.",
        "Test Cases & Reference Implementation Format: Consider placing guidance in a comment in template.md for the next meeting.",
      ],
      "Progress & Status": [
        "CFI #393 (Unicode): Affirmed; implementation PRs await editor approval.",
        "CFI #398 (Associate Editor): Affirmed; open for implementation.",
        "CFI #405 (Citation Status Tag): Open; Sam to comment to bridge disagreement between marking all non-Final/Living as 'draft' vs. matching page status.",
        "CFI #406 & EIP-7870 (Hardware Specs): Deferred async; editors noted Final lacks a forward 'superseded-by' pointer while Living lacks an author-replacement process.",
        "Numbering Bot: Call held with EF devs (~2 weeks prior) with a reasonable path forward on PRs by David.",
        "Office Hours: Meeting #97 concluded; Sam scheduled for Meeting #98.",
      ],
      "Risks & Blockers": [
        "Living vs. Final Gap: Final EIPs have no forward superseding indicator, while Living EIPs risk becoming unmaintainable if all original authors disappear.",
        "Zola Build Time: Full site build still takes >10 minutes locally; Reto's preview command uses tiny-http to avoid full rebuilds.",
      ],
      "Action Items": [
        "Editors: Approve the CFI #393 Unicode implementation PRs and comment on CFI #406 (informational EIP status).",
        "Editors: Book upcoming EIP Editing Office Hours hosting slots.",
        "SamWilsn: Post a proposal comment on CFI #405 (citation status tag), review Greg's informational EIP footnote formatting, and begin reviewing Reto's multi-repo build PRs.",
        "Reto: Explore splitting/stacking the ~2,000 LOC build-system PRs and coordinate with Cat Herders on a recorded Ecosystem Project Demo.",
      ],
    },
    keyDecisions: [
      {
        original_text: "CFI #393 (Unicode technical standards) and CFI #398 (Associate EIP Editor) affirmed; 'online serial' removed from citation rendering.",
        timestamp: "00:05:36",
      },
      {
        original_text: "Sam withdrew his objection to Greg's control-flow informational EIP (referenced by EIP-7979 and EIP-8013), clearing it for Draft merge.",
        timestamp: "00:29:14",
      },
      {
        original_text: "jochem-brouwer confirmed he now has force-merge permissions.",
        timestamp: "00:34:24",
      },
      {
        original_text: "Reverse dependencies ('future required-by') should be rendered in the website UI rather than added as a retroactive EIP preamble field.",
        timestamp: "00:53:04",
      },
    ],
    decisions: [
      "CFI #393 (Unicode) and CFI #398 (Associate EIP Editor) affirmed; 'online serial' removed from citation rendering.",
      "Approved merging Greg's control-flow informational EIP (referenced by EIP-7979 and EIP-8013) as Draft.",
      "Confirmed jochem-brouwer now has force-merge permissions.",
      "Display reverse dependencies in the website UI rather than adding a retroactive preamble field.",
    ],
    actionItems: [
      "Editors: Approve CFI #393 Unicode PRs, comment on CFI #406, and sign up for upcoming Office Hours.",
      "SamWilsn: Comment on CFI #405, review Greg's informational EIP formatting, and review Reto's multi-repo local build PRs.",
      "Reto: Stack/split the local build-system PRs if feasible and schedule a dedicated Ecosystem Project Demo.",
    ],
    nextMeeting: "EIPIP Meeting #126 · May 27, 2026, 16:00 UTC",
  },
  {
    series: "eipip",
    meeting: 126,
    dateISO: "2026-05-27",
    displayDate: "May 27, 2026",
    title: "EIPIP Meeting #126",
    youtube: "https://www.youtube.com/watch?v=HkLvo8WFDI8",
    issueUrl: "https://github.com/ethereum/pm/issues/2062",
    summary:
      "EIPIP Meeting #126 resolved key Calls for Input—approving the citation status-tag fix and closing CFI #406 to move external informational EIPs toward Final rather than Living—while reviewing CFI #408 (external security standards). Under policy discussions, editors agreed not to block ERCs on pre-final CAIPs (using git commit hashes per EIP-1), to require Solidity major versions in ERC code blocks, that human editors remain solely responsible when using AI tools, and to structure Office Hours around advance problem statements. Under dispute resolution, editors reaffirmed that only existing authors can approve authorship changes, advised EVVM.org on competing/follow-up PRs for EIP-8250 after a Magicians spam-flag deletion, and Reto demoed the EIP Working Group V2 tooling (23 PRs across 4 repos) featuring Pagefind full-text search, hard-fork indexing, and semantic search corpus support.",
    prs: [],
    tldr: {
      "Key Outcomes": [
        "Citation Status Tag CFI approved: merge the PR rendering page status in square brackets on eips.ethereum.org and close the CFI.",
        "CFI #406 resolved: external informational EIPs (e.g. upgrade nomenclature, node requirements) should head to Final rather than Living; reserve Living for editor-maintained governance docs.",
        "Pre-final CAIPs (e.g. CAIP-19): will not block ERCs from moving to Final; authors should link via git commit hash per EIP-1.",
        "Reto demoed the EIP Working Group V2 local build system, Pagefind URL-based search, hard-fork metadata pages, and mobile bottom-bar navigation.",
      ],
      "Decisions": [
        "Citation Status Tag: Merge the current PR displaying page status in square brackets and close the CFI; track permalink/commit-hash referencing for non-Final EIPs separately.",
        "Informational EIPs (#406): Move external informational proposals toward Final, not Living.",
        "CAIP Dependencies: Stick to EIP-1 commit-hash linking rather than blocking ERCs on pre-final CAIPs like CAIP-19.",
        "Solidity in ERCs: Require Solidity major version (e.g. pragma solidity) in code blocks/terms; Jochem opening a CONTRIBUTING.md PR.",
        "Editor AI Usage: Editors may use AI for narrow checks (e.g. abbreviations), but full responsibility and neutrality remain with the human editor.",
        "Authorship Disputes: Reaffirmed only existing EIP authors can approve edits/new authors; editors will not override authorship via community disputes.",
        "Next EIPIP Date: Moved EIPIP #127 to June 3, 2026 (instead of June 17).",
      ],
      "Progress & Status": [
        "Unicode Technical Standards CFI: In favor; awaiting implementation.",
        "Associate EIP Editors CFI: Closing in favor; PR open for Sam to review (Matt to lead).",
        "CFI #408 (OWASP, CTPA, CAI): Open; needs editor comments.",
        "EIP Working Group V2 (Reto): 23 PRs tracked across 4 repos (1st merged, 2nd under review); includes build-eips CLI (init, build, preview, serve, --only, editorial lint), Pagefind search, hard-fork index, and Qdrant MCP demo.",
        "100th Office Hour: Discussed extending the 100th session to 2-3 hours.",
      ],
      "Risks & Blockers": [
        "Ethereum Magicians Moderation & Trust Levels: Author spam-flagging auto-deleted EVVM's feedback on EIP-8250, and Discourse anti-spam limits block brand-new authors from opening EIP discussion threads.",
        "EIP-7723 PR ('statuses' vs 'stages'): Still open since January.",
      ],
      "Action Items": [
        "Editors: Review and comment on CFI #408 (OWASP/CTPA/CAI external resources) and review Pooja's draft dispute-resolution guidelines.",
        "SamWilsn: Review the Associate Editor PR, merge the citation status-tag PR, and publish his glossary of standard Ethereum abbreviations.",
        "jochem-brouwer: Open the CONTRIBUTING.md PR requiring Solidity major versions in ERC code blocks.",
        "Pooja: Encourage advance problem statements for Office Hours, assist new authors blocked by Magicians trust levels, and coordinate the 100th Office Hour extended session.",
        "EVVM team: Submit a PR to EIP-8250 or open a competing EIP and bring it to All Core Devs.",
      ],
    },
    keyDecisions: [
      {
        original_text: "Merge the citation status-tag PR rendering page status in square brackets and close the CFI.",
        timestamp: "00:09:18",
      },
      {
        original_text: "CFI #406 resolved: external informational EIPs should head toward Final status rather than Living.",
        timestamp: "00:14:43",
      },
      {
        original_text: "Do not block ERCs on pre-final CAIPs (such as CAIP-19); stick to EIP-1 git commit hash linking.",
        timestamp: "00:20:32",
      },
      {
        original_text: "Require Solidity major version numbers when using Solidity code blocks or terms in ERCs.",
        timestamp: "00:23:42",
      },
      {
        original_text: "Human editors retain full responsibility and neutrality when using AI tools for narrow checks.",
        timestamp: "00:26:52",
      },
      {
        original_text: "Only existing EIP authors can approve new authors or edits; editors will not override authorship.",
        timestamp: "00:39:36",
      },
      {
        original_text: "Scheduled next EIPIP meeting (#127) for June 3, 2026.",
        timestamp: "01:17:47",
      },
    ],
    decisions: [
      "Merge the citation status-tag PR (page status in square brackets) and close the CFI.",
      "Resolve CFI #406: external informational EIPs go to Final, reserving Living for internal editor-maintained docs.",
      "Stick to git commit hash linking for pre-final CAIP dependencies like CAIP-19.",
      "Require Solidity major version numbers in ERC Solidity code blocks/terms.",
      "Editors retain full responsibility when using AI for narrow review checks.",
      "Reaffirm only existing EIP authors can approve authorship changes.",
      "Move EIPIP #127 to June 3, 2026.",
    ],
    actionItems: [
      "Editors: Comment on CFI #408 (external security resources) and review dispute-resolution guidelines.",
      "SamWilsn: Review Associate Editor PR, merge citation status-tag PR, and publish standard abbreviations glossary.",
      "jochem-brouwer: Open CONTRIBUTING.md PR for Solidity version requirements.",
      "Pooja: Structure Office Hours around advance problem statements and coordinate the 100th Office Hour.",
      "EVVM team: Open a PR or competing EIP for EIP-8250 and present to All Core Devs.",
    ],
    nextMeeting: "EIPIP Meeting #127 · Jun 3, 2026, 16:00 UTC",
  },
  {
    series: "eipip",
    meeting: 127,
    dateISO: "2026-06-03",
    displayDate: "Jun 3, 2026",
    title: "EIPIP Meeting #127",
    youtube: "https://www.youtube.com/watch?v=zufNum-ZK9E",
    issueUrl: "https://github.com/ethereum/pm/issues/2086",
    summary:
      "EIPIP Meeting #127 celebrated the 100th EIP Editing Office Hour—including ERC-4337 finally reaching Final status—and tackled authorship-change rules, ACD-driven PR prioritization, and a proposed Dispute Resolution Working Group. Editors agreed to close the OWASP/CTPA/CAI external-links CFI (since their licenses allow republishing), to open a Call for Input on authorship additions vs. deletions, and to prioritize PRs linked on All Core Devs agendas as an objective criterion alongside oldest-first review. Sam also opened a PR live to fix Jekyll rendering a template as a Draft EIP on eips.ethereum.org and agreed to a regular sync with Reto on the Rust EIP Working Group rewrite.",
    prs: [],
    tldr: {
      "Key Outcomes": [
        "100th EIP Editing Office Hour concluded (2-hour session by Sam), highlighted by ERC-4337 merging to Final.",
        "Editors agreed to prioritize PRs linked on All Core Devs (ACD) agendas as an objective rule alongside oldest-first queues.",
        "jochem-brouwer agreed to draft a Call for Input on authorship-change policy (whether an author can remove other authors).",
        "Sam opened a PR live during the call to fix Jekyll picking up a template file as a broken Draft on eips.ethereum.org.",
      ],
      "Decisions": [
        "OWASP / CTPA / CAI CFI: Close as no longer needed since their licenses permit republishing under EIP-5757.",
        "ACD PR Prioritization: Linking a PR on the ACD agenda (top post or comments) is an objective trigger to prioritize its editorial review; Pooja to pull these on Tuesday mornings.",
        "Review Queue Order: Confirmed oldest-first is not codified in EIP-5069 or the editor handbook; editors may prioritize however they see fit as long as it remains credibly neutral.",
        "Authorship Policy CFI: Draft a Call for Input to establish explicit rules on author additions vs. deletions.",
        "Next EIPIP Date: Scheduled EIPIP #128 for July 8, 2026 (skipping July 1 holiday).",
      ],
      "Progress & Status": [
        "Unicode Technical Standards CFI: Two linked PRs await editor approvals.",
        "Associate EIP Editors CFI: Open PR awaits Sam's review.",
        "CFI #405 (Citation Status Tag): CFI closed; PR awaits one more editor approval.",
        "eth-bot Comment Fix: PR merged and issue closed; EIP numbering automation (Issue #14) still in progress.",
        "EIP Working Group V2 (Reto): Sam and Reto agreed to set up a 15-min regular sync via email/Telegram; another contributor volunteered to help review the Rust rendering rewrite.",
        "Early June Insights (Jun 3): 2 ERCs moved to Final, 2 to Last Call, 1 to Review, 3 in Draft.",
      ],
      "Risks & Blockers": [
        "Authorship Removal Risk: Current rules let any single author edit the author header, creating risk of unilateral removal of co-authors' GitHub handles and merge rights.",
        "Dispute Resolution Scope: Sam favors minimizing editor intervention (allowing EIP number forking), whereas Pooja warns duplicate-content EIPs create community and client confusion.",
      ],
      "Action Items": [
        "jochem-brouwer: Draft a Call for Input on authorship-change policy and review Pooja's Dispute Resolution Working Group docs async on Discord.",
        "Editors: Approve the two Unicode technical standards PRs, give CFI #405 PR its second approval, and book Office Hours slots beyond the next 2 weeks.",
        "SamWilsn: Review the Associate Editor PR and sync with Reto via email/Telegram on the Rust EIP Working Group PRs.",
        "Pooja: Pull ACD-agenda-linked PRs on Tuesday mornings for Office Hours prioritization and follow up with David on EIP numbering Issue #14.",
        "Reto: Link the coordinating EIP Working Group tracking comment in Issue #2086.",
      ],
    },
    keyDecisions: [
      {
        original_text: "Close the OWASP/CTPA/CAI external resources CFI since their licenses allow republishing.",
        timestamp: "00:04:04",
      },
      {
        original_text: "Agreed to draft a Call for Input to define a policy for EIP authorship changes and removals.",
        timestamp: "00:15:52",
      },
      {
        original_text: "Prioritizing PRs linked on the All Core Devs agenda is an objective criterion for editorial review.",
        timestamp: "00:19:01",
      },
      {
        original_text: "ERC-4337 merged as Final during the 100th EIP Editing Office Hour.",
        timestamp: "00:48:54",
      },
      {
        original_text: "Oldest-first review order is not codified in EIP-5069; editors only need a credibly neutral prioritization method.",
        timestamp: "00:54:49",
      },
      {
        original_text: "Scheduled EIPIP Meeting #128 for July 8, 2026.",
        timestamp: "00:57:45",
      },
    ],
    decisions: [
      "Close the OWASP/CTPA/CAI CFI since their licenses allow republishing.",
      "Draft a Call for Input on EIP authorship-change and removal policy.",
      "Prioritize PRs linked on All Core Devs agendas as an objective editorial criterion.",
      "Confirm oldest-first is not codified in EIP-5069; any credibly neutral review prioritization is acceptable.",
      "Schedule EIPIP #128 for July 8, 2026.",
    ],
    actionItems: [
      "jochem-brouwer: Draft the authorship-change CFI and review Dispute Resolution Working Group docs on Discord.",
      "Editors: Approve Unicode PRs, approve CFI #405 PR, and sign up for upcoming Office Hours.",
      "SamWilsn: Review Associate Editor PR and set up a regular 15-min sync with Reto on the Rust EIP Working Group.",
      "Pooja: Pull ACD-linked PRs on Tuesday mornings for Office Hours and check with David on Issue #14.",
      "Reto: Link the EIP Working Group coordinating comment in ethereum/pm#2086.",
    ],
    nextMeeting: "EIPIP Meeting #128 · Jul 8, 2026, 16:00 UTC",
  },
  {
    series: "eipip",
    meeting: 128,
    dateISO: "2026-07-08",
    displayDate: "Jul 8, 2026",
    title: "EIPIP Meeting #128",
    youtube: "https://www.youtube.com/watch?v=8X9oYHGZo_Y",
    issueUrl: "https://github.com/ethereum/pm/issues/2106",
    summary:
      "EIPIP Meeting #128 covered repo duplication between EIPs and ERCs (Issue #1658), Glamsterdam PR dependencies (EIP-8037, EIP-2780, EIP-8038), EIP-1 link updates (PR #11845), eth-bot and eipw policy rules, EIP-7723 upgrade-stage inconsistencies, and a quick demo of EIP Lab by the EVVM team. Editors agreed to keep the master branch unchanged, require Co-authored-by and PR numbers in eth-bot squash-merge commits, restrict RFC 2119 uppercase keywords to Specification sections, allow external Solidity library imports only in Reference Implementations, and formalize a policy allowing 2-editor merges after 2 weeks only on Final EIPs (not non-Final EIPs). Reto also reported the first two EIP Working Group PRs merged, and #129 was scheduled for August 12.",
    prs: [],
    tldr: {
      "Key Outcomes": [
        "Agreed on eipw and eth-bot improvements: include authors/co-authors and PR numbers in squash-merge commits, restrict RFC 2119 uppercase keywords to Specification, and allow external Solidity imports only in Reference Implementations.",
        "Confirmed the default branch across EIPs/ERCs/RIPs stays 'master' to avoid breaking downstream tooling.",
        "Clarified non-Final vs. Final PR merge discretion: no substantive merges without author approval on non-Final EIPs; formalize 2-week 2-editor fallback for Final EIPs.",
        "Reto reported the first two EIP Working Group PRs merged; EVVM team previewed EIP Lab for contract-based EIP emulation.",
      ],
      "Decisions": [
        "eth-bot Squash Commits: Include co-authors and PR numbers in squash-merge commit messages.",
        "External Solidity Imports: Disallow in Specification (inline interfaces); allow in non-normative Reference Implementation sections.",
        "RFC 2119 Keywords: Enforce via eipw that uppercase normative keywords appear only in Specification (use lowercase elsewhere).",
        "Default Branch: Keep 'master' rather than renaming to 'main' to avoid breaking scripts and tooling.",
        "Author-Approval Policy: Formalize in CONTRIBUTING.md/EIP-1 that non-Final EIPs require author approval (except obvious typos), while Final EIPs pending >2 weeks may be merged by 2 editors.",
        "EIP-1 URL Removal (#11845): Remove deprecated execution-spec-tests URL per EIP-5757 removal rules (needs 2 editor approvals).",
        "Next EIPIP Date: Scheduled EIPIP #129 for August 12, 2026.",
      ],
      "Progress & Status": [
        "CFIs: #393 (Unicode) awaits a second editor approval; #398 (Associate Editors / Lightclient PR) awaits Matt marking ready for review; final CFI on agenda merged.",
        "Glamsterdam PRs: EIP-8037 (PR #11879) blocked on ~10 dependency EIPs moving to Review; Sam and Jochem agreed Review is fine while requiring consistency before Last Call.",
        "Copyright Waiver eipw Rule: PR opened 11 hours prior for Sam to review.",
        "EIP Working Group (Reto): First 2 PRs merged (including repo manifest); remaining PRs in review.",
        "EIP Lab Demo (EVVM / Okan): Quick preview emulating EIP-8034 and EIP-8250 via EVVM smart contracts; full demo deferred to next call.",
      ],
      "Risks & Blockers": [
        "Glamsterdam Repricing Consistency: EIP-8037, EIP-2780, and EIP-8038 still have ongoing spec changes and conflicting definitions.",
        "EIP-7723 & Meta EIPs: DFI (Declined) EIPs in Draft block Glamsterdam Meta (EIP-7773) from moving to Review; Fusaka/Glamsterdam also mix non-Core EIPs under 7723 stages.",
      ],
      "Action Items": [
        "jochem-brouwer: Open issues for eth-bot squash-merge attribution/PR links, RFC 2119/8174 URL enforcement, and send Sam an example of missing EIP/ERC link checks.",
        "SamWilsn: Write up Issue #1658 (shared EIPs/ERCs infra via submodules), review the copyright-waiver PR, approve Glamsterdam rebase PR, and review Pooja's Dispute Resolution Working Group doc.",
        "Pooja: Rebase the Glamsterdam PR, follow up with dependency EIP authors, bring EIP-7723 inconsistencies to ACD, and schedule the full EIP Lab demo.",
        "Editors: Review EIP-1 PR #11845 (2 approvals), review Glamsterdam dependency PRs, close/comment on the 5 cleanup issues, and cover the Aug 4 Office Hour slot.",
      ],
    },
    keyDecisions: [
      {
        original_text: "Include commit authors/co-authors and PR numbers in eth-bot squash-merge commit messages.",
        timestamp: "00:25:14",
      },
      {
        original_text: "Disallow external Solidity library imports in Specification sections, but allow them in Reference Implementations.",
        timestamp: "00:32:01",
      },
      {
        original_text: "Enforce via eipw that uppercase RFC 2119 keywords are only used in the Specification section.",
        timestamp: "00:35:24",
      },
      {
        original_text: "Keep 'master' as the default branch instead of renaming to 'main' to avoid breaking downstream tooling.",
        timestamp: "00:36:02",
      },
      {
        original_text: "Formalize policy: no substantive merges without author approval on non-Final EIPs; allow 2-editor fallback after 2 weeks on Final EIPs.",
        timestamp: "00:54:41",
      },
      {
        original_text: "Scheduled EIPIP Meeting #129 for August 12, 2026.",
        timestamp: "01:06:01",
      },
    ],
    decisions: [
      "Include co-authors and PR numbers in eth-bot squash-merge commit messages.",
      "Disallow external Solidity imports in Specification sections; allow in Reference Implementations.",
      "Enforce via eipw that uppercase RFC 2119 keywords appear only in Specification sections.",
      "Keep 'master' as the default branch to avoid breaking downstream tooling.",
      "Formalize author-approval rules: no substantive merges without author approval on non-Final EIPs; 2-editor fallback after 2 weeks for Final EIPs.",
      "Schedule EIPIP #129 for August 12, 2026.",
    ],
    actionItems: [
      "jochem-brouwer: Open issues for eth-bot squash-merge attribution/PR links, RFC URLs, and share missing EIP-link examples with Sam.",
      "SamWilsn: Write up Issue #1658 shared-infra spec, review copyright-waiver PR, approve rebased Glamsterdam PR, and review Dispute Resolution WG doc.",
      "Pooja: Rebase Glamsterdam PR, follow up with dependency authors, raise EIP-7723 inconsistencies at ACD, and schedule full EIP Lab demo.",
      "Editors: Give EIP-1 PR #11845 a second approval, review Glamsterdam PRs, and fill the Aug 4 Office Hour slot.",
    ],
    nextMeeting: "EIPIP Meeting #129 · Aug 12, 2026, 16:00 UTC",
  },
  {
    series: "eipip",
    meeting: 130,
    dateISO: "2026-09-16",
    displayDate: "Sep 16, 2026",
    title: "EIPIP Meeting #130",
    youtube: "https://www.youtube.com/watch?v=HHlDiwuOnFI",
    issueUrl: "https://github.com/ethereum/pm/issues/2190",
    summary:
      "EIPIP Meeting #130 closed and merged the Associate EIP Editors Call for Input (after removing non-responding editors past the deadline), debated CFI #413 (the EIP Coordinator social role, with Matt opposing and Victor's final vote awaited), and agreed to keep Calls for Input in ethcatherders/EIPIP rather than moving to ethereum/EIPs. Editors also reviewed the contributing.md PR, the ERC stagnant-bot PR (Sam to review), stagnant EIP-7547 references in FOCIL, and a new Draft-to-Review status checklist proposed by Jochem and Gajinder. Pooja announced that the 4-day EIP Hub was selected for Devcon India (1 of 14 hubs, 160+ signups), and Dhanush demoed EIPsInsight's EIPIP calls archive, unified Office Hours/ACD-priority PR Board, and Account Abstraction dashboard.",
    prs: [],
    tldr: {
      "Key Outcomes": [
        "Associate EIP Editors CFI closed as affirmed and merged after removing non-responding editors past the deadline.",
        "Agreed to keep Calls for Input in ethcatherders/EIPIP rather than moving them to ethereum/EIPs (EIPIP governance is not entity-dependent).",
        "EIP Hub selected as 1 of 14 hubs for Devcon India (out of 33+ applications) with 160+ attendee confirmations; Gajinder and Jochem expressed interest in joining.",
        "Dhanush demoed EIPsInsight's EIPIP calls hub, consolidated Office Hours + ACD-priority PR Board, and Account Abstraction dashboard.",
      ],
      "Decisions": [
        "Associate EIP Editors CFI: Closed as affirmed and merged.",
        "CFI Repository Location: Keep CFIs in ethcatherders/EIPIP (no immediate move to ethereum/EIPs).",
        "Unicode Technical Standards CFI: SamWilsn to resolve conflict on the remaining EIPs PR and force-merge.",
        "Status Checklists: Draft a concise Draft/Review/Last Call quality checklist for contributing.md (and explore bot-posted checklists when engineering capacity exists).",
      ],
      "Progress & Status": [
        "CFI #413 (EIP Coordinator, due Sep 26): Sam, Jochem, and Gajinder in favor; Matt (lightclient) opposed; awaiting xinbenlv's vote.",
        "CFI #409 (Author Removal Rules): Sam opposed, Jochem in favor; awaiting Gajinder and other editors.",
        "Stagnant Bot (ethereum/ERCs): CyberSentry PR awaiting 2 editor approvals (Sam to review after call).",
        "EIP-7547 in FOCIL: Re-enabled Requires check should flag stagnant EIP-7547 when FOCIL moves to Review.",
        "September Insights (Dhanush): 5 EIPs & 1 ERC to Draft, 1 EIP & 4 ERCs to Review, 1 EIP & 1 ERC to Last Call; Jochem leading leaderboard (27 actions), followed by Sam and lightclient.",
      ],
      "Risks & Blockers": [
        "Tooling Engineering Gap: No dedicated engineering team maintains eth-bot/stagnant-bot after protocol support layoffs.",
        "PR Backlog Perception: Total open PR count (~800) mixes PRs waiting on EIP authors vs. editors; Jochem requested clearer PR-author vs. EIP-author filtering and flagged neutrality concerns around featured topic hubs.",
      ],
      "Action Items": [
        "SamWilsn: Resolve conflict and force-merge the Unicode EIPs PR, and review the ERC stagnant-bot PR.",
        "jochem-brouwer: Open the AGENTS.md PR barring LLM EIP-number self-allocation and review Pooja's status-checklist draft.",
        "g11tech: Add input on CFI #409 (author removal rules).",
        "xinbenlv: Add final vote on CFI #413 (EIP Coordinator).",
        "Editors: Review contributing.md PR (2 approvals needed) and fill upcoming Office Hours hosting slots.",
        "Dhanush / EIPsInsight: Explore PR-author vs. EIP-author waiting filters and consider neutrality feedback on featured topic hubs.",
      ],
    },
    keyDecisions: [
      {
        original_text: "Associate EIP Editors Call for Input closed as affirmed and merged past the deadline.",
        timestamp: "00:12:22",
      },
      {
        original_text: "Keep Calls for Input in ethcatherders/EIPIP rather than moving to ethereum/EIPs.",
        timestamp: "00:27:35",
      },
      {
        original_text: "Sam agreed to review the CyberSentry stagnant-bot PR for ethereum/ERCs (2 editor approvals required).",
        timestamp: "00:30:27",
      },
      {
        original_text: "Agreed to refine a concise status-transition checklist for contributing.md (and future bot PR comments).",
        timestamp: "00:38:14",
      },
      {
        original_text: "Announced EIP Hub selected as 1 of 14 Devcon India hubs with 160+ attendee confirmations.",
        timestamp: "00:41:53",
      },
    ],
    decisions: [
      "Close and merge the Associate EIP Editors CFI as affirmed.",
      "Keep Calls for Input in ethcatherders/EIPIP rather than moving to ethereum/EIPs.",
      "SamWilsn to force-merge the conflicted Unicode EIPs PR and review the ERC stagnant-bot PR.",
      "Prepare a concise status-transition quality checklist for contributing.md.",
    ],
    actionItems: [
      "SamWilsn: Force-merge Unicode EIPs PR and review ERC stagnant-bot PR.",
      "jochem-brouwer: Open AGENTS.md PR barring LLM number allocation and review status-checklist draft.",
      "g11tech: Comment on CFI #409; xinbenlv: cast final vote on CFI #413.",
      "Editors: Approve contributing.md PR and sign up for upcoming Office Hours.",
      "Dhanush / EIPsInsight: Explore PR-author vs. EIP-author filtering and review neutrality feedback.",
    ],
    nextMeeting: "EIPIP Meeting #131 · Oct 21, 2026, 16:00 UTC",
  },
];

export const LATEST_OFFICE_HOUR_RECAP = OFFICE_HOUR_RECAPS[0];

/** /calls/<series>/<number> path for a recap. */
export const officeHourCallPath = (r: OhRecap) =>
  `/calls/${r.series}/${r.meeting}`;

/** Look up a static office-hour recap by series slug + meeting number. */
export function findOfficeHourRecap(
  series: string,
  number: string,
): OhRecap | null {
  return (
    OFFICE_HOUR_RECAPS.find(
      (r) => r.series === series && r.meeting === parseInt(number, 10),
    ) ?? null
  );
}
