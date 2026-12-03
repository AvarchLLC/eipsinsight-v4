import { Suspense } from "react";
import { MonthlyDrilldown } from "@/components/insights/MonthlyDrilldown";
import { InlineBrandLoader } from "@/components/inline-brand-loader";

export default function CustomTimelineInsightsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <InlineBrandLoader size="md" label="Loading timeline insights..." />
        </div>
      }
    >
      <MonthlyDrilldown initialDateMode="range" basePath="/insights/custom" />
    </Suspense>
  );
}
