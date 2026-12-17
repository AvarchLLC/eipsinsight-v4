import Link from "next/link";
import { ArrowUpRight, CalendarClock, CheckSquare, FileText, Video } from "lucide-react";
import "@/lib/orpc.server";
import { EditorAttendanceMatrix } from "@/components/editor-attendance-matrix";
import { OFFICE_HOUR_RECAPS } from "@/data/office-hour-recaps";
import { getCachedRecentCalls } from "@/lib/upgrade-data.server";

export const revalidate = 300;

function prettyDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function decisionCount(tldr: unknown): number {
  const d = (tldr as { decisions?: unknown[] } | null)?.decisions;
  return Array.isArray(d) ? d.length : 0;
}

export default async function EipipOverviewPage() {
  // Recent EIPIP meetings with their decision counts — same source as the Meetings tab.
  const dbCalls = (await getCachedRecentCalls(300))
    .filter((c) => c.series === "eipip")
    .map((c) => ({
      meeting: String(c.call_number ?? c.call_id),
      date: c.occurred_on,
      decisions: decisionCount(c.tldr),
      hasTranscript: Boolean(c.has_transcript),
      hasVideo: Boolean(c.video_url),
    }));
  const dbMeetings = new Set(dbCalls.map((c) => c.meeting));
  const staticCalls = OFFICE_HOUR_RECAPS.filter(
    (r) => r.series === "eipip" && !dbMeetings.has(String(r.meeting)),
  ).map((r) => ({
    meeting: String(r.meeting),
    date: r.dateISO,
    decisions: r.keyDecisions?.length ?? r.decisions.length,
    hasTranscript: false,
    hasVideo: Boolean(r.youtube),
  }));
  const calls = [...dbCalls, ...staticCalls].sort((a, b) => (a.date < b.date ? 1 : -1));
  const recent = calls.slice(0, 4);
  const totalDecisions = calls.reduce((s, c) => s + c.decisions, 0);

  return (
    <div className="space-y-6">
      {/* Who showed up: the heart of a working-group hub */}
      <EditorAttendanceMatrix lockedSeries="eipip" />

      {/* Recent meetings and the decisions that came out of them */}
      <section className="rounded-xl border border-border bg-card/60 p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckSquare className="h-4 w-4 text-primary" />
            <h2 className="dec-title text-base font-semibold tracking-tight text-foreground sm:text-lg">
              Recent meetings & decisions
            </h2>
          </div>
          <span className="text-[11px] text-muted-foreground">
            {calls.length} meetings · {totalDecisions} decisions tracked
          </span>
        </div>

        {recent.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No meeting notes have been published yet.</p>
        ) : (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {recent.map((c) => (
              <li key={c.meeting}>
                <Link
                  href={`/calls/eipip/${c.meeting}`}
                  className="flex h-full items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-4 py-3 transition-colors hover:border-primary/40"
                >
                  <span className="min-w-0">
                    <span className="text-sm font-medium text-foreground">EIPIP Meeting #{c.meeting}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="h-3.5 w-3.5" /> {prettyDate(c.date)}
                      </span>
                      {c.decisions > 0 && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <CheckSquare className="h-3.5 w-3.5" /> {c.decisions} decisions
                        </span>
                      )}
                      {c.hasVideo && (
                        <span className="inline-flex items-center gap-1">
                          <Video className="h-3.5 w-3.5" /> recording
                        </span>
                      )}
                      {c.hasTranscript && (
                        <span className="inline-flex items-center gap-1">
                          <FileText className="h-3.5 w-3.5" /> transcript
                        </span>
                      )}
                    </span>
                  </span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3">
          <Link
            href="/eipip/calls"
            className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
          >
            All meeting notes, recaps & transcripts <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {/* Plain-English explainer — kept at the bottom since it's reference info */}
      <section className="rounded-xl border border-border bg-card/60 p-5 sm:p-6">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">What it is</p>
        <h2 className="mt-1 dec-title text-lg font-semibold tracking-tight text-foreground sm:text-xl">
          The working group that improves how EIPs are made.
        </h2>
        <div className="mt-3 grid gap-4 text-sm leading-relaxed text-muted-foreground sm:grid-cols-2">
          <p>
            EIPIP (the EIP Improvement Process working group) is the recurring call where EIP editors and contributors
            work on the process itself: editor policies, the EIP template and numbering, tooling, and disputes. It is
            separate from the EIP Editing Office Hours, which triage individual proposals.
          </p>
          <p>
            The group has met monthly since 2020. This hub tracks who attended each meeting and the decisions that came
            out of them. Pick a meeting above for its recording, summary and full transcript, or browse them all on the{" "}
            <Link href="/eipip/calls" className="text-primary hover:underline">
              Meetings
            </Link>{" "}
            tab.
          </p>
        </div>
        <div className="mt-3">
          <Link
            href="/officehours"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            EIP Editing Office Hours <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}
