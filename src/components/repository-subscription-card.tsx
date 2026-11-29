"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCircle2, Loader2, Rows3 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSession } from "@/hooks/useSession";
import { client } from "@/lib/orpc";

type RepositorySubscriptionCardProps = {
  repo: "eip" | "erc" | "rip";
};

const FILTER_OPTIONS = [
  {
    id: "status",
    label: "Status only",
    description: "Email me when proposals in this repo change stage.",
  },
  {
    id: "all",
    label: "Everything",
    description: "Status changes plus content updates across the repo.",
  },
] as const;

type FilterId = (typeof FILTER_OPTIONS)[number]["id"];

function getRepoLabel(repo: "eip" | "erc" | "rip") {
  return repo === "eip" ? "All EIPs" : repo === "erc" ? "All ERCs" : "All RIPs";
}

function getLoginReturnTo(repo: "eip" | "erc" | "rip") {
  return repo === "eip" ? "/standards" : repo === "erc" ? "/standards" : "/standards";
}

export function RepositorySubscriptionCard({ repo }: RepositorySubscriptionCardProps) {
  const router = useRouter();
  const { data: session, loading: sessionLoading } = useSession();
  const [selectedFilter, setSelectedFilter] = useState<FilterId>("status");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isLoadingSubscription, setIsLoadingSubscription] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    if (sessionLoading) return;

    if (!session?.user) {
      setIsSubscribed(false);
      setSelectedFilter("status");
      return;
    }

    let cancelled = false;
    setIsLoadingSubscription(true);

    client.subscriptions
      .getRepositorySubscription({ repo })
      .then((result) => {
        if (cancelled) return;
        setIsSubscribed(result.subscribed);
        setSelectedFilter((result.subscription?.filter as FilterId | undefined) ?? "status");
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to load repository subscription:", error);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSubscription(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repo, session?.user, sessionLoading]);

  const handleToggle = async () => {
    if (!session?.user) {
      toast.message(`Sign in to follow ${getRepoLabel(repo)}`, {
        description: "We will bring you back after login.",
      });
      router.push(`/login?returnTo=${encodeURIComponent(getLoginReturnTo(repo))}`);
      return;
    }

    setIsUpdating(true);
    try {
      if (!isSubscribed) {
        await client.subscriptions.subscribeToRepository({ repo, filter: selectedFilter });
        setIsSubscribed(true);
        toast.success(`Following ${getRepoLabel(repo)}`);
      } else {
        await client.subscriptions.unsubscribeFromRepository({ repo });
        setIsSubscribed(false);
        toast.success(`Unfollowed ${getRepoLabel(repo)}`);
      }
    } catch (error) {
      console.error("Failed to toggle repository subscription:", error);
      toast.error("Could not update repository subscription");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleFilterChange = async (filter: FilterId) => {
    setSelectedFilter(filter);
    if (!isSubscribed) return;

    setIsUpdating(true);
    try {
      await client.subscriptions.updateRepositorySubscriptionFilter({ repo, filter });
      toast.success("Repo alert type updated");
    } catch (error) {
      console.error("Failed to update repository subscription filter:", error);
      toast.error("Could not update repo alert type");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="card p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 flex items-start gap-3">
          <div
            className={cn(
              "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--l-radius)] border",
              isSubscribed
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)]"
            )}
          >
            <Rows3 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--ink)]">{getRepoLabel(repo)}</h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
              Follow the whole repo instead of one proposal.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggle}
          disabled={sessionLoading || isLoadingSubscription || isUpdating}
          className={cn(
            "btn shrink-0 cursor-pointer gap-1.5 px-3.5 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60",
            isSubscribed
              ? "border border-emerald-500/35 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/15"
              : "btn-outline"
          )}
        >
          {sessionLoading || isLoadingSubscription || isUpdating ? (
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
              <span>Follow repo</span>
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
              onClick={() => void handleFilterChange(option.id)}
              disabled={isUpdating}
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
      </p>
    </div>
  );
}
