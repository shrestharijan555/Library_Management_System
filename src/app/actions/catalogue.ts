"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, and, ne, count } from "drizzle-orm";
import { db } from "@/db";
import {
  books,
  bookAuthors,
  bookCopies,
  authors,
  categories,
  publishers,
  loans,
} from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { hasPermission, PERMISSIONS } from "@/config/roles";
import { bookFormSchema } from "@/lib/catalogue/validation";
import { logAudit } from "@/lib/audit/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateAvatarUpload } from "@/lib/profile/avatar";
import {
  BOOK_COVER_BUCKET,
  cleanupSupersededBookCover,
} from "@/lib/catalogue/cover-storage";
import { randomUUID } from "node:crypto";

/**
 * Safely deletes a managed `book-covers` Storage object only when no book in the
 * database references it. Never throws so database operations remain unaffected.
 */
async function safeCleanupBookCover(coverUrl: string | null | undefined): Promise<void> {
  if (!coverUrl) return;
  const supabase = createAdminClient();
  if (!supabase) return;

  await cleanupSupersededBookCover(coverUrl, {
    countReferences: async (url) => {
      const [row] = await db
        .select({ value: count() })
        .from(books)
        .where(eq(books.coverImageUrl, url));
      return Number(row?.value ?? 0);
    },
    removeFromStorage: async (objectPath) => {
      const { error } = await supabase.storage
        .from(BOOK_COVER_BUCKET)
        .remove([objectPath]);
      return { error };
    },
  });
}

export interface CatalogueActionResult {
  success?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  bookId?: string;
}

/**
 * Creates a new book in the catalogue along with authors and initial inventory copies.
 * Enforces `catalogue:create` permission.
 */
export async function createBookAction(
  _prevState: CatalogueActionResult | null,
  formData: FormData
): Promise<CatalogueActionResult> {
  const session = await requireAuthUser();

  if (!hasPermission(session.appUser.role, PERMISSIONS.CREATE_BOOK)) {
    return { error: "Unauthorized. You do not have permission to add catalogue items." };
  }

  // Extract raw form entries
  const rawAuthorIds = formData.getAll("authorIds").map((id) => id.toString()).filter(Boolean);
  const newAuthorName = formData.get("newAuthorName")?.toString().trim();
  const newCategoryName = formData.get("newCategoryName")?.toString().trim();
  const newPublisherName = formData.get("newPublisherName")?.toString().trim();

  let categoryId = formData.get("categoryId")?.toString() || null;
  let publisherId = formData.get("publisherId")?.toString() || null;

  // Handle on-the-fly Category creation if specified
  if (newCategoryName) {
    try {
      const slug = newCategoryName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const [insertedCategory] = await db
        .insert(categories)
        .values({
          name: newCategoryName,
          slug: slug || `cat-${Date.now()}`,
        })
        .onConflictDoNothing()
        .returning();

      if (insertedCategory) {
        categoryId = insertedCategory.id;
      } else {
        const existingCat = await db.query.categories.findFirst({
          where: eq(categories.name, newCategoryName),
        });
        if (existingCat) categoryId = existingCat.id;
      }
    } catch (err) {
      console.error("Failed to create category:", err);
    }
  }

  // Handle on-the-fly Publisher creation if specified
  if (newPublisherName) {
    try {
      const [insertedPublisher] = await db
        .insert(publishers)
        .values({
          name: newPublisherName,
        })
        .onConflictDoNothing()
        .returning();

      if (insertedPublisher) {
        publisherId = insertedPublisher.id;
      } else {
        const existingPub = await db.query.publishers.findFirst({
          where: eq(publishers.name, newPublisherName),
        });
        if (existingPub) publisherId = existingPub.id;
      }
    } catch (err) {
      console.error("Failed to create publisher:", err);
    }
  }

  // Handle on-the-fly Author creation if specified
  const authorIds = [...rawAuthorIds];
  if (newAuthorName) {
    try {
      const [insertedAuthor] = await db
        .insert(authors)
        .values({
          name: newAuthorName,
        })
        .returning();

      if (insertedAuthor) {
        authorIds.push(insertedAuthor.id);
      }
    } catch (err) {
      console.error("Failed to create author:", err);
    }
  }

  const rawData = {
    title: formData.get("title")?.toString().trim() ?? "",
    subtitle: formData.get("subtitle")?.toString().trim() ?? "",
    isbn: formData.get("isbn")?.toString().trim().toUpperCase() ?? "",
    description: formData.get("description")?.toString().trim() ?? "",
    coverImageUrl: formData.get("coverImageUrl")?.toString().trim() ?? "",
    edition: formData.get("edition")?.toString().trim() ?? "",
    publishYear: formData.get("publishYear")?.toString() || null,
    pages: formData.get("pages")?.toString() || null,
    language: formData.get("language")?.toString().trim() || "English",
    categoryId: categoryId || undefined,
    publisherId: publisherId || undefined,
    callNumber: formData.get("callNumber")?.toString().trim() ?? "",
    authorIds: authorIds,
    initialCopies: formData.get("initialCopies")?.toString() || "1",
    shelfLocation: formData.get("shelfLocation")?.toString().trim() || "General Stacks",
  };

  const validation = bookFormSchema.safeParse(rawData);

  if (!validation.success) {
    return {
      fieldErrors: validation.error.flatten().fieldErrors,
    };
  }

  const data = validation.data;

  const cleanIsbn = data.isbn?.trim() || null;

  // Verify unique ISBN if provided
  if (cleanIsbn) {
    const existingIsbn = await db.query.books.findFirst({
      where: eq(books.isbn, cleanIsbn),
    });

    if (existingIsbn) {
      return {
        fieldErrors: {
          isbn: ["This ISBN is already registered for another book in the catalogue."],
        },
      };
    }
  }

  let createdBookId: string;

  try {
    const initialCopiesCount = data.initialCopies || 0;

    // 1. Insert book record
    const [newBook] = await db
      .insert(books)
      .values({
        title: data.title,
        subtitle: data.subtitle || null,
        isbn: cleanIsbn,
        description: data.description || null,
        coverImageUrl: data.coverImageUrl || null,
        edition: data.edition || null,
        publishYear: data.publishYear || null,
        pages: data.pages || null,
        language: data.language,
        categoryId: data.categoryId || null,
        publisherId: data.publisherId || null,
        callNumber: data.callNumber || null,
        totalCopies: initialCopiesCount,
        availableCopies: initialCopiesCount,
      })
      .returning();

    createdBookId = newBook.id;

    // 2. Link authors
    if (data.authorIds.length > 0) {
      await db.insert(bookAuthors).values(
        data.authorIds.map((authorId) => ({
          bookId: newBook.id,
          authorId,
        }))
      );
    }

    // 3. Generate physical copies if requested (barcodes optional; do not invent barcodes)
    if (initialCopiesCount > 0) {
      const rawBarcodes = formData
        .getAll("copyBarcodes")
        .map((b) => b.toString().trim())
        .filter(Boolean);

      const copyValues = Array.from({ length: initialCopiesCount }).map((_, index) => ({
        bookId: newBook.id,
        barcode: rawBarcodes[index] || null,
        shelfLocation: data.shelfLocation || "General Stacks",
        status: "available" as const,
      }));

      await db.insert(bookCopies).values(copyValues);
    }

    await logAudit(db, {
      userId: session.appUser.id,
      action: "book_created",
      entityType: "book",
      entityId: createdBookId,
      details: {
        title: data.title,
        isbn: data.isbn,
        initialCopies: initialCopiesCount,
        callNumber: data.callNumber,
      },
    });
  } catch (err) {
    console.error("Error creating book:", err);
    return {
      error: "An unexpected error occurred while saving the book. Please try again.",
    };
  }

  revalidatePath("/catalogue");
  revalidatePath("/dashboard");
  redirect(`/catalogue/${createdBookId}`);
}

/**
 * Updates an existing book in the catalogue.
 * Enforces `catalogue:update` permission.
 */
export async function updateBookAction(
  bookId: string,
  _prevState: CatalogueActionResult | null,
  formData: FormData
): Promise<CatalogueActionResult> {
  const session = await requireAuthUser();

  if (!hasPermission(session.appUser.role, PERMISSIONS.UPDATE_BOOK)) {
    return { error: "Unauthorized. You do not have permission to update catalogue items." };
  }

  const rawAuthorIds = formData.getAll("authorIds").map((id) => id.toString()).filter(Boolean);
  const newAuthorName = formData.get("newAuthorName")?.toString().trim();
  const newCategoryName = formData.get("newCategoryName")?.toString().trim();
  const newPublisherName = formData.get("newPublisherName")?.toString().trim();

  let categoryId = formData.get("categoryId")?.toString() || null;
  let publisherId = formData.get("publisherId")?.toString() || null;

  if (newCategoryName) {
    try {
      const slug = newCategoryName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const [insertedCategory] = await db
        .insert(categories)
        .values({
          name: newCategoryName,
          slug: slug || `cat-${Date.now()}`,
        })
        .onConflictDoNothing()
        .returning();

      if (insertedCategory) {
        categoryId = insertedCategory.id;
      } else {
        const existingCat = await db.query.categories.findFirst({
          where: eq(categories.name, newCategoryName),
        });
        if (existingCat) categoryId = existingCat.id;
      }
    } catch (err) {
      console.error("Failed to create category during update:", err);
    }
  }

  if (newPublisherName) {
    try {
      const [insertedPublisher] = await db
        .insert(publishers)
        .values({
          name: newPublisherName,
        })
        .onConflictDoNothing()
        .returning();

      if (insertedPublisher) {
        publisherId = insertedPublisher.id;
      } else {
        const existingPub = await db.query.publishers.findFirst({
          where: eq(publishers.name, newPublisherName),
        });
        if (existingPub) publisherId = existingPub.id;
      }
    } catch (err) {
      console.error("Failed to create publisher during update:", err);
    }
  }

  const authorIds = [...rawAuthorIds];
  if (newAuthorName) {
    try {
      const [insertedAuthor] = await db
        .insert(authors)
        .values({
          name: newAuthorName,
        })
        .returning();

      if (insertedAuthor) {
        authorIds.push(insertedAuthor.id);
      }
    } catch (err) {
      console.error("Failed to create author during update:", err);
    }
  }

  const rawData = {
    title: formData.get("title")?.toString().trim() ?? "",
    subtitle: formData.get("subtitle")?.toString().trim() ?? "",
    isbn: formData.get("isbn")?.toString().trim().toUpperCase() ?? "",
    description: formData.get("description")?.toString().trim() ?? "",
    coverImageUrl: formData.get("coverImageUrl")?.toString().trim() ?? "",
    edition: formData.get("edition")?.toString().trim() ?? "",
    publishYear: formData.get("publishYear")?.toString() || null,
    pages: formData.get("pages")?.toString() || null,
    language: formData.get("language")?.toString().trim() || "English",
    categoryId: categoryId || undefined,
    publisherId: publisherId || undefined,
    callNumber: formData.get("callNumber")?.toString().trim() ?? "",
    authorIds: authorIds,
    initialCopies: 0,
  };

  const validation = bookFormSchema.safeParse(rawData);

  if (!validation.success) {
    return {
      fieldErrors: validation.error.flatten().fieldErrors,
    };
  }

  const data = validation.data;

  const cleanIsbn = data.isbn?.trim() || null;

  // Check unique ISBN on other books if provided
  if (cleanIsbn) {
    const isbnConflict = await db.query.books.findFirst({
      where: and(eq(books.isbn, cleanIsbn), ne(books.id, bookId)),
    });

    if (isbnConflict) {
      return {
        fieldErrors: {
          isbn: ["This ISBN is already assigned to another book."],
        },
      };
    }
  }

  // Capture existing cover URL before update so superseded managed covers are cleaned up
  // only after the database update succeeds.
  const existingBook = await db.query.books.findFirst({
    where: eq(books.id, bookId),
    columns: { coverImageUrl: true },
  });
  const previousCoverUrl = existingBook?.coverImageUrl ?? null;
  const nextCoverUrl = data.coverImageUrl || null;

  try {
    // 1. Update book record
    await db
      .update(books)
      .set({
        title: data.title,
        subtitle: data.subtitle || null,
        isbn: cleanIsbn,
        description: data.description || null,
        coverImageUrl: nextCoverUrl,
        edition: data.edition || null,
        publishYear: data.publishYear || null,
        pages: data.pages || null,
        language: data.language,
        categoryId: data.categoryId || null,
        publisherId: data.publisherId || null,
        callNumber: data.callNumber || null,
        updatedAt: new Date(),
      })
      .where(eq(books.id, bookId));

    // 2. Refresh book authors: delete existing relations, then insert updated
    await db.delete(bookAuthors).where(eq(bookAuthors.bookId, bookId));

    if (data.authorIds.length > 0) {
      await db.insert(bookAuthors).values(
        data.authorIds.map((authorId) => ({
          bookId,
          authorId,
        }))
      );
    }

    await logAudit(db, {
      userId: session.appUser.id,
      action: "book_updated",
      entityType: "book",
      entityId: bookId,
      details: {
        title: data.title,
        isbn: data.isbn,
        callNumber: data.callNumber,
      },
    });
  } catch (err) {
    console.error("Error updating book:", err);
    return {
      error: "An unexpected error occurred while updating the book.",
    };
  }

  // Only after DB update succeeded: safely remove superseded managed cover if unreferenced
  if (previousCoverUrl && previousCoverUrl !== nextCoverUrl) {
    await safeCleanupBookCover(previousCoverUrl);
  }

  revalidatePath("/catalogue");
  revalidatePath(`/catalogue/${bookId}`);
  redirect(`/catalogue/${bookId}`);
}

/**
 * Deletes a book from the catalogue with safety checks.
 * Enforces `catalogue:delete` permission and prevents deletion if active loans exist.
 */
export async function deleteBookAction(bookId: string): Promise<CatalogueActionResult> {
  const session = await requireAuthUser();

  if (!hasPermission(session.appUser.role, PERMISSIONS.DELETE_BOOK)) {
    return { error: "Unauthorized. You do not have permission to delete catalogue items." };
  }

  try {
    // Safety check: Check for active loans associated with this book
    const activeLoan = await db.query.loans.findFirst({
      where: and(eq(loans.bookId, bookId), eq(loans.status, "active")),
    });

    if (activeLoan) {
      return {
        error: "Cannot delete this title because one or more copies are currently checked out on active loan.",
      };
    }

    // Delete the book (cascade foreign keys will remove book_authors and book_copies)
    const bookToDelete = await db.query.books.findFirst({ where: eq(books.id, bookId) });
    await db.delete(books).where(eq(books.id, bookId));

    await logAudit(db, {
      userId: session.appUser.id,
      action: "book_deleted",
      entityType: "book",
      entityId: bookId,
      details: {
        title: bookToDelete?.title,
        isbn: bookToDelete?.isbn,
      },
    });

    // Only after DB deletion succeeded: safely clean up managed cover if unreferenced
    if (bookToDelete?.coverImageUrl) {
      await safeCleanupBookCover(bookToDelete.coverImageUrl);
    }
  } catch (err) {
    console.error("Error deleting book:", err);
    return {
      error: "An error occurred while attempting to delete the book.",
    };
  }

  revalidatePath("/catalogue");
  revalidatePath("/dashboard");
  redirect("/catalogue");
}

/**
 * Server Action: Uploads an optimized book cover image to the `book-covers` Supabase Storage bucket.
 * Enforces `catalogue:create` or `catalogue:update` permissions and server-side magic-byte validation.
 */
export async function uploadBookCoverAction(
  formData: FormData
): Promise<{ success?: boolean; url?: string; error?: string }> {
  const session = await requireAuthUser();
  if (
    !hasPermission(session.appUser.role, PERMISSIONS.CREATE_BOOK) &&
    !hasPermission(session.appUser.role, PERMISSIONS.UPDATE_BOOK)
  ) {
    return { error: "Unauthorized. You do not have permission to upload book covers." };
  }

  const file = formData.get("cover");
  if (!(file instanceof File)) {
    return { error: "Please select a valid cover image file." };
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { error: "Unable to read the uploaded cover image." };
  }

  const validation = validateAvatarUpload({ type: file.type, size: file.size }, bytes);
  if (!validation.valid || !validation.mime || !validation.ext) {
    return { error: validation.error || "Invalid cover image." };
  }

  const supabase = createAdminClient();
  if (!supabase) {
    return { error: "Cover storage service is not configured." };
  }

  const objectPath = `covers/${randomUUID()}.${validation.ext}`;

  try {
    const { error: uploadError } = await supabase.storage
      .from(BOOK_COVER_BUCKET)
      .upload(objectPath, Buffer.from(bytes), {
        contentType: validation.mime,
        upsert: false,
        cacheControl: "31536000",
      });

    if (uploadError) {
      console.error("uploadBookCoverAction storage error:", uploadError);
      return { error: "Failed to upload book cover. Please try again." };
    }

    const { data: urlData } = supabase.storage.from(BOOK_COVER_BUCKET).getPublicUrl(objectPath);

    await logAudit(db, {
      userId: session.appUser.id,
      action: "book_cover_uploaded",
      entityType: "book",
      entityId: session.appUser.id,
      details: { objectPath, mime: validation.mime, sizeBytes: bytes.length },
    });

    return { success: true, url: urlData.publicUrl };
  } catch (err) {
    console.error("uploadBookCoverAction error:", err);
    return { error: "Unable to upload book cover right now." };
  }
}

/**
 * Server Action: Removes an unsaved, unreferenced book cover uploaded during an active
 * form session (e.g., replaced or cleared before saving the book).
 * Enforces `catalogue:create` or `catalogue:update` permissions and never removes
 * any cover still referenced by a book in the database or hosted externally.
 */
export async function cleanupUnsavedBookCoverAction(
  coverUrl: string
): Promise<{ success: boolean }> {
  const session = await requireAuthUser();
  if (
    !hasPermission(session.appUser.role, PERMISSIONS.CREATE_BOOK) &&
    !hasPermission(session.appUser.role, PERMISSIONS.UPDATE_BOOK)
  ) {
    return { success: false };
  }

  await safeCleanupBookCover(coverUrl);
  return { success: true };
}
