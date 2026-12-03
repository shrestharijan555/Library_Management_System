import { Metadata } from "next";
import { desc, eq, and, sql, inArray } from "drizzle-orm";
import { db } from "@/db";
import { loans, bookCopies, books, reservations, fines, authors, bookAuthors } from "@/db/schema";
import { requireAuthUser } from "@/lib/auth/session";
import { DEFAULT_LIBRARY_POLICIES } from "@/config/site";
import { MyActiveLoans, MyLoanItem } from "@/components/my-loans/my-active-loans";
import { MyReservations, MyReservationItem } from "@/components/my-loans/my-reservations";
import { MyHistory, MyHistoryItem } from "@/components/my-loans/my-history";
import { MyFinesSummary, MyFineItem } from "@/components/my-loans/my-fines-summary";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { BookOpen, ListOrdered, History, Receipt } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

export const metadata: Metadata = {
  title: "My Loans & Library Portal | EduLibrary",
  description: "View your currently borrowed books, manage reservations, and check borrowing history.",
};

export const dynamic = "force-dynamic";

export default async function MyLoansPage() {
  const { appUser } = await requireAuthUser();

  const userId = appUser.id;
  const userRole = appUser.role as keyof typeof DEFAULT_LIBRARY_POLICIES;
  const policy = DEFAULT_LIBRARY_POLICIES[userRole] ?? DEFAULT_LIBRARY_POLICIES.student;

  // 1-4. Fetch active loans, reservations, history, and fines in parallel
  const [activeLoansRaw, reservationsRaw, historyRaw, finesRaw] = await Promise.all([
    db
      .select({
        id: loans.id,
        bookId: loans.bookId,
        bookTitle: books.title,
        bookCoverUrl: books.coverImageUrl,
        barcode: bookCopies.barcode,
        shelfLocation: bookCopies.shelfLocation,
        issueDate: loans.issueDate,
        dueDate: loans.dueDate,
        renewalCount: loans.renewalCount,
        status: loans.status,
      })
      .from(loans)
      .innerJoin(books, eq(loans.bookId, books.id))
      .innerJoin(bookCopies, eq(loans.copyId, bookCopies.id))
      .where(and(eq(loans.userId, userId), eq(loans.status, "active")))
      .orderBy(loans.dueDate),
    db
      .select({
        id: reservations.id,
        bookId: reservations.bookId,
        bookTitle: books.title,
        bookCoverUrl: books.coverImageUrl,
        reservationDate: reservations.reservationDate,
        expiryDate: reservations.expiryDate,
        queuePosition: reservations.queuePosition,
        status: reservations.status,
      })
      .from(reservations)
      .innerJoin(books, eq(reservations.bookId, books.id))
      .where(
        and(
          eq(reservations.userId, userId),
          sql`${reservations.status} IN ('pending', 'ready_for_pickup')`
        )
      )
      .orderBy(reservations.reservationDate),
    db
      .select({
        id: loans.id,
        bookId: loans.bookId,
        bookTitle: books.title,
        bookCoverUrl: books.coverImageUrl,
        barcode: bookCopies.barcode,
        issueDate: loans.issueDate,
        returnDate: loans.returnDate,
        renewals: loans.renewalCount,
      })
      .from(loans)
      .innerJoin(books, eq(loans.bookId, books.id))
      .innerJoin(bookCopies, eq(loans.copyId, bookCopies.id))
      .where(and(eq(loans.userId, userId), eq(loans.status, "returned")))
      .orderBy(desc(loans.returnDate))
      .limit(50),
    db
      .select({
        id: fines.id,
        amountCents: fines.amountCents,
        status: fines.status,
        reason: fines.reason,
        createdAt: fines.createdAt,
        paidAt: fines.paidAt,
      })
      .from(fines)
      .where(eq(fines.userId, userId))
      .orderBy(desc(fines.createdAt)),
  ]);

  // Single batched author lookup across active loans, reservations, and history (eliminates N+1)
  const allBookIds = Array.from(
    new Set([
      ...activeLoansRaw.map((l) => l.bookId),
      ...reservationsRaw.map((r) => r.bookId),
      ...historyRaw.map((h) => h.bookId),
    ])
  );

  const authorsByBook = new Map<string, string[]>();
  if (allBookIds.length > 0) {
    const authorRows = await db
      .select({ bookId: bookAuthors.bookId, name: authors.name })
      .from(bookAuthors)
      .innerJoin(authors, eq(bookAuthors.authorId, authors.id))
      .where(inArray(bookAuthors.bookId, allBookIds));

    for (const row of authorRows) {
      const list = authorsByBook.get(row.bookId) ?? [];
      list.push(row.name);
      authorsByBook.set(row.bookId, list);
    }
  }

  const now = new Date();
  const activeLoanItems: MyLoanItem[] = activeLoansRaw.map((l) => {
    const due = new Date(l.dueDate);
    const diffMs = due.getTime() - now.getTime();
    const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    return {
      id: l.id,
      bookId: l.bookId,
      bookTitle: l.bookTitle,
      bookCoverUrl: l.bookCoverUrl,
      authors: authorsByBook.get(l.bookId) ?? [],
      barcode: l.barcode,
      shelfLocation: l.shelfLocation,
      issueDate: l.issueDate.toISOString(),
      dueDate: l.dueDate.toISOString(),
      renewalCount: l.renewalCount,
      maxRenewals: policy.maxRenewals,
      isOverdue: daysRemaining < 0,
      daysRemaining,
    };
  });

  const reservationItems: MyReservationItem[] = reservationsRaw.map((r) => ({
    id: r.id,
    bookId: r.bookId,
    bookTitle: r.bookTitle,
    bookCoverUrl: r.bookCoverUrl,
    authors: authorsByBook.get(r.bookId) ?? [],
    reservationDate: r.reservationDate.toISOString(),
    expiryDate: r.expiryDate ? r.expiryDate.toISOString() : null,
    queuePosition: r.queuePosition,
    status: r.status as "pending" | "ready_for_pickup" | "fulfilled" | "cancelled" | "expired",
  }));

  const historyItems: MyHistoryItem[] = historyRaw.map((h) => ({
    id: h.id,
    bookId: h.bookId,
    bookTitle: h.bookTitle,
    bookCoverUrl: h.bookCoverUrl,
    authors: authorsByBook.get(h.bookId) ?? [],
    barcode: h.barcode,
    issueDate: h.issueDate.toISOString(),
    returnDate: h.returnDate ? h.returnDate.toISOString() : now.toISOString(),
    renewals: h.renewals,
  }));

  const fineItems: MyFineItem[] = finesRaw.map((f) => ({
    id: f.id,
    amountCents: f.amountCents,
    status: f.status as "unpaid" | "paid" | "waived",
    reason: f.reason,
    createdAt: f.createdAt.toISOString(),
    paidAt: f.paidAt ? f.paidAt.toISOString() : null,
  }));

  const totalUnpaidFines = fineItems
    .filter((f) => f.status === "unpaid")
    .reduce((sum, f) => sum + f.amountCents, 0);

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-900 text-white flex items-center justify-center shadow-xs dark:bg-zinc-100 dark:text-zinc-900">
              <BookOpen className="w-5 h-5" />
            </div>
            My Library Portal
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Track your borrowed books, manage reservations, and check account standing.
          </p>
        </div>

        {/* Quota Tracker */}
        <div className="flex items-center gap-3">
          <div className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400">Borrowing Quota:</span>{" "}
            <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
              {activeLoanItems.length} / {policy.maxActiveLoans} Books
            </strong>
          </div>

          {totalUnpaidFines > 0 && (
            <div className="px-4 py-2 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border border-zinc-900 dark:border-zinc-100 text-xs">
              <span className="opacity-80">Due Fines:</span>{" "}
              <strong className="font-semibold">
                {formatCurrency(totalUnpaidFines)}
              </strong>
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="active">
        <TabsList>
          <TabsTrigger value="active">
            <BookOpen className="w-4 h-4 mr-2" />
            Active Loans ({activeLoanItems.length})
          </TabsTrigger>
          <TabsTrigger value="holds">
            <ListOrdered className="w-4 h-4 mr-2" />
            My Holds ({reservationItems.length})
          </TabsTrigger>
          <TabsTrigger value="history">
            <History className="w-4 h-4 mr-2" />
            History ({historyItems.length})
          </TabsTrigger>
          <TabsTrigger value="fines">
            <Receipt className="w-4 h-4 mr-2" />
            Dues & Fines ({fineItems.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="active">
          <MyActiveLoans loans={activeLoanItems} />
        </TabsContent>

        <TabsContent value="holds">
          <MyReservations reservations={reservationItems} />
        </TabsContent>

        <TabsContent value="history">
          <MyHistory history={historyItems} />
        </TabsContent>

        <TabsContent value="fines">
          <MyFinesSummary fines={fineItems} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
