import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const web3ProfileSchema = z.object({
  githubUsername: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9-]{1,39}$/, 'GitHub username must be 1-39 alphanumeric/hyphen characters')
    .optional()
    .or(z.literal('')),
  bio: z.string().trim().max(280).optional().or(z.literal('')),
  location: z.string().trim().max(80).optional().or(z.literal('')),
  organization: z.string().trim().max(80).optional().or(z.literal('')),
  website: z
    .string()
    .trim()
    .max(200)
    .refine((v) => !v || /^https?:\/\//i.test(v), 'Website must start with http:// or https://')
    .optional()
    .or(z.literal('')),
  twitter: z.string().trim().max(50).optional().or(z.literal('')),
  publicEmail: z
    .string()
    .trim()
    .email('Enter a valid email address')
    .optional()
    .or(z.literal('')),
});

export async function GET() {
  const session = await auth.api.getSession({
    headers: Object.fromEntries((await headers()).entries()),
  });
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      githubUsername: true,
      bio: true,
      location: true,
      organization: true,
      website: true,
      twitter: true,
      publicEmail: true,
    },
  });

  return NextResponse.json({ profile: user });
}

export async function PATCH(req: Request) {
  const session = await auth.api.getSession({
    headers: Object.fromEntries((await headers()).entries()),
  });
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = web3ProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid profile input' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const cleanGithub = d.githubUsername ? d.githubUsername.replace(/^@/, '') : null;
  const cleanTwitter = d.twitter ? d.twitter.replace(/^@/, '') : null;

  if (cleanGithub) {
    const existing = await prisma.user.findFirst({
      where: {
        githubUsername: { equals: cleanGithub, mode: 'insensitive' },
        NOT: { id: session.user.id },
      },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: `GitHub username "@${cleanGithub}" is already claimed by another account.` },
        { status: 409 },
      );
    }
  }

  const updated = await prisma.user.update({
    where: { id: session.user.id },
    data: {
      githubUsername: cleanGithub,
      bio: d.bio || null,
      location: d.location || null,
      organization: d.organization || null,
      website: d.website || null,
      twitter: cleanTwitter,
      publicEmail: d.publicEmail || null,
    },
    select: {
      githubUsername: true,
      bio: true,
      location: true,
      organization: true,
      website: true,
      twitter: true,
      publicEmail: true,
    },
  });

  return NextResponse.json({ ok: true, profile: updated });
}
