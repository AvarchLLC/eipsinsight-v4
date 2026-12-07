import * as z from "zod";
import type { FeaturedEntry } from "@/generated/prisma/client";

export const FEATURED_CATEGORIES = [
  "Publications & Media",
  "Articles & Interviews",
  "Podcasts",
  "Events & Conferences",
  "Community & Collaborations",
  "Newsletters",
  "Other",
] as const;

export type FeaturedCategory = (typeof FEATURED_CATEGORIES)[number];

export const FEATURED_STATUSES = ["draft", "published"] as const;
export type FeaturedStatus = (typeof FEATURED_STATUSES)[number];

export const LINKEDIN_NEWSLETTER_URL = "https://www.linkedin.com/build-relation/newsletter-follow?entityUrn=7534606048914137088";

export interface FeaturedEntryDTO {
  id: string;
  title: string;
  slug: string;
  platformName: string;
  description: string;
  externalUrl: string;
  category: string;
  imageUrl: string | null;
  author: string | null;
  publishedAt: string | null;
  status: FeaturedStatus;
  isFeatured: boolean;
  displayOrder: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export function serializeFeaturedEntry(entry: FeaturedEntry): FeaturedEntryDTO {
  return {
    id: entry.id,
    title: entry.title,
    slug: entry.slug,
    platformName: entry.platformName,
    description: entry.description,
    externalUrl: entry.externalUrl,
    category: entry.category,
    imageUrl: entry.imageUrl,
    author: entry.author,
    publishedAt: entry.publishedAt ? entry.publishedAt.toISOString() : null,
    status: entry.status === "published" ? "published" : "draft",
    isFeatured: entry.isFeatured,
    displayOrder: entry.displayOrder,
    createdBy: entry.createdBy,
    updatedBy: entry.updatedBy,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
}

export function sanitizeText(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return base || `featured-${Date.now()}`;
}

const httpUrlSchema = z
  .string()
  .trim()
  .min(1, "URL is required")
  .max(2048, "URL is too long")
  .refine(isValidHttpUrl, "Must be a valid http:// or https:// URL");

const optionalHttpUrlSchema = z
  .union([
    z
      .string()
      .trim()
      .max(2048, "Image URL is too long")
      .refine((v) => v === "" || isValidHttpUrl(v), "Must be a valid http:// or https:// URL"),
    z.null(),
  ])
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null));

const optionalDateSchema = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((v, ctx) => {
    if (!v || v === "") return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid publication date" });
      return z.NEVER;
    }
    return d;
  });

export const createFeaturedSchema = z.object({
  title: z.string().transform(sanitizeText).pipe(z.string().min(1, "Title is required").max(200)),
  platformName: z
    .string()
    .transform(sanitizeText)
    .pipe(z.string().min(1, "Platform / publication name is required").max(120)),
  description: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1, "Description is required").max(1000)),
  externalUrl: httpUrlSchema,
  category: z.enum(FEATURED_CATEGORIES),
  imageUrl: optionalHttpUrlSchema,
  author: z
    .union([z.string().transform(sanitizeText), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v.slice(0, 120) : null)),
  publishedAt: optionalDateSchema,
  displayOrder: z.coerce.number().int().min(-9999).max(99999).optional().default(0),
  isFeatured: z.boolean().optional().default(false),
  status: z.enum(FEATURED_STATUSES).optional().default("draft"),
});

export const updateFeaturedSchema = createFeaturedSchema.partial();
