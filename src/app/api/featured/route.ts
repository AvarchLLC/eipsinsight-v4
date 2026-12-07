import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { FEATURED_CATEGORIES, serializeFeaturedEntry } from "@/lib/featured";
import type { Prisma } from "@/generated/prisma/client";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category")?.trim();
    const q = searchParams.get("q")?.trim();

    const where: Prisma.FeaturedEntryWhereInput = {
      status: "published",
    };

    if (category && FEATURED_CATEGORIES.includes(category as (typeof FEATURED_CATEGORIES)[number])) {
      where.category = category;
    }

    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { platformName: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { author: { contains: q, mode: "insensitive" } },
      ];
    }

    const entries = await prisma.featuredEntry.findMany({
      where,
      orderBy: [
        { isFeatured: "desc" },
        { displayOrder: "asc" },
        { publishedAt: "desc" },
        { createdAt: "desc" },
      ],
    });

    return NextResponse.json({
      entries: entries.map(serializeFeaturedEntry),
    });
  } catch (error) {
    console.error("GET /api/featured error:", error);
    return NextResponse.json({ error: "Failed to load featured entries" }, { status: 500 });
  }
}
