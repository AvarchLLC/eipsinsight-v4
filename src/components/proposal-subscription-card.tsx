"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellRing, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSession } from "@/hooks/useSession";
import { client } from "@/lib/orpc";

type ProposalSubscriptionCardProps = {
  repo: "eip" | "erc" | "rip";
  number: number;
  currentStatus: string;
};

const FILTER_OPTIONS = [
  {
    id: "all",
    label: "Everything",
    description: "Status changes and file content updates.",
    enabled: true,
  },
  {
    id: "status",
    label: "Status",
    description: "Only stage changes like Draft, Review, Last Call, and Final.",
    enabled: true,
  },
  {
    id: "content",
    label: "Content",
    description: "Proposal file edit alerts.",
    enabled: true,
  },
] as const;

type FilterId = (typeof FILTER_OPTIONS)[number]["id"];

export function ProposalSubscriptionCard({
  repo,
  number,
  currentStatus,
}: ProposalSubscriptionCardProps) {
  const router = useRouter();
  const { data: session, loading: sessionLoading } = useSession();
  const [selectedFilter, setSelectedFilter] = useState<FilterId>("all");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [isLoadingSubscription, setIsLoadingSubscription] = useState(false);
  const [isUpdatingFilter, setIsUpdatingFilter] = useState(false);

  useEffect(() => {
    if (sessionLoading) return;

    if (!session?.user) {
      setIsSubscribed(false);
      setSelectedFilter("all");
      return;
    }

    let cancelled = false;
    setIsLoadingSubscription(true);

    client.subscriptions
      .getProposalSubscription({ repo, number })
      .then((result) => {
        if (cancelled) return;

        setIsSubscribed(result.subscribed);
        setSelectedFilter((result.subscription?.filter as FilterId | undefined) ?? "all");
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to load proposal subscription:", error);
        toast.error("Failed to load subscription state");
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingSubscription(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [repo, number, session?.user, sessionLoading]);

  const handleToggle = async () => {
    if (!session?.user) {
      toast.message("Sign in to follow this proposal", {
        description: "We will take you to the login page and return you here after auth.",
      });
      router.push(`/login?returnTo=${encodeURIComponent(`/${repo}s/${number}`)}`);
      return;
    }

    setIsToggling(true);

    try {
      if (!isSubscribed) {
        const result = await client.subscriptions.subscribeToProposal({
          repo,
          number,
          filter: selectedFilter,
        });

        setIsSubscribed(true);
        setSelectedFilter(result.subscription.filter as FilterId);
        toast.success(`Following ${repo.toUpperCase()}-${number}`, {
          description: `You will receive ${selectedFilter} notifications for this proposal.`,
        });
      } else {
        await client.subscriptions.unsubscribeFromProposal({
          repo,
          number,
        });

        setIsSubscribed(false);
        toast.success(`Unfollowed ${repo.toUpperCase()}-${number}`, {
          description: "This proposal will no longer send update notifications.",
        });
      }
    } catch (error) {
      console.error("Failed to toggle proposal subscription:", error);
      toast.error("Could not update subscription");
    } finally {
      setIsToggling(false);
    }
  };

  const handleSelectFilter = async (nextFilter: FilterId) => {
    setSelectedFilter(nextFilter);

    if (!isSubscribed) {
      return;
    }

    setIsUpdatingFilter(true);

    try {
      const result = await client.subscriptions.updateProposalSubscriptionFilter({
        repo,
        number,
        filter: nextFilter,
      });

      setSelectedFilter(result.subscription.filter as FilterId);
      toast.success("Notification filter updated", {
        description: `This subscription now tracks ${nextFilter} changes.`,
      });
    } catch (error) {
      console.error("Failed to update subscription filter:", error);
      toast.error("Could not update notification filter");
    } finally {
      setIsUpdatingFilter(false);
    }
  };

  return (
    <div className="card p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--l-radius)] border",
                isSubscribed
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                  : "border-[var(--brand)]/30 bg-[var(--brand)]/10 text-[var(--brand-strong)]"
              )}
            >
              {isSubscribed ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  Email updates for {repo.toUpperCase()}-{number}
                </h3>
                <span className="chip font-mono text-[11px]">{currentStatus}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
                Choose how much you want to hear about this proposal.
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggle}
          disabled={sessionLoading || isLoadingSubscription || isToggling}
          className={cn(
            "btn shrink-0 cursor-pointer gap-1.5 px-3.5 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60",
            isSubscribed
              ? "border border-emerald-500/35 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/15"
              : "btn-primary"
          )}
        >
          {sessionLoading || isLoadingSubscription || isToggling ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Working...</span>
            </>
          ) : isSubscribed ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Following</span>
            </>
          ) : (
            <>
              <Bell className="h-3.5 w-3.5" />
              <span>Get updates</span>
            </>
          )}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {FILTER_OPTIONS.map((option) => {
          const selected = selectedFilter === option.id;

          return (
            <button
              key={option.id}
              type="button"
              onClick={() => void handleSelectFilter(option.id)}
              disabled={isUpdatingFilter || !option.enabled}
              data-active={selected ? "true" : undefined}
              className="chip cursor-pointer gap-1.5 px-3 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{option.label}</span>
              {selected && <CheckCircle2 className="h-3.5 w-3.5 text-[var(--brand-strong)]" />}
            </button>
          );
        })}
      </div>

      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-muted)]">
        {FILTER_OPTIONS.find((option) => option.id === selectedFilter)?.description}
        {" "}If you only want stage changes, pick <span className="font-medium text-[var(--ink)]">Status</span>.
      </p>
    </div>
  );
}
