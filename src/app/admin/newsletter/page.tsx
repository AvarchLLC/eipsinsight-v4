'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Send,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { client } from '@/lib/orpc';
import { renderNewsletterEmail } from '@/lib/newsletter-email';
import { PageHead } from '@/components/ledger/page-head';

type Audience = 'subscribers' | 'signed_in_users' | 'all';

type AudienceStats = {
  activeSubscribers: number;
  unsubscribedCount: number;
  signedInUsers: number;
  allUniqueCount: number;
};

type SubscriberRow = {
  id: string;
  email: string;
  status: string;
  source: string;
  createdAt: Date | string;
};

type CampaignRow = {
  id: string;
  subject: string;
  previewText: string | null;
  bodyMarkdown: string;
  audience: string;
  status: string;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  sentAt: Date | string | null;
  createdAt: Date | string;
};

type BlogSummary = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content?: string;
};

export default function AdminNewsletterPage() {
  const [tab, setTab] = useState<'compose' | 'subscribers' | 'campaigns'>('compose');
  const [stats, setStats] = useState<AudienceStats | null>(null);
  const [subscribers, setSubscribers] = useState<SubscriberRow[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [blogs, setBlogs] = useState<BlogSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Composer state
  const [campaignId, setCampaignId] = useState<string | undefined>(undefined);
  const [audience, setAudience] = useState<Audience>('subscribers');
  const [subject, setSubject] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [bodyMarkdown, setBodyMarkdown] = useState(
    '## Weekly Highlight\n\nWrite your newsletter update here in Markdown.\n\n- Track live proposals at [eipsinsight.com/standards](/standards)\n- Follow protocol calls at [eipsinsight.com/calls](/calls)'
  );
  const [showPreview, setShowPreview] = useState(true);
  const [confirmSend, setConfirmSend] = useState(false);

  const [savingDraft, setSavingDraft] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [sendingCampaign, setSendingCampaign] = useState(false);

  // Subscribers tab state
  const [newEmail, setNewEmail] = useState('');
  const [subSearch, setSubSearch] = useState('');
  const [addingSub, setAddingSub] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [s, subs, camps, blogList] = await Promise.all([
        client.newsletter.getAudienceStats(),
        client.newsletter.listSubscribers({ limit: 200 }),
        client.newsletter.listCampaigns(),
        client.blog.list({ publishedOnly: true, limit: 15 }),
      ]);
      setStats(s);
      setSubscribers(subs);
      setCampaigns(camps);
      setBlogs(blogList.posts);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load newsletter data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const targetCount = useMemo(() => {
    if (!stats) return 0;
    if (audience === 'subscribers') return stats.activeSubscribers;
    if (audience === 'signed_in_users') return stats.signedInUsers;
    return stats.allUniqueCount;
  }, [stats, audience]);

  const previewHtml = useMemo(
    () =>
      renderNewsletterEmail({
        subject: subject || 'Newsletter Subject Preview',
        previewText: previewText || null,
        bodyMarkdown,
        unsubscribeUrl: 'https://eipsinsight.com/newsletter/unsubscribe?token=preview',
      }),
    [subject, previewText, bodyMarkdown]
  );

  const handleLoadBlog = async (slug: string) => {
    if (!slug) return;
    try {
      const post = await client.blog.getBySlug({ slug });
      setSubject(post.title);
      setPreviewText(post.excerpt || '');
      const excerptLine = post.excerpt ? `${post.excerpt}\n\n` : '';
      const trimmedBody = post.content.split('\n').slice(0, 18).join('\n');
      setBodyMarkdown(
        `${excerptLine}${trimmedBody}\n\n[Read the full post on EIPsInsight](/blogs/${post.slug})`
      );
      toast.success(`Loaded "${post.title}"`);
    } catch {
      toast.error('Could not load blog post');
    }
  };

  const handleSaveDraft = async () => {
    if (!subject.trim() || !bodyMarkdown.trim()) {
      toast.error('Subject and body are required');
      return;
    }
    setSavingDraft(true);
    try {
      const saved = await client.newsletter.saveDraft({
        id: campaignId,
        subject,
        previewText: previewText || undefined,
        bodyMarkdown,
        audience,
      });
      setCampaignId(saved.id);
      toast.success('Draft saved');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save draft');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSendTest = async () => {
    if (!subject.trim() || !bodyMarkdown.trim()) {
      toast.error('Subject and body are required');
      return;
    }
    setSendingTest(true);
    try {
      const res = await client.newsletter.sendTest({
        subject,
        previewText: previewText || undefined,
        bodyMarkdown,
      });
      toast.success(`Test email sent to ${res.sentTo}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send test email');
    } finally {
      setSendingTest(false);
    }
  };

  const handleSendCampaign = async (resumeCamp?: CampaignRow) => {
    const subj = resumeCamp ? resumeCamp.subject : subject;
    const prev = resumeCamp ? resumeCamp.previewText || undefined : previewText || undefined;
    const body = resumeCamp ? resumeCamp.bodyMarkdown : bodyMarkdown;
    const aud = (resumeCamp ? resumeCamp.audience : audience) as Audience;
    const id = resumeCamp ? resumeCamp.id : campaignId;

    if (!subj.trim() || !body.trim()) {
      toast.error('Subject and body are required');
      return;
    }

    setSendingCampaign(true);
    setConfirmSend(false);
    try {
      const res = await client.newsletter.sendCampaign({
        campaignId: id,
        subject: subj,
        previewText: prev,
        bodyMarkdown: body,
        audience: aud,
      });
      if (res.rateLimited) {
        toast.warning(
          `Paused by SMTP rate limit after ${res.sentInRun} sends. Click Resume on the Campaigns tab in a few minutes.`
        );
      } else {
        toast.success(
          `Newsletter sent: ${res.campaign.sentCount}/${res.campaign.recipientCount} delivered`
        );
      }
      setCampaignId(undefined);
      await loadAll();
      setTab('campaigns');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send newsletter');
    } finally {
      setSendingCampaign(false);
    }
  };

  const handleAddSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim() || !newEmail.includes('@')) {
      toast.error('Enter a valid email');
      return;
    }
    setAddingSub(true);
    try {
      await client.newsletter.addSubscriber({ email: newEmail.trim() });
      setNewEmail('');
      toast.success('Subscriber added');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add subscriber');
    } finally {
      setAddingSub(false);
    }
  };

  const handleToggleSub = async (sub: SubscriberRow) => {
    const next = sub.status === 'active' ? 'unsubscribed' : 'active';
    try {
      await client.newsletter.updateSubscriberStatus({ id: sub.id, status: next });
      toast.success(`${sub.email} marked ${next}`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const filteredSubs = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    if (!q) return subscribers;
    return subscribers.filter((s) => s.email.toLowerCase().includes(q));
  }, [subscribers, subSearch]);

  return (
    <div data-ledger className="min-h-screen pb-16">
      <PageHead
        eyebrow="Admin · Dispatch"
        title={<>Newsletter Broadcast</>}
        lead="Compose and send Ledger dispatches to subscribed readers, signed-in users, or everyone (deduplicated)."
      />

      <div className="wrap py-6 sm:py-8">
        <div className="mb-6 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="btn inline-flex items-center gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {/* Audience KPIs */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { k: stats?.activeSubscribers ?? 0, label: 'Active subscribers', sub: 'opted in via /newsletter' },
            { k: stats?.signedInUsers ?? 0, label: 'Signed-in users', sub: 'view dashboard ->', href: '/admin/users' },
            { k: stats?.allUniqueCount ?? 0, label: 'Everyone (deduped)', sub: 'excluding unsubscribed' },
            { k: stats?.unsubscribedCount ?? 0, label: 'Unsubscribed', sub: 'honored across all sends' },
          ].map((item) => {
            const card = (
              <div
                className={`rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4 ${
                  item.href ? 'transition-colors hover:border-[var(--ink)]' : ''
                }`}
              >
                <div className="font-mono text-2xl font-bold text-[var(--ink)]">{item.k}</div>
                <div className="mt-0.5 text-sm font-semibold text-[var(--ink)]">{item.label}</div>
                <div className="mt-0.5 text-xs text-[var(--ink-muted)]">{item.sub}</div>
              </div>
            );
            return item.href ? (
              <Link key={item.label} href={item.href}>
                {card}
              </Link>
            ) : (
              <div key={item.label}>{card}</div>
            );
          })}
        </section>

        {/* Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
          {(
            [
              { id: 'compose', label: 'Compose & Send', icon: Mail },
              { id: 'subscribers', label: `Subscribers (${subscribers.length})`, icon: Users },
              { id: 'campaigns', label: `Campaigns (${campaigns.length})`, icon: Send },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-[var(--l-radius-control)] border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Compose */}
        {tab === 'compose' && (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="eyebrow">Composer</span>
                <select
                  defaultValue=""
                  onChange={(e) => handleLoadBlog(e.target.value)}
                  className="h-8 max-w-[240px] rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 text-xs text-[var(--ink)] outline-none"
                >
                  <option value="" disabled>
                    Import from blog post...
                  </option>
                  {blogs.map((b) => (
                    <option key={b.id} value={b.slug}>
                      {b.title.slice(0, 48)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--ink)]">Audience</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'subscribers', label: 'Subscribers', count: stats?.activeSubscribers ?? 0 },
                      { id: 'signed_in_users', label: 'Signed-in', count: stats?.signedInUsers ?? 0 },
                      { id: 'all', label: 'Everyone', count: stats?.allUniqueCount ?? 0 },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAudience(opt.id)}
                      className={`rounded-[var(--l-radius-control)] border p-2.5 text-left text-xs transition-colors ${
                        audience === opt.id
                          ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--ink)]'
                          : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] hover:border-[var(--ink)]'
                      }`}
                    >
                      <div className="font-semibold">{opt.label}</div>
                      <div className="font-mono text-[11px]">{opt.count} recipients</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="EIPsInsight Weekly: Glamsterdam, EIP-7702 & ACDE #250"
                  className="w-full rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">
                  Preview text <span className="font-normal text-[var(--ink-muted)]">(optional inbox snippet)</span>
                </label>
                <input
                  type="text"
                  value={previewText}
                  onChange={(e) => setPreviewText(e.target.value)}
                  placeholder="Quick summary shown next to the subject line in Gmail/Apple Mail"
                  className="w-full rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">Body (Markdown)</label>
                <textarea
                  rows={12}
                  value={bodyMarkdown}
                  onChange={(e) => setBodyMarkdown(e.target.value)}
                  className="w-full rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-3 font-mono text-xs leading-relaxed text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={savingDraft}
                  className="btn inline-flex items-center gap-1.5 text-xs"
                >
                  {savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={handleSendTest}
                  disabled={sendingTest}
                  className="btn inline-flex items-center gap-1.5 text-xs"
                >
                  {sendingTest ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                  Send Test to Me
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSend(true)}
                  disabled={sendingCampaign || targetCount === 0}
                  className="btn btn-primary ml-auto inline-flex items-center gap-1.5 text-xs"
                >
                  {sendingCampaign ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Send to {targetCount} recipients
                </button>
              </div>

              {confirmSend && (
                <div className="rounded-[var(--l-radius-control)] border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs">
                  <p className="font-semibold text-[var(--ink)]">
                    Confirm broadcast to {targetCount} recipient{targetCount === 1 ? '' : 's'}?
                  </p>
                  <p className="mt-1 text-[var(--ink-muted)]">
                    Emails send via pooled SMTP at 2/sec (~{Math.max(1, Math.ceil(targetCount / 2))}s). Every send is
                    tracked so any rate-limit pause can be resumed without duplicates.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleSendCampaign()}
                      className="btn btn-primary text-xs"
                    >
                      Confirm & Send
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSend(false)}
                      className="btn text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Live Email Preview */}
            <div className="rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="eyebrow">Live email preview</span>
                <button
                  type="button"
                  onClick={() => setShowPreview((p) => !p)}
                  className="text-xs text-[var(--brand-strong)] hover:underline"
                >
                  {showPreview ? 'Hide' : 'Show'}
                </button>
              </div>
              {showPreview && (
                <iframe
                  title="Newsletter HTML preview"
                  srcDoc={previewHtml}
                  className="h-[560px] w-full rounded-[var(--l-radius-control)] border border-[var(--border)] bg-white"
                />
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Subscribers */}
        {tab === 'subscribers' && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <form onSubmit={handleAddSubscriber} className="flex items-center gap-2">
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Add subscriber email..."
                  className="h-9 w-64 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
                <button type="submit" disabled={addingSub} className="btn btn-primary h-9 text-xs">
                  {addingSub ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Add
                </button>
              </form>
              <input
                type="text"
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder="Filter by email..."
                className="h-9 w-56 rounded-[var(--l-radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] outline-none"
              />
            </div>

            <div className="overflow-x-auto rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                  <tr>
                    <th className="px-4 py-2.5">Email</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Source</th>
                    <th className="px-4 py-2.5">Added</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredSubs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[var(--ink-muted)]">
                        No subscribers found.
                      </td>
                    </tr>
                  ) : (
                    filteredSubs.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5 font-mono text-[var(--ink)]">{s.email}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-semibold text-white ${
                              s.status === 'active' ? 'bg-[#15803d]' : 'bg-[#475569]'
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-[var(--ink-muted)]">{s.source}</td>
                        <td className="px-4 py-2.5 text-[var(--ink-muted)]">
                          {new Date(s.createdAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleToggleSub(s)}
                            className="text-xs font-medium text-[var(--brand-strong)] hover:underline"
                          >
                            {s.status === 'active' ? 'Unsubscribe' : 'Reactivate'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: Campaigns */}
        {tab === 'campaigns' && (
          <div className="mt-6 overflow-x-auto rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Subject</th>
                  <th className="px-4 py-2.5">Audience</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Delivered</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {campaigns.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[var(--ink-muted)]">
                      No campaigns yet.
                    </td>
                  </tr>
                ) : (
                  campaigns.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 font-medium text-[var(--ink)]">{c.subject}</td>
                      <td className="px-4 py-2.5 font-mono text-[var(--ink-muted)]">{c.audience}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-semibold text-white ${
                            c.status === 'sent'
                              ? 'bg-[#15803d]'
                              : c.status === 'paused'
                                ? 'bg-[#b45309]'
                                : c.status === 'failed'
                                  ? 'bg-[#b91c1c]'
                                  : 'bg-[#475569]'
                          }`}
                        >
                          {c.status === 'sent' && <CheckCircle2 className="h-3 w-3" />}
                          {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[var(--ink)]">
                        {c.sentCount}/{c.recipientCount}
                        {c.failedCount > 0 && (
                          <span className="ml-1.5 text-[#b91c1c]">({c.failedCount} failed)</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--ink-muted)]">
                        {new Date(c.sentAt || c.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="px-4 py-2.5 text-right space-x-3">
                        <button
                          type="button"
                          onClick={() => {
                            setCampaignId(c.id);
                            setSubject(c.subject);
                            setPreviewText(c.previewText || '');
                            setBodyMarkdown(c.bodyMarkdown);
                            setAudience((c.audience as Audience) || 'subscribers');
                            setTab('compose');
                          }}
                          className="text-xs font-medium text-[var(--brand-strong)] hover:underline"
                        >
                          Load
                        </button>
                        {c.status === 'paused' && (
                          <button
                            type="button"
                            disabled={sendingCampaign}
                            onClick={() => handleSendCampaign(c)}
                            className="text-xs font-semibold text-[#b45309] hover:underline"
                          >
                            Resume
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
