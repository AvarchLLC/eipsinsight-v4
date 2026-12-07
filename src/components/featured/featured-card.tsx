"use client";

import React from "react";
import { ArrowUpRight, Globe, Pencil, Sparkles } from "lucide-react";
import type { FeaturedEntryDTO } from "@/lib/featured";
import { cn } from "@/lib/utils";

export function FeaturedCard({
  entry,
  canEdit = false,
  onEdit,
  preview = false,
}: {
  entry: FeaturedEntryDTO;
  canEdit?: boolean;
  onEdit?: (entry: FeaturedEntryDTO) => void;
  preview?: boolean;
}) {
  const isDraft = entry.status !== "published";

  const cardBody = (
    <>
      {/* Clean Logo / Platform Stage */}
      <div className="relative flex h-28 w-full items-center justify-center overflow-hidden bg-[var(--surface)] px-6 py-4">
        {entry.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={entry.imageUrl}
            alt={entry.platformName}
            loading="lazy"
            className="max-h-16 w-auto max-w-full object-contain transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex items-center gap-2.5 text-center">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] font-serif text-base font-bold text-[var(--brand-strong)]">
              {entry.platformName.charAt(0).toUpperCase() || <Globe className="h-4 w-4" />}
            </div>
            <span className="font-serif text-base font-bold tracking-tight text-[var(--ink)]">
              {entry.platformName}
            </span>
          </div>
        )}

        {/* Subtle status / featured pills */}
        {(entry.isFeatured || isDraft) && (
          <div className="absolute left-2.5 top-2.5 flex items-center gap-1">
            {entry.isFeatured && (
              <span
                title="Featured"
                className="inline-flex items-center gap-1 rounded-full border border-[var(--brand)]/40 bg-[var(--surface)]/95 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[var(--brand-strong)]"
              >
                <Sparkles className="h-2.5 w-2.5" />
                Featured
              </span>
            )}
            {isDraft && (
              <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Draft
              </span>
            )}
          </div>
        )}

        {/* Inline Admin Edit button */}
        {canEdit && onEdit && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onEdit(entry);
            }}
            aria-label={`Edit ${entry.title}`}
            className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--ink)] shadow-xs transition-colors hover:border-[var(--ink)] cursor-pointer"
          >
            <Pencil className="h-2.5 w-2.5" />
            <span>Edit</span>
          </button>
        )}
      </div>

      {/* Compact 1-line / 2-line caption */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-2)]/40 px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
            {entry.platformName}
          </p>
          <p className="truncate text-xs font-medium text-[var(--ink)] transition-colors group-hover:text-[var(--brand-strong)]">
            {entry.title}
          </p>
        </div>
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[var(--ink)]" />
      </div>
    </>
  );

  const cardClasses = cn(
    "group flex flex-col overflow-hidden rounded-[var(--l-radius)] border bg-[var(--surface)] transition-all duration-200",
    entry.isFeatured
      ? "border-[var(--brand)]/50 hover:border-[var(--ink)]"
      : "border-[var(--border)] hover:border-[var(--ink)]",
    isDraft && "opacity-85"
  );

  if (preview) {
    return (
      <article title={entry.description} className={cardClasses}>
        {cardBody}
      </article>
    );
  }

  return (
    <a
      href={entry.externalUrl}
      target="_blank"
      rel="noopener noreferrer"
      title={entry.description}
      className={cardClasses}
    >
      {cardBody}
    </a>
  );
}
