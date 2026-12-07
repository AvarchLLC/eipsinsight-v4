'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, Loader2, Mail, RefreshCw, Search, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { client } from '@/lib/orpc';
import { PageHead } from '@/components/ledger/page-head';
import { ProfileAvatar } from '@/components/profile-avatar';
import { cn } from '@/lib/utils';

type SignedInUserRow = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  membershipTier: string | null;
  emailVerified: boolean;
  createdAt: Date | string;
  providers: string[];
  lastSignInAt: Date | string | null;
  newsletterStatus: string;
};

type RoleFilter = 'all' | 'admin' | 'editor' | 'user';

function roleToken(role: string): 'review' | 'interface' | 'draft' {
  if (role === 'admin') return 'review';
  if (role === 'editor' || role === 'reviewer') return 'interface';
  return 'draft';
}

function newsletterToken(status: string): 'final' | 'withdrawn' | 'draft' {
  if (status === 'active') return 'final';
  if (status === 'unsubscribed') return 'withdrawn';
  return 'draft';
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<SignedInUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await client.newsletter.listSignedInUsers();
      setUsers(rows as SignedInUserRow[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load signed-in users');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.providers.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [users, search, roleFilter]);

  const stats = useMemo(() => {
    const verified = users.filter((u) => u.emailVerified).length;
    const staff = users.filter((u) => u.role === 'admin' || u.role === 'editor' || u.role === 'reviewer').length;
    const subscribed = users.filter((u) => u.newsletterStatus === 'active').length;
    return { total: users.length, verified, staff, subscribed };
  }, [users]);

  const exportCsv = () => {
    const headers = ['Name', 'Email', 'Role', 'Verified', 'Providers', 'Newsletter', 'Joined', 'Last Sign-In'];
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = filtered.map((u) => [
      u.name,
      u.email,
      u.role,
      u.emailVerified ? 'yes' : 'no',
      u.providers.join(';'),
      u.newsletterStatus,
      new Date(u.createdAt).toISOString(),
      u.lastSignInAt ? new Date(u.lastSignInAt).toISOString() : '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => escape(String(c))).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eipsinsight-users-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="pb-16">
      <PageHead
        eyebrow="Admin · Users"
        title="Signed-in Users"
        lead="Registered accounts across GitHub, Google, and email sign-in, with newsletter status and CSV export."
      >
        <div className="grid w-full grid-cols-2 divide-x divide-y divide-[var(--border)] border border-[var(--border)] bg-[var(--paper)] sm:grid-cols-4 sm:divide-y-0">
          <div className="px-4 py-3">
            <div className="eyebrow">Total Users</div>
            <div className="mt-1 t-figure text-2xl sm:text-3xl">{stats.total}</div>
          </div>
          <div className="px-4 py-3">
            <div className="eyebrow">Email Verified</div>
            <div className="mt-1 t-figure text-2xl sm:text-3xl">{stats.verified}</div>
          </div>
          <div className="px-4 py-3">
            <div className="eyebrow">Admins &amp; Editors</div>
            <div className="mt-1 t-figure text-2xl sm:text-3xl">{stats.staff}</div>
          </div>
          <div className="px-4 py-3">
            <div className="eyebrow">Subscribed</div>
            <div className="mt-1 t-figure text-2xl sm:text-3xl">{stats.subscribed}</div>
          </div>
        </div>
      </PageHead>

      <div className="wrap py-6 sm:py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-faint)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, or provider..."
                className="h-9 w-64 rounded border border-[var(--border-strong)] bg-[var(--surface)] pl-8 pr-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface)] p-0.5">
              {(['all', 'admin', 'editor', 'user'] as RoleFilter[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={cn(
                    'rounded px-2.5 py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer',
                    roleFilter === r
                      ? 'bg-[var(--ink)] text-[var(--paper)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/newsletter"
              className="btn inline-flex h-9 items-center gap-1.5 text-xs"
            >
              <Mail className="h-3.5 w-3.5" />
              Send Newsletter
            </Link>
            <button
              type="button"
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="btn inline-flex h-9 items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={loadUsers}
              disabled={loading}
              className="btn inline-flex h-9 items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Refresh
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-strong)]" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Users className="mx-auto mb-2 h-8 w-8 text-[var(--ink-faint)]" />
              <p className="text-xs text-[var(--ink-muted)]">No matching users found.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="hidden px-4 py-3 sm:table-cell">Provider</th>
                    <th className="hidden px-4 py-3 md:table-cell">Newsletter</th>
                    <th className="hidden px-4 py-3 lg:table-cell">Joined</th>
                    <th className="px-4 py-3 text-right">Last Sign-In</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filtered.map((u) => (
                    <tr
                      key={u.id}
                      className="transition-colors hover:bg-[var(--surface-2)]"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <ProfileAvatar user={u} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-semibold text-[var(--ink)]">
                                {u.name?.trim() || u.email.split('@')[0]}
                              </span>
                              {u.emailVerified && (
                                <span title="Email verified" className="inline-flex shrink-0">
                                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--brand-strong)]" />
                                </span>
                              )}
                            </div>
                            <div className="truncate font-mono text-[11px] text-[var(--ink-faint)]">
                              {u.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="l-badge" data-token={roleToken(u.role)}>
                          {u.role}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 sm:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {u.providers.length > 0 ? (
                            u.providers.map((p) => (
                              <span
                                key={p}
                                className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] capitalize text-[var(--ink-muted)]"
                              >
                                {p}
                              </span>
                            ))
                          ) : (
                            <span className="font-mono text-[10px] text-[var(--ink-faint)]">-</span>
                          )}
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <span className="l-badge" data-token={newsletterToken(u.newsletterStatus)}>
                          {u.newsletterStatus === 'none' ? 'not opted in' : u.newsletterStatus}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 font-mono text-[11px] text-[var(--ink-faint)] lg:table-cell">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[11px] text-[var(--ink-muted)]">
                        {u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleDateString() : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
