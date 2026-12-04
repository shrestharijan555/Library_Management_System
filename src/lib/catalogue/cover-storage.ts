// src/lib/catalogue/cover-storage.ts

export const BOOK_COVER_BUCKET = "book-covers";

const MANAGED_COVER_PATH_REGEX =
  /^covers\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

const PUBLIC_BUCKET_PREFIX = `/storage/v1/object/public/${BOOK_COVER_BUCKET}/`;

/**
 * Extracts the Supabase Storage object path (`covers/<uuid>.<ext>`) if and only if
 * `coverUrl` is a managed public object URL in this project's `book-covers` bucket.
 *
 * Returns `null` for external URLs, empty values, other buckets, mismatched origins,
 * or malformed/traversal paths so external or unrelated objects are never deleted.
 */
export function extractManagedBookCoverPath(
  coverUrl: string | null | undefined,
  supabaseUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL
): string | null {
  if (!coverUrl || typeof coverUrl !== "string") return null;
  const trimmed = coverUrl.trim();
  if (!trimmed) return null;

  let parsedCover: URL;
  try {
    parsedCover = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsedCover.protocol !== "https:" && parsedCover.protocol !== "http:") {
    return null;
  }

  // Require exact origin match with configured Supabase URL so externally hosted
  // covers (even on another Supabase project) are never treated as managed objects.
  if (supabaseUrl) {
    try {
      const parsedSupabase = new URL(supabaseUrl);
      if (parsedCover.origin !== parsedSupabase.origin) {
        return null;
      }
    } catch {
      return null;
    }
  } else {
    return null;
  }

  if (!parsedCover.pathname.startsWith(PUBLIC_BUCKET_PREFIX)) {
    return null;
  }

  let objectPath: string;
  try {
    objectPath = decodeURIComponent(
      parsedCover.pathname.slice(PUBLIC_BUCKET_PREFIX.length)
    );
  } catch {
    return null;
  }

  if (
    !objectPath ||
    objectPath.includes("..") ||
    objectPath.includes("\\") ||
    objectPath.startsWith("/")
  ) {
    return null;
  }

  if (!MANAGED_COVER_PATH_REGEX.test(objectPath)) {
    return null;
  }

  return objectPath;
}

export interface BookCoverCleanupDeps {
  countReferences: (coverUrl: string) => Promise<number>;
  removeFromStorage: (objectPath: string) => Promise<{ error?: unknown }>;
  supabaseUrl?: string;
}

export interface BookCoverCleanupResult {
  deleted: boolean;
  reason: "deleted" | "empty_or_external" | "still_referenced" | "storage_error";
  objectPath?: string;
}

/**
 * Safely deletes a superseded book cover from `book-covers` Storage.
 * - Ignores empty or externally hosted URLs.
 * - Verifies zero remaining book rows reference the URL before removing.
 * - Handles Storage or reference-check failures gracefully without throwing.
 */
export async function cleanupSupersededBookCover(
  coverUrl: string | null | undefined,
  deps: BookCoverCleanupDeps
): Promise<BookCoverCleanupResult> {
  const objectPath = extractManagedBookCoverPath(coverUrl, deps.supabaseUrl);
  if (!objectPath || !coverUrl) {
    return { deleted: false, reason: "empty_or_external" };
  }

  try {
    const refCount = await deps.countReferences(coverUrl);
    if (refCount > 0) {
      return { deleted: false, reason: "still_referenced", objectPath };
    }
  } catch (err) {
    console.warn("Book cover reference check failed; preserving storage object:", err);
    return { deleted: false, reason: "storage_error", objectPath };
  }

  try {
    const { error } = await deps.removeFromStorage(objectPath);
    if (error) {
      console.warn("Book cover storage deletion failed gracefully:", error);
      return { deleted: false, reason: "storage_error", objectPath };
    }
    return { deleted: true, reason: "deleted", objectPath };
  } catch (err) {
    console.warn("Book cover storage deletion threw gracefully:", err);
    return { deleted: false, reason: "storage_error", objectPath };
  }
}
