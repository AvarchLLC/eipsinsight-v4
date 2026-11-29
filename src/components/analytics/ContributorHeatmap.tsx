"use client";

import React, { useMemo } from "react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";

interface HeatmapData {
  date: string;
  count: number;
}

interface ContributorHeatmapProps {
  data: HeatmapData[];
}

/**
 * Solid, opaque emerald intensity for a contribution count, built from the
 * Ledger brand token mixed into the surface so every step stays clearly visible
 * in both light and dark themes (the old faded cyan washes read as blank).
 */
function intensityStyle(count: number): { background: string } {
  if (count === 0) return { background: "var(--surface-2)" };
  if (count <= 2) return { background: "color-mix(in oklch, var(--brand) 32%, var(--surface-2))" };
  if (count <= 5) return { background: "color-mix(in oklch, var(--brand) 55%, var(--surface-2))" };
  if (count <= 10) return { background: "color-mix(in oklch, var(--brand) 78%, var(--surface-2))" };
  return { background: "var(--brand)" };
}

/**
 * Formats a date string (YYYY-MM-DD) into a human-readable format
 */
function formatDate(dateStr: string): string {
  const date = new Date(dateStr + "T00:00:00Z");
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Creates a map of dates to contribution counts for O(1) lookup
 */
function createDateMap(data: HeatmapData[]): Map<string, number> {
  const map = new Map<string, number>();
  data.forEach((item) => {
    map.set(item.date, item.count);
  });
  return map;
}

/**
 * Gets the week number for a given date
 */
function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(d.setDate(diff));
}

/**
 * Groups dates by week for efficient grid rendering
 */
function groupDatesByWeek(
  data: HeatmapData[]
): Array<{ weekStart: Date; days: Array<{ date: string; count: number }> }> {
  if (data.length === 0) return [];

  // Sort data by date
  const sortedData = [...data].sort((a, b) => a.date.localeCompare(b.date));

  // Create date map for O(1) lookup
  const dateMap = createDateMap(sortedData);

  // Get date range
  const startDate = new Date(sortedData[0].date + "T00:00:00Z");
  const endDate = new Date(sortedData[sortedData.length - 1].date + "T00:00:00Z");

  // Get the first Monday on or before the start date
  const firstMonday = getWeekStart(startDate);

  // Generate all weeks and fill in the data
  const weeks: Array<{
    weekStart: Date;
    days: Array<{ date: string; count: number }>;
  }> = [];
  let currentWeek = new Date(firstMonday);

  while (currentWeek <= endDate) {
    const weekDays: Array<{ date: string; count: number }> = [];

    // For each day of the week (Monday-Sunday)
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const day = new Date(currentWeek);
      day.setDate(day.getDate() + dayOffset);

      const dateStr = day.toISOString().split("T")[0];
      const count = dateMap.get(dateStr) ?? 0;

      weekDays.push({ date: dateStr, count });
    }

    weeks.push({ weekStart: new Date(currentWeek), days: weekDays });

    // Move to next week
    currentWeek.setDate(currentWeek.getDate() + 7);
  }

  return weeks;
}

/**
 * ContributorHeatmap Component
 * Displays a GitHub-style calendar heatmap showing daily contribution activity
 */
export function ContributorHeatmap({ data }: ContributorHeatmapProps) {
  // Pre-group weeks to avoid re-grouping on every render
  const weeks = useMemo(() => groupDatesByWeek(data), [data]);

  if (weeks.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-[var(--l-radius)] border border-dashed border-[var(--border)] bg-[var(--surface-2)] py-8">
        <p className="text-sm text-[var(--ink-muted)]">
          No activity data available
        </p>
      </div>
    );
  }

  // Get day labels for reference
  const dayLabels = ["M", "W", "F", "S"];
  const dayLabelIndices = [0, 2, 4, 6]; // Monday, Wednesday, Friday, Sunday

  return (
    <div className="space-y-4">
      {/* Heatmap Grid */}
      <div className="overflow-x-auto pb-4">
        <div className="inline-flex gap-1">
          {/* Day labels column */}
          <div className="flex flex-col gap-1">
            {/* Empty space for header alignment */}
            <div className="h-6" />

            {/* Day labels */}
            {dayLabels.map((label, i) => (
              <div
                key={`label-${i}`}
                className="h-3 w-6 flex items-center justify-center font-mono text-[10px] text-[var(--ink-faint)] font-semibold"
              >
                {dayLabels[dayLabelIndices.indexOf(dayLabelIndices[i])]}
              </div>
            ))}
          </div>

          {/* Weeks */}
          {weeks.map((week, weekIdx) => (
            <div key={`week-${weekIdx}`} className="flex flex-col gap-1">
              {/* Week number / month label - shown on first week column */}
              {weekIdx === 0 || 
              (weekIdx > 0 &&
                weeks[weekIdx].weekStart.getMonth() !==
                  weeks[weekIdx - 1].weekStart.getMonth()) ? (
                <div className="h-6 flex items-center px-1">
                  <span className="font-mono text-[10px] text-[var(--ink-faint)] font-medium whitespace-nowrap">
                    {week.weekStart.toLocaleDateString("en-US", {
                      month: "short",
                    })}
                  </span>
                </div>
              ) : (
                <div className="h-6" />
              )}

              {/* Days in week */}
              {[0, 1, 2, 3, 4, 5, 6].map((dayIdx) => {
                const dayData = week.days[dayIdx];
                if (!dayData) return null;

                const formattedDate = formatDate(dayData.date);

                return (
                  <Tooltip key={`${week.weekStart.toISOString()}-${dayIdx}`}>
                    <TooltipTrigger asChild>
                      <button
                        className="h-3 w-3 rounded-[2px] border border-[var(--border)] transition-opacity hover:opacity-80"
                        style={intensityStyle(dayData.count)}
                        aria-label={`${formattedDate}: ${dayData.count} contributions`}
                      />
                    </TooltipTrigger>
                    <TooltipContent className="text-xs">
                      <div className="whitespace-nowrap">
                        {formattedDate}:{" "}
                        <span className="font-semibold">
                          {dayData.count}{" "}
                          {dayData.count === 1 ? "contribution" : "contributions"}
                        </span>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-col gap-2">
        <p className="eyebrow">Contribution activity</p>
        <div className="flex items-center gap-3">
          <span className="text-xs text-[var(--ink-faint)]">Less</span>
          <div className="flex gap-1">
            {[0, 2, 5, 10, 20].map((n) => (
              <div
                key={n}
                className="h-3 w-3 rounded-[2px] border border-[var(--border)]"
                style={intensityStyle(n)}
              />
            ))}
          </div>
          <span className="text-xs text-[var(--ink-faint)]">More</span>
        </div>
      </div>
    </div>
  );
}
