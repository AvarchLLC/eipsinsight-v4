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
      "A short, PR-focused session with Sam Wilson reviewing solo before dropping for another call, so the review stopped at the EIP agenda and did not reach the ERC queue. The clearest takeaway was a license clarification: permissive licenses like MIT, Apache, and most Creative Commons licenses are fine, but copyleft licenses such as GPL or AGPL are not allowed, because they restrict what can be done with the downstream code. On the proposals, EIP-1930 was confirmed as not withdrawn: the author was referring to a different proposal, so the editors chose to leave it rather than make a statement, since it could still be merged later; the PR has since merged to Draft. The EIP-4758 change that halts execution without deleting the account right away was seen as a good approach, because it needs approval from both authors and editors. Several EIP-8141 PRs were held for author action with merge conflicts around the scope operand rename and SETCODEFROM handling, plus a fix to the data efficiency tables, all of which only the PR author can resolve. The editor bot was still misbehaving: Pooja reported that authors are not receiving notifications even after PRs are closed and reopened, and Sam will follow up. On the post-quantum PRs, Sam held his last review because the authors did not look done updating, noted most changes were carried over from the previous week, and flagged the Remove P256VERIFY PR to keep moving.",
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
    youtube: "",
    issueUrl: "https://github.com/ethereum/pm/issues/2159",
    summary:
      "Meeting #129 covered open calls for input, including approval to allow links to Unicode standards and stricter rules for changing EIP authors. Sam and jochem-brouwer debated the risks of changing author permissions and the importance of protecting EIP numbers. The group reviewed contributing.md changes that clarify EIP number allocation and prevent authors self-allocating numbers. It also addressed Meta EIP-7773 being blocked by unrelated changes (a mascot EIP) and the need for better process alignment between ACD and EIP editors. Updates on the Rust rendering system and EIP numbering automation showed limited progress with no active owner. Pooja announced plans for an EIP Hub at DevCon.",
    prs: [],
    decisions: [
      "Approved allowing links to the Unicode technical standard; Sam to resolve the conflict and force-merge the CFI since further approvals were unlikely.",
      "Proposed rule that office members should not change EIP author lists, to prevent conflicts and EIPs being taken hostage; edge cases around number ownership and compromised accounts were discussed.",
      "contributing.md updated: EIP number allocation clarified, self-allocation by authors prevented, don'ts moved to a separate section, and editor responsibility for number allocation noted (needs two reviewer approvals).",
      "The EIP bot that checks references to non-final EIPs and ERCs was re-enabled on both the EIP and ERC repositories.",
      "Meta EIP-7773 is blocked by unrelated changes (the addition of a mascot EIP); to be raised at ACD for a process fix.",
      "A community waiting period for author/removal objections was discussed, to continue on Discord for more editor feedback.",
      "Rust rendering implementation and EIP numbering automation have limited progress and no active owner since the protocol support team transition.",
    ],
    actionItems: [
      "Pooja: raise the mascot EIP blocking the Meta EIP at the next ACD meeting and discuss the inclusion process.",
      "Pooja: reach out to programming partners for the EIP Hub at DevCon and coordinate with attending editors.",
      "Sam: fix the conflict and force-merge the CFI allowing links to the Unicode technical standard.",
      "jochem-brouwer: open a PR updating agents.md to note that AI/LLMs should not allocate EIP numbers.",
      "jochem-brouwer: review the Rust implementation of the rendering system for the EIP working group.",
    ],
    nextMeeting: "Meeting #130, Sep 16, 2026 at 16:00 UTC",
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
