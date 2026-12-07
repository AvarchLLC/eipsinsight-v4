'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { client } from '@/lib/orpc';
import { PageHead } from '@/components/ledger/page-head';


type Stance = {
  clientName: string;
  clientType: 'EL' | 'CL';
  ratingSystem: string;
  rawRating: string;
  normalizedScore: number | null;
  comment?: string;
  sourceUrl?: string;
};

type EipStances = { eipId: number; stances: Stance[] };

const EMPTY_STANCE: Stance = {
  clientName: '',
  clientType: 'EL',
  ratingSystem: 'custom',
  rawRating: '',
  normalizedScore: null,
  comment: '',
  sourceUrl: '',
};

export default function AdminClientPriorityPage() {
  const [slug, setSlug] = useState('glamsterdam');
  const [eips, setEips] = useState<EipStances[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [editingEip, setEditingEip] = useState<number | null>(null);
  const [newEipId, setNewEipId] = useState('');
  const [draft, setDraft] = useState<Stance[]>([]);
  const [saving, setSaving] = useState(false);

  const load = (forkSlug: string) => {
    setLoading(true);
    client.clientPriority
      .getClientPriority({ slug: forkSlug })
      .then((data) => setEips(data?.eips ?? []))
      .catch((error: { code?: string }) => {
        if (error?.code === 'FORBIDDEN' || error?.code === 'UNAUTHORIZED') setForbidden(true);
        else setEips([]);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    // verify admin + prime the list
    client.clientPriority
      .listClientPriorityForks({})
      .then(() => load(slug))
      .catch((error: { code?: string }) => {
        if (error?.code === 'FORBIDDEN' || error?.code === 'UNAUTHORIZED') setForbidden(true);
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sortedEips = useMemo(() => [...eips].sort((a, b) => a.eipId - b.eipId), [eips]);

  const openEditor = (eipId: number, stances: Stance[]) => {
    setEditingEip(eipId);
    setDraft(stances.length > 0 ? stances.map((s) => ({ ...s })) : [{ ...EMPTY_STANCE }]);
  };

  const saveEip = async () => {
    if (editingEip == null) return;
    const cleaned = draft
      .filter((s) => s.clientName.trim() && s.rawRating.trim())
      .map((s) => ({
        clientName: s.clientName.trim(),
        clientType: s.clientType,
        ratingSystem: s.ratingSystem.trim() || 'custom',
        rawRating: s.rawRating.trim(),
        normalizedScore: s.normalizedScore,
        comment: s.comment?.trim() || undefined,
        sourceUrl: s.sourceUrl?.trim() || undefined,
      }));
    setSaving(true);
    try {
      await client.clientPriority.upsertClientPriorityEip({ slug, eipId: editingEip, stances: cleaned });
      toast.success(`Saved EIP-${editingEip}`);
      setEditingEip(null);
      load(slug);
    } catch {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const removeEip = async (eipId: number) => {
    if (!window.confirm(`Remove all client stances for EIP-${eipId}?`)) return;
    try {
      await client.clientPriority.deleteClientPriorityEip({ slug, eipId });
      toast.success(`Removed EIP-${eipId}`);
      setEips((current) => current.filter((e) => e.eipId !== eipId));
    } catch {
      toast.error('Failed to remove');
    }
  };

  if (forbidden) {
    return (
      <div className="wrap py-16 text-center">
        <h1 className="t-h2">Admin access required</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          You need an admin account to edit client priority.
        </p>
      </div>
    );
  }

  return (
    <div className="pb-16">
      <PageHead
        eyebrow="Admin · Consensus"
        title="Client Priority"
        lead="Client-team stances on candidate EIPs, shown on the upgrade's Client priority tab. Seeded from a public snapshot; owned and editable here."
      >
        <div className="flex items-center gap-2.5">
          <label className="eyebrow">Upgrade</label>
          <select
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value);
              setEditingEip(null);
              load(event.target.value);
            }}
            className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
          >
            <option value="glamsterdam">Glamsterdam</option>
            <option value="hegota">Hegotá</option>
          </select>
        </div>
      </PageHead>

      <div className="wrap space-y-5 py-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-xs text-[var(--ink-muted)]">
            {sortedEips.length} EIPs with stances
          </p>
          <div className="flex items-center gap-2">
            <input
              value={newEipId}
              onChange={(event) => setNewEipId(event.target.value)}
              placeholder="EIP number (e.g. 7702)"
              className="h-9 w-48 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const id = Number.parseInt(newEipId, 10);
                if (!Number.isFinite(id) || id <= 0) {
                  toast.error('Enter a valid EIP number');
                  return;
                }
                openEditor(id, []);
                setNewEipId('');
              }}
              className="btn-primary inline-flex h-9 items-center gap-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add EIP
            </button>
          </div>
        </div>

        {editingEip != null && (
          <div className="rounded-md border border-[var(--border-strong)] bg-[var(--surface)] p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h2 className="eyebrow text-[var(--ink)]">EIP-{editingEip} stances</h2>
              <button
                type="button"
                onClick={() => setEditingEip(null)}
                className="btn inline-flex h-8 w-8 items-center justify-center p-0"
                aria-label="Close editor"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-2">
              {draft.map((stance, index) => (
                <div
                  key={index}
                  className="grid grid-cols-2 gap-2 rounded border border-[var(--border)] bg-[var(--surface-2)] p-2 sm:grid-cols-12"
                >
                  <input
                    value={stance.clientName}
                    onChange={(e) => setDraft((d) => d.map((s, i) => (i === index ? { ...s, clientName: e.target.value } : s)))}
                    placeholder="Client"
                    className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none sm:col-span-2"
                  />
                  <select
                    value={stance.clientType}
                    onChange={(e) => setDraft((d) => d.map((s, i) => (i === index ? { ...s, clientType: e.target.value as 'EL' | 'CL' } : s)))}
                    className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-1 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none sm:col-span-1"
                  >
                    <option value="EL">EL</option>
                    <option value="CL">CL</option>
                  </select>
                  <input
                    value={stance.rawRating}
                    onChange={(e) => setDraft((d) => d.map((s, i) => (i === index ? { ...s, rawRating: e.target.value } : s)))}
                    placeholder="Rating (S / support)"
                    className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none sm:col-span-2"
                  />
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={stance.normalizedScore ?? ''}
                    onChange={(e) =>
                      setDraft((d) =>
                        d.map((s, i) =>
                          i === index ? { ...s, normalizedScore: e.target.value === '' ? null : Number(e.target.value) } : s
                        )
                      )
                    }
                    placeholder="1-5"
                    className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none sm:col-span-1"
                  />
                  <input
                    value={stance.comment ?? ''}
                    onChange={(e) => setDraft((d) => d.map((s, i) => (i === index ? { ...s, comment: e.target.value } : s)))}
                    placeholder="Comment (optional)"
                    className="h-8 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none sm:col-span-5"
                  />
                  <button
                    type="button"
                    onClick={() => setDraft((d) => d.filter((_, i) => i !== index))}
                    className="btn flex h-8 items-center justify-center p-0 text-[#b91c1c] hover:border-[#b91c1c] sm:col-span-1"
                    title="Remove row"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={() => setDraft((d) => [...d, { ...EMPTY_STANCE }])}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-strong)] hover:underline cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add client
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingEip(null)}
                  className="btn text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveEip}
                  disabled={saving}
                  className="btn-primary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-strong)]" />
            </div>
          ) : sortedEips.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[var(--ink-muted)]">
              No stances yet for this upgrade. Use &ldquo;Add EIP&rdquo; to start.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {sortedEips.map((eip) => (
                <li
                  key={eip.eipId}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-2)]"
                >
                  <span className="w-20 font-mono text-xs font-semibold text-[var(--brand-strong)]">
                    EIP-{eip.eipId}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-[var(--ink-muted)]">
                    {eip.stances.map((s) => `${s.clientName} ${s.rawRating}`).join(' · ')}
                  </span>
                  <span className="shrink-0 rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                    {eip.stances.length} clients
                  </span>
                  <button
                    type="button"
                    onClick={() => openEditor(eip.eipId, eip.stances)}
                    className="btn px-2.5 py-1 text-xs"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => removeEip(eip.eipId)}
                    className="btn inline-flex h-8 w-8 items-center justify-center p-0 text-[#b91c1c] hover:border-[#b91c1c]"
                    title="Remove"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
