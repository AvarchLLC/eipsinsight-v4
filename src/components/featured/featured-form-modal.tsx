"use client";

import React, { useEffect, useState } from "react";
import { Eye, Loader2, Sparkles, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import {
  FEATURED_CATEGORIES,
  type FeaturedCategory,
  type FeaturedEntryDTO,
  type FeaturedStatus,
} from "@/lib/featured";
import { FeaturedCard } from "./featured-card";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  entry: FeaturedEntryDTO | null;
  onClose: () => void;
  onSaved: (entry: FeaturedEntryDTO, isNew: boolean) => void;
  onDeleted?: (id: string) => void;
}

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

export function FeaturedFormModal({ open, entry, onClose, onSaved, onDeleted }: Props) {
  const isEditing = Boolean(entry);

  const [title, setTitle] = useState("");
  const [platformName, setPlatformName] = useState("");
  const [description, setDescription] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [category, setCategory] = useState<FeaturedCategory>(FEATURED_CATEGORIES[0]);
  const [imageUrl, setImageUrl] = useState("");
  const [publishedAt, setPublishedAt] = useState("");
  const [author, setAuthor] = useState("");
  const [displayOrder, setDisplayOrder] = useState("0");
  const [isFeatured, setIsFeatured] = useState(false);
  const [status, setStatus] = useState<FeaturedStatus>("draft");

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setShowPreview(false);
    if (entry) {
      setTitle(entry.title);
      setPlatformName(entry.platformName);
      setDescription(entry.description);
      setExternalUrl(entry.externalUrl);
      setCategory(
        FEATURED_CATEGORIES.includes(entry.category as FeaturedCategory)
          ? (entry.category as FeaturedCategory)
          : FEATURED_CATEGORIES[0]
      );
      setImageUrl(entry.imageUrl ?? "");
      setPublishedAt(toDateInputValue(entry.publishedAt));
      setAuthor(entry.author ?? "");
      setDisplayOrder(String(entry.displayOrder ?? 0));
      setIsFeatured(Boolean(entry.isFeatured));
      setStatus(entry.status);
    } else {
      setTitle("");
      setPlatformName("");
      setDescription("");
      setExternalUrl("");
      setCategory(FEATURED_CATEGORIES[0]);
      setImageUrl("");
      setPublishedAt(new Date().toISOString().slice(0, 10));
      setAuthor("");
      setDisplayOrder("0");
      setIsFeatured(false);
      setStatus("published");
    }
  }, [open, entry]);

  if (!open) return null;

  const handleUploadImage = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/blog/upload-cover", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.error || "Image upload failed");
      }
      setImageUrl(json.url);
      toast.success("Image uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const payload = {
        title: title.trim(),
        platformName: platformName.trim(),
        description: description.trim(),
        externalUrl: externalUrl.trim(),
        category,
        imageUrl: imageUrl.trim() || null,
        author: author.trim() || null,
        publishedAt: publishedAt || null,
        displayOrder: Number(displayOrder) || 0,
        isFeatured,
        status,
      };

      const res = await fetch(
        isEditing && entry ? `/api/admin/featured/${entry.id}` : "/api/admin/featured",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const json = (await res.json()) as { entry?: FeaturedEntryDTO; error?: string };
      if (!res.ok || !json.entry) {
        throw new Error(json.error || "Failed to save entry");
      }

      toast.success(isEditing ? "Featured entry updated" : "Featured entry created");
      onSaved(json.entry, !isEditing);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save entry";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!entry || !onDeleted) return;
    if (!confirm(`Delete "${entry.title}"? This cannot be undone.`)) return;

    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/featured/${entry.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error || "Failed to delete entry");
      }
      toast.success("Featured entry deleted");
      onDeleted(entry.id);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete entry");
    } finally {
      setDeleting(false);
    }
  };

  const previewDto: FeaturedEntryDTO = {
    id: entry?.id ?? "preview",
    title: title.trim() || "Untitled Appearance",
    slug: entry?.slug ?? "preview",
    platformName: platformName.trim() || "Publication / Platform",
    description:
      description.trim() ||
      "A short summary of the article, podcast episode, talk, or ecosystem collaboration.",
    externalUrl: externalUrl.trim() || "https://eipsinsight.com",
    category,
    imageUrl: imageUrl.trim() || null,
    author: author.trim() || null,
    publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null,
    status,
    isFeatured,
    displayOrder: Number(displayOrder) || 0,
    createdBy: entry?.createdBy ?? null,
    updatedBy: entry?.updatedBy ?? null,
    createdAt: entry?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--brand-strong)]">
              Featured Management
            </p>
            <h2 className="font-serif text-xl font-bold text-[var(--ink)]">
              {isEditing ? "Edit Featured Entry" : "New Featured Entry"}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs transition-colors cursor-pointer",
                showPreview
                  ? "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand-strong)]"
                  : "border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
              )}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{showPreview ? "Back to Form" : "Preview"}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {showPreview ? (
          <div className="flex-1 overflow-y-auto bg-[var(--surface-2)]/40 p-6">
            <div className="mx-auto max-w-sm">
              <p className="mb-3 font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                Card Preview
              </p>
              <FeaturedCard entry={previewDto} preview />
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6">
            {error && (
              <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Tracking Ethereum Governance & EIP Velocity"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Platform / Publication *
                </label>
                <input
                  type="text"
                  required
                  value={platformName}
                  onChange={(e) => setPlatformName(e.target.value)}
                  placeholder="e.g. EtherWorld, Bankless, ETHGlobal"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Category *
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as FeaturedCategory)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                >
                  {FEATURED_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  External URL *
                </label>
                <input
                  type="url"
                  required
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Short Description *
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Brief editorial summary of this mention or appearance..."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              {/* Thumbnail / Logo Upload */}
              <div className="sm:col-span-2">
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Thumbnail / Publication Logo
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--ink)] hover:border-[var(--ink)]">
                    {uploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>{uploading ? "Uploading…" : "Upload Image"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadImage(file);
                      }}
                    />
                  </label>

                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="Or paste image URL (https://...)"
                    className="min-w-[220px] flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                  />

                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl("")}
                      className="rounded-lg border border-[var(--border)] px-2.5 py-2 font-mono text-xs text-[var(--ink-muted)] hover:text-rose-500 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {imageUrl && (
                  <div className="mt-2 flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl}
                      alt="Thumbnail preview"
                      className="h-14 w-24 rounded-md border border-[var(--border)] object-cover"
                    />
                    <span className="truncate font-mono text-[11px] text-[var(--ink-muted)]">
                      {imageUrl}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Publication Date
                </label>
                <input
                  type="date"
                  value={publishedAt}
                  onChange={(e) => setPublishedAt(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Author / Contributor
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Display Order
                </label>
                <input
                  type="number"
                  value={displayOrder}
                  onChange={(e) => setDisplayOrder(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Status *
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as FeaturedStatus)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--brand)]"
                >
                  <option value="draft">Draft (Hidden from public)</option>
                  <option value="published">Published (Live on /featured)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand)]"
                  />
                  <Sparkles className="h-4 w-4 text-[var(--brand-strong)]" />
                  <span className="text-xs font-medium text-[var(--ink)]">
                    Mark as Featured / Highlighted (pinned first with Featured badge)
                  </span>
                </label>
              </div>
            </div>

            {/* Footer */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <div>
                {isEditing && onDeleted && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={deleting || saving}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                  >
                    {deleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>Delete</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[var(--border)] px-4 py-2 font-mono text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink)] px-4 py-2 font-mono text-xs font-semibold text-[var(--surface)] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{isEditing ? "Save Changes" : "Create Entry"}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
