import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarClock, FileText, Gavel, Info, ListChecks } from "lucide-react";
import { StatusBadge } from "@/components/office-hour-recap";
import { EipLinkedText } from "@/components/upgrade/key-decisions";
import {
  CallPlayer,
  CallVideoFallback,
} from "@/components/upgrade/call-player";
import { CallTranscript } from "@/components/upgrade/call-transcript";
import { TwitterEmbed } from "@/components/twitter-embed";
import { OfficeHourRecap } from "@/components/office-hour-recap";
import type { OhRecap } from "@/data/office-hour-recaps";
import type { TranscriptCue } from "@/lib/call-artifacts";
import cues111 from "@/data/office-hour-111-transcript.json";
import cues120 from "@/data/office-hour-120-transcript.json";
import cues121 from "@/data/office-hour-121-transcript.json";
import cues122 from "@/data/office-hour-122-transcript.json";
import cuesEthproofs009 from "@/data/ethproofs-009-transcript.json";
import cuesEthproofs010 from "@/data/ethproofs-010-transcript.json";
import cuesEipip123 from "@/data/eipip-123-transcript.json";
import cuesEipip124 from "@/data/eipip-124-transcript.json";
import cuesEipip125 from "@/data/eipip-125-transcript.json";
import cuesEipip126 from "@/data/eipip-126-transcript.json";
import cuesEipip127 from "@/data/eipip-127-transcript.json";
import cuesEipip128 from "@/data/eipip-128-transcript.json";
import cuesEipip129 from "@/data/eipip-129-transcript.json";
import cuesEipip130 from "@/data/eipip-130-transcript.json";
import cuesEipip132 from "@/data/eipip-132-transcript.json";
import { CallTldr } from "@/components/upgrade/call-tldr";
import { KeyDecisionsList } from "@/components/upgrade/key-decisions";
import { getCallResearchLinks } from "@/lib/call-research-links";

// Static transcripts per office-hour call, keyed "<series>-<meeting>".
// Add EIPIP / future office-hour transcripts here until the artifact pipeline covers them.
const TRANSCRIPTS: Record<string, TranscriptCue[]> = {
  "eipoh-111": cues111 as TranscriptCue[],
  "eipoh-120": cues120 as TranscriptCue[],
  "eipoh-121": cues121 as TranscriptCue[],
  "eipoh-122": cues122 as TranscriptCue[],
  "ethproofs-9": cuesEthproofs009 as TranscriptCue[],
  "ethproofs-10": cuesEthproofs010 as TranscriptCue[],
  "eipip-123": cuesEipip123 as TranscriptCue[],
  "eipip-124": cuesEipip124 as TranscriptCue[],
  "eipip-125": cuesEipip125 as TranscriptCue[],
  "eipip-126": cuesEipip126 as TranscriptCue[],
  "eipip-127": cuesEipip127 as TranscriptCue[],
  "eipip-128": cuesEipip128 as TranscriptCue[],
  "eipip-129": cuesEipip129 as TranscriptCue[],
  "eipip-130": cuesEipip130 as TranscriptCue[],
  "eipip-132": cuesEipip132 as TranscriptCue[],
};

function prHref(repo: string, pr: number) {
  const gh = repo === "eips" ? "ethereum/EIPs" : repo === "rips" ? "ethereum/RIPs" : "ethereum/ERCs";
  return `https://github.com/${gh}/pull/${pr}`;
}

function getYoutubeId(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?/\s]{11})/i,
  );
  return m ? m[1] : null;
}

/** Detail view for a static office-hour / EIPIP call, rendered at /calls/<series>/<number>. */
export function OfficeHourCallView({ recap }: { recap: OhRecap }) {
  const youtubeId = getYoutubeId(recap.youtube);
  const cues = TRANSCRIPTS[`${recap.series}-${recap.meeting}`] ?? [];
  const researchLinks = getCallResearchLinks(
    [
      recap.title,
      recap.tldr ?? "",
      ...(recap.summary ?? []),
      ...(recap.keyDecisions ?? []).map((d) => d.text),
    ].join(" "),
  );
  const backHref =
    recap.series === "eipip"
      ? "/eipip/calls"
      : recap.series === "ethproofs"
        ? "/calls"
        : "/officehours/calls";

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 pb-12 pt-8 sm:px-6">
      {/* Back */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="group inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
          Back to {recap.series === "eipip" ? "Meetings" : "Calls"}
        </Link>
      </div>

      <header className="border-b border-border/40 pb-5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-[10px] font-semibold bg-primary/10 text-primary border-primary/20 uppercase">
            {recap.series}
          </span>
          <span className="font-mono text-xs text-muted-foreground">{String(recap.meeting).padStart(3, '0')}</span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="persona-title text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {recap.title}
          </h1>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4" /> {recap.displayDate}
          </span>
          {recap.keyDecisions && recap.keyDecisions.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <Gavel className="h-4 w-4" /> {recap.keyDecisions.length} decision{recap.keyDecisions.length === 1 ? '' : 's'}
            </span>
          )}
          {cues.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <FileText className="h-4 w-4" /> {cues.length} transcript lines
            </span>
          )}
        </div>
        {researchLinks.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono text-[10px] uppercase tracking-wider">Related research:</span>
            {researchLinks.map((rl) => (
              <Link
                key={rl.href}
                href={rl.href}
                className="inline-flex items-center rounded-md border border-border bg-card/70 px-2 py-0.5 font-medium text-primary hover:underline"
              >
                {rl.label}
              </Link>
            ))}
          </div>
        )}
      </header>

      {recap.xStatusUrl ? (
        <div className="space-y-4">
          <TwitterEmbed statusUrl={recap.xStatusUrl} />
          {recap.videoNote && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/5 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{recap.videoNote}</p>
            </div>
          )}
          {cues.length > 0 && <CallTranscript cues={cues} videoUrl={null} />}
        </div>
      ) : youtubeId ? (
        <CallPlayer youtubeId={youtubeId} cues={cues} />
      ) : recap.youtube ? (
        <CallVideoFallback videoUrl={recap.youtube} />
      ) : null}

      {recap.tldr ? (
        <>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div className="space-y-8 lg:col-span-2">
              <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground">
                  <FileText className="h-4 w-4 text-muted-foreground" />
                  Call summary
                </h2>
                <CallTldr tldr={recap.tldr} />
              </section>
            </div>

            <div className="space-y-6 lg:col-span-1">
              <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground">
                  <Gavel className="h-4 w-4 text-muted-foreground" />
                  Key decisions
                </h2>
                {recap.keyDecisions && recap.keyDecisions.length > 0 ? (
                  <KeyDecisionsList
                    decisions={recap.keyDecisions}
                    seekable={Boolean(youtubeId) && !recap.xStatusUrl}
                  />
                ) : (
                  <div className="rounded-xl border border-border bg-card/60 px-4 py-6 text-center text-sm text-muted-foreground">
                    No key decisions recorded for this call.
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Detailed notes: the narrative write-up + full PR list, tucked away. */}
          {(recap.summary || recap.prs.length > 0 || recap.actionItems.length > 0) && (
            <details className="group overflow-hidden rounded-xl border border-border bg-card/60">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                <FileText className="h-4 w-4 text-muted-foreground" />
                Detailed notes
                <span className="ml-auto text-xs font-normal text-muted-foreground">
                  {recap.prs.length} PRs · {recap.actionItems.length} action items
                </span>
              </summary>
              <div className="space-y-5 border-t border-border/60 px-4 py-4">
                {recap.summary && (
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    <EipLinkedText text={recap.summary} />
                  </p>
                )}

                {recap.prs.length > 0 && (
                  <div>
                    <div className="mb-2 font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
                      Pull requests reviewed ({recap.prs.length})
                    </div>
                    <ul className="space-y-2">
                      {recap.prs.map((p) => (
                        <li key={`${p.repo}-${p.pr}`} className="rounded-lg border border-border/70 bg-background/40 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <Link
                              href={prHref(p.repo, p.pr)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-w-0 text-sm font-medium text-foreground hover:text-primary"
                            >
                              <span className="font-mono text-muted-foreground">{p.repo.toUpperCase()} #{p.pr}</span> · {p.title}
                            </Link>
                            <StatusBadge status={p.status} />
                          </div>
                          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                            <EipLinkedText text={p.note} />
                          </p>
                          <p className="mt-1 text-[11px] text-muted-foreground/80">
                            by{" "}
                            <Link
                              href={`/user/${encodeURIComponent(p.author)}`}
                              className="text-primary hover:underline"
                            >
                              {p.author}
                            </Link>
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {recap.actionItems.length > 0 && (
                  <div>
                    <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
                      <ListChecks className="h-3.5 w-3.5" /> Action items
                    </div>
                    <ul className="space-y-1.5 text-[13px] text-muted-foreground">
                      {recap.actionItems.map((a, i) => (
                        <li key={i} className="flex gap-1.5">
                          <ArrowRight className="mt-0.5 h-3 w-3 shrink-0" />
                          <span><EipLinkedText text={a} /></span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="border-t border-border pt-3 text-[12px] text-muted-foreground">
                  Next: {recap.nextMeeting}
                </div>
              </div>
            </details>
          )}
        </>
      ) : (
        <OfficeHourRecap recap={recap} defaultOpen />
      )}
    </div>
  );
}
