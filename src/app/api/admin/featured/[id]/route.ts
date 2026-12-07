import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getFeaturedSessionUser } from "@/lib/featured-auth";
import { serializeFeaturedEntry, updateFeaturedSchema } from "@/lib/featured";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getFeaturedSessionUser(request.headers);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const entry = await prisma.featuredEntry.findUnique({ where: { id } });
  if (!entry) {
    return NextResponse.json({ error: "Featured entry not found" }, { status: 404 });
  }

  return NextResponse.json({ entry: serializeFeaturedEntry(entry) });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getFeaturedSessionUser(request.headers);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!actor.canWrite) {
    return NextResponse.json({ error: "Forbidden: editor or admin role required" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.featuredEntry.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Featured entry not found" }, { status: 404 });
  }

  try {
    const body = await request.json();
    const parsed = updateFeaturedSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        { error: firstIssue?.message || "Invalid request payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const nextStatus = input.status ?? existing.status;
    let nextPublishedAt = input.publishedAt !== undefined ? input.publishedAt : existing.publishedAt;
    if (nextStatus === "published" && !nextPublishedAt) {
      nextPublishedAt = new Date();
    }

    const updated = await prisma.featuredEntry.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.platformName !== undefined ? { platformName: input.platformName } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.externalUrl !== undefined ? { externalUrl: input.externalUrl } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.author !== undefined ? { author: input.author } : {}),
        ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
        ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        publishedAt: nextPublishedAt,
        updatedBy: actor.id,
      },
    });

    return NextResponse.json({ entry: serializeFeaturedEntry(updated) });
  } catch (error) {
    console.error("PATCH /api/admin/featured/[id] error:", error);
    return NextResponse.json({ error: "Failed to update featured entry" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getFeaturedSessionUser(request.headers);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!actor.canWrite) {
    return NextResponse.json({ error: "Forbidden: editor or admin role required" }, { status: 403 });
  }

  const { id } = await context.params;
  try {
    await prisma.featuredEntry.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/featured/[id] error:", error);
    return NextResponse.json({ error: "Featured entry not found" }, { status: 404 });
  }
}
