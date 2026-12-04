import React from "react";
import Link from "next/link";
import {
  Bookmark,
  Calendar,
  Layers,
  Edit2,
  ArrowUpRight,
} from "lucide-react";
import type { BookWithRelations, User } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { hasPermission, PERMISSIONS, type UserRole } from "@/config/roles";
import { DeleteBookDialog } from "./delete-book-dialog";
import { BookCover } from "./book-cover";

interface BookCardProps {
  book: BookWithRelations;
  currentUser: User;
}

export function BookCard({ book, currentUser }: BookCardProps) {
  const canEdit = hasPermission(currentUser.role as UserRole, PERMISSIONS.UPDATE_BOOK);
  const canDelete = hasPermission(currentUser.role as UserRole, PERMISSIONS.DELETE_BOOK);

  const authorNames =
    book.authors && book.authors.length > 0
      ? book.authors.map((a) => a.name).join(", ")
      : "Unknown Author";

  const isAvailable = book.availableCopies > 0;
  const isLowStock = book.availableCopies === 1;

  const getStatusBadge = () => {
    if (book.totalCopies === 0) {
      return (
        <Badge
          variant="outline"
          className="border-zinc-200 bg-white/90 text-[10px] text-zinc-600 backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/90 dark:text-zinc-300"
        >
          No Copies
        </Badge>
      );
    }
    if (!isAvailable) {
      return (
        <Badge variant="destructive" className="text-[10px] shadow-xs">
          Checked Out (0/{book.totalCopies})
        </Badge>
      );
    }
    if (isLowStock) {
      return (
        <Badge variant="warning" className="text-[10px] shadow-xs">
          1 of {book.totalCopies} Available
        </Badge>
      );
    }
    return (
      <Badge variant="success" className="text-[10px] shadow-xs">
        {book.availableCopies}/{book.totalCopies} Available
      </Badge>
    );
  };

  return (
    <Card className="group relative flex h-full flex-col overflow-hidden border-zinc-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-zinc-400 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600">
      <Link
        href={`/catalogue/${book.id}`}
        aria-label={`View details for ${book.title}`}
        className="absolute inset-0 z-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
      />

      <div className="pointer-events-none relative z-10 flex flex-1 flex-col">
        {/* Book Cover Showcase */}
        <div className="relative h-48 w-full overflow-hidden bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950">
          <BookCover
            src={book.coverImageUrl}
            title={book.title}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/55 to-transparent" />

          <div className="absolute left-2.5 top-2.5 flex max-w-[55%] items-center gap-1.5">
            {book.category && (
              <Badge
                variant="secondary"
                className="truncate border-0 bg-black/65 text-[10px] font-medium text-zinc-100 backdrop-blur-xs"
              >
                {book.category.name}
              </Badge>
            )}
          </div>

          <div className="absolute right-2.5 top-2.5">{getStatusBadge()}</div>
        </div>

        {/* Title & Author */}
        <CardHeader className="space-y-1 p-4 pb-2">
          <h2
            className="line-clamp-2 text-sm font-bold leading-snug text-zinc-900 group-hover:text-zinc-700 dark:text-zinc-50 dark:group-hover:text-zinc-200"
            title={book.title}
          >
            {book.title}
          </h2>
          <p
            className="line-clamp-1 text-xs text-zinc-600 dark:text-zinc-400"
            title={authorNames}
          >
            {authorNames}
          </p>
        </CardHeader>

        {/* Compact Metadata */}
        <CardContent className="flex-1 px-4 pb-3 pt-1 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 text-[11px] dark:border-zinc-800">
            <span className="inline-flex items-center gap-1 truncate font-mono text-zinc-600 dark:text-zinc-300">
              <Bookmark className="size-3 shrink-0 text-zinc-400 dark:text-zinc-500" />
              {book.isbn || "No ISBN"}
            </span>
            {book.publishYear && (
              <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                <Calendar className="size-3 shrink-0 text-zinc-400 dark:text-zinc-500" />
                {book.publishYear}
              </span>
            )}
          </div>
          {book.callNumber && (
            <div className="mt-1.5 flex items-center gap-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              <Layers className="size-3 shrink-0 text-zinc-400 dark:text-zinc-500" />
              <span>Call #: {book.callNumber}</span>
            </div>
          )}
        </CardContent>

        {/* Footer Actions */}
        <CardFooter className="pointer-events-auto flex items-center justify-between border-t border-zinc-100 bg-zinc-50/70 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
          <Link
            href={`/catalogue/${book.id}`}
            className="relative z-10 inline-flex items-center gap-1 text-xs font-semibold text-zinc-900 transition-colors hover:text-zinc-600 dark:text-zinc-100 dark:hover:text-zinc-300"
          >
            <span>View Details</span>
            <ArrowUpRight className="size-3.5" />
          </Link>

          <div className="relative z-10 flex items-center gap-1.5">
            {canEdit && (
              <Link
                href={`/catalogue/${book.id}/edit`}
                className="flex size-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                title="Edit Title"
                aria-label={`Edit ${book.title}`}
              >
                <Edit2 className="size-3" />
              </Link>
            )}
            {canDelete && (
              <DeleteBookDialog bookId={book.id} bookTitle={book.title} />
            )}
          </div>
        </CardFooter>
      </div>
    </Card>
  );
}
