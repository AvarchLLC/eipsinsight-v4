import crypto from 'node:crypto';
import * as z from 'zod';
import { os, ORPCError, type Ctx } from './types';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { EmailDeliveryError, sendEmail } from '@/lib/email';
import { renderNewsletterEmail } from '@/lib/newsletter-email';
import { env } from '@/env';

type Audience = 'subscribers' | 'signed_in_users' | 'all';

const audienceSchema = z.enum(['subscribers', 'signed_in_users', 'all']);

async function requireEditor(context: Ctx) {
  const session = await auth.api.getSession({ headers: new Headers(context.headers) });
  if (!session?.user) {
    throw new ORPCError('UNAUTHORIZED', { message: 'Authentication required' });
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, name: true, role: true },
  });
  if (!user || (user.role !== 'admin' && user.role !== 'editor')) {
    throw new ORPCError('FORBIDDEN', { message: 'Admin or editor access required' });
  }
  return user;
}

function getBaseUrl(): string {
  return (env.BETTER_AUTH_URL || 'https://eipsinsight.com').replace(/\/$/, '');
}

function buildUnsubscribeUrl(token: string): string {
  return `${getBaseUrl()}/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
}

async function resolveRecipients(audience: Audience): Promise<Array<{ email: string; unsubscribeToken: string | null }>> {
  const [subscribers, users] = await Promise.all([
    prisma.newsletterSubscriber.findMany({
      where: { status: 'active' },
      select: { email: true, unsubscribeToken: true },
    }),
    audience === 'subscribers'
      ? Promise.resolve([])
      : prisma.user.findMany({
          where: { email: { not: '' } },
          select: { email: true },
        }),
  ]);

  const unsubscribedRows =
    audience === 'subscribers'
      ? []
      : await prisma.newsletterSubscriber.findMany({
          where: { status: 'unsubscribed' },
          select: { email: true },
        });
  const unsubscribedSet = new Set(unsubscribedRows.map((r) => r.email.trim().toLowerCase()));

  const map = new Map<string, { email: string; unsubscribeToken: string | null }>();

  if (audience === 'subscribers' || audience === 'all') {
    for (const s of subscribers) {
      const email = s.email.trim().toLowerCase();
      if (email) {
        map.set(email, { email, unsubscribeToken: s.unsubscribeToken });
      }
    }
  }

  if (audience === 'signed_in_users' || audience === 'all') {
    for (const u of users) {
      const email = u.email.trim().toLowerCase();
      if (!email || unsubscribedSet.has(email)) continue;
      if (!map.has(email)) {
        map.set(email, { email, unsubscribeToken: null });
      }
    }
  }

  return Array.from(map.values());
}

export const newsletterProcedures = {
  /** Public: subscribe an email to the EIPsInsight newsletter. */
  subscribe: os
    .$context<Ctx>()
    .input(
      z.object({
        email: z.string().trim().email(),
        source: z.string().max(40).optional().default('newsletter_page'),
      })
    )
    .handler(async ({ input, context }) => {
      const email = input.email.trim().toLowerCase();
      let userId: string | null = null;
      try {
        const session = await auth.api.getSession({ headers: new Headers(context.headers) });
        userId = session?.user?.id ?? null;
      } catch {
        // anonymous subscription
      }

      const existing = await prisma.newsletterSubscriber.findUnique({ where: { email } });
      const unsubscribeToken = existing?.unsubscribeToken || crypto.randomBytes(24).toString('hex');

      const subscriber = await prisma.newsletterSubscriber.upsert({
        where: { email },
        create: {
          email,
          status: 'active',
          unsubscribeToken,
          userId,
          source: input.source,
        },
        update: {
          status: 'active',
          ...(userId ? { userId } : {}),
        },
      });

      const unsubscribeUrl = buildUnsubscribeUrl(subscriber.unsubscribeToken);
      try {
        await sendEmail({
          to: email,
          subject: 'You are subscribed to EIPsInsight',
          html: renderNewsletterEmail({
            subject: 'You are subscribed to EIPsInsight',
            previewText: 'Weekly EIPs, governance calls, and network upgrade updates.',
            bodyMarkdown: [
              'Thanks for subscribing to **EIPsInsight**.',
              'You will receive weekly Ethereum standards digests, network upgrade updates, and research notes when published.',
              'You can browse the latest reports anytime at [eipsinsight.com/blogs](/blogs).',
            ].join('\n\n'),
            unsubscribeUrl,
          }),
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl}>`,
          },
        });
      } catch (err) {
        console.warn('[newsletter] welcome email failed:', err instanceof Error ? err.message : err);
      }

      return { ok: true, email: subscriber.email, status: subscriber.status };
    }),

  /** Public: 1-click unsubscribe via token. */
  unsubscribe: os
    .$context<Ctx>()
    .input(z.object({ token: z.string().min(10) }))
    .handler(async ({ input }) => {
      const subscriber = await prisma.newsletterSubscriber.findUnique({
        where: { unsubscribeToken: input.token },
      });
      if (!subscriber) {
        throw new ORPCError('NOT_FOUND', { message: 'Invalid or expired unsubscribe link.' });
      }
      await prisma.newsletterSubscriber.update({
        where: { id: subscriber.id },
        data: { status: 'unsubscribed' },
      });
      return { ok: true, email: subscriber.email };
    }),

  /** Admin: live audience counts across subscribers, signed-in users, and union. */
  getAudienceStats: os
    .$context<Ctx>()
    .handler(async ({ context }) => {
      await requireEditor(context);
      const [activeSubscribers, unsubscribedCount, signedInUsers, allRecipients] = await Promise.all([
        prisma.newsletterSubscriber.count({ where: { status: 'active' } }),
        prisma.newsletterSubscriber.count({ where: { status: 'unsubscribed' } }),
        prisma.user.count({ where: { email: { not: '' } } }),
        resolveRecipients('all'),
      ]);

      return {
        activeSubscribers,
        unsubscribedCount,
        signedInUsers,
        allUniqueCount: allRecipients.length,
      };
    }),

  /** Admin: list newsletter subscribers. */
  listSubscribers: os
    .$context<Ctx>()
    .input(
      z.object({
        search: z.string().optional(),
        status: z.enum(['all', 'active', 'unsubscribed']).optional().default('all'),
        limit: z.number().int().min(1).max(200).optional().default(100),
      })
    )
    .handler(async ({ context, input }) => {
      await requireEditor(context);
      const where: Record<string, unknown> = {};
      if (input.status !== 'all') where.status = input.status;
      if (input.search?.trim()) {
        where.email = { contains: input.search.trim().toLowerCase(), mode: 'insensitive' };
      }

      return prisma.newsletterSubscriber.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: input.limit,
        select: {
          id: true,
          email: true,
          status: true,
          source: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    }),

  /** Admin: list signed-in users with OAuth providers, last session, and newsletter status. */
  listSignedInUsers: os
    .$context<Ctx>()
    .handler(async ({ context }) => {
      await requireEditor(context);
      const [users, subscribers] = await Promise.all([
        prisma.user.findMany({
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            role: true,
            membershipTier: true,
            emailVerified: true,
            createdAt: true,
            accounts: {
              select: { providerId: true },
            },
            sessions: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { createdAt: true },
            },
          },
        }),
        prisma.newsletterSubscriber.findMany({
          select: { email: true, status: true },
        }),
      ]);

      const subByEmail = new Map(
        subscribers.map((s) => [s.email.trim().toLowerCase(), s.status])
      );

      return users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        image: u.image,
        role: u.role,
        membershipTier: u.membershipTier,
        emailVerified: u.emailVerified,
        createdAt: u.createdAt,
        providers: Array.from(new Set(u.accounts.map((a) => a.providerId))),
        lastSignInAt: u.sessions[0]?.createdAt ?? null,
        newsletterStatus: subByEmail.get(u.email.trim().toLowerCase()) ?? 'none',
      }));
    }),

  /** Admin: manually add a subscriber. */
  addSubscriber: os
    .$context<Ctx>()
    .input(z.object({ email: z.string().trim().email() }))
    .handler(async ({ context, input }) => {
      await requireEditor(context);
      const email = input.email.trim().toLowerCase();
      const existing = await prisma.newsletterSubscriber.findUnique({ where: { email } });
      return prisma.newsletterSubscriber.upsert({
        where: { email },
        create: {
          email,
          status: 'active',
          unsubscribeToken: existing?.unsubscribeToken || crypto.randomBytes(24).toString('hex'),
          source: 'admin',
        },
        update: { status: 'active' },
      });
    }),

  /** Admin: toggle subscriber active/unsubscribed. */
  updateSubscriberStatus: os
    .$context<Ctx>()
    .input(z.object({ id: z.string(), status: z.enum(['active', 'unsubscribed']) }))
    .handler(async ({ context, input }) => {
      await requireEditor(context);
      return prisma.newsletterSubscriber.update({
        where: { id: input.id },
        data: { status: input.status },
      });
    }),

  /** Admin: list past and draft campaigns. */
  listCampaigns: os
    .$context<Ctx>()
    .handler(async ({ context }) => {
      await requireEditor(context);
      return prisma.newsletterCampaign.findMany({
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
    }),

  /** Admin: save or update a draft campaign. */
  saveDraft: os
    .$context<Ctx>()
    .input(
      z.object({
        id: z.string().optional(),
        subject: z.string().min(1).max(200),
        previewText: z.string().max(240).optional(),
        bodyMarkdown: z.string().min(1),
        audience: audienceSchema.default('subscribers'),
      })
    )
    .handler(async ({ context, input }) => {
      const user = await requireEditor(context);
      if (input.id) {
        return prisma.newsletterCampaign.update({
          where: { id: input.id },
          data: {
            subject: input.subject.trim(),
            previewText: input.previewText?.trim() || null,
            bodyMarkdown: input.bodyMarkdown,
            audience: input.audience,
          },
        });
      }
      return prisma.newsletterCampaign.create({
        data: {
          subject: input.subject.trim(),
          previewText: input.previewText?.trim() || null,
          bodyMarkdown: input.bodyMarkdown,
          audience: input.audience,
          status: 'draft',
          createdById: user.id,
        },
      });
    }),

  /** Admin: send a test email to the admin or a specified test address. */
  sendTest: os
    .$context<Ctx>()
    .input(
      z.object({
        to: z.string().trim().email().optional(),
        subject: z.string().min(1).max(200),
        previewText: z.string().max(240).optional(),
        bodyMarkdown: z.string().min(1),
      })
    )
    .handler(async ({ context, input }) => {
      const user = await requireEditor(context);
      const targetEmail = (input.to || user.email).trim().toLowerCase();
      if (!targetEmail) {
        throw new ORPCError('BAD_REQUEST', { message: 'No test recipient email provided.' });
      }

      const html = renderNewsletterEmail({
        subject: `[TEST] ${input.subject.trim()}`,
        previewText: input.previewText?.trim() || null,
        bodyMarkdown: input.bodyMarkdown,
        unsubscribeUrl: `${getBaseUrl()}/newsletter`,
      });

      await sendEmail({
        to: targetEmail,
        subject: `[TEST] ${input.subject.trim()}`,
        html,
      });

      return { ok: true, sentTo: targetEmail };
    }),

  /** Admin: send (or resume) a campaign to the selected audience with delivery tracking. */
  sendCampaign: os
    .$context<Ctx>()
    .input(
      z.object({
        campaignId: z.string().optional(),
        subject: z.string().min(1).max(200),
        previewText: z.string().max(240).optional(),
        bodyMarkdown: z.string().min(1),
        audience: audienceSchema,
      })
    )
    .handler(async ({ context, input }) => {
      const user = await requireEditor(context);

      const recipients = await resolveRecipients(input.audience);
      if (recipients.length === 0) {
        throw new ORPCError('BAD_REQUEST', { message: 'No active recipients found for this audience.' });
      }

      const campaign = input.campaignId
        ? await prisma.newsletterCampaign.update({
            where: { id: input.campaignId },
            data: {
              subject: input.subject.trim(),
              previewText: input.previewText?.trim() || null,
              bodyMarkdown: input.bodyMarkdown,
              audience: input.audience,
              status: 'sending',
              recipientCount: recipients.length,
            },
          })
        : await prisma.newsletterCampaign.create({
            data: {
              subject: input.subject.trim(),
              previewText: input.previewText?.trim() || null,
              bodyMarkdown: input.bodyMarkdown,
              audience: input.audience,
              status: 'sending',
              recipientCount: recipients.length,
              createdById: user.id,
            },
          });

      const alreadySent = await prisma.newsletterDelivery.findMany({
        where: { campaignId: campaign.id, status: 'sent' },
        select: { email: true },
      });
      const alreadySentSet = new Set(alreadySent.map((d) => d.email.toLowerCase()));

      let sentInRun = 0;
      let failedInRun = 0;
      let rateLimited = false;

      for (const r of recipients) {
        if (alreadySentSet.has(r.email)) continue;

        const unsubscribeUrl = r.unsubscribeToken ? buildUnsubscribeUrl(r.unsubscribeToken) : null;
        const html = renderNewsletterEmail({
          subject: campaign.subject,
          previewText: campaign.previewText,
          bodyMarkdown: campaign.bodyMarkdown,
          unsubscribeUrl,
        });

        try {
          await sendEmail({
            to: r.email,
            subject: campaign.subject,
            html,
            headers: unsubscribeUrl ? { 'List-Unsubscribe': `<${unsubscribeUrl}>` } : undefined,
          });
          await prisma.newsletterDelivery.upsert({
            where: { campaignId_email: { campaignId: campaign.id, email: r.email } },
            create: { campaignId: campaign.id, email: r.email, status: 'sent' },
            update: { status: 'sent', error: null, sentAt: new Date() },
          });
          sentInRun++;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          await prisma.newsletterDelivery.upsert({
            where: { campaignId_email: { campaignId: campaign.id, email: r.email } },
            create: { campaignId: campaign.id, email: r.email, status: 'failed', error: msg },
            update: { status: 'failed', error: msg, sentAt: new Date() },
          });
          failedInRun++;

          if (err instanceof EmailDeliveryError && err.code === 'PROVIDER_RATE_LIMIT') {
            rateLimited = true;
            break;
          }
        }
      }

      const [totalSent, totalFailed] = await Promise.all([
        prisma.newsletterDelivery.count({ where: { campaignId: campaign.id, status: 'sent' } }),
        prisma.newsletterDelivery.count({ where: { campaignId: campaign.id, status: 'failed' } }),
      ]);

      const finalStatus = rateLimited ? 'paused' : totalSent === 0 && totalFailed > 0 ? 'failed' : 'sent';
      const updated = await prisma.newsletterCampaign.update({
        where: { id: campaign.id },
        data: {
          status: finalStatus,
          sentCount: totalSent,
          failedCount: totalFailed,
          sentAt: finalStatus === 'sent' ? new Date() : null,
        },
      });

      return {
        campaign: updated,
        sentInRun,
        failedInRun,
        rateLimited,
      };
    }),
};
