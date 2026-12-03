import React from "react";
import Link from "next/link";
import {
  ilike,
  or,
  eq,
  gt,
  lte,
  and,
  desc,
  asc,
  count,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  books,
  categories,
  bookAuthors,
  authors,
  publishers,
} from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { hasPermission, PERMISSIONS, type UserRole } from "@/config/roles";
import type { BookWithRelations } from "@/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  BookOpen,
  Plus,
  Layers,
  BookCheck,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { CatalogueSearch } from "@/components/catalogue/catalogue-search";
import { CatalogueFilters } from "@/components/catalogue/catalogue-filters";
import { BookCard } from "@/components/catalogue/book-card";
import { BookTable } from "@/components/catalogue/book-table";

interface CataloguePageProps {
  searchParams: Promise<{
    query?: string;
    category?: string;
    status?: string;
    sort?: string;
    view?: string;
    page?: string;
  }>;
}

export default async function CataloguePage({
  searchParams,
}: CataloguePageProps) {
  const { appUser } = await requireAuthUser();
  const params = await searchParams;

  const query = params.query?.trim() || "";
  const categorySlug = params.category?.trim() || "";
  const status = params.status || "all";
  const sort = params.sort || "newest";
  const view = params.view === "table" ? "table" : "grid";
  const page = Math.max(1, parseInt(params.page || "1", 10));
  const limit = 12;
  const offset = (page - 1) * limit;

  // 1. Fetch categories, publishers, and overall summary stats in parallel
  const [allCategories, allPublishers, [summaryStats]] = await Promise.all([
    db.select().from(categories).orderBy(asc(categories.name)),
    db.select().from(publishers),
    db
      .select({
        totalBooks: count(),
        availableBooks: sql<number>`COUNT(*) FILTER (WHERE ${books.availableCopies} > 0)::int`,
        totalCopies: sql<number>`COALESCE(SUM(${books.totalCopies}), 0)::int`,
      })
      .from(books),
  ]);

  // 2. Build dynamic where filters
  const conditions = [];

  if (query) {
    conditions.push(
      or(
        ilike(books.title, `%${query}%`),
        ilike(books.isbn, `%${query}%`),
        ilike(books.subtitle, `%${query}%`),
        ilike(books.callNumber, `%${query}%`)
      )
    );
  }

  if (categorySlug) {
    const selectedCategory = allCategories.find((c) => c.slug === categorySlug);
    if (selectedCategory) {
      conditions.push(eq(books.categoryId, selectedCategory.id));
    }
  }

  if (status === "available") {
    conditions.push(gt(books.availableCopies, 0));
  } else if (status === "borrowed") {
    conditions.push(eq(books.availableCopies, 0));
  } else if (status === "low_stock") {
    conditions.push(and(gt(books.availableCopies, 0), lte(books.availableCopies, 1)));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // 3. Determine order by
  let orderByClause;
  switch (sort) {
    case "oldest":
      orderByClause = asc(books.createdAt);
      break;
    case "title_asc":
      orderByClause = asc(books.title);
      break;
    case "title_desc":
      orderByClause = desc(books.title);
      break;
    case "year_desc":
      orderByClause = desc(books.publishYear);
      break;
    case "year_asc":
      orderByClause = asc(books.publishYear);
      break;
    case "copies_desc":
      orderByClause = desc(books.availableCopies);
      break;
    case "newest":
    default:
      orderByClause = desc(books.createdAt);
      break;
  }

  // 4 & 5. Query total count and matching books in parallel
  const [[totalCountResult], booksList] = await Promise.all([
    db.select({ count: count() }).from(books).where(whereClause),
    db
      .select()
      .from(books)
      .where(whereClause)
      .orderBy(orderByClause)
      .limit(limit)
      .offset(offset),
  ]);

  const totalItems = totalCountResult?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  // 6. Populate relations (category, publisher, authors)
  const bookIds = booksList.map((b) => b.id);

  let bookAuthorsMap: Record<string, (typeof authors)["$inferSelect"][]> = {};
  if (bookIds.length > 0) {
    const bookAuthorsList = await db
      .select({
        bookId: bookAuthors.bookId,
        author: authors,
      })
      .from(bookAuthors)
      .innerJoin(authors, eq(bookAuthors.authorId, authors.id))
      .where(sql`${bookAuthors.bookId} IN ${bookIds}`);

    bookAuthorsMap = bookAuthorsList.reduce((acc, curr) => {
      if (!acc[curr.bookId]) acc[curr.bookId] = [];
      acc[curr.bookId].push(curr.author);
      return acc;
    }, {} as Record<string, (typeof authors)["$inferSelect"][]>);
  }

  const publishersMap = allPublishers.reduce((acc, curr) => {
    acc[curr.id] = curr;
    return acc;
  }, {} as Record<string, (typeof publishers)["$inferSelect"]>);

  const categoriesMap = allCategories.reduce((acc, curr) => {
    acc[curr.id] = curr;
    return acc;
  }, {} as Record<string, (typeof categories)["$inferSelect"]>);

  const enrichedBooks: BookWithRelations[] = booksList.map((b) => ({
    ...b,
    category: b.categoryId ? categoriesMap[b.categoryId] || null : null,
    publisher: b.publisherId ? publishersMap[b.publisherId] || null : null,
    authors: bookAuthorsMap[b.id] || [],
  }));

  // 7. Overall stats for summary strip (from Wave 1 aggregate)
  const statsTotalBooks = { count: summaryStats?.totalBooks ?? 0 };
  const statsAvailableBooks = { count: summaryStats?.availableBooks ?? 0 };
  const statsTotalCopies = { sum: summaryStats?.totalCopies ?? 0 };

  const canCreateBook = hasPermission(
    appUser.role as UserRole,
    PERMISSIONS.CREATE_BOOK
  );

  // Helper for pagination links
  const createPageUrl = (pageNumber: number) => {
    const p = new URLSearchParams();
    if (query) p.set("query", query);
    if (categorySlug) p.set("category", categorySlug);
    if (status && status !== "all") p.set("status", status);
    if (sort && sort !== "newest") p.set("sort", sort);
    if (view && view !== "grid") p.set("view", view);
    p.set("page", pageNumber.toString());
    return `/catalogue?${p.toString()}`;
  };

  return (
    <div className="space-y-6">
      {/* Top Banner Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="text-xs">
              {totalItems} {totalItems === 1 ? "Title" : "Titles"} Found
            </Badge>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 sm:text-2xl dark:text-zinc-50">
            Browse Books
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            Search, filter, and explore library books and physical copy availability.
          </p>
        </div>

        {canCreateBook && (
          <Link href="/catalogue/new">
            <Button className="gap-2 shadow-xs">
              <Plus className="size-4" />
              <span>Add New Book</span>
            </Button>
          </Link>
        )}
      </div>

      {/* Summary KPI Counters Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex size-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
            <BookOpen className="size-4.5" />
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Total Titles
            </span>
            <div className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              {statsTotalBooks?.count ?? 0}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            <BookCheck className="size-4.5" />
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Available Titles
            </span>
            <div className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              {statsAvailableBooks?.count ?? 0}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex size-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
            <Layers className="size-4.5" />
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Physical Copies
            </span>
            <div className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              {statsTotalCopies?.sum ?? 0}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex size-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
            <FolderOpen className="size-4.5" />
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Categories
            </span>
            <div className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              {allCategories.length}
            </div>
          </div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <CatalogueSearch defaultValue={query} />
        </div>
        <CatalogueFilters categories={allCategories} />
      </div>

      {/* Catalogue Content: Grid / Table View or Empty State */}
      {enrichedBooks.length === 0 ? (
        <div className="flex min-h-[350px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex size-14 items-center justify-center rounded-full bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500">
            <BookOpen className="size-7" />
          </div>
          <h3 className="mt-4 text-base font-bold text-zinc-900 dark:text-zinc-100">
            No books found
          </h3>
          <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
            {query || categorySlug || status !== "all"
              ? "No catalogue items matched your current search filters. Try adjusting your keywords or clearing filters."
              : "The library catalogue is currently empty. Add your first book to begin building the collection."}
          </p>

          <div className="mt-6 flex items-center gap-3">
            {query || categorySlug || status !== "all" ? (
              <Link href="/catalogue">
                <Button variant="outline" size="sm">
                  Clear All Filters
                </Button>
              </Link>
            ) : canCreateBook ? (
              <Link href="/catalogue/new">
                <Button size="sm" className="gap-1.5">
                  <Plus className="size-4" />
                  <span>Add First Book</span>
                </Button>
              </Link>
            ) : null}
          </div>
        </div>
      ) : view === "table" ? (
        <BookTable books={enrichedBooks} currentUser={appUser} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {enrichedBooks.map((book) => (
            <BookCard key={book.id} book={book} currentUser={appUser} />
          ))}
        </div>
      )}

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-xs sm:flex-row dark:border-zinc-800 dark:bg-zinc-900">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Showing <strong className="text-zinc-900 dark:text-zinc-100">{offset + 1}</strong> to{" "}
            <strong className="text-zinc-900 dark:text-zinc-100">
              {Math.min(offset + limit, totalItems)}
            </strong>{" "}
            of <strong className="text-zinc-900 dark:text-zinc-100">{totalItems}</strong> titles
          </span>

          <div className="flex items-center gap-1.5">
            {page > 1 ? (
              <Link href={createPageUrl(page - 1)}>
                <Button variant="outline" size="sm" className="h-8 gap-1 px-2.5 text-xs">
                  <ChevronLeft className="size-3.5" />
                  <span>Previous</span>
                </Button>
              </Link>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled
                className="h-8 gap-1 px-2.5 text-xs opacity-50"
              >
                <ChevronLeft className="size-3.5" />
                <span>Previous</span>
              </Button>
            )}

            <div className="flex items-center gap-1 px-2 text-xs font-semibold text-zinc-700">
              Page {page} of {totalPages}
            </div>

            {page < totalPages ? (
              <Link href={createPageUrl(page + 1)}>
                <Button variant="outline" size="sm" className="h-8 gap-1 px-2.5 text-xs">
                  <span>Next</span>
                  <ChevronRight className="size-3.5" />
                </Button>
              </Link>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled
                className="h-8 gap-1 px-2.5 text-xs opacity-50"
              >
                <span>Next</span>
                <ChevronRight className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
