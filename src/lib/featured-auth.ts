import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type FeaturedRole = "admin" | "editor" | "reviewer";

export interface FeaturedSessionUser {
  id: string;
  email: string;
  name: string;
  role: FeaturedRole;
  canWrite: boolean;
  canManageUsers: boolean;
}

function normalizeRole(role: string | null | undefined): FeaturedRole | null {
  if (role === "admin" || role === "editor" || role === "reviewer") {
    return role;
  }
  return null;
}

/**
 * Server-side session + role check for Featured management.
 * Returns null if unauthenticated or if the user lacks admin/editor/reviewer role.
 */
export async function getFeaturedSessionUser(headers: Headers): Promise<FeaturedSessionUser | null> {
  try {
    const session = await auth.api.getSession({ headers });
    if (!session?.user) return null;

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, email: true, name: true, role: true },
    });

    const role = normalizeRole(user?.role);
    if (!user || !role) return null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role,
      canWrite: role === "admin" || role === "editor",
      canManageUsers: role === "admin",
    };
  } catch {
    return null;
  }
}
