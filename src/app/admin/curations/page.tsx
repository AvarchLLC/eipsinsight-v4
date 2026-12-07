'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FileText, Loader2, Pencil, Plus, Sparkles, Star, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { client } from '@/lib/orpc';
import { STAKEHOLDER_GROUPS } from '@/lib/stakeholders';
import { PageHead } from '@/components/ledger/page-head';

const STAKEHOLDERS = STAKEHOLDER_GROUPS;

type Curation = {
  eip_number: number;
  layman_title: string | null;
  layman_summary: string | null;
  layer: string | null;
  benefits: string[];
  tradeoffs: string[];
  stakeholder_impacts: Record<string, { description?: string }> | null;
  headliner_of: string | null;
  headliner_note: string | null;
  updated_by: string | null;
  updated_at: string;
};

type EditorState = {
  eip_number: string;
  layman_title: string;
  layman_summary: string;
  layer: '' | 'EL' | 'CL';
  benefits: string;
  tradeoffs: string;
  headliner_of: string;
  headliner_note: string;
  stakeholders: Record<string, string>;
};

const EMPTY_STAKEHOLDERS = Object.fromEntries(STAKEHOLDERS.map((s) => [s.key, '']));

const EMPTY_EDITOR: EditorState = {
  eip_number: '',
  layman_title: '',
  layman_summary: '',
  layer: '',
  benefits: '',
  tradeoffs: '',
  headliner_of: '',
  headliner_note: '',
  stakeholders: { ...EMPTY_STAKEHOLDERS },
};

function toEditorState(curation: Curation): EditorState {
  return {
    eip_number: String(curation.eip_number),
    layman_title: curation.layman_title ?? '',
    layman_summary: curation.layman_summary ?? '',
    layer: curation.layer === 'EL' || curation.layer === 'CL' ? curation.layer : '',
    benefits: curation.benefits.join('\n'),
    tradeoffs: curation.tradeoffs.join('\n'),
    headliner_of: curation.headliner_of ?? '',
    headliner_note: curation.headliner_note ?? '',
    stakeholders: {
      ...EMPTY_STAKEHOLDERS,
      ...Object.fromEntries(
        STAKEHOLDERS.map((s) => [s.key, curation.stakeholder_impacts?.[s.key]?.description ?? ''])
      ),
    },
  };
}

function splitLines(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export default function AdminCurationsPage() {
  const [curations, setCurations] = useState<Curation[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [deletingEip, setDeletingEip] = useState<number | null>(null);

  const generateWithAi = async () => {
    if (!editor) return;
    const eipNumber = Number.parseInt(editor.eip_number, 10);
    if (!Number.isFinite(eipNumber) || eipNumber <= 0) {
      toast.error('Enter a valid EIP number first');
      return;
    }
    setGenerating(true);
    try {
      const g = await client.curations.generateEipCuration({ eip_number: eipNumber });
      setEditor((current) =>
        current
          ? {
              ...current,
              layman_title: g.layman_title ?? current.layman_title,
              layman_summary: g.layman_summary ?? current.layman_summary,
              benefits: g.benefits.length ? g.benefits.join('\n') : current.benefits,
              tradeoffs: g.tradeoffs.length ? g.tradeoffs.join('\n') : current.tradeoffs,
              stakeholders: {
                ...EMPTY_STAKEHOLDERS,
                ...Object.fromEntries(
                  STAKEHOLDERS.map((s) => [s.key, g.stakeholder_impacts?.[s.key]?.description ?? '']),
                ),
              },
            }
          : current,
      );
      toast.success('Draft generated - review, then Save to keep it');
    } catch {
      toast.error('Could not generate (no spec or model error)');
    } finally {
      setGenerating(false);
    }
  };

  // All state updates happen in async callbacks (initial `loading` is true),
  // so the effect body never calls setState synchronously.
  const fetchCurations = () => {
    client.curations
      .listEipCurations({})
      .then(setCurations)
      .catch((error: { code?: string }) => {
        if (error?.code === 'FORBIDDEN' || error?.code === 'UNAUTHORIZED') {
          setForbidden(true);
        } else {
          toast.error('Failed to load curations');
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(fetchCurations, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return curations;
    return curations.filter(
      (curation) =>
        String(curation.eip_number).includes(query) ||
        `eip-${curation.eip_number}`.includes(query) ||
        (curation.layman_title ?? '').toLowerCase().includes(query) ||
        (curation.layman_summary ?? '').toLowerCase().includes(query) ||
        (curation.headliner_of ?? '').toLowerCase().includes(query)
    );
  }, [curations, search]);

  const save = async () => {
    if (!editor) return;
    const eipNumber = Number.parseInt(editor.eip_number, 10);
    if (!Number.isFinite(eipNumber) || eipNumber <= 0) {
      toast.error('Enter a valid EIP number');
      return;
    }
    setSaving(true);
    try {
      await client.curations.upsertEipCuration({
        eip_number: eipNumber,
        layman_title: editor.layman_title.trim() || null,
        layman_summary: editor.layman_summary.trim() || null,
        layer: editor.layer || null,
        benefits: splitLines(editor.benefits),
        tradeoffs: splitLines(editor.tradeoffs),
        headliner_of: editor.headliner_of.trim() || null,
        headliner_note: editor.headliner_note.trim() || null,
        stakeholder_impacts: Object.fromEntries(
          STAKEHOLDERS.map((s) => [s.key, { description: editor.stakeholders[s.key]?.trim() ?? '' }])
        ),
      });
      toast.success(`Saved curation for EIP-${eipNumber}`);
      setEditor(null);
      setIsNew(false);
      fetchCurations();
    } catch {
      toast.error('Failed to save curation');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (eipNumber: number) => {
    if (!window.confirm(`Delete curated content for EIP-${eipNumber}?`)) return;
    setDeletingEip(eipNumber);
    try {
      await client.curations.deleteEipCuration({ eip_number: eipNumber });
      toast.success(`Deleted curation for EIP-${eipNumber}`);
      setCurations((current) => current.filter((row) => row.eip_number !== eipNumber));
    } catch {
      toast.error('Failed to delete curation');
    } finally {
      setDeletingEip(null);
    }
  };

  if (forbidden) {
    return (
      <div className="wrap py-16 text-center">
        <h1 className="t-h2">Admin access required</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          You need an admin account to manage EIP curations.
        </p>
      </div>
    );
  }

  return (
    <div className="pb-16">
      <PageHead
        eyebrow="Admin · Curations"
        title="EIP Curations"
        lead="Plain-language summaries, benefits, and tradeoffs shown on the /upgrade pages. Seeded from public curation datasets; rows edited here are never overwritten by re-imports."
      />

      <div className="wrap space-y-6 py-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by EIP number, title, or upgrade slug..."
            className="h-9 w-full max-w-sm rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              setEditor(EMPTY_EDITOR);
              setIsNew(true);
            }}
            className="btn-primary inline-flex items-center gap-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            New curation
          </button>
        </div>

        {editor && (
          <div className="rounded-md border border-[var(--border-strong)] bg-[var(--surface)] p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <h2 className="eyebrow text-[var(--ink)]">
                {isNew ? 'New curation' : `Editing EIP-${editor.eip_number}`}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={generateWithAi}
                  disabled={generating}
                  title="Draft summary, benefits, tradeoffs & stakeholder impacts from the EIP spec"
                  className="btn inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
                >
                  {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-[var(--brand-strong)]" />}
                  Generate with AI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditor(null);
                    setIsNew(false);
                  }}
                  className="btn inline-flex h-8 w-8 items-center justify-center p-0"
                  aria-label="Close editor"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                EIP number
                <input
                  value={editor.eip_number}
                  disabled={!isNew}
                  onChange={(event) => setEditor({ ...editor, eip_number: event.target.value })}
                  placeholder="7594"
                  className="h-9 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none disabled:opacity-60"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                Layman title (optional)
                <input
                  value={editor.layman_title}
                  onChange={(event) => setEditor({ ...editor, layman_title: event.target.value })}
                  placeholder="Short human-friendly title"
                  className="h-9 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)] sm:col-span-2">
                Layman summary
                <textarea
                  value={editor.layman_summary}
                  onChange={(event) => setEditor({ ...editor, layman_summary: event.target.value })}
                  rows={3}
                  placeholder="What this EIP does, in plain language."
                  className="rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                Benefits (one per line)
                <textarea
                  value={editor.benefits}
                  onChange={(event) => setEditor({ ...editor, benefits: event.target.value })}
                  rows={4}
                  className="rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                Trade-offs (one per line)
                <textarea
                  value={editor.tradeoffs}
                  onChange={(event) => setEditor({ ...editor, tradeoffs: event.target.value })}
                  rows={4}
                  className="rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                Headliner of (upgrade slug, optional)
                <input
                  value={editor.headliner_of}
                  onChange={(event) => setEditor({ ...editor, headliner_of: event.target.value })}
                  placeholder="glamsterdam"
                  className="h-9 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                Headliner note (optional)
                <input
                  value={editor.headliner_note}
                  onChange={(event) => setEditor({ ...editor, headliner_note: event.target.value })}
                  placeholder="Why this is the headliner"
                  className="h-9 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                Layer
                <select
                  value={editor.layer}
                  onChange={(event) =>
                    setEditor({ ...editor, layer: event.target.value as EditorState['layer'] })
                  }
                  className="h-9 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                >
                  <option value="">Unset</option>
                  <option value="EL">Execution Layer (EL)</option>
                  <option value="CL">Consensus Layer (CL)</option>
                </select>
              </label>
            </div>

            {/* Stakeholder impacts */}
            <div className="mt-5 border-t border-[var(--border)] pt-4">
              <h3 className="eyebrow text-[var(--ink)]">Stakeholder impacts</h3>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Who this EIP affects and how. Shown on the upgrade&apos;s Stakeholders tab. Leave a
                group blank to omit it.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {STAKEHOLDERS.map((stakeholder) => (
                  <label
                    key={stakeholder.key}
                    className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]"
                  >
                    {stakeholder.label}
                    <textarea
                      value={editor.stakeholders[stakeholder.key] ?? ''}
                      onChange={(event) =>
                        setEditor({
                          ...editor,
                          stakeholders: {
                            ...editor.stakeholders,
                            [stakeholder.key]: event.target.value,
                          },
                        })
                      }
                      rows={2}
                      placeholder={`How ${stakeholder.label.toLowerCase()} are affected...`}
                      className="rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={() => {
                  setEditor(null);
                  setIsNew(false);
                }}
                className="btn text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="btn-primary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save
              </button>
            </div>
          </div>
        )}

        <div className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-strong)]" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] text-left font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">
                    <th className="px-4 py-3">EIP</th>
                    <th className="px-4 py-3">Summary</th>
                    <th className="hidden px-4 py-3 md:table-cell">Headliner</th>
                    <th className="hidden px-4 py-3 lg:table-cell">Updated by</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filtered.map((curation) => (
                    <tr
                      key={curation.eip_number}
                      className="transition-colors hover:bg-[var(--surface-2)]"
                    >
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-[var(--brand-strong)]">
                        <Link href={`/eip/${curation.eip_number}`} className="hover:underline">
                          EIP-{curation.eip_number}
                        </Link>
                      </td>
                      <td className="max-w-md px-4 py-3 text-xs text-[var(--ink-muted)]">
                        <span className="line-clamp-2">
                          {curation.layman_summary || curation.layman_title || (
                            <span className="italic text-[var(--ink-faint)]">No summary</span>
                          )}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        {curation.headliner_of ? (
                          <span className="l-badge" data-token="final">
                            <Star className="h-3 w-3 fill-current" />
                            {curation.headliner_of}
                          </span>
                        ) : (
                          <span className="text-[var(--ink-faint)]">-</span>
                        )}
                      </td>
                      <td className="hidden px-4 py-3 font-mono text-[11px] text-[var(--ink-faint)] lg:table-cell">
                        {curation.updated_by ?? '-'}{' '}
                        <span>{curation.updated_at.slice(0, 10)}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditor(toEditorState(curation));
                              setIsNew(false);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="btn inline-flex h-8 w-8 items-center justify-center p-0"
                            title="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(curation.eip_number)}
                            disabled={deletingEip === curation.eip_number}
                            className="btn inline-flex h-8 w-8 items-center justify-center p-0 text-[#b91c1c] hover:border-[#b91c1c] disabled:opacity-50"
                            title="Delete"
                          >
                            {deletingEip === curation.eip_number ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-xs text-[var(--ink-muted)]">
                        <FileText className="mx-auto mb-2 h-6 w-6 text-[var(--ink-faint)]" />
                        No curations match your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
