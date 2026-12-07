"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { InlineBrandLoader } from "@/components/inline-brand-loader";
import { PageHead } from "@/components/ledger/page-head";
import {
  Plus,
  Pencil,
  Trash2,
  Loader2,
  FileText,
  Eye,
  EyeOff,
  UserPlus,
  UserMinus,
  Users,
  Search,
  Linkedin,
  Twitter,
  Facebook,
  Send,
  Video,
  ArrowUp,
  ArrowDown,
  Film,
  ExternalLink,
} from "lucide-react";
import { client } from "@/lib/orpc";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type BlogPost = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImage: string | null;
  published: boolean;
  createdAt: Date | string;
  author: { id: string; name: string; image: string | null };
};

type EditorUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  blog_editor_profile: {
    linkedin: string | null;
    x: string | null;
    facebook: string | null;
    telegram: string | null;
    bio: string | null;
  } | null;
};

type VideoItem = {
  id: string;
  youtubeUrl: string;
  youtubeVideoId: string;
  title: string;
  description: string | null;
  thumbnail: string | null;
  published: boolean;
  displayOrder: number;
  createdAt: Date | string;
  updatedAt: Date | string;
};

type AdminTab = "blogs" | "editors" | "videos";
type BlogFilter = "all" | "published" | "draft";

const ADMIN_TABS: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "blogs", label: "Blogs", icon: FileText },
  { id: "editors", label: "Editors", icon: Users },
  { id: "videos", label: "Videos", icon: Film },
];

function AdminPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: AdminTab =
    tabParam === "editors" || tabParam === "videos" ? tabParam : "blogs";

  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [blogsLoading, setBlogsLoading] = useState(true);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [blogSearch, setBlogSearch] = useState("");
  const [blogFilter, setBlogFilter] = useState<BlogFilter>("all");

  const [editors, setEditors] = useState<EditorUser[]>([]);
  const [editorsLoading, setEditorsLoading] = useState(true);
  const [searchEmail, setSearchEmail] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<{ id: string; name: string; email: string; image: string | null; role: string }>
  >([]);
  const [searching, setSearching] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Array<{ id: string; slug: string; name: string }>>([]);
  const [newCatName, setNewCatName] = useState("");
  const [newCatSlug, setNewCatSlug] = useState("");
  const [creatingCat, setCreatingCat] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [videosLoading, setVideosLoading] = useState(true);
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  const fetchPosts = () => {
    setBlogsLoading(true);
    client.blog
      .list({ publishedOnly: false, limit: 100 })
      .then((res) => setPosts(res.posts))
      .catch(() => setPosts([]))
      .finally(() => setBlogsLoading(false));
  };

  const fetchEditors = () => {
    setEditorsLoading(true);
    client.blog
      .listEditors()
      .then((data) => {
        setEditors(data);
        setIsAdmin(true);
      })
      .catch(() => {
        setEditors([]);
        setIsAdmin(false);
      })
      .finally(() => setEditorsLoading(false));
  };

  const fetchVideos = () => {
    setVideosLoading(true);
    client.video
      .list({ publishedOnly: false, limit: 100 })
      .then((res) => setVideos(res.videos as VideoItem[]))
      .catch(() => setVideos([]))
      .finally(() => setVideosLoading(false));
  };

  useEffect(() => {
    fetchPosts();
    fetchEditors();
    fetchVideos();
    client.blog.listCategories().then(setCategories).catch(() => []);
  }, []);

  const switchTab = (tab: AdminTab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    router.replace(`/admin?${params.toString()}`, { scroll: false });
  };

  const filteredPosts = useMemo(() => {
    const q = blogSearch.trim().toLowerCase();
    return posts.filter((post) => {
      if (blogFilter === "published" && !post.published) return false;
      if (blogFilter === "draft" && post.published) return false;
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        post.slug.toLowerCase().includes(q) ||
        post.author.name.toLowerCase().includes(q)
      );
    });
  }, [posts, blogSearch, blogFilter]);

  const publishedCount = useMemo(
    () => posts.filter((p) => p.published).length,
    [posts]
  );

  const handleDeletePost = async (id: string) => {
    if (!confirm("Delete this blog post?")) return;
    setDeletingPostId(id);
    try {
      await client.blog.delete({ id });
      setPosts((p) => p.filter((x) => x.id !== id));
      toast.success("Blog post deleted");
    } catch {
      toast.error("Failed to delete blog post");
    } finally {
      setDeletingPostId(null);
    }
  };

  const handleCreateCategory = async () => {
    if (!newCatName.trim()) return;
    const slug =
      newCatSlug.trim() ||
      newCatName
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9-]/g, "");
    if (!slug) return;
    setCreatingCat(true);
    setEditorError(null);
    try {
      await client.blog.createCategory({
        slug,
        name: newCatName.trim(),
      });
      setNewCatName("");
      setNewCatSlug("");
      client.blog.listCategories().then(setCategories);
      toast.success("Category created", {
        description: `${newCatName.trim()} has been added.`,
      });
    } catch (e: unknown) {
      const msg =
        e && typeof e === "object" && "message" in e
          ? String((e as { message: string }).message)
          : "Failed to create category";
      setEditorError(msg);
      toast.error("Failed to create category", { description: msg });
    } finally {
      setCreatingCat(false);
    }
  };

  const handleSearch = async () => {
    if (!searchEmail.trim()) return;
    setSearching(true);
    setEditorError(null);
    try {
      const users = await client.blog.searchUsers({ email: searchEmail.trim() });
      setSearchResults(users);
    } catch {
      setEditorError("Search failed");
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleAddEditor = async (userId: string) => {
    const user = searchResults.find((u) => u.id === userId);
    setAddingId(userId);
    setEditorError(null);
    try {
      await client.blog.addEditor({ userId });
      fetchEditors();
      setSearchResults((prev) => prev.filter((u) => u.id !== userId));
      toast.success("Editor added", {
        description: user
          ? `${user.name} can now create and edit blog posts. An email has been sent.`
          : "An email notification has been sent.",
      });
    } catch (e: unknown) {
      const msg =
        e && typeof e === "object" && "message" in e
          ? String((e as { message: string }).message)
          : "Failed to add editor";
      setEditorError(msg);
      toast.error("Failed to add editor", { description: msg });
    } finally {
      setAddingId(null);
    }
  };

  const handleRemoveEditor = async (userId: string) => {
    if (
      !confirm(
        "Remove this user's editor access? They will no longer be able to create or edit blog posts."
      )
    )
      return;
    const user = editors.find((e) => e.id === userId);
    setRemovingId(userId);
    setEditorError(null);
    try {
      await client.blog.removeEditor({ userId });
      fetchEditors();
      toast.success("Editor removed", {
        description: user
          ? `${user.name} no longer has access to create or edit blog posts.`
          : "Editor access has been removed.",
      });
    } catch (e: unknown) {
      const msg =
        e && typeof e === "object" && "message" in e
          ? String((e as { message: string }).message)
          : "Failed to remove editor";
      setEditorError(msg);
      toast.error("Failed to remove editor", { description: msg });
    } finally {
      setRemovingId(null);
    }
  };

  const handleDeleteVideo = async (id: string) => {
    if (!confirm("Delete this video?")) return;
    setDeletingVideoId(id);
    try {
      await client.video.delete({ id });
      setVideos((v) => v.filter((x) => x.id !== id));
      toast.success("Video deleted");
    } catch {
      toast.error("Failed to delete video");
    } finally {
      setDeletingVideoId(null);
    }
  };

  const moveVideo = async (index: number, direction: "up" | "down") => {
    if (
      (direction === "up" && index === 0) ||
      (direction === "down" && index === videos.length - 1)
    )
      return;

    const newVideos = [...videos];
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    [newVideos[index], newVideos[targetIndex]] = [
      newVideos[targetIndex],
      newVideos[index],
    ];

    setVideos(newVideos);
    setReordering(true);

    try {
      await client.video.reorder({
        videoIds: newVideos.map((v) => v.id),
      });
      toast.success("Video order updated");
    } catch {
      toast.error("Failed to reorder videos");
      fetchVideos();
    } finally {
      setReordering(false);
    }
  };

  return (
    <div className="pb-16">
      <PageHead
        eyebrow="Admin · Console"
        title={<>Editorial &amp; Content Console</>}
        lead="Operate publishing, editor access, and video inventory from one ruled control surface."
      >
        <div className="grid w-full grid-cols-3 divide-x divide-[var(--border)] border border-[var(--border)] bg-[var(--paper)]">
          <div className="px-4 py-3">
            <div className="eyebrow">Posts</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="t-figure text-2xl sm:text-3xl">{posts.length}</span>
              <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                {publishedCount} published
              </span>
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="eyebrow">Editors</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="t-figure text-2xl sm:text-3xl">{editors.length}</span>
              <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                active seats
              </span>
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="eyebrow">Videos</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="t-figure text-2xl sm:text-3xl">{videos.length}</span>
              <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                in library
              </span>
            </div>
          </div>
        </div>
      </PageHead>

      <div className="wrap py-6 sm:py-8">
        {/* Section Tab Bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
          <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--surface)] p-1">
            {ADMIN_TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    selected
                      ? "bg-[var(--ink)] text-[var(--paper)]"
                      : "text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === "blogs" && (
            <Link
              href="/admin/blogs/new"
              className="btn-primary inline-flex items-center gap-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              New Post
            </Link>
          )}
          {activeTab === "videos" && (
            <Link
              href="/admin/videos/new"
              className="btn-primary inline-flex items-center gap-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add New Video
            </Link>
          )}
        </div>

        {/* BLOGS TAB */}
        {activeTab === "blogs" && (
          <section className="rounded-md border border-[var(--border)] bg-[var(--surface)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
              <div>
                <h2 className="t-h2 text-xl">Manage Blogs</h2>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  Create, edit, and publish Journal articles.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-faint)]" />
                  <input
                    type="search"
                    value={blogSearch}
                    onChange={(e) => setBlogSearch(e.target.value)}
                    placeholder="Filter posts..."
                    className="h-8 w-48 rounded border border-[var(--border-strong)] bg-[var(--surface)] pl-8 pr-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none sm:w-56"
                  />
                </div>
                <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
                  {(["all", "published", "draft"] as BlogFilter[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setBlogFilter(f)}
                      className={cn(
                        "rounded px-2.5 py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer",
                        blogFilter === f
                          ? "bg-[var(--ink)] text-[var(--paper)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                      )}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {blogsLoading ? (
              <div className="flex items-center justify-center py-12">
                <InlineBrandLoader size="md" label="Loading posts..." />
              </div>
            ) : filteredPosts.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <FileText className="mx-auto mb-3 h-10 w-10 text-[var(--ink-faint)]" />
                <h3 className="t-h3 text-lg">
                  {posts.length === 0 ? "No blog posts yet" : "No matching posts"}
                </h3>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  {posts.length === 0
                    ? "Create the first editorial post to publish on The Journal."
                    : "Try clearing the search query or status filter."}
                </p>
                {posts.length === 0 && (
                  <Link
                    href="/admin/blogs/new"
                    className="btn-primary mt-4 inline-flex items-center gap-1.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create first post
                  </Link>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {filteredPosts.map((post) => (
                  <div
                    key={post.id}
                    className="flex flex-wrap items-center gap-4 px-5 py-3.5 transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded border border-[var(--border)] bg-[var(--surface-2)]">
                      {post.coverImage ? (
                        <Image
                          src={post.coverImage}
                          alt=""
                          fill
                          className="object-cover"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <FileText className="h-5 w-5 text-[var(--ink-faint)]" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/admin/blogs/${post.id}/edit`}
                        className="block truncate text-sm font-semibold text-[var(--ink)] hover:text-[var(--brand-strong)]"
                      >
                        {post.title}
                      </Link>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--ink-faint)]">
                        /blogs/{post.slug} · {post.author.name} ·{" "}
                        {new Date(post.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className="l-badge"
                        data-token={post.published ? "final" : "draft"}
                      >
                        {post.published ? (
                          <Eye className="h-3 w-3" />
                        ) : (
                          <EyeOff className="h-3 w-3" />
                        )}
                        {post.published ? "Published" : "Draft"}
                      </span>

                      {post.published && (
                        <Link
                          href={`/blogs/${post.slug}`}
                          target="_blank"
                          className="btn inline-flex h-8 w-8 items-center justify-center p-0"
                          title="View live post"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}

                      <Link
                        href={`/admin/blogs/${post.id}/edit`}
                        className="btn inline-flex h-8 w-8 items-center justify-center p-0"
                        title="Edit post"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>

                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        disabled={deletingPostId === post.id}
                        className="btn inline-flex h-8 w-8 items-center justify-center p-0 text-[#b91c1c] hover:border-[#b91c1c] disabled:opacity-50"
                        title="Delete post"
                      >
                        {deletingPostId === post.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* EDITORS TAB */}
        {activeTab === "editors" && (
          <div className="space-y-6">
            {isAdmin === false && (
              <div className="rounded-md border border-[#b45309] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--ink)]">
                Only admins can manage editors.{" "}
                <button
                  type="button"
                  onClick={() => switchTab("blogs")}
                  className="font-semibold text-[var(--brand-strong)] underline hover:no-underline cursor-pointer"
                >
                  Go to Manage Blogs
                </button>
              </div>
            )}
            {editorError && (
              <div className="rounded-md border border-[#b91c1c] bg-[var(--surface)] px-4 py-3 text-xs text-[#b91c1c]">
                {editorError}
              </div>
            )}

            {isAdmin !== false && (
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="border-b border-[var(--border)] pb-3">
                    <h2 className="t-h3 flex items-center gap-2">
                      <UserPlus className="h-4 w-4 text-[var(--brand-strong)]" />
                      Add Editor
                    </h2>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      Search by email to grant editor access to an existing account.
                    </p>
                  </div>

                  <div className="mt-4 flex gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-faint)]" />
                      <input
                        type="email"
                        value={searchEmail}
                        onChange={(e) => setSearchEmail(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                        placeholder="user@example.com"
                        className="h-9 w-full rounded border border-[var(--border-strong)] bg-[var(--surface)] pl-8 pr-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleSearch}
                      disabled={searching || !searchEmail.trim()}
                      className="btn-primary inline-flex h-9 items-center gap-1.5 text-xs disabled:opacity-50"
                    >
                      {searching ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Search className="h-3.5 w-3.5" />
                      )}
                      Search
                    </button>
                  </div>

                  {searchResults.length > 0 && (
                    <div className="mt-4 divide-y divide-[var(--border)] rounded border border-[var(--border)]">
                      {searchResults.map((u) => {
                        const isEditor = editors.some((e) => e.id === u.id);
                        return (
                          <div
                            key={u.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-2)]">
                                {u.image ? (
                                  <Image src={u.image} alt="" fill className="object-cover" unoptimized />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center font-mono text-xs font-semibold text-[var(--ink-muted)]">
                                    {u.name.charAt(0).toUpperCase()}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-[var(--ink)]">
                                  {u.name}
                                </p>
                                <p className="truncate font-mono text-[11px] text-[var(--ink-faint)]">
                                  {u.email}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAddEditor(u.id)}
                              disabled={isEditor || addingId === u.id}
                              className="btn inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
                            >
                              {addingId === u.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <UserPlus className="h-3.5 w-3.5" />
                              )}
                              {isEditor ? "Already editor" : "Add editor"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="border-b border-[var(--border)] pb-3">
                    <h2 className="t-h3">Blog Categories</h2>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      Taxonomy labels available in the blog composer.
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {categories.map((c) => (
                      <span
                        key={c.id}
                        className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink)]"
                      >
                        {c.name}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 flex gap-2">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => {
                        setNewCatName(e.target.value);
                        if (!newCatSlug)
                          setNewCatSlug(
                            e.target.value
                              .toLowerCase()
                              .replace(/\s+/g, "-")
                              .replace(/[^a-z0-9-]/g, "")
                          );
                      }}
                      placeholder="Category name"
                      className="h-9 flex-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newCatSlug}
                      onChange={(e) => setNewCatSlug(e.target.value)}
                      placeholder="slug"
                      className="h-9 w-28 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--ink)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCreateCategory}
                      disabled={creatingCat || !newCatName.trim()}
                      className="btn-primary h-9 px-3.5 text-xs disabled:opacity-50"
                    >
                      {creatingCat ? "..." : "Add"}
                    </button>
                  </div>
                </section>
              </div>
            )}

            <section className="rounded-md border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
                <div>
                  <h2 className="t-h2 text-xl">Current Editors ({editors.length})</h2>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    Users authorized to create, edit, and publish articles.
                  </p>
                </div>
              </div>

              {editorsLoading ? (
                <div className="flex justify-center py-12">
                  <InlineBrandLoader size="md" label="Loading editors..." />
                </div>
              ) : editors.length === 0 ? (
                <p className="py-10 text-center text-xs text-[var(--ink-muted)]">
                  No editors yet. Search and add users above to grant blog editing access.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {editors.map((e) => (
                    <div
                      key={e.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-2)]">
                          {e.image ? (
                            <Image src={e.image} alt="" fill className="object-cover" unoptimized />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center font-mono text-sm font-semibold text-[var(--ink-muted)]">
                              {e.name.charAt(0).toUpperCase()}
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-semibold text-[var(--ink)]">
                              {e.name}
                            </p>
                            <span
                              className="l-badge"
                              data-token={e.role === "admin" ? "review" : "interface"}
                            >
                              {e.role}
                            </span>
                          </div>
                          <p className="truncate font-mono text-[11px] text-[var(--ink-faint)]">
                            {e.email}
                          </p>
                          {e.blog_editor_profile && (
                            <div className="mt-1.5 flex items-center gap-2.5">
                              {e.blog_editor_profile.linkedin && (
                                <a
                                  href={e.blog_editor_profile.linkedin}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[var(--ink-faint)] hover:text-[var(--brand-strong)]"
                                  title="LinkedIn"
                                >
                                  <Linkedin className="h-3.5 w-3.5" />
                                </a>
                              )}
                              {e.blog_editor_profile.x && (
                                <a
                                  href={e.blog_editor_profile.x}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[var(--ink-faint)] hover:text-[var(--brand-strong)]"
                                  title="X"
                                >
                                  <Twitter className="h-3.5 w-3.5" />
                                </a>
                              )}
                              {e.blog_editor_profile.facebook && (
                                <a
                                  href={e.blog_editor_profile.facebook}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[var(--ink-faint)] hover:text-[var(--brand-strong)]"
                                  title="Facebook"
                                >
                                  <Facebook className="h-3.5 w-3.5" />
                                </a>
                              )}
                              {e.blog_editor_profile.telegram && (
                                <a
                                  href={`https://t.me/${e.blog_editor_profile.telegram.replace(/^@/, "")}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[var(--ink-faint)] hover:text-[var(--brand-strong)]"
                                  title="Telegram"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {e.role !== "admin" && (
                        <button
                          type="button"
                          onClick={() => handleRemoveEditor(e.id)}
                          disabled={removingId === e.id}
                          className="btn inline-flex items-center gap-1.5 text-xs text-[#b91c1c] hover:border-[#b91c1c] disabled:opacity-50"
                        >
                          {removingId === e.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <UserMinus className="h-3.5 w-3.5" />
                          )}
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* VIDEOS TAB */}
        {activeTab === "videos" && (
          <section className="rounded-md border border-[var(--border)] bg-[var(--surface)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
              <div>
                <h2 className="t-h2 text-xl">Manage Videos</h2>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  Create, edit, and order curated protocol videos ({videos.length} total).
                </p>
              </div>
            </div>

            {videosLoading ? (
              <div className="flex items-center justify-center py-12">
                <InlineBrandLoader size="md" label="Loading videos..." />
              </div>
            ) : videos.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <Video className="mx-auto mb-3 h-10 w-10 text-[var(--ink-faint)]" />
                <h3 className="t-h3 text-lg">No Videos Yet</h3>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Start building the video library by adding your first video.
                </p>
                <Link
                  href="/admin/videos/new"
                  className="btn-primary mt-4 inline-flex items-center gap-1.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add First Video
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {videos.map((video, index) => (
                  <div
                    key={video.id}
                    className="flex flex-wrap items-center gap-4 px-5 py-3.5 transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex flex-col gap-0.5">
                        <button
                          type="button"
                          onClick={() => moveVideo(index, "up")}
                          disabled={index === 0 || reordering}
                          className="btn inline-flex h-6 w-6 items-center justify-center p-0 disabled:opacity-30"
                          title="Move up"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveVideo(index, "down")}
                          disabled={index === videos.length - 1 || reordering}
                          className="btn inline-flex h-6 w-6 items-center justify-center p-0 disabled:opacity-30"
                          title="Move down"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded border border-[var(--border)] bg-[var(--surface-2)]">
                        <Image
                          src={
                            video.thumbnail ??
                            `https://img.youtube.com/vi/${video.youtubeVideoId}/hqdefault.jpg`
                          }
                          alt={video.title}
                          fill
                          className="object-cover"
                          sizes="112px"
                        />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold text-[var(--ink)]">
                        {video.title}
                      </h3>
                      {video.description && (
                        <p className="mt-0.5 line-clamp-1 text-xs text-[var(--ink-muted)]">
                          {video.description}
                        </p>
                      )}
                      <p className="mt-1 font-mono text-[11px] text-[var(--ink-faint)]">
                        Order #{video.displayOrder} ·{" "}
                        {new Date(video.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className="l-badge"
                        data-token={video.published ? "final" : "draft"}
                      >
                        {video.published ? (
                          <Eye className="h-3 w-3" />
                        ) : (
                          <EyeOff className="h-3 w-3" />
                        )}
                        {video.published ? "Published" : "Draft"}
                      </span>

                      <Link
                        href={`/admin/videos/${video.id}/edit`}
                        className="btn inline-flex h-8 w-8 items-center justify-center p-0"
                        title="Edit video"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>

                      <button
                        type="button"
                        onClick={() => handleDeleteVideo(video.id)}
                        disabled={deletingVideoId === video.id}
                        className="btn inline-flex h-8 w-8 items-center justify-center p-0 text-[#b91c1c] hover:border-[#b91c1c] disabled:opacity-50"
                        title="Delete video"
                      >
                        {deletingVideoId === video.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <InlineBrandLoader size="md" label="Loading admin console..." />
        </div>
      }
    >
      <AdminPageContent />
    </Suspense>
  );
}
