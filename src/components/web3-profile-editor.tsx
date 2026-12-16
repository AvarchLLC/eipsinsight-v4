'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ExternalLink, Globe, Loader2, MapPin, Building2, Mail, AtSign, Save } from 'lucide-react';
import { toast } from 'sonner';

interface Web3FormState {
  githubUsername: string;
  organization: string;
  location: string;
  twitter: string;
  website: string;
  publicEmail: string;
  bio: string;
}

const EMPTY_FORM: Web3FormState = {
  githubUsername: '',
  organization: '',
  location: '',
  twitter: '',
  website: '',
  publicEmail: '',
  bio: '',
};

export function Web3ProfileEditor() {
  const [form, setForm] = useState<Web3FormState>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSlug, setSavedSlug] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/profile/web3', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json?.profile) return;
        const p = json.profile;
        setForm({
          githubUsername: p.githubUsername ?? '',
          organization: p.organization ?? '',
          location: p.location ?? '',
          twitter: p.twitter ?? '',
          website: p.website ?? '',
          publicEmail: p.publicEmail ?? '',
          bio: p.bio ?? '',
        });
        if (p.githubUsername) setSavedSlug(p.githubUsername);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/profile/web3', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? 'Failed to save Web3 profile');
      } else {
        setSavedSlug(json.profile?.githubUsername ?? null);
        toast.success('Web3 profile updated');
      }
    } catch {
      toast.error('Failed to save Web3 profile');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
            Web3 / Ethereum Profile
          </p>
          <h2 className="mt-1 dec-title text-xl font-semibold text-[var(--ink)]">
            Public Contributor Card
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Claim your <span className="font-mono text-[var(--ink)]">eipsinsight.com/&lt;github-username&gt;</span> URL with GitHub avatar, EIP/ERC achievements, and social links.
          </p>
        </div>

        {savedSlug && (
          <Link
            href={`/${encodeURIComponent(savedSlug)}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--brand-ink)] hover:opacity-90"
          >
            View /{savedSlug}
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-xs text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading profile settings...
        </div>
      ) : (
        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--ink)]">
                <AtSign className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
                GitHub Username (Public URL)
              </label>
              <input
                type="text"
                value={form.githubUsername}
                onChange={(e) => setForm({ ...form, githubUsername: e.target.value })}
                placeholder="e.g. SamWilsn"
                className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--ink)]">
                <Building2 className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
                Organization
              </label>
              <input
                type="text"
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
                placeholder="e.g. Ethereum Foundation, Avarch"
                className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--ink)]">
                <MapPin className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
                Location
              </label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g. Remote / Berlin"
                className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--ink)]">
                <AtSign className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
                X / Twitter Handle
              </label>
              <input
                type="text"
                value={form.twitter}
                onChange={(e) => setForm({ ...form, twitter: e.target.value })}
                placeholder="e.g. EIPsInsight"
                className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--ink)]">
                <Globe className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
                Website / ENS Link
              </label>
              <input
                type="url"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                placeholder="https://..."
                className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--ink)]">
                <Mail className="h-3.5 w-3.5 text-[var(--ink-faint)]" />
                Public Contact Email
              </label>
              <input
                type="email"
                value={form.publicEmail}
                onChange={(e) => setForm({ ...form, publicEmail: e.target.value })}
                placeholder="you@domain.org"
                className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--ink)]">Bio</label>
            <textarea
              rows={2}
              maxLength={280}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              placeholder="Short Ethereum/standards bio..."
              className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-ink)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : savedSlug ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? 'Saving...' : 'Save Web3 Profile'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
