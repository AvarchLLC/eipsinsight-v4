-- CreateTable
CREATE TABLE IF NOT EXISTS "featured_entries" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "platform_name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "external_url" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "image_url" TEXT,
    "author" TEXT,
    "published_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'draft',
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "featured_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "featured_entries_slug_key" ON "featured_entries"("slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "featured_entries_status_idx" ON "featured_entries"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "featured_entries_category_idx" ON "featured_entries"("category");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "featured_entries_published_at_idx" ON "featured_entries"("published_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "featured_entries_is_featured_display_order_idx" ON "featured_entries"("is_featured", "display_order");
