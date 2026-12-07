import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getFeaturedSessionUser } from "@/lib/featured-auth";
import { createFeaturedSchema, serializeFeaturedEntry, slugifyTitle } from "@/lib/featured";

export const dynamic = "force-dynamic";

async function generateUniqueSlug(title: string): Promise<string> {
  const base = slugifyTitle(title);
  let candidate = base;
  let suffix = 2;

  while (true) {
    const existing = await prisma.featuredEntry.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
    candidate = `${base}-${suffix++}`;
  }
}

export async function GET(request: Request) {
  const actor = await getFeaturedSessionUser(request.headers);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const entries = await prisma.featuredEntry.findMany({
      orderBy: [
        { isFeatured: "desc" },
        { displayOrder: "asc" },
        { publishedAt: "desc" },
        { createdAt: "desc" },
      ],
    });

    return NextResponse.json({
      entries: entries.map(serializeFeaturedEntry),
      permissions: {
        role: actor.role,
        canWrite: actor.canWrite,
        canManageUsers: actor.canManageUsers,
      },
    });
  } catch (error) {
    console.error("GET /api/admin/featured error:", error);
    return NextResponse.json({ error: "Failed to load featured entries" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const actor = await getFeaturedSessionUser(request.headers);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!actor.canWrite) {
    return NextResponse.json({ error: "Forbidden: editor or admin role required" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createFeaturedSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        { error: firstIssue?.message || "Invalid request payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const slug = await generateUniqueSlug(input.title);
    const publishedAt =
      input.publishedAt ?? (input.status === "published" ? new Date() : null);

    const created = await prisma.featuredEntry.create({
      data: {
        title: input.title,
        slug,
        platformName: input.platformName,
        description: input.description,
        externalUrl: input.externalUrl,
        category: input.category,
        imageUrl: input.imageUrl ?? null,
        author: input.author ?? null,
        publishedAt,
        status: input.status,
        isFeatured: input.isFeatured,
        displayOrder: input.displayOrder,
        createdBy: actor.id,
        updatedBy: actor.id,
      },
    });

    return NextResponse.json({ entry: serializeFeaturedEntry(created) }, { status: 201 });
  } catch (error) {
    console.error("POST /api/admin/featured error:", error);
    return NextResponse.json({ error: "Failed to create featured entry" }, { status: 500 });
  }
}
