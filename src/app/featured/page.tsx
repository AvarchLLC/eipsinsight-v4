import React from "react";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { buildMetadata } from "@/lib/seo";
import { serializeFeaturedEntry } from "@/lib/featured";
import { getFeaturedSessionUser } from "@/lib/featured-auth";
import { FeaturedClient } from "@/components/featured/featured-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "Featured — EIPsInsight in the Ecosystem",
  description:
    "External publications, interviews, podcasts, conference talks, and community collaborations featuring EIPsInsight across the Ethereum ecosystem.",
  path: "/featured",
});

export default async function FeaturedPage() {
  const hdrs = await headers();
  const ck = await cookies();
  const headerObj = new Headers(hdrs);
  headerObj.set("cookie", ck.toString());

  const [entries, sessionUser] = await Promise.all([
    prisma.featuredEntry.findMany({
      where: { status: "published" },
      orderBy: [
        { isFeatured: "desc" },
        { displayOrder: "asc" },
        { publishedAt: "desc" },
        { createdAt: "desc" },
      ],
    }),
    getFeaturedSessionUser(headerObj),
  ]);

  return (
    <FeaturedClient
      initialEntries={entries.map(serializeFeaturedEntry)}
      adminCapabilities={{
        role: sessionUser?.role ?? null,
        canWrite: Boolean(sessionUser?.canWrite),
      }}
    />
  );
}
