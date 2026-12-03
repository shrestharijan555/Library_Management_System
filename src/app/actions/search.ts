"use server";

import { ilike, or, inArray, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { books, bookAuthors, authors, users } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { hasPermission, PERMISSIONS } from "@/config/roles";

export interface GlobalSearchBookItem {
  id: string;
  title: string;
  authors: string[];
  isbn: string | null;
  availableCopies: number;
  totalCopies: number;
  href: string;
}

export interface GlobalSearchMemberItem {
  id: string;
  fullName: string;
  memberCode: string;
  role: string;
  status: string;
  href: string;
}

export interface GlobalSearchResponse {
  books: GlobalSearchBookItem[];
  members: GlobalSearchMemberItem[];
}

export async function globalSearchAction(
  query: string
): Promise<GlobalSearchResponse> {
  const { appUser } = await requireAuthUser();
  const trimmed = query.trim();

  if (!trimmed) {
    return { books: [], members: [] };
  }

  const pattern = `%${trimmed}%`;
  const canViewMembers = hasPermission(appUser.role, PERMISSIONS.VIEW_MEMBERS);

  // 1. Search Books by title, ISBN, Book ID, or Author name
  const [directBookIds, authorBookIds] = await Promise.all([
    db
      .select({ id: books.id })
      .from(books)
      .where(
        or(
          ilike(books.title, pattern),
          ilike(books.isbn, pattern),
          sql`${books.id}::text ILIKE ${pattern}`
        )
      )
      .limit(5),
    db
      .select({ bookId: bookAuthors.bookId })
      .from(bookAuthors)
      .innerJoin(authors, eq(bookAuthors.authorId, authors.id))
      .where(ilike(authors.name, pattern))
      .limit(5),
  ]);

  const uniqueBookIds = Array.from(
    new Set([
      ...directBookIds.map((b) => b.id),
      ...authorBookIds.map((b) => b.bookId),
    ])
  ).slice(0, 5);

  const [bookRows, authorRows, memberRows] = await Promise.all([
    uniqueBookIds.length > 0
      ? db
          .select({
            id: books.id,
            title: books.title,
            isbn: books.isbn,
            availableCopies: books.availableCopies,
            totalCopies: books.totalCopies,
          })
          .from(books)
          .where(inArray(books.id, uniqueBookIds))
          .orderBy(books.title)
      : Promise.resolve([]),
    uniqueBookIds.length > 0
      ? db
          .select({ bookId: bookAuthors.bookId, name: authors.name })
          .from(bookAuthors)
          .innerJoin(authors, eq(bookAuthors.authorId, authors.id))
          .where(inArray(bookAuthors.bookId, uniqueBookIds))
      : Promise.resolve([]),
    canViewMembers
      ? db
          .select({
            id: users.id,
            fullName: users.fullName,
            memberCode: users.memberCode,
            role: users.role,
            status: users.status,
          })
          .from(users)
          .where(
            or(
              ilike(users.fullName, pattern),
              ilike(users.memberCode, pattern),
              ilike(users.email, pattern),
              ilike(users.phone, pattern)
            )
          )
          .orderBy(users.fullName)
          .limit(5)
      : Promise.resolve([]),
  ]);

  const authorsByBook = new Map<string, string[]>();
  for (const a of authorRows) {
    const list = authorsByBook.get(a.bookId) ?? [];
    list.push(a.name);
    authorsByBook.set(a.bookId, list);
  }

  return {
    books: bookRows.map((b) => ({
      id: b.id,
      title: b.title,
      authors: authorsByBook.get(b.id) ?? [],
      isbn: b.isbn,
      availableCopies: b.availableCopies,
      totalCopies: b.totalCopies,
      href: `/catalogue/${b.id}`,
    })),
    members: memberRows.map((m) => ({
      id: m.id,
      fullName: m.fullName,
      memberCode: m.memberCode,
      role: m.role,
      status: m.status,
      href: `/members/${m.id}`,
    })),
  };
}
